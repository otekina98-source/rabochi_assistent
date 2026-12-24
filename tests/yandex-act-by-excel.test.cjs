const test=require('node:test');
const assert=require('node:assert/strict');
const XLSX=require('../vendor/xlsx-0.20.3.full.min.js');
const core=require('../data/yandex-market/akt-po-excel/core.js');
const row=(customer,executor,weight,places)=>({customer,executor,weight,places,declared:401,value:412});
test('act filter matches both columns by the complete ID, keeps source order, adds fixed-point totals',()=>{
    const rows=[row('010023','017000',19,2),row('010024','017001',20,1),row('010025','017002',33,4)];
    const ids=new Map([['017002',2],['010023',3],['10024',4]]);
    const result=core.compare(rows,ids);
    assert.deepEqual(result.kept,[rows[0],rows[2]]);
    assert.deepEqual(result.removed,[rows[1]]);
    assert.deepEqual(result.missing,['10024']);
    assert.deepEqual([result.places,result.items,result.weight,result.value,result.declared],[6,5,52,824,802]);
    assert.deepEqual(core.compare(rows,ids,'executor').kept,[rows[2]]);
    assert.equal(core.format(233957800),'2 339 578,00');
});
test('act filter never guesses an ambiguous row or duplicate match',()=>{
    const a=row('010023','017000',19,2), b=row('017000','018000',20,1);
    assert.throws(()=>core.compare([a,b],new Map([['017000',1]])),/несколькими/);
    assert.throws(()=>core.compare([a,b],new Map([['010023',1],['017000',1]])),/Два разных/);
});
test('Excel reads a named identifier column, aggregates quantities, keeps displayed leading zeroes',()=>{
    const w=XLSX.utils.book_new();
    const sheet=XLSX.utils.aoa_to_sheet([['Реестр'],['№','Идентификатор МП','Количество'],[1,'010003',2],[2,10004,3],[3,'010003',4],['Итого',null,9]]);
    sheet.B4.w='010004';
    XLSX.utils.book_append_sheet(w,sheet,'Лист1');
    assert.deepEqual([...core.workbook(w,XLSX)],[['010003',6],['010004',3]]);
    sheet.B3.v='1003x';
    assert.throws(()=>core.workbook(w,XLSX),/строка 3/);
});
function item(str,x,y,width=16,height=7){return {str,width,height,transform:[7,0,0,7,x,842-y]};}
function page(items){return {height:842,width:595,rotate:0,items};}
function pdfRows(){
    const headers=['Акт приема-передачи Отправления','(субподрядчик) принял следующие Отправления:','№ Отправления в','Заказчика','Исполнителя','Стоимость всех','Объявленная','Вес,','мест,'];
    const widths=[140,200,70,44,55,61,53,18,18], x=[140,59,94,105,213,389,314,475,507], y=[55,189,212,232,222,212,212,217,227];
    const head=headers.map((t,i)=>item(t,x[i],y[i],widths[i]));
    const cells=(values,base)=>values.map((t,k)=>item(t,[68,111,210,315,400,474,511][k],base));
    const a=cells(['1','010023','017000','5,01','6,02','0,19','2'],248);
    const b=cells(['2','010024','017001','8,92','9,03','0,19','1'],40);
    b.push(item('ИТОГО:',262,55),item('13,93',315,55),item('15,05',400,55),item('0,37',474,55),item('3',511,55),
        item('Отправления передал (Отправитель):',59,86,143),item('Отправления принял (Исполнитель):',329,86,135));
    return [page([...head,...a]),page(b)];
}
test('detects the seven-column act across page breaks and checks source totals',()=>{
    const pages=pdfRows();
    const a=core.parse(pages);
    assert.equal(a.rows.length,2);
    assert.equal(a.weightDiff,1);
    pages[1].items.find(t=>t.str==='15,05').str='15,04';
    assert.throws(()=>core.parse(pages),/расходятся/);
});
test('rejects broken sequence or unsupported scans rather than dropping a row',()=>{
    const pages=pdfRows();
    pages[1].items[0].str='3';
    assert.throws(()=>core.parse(pages),/строку № 2/);
    assert.throws(()=>core.parse([page([])]),/нет читаемого текста/);
});

test('accepts the customer header when the PDF groups «системе Заказчика» as one text run',()=>{
    const pages=pdfRows();
    const label=pages[0].items.find(t=>t.str==='Заказчика');
    label.str='системе Заказчика';
    label.transform[4]=89;
    label.width=76;
    assert.equal(core.parse(pages).rows.length,2);
    label.str='системе Получателя';
    assert.throws(()=>core.parse(pages),/не найдена таблица/);
});

function signaturePage(){
    return page([
        item('____(____)',59,35), item('(подпись)',75,43),item('(расшифровка)',130,43),
        item('(реквизиты доверенности представителя Исполнителя)',329,35,206),
        item('____(____)',329,52),item('(подпись)',375,60),item('(расшифровка)',433,60)
    ]);
}

test('reads totals on the penultimate page if only the sign-off continues on the last sheet',()=>{
    const pages=pdfRows();
    assert.equal(core.parse(pages).footerPage,2);
    assert.equal(core.parse(pages).continuationPage,null);
    pages.push(signaturePage());
    const act=core.parse(pages);
    assert.equal(act.rows.length,2);
    assert.equal(act.footerPage,2);
    assert.equal(act.continuationPage,3);
    assert.equal(act.weightDiff,1);
});

test('rejects unknown pages instead of treating them as signature continuations',()=>{
    for(const text of ['010024','Приложение','']) {
        const tail=text ? signaturePage() : page([]);
        if(text) tail.items.push(item(text,110,93));
        assert.throws(()=>core.parse([...pdfRows(),tail]),/итоговую строку/);
    }
    const pages=[...pdfRows(),signaturePage()];
    pages[1].items.find(t=>t.str==='15,05').str='15,04';
    assert.throws(()=>core.parse(pages),/расходятся/);
});

test('signature footer trims only blank trailing rows, preserving even a pale lower mark',()=>{
    const {inkHeight}=require('../data/yandex-market/akt-po-excel/export.js');
    const width=3,height=146;
    const context=last=>({getImageData(_x,y,w,span){
        const data=new Uint8ClampedArray(w*span*4).fill(255);
        if(last>=y&&last<y+span)data[((last-y)*w+2)*4+1]=254;
        return {data};
    }});
    assert.equal(inkHeight(context(25),width,height),26);
    assert.equal(inkHeight(context(145),width,height),146);
    assert.equal(inkHeight(context(-1),width,height),0);
});
