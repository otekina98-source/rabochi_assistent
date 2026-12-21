const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function pageFunctions(dir, end, names) {
    const source = fs.readFileSync(path.join(__dirname, '../data/ozon', dir, 'script.js'), 'utf8');
    const before = source.slice(0, source.indexOf(end));
    return vm.runInNewContext(before + '\n(' + names + ')', {
        pdfjsLib: { GlobalWorkerOptions: {} }
    });
}
const { collectCancelled, compareCancelled, isCancelledStatus } = pageFunctions(
    'otmenennye-zakazy', '/* ---------- Инициализация', '{ collectCancelled, compareCancelled, isCancelledStatus }'
);
const confirmed = '10000001-1001-1', unrelated = '10000002-1002-1';
const header = ['Номер отправления', 'Статус'];
const jsArray = value => JSON.parse(JSON.stringify(value));

test('Ozon cancellations: zero cancelled rows is a reliable zero, not all orders', () => {
    const results = collectCancelled([[header, [confirmed, 'Доставлен'], [unrelated, 'Ожидает отгрузки']]], false);
    assert.deepEqual(jsArray(results.numbers), []);
    assert.equal(results.hasStatusCol, true);
    assert.deepEqual(jsArray(compareCancelled([confirmed, unrelated], results.numbers).matches), []);
});

test('Ozon: only explicit statusless mode considers the standalone cancellation list', () => {
    const withoutStatus = [['Номер отправления'], [confirmed]];
    const withStatus = [header, [unrelated, 'Доставлен']];
    assert.deepEqual(jsArray(collectCancelled([withoutStatus], false).numbers), []);
    assert.deepEqual(jsArray(collectCancelled([withoutStatus], true).numbers), [confirmed]);
    assert.deepEqual(jsArray(collectCancelled([withoutStatus, withStatus], true).numbers), []);
});

test('Ozon: no pending or negated cancellations, and conflicting rows are excluded', () => {
    for (const status of ['Не отменён', 'Запрошена отмена', 'Ожидает отмены', '', 'Отправление не отменено']) {
        assert.equal(isCancelledStatus(status), false);
    }
    assert.equal(isCancelledStatus('Отменён покупателем'), true);
    const res = collectCancelled([[header, [confirmed, 'Отменён'], [confirmed, 'Передан в доставку'], [unrelated, 'Отменено продавцом']]], false);
    assert.deepEqual(jsArray(res.numbers), [unrelated]);
    assert.deepEqual(jsArray(res.conflicts), [confirmed]);
});

test('Ozon: only exact matches enter the action list; soft ties are manual', () => {
    const entries = [confirmed, '10000002-0002-1', '10000002-002-1'];
    const res = compareCancelled(entries, [confirmed, '10000002-2-1']);
    assert.deepEqual(jsArray(res.matches), [confirmed]);
    assert.equal(res.manual.length, 2);
    assert.ok(res.manual.every(e => e.ambiguous));
});

test('Ozon no-photo: duplicate pages with the same barcode remain unresolved', () => {
    const { matchStickerPages } = pageFunctions('podbor-stickers', '/* ============================ Инициализация', '{ matchStickerPages }');
    const res = matchStickerPages([{num:confirmed},{num:unrelated}], new Map([[confirmed,[1,2]],[unrelated,[3]]]), 4);
    assert.deepEqual(jsArray(res.pageIndices), [null,3]);
    assert.deepEqual(jsArray(res.missingStickers), [confirmed]);
    assert.deepEqual(jsArray(res.extraStickers), [1,2,4]);
});

test('Ozon photo: multiple products keep their rows but get one matching label per posting', () => {
    const core=require('../data/ozon/sortirovka-LP-kartinki/picking-core.js');
    const label='ii123456789';
    const rows=core.prepareRows([
        {posting:confirmed, name:'Альфа', article:'001', shkId:label},
        {posting:confirmed, name:'Бета', article:'002'},
        {posting:unrelated, name:'Гамма', article:'003'}
    ], new Map(), new Map());
    assert.equal(rows.length,3);
    assert.equal(rows[1].shkId,label);
    assert.deepEqual(core.planLabels(rows,[[unrelated],[label]]),[1,0]);
    assert.throws(()=>core.planLabels(rows,[[unrelated],[label],[label]]), /не полностью совпадают/);
});

