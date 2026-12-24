(function(){
'use strict';
const $=id=>document.getElementById(id);
const core=globalThis.ActByExcel, exporter=globalThis.ActByExcelPDF;
let revision=0,bytes=null,busy=false;
const fontUrl=new URL('../podpis-etiketok/DejaVuSans.ttf',document.currentScript.src);
function ready(){$('run').disabled=busy||!$('act').files.length||!$('excel').files.length;}
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function invalidate() {
    revision++;
    bytes=null;
    $('result').hidden=true;
    $('download').hidden=true;
    status('');
    ready();
}
for(const [key,ext,format] of [
    ['act',/\.pdf$/i,'PDF'],
    ['excel',/\.xlsx?$/i,'Excel (.xlsx или .xls)']
]) {
    const input=$(key),zone=$(key+'-zone');
    input.addEventListener('change',()=>{
        if(input.files.length&&!ext.test(input.files[0].name)){
            input.value='';
            zone.classList.remove('has-file');
            invalidate();
            status('Для этой плашки нужен файл '+format+'.',true);
            return;
        }
        zone.classList.toggle('has-file',!!input.files.length);
        invalidate();
    });
    function highlight(e) {
        if(!Array.from(e.dataTransfer?.types||[]).includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect='copy';
        zone.classList.add('is-dragover');
    }
    zone.addEventListener('dragenter',highlight);
    zone.addEventListener('dragover',highlight);
    zone.addEventListener('dragleave',e=>{
        if(!zone.contains(e.relatedTarget)) zone.classList.remove('is-dragover');
    });
    zone.addEventListener('drop',e=>{
        e.preventDefault();
        zone.classList.remove('is-dragover');
        const files=e.dataTransfer?.files;
        if(!files?.length) return;
        if(files.length!==1||!ext.test(files[0].name)){
            status('Перетащи один файл '+format+' в эту плашку.',true);
            return;
        }
        input.files=files;
        input.dispatchEvent(new Event('change'));
    });
}
// When a document misses its drop zone, do not navigate away and lose inputs.
for(const type of ['dragover','drop']) document.addEventListener(type,e=>{
    if(Array.from(e.dataTransfer?.types||[]).includes('Files')) e.preventDefault();
});
async function crop(page,top,bottom,trimBottom=false){
    const scale=5,viewport=page.getViewport({scale});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width);
    canvas.height=Math.ceil((bottom-top)*scale);
    let output=canvas;
    try {
        const context=canvas.getContext('2d',{alpha:false,willReadFrequently:trimBottom});
        await page.render({canvasContext:context,viewport,transform:[1,0,0,1,0,-top*scale],background:'#fff'}).promise;
        if(trimBottom){
            const ink=exporter.inkHeight(context,canvas.width,canvas.height);
            if(!ink)throw new Error('В исходном акте не отобразился блок подписей.');
            const height=Math.min(canvas.height,ink+Math.ceil(2*scale));
            if(height<canvas.height){
                output=document.createElement('canvas');
                output.width=canvas.width;output.height=height;
                output.getContext('2d',{alpha:false}).drawImage(canvas,0,0,output.width,height,0,0,output.width,height);
            }
        }
        const blob=await new Promise(r=>output.toBlob(r,'image/png'));
        if(!blob) throw new Error('Не удалось сохранить шапку или подписи из исходного акта.');
        const bytes=new Uint8Array(await blob.arrayBuffer());
        return trimBottom ? {bytes,height:output.height/scale} : bytes;
    } finally { canvas.width=canvas.height=0; if(output!==canvas)output.width=output.height=0; }
}
const textIds=rows=>rows.map(r=>r.customer===r.executor?r.customer:r.customer+' / '+r.executor).join(', ');
$('run').addEventListener('click',async()=>{
    if($('run').disabled) return;
    const seq=++revision, actFile=$('act').files[0], file=$('excel').files[0];
    $('result').hidden=true;$('download').hidden=true;bytes=null;busy=true;ready();
    let task;
    try {
        status('Читаю Excel…');
        const book=XLSX.read(await file.arrayBuffer(),{type:'array'});
        const ids=core.workbook(book,XLSX);
        if(seq!==revision) return;
        task=pdfjsLib.getDocument({data:new Uint8Array(await actFile.arrayBuffer()),useSystemFonts:true});
        const {doc,pages}=await exporter.source(task,(n,max)=>{if(seq===revision) status('Читаю акт: '+n+' из '+max+' стр.');});
        const act=core.parse(pages), result=core.compare(act.rows,ids);
        if(seq!==revision) return;
        $('counts').textContent='В акте: '+act.rows.length+' · Остаётся: '+result.kept.length+' · Исключено: '+result.removed.length;
        $('totals').textContent='Мест по акту: '+result.places+(result.items===null?'':' · Товаров по Excel: '+result.items)+' · Вес: '+core.format(result.weight)+' кг · Стоимость: '+core.format(result.value)+' ₽ · Объявленная ценность: '+core.format(result.declared)+' ₽';
        $('note').textContent=act.weightDiff?'Вес пересчитан по значениям строк. Исходный общий вес отличается от суммы напечатанных строк на '+core.format(Math.abs(act.weightDiff))+' кг.':'';
        $('removed').textContent=textIds(result.removed);
        $('missing').textContent=result.missing.join(', ');
        $('removed-section').hidden=!result.removed.length;
        $('missing-section').hidden=!result.missing.length;
        $('result').hidden=false;
        if(result.missing.length||!result.kept.length){
            status(result.missing.length?'В акте не найдены '+result.missing.length+' заказов из Excel. Проверьте номера в файлах. PDF не создан.':'Совпадений нет. PDF не создан.',true);
            if(result.missing.length)$('missing-section').open=true;
            return;
        }
        status('Собираю новый PDF…');
        const r=await fetch(fontUrl);
        if(!r.ok) throw new Error('Не загрузился шрифт PDF, обновите страницу.');
        const pdf=await exporter.render({doc,act,result,PDFLib,fontkit,fontBytes:await r.arrayBuffer(),crop,core});
        if(seq!==revision) return;
        bytes=new Blob([pdf],{type:'application/pdf'});
        $('download').hidden=false;status('Готово. Перед печатью проверьте список и итоги.');
    } catch(e){if(seq===revision) status(e.message||'Не удалось обработать файлы.',true);}
    finally{try{await task?.destroy();}catch{}busy=false;ready();}
});
$('download').addEventListener('click',()=>{
    if(!bytes) return;
    const href=URL.createObjectURL(bytes);
    const a=Object.assign(document.createElement('a'),{href,download:'Акт по заказам из Excel.pdf'});
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
});
ready();
})();
