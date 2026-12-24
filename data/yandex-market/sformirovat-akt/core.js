(function(root){
'use strict';
const bad=message=>{throw new Error(message);};
const norm=x=>String(x??'').trim().replace(/\s+/gu,' ');
const label=x=>norm(x).toLowerCase().replace(/ё/g,'е');
const fields=[
    ['Идентификатор / Идентификатор МП',/^(идентификатор|идентификатор мп)$/],
    ['Сумма',/^сумма$/],
    ['Вес товаров брутто',/^(вес товаров брутто|вес брутто|вес)(?:,? кг\.?)?$/],
    ['Количество',/^(количество|кол-во|количество мест|кол-во мест)$/]
];
const totalRe=/^(?:всего|итого):?$/i;
function scaled(value,precision){
    const s=norm(value);
    if(!/^(?:\d+|\d{1,3}(?: \d{3})+)(?:[,.]\d+)?$/.test(s)) return null;
    const [whole,fraction='']=s.replace(/ /g,'').split(/[,.]/);
    if(fraction.replace(/0+$/,'').length>precision) return null;
    const v=Number(whole+fraction.slice(0,precision).padEnd(precision,'0'));
    return Number.isSafeInteger(v)?v:null;
}
function format(value,precision,min=precision){
    const digits=String(value).padStart(precision+1,'0');
    if(!precision) return digits.replace(/\B(?=(\d{3})+(?!\d))/g,' ');
    const whole=digits.slice(0,-precision).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
    const fraction=digits.slice(-precision).replace(/0+$/,'').padEnd(min,'0');
    return whole+(fraction?','+fraction:'');
}
function read(book,xlsx){
    const candidates=[], partial=[];
    for(const name of book.SheetNames){
        const sheet=book.Sheets[name];
        if(!sheet?.['!ref']) continue;
        const range=xlsx.utils.decode_range(sheet['!ref']);
        if(range.e.r-range.s.r>100000||range.e.c-range.s.c>1000) bad('Слишком большая область Excel. Оставьте таблицу с заказами.');
        const grid=xlsx.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true});
        for(const [index,row] of grid.slice(0,60).entries()){
            const headers=row.map(label);
            const cols=fields.map(([,re])=>headers.flatMap((s,i)=>re.test(s)?[i]:[]));
            if(!cols[0].length)continue;
            partial.push(cols);
            if(cols.every(group=>group.length)){
                if(cols.some(group=>group.length!==1))bad('В Excel есть одинаковые столбцы для акта. Оставьте по одному нужному столбцу.');
                candidates.push({sheet,grid,range,index,cols:cols.map(arr=>arr[0])});
            }
        }
    }
    if(!candidates.length){
        const missing=(partial[0]?fields.filter((_,i)=>!partial[0][i].length):fields).map(([name])=>name);
        bad('В Excel не найдены столбцы: '+missing.join(', ')+'.');
    }
    if(candidates.length!==1) bad('В Excel найдено несколько таблиц заказов. Оставьте одну.');
    const {sheet,grid,range,index,cols}=candidates[0];
    const rows=[], seen=new Set(), totals={amount:0,weight:0,places:0};
    for(let i=index+1;i<grid.length;i++){
        const row=grid[i], [raw,amount,weight,places]=cols.map(c=>row[c]);
        if(row.every(v=>!norm(v))||(!norm(raw)&&row.some(v=>totalRe.test(norm(v)))))continue;
        const fail=(field,msg)=>bad('Excel, строка '+(range.s.r+i+1)+': '+field+' '+msg+'.');
        let id=norm(raw);
        if(typeof raw==='number'){
            const cell=sheet[xlsx.utils.encode_cell({r:range.s.r+i,c:range.s.c+cols[0]})];
            const shown=norm(cell?.w);
            if(!Number.isSafeInteger(raw)||id.length>15) fail('идентификатор','нужно сохранить в Excel как текст');
            if(/^0+\d+$/.test(shown)&&shown.replace(/^0+(?=\d)/,'')===id)id=shown;
        }
        if(!/^\d{5,24}$/.test(id))fail('идентификатор','пустой или не является номером заказа');
        if(seen.has(id))fail('идентификатор','уже встречался в реестре');
        const record={id,amount:scaled(amount,2),weight:scaled(weight,3),places:scaled(places,0)};
        if(record.amount===null)fail('сумма','должна быть числом с точностью до копеек');
        if(record.weight===null)fail('вес','должен быть числом в кг с точностью до грамма');
        if(record.places===null||record.places<=0)fail('количество','должно быть целым числом больше нуля');
        rows.push(record);
        seen.add(id);
        for(const key of Object.keys(totals)){
            totals[key]+=record[key];
            if(!Number.isSafeInteger(totals[key]))bad('Слишком большое число в итогах.');
        }
    }
    if(!rows.length)bad('В Excel нет заказов.');
    if(rows.length>15000)bad('В одном акте поддерживается до 15 000 заказов.');
    return {rows,totals};
}
function customerNumber(items){
    const parts=items.filter(v=>norm(v.str)&&Array.isArray(v.transform)).map(v=>({text:norm(v.str),x:v.transform[4],y:v.transform[5]}));
    const starts=parts.filter(v=>/^Заказчик(?:\s*:|$)/i.test(v.text)&&v.x>=40&&v.x<150);
    if(starts.length!==1)bad('В образце не удалось однозначно прочитать строку «Заказчик».');
    const start=starts[0];
    const line=parts.filter(v=>Math.abs(v.y-start.y)<1.2&&v.x>=start.x).sort((a,b)=>a.x-b.x).map(v=>v.text).join(' ');
    const match=line.match(/^Заказчик\s*:[^№]+№\s*(\d{1,24})\s*$/i);
    if(!match)bad('В строке «Заказчик» не найден номер после знака №.');
    return match[1];
}
function validNumber(input){
    return /^[\p{L}\p{N}][\p{L}\p{N}._/-]{0,29}$/u.test(String(input??'').trim());
}
function numbers(shipment,app,customer){
    if(!validNumber(shipment))bad('Введите номер отправления: до 30 букв, цифр, точек, дефисов или слешей без пробелов.');
    if(!validNumber(app))bad('Введите номер АПП: до 30 букв, цифр, точек, дефисов или слешей без пробелов.');
    if(!/^\d{1,24}$/.test(customer))bad('Загрузите образец с номером в строке «Заказчик».');
    return {shipment:String(shipment).trim(),app:String(app).trim(),sender:customer};
}
function dateParts(now=new Date()){
    const tz='Europe/Moscow';
    const pieces=Object.fromEntries(new Intl.DateTimeFormat('ru-RU',{timeZone:tz,day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(now).map(p=>[p.type,p.value]));
    const number=pieces.day+'.'+pieces.month+'.'+pieces.year;
    const months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    return {number,written:Number(pieces.day)+' '+months[Number(pieces.month)-1]+' '+pieces.year};
}
const footerAllowed=t=>/^[_() ]+$|^\(?подпись\)?$|^\(?расшифровка\)?$|^\(?реквизиты доверенности представителя Исполнителя\)?$|^Отправления передал\s*\(Отправитель\):$|^Отправления принял\s*\(Исполнитель\):$/i.test(t);
function template(pages,source){
    const items=p=>p.items.filter(v=>norm(v.str)).map(v=>({text:norm(v.str),x:v.transform[4],y:p.height-v.transform[5],h:v.height,w:v.width}));
    const first=items(pages[0]);
    const title=first.find(v=>/^Акт при[её]ма-передачи Отправления\s*№/i.test(v.text)&&v.y<65);
    const act=first.find(v=>/^(?:АПП|Акт)\s*№/i.test(v.text)&&v.x<310&&v.y>100&&v.y<114);
    const sender=first.find(v=>/^Отправитель\s*№/i.test(v.text)&&v.x>310&&v.y>100&&v.y<114);
    if(!title||!act||!sender||Math.abs(act.y-sender.y)>1.5)bad('Не удалось распознать заголовок и номера под штрих-кодами. Нужен оригинальный PDF акта из Маркета.');
    const bodyStart=Math.ceil(Math.max(act.y,sender.y)+2);
    if(first.some(v=>v.y<bodyStart+5&&v!==act&&v!==sender&&v!==title))bad('У образца отличается шапка. Ничего не изменено.');
    const head=first.find(v=>/^шт\.$/i.test(v.text)&&v.x>500&&v.y>source.top+10&&v.y<source.top+56);
    const tableEnd=head&&Math.ceil(head.y+2.7);
    if(!tableEnd||!first.some(v=>v.text==='1'&&v.x<85&&v.y>tableEnd&&v.y<tableEnd+15))bad('Не найдена граница заголовков таблицы.');
    const footer=items(pages[source.footerPage-1]).filter(v=>v.y>=source.end);
    if(!footer.length||footer.some(v=>!footerAllowed(v.text)))bad('В конце акта найдено заполненное или нестандартное поле. Используйте неподписанный PDF из Маркета.');
    const footerEnd=Math.min(source.height,Math.ceil(Math.max(...footer.map(v=>v.y))+10));
    return {title,act,sender,bodyStart,tableEnd,footerEnd,customerNumber:customerNumber(pages[0].items)};
}
const api={read,format,dateParts,template,customerNumber,validNumber,numbers};
if(typeof module==='object'&&module.exports)module.exports=api;else root.YmActCreate=api;
})(globalThis);
