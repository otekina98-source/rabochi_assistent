const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = '../data/ozon/sortirovka-LP-kartinki/';
const flags = require(dir + 'picking-core.js');
const buildXlsx = require(dir + 'picking-xlsx.js');
const JSZip = require('../vendor/jszip.min.js');
const XLSX = require('../vendor/xlsx-0.20.3.full.min.js');

test('strictly reorders old and new labels, refusing missing, duplicate and extra pages', () => {
    const rows = [{posting:'12345678-1001-1',shkId:'ii12345678901'},{posting:'12345678-1000-1'}];
    const a=flags.ticketCandidates([{str:'ii1234567'},{str:'8901'}]);
    const b=flags.ticketCandidates([{str:'1234 5678'},{str:'-1000-1'}]);
    assert.deepEqual(flags.planLabels(rows,[b,a]),[1,0]);
    assert.throws(()=>flags.planLabels(rows,[b,['ii00000008901']]),/не полностью/);
    assert.throws(()=>flags.planLabels(rows,[a,a]),/повтор/);
    assert.throws(()=>flags.planLabels(rows,[b,a,['12345678-2000-1']]),/лишние/);
});

test('maps 1C orders only by Phone 1, or comment when that column is absent', () => {
    const phone = flags.ordersMap([[['Телефон 1','Номер документа','Комментарий'],
        ['12345678-1001-1','ГФ-00012','ID отправления: 12345678-1000-1']]]);
    assert.deepEqual([...phone],[['12345678-1001-1','ГФ-00012']]);
    const comments = flags.ordersMap([[['Номер документа','Комментарий'],
        ['ГФ-00033','ID отправления: 12345678-1000-1']]]);
    assert.deepEqual([...comments],[['12345678-1000-1','ГФ-00033']]);
});

test('reads text columns and full ii from corresponding assembly row and generates a photo workbook', async () => {
    const item = (str,x,y) => ({str,transform:[1,0,0,1,x,y],width:str.length*4});
    const rows=flags.assemblyRows([
        item('Фото',155,700),item('Артикул',410,700),item('12345678-1000-1',45,640),
        item('ii1234567 8901',45,628),item('Чайник тестовый',225,640),item('00125',411,640),
        item('2',490,640)
    ]);
    assert.deepEqual(rows.map(({posting,name,qty,article,shkId})=>[posting,name,qty,article,shkId]),
        [['12345678-1000-1','Чайник тестовый','2','00125','ii12345678901']]);
    rows[0].photo={bytes:Uint8Array.of(137,80,78,71),ext:'png',w:100,h:100};
    const sorted=flags.prepareRows(rows,new Map([['00125','Чайник 1С']]),new Map([['12345678-1000-1','00122']]));
    const out=await buildXlsx(sorted,JSZip);
    const bytes=await out.arrayBuffer();
    const zip=await JSZip.loadAsync(bytes);
    assert.ok(zip.file('xl/drawings/drawing1.xml'));
    assert.ok(zip.file('xl/media/image1.png'));
    const wb=XLSX.read(bytes,{type:'array'});
    const data=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''});
    assert.deepEqual(data[1],['00122','12345678-1000-1','','Чайник тестовый','Чайник 1С','00125','2','ii12345678901']);
});

test('Ozon photo tool has no external script or stylesheet references', () => {
    const html = fs.readFileSync(path.resolve(__dirname, dir, 'index.html'),'utf8');
    assert.doesNotMatch(html,/<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
    for(const name of ['picking-core.js','picking-page.js','picking-xlsx.js']) assert.ok(html.includes(name));
});

test('Ozon photo recognizes complete 9/10-digit postings near the left margin from 1C', () => {
    const item = (str,x,y) => ({str,transform:[1,0,0,1,x,y],width:str.length*4});
    for (const prefix of ['1','01']) {
        const id = prefix + '23456789-1001-1';
        const rows = flags.assemblyRows([item(id,40,640),item('00125',411,640),item('1',490,640)]);
        const order = flags.ordersMap([[['Телефон 1','Номер документа'],[id,'ГФ-00012']]]);
        const [result] = flags.prepareRows(rows,new Map(),order);
        assert.equal(result.posting,id);
        assert.equal(result.docNum,'ГФ-00012');
    }
});

test('serial fused to 8-digit posting still works; two exact variants require review', () => {
    const it = {str:'0123456789-1001-1',transform:[1,0,0,1,39,640],width:80};
    const rows = flags.assemblyRows([it]);
    const short = '23456789-1001-1';
    const orders = new Map([[short,'ГФ-00001']]);
    assert.equal(flags.prepareRows(rows,new Map(),orders)[0].docNum,'ГФ-00001');
    orders.set(it.str,'ГФ-00002');
    const [result] = flags.prepareRows(rows,new Map(),orders);
    assert.equal(result.posting,it.str);
    assert.equal(result.docNum,'');
    assert.equal(result.ambiguousDoc,true);
});
