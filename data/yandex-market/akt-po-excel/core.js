/* Yandex Market's text-based 7-column acceptance act. Fail closed on other layouts. */
(function(root) {
'use strict';
const normalize = s => String(s ?? '').trim().replace(/\s+/gu,' ');
const bad = message => { throw new Error(message); };
const id = s => /^\d{5,24}$/.test(s);
const edges = [58,86,174,303,376,464,503,536];
const cent = [72,128.5,239,340,420,483.7,518.4];
function integer(s) {
    if (!/^\d+$/.test(s)) return null;
    const n=Number(s);
    return Number.isSafeInteger(n) ? n : null;
}
function fixed(s) {
    const n=normalize(s);
    if (!/^(?:\d+|\d{1,3}(?: \d{3})+),\d{2}$/.test(n)) return null;
    return integer(n.replace(/[ ,]/g,''));
}
function format(n) {
    const s=String(n).padStart(3,'0');
    return s.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,' ') + ',' + s.slice(-2);
}
function workbook(book,XLSX) {
    const sheets=[];
    for (const name of book.SheetNames) {
        const sheet=book.Sheets[name];
        const grid=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true});
        const found=[];
        for (let r=0;r<Math.min(grid.length,60);r++) {
            const h=grid[r].map(s=>normalize(s).toLowerCase());
            const cols=h.flatMap((s,i)=> /^идентификатор(?: мп)?$/.test(s) ? [i] : []);
            if (cols.length>1) bad('В Excel несколько столбцов «Идентификатор». Оставьте один.');
            if (cols.length) found.push({r,col:cols[0],qty:h.indexOf('количество')});
        }
        if(found.length>1) bad('В Excel несколько таблиц с идентификаторами. Оставьте одну.');
        if(found.length) sheets.push({grid,sheet,...found[0]});
    }
    if (sheets.length!==1) bad('Нужен один лист Excel со столбцом «Идентификатор» или «Идентификатор МП».');
    const {grid,sheet,r,col,qty}=sheets[0];
    const origin=XLSX.utils.decode_range(sheet['!ref']).s;
    const ids=new Map();
    for(let i=r+1;i<grid.length;i++) {
        const row=grid[i], value=row[col];
        const cell=sheet[XLSX.utils.encode_cell({r:origin.r+i,c:origin.c+col})];
        const raw=normalize(value), shown=normalize(cell?.w);
        const s=typeof value==='number' && /^0+\d+$/.test(shown) && shown.replace(/^0+(?=\d)/,'')===raw ? shown : raw;
        if (!s && (row.every(v=>!normalize(v)) || row.some(v=>/^(?:итого|всего):?$/i.test(normalize(v))))) continue;
        if(!id(s) || (typeof value==='number' && (!Number.isSafeInteger(value) || raw.length>15)))
            bad('Excel, строка '+(i+1)+': пустой или неверный идентификатор. Длинные номера храните как текст.');
        const q=qty<0 ? null : integer(normalize(row[qty]));
        const prev=ids.get(s);
        ids.set(s, !ids.has(s) ? q : q===null||prev===null ? null : prev+q);
    }
    if(!ids.size) bad('В Excel нет заказов.');
    return ids;
}
function buckets(items, height) {
    const groups=[];
    const sorted=items.filter(t=>normalize(t.str)).map(t=>({
        text:normalize(t.str), x:t.transform[4], y:height-t.transform[5], w:t.width, h:t.height
    })).sort((a,b)=>a.y-b.y||a.x-b.x);
    for(const t of sorted) {
        const g=groups.at(-1);
        if(g && Math.abs(g.y-t.y)<1.2) g.parts.push(t);
        else groups.push({y:t.y,parts:[t]});
    }
    return groups;
}
const matches = (t,re) => re.test(t.text);
function columns(parts) {
    const cells=Array.from({length:7},()=>[]);
    for (const p of parts) {
        const i=edges.findIndex((x,k)=>k<7&&p.x+p.w/2>=x&&p.x+p.w/2<edges[k+1]);
        if(i<0) return null;
        cells[i].push(p);
    }
    return cells.map(v=>v.sort((a,b)=>a.y-b.y||a.x-b.x).map(p=>p.text).join(' '));
}
// Market can put only the end of the signature block on its last sheet.
function isSignatureContinuation(parts) {
    const patterns=[
        /^[_() ]+$/,
        /^\(?подпись\)?$/i,
        /^\(?расшифровка\)?$/i,
        /^\(?реквизиты доверенности представителя Исполнителя\)?$/i
    ];
    return parts.length>0&&parts.every(t=>t.y>0&&t.y<120&&patterns.some(re=>re.test(t.text)))&&
        patterns.every(re=>parts.some(t=>re.test(t.text)));
}
function parse(pages) {
    if(!pages.length) bad('PDF не содержит страниц.');
    const {width,height}=pages[0];
    if(Math.abs(width-595)>2||Math.abs(height-842)>2||pages.some(p=>p.rotate||p.width!==width||p.height!==height))
        bad('Поддерживается портретный акт Яндекс Маркета формата А4.');
    const rows=[], numbered=new Set();
    let top,end,original,headBottom;
    const pageGroups=pages.map(p=>buckets(p.items,height));
    const first=pageGroups[0].flatMap(g=>g.parts);
    if(!first.length) bad('В PDF нет читаемого текста. Загрузите оригинальный акт из Яндекс Маркета: сканы не поддерживаются.');
    const header=first.find(t=>matches(t,/^№\s*Отправления в/i)&&t.x<175);
    if(!header || !first.some(t=>/акт при[её]ма-передачи/i.test(t.text)) ||
        ![/^(?:в\s+)?(?:системе\s+)?Заказчика$/i,/^Исполнителя$/i,/^Стоимость всех$/i,/^Объявленная$/i,/^Вес,?$/i,/^мест,?$/i]
            .every(re=>first.some(t=>Math.abs(t.y-header.y)<35&&matches(t,re))))
        bad('В PDF не найдена таблица отправлений в поддерживаемом формате акта Яндекс Маркета.');
    const headings=first.filter(t=>t.y>=header.y-15&&t.y<=header.y+29);
    const start=Math.min(...headings.map(t=>t.y-t.h));
    // The title, both barcodes, addressees and entire explanatory paragraph
    // are above the table; keep the original visual block, not a reconstruction.
    const intro=first.filter(t=>t.y<header.y-20).at(-1);
    if(!intro || start-intro.y<1) bad('Не удалось отделить шапку акта от таблицы.');
    top=Math.floor((start+intro.y)/2);
    headBottom=Math.max(...headings.map(t=>t.y))+2;
    const isTotal=t=>/^итого:?$/i.test(t.text);
    let footerPage=pageGroups.length-1, continuationPage=null;
    let last=pageGroups[footerPage].flatMap(g=>g.parts);
    if(footerPage>0&&!last.some(isTotal)&&isSignatureContinuation(last)) {
        continuationPage=footerPage+1;
        last=pageGroups[--footerPage].flatMap(g=>g.parts);
    }
    const totals=last.filter(isTotal);
    const close=last.find(t=>/^отправления передал/i.test(t.text));
    const accepted=last.find(t=>/^отправления принял/i.test(t.text));
    if(totals.length!==1||!close||!accepted||close.y-totals[0].y<19||Math.abs(accepted.y-close.y)>10)
        bad('Не удалось отделить итоговую строку и блок подписей.');
    const total=totals[0];
    end=Math.floor(Math.min(close.y-close.h,accepted.y-accepted.h)-2);
    const totalCells=columns(last.filter(t=>t.x>303&&Math.abs(t.y-total.y)<=7));
    if(!totalCells) bad('Не удалось прочитать итоговую строку.');
    original=[fixed(totalCells[3]),fixed(totalCells[4]),fixed(totalCells[5]),integer(totalCells[6])];
    if(original.some(v=>v===null)) bad('Не удалось прочитать суммы, вес или количество мест в исходном акте.');
    if(last.some(t=>t.y>total.y+7&&t.y<end)) bad('Между итоговой строкой и подписями найден неизвестный блок.');
    for(let j=0;j<=footerPage;j++) {
        const groups=pageGroups[j].filter(g=>(j>0||g.y>headBottom)&&(j<footerPage||g.y<total.y-7));
        const count=rows.length;
        for(const g of groups) {
            const c=columns(g.parts);
            const n=c&&integer(c[0]), declared=c&&fixed(c[3]), value=c&&fixed(c[4]), weight=c&&fixed(c[5]), places=c&&integer(c[6]);
            if(!c||n!==rows.length+1||!id(c[1])||!id(c[2])||[declared,value,weight,places].some(v=>v===null)||!places)
                bad('Страница '+(j+1)+': не удалось однозначно прочитать строку № '+(rows.length+1)+'. PDF не создан.');
            const key=c[1]+'|'+c[2];
            if(numbered.has(key)) bad('В акте повторяется строка одного отправления. Проверьте исходный PDF.');
            numbered.add(key);
            rows.push({customer:c[1],executor:c[2],declared,value,weight,places});
        }
        if(count===rows.length) bad('Страница '+(j+1)+': нет строк отправлений.');
    }
    const sums=sum(rows);
    if(sums.declared!==original[0]||sums.value!==original[1]||sums.places!==original[3]||
        Math.abs(sums.weight-original[2])>Math.ceil(rows.length/2))
        bad('Суммы прочитанных строк существенно расходятся с исходным итогом. PDF не создан.');
    return {rows,top,end,width,height,footerPage:footerPage+1,continuationPage,weightDiff:sums.weight-original[2]};
}
function sum(rows) {
    const out={declared:0,value:0,weight:0,places:0};
    for(const r of rows) for(const key of Object.keys(out)) {
        out[key]+=r[key];
        if(!Number.isSafeInteger(out[key])) bad('Слишком большое число в итогах.');
    }
    return out;
}
function compare(rows,ids,mode='both') {
    if(!['both','customer','executor'].includes(mode)) bad('Выберите столбец для сверки.');
    const counts=new Map(), kept=[], removed=[];
    for(const row of rows) {
        const keys=[...new Set(mode==='both'?[row.customer,row.executor]:[row[mode]])].filter(k=>ids.has(k));
        if(keys.length>1) bad('Два разных идентификатора из Excel совпали с одной строкой. Проверьте исходные файлы.');
        if(!keys.length) { removed.push(row); continue; }
        const k=keys[0];
        if(counts.has(k)) bad('Один идентификатор из Excel совпал с несколькими строками. Проверьте исходные файлы.');
        counts.set(k,ids.get(k));kept.push(row);
    }
    const missing=[...ids.keys()].filter(k=>!counts.has(k));
    const qty=[...counts.values()];
    return {kept,removed,missing,items:qty.includes(null)?null:qty.reduce((a,b)=>a+b,0),...sum(kept)};
}
const api={parse,workbook,compare,format,edges,cent};
if(typeof module==='object'&&module.exports) module.exports=api; else root.ActByExcel=api;
})(globalThis);
