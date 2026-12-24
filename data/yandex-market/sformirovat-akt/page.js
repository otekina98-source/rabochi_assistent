(function(){
'use strict';
const $=id=>document.getElementById(id);
const core=globalThis.ActByExcel;
const generator=globalThis.YmActCreate, exporter=globalThis.YmActCreatePDF;
let revision=0,templateRevision=0,bytes=null,busy=false;
const fontUrl=new URL('../podpis-etiketok/DejaVuSans.ttf',document.currentScript.src);
function ready(){
    $('run').disabled=busy||!$('act').files.length||!$('excel').files.length||!$('sender-number').value||
        !['shipment-number','app-number'].every(key=>generator.validNumber($(key).value));
}
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function invalidate() {
    revision++;
    bytes=null;
    $('result').hidden=true;
    $('download').hidden=true;
    status('');
    ready();
}
async function readSender(file,seq){
    $('sender-help').textContent='Читаю строку «Заказчик»…';
    let task;
    try{
        const data=new Uint8Array(await file.arrayBuffer());
        if(seq!==templateRevision)return;
        task=pdfjsLib.getDocument({data,useSystemFonts:true});
        const document=await task.promise, page=await document.getPage(1);
        const customer=generator.customerNumber((await page.getTextContent()).items);
        if(seq!==templateRevision)return;
        $('sender-number').value=customer;
        $('sender-help').textContent='Взят из строки «Заказчик»';
    }catch(error){
        if(seq===templateRevision){
            $('sender-help').textContent='Не удалось прочитать номер из PDF';
            status(error.message||'Не удалось прочитать PDF образца.',true);
        }
    }finally{
        try{await task?.destroy();}catch{}
        if(seq===templateRevision)ready();
    }
}
for(const key of ['shipment-number','app-number']){
    const input=$(key), help=$(key==='shipment-number'?'shipment-help':'app-help'), fallback=help.textContent;
    input.addEventListener('input',()=>{
        const invalid=!!input.value.trim()&&!generator.validNumber(input.value);
        input.setAttribute('aria-invalid',String(invalid));
        help.textContent=invalid?'Введите номер без пробелов и знака №.':fallback;
        invalidate();
    });
}
for(const [key,ext,format] of [
    ['act',/\.pdf$/i,'PDF'],
    ['excel',/\.xlsx?$/i,'Excel (.xlsx или .xls)']
]) {
    const input=$(key),zone=$(key+'-zone');
    input.addEventListener('change',()=>{
        if(key==='act'){
            templateRevision++;
            $('sender-number').value='';
            $('sender-help').textContent='Берётся из строки «Заказчик»';
        }
        if(input.files.length&&!ext.test(input.files[0].name)){
            input.value='';
            zone.classList.remove('has-file');
            invalidate();
            status('Для этой плашки нужен файл '+format+'.',true);
            return;
        }
        zone.classList.toggle('has-file',!!input.files.length);
        invalidate();
        if(key==='act'&&input.files.length)void readSender(input.files[0],templateRevision);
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
async function crop(page,top,bottom){
    const viewport=page.getViewport({scale:5});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width);
    canvas.height=Math.ceil((bottom-top)*5);
    try {
        await page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport,annotationMode:0,transform:[1,0,0,1,0,-top*5],background:'#fff'}).promise;
        const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
        if(!blob) throw new Error('Не удалось сохранить шапку или подписи из исходного акта.');
        return new Uint8Array(await blob.arrayBuffer());
    } finally { canvas.width=canvas.height=0; }
}
$('run').addEventListener('click',async()=>{
    if($('run').disabled)return;
    const seq=++revision, actFile=$('act').files[0], file=$('excel').files[0];
    const date=generator.dateParts();
    const shipment=$('shipment-number').value, app=$('app-number').value;
    $('result').hidden=true;$('download').hidden=true;bytes=null;busy=true;ready();
    let task;
    try {
        status('Читаю Excel…');
        const book=XLSX.read(await file.arrayBuffer(),{type:'array'});
        const data=generator.read(book,XLSX);
        if(seq!==revision)return;
        status('Проверяю образец акта…');
        task=pdfjsLib.getDocument({data:new Uint8Array(await actFile.arrayBuffer()),useSystemFonts:true});
        const {doc,pages}=await exporter.readSource(task);
        const source=core.parse(pages), layout=generator.template(pages,source);
        exporter.verifyAnnotations(pages,source,layout,core.edges);
        const numbers=generator.numbers(shipment,app,layout.customerNumber);
        if(seq!==revision)return;
        status('Собираю новый PDF…');
        const response=await fetch(fontUrl);
        if(!response.ok)throw new Error('Не загрузился шрифт PDF, обновите страницу.');
        const pdf=await exporter.render({doc,source,layout,data,date,numbers,PDFLib,fontkit,fontBytes:await response.arrayBuffer(),crop,format:generator.format});
        if(seq!==revision)return;
        const {amount,weight,places}=data.totals;
        $('counts').textContent='Отправлений: '+data.rows.length+' · мест: '+places;
        $('totals').textContent='Стоимость: '+generator.format(amount,2)+' ₽ · вес: '+generator.format(weight,3,2)+' кг';
        $('note').textContent='Отправление №'+numbers.shipment+' · АПП №'+numbers.app+' · Отправитель №'+numbers.sender+' · Дата акта: '+date.number+' (МСК)';
        bytes={blob:new Blob([pdf],{type:'application/pdf'}),name:numbers.app.replaceAll('/','-')};
        $('result').hidden=false;$('download').hidden=false;status('Готово. Перед печатью проверьте список и итоги.');
    }catch(error){if(seq===revision) status(error.message||'Не удалось обработать файлы.',true);}
    finally{try{await task?.destroy();}catch{}busy=false;ready();}
});
$('download').addEventListener('click',()=>{
    if(!bytes)return;
    const href=URL.createObjectURL(bytes.blob);
    const a=Object.assign(document.createElement('a'),{href,download:'Акт приёма-передачи '+bytes.name+'.pdf'});
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
});
})();
