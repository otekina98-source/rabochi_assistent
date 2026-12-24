const test=require('node:test');
const assert=require('node:assert/strict');
const XLSX=require('../vendor/xlsx-0.20.3.full.min.js');
const act=require('../data/yandex-market/sformirovat-akt/core.js');

function book(rows,header=['Идентификатор МП','Сумма','Количество','Вес товаров брутто']){
    const b=XLSX.utils.book_new();
    const sheet=XLSX.utils.aoa_to_sheet([['Реестр документов'],[],header,...rows]);
    XLSX.utils.book_append_sheet(b,sheet,'Лист1');
    return b;
}

test('builds the rows in Excel order, skips its summary, and sums units with exact decimal accuracy',()=>{
    const b=book([[10004,'28\u00a0490,00',2,1.013],['017002','9491.01',1,'0,004'],[null,'37 981,01',3,1.017,'Итого:']]);
    b.Sheets['Лист1'].A4.w='010004';
    const result=act.read(b,XLSX);
    assert.deepEqual(result.rows,[
        {id:'010004',amount:2849000,weight:1013,places:2},
        {id:'017002',amount:949101,weight:4,places:1}
    ]);
    assert.deepEqual(result.totals,{amount:3798101,weight:1017,places:3});
    assert.equal(act.format(result.totals.weight,3,2),'1,017');
    assert.equal(act.format(148900,3,2),'148,90');
    assert.equal(act.format(result.totals.amount,2),'37 981,01');
});

test('rejects duplicate orders, missing fields, invalid numbers and ambiguous input',()=>{
    const header=['Идентификатор','Сумма','Количество','Вес'];
    assert.throws(()=>act.read(book([['010001',150,1,1],['010001',150,1,1]],header),XLSX),/строка 5.*уже встречался/);
    assert.throws(()=>act.read(book([[null,150,1,1]]),XLSX),/строка 4.*идентификатор/);
    assert.throws(()=>act.read(book([['010001',150,1,null]]),XLSX),/строка 4.*вес/);
    assert.throws(()=>act.read(book([['010001',150.009,1,0]]),XLSX),/строка 4.*сумма/);
    assert.throws(()=>act.read(book([['010001',150,1.5,0]]),XLSX),/строка 4.*количество/);
    assert.throws(()=>act.read(book([[1234567890123456,150,1,0]]),XLSX),/как текст/);
    assert.throws(()=>act.read(book([],['Идентификатор','Сумма','Количество']),XLSX),/Вес товаров брутто/);
    assert.throws(()=>act.read(book([],['Идентификатор','Сумма','Количество','Вес','Вес']),XLSX),/одинаковые столбцы/);
});

test('uses the Moscow date even when UTC is still on the previous day',()=>{
    assert.deepEqual(act.dateParts(new Date('2026-12-24T21:15:00Z')),{number:'25.12.2026',written:'25 декабря 2026'});
});

test('accepts a source PDF standard header/footer but does not permit unknown signature text',()=>{
    const item=(str,x,y)=>({str,transform:[7,0,0,7,x,842-y],height:7,width:50});
    const pages=[{height:842,items:[
        item('Акт приема-передачи Отправления №TMU12345 от 25 декабря 2026',140,55),
        item('АПП №12345',95,111),item('Отправитель №12345',405,111),
        item('Заказчик: пример №000123',59,124),item('шт.',510,236),item('1',70,248),
        item('Отправления передал (Отправитель):',60,300),
        item('Отправления принял (Исполнитель):',330,300),item('(подпись)',75,330)
    ]}];
    const source={top:194,footerPage:1,end:289,height:842};
    assert.equal(act.template(pages,source).bodyStart,113);
    pages[0].items.push(item('Чужая подпись',90,334));
    assert.throws(()=>act.template(pages,source),/неподписанный PDF/);
});

test('ignores legacy highlights and their own popups only in the discarded table',()=>{
    const ex=require('../data/yandex-market/sformirovat-akt/export.js');
    const source={footerPage:1,end:295,height:842}, layout={tableEnd:239};
    const edges=[58,86,174,303,376,464,503,536];
    const annotations=[
        {type:'Highlight',x0:103,x1:150,top:242,bottom:248,popup:'31R'},
        {type:'Popup',id:'31R',x0:456,x1:636,top:242,bottom:362}
    ];
    assert.doesNotThrow(()=>ex.verifyAnnotations([{annotations}],source,layout,edges));
    annotations[0].top=120;
    assert.throws(()=>ex.verifyAnnotations([{annotations}],source,layout,edges),/вне таблицы/);
});

test('retains independently entered numbers and reads the sender from the actual customer line',()=>{
    const item=(str,x,y)=>({str,transform:[7,0,0,7,x,y]});
    const items=[
        item('Отправитель №111111',401,730),
        item('Заказчик:',59,718),item('ПРИМЕР',116,718),item('№',175,718),item('000987',183,718),
        item('Грузоотправитель (Отправитель): ПРИМЕР №555555',59,705)
    ];
    const customer=act.customerNumber(items);
    assert.deepEqual(act.numbers('TMU00234','000765',customer),{shipment:'TMU00234',app:'000765',sender:'000987'});
    assert.throws(()=>act.customerNumber(items.filter(x=>x.str!=='000987')),/не найден номер/);
    assert.throws(()=>act.numbers('','000765',customer),/номер отправления/);
    assert.throws(()=>act.numbers('TMU00234','',customer),/номер АПП/);
    assert.throws(()=>act.numbers('TMU00234','000765',''),/Заказчик/);
});
