/* PDF export for the completed picking list. All conversion stays in the browser. */
(function (root) {
    'use strict';
    const fontUrl = typeof document === 'object' && document.currentScript
        ? new URL('../data/yandex-market/podpis-etiketok/DejaVuSans.ttf', document.currentScript.src) : null;
    let fontBytes;
    const column = (label, weight) => ({ label, weight });
    const doc = column('№ документа', 0.75), article = column('Артикул', 0.9);
    const photo = column('Фото', 0.9), lc = column('Наименование ЛК', 1.75);
    const oneC = column('Наименование 1С', 1.95), posting = column('Номер отправления', 1.25);
    const barcode = column('Номер ШК', 1.25), sticker = column('Стикер', 0.9);
    const qty = column('Кол-во', 0.47), task = column('№ задания', 0.95);
    const pic = image => image?.bytes?.length ? { image } : '';
    const highlight = (value, fill) => ({ value, fill });
    const labelValue = (value, rule) => ({ value, labelRule: rule });
    const missing = (value, flag) => flag ? highlight(value, 'yellow') : value;

    function wildberries(rows, withoutImages) {
        return {
            title: 'Лист подбора · Wildberries',
            columns: withoutImages ? [doc, task, oneC, article, sticker]
                : [doc, task, photo, lc, oneC, article, sticker, column('Этикетка', 1)],
            rows: rows.map(r => [r.docNum, r.num, ...(!withoutImages ? [pic(r.photo), r.name] : []),
                missing(r.name1c, r.miss), r.article, labelValue(r.sticker, 'wb'), ...(!withoutImages ? [pic(r.label)] : [])])
        };
    }

    function ozonImages(rows, sourceRows, labelPages) {
        const labels = new Map((sourceRows || []).map(r => [r.posting, r.shkId || '']));
        const clean = s => String(s || '').replace(/\s+/g, '');
        const legacy = new Set(Array.from(labelPages || [], clean).filter(s => /^\d{5,10}-\d{3,5}-\d{1,3}$/.test(s)));
        const hasQty = rows.some(r => r.qty && r.qty !== '1');
        return {
            title: 'Лист подбора · Ozon',
            columns: [doc, posting, photo, lc, oneC, article, ...(hasQty ? [qty] : []), barcode],
            rows: rows.map(r => [
                r.docNum, r.posting, pic(r.photo), r.name, missing(r.name1c, r.miss), r.article,
                ...(hasQty ? [r.qty] : []),
                labelValue(clean(labels.get(r.posting) || r.posting), 'ozon')
            ].map(cell => !labels.get(r.posting) && legacy.has(clean(r.posting))
                ? { ...(typeof cell === 'object' && cell ? cell : { value: cell }), fill: 'green' } : cell))
        };
    }

    function ozonStickers(rows, validLabel) {
        return {
            title: 'Лист подбора · Ozon',
            columns: [posting, article, column('Товар', 3), barcode],
            rows: rows.map(r => [r.num, r.article, r.name, labelValue(validLabel.test(r.labelId || '') ? r.labelId : r.num, 'ozon-both')]
                .map(cell => r.legacySticker || !r.fromPrice
                    ? { ...(typeof cell === 'object' && cell ? cell : { value: cell }), fill: r.legacySticker ? 'green' : 'yellow' } : cell))
        };
    }

    function yandex(rows) {
        return {
            title: 'Заказы и наименования · Яндекс Маркет',
            columns: [column('Заказ', 1), column('SKU', 1), column('Название товара', 3)],
            rows: rows.map(r => [missing(r.orderId, r.qty > 1), r.sku, r.name])
        };
    }

    function wrap(value, font, width, size) {
        const lines = [];
        for (const paragraph of String(value ?? '').replace(/\t/g, ' ').split(/\r?\n/)) {
            let line = '';
            for (const word of paragraph.trim().split(/\s+/)) {
                const next = line ? line + ' ' + word : word;
                if (font.widthOfTextAtSize(next, size) <= width) { line = next; continue; }
                if (line) lines.push(line);
                line = '';
                for (const ch of word) {
                    if (line && font.widthOfTextAtSize(line + ch, size) > width) {
                        lines.push(line); line = '';
                    }
                    line += ch;
                }
            }
            lines.push(line);
        }
        return lines;
    }

    async function render(model, lib, fontkit, bytes) {
        if (!model.rows.length) throw new Error('В листе нет строк для экспорта.');
        const pdf = await lib.PDFDocument.create();
        pdf.setTitle(model.title);
        pdf.registerFontkit(fontkit);
        // Full embedding preserves the mapping from glyphs to searchable Unicode.
        const font = await pdf.embedFont(bytes);
        const landscape = model.columns.length > 4;
        const [width, height] = landscape ? [841.89, 595.28] : [595.28, 841.89];
        const margin = 30, bottom = 38, pad = 5, size = 9, step = 12;
        const total = model.columns.reduce((sum, c) => sum + c.weight, 0);
        const numberLabel = '№';
        const numberWidth = Math.max(28, Math.ceil(Math.max(font.widthOfTextAtSize(numberLabel, size),
            String(model.rows.length).length * font.widthOfTextAtSize('0', size)) + 2 * pad));
        const dataWidth = width - 2 * margin - numberWidth;
        const widths = [numberWidth, ...model.columns.map(c => dataWidth * c.weight / total)];
        const labels = [numberLabel, ...model.columns.map(c => c.label)];
        const header = labels.map((label, i) => wrap(label, font, widths[i] - 2 * pad, size));
        const headerHeight = Math.max(...header.map(lines => lines.length)) * step + 2 * pad;
        const ink = lib.rgb(0.08, 0.13, 0.20), grid = lib.rgb(0.77, 0.80, 0.84);
        const colors = { white: lib.rgb(1, 1, 1), band: lib.rgb(0.96, 0.97, 0.98),
            head: lib.rgb(0.89, 0.92, 0.96), green: lib.rgb(0.87, 0.94, 0.84), yellow: lib.rgb(1, 0.95, 0.78) };
        let page, y;
        function box(x, w, h, color) {
            page.drawRectangle({ x, y: y - h, width: w, height: h, color, borderColor: grid, borderWidth: 0.45 });
        }
        function lineText(text, x, at, rule) {
            if (!text) return;
            const re = rule === 'wb' ? /^(.*?)(\d{4})$/ :
                rule === 'ozon' ? /^(ii\d*)(\d{4})$/i :
                rule === 'ozon-both' ? /^(ii\d*)(\d{4})$|^(\d{1,6})(\d{4})(-\d{3,5}-\d{1,3})$/i : null;
            const match = re?.exec(text);
            if (!match) { page.drawText(text, { x, y: at, font, size, color: ink }); return; }
            const [lead, marked] = match[1] !== undefined
                ? [match[1], match[2]] : [match[3], match[4]];
            page.drawText(text, { x, y: at, font, size, color: ink });
            const start = x + font.widthOfTextAtSize(lead, size);
            page.drawLine({ start: { x: start, y: at - 2 },
                end: { x: start + font.widthOfTextAtSize(marked, size), y: at - 2 },
                color: ink, thickness: 1 });
        }
        function newPage() {
            page = pdf.addPage([width, height]);
            page.drawText(model.title, { x: margin, y: height - margin - 14, font, size: 15, color: ink });
            y = height - margin - 28;
            let x = margin;
            header.forEach((lines, i) => {
                box(x, widths[i], headerHeight, colors.head);
                lines.forEach((line, j) => lineText(line, x + pad, y - pad - size - j * step));
                x += widths[i];
            });
            y -= headerHeight;
        }
        const embedded = new WeakMap();
        const repeatedPhotos = new Map();
        async function embed(image, cellWidth) {
            if (!image) return null;
            let entry = embedded.get(image);
            if (!entry) {
                try {
                    const bytes = image.bytes;
                    const png = bytes[0] === 137 && bytes[1] === 80;
                    // Sample for an inexpensive key, then verify every byte on
                    // a hit. Identical images share one PDF resource.
                    let hash = 2166136261;
                    const step = Math.max(1, Math.floor(bytes.length / 128));
                    for (let i = 0; i < bytes.length; i += step) hash = Math.imul(hash ^ bytes[i], 16777619);
                    const key = bytes.length + ':' + hash;
                    const candidates = repeatedPhotos.get(key) || [];
                    const same = candidates.find(c => bytes.every((v,i) => v === c.bytes[i]));
                    if (same) entry = same.entry;
                    else {
                        entry = await (png ? pdf.embedPng(bytes) : pdf.embedJpg(bytes));
                        candidates.push({ bytes, entry });
                        repeatedPhotos.set(key, candidates);
                    }
                    embedded.set(image, entry);
                } catch (_) {
                    return null;
                }
            }
            const scale = Math.min((cellWidth - pad * 2) / entry.width, 78 / entry.height, 1);
            return { entry, width: entry.width * scale, height: entry.height * scale };
        }
        newPage();
        for (const [index, row] of model.rows.entries()) {
            if (index && index % 64 === 0 && typeof document === 'object')
                await new Promise(resolve => setTimeout(resolve, 0));
            const cells = await Promise.all(widths.map(async (_, i) => {
                // Add the number only at render time; a continued row keeps its original number.
                const cell = i === 0 ? index + 1 : row[i - 1];
                const data = (cell && typeof cell === 'object') ? cell : { value: cell };
                const image = await embed(data.image, widths[i]);
                return { ...data, image, lines: wrap(data.image && !image ? 'Нет изображения' : data.value, font, widths[i] - 2 * pad, size) };
            }));
            const count = Math.max(...cells.map(c => c.lines.length));
            const pictureHeight = Math.max(0, ...cells.map(c => c.image?.height || 0));
            const fullHeight = Math.max(count * step, pictureHeight) + 2 * pad;
            const pageCapacity = height - margin - 28 - headerHeight - bottom;
            if (fullHeight <= pageCapacity && y - fullHeight < bottom) newPage();
            let offset = 0;
            while (offset < count) {
                if (y - bottom < Math.max(step, offset ? 0 : pictureHeight) + 2 * pad) newPage();
                const take = Math.min(count - offset, Math.floor((y - bottom - 2 * pad) / step));
                const rowHeight = Math.max(take * step, offset ? 0 : pictureHeight) + 2 * pad;
                let x = margin;
                cells.forEach((c, i) => {
                    box(x, widths[i], rowHeight, colors[c.fill] || (index % 2 ? colors.band : colors.white));
                    if (!offset && c.image) {
                        page.drawImage(c.image.entry, { x: x + (widths[i] - c.image.width) / 2,
                            y: y - pad - c.image.height, width: c.image.width, height: c.image.height });
                    }
                    c.lines.slice(offset, offset + take).forEach((line, j) =>
                        lineText(line, x + pad, y - pad - size - j * step, c.lines.length === 1 ? c.labelRule : null));
                    x += widths[i];
                });
                offset += take;
                y -= rowHeight;
            }
        }
        const pages = pdf.getPages();
        pages.forEach((p, i) => {
            const footer = `Стр. ${i + 1} из ${pages.length}`;
            p.drawText(footer, { x: width - margin - font.widthOfTextAtSize(footer, size), y: 22, font, size, color: ink });
        });
        return pdf.save();
    }

    function bind(buttonId, getModel, filename = 'Лист_подбора.pdf') {
        const button = document.getElementById(buttonId);
        if (!button) return;
        let busy = false;
        button.addEventListener('click', async () => {
            if (busy) return;
            busy = true;
            const label = button.textContent;
            button.textContent = 'Готовим PDF…';
            button.setAttribute('aria-busy', 'true');
            try {
                const model = getModel();
                if (!fontBytes) fontBytes = fetch(fontUrl).then(r => {
                    if (!r.ok) throw new Error('Не удалось загрузить шрифт для PDF.');
                    return r.arrayBuffer();
                }).catch(error => { fontBytes = null; throw error; });
                const bytes = await render(model, root.PDFLib, root.fontkit, await fontBytes);
                if (!button.isConnected || button.disabled || button.closest('[hidden], .hidden, [data-work-result-stale]')) return;
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
                link.download = filename;
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
            } catch (error) {
                console.error(error);
                root.alert('Не удалось скачать PDF: ' + error.message);
            } finally {
                button.textContent = label;
                button.removeAttribute('aria-busy');
                busy = false;
            }
        });
    }

    function mirror(buttonId, sourceId) {
        const button = document.getElementById(buttonId);
        const source = document.getElementById(sourceId);
        const sync = () => { button.disabled = source.disabled; };
        sync();
        new MutationObserver(sync).observe(source, { attributes: true, attributeFilter: ['disabled'] });
    }

    const api = { bind, mirror, render, wildberries, ozonImages, ozonStickers, yandex };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.PickingPDF = api;
})(typeof globalThis === 'object' ? globalThis : this);