test('Ozon no-photo: mixed batch matches complete numbers and preserves all 859 pages', () => {
    const { matchStickerPages, stickerNumberFromPage } = pageFunctions(
        'podbor-stickers', '/* ============================ Инициализация', '{ matchStickerPages, stickerNumberFromPage }'
    );
    const rows = Array.from({length: 859}, (_, i) => ({
        num: String(10000000 + i) + '-0010-1', labelId: 'ii' + String(100000000 + i),
    }));
    const legacyRows = new Set([13,316,857]);
    const pages = new Map(rows.map((r,i) => {
        if (!legacyRows.has(i)) return [r.labelId,[i+1]];
        const [head,...tail] = r.num.split('-');
        const items = [head.slice(0,4), head.slice(4), '-' + tail.join('-')].map((str,j) =>
            ({str, transform:[0,12,-12,0,20+j*15,20-j*40], width:25, height:12}));
        const id = stickerNumberFromPage({items});
        assert.equal(id,r.num);
        return [id,[i+1]];
    }));
    const result = matchStickerPages([...rows].reverse(),pages,859);
    assert.deepEqual(jsArray(result.pageIndices), rows.map((_,i)=>859-i));
    assert.deepEqual(Array.from(result.legacyMatches).sort((a,b)=>a-b), [14,317,858]);
    assert.deepEqual(jsArray(result.missingStickers), []);
    assert.deepEqual(jsArray(result.extraStickers), []);
});

test('Ozon no-photo: no suffix guesses or fallback over duplicates/shared barcodes', () => {
    const { matchStickerPages } = pageFunctions('podbor-stickers',
        '/* ============================ Инициализация', '{ matchStickerPages }');
    const r = {num: confirmed,labelId:'ii123456789'};
    for (const pages of [
        new Map([['10000009-1001-1',[1]]]),
        new Map([[confirmed,[1,2]]]),
        new Map([[r.labelId,[1,2]], [confirmed,[3]]]),
    ]) {
        assert.deepEqual(jsArray(matchStickerPages([r],pages,3).pageIndices),[null]);
    }
    const both = matchStickerPages([r],new Map([[r.labelId,[1]], [confirmed,[2]]]),2);
    assert.deepEqual(jsArray(both.pageIndices),[1]);
    assert.deepEqual(jsArray(both.extraStickers),[2]);
    assert.deepEqual(jsArray(matchStickerPages([r,{...r,num:unrelated}],
        new Map([[confirmed,[1]],[unrelated,[2]]]),2).pageIndices),[null,null]);
});

test('Ozon photo: exact legacy label applies across product rows; duplicates and near misses stay blocked', () => {
    const core=require('../data/ozon/sortirovka-LP-kartinki/picking-core.js');
    const a='ii123456789', b='ii987654321';
    const rows=[{posting:confirmed,shkId:a},{posting:confirmed,shkId:a},{posting:unrelated,shkId:b}];
    const plan=core.inspectLabels(rows,[[b],[confirmed]]);
    assert.equal(plan.error,'');
    assert.deepEqual(plan.order,[1,0]);
    assert.deepEqual([...plan.legacy],[confirmed]);
    assert.deepEqual(core.inspectLabels(rows,[[b],[confirmed],[confirmed]]).legacy.size,0);
    assert.throws(()=>core.planLabels(rows,[[b],['10000009-1001-1']]),/не полностью/);
    assert.throws(()=>core.planLabels(rows,[[b],[a],[confirmed]]),/лишние/);
    assert.throws(()=>core.planLabels(rows,[[b,confirmed]]),/Неоднозначные/);
    assert.deepEqual([...core.inspectLabels(rows,[[confirmed]]).legacy],[confirmed]);
    assert.throws(()=>core.planLabels(rows,[[confirmed]]),/не полностью/);
});
