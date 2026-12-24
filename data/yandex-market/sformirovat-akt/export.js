(function(root){
'use strict';
async function readSource(task){
    const doc=await task.promise, pages=[];
    if(doc.numPages>250)throw new Error('В образце слишком много страниц.');
    const form=await doc.getFieldObjects();
    if(form&&Object.keys(form).length)throw new Error('Используйте неподписанный PDF из Маркета без полей формы.');
    for(let i=1;i<=doc.numPages;i++){
        const pg=await doc.getPage(i), [left,bottom,right,top]=pg.view;
        if(left||bottom||pg.userUnit!==1)throw new Error('Нужен оригинальный PDF акта формата A4.');
        const annotations=(await pg.getAnnotations()).map(a=>({type:a.subtype,id:a.id,popup:a.popupRef,x0:a.rect?.[0],x1:a.rect?.[2],top:top-a.rect?.[3],bottom:top-a.rect?.[1]}));
        pages.push({width:right,height:top,rotate:pg.rotate,items:(await pg.getTextContent()).items,annotations});
    }
    return {doc,pages};
}
function verifyAnnotations(pages,source,layout,edges){
    // Marked source rows are being replaced. Other annotations could alter
    // retained information or represent signing; never silently drop them.
    const allGood=pages.every((p,i)=>{
        const isRowHighlight=a=>a.type==='Highlight'&&
            a.x0>=edges[0]&&a.x1<=edges.at(-1)&&a.top>=(i===0?layout.tableEnd:0)&&
            i<source.footerPage&&a.bottom<=(i===source.footerPage-1?source.end:source.height);
        const popups=new Set(p.annotations.filter(isRowHighlight).map(a=>a.popup).filter(Boolean));
        return p.annotations.every(a=>isRowHighlight(a)||(a.type==='Popup'&&popups.has(a.id)));
    });
    if(!allGood)throw new Error('В образце есть пометки вне таблицы или подпись. Нужен неподписанный PDF из Маркета.');
}
async function render({doc,source,layout,data,date,numbers,PDFLib,fontkit,fontBytes,crop,format}){
    const pdf=await PDFLib.PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const font=await pdf.embedFont(fontBytes,{subset:true});
    const {width:w,height:h,end}=source, {bodyStart,tableEnd,footerEnd}=layout;
    const src=await doc.getPage(1), sig=await doc.getPage(source.footerPage);
    const body=await pdf.embedPng(await crop(src,bodyStart,tableEnd));
    const repeated=await pdf.embedPng(await crop(src,source.top,tableEnd));
    const footer=await pdf.embedPng(await crop(sig,end,footerEnd));
    // Grid-line centers of the standard A4 Market act, in PDF points.
    const edge=[59.142,82.758,171.462,304.518,374.214,465.798,502.086,534.918];
    const center=edge.slice(1).map((right,i)=>(edge[i]+right)/2), ink=PDFLib.rgb(.10,.10,.10);
    const rowHeight=11.52, totalHeight=11.52, gap=12, footerHeight=footerEnd-end;
    let page,y;
    function write(text,x,baseline,maxWidth,size=7,align='center'){
        while(size>5.5&&font.widthOfTextAtSize(text,size)>maxWidth)size-=.25;
        const width=font.widthOfTextAtSize(text,size);
        if(width>maxWidth)throw new Error('В таблице есть значение, которое не помещается в ячейку.');
        const start=align==='left'?x:align==='right'?x-width:x-width/2;
        page.drawText(text,{x:start,y:h-baseline,font,size,color:ink});
    }
    function rule(x1,y1,x2,y2){
        page.drawLine({start:{x:x1,y:h-y1},end:{x:x2,y:h-y2},thickness:.576,color:ink});
    }
    function rowBox(height,borders=edge){
        for(const x of borders)rule(x,y,x,y+height);
        rule(edge[0],y+height,edge.at(-1),y+height);
    }
    function image(img,at,height){page.drawImage(img,{x:0,y:h-at-height,width:w,height});}
    function newPage(first=false){
        page=pdf.addPage([w,h]);
        if(first){
            image(body,bodyStart,tableEnd-bodyStart);
            const title=layout.title.text.replace(/№.*$/,'№'+numbers.shipment+' от '+date.written);
            write(title,w/2,layout.title.y,w-100,layout.title.h);
            const left=layout.act.text.split('№')[0].trim();
            const right=layout.sender.text.split('№')[0].trim();
            write(left+' №'+numbers.app,layout.act.x,layout.act.y,190,layout.act.h,'left');
            write(right+' №'+numbers.sender,layout.sender.x+layout.sender.w,layout.sender.y,190,layout.sender.h,'right');
            y=tableEnd;
        }else{
            const height=tableEnd-source.top;
            image(repeated,24,height);
            y=24+height;
        }
        rule(edge[0],y,edge.at(-1),y);
    }
    newPage(true);
    const needed=totalHeight+gap+footerHeight;
    for(const [i,row] of data.rows.entries()){
        const last=i===data.rows.length-1;
        if(y+rowHeight+(last?needed:0)>h-20)newPage();
        if(y+rowHeight+(last?needed:0)>h-20)throw new Error('Блок подписей не помещается. Нужен стандартный образец акта.');
        rowBox(rowHeight);
        const vals=[String(i+1),row.id,row.id,format(row.amount,2),format(row.amount,2),format(row.weight,3,2),String(row.places)];
        vals.forEach((v,j)=>write(v,center[j],y+8.5,edge[j+1]-edge[j]-4));
        y+=rowHeight;
    }
    rowBox(totalHeight,[edge[0],...edge.slice(3)]);
    write('ИТОГО:',edge[3]-4,y+8.5,edge[3]-edge[0]-7,7,'right');
    const {amount,weight,places}=data.totals;
    [format(amount,2),format(amount,2),format(weight,3,2),String(places)].forEach((v,i)=>write(v,center[i+3],y+8.5,edge[i+4]-edge[i+3]-4));
    image(footer,y+totalHeight+gap,footerHeight);
    if(source.continuationPage!==null){
        const original=await PDFLib.PDFDocument.load(await doc.getData(),{updateMetadata:false});
        const [tail]=await pdf.copyPages(original,[source.continuationPage-1]);
        pdf.addPage(tail);
    }
    pdf.setTitle('Акт приёма-передачи №'+numbers.app);
    return pdf.save();
}
const api={readSource,verifyAnnotations,render};
if(typeof module==='object'&&module.exports)module.exports=api;else root.YmActCreatePDF=api;
})(globalThis);
