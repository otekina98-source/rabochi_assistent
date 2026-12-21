/* Local Ozon photo tool. Uploaded documents never leave the browser. */
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const files = { docx:null, shk:null, price:null, orders:null };
    const tokens = {};
    let running = false, result = null;
    pdfjsLib.GlobalWorkerOptions.workerSrc = '../../../vendor/pdfjs-4.10.38/pdf.worker.min.mjs';

    function status(key, message, kind = '') {
        const node = $(key + 'Status');
        node.textContent = message;
        node.className = 'status' + (kind ? ' ' + kind : '');
    }

    function updateStart() {
        $('startBtn').disabled = running || Object.values(files).some(value => !value);
    }

    function clearResult() {
        result = null;
        for (const id of ['downloadBtn','downloadShkBtn','downloadPickingPdfBtn']) $(id).disabled = true;
        $('resultsSection').classList.add('hidden');
        $('warningsSection').classList.add('hidden');
        $('warningsBox').replaceChildren();
    }

    function progress(value, message) {
        $('progressSection').classList.remove('hidden');
        $('progressText').textContent = message;
        $('progressPercent').textContent = value + '%';
        $('progressFill').style.width = value + '%';
    }

    function connectUpload(key, parse) {
        const input = $(key + 'FileInput'), area = $(key + 'UploadArea');
        const open = async file => {
            if (!file || running) return;
            const token = Symbol(key);
            tokens[key] = token;
            files[key] = null;
            clearResult();
            updateStart();
            area.classList.remove('loaded');
            $(key + 'FileName').textContent = file.name;
            status(key,'Читаем файл…');
            try {
                const value = await parse(file, text => { if (tokens[key] === token) status(key,text); });
                if (tokens[key] !== token) return;
                files[key] = value;
                area.classList.add('loaded');
                status(key,value.message,'success');
            } catch (error) {
                if (tokens[key] === token) status(key,'Ошибка: ' + error.message,'error');
                console.error(error);
            } finally { updateStart(); }
        };
        input.addEventListener('change', () => { const file=input.files[0]; input.value=''; void open(file); });
        area.addEventListener('dragover', e => { e.preventDefault(); area.classList.add('dragover'); });
        area.addEventListener('dragleave', () => area.classList.remove('dragover'));
        area.addEventListener('drop', e => {
            e.preventDefault();
            area.classList.remove('dragover');
            void open(e.dataTransfer?.files[0]);
        });
    }

    // The operator list gives the image position after PDF translations,
    // including images wrapped in a Form XObject and inline PNGs/JPEGs.
    async function imageBoxes(page) {
        const {OPS,Util}=pdfjsLib;
        const {fnArray,argsArray}=await page.getOperatorList();
        let m=[1,0,0,1,0,0];
        const stack=[], boxes=[];
        function add(transform) {
            const corners=[[0,0],[1,0],[0,1],[1,1]].map(p=>Util.applyTransform(p,transform));
            const xs=corners.map(p=>p[0]), ys=corners.map(p=>p[1]);
            const left=Math.min(...xs), right=Math.max(...xs), low=Math.min(...ys), high=Math.max(...ys);
            if (right-left>=12 && high-low>=12) boxes.push({left,right,low,high,x:(left+right)/2,y:(low+high)/2});
        }
        fnArray.forEach((op,i) => {
            const args=argsArray[i];
            if (op===OPS.save || op===OPS.paintFormXObjectBegin) {
                stack.push(m);
                if (op===OPS.paintFormXObjectBegin && args?.[0]?.length===6) m=Util.transform(m,args[0]);
            } else if (op===OPS.restore || op===OPS.paintFormXObjectEnd) {
                if (stack.length) m=stack.pop();
            } else if (op===OPS.transform) m=Util.transform(m,args);
            else if ([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintJpegXObject].includes(op)) add(m);
            else if (op===OPS.paintImageXObjectRepeat) {
                const [,scaleX,scaleY,positions]=args;
                for(let j=0;j<positions.length;j+=2) add(Util.transform(m,[scaleX,0,0,scaleY,positions[j],positions[j+1]]));
            } else if (op===OPS.paintInlineImageXObjectGroup) {
                for (const im of args[1] || []) if(im.transform) add(Util.transform(m,im.transform));
            }
        });
        return boxes;
    }

    async function photosForPage(page, rows) {
        if (!rows.length) return;
        const boxes = await imageBoxes(page);
        const selected = rows.map(r => {
            const b=r.bounds;
            const candidates=boxes.filter(o => o.x>=b.left && o.x<=b.right && o.y<=b.hi && o.y>b.lo &&
                Math.abs(o.y-b.y)<52 && o.right-o.left<130 && o.high-o.low<130);
            return candidates.sort((x,y) => (y.right-y.left)*(y.high-y.low)-(x.right-x.left)*(x.high-x.low))[0];
        });
        if (!selected.some(Boolean)) return;
        const geometry=page.getViewport({scale:1});
        const scale=Math.min(2.5,3500/Math.max(geometry.width,geometry.height));
        const viewport=page.getViewport({scale});
        const canvas=document.createElement('canvas'), crop=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
        try {
            await page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport}).promise;
            for (const [i,box] of selected.entries()) {
                if(!box) continue;
                const [x0,y0,x1,y1]=viewport.convertToViewportRectangle([box.left,box.low,box.right,box.high]);
                const x=Math.max(0,Math.floor(Math.min(x0,x1))), y=Math.max(0,Math.floor(Math.min(y0,y1)));
                const w=Math.min(canvas.width,Math.ceil(Math.max(x0,x1)))-x;
                const h=Math.min(canvas.height,Math.ceil(Math.max(y0,y1)))-y;
                if(w<2 || h<2) continue;
                crop.width=w; crop.height=h;
                crop.getContext('2d').drawImage(canvas,x,y,w,h,0,0,w,h);
                const png=await new Promise(resolve => crop.toBlob(resolve,'image/png'));
                if (png) rows[i].photo={bytes:new Uint8Array(await png.arrayBuffer()),ext:'png',w,h};
            }
        } finally { canvas.width=0; crop.width=0; }
    }

    async function readAssembly(file, report) {
        const task=pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),useSystemFonts:true,isEvalSupported:false});
        const seen = new Map(), duplicates=new Set();
        let noPhotoPages=0;
        try {
            const doc=await task.promise;
            for(let i=1;i<=doc.numPages;i++) {
                report('Лист сборки: страница ' + i + ' из ' + doc.numPages);
                const page=await doc.getPage(i);
                const rows=OzonPicking.assemblyRows((await page.getTextContent()).items);
                try { await photosForPage(page,rows); }
                catch(error) { noPhotoPages++; console.warn('Фото не прочитаны со страницы ' + i); }
                for(const row of rows) {
                    // One posting may contain several positions. Keep distinct rows;
                    // retain the earlier behavior for completely identical repeats.
                    const id=JSON.stringify([row.posting,row.fullPosting,row.article,row.name,row.qty,row.shkId]);
                    const previous=seen.get(id);
                    if (previous) {
                        duplicates.add(row.posting);
                        if (!previous.photo && row.photo) previous.photo=row.photo;
                    } else seen.set(id,row);
                }
                page.cleanup();
            }
            const rows=[...seen.values()];
            if(!rows.length) throw new Error('Не нашёл номера отправлений. Проверьте, что загружен лист сборки Ozon, а не скан.');
            const n=rows.filter(r=>r.photo).length;
            return {rows, message:'Отправлений: ' + new Set(rows.map(r=>r.posting)).size + ', позиций: ' + rows.length + ', с фото: ' + n +
                (duplicates.size ? ', одинаковых повторов: ' + duplicates.size : '') +
                (noPhotoPages ? ', страниц с ошибкой чтения фото: ' + noPhotoPages : '')};
        } finally { await task.destroy(); }
    }

    async function readTickets(file, report) {
        const buffer=new Uint8Array(await file.arrayBuffer());
        const task=pdfjsLib.getDocument({data:buffer.slice(),disableFontFace:true,isEvalSupported:false});
        try {
            const doc=await task.promise, pages=[];
            for(let i=1;i<=doc.numPages;i++) {
                report('Этикетки: страница ' + i + ' из ' + doc.numPages);
                pages.push(OzonPicking.ticketCandidates((await (await doc.getPage(i)).getTextContent()).items));
            }
            return { buffer,pages,message:'Страниц: ' + pages.length + ', найден номер: ' + pages.filter(p=>p.length).length };
        } finally { await task.destroy(); }
    }

    async function readWorkbook(file, fn, label) {
        const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
        const grids=wb.SheetNames.map(name=>XLSX.utils.sheet_to_json(wb.Sheets[name],
            {header:1,raw:false,defval:''}));
        const map=fn(grids);
        return {map, message:label + ': ' + map.size};
    }

    function warn(message) {
        const p=document.createElement('p');
        p.textContent=message;
        $('warningsBox').append(p);
        $('warningsSection').classList.remove('hidden');
    }

    function render(showAll = false) {
        const rows=result.rows, body=$('resultsBody'), table=document.createDocumentFragment();
        const limit=showAll ? rows.length : 100;
        for(const r of rows.slice(0,limit)) {
            const tr=document.createElement('tr');
            const fields=[r.docNum,r.posting,r.name,r.name1c,r.article,r.shkId||r.posting,r.photo?'Есть':'—'];
            fields.forEach((value,i) => {
                const td=document.createElement('td');
                td.textContent=value || '—';
                if(i===2 || i===3) td.classList.add('name-cell');
                tr.append(td);
            });
            table.append(tr);
        }
        body.replaceChildren(table);
        $('showAllBtn').textContent='Показать все строки (' + rows.length + ')';
        $('showAllBtn').classList.toggle('hidden',rows.length<=limit);
    }

    async function build() {
        if ($('startBtn').disabled) return;
        running=true;
        updateStart();
        clearResult();
        progress(5,'Сортируем строки по наименованию 1С…');
        try {
            const rows=OzonPicking.prepareRows(files.docx.rows,files.price.map,files.orders.map);
            const conflicting = new Map();
            for (const row of rows) {
                if (!conflicting.has(row.posting)) conflicting.set(row.posting, new Set());
                if (row.shkId) conflicting.get(row.posting).add(row.shkId);
            }
            const unsafe = [...conflicting].filter(([, ids]) => ids.size > 1).map(([id]) => id);
            if (unsafe.length) throw new Error('У одного отправления указаны разные ШК. Проверьте лист сборки: ' +
                unsafe.slice(0, 10).join(', ') + '.');
            let plan, planError;
            try {
                plan=OzonPicking.inspectLabels(rows,files.shk.pages);
                for (const row of rows) {
                    if (plan.legacy.has(row.posting)) {
                        row.shkId='';
                        row.legacy=true;
                    }
                }
            } catch(error) {
                planError=error;
            }
            progress(38,'Формируем лист подбора Excel…');
            const xlsx=await buildOzonXlsx(rows,JSZip);
            let labels=null, labelsCount=0;
            try {
                if (planError) throw planError;
                if (plan.error) throw new Error(plan.error);
                const order=plan.order;
                progress(75,'Переставляем страницы этикеток…');
                const source=await PDFLib.PDFDocument.load(files.shk.buffer);
                const labelPdf=await PDFLib.PDFDocument.create();
                for(const p of await labelPdf.copyPages(source,order)) labelPdf.addPage(p);
                labels=new Blob([await labelPdf.save()],{type:'application/pdf'});
                labelsCount=order.length;
            } catch(error) {
                warn('PDF этикеток недоступен. Лист подбора можно скачать отдельно. ' + error.message);
            }
            result={rows,xlsx,labels};
            const missingDoc=rows.filter(r=>!r.docNum).length, missingPhoto=rows.filter(r=>!r.photo).length;
            const missingName=rows.filter(r=>r.miss).length;
            $('summary').textContent='Строк: ' + rows.length + ' · Фото: ' + (rows.length-missingPhoto) + ' · Этикеток: ' + labelsCount;
            const ambiguousDoc=rows.filter(r=>r.ambiguousDoc).length;
            if(ambiguousDoc) warn('Для ' + ambiguousDoc + ' поз. в 1С есть и полный, и сокращённый вариант отправления. Номера документов не подставлены.');
            if(missingDoc>ambiguousDoc) warn('Без номера документа 1С: ' + (missingDoc-ambiguousDoc) + ' (проверьте файл заказов).');
            if(missingName) warn('Нет наименования 1С: ' + missingName + ' (взято название из листа сборки).');
            if(missingPhoto) warn('Фото в листе сборки не найдено для ' + missingPhoto + ' строк.');
            render();
            for(const id of ['downloadBtn','downloadPickingPdfBtn']) $(id).disabled=false;
            $('downloadShkBtn').disabled=!labels;
            $('resultsSection').classList.remove('hidden');
            progress(100,'Готово');
        } catch(error) {
            warn(error.message);
            console.error(error);
        } finally {
            $('progressSection').classList.add('hidden');
            running=false;
            updateStart();
        }
    }

    function download(blob,name) {
        const link=document.createElement('a');
        const href=URL.createObjectURL(blob);
        link.href=href; link.download=name;
        document.body.append(link); link.click(); link.remove();
        setTimeout(()=>URL.revokeObjectURL(href),30000);
    }

    connectUpload('docx',readAssembly);
    connectUpload('shk',readTickets);
    connectUpload('price',f=>readWorkbook(f,OzonPicking.priceMap,'Товаров в прайсе'));
    connectUpload('orders',f=>readWorkbook(f,OzonPicking.ordersMap,'Заказов в 1С'));
    $('startBtn').addEventListener('click',build);
    $('showAllBtn').addEventListener('click',()=>render(true));
    $('downloadBtn').addEventListener('click',()=>{ if(result) download(result.xlsx,'Лист подбора.xlsx'); });
    $('downloadShkBtn').addEventListener('click',()=>{ if(result?.labels) download(result.labels,'ШК по порядку.pdf'); });
    PickingPDF.bind('downloadPickingPdfBtn',()=>PickingPDF.ozonImages(result.rows,result.rows,
        result.rows.filter(r=>r.legacy).map(r=>r.posting)));
})();
