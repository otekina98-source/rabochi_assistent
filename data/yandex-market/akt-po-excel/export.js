(function(root) {
'use strict';
const headers=[['№','п/п'],['№ Отправления','в системе','Заказчика'],['№ Отправления в системе','Исполнителя','(субподрядчика)'],['Объявленная','ценность,','руб.'],['Стоимость всех','товаров в заказе,','руб.'],['Вес,','кг.'],['Кол-во','мест,','шт.']];
async function source(task,onProgress) {
    const doc=await task.promise, pages=[];
    if(doc.numPages>250) throw new Error('В этом акте слишком много страниц.');
    const form=await doc.getFieldObjects();
    if(form&&Object.keys(form).length) throw new Error('Интерактивный или подписанный PDF не поддерживается.');
    for(let i=1;i<=doc.numPages;i++) {
        const page=await doc.getPage(i), [left,bottom,right,top]=page.view;
        if(left||bottom||page.userUnit!==1) throw new Error('Необычный размер страницы. Нужен исходный PDF из Маркета.');
        if((await page.getAnnotations()).length) throw new Error('PDF с аннотациями не поддерживается. Загрузите оригинал из Маркета.');
        pages.push({width:right,height:top,rotate:page.rotate,items:(await page.getTextContent()).items});
        onProgress?.(i,doc.numPages);
    }
    return {doc,pages};
}
// Keep any mark, including faint print or a stamp, and trim only blank
// paper after the last painted row. Read small bands to bound memory.
function inkHeight(context,width,height) {
    for(let end=height;end>0;) {
        const start=Math.max(0,end-64),data=context.getImageData(0,start,width,end-start).data;
        for(let i=data.length-4;i>=0;i-=4) {
            if(data[i]!==255||data[i+1]!==255||data[i+2]!==255)
                return start+Math.floor(i/(width*4))+1;
        }
        end=start;
    }
    return 0;
}
async function render({doc, act, result, PDFLib, fontkit, fontBytes, crop, core}) {
    if(!result.kept.length || result.missing.length) throw new Error('PDF не сформирован: в акте должны найтись все заказы из Excel.');
    const pdf=await PDFLib.PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const font=await pdf.embedFont(fontBytes,{subset:true});
    const top=await pdf.embedPng(await crop(await doc.getPage(1),0,act.top));
    const footerRaster=await crop(await doc.getPage(act.footerPage),act.end,act.height,true);
    const footer=await pdf.embedPng(footerRaster.bytes);
    const {width:w,height:h}=act;
    const edge=core.edges, center=core.cent, ink=PDFLib.rgb(.12,.12,.12), line=PDFLib.rgb(.45,.45,.45);
    let page,y;
    function put(text,x,baseline,limit,size=8) {
        while(size>5.5 && font.widthOfTextAtSize(text,size)>limit) size-=.25;
        if(font.widthOfTextAtSize(text,size)>limit) throw new Error('Значение не помещается в ячейку.');
        const tw=font.widthOfTextAtSize(text,size);
        page.drawText(text,{x:x-tw/2,y:h-baseline,size,font,color:ink});
    }
    function rule(x1,y1,x2,y2) {
        page.drawLine({start:{x:x1,y:h-y1},end:{x:x2,y:h-y2},thickness:.45,color:line});
    }
    function box(height, borders=edge) {
        for(const x of borders) rule(x,y,x,y+height);
        rule(edge[0],y+height,edge.at(-1),y+height);
    }
    function newPage(first=false) {
        page=pdf.addPage([w,h]);
        if(first) page.drawImage(top,{x:0,y:h-act.top,width:w,height:act.top});
        y=first?act.top+3:26;
        rule(edge[0],y,edge.at(-1),y);
        box(41);
        headers.forEach((texts,i)=>texts.forEach((t,j)=>put(t,(edge[i]+edge[i+1])/2,y+24+(j-(texts.length-1)/2)*10,edge[i+1]-edge[i]-4,7.5)));
        y+=41;
    }
    const split=act.continuationPage!==null;
    const fh=footerRaster.height, rowHeight=split?11:12, gap=split?7:12;
    const footerHeight=20+gap+fh;
    const lastRowFitsNewPage=67+rowHeight+footerHeight<=h-15;
    newPage(true);
    for(const [i,row] of result.kept.entries()) {
        const last=i===result.kept.length-1;
        if(y+rowHeight>h-33 || (last&&lastRowFitsNewPage&&y+rowHeight+footerHeight>h-15)) newPage();
        box(rowHeight);
        const vals=[String(i+1),row.customer,row.executor,core.format(row.declared),core.format(row.value),core.format(row.weight),String(row.places)];
        vals.forEach((t,k)=>put(t,center[k],y+rowHeight-3,edge[k+1]-edge[k]-5));
        y+=rowHeight;
    }
    if(y+footerHeight>h-15) newPage();
    if(y+footerHeight>h-15) throw new Error('Блок подписей не помещается на странице. PDF не создан.');
    box(20,[edge[0],...edge.slice(3)]);
    put('ИТОГО:',edge[3]-4-font.widthOfTextAtSize('ИТОГО:',8)/2,y+13,edge[3]-edge[0]-5);
    [core.format(result.declared),core.format(result.value),core.format(result.weight),String(result.places)].forEach((t,i)=>put(t,center[i+3],y+13,edge[i+4]-edge[i+3]-5));
    page.drawImage(footer,{x:0,y:h-y-footerHeight,width:w,height:fh});
    if(split) {
        const original=await PDFLib.PDFDocument.load(await doc.getData(),{updateMetadata:false});
        const [tail]=await pdf.copyPages(original,[act.continuationPage-1]);
        pdf.addPage(tail);
    }
    pdf.setTitle('Акт приёма-передачи · сверено с Excel');
    return await pdf.save();
}
const api={source,render,inkHeight};
if(typeof module==='object'&&module.exports) module.exports=api; else root.ActByExcelPDF=api;
})(globalThis);
