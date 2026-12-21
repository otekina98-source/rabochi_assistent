/* Parsing and matching for the local Ozon photo tool. Coordinate zones are
 * based on this site's existing Ozon picking-list reader. */
(function (root) {
    'use strict';
    const POST = /^\d{5,10}-\d{3,5}-\d{1,3}$/;
    const II = /^ii\d{8,16}$/;
    const compact = v => String(v ?? '').replace(/\s+/g, '');
    const key = v => compact(v).toLowerCase().replace(/[іı]/g, 'i');
    const trim = v => String(v ?? '').trim();
    const byPosition = (a, b) => b.y - a.y || a.x - b.x;

    function words(items) {
        return items.flatMap(it => {
            if (!it.transform || !it.str?.trim()) return [];
            const [,,,,x,y] = it.transform;
            return [...it.str.matchAll(/\S+/g)].map(m => ({
                text: m[0], y, x: x + (it.width || 0) * m.index / it.str.length
            }));
        });
    }

    function lines(input) {
        const result = [];
        for (const word of [...input].sort(byPosition)) {
            const last = result.at(-1);
            if (!last || Math.abs(last.y - word.y) > 2.5) result.push({y: word.y, words: [word]});
            else last.words.push(word);
        }
        return result.map(l => ({y: l.y, text: l.words.sort((a,b) => a.x - b.x).map(w => w.text).join(' ')}));
    }

    function assemblyRows(items) {
        const ws = words(items);
        // Sheet widths match the current Ozon A4 layout; use detected photo
        // heading when available so the page renderer can select its column.
        const header = ws.find(w => /^фото$/i.test(w.text) && w.x > 115 && w.x < 245 &&
            ws.some(v => /^артикул$/i.test(v.text) && v.x >= 390 && Math.abs(v.y-w.y) < 6));
        const postAt = w => {
            if (w.x < 25 || w.x >= 180 || (header && w.y >= header.y - 5)) return '';
            const glued = /^(\d{1,4})(\d{8}-\d{3,5}-\d{1,3})$/.exec(w.text);
            // The serial number can run into an eight-digit ID near the left edge.
            return glued && (w.x < 50 || !POST.test(w.text)) ? glued[2] : POST.test(w.text) ? w.text : '';
        };
        const anchors = ws.map(w => {
            const posting = postAt(w);
            // At the left edge a 9–10 digit posting may resemble a serial
            // concatenated with an eight-digit posting. Keep both until 1C is read.
            const fullPosting = posting && posting !== w.text && POST.test(w.text) ? w.text : '';
            return {...w, posting, fullPosting};
        }).filter(w => w.posting).sort(byPosition);
        return anchors.map((a, i) => {
            const hi = i ? (anchors[i-1].y + a.y) / 2 : Math.min(a.y + 42, header ? header.y - 5 : Infinity);
            const lo = anchors[i+1] ? (anchors[i+1].y + a.y) / 2 : -Infinity;
            const band = ws.filter(w => w.y <= hi && w.y > lo);
            const name = lines(band.filter(w => w.x >= 186 && w.x < 395))
                .map(l => l.text).join(' ').trim();
            const closest = (from, to, pattern) => band
                .filter(w => w.x >= from && w.x < to && Math.abs(w.y - a.y) < 32 && pattern.test(w.text))
                .sort((x,y) => Math.abs(x.y-a.y)-Math.abs(y.y-a.y))[0]?.text || '';
            const labelLines = lines(band.filter(w => w.x >= 25 && w.x < 186 && w.y <= a.y + 4));
            const ids = new Set(labelLines.flatMap(l =>
                [...l.text.replace(/[іı]/gi,'i').matchAll(/(?:^|\s)(ii\s*(?:\d\s*){7,15}\d)(?!\d)/gi)]
                    .map(m => key(m[1])).filter(id => II.test(id))));
            if (ids.size > 1) throw new Error('В строке ' + a.posting + ' несколько номеров ii.');
            return {posting:a.posting, ...(a.fullPosting && {fullPosting:a.fullPosting}), name, article:closest(395,480,/^[\p{L}\p{N}_.\/-]+$/u),
                qty:closest(480,535,/^[1-9]\d{0,3}$/), shkId:[...ids][0] || '',
                photo:null, bounds:{ hi,lo,y:a.y,left:header ? header.x - 12 : 122,right:201 }};
        });
    }

    function ticketCandidates(items) {
        const raw = items.map(it => trim(it.str)).filter(Boolean);
        const chunks = raw.map(key);
        const modern = new Set();
        for (let i=0; i<chunks.length; i++) {
            const a = chunks[i], b = chunks[i+1] || '';
            if (II.test(a)) modern.add(a);
            if (/^ii\d{4,12}$/.test(a) && /^\d{4}$/.test(b) && II.test(a+b)) modern.add(a+b);
        }
        for (const m of raw.join(' ').replace(/[іı]/gi,'i').matchAll(/(?:^|[^\w])(ii\s*\d{4,12}\s+\d{4})(?!\d)/gi))
            modern.add(key(m[1]));
        if (modern.size) return [...modern];
        const old = new Set();
        for (const m of raw.join(' ').matchAll(/(?:^|[^\d])((?:\d{5,10}|\d{3,7}\s+\d{1,6})\s*-\s*\d{3,5}\s*-\s*\d{1,3})(?!\d)/g)) {
            if (POST.test(key(m[1]))) old.add(key(m[1]));
        }
        for (const chunk of chunks) {
            if (POST.test(chunk)) old.add(chunk);
            const glued = /^(\d{5,10}-\d{3,5}-\d{1,3})\d{4}$/.exec(chunk);
            if (glued) old.add(glued[1]);
        }
        // Some labels store the two printed lines in reverse object order.
        // Reconstruct from neighbouring coordinates without using address digits.
        const visual = lines(words(items));
        visual.forEach(({text,y}, i) => {
            const tail = /^-\s*(\d{3,5})\s*-\s*(\d{1,3})$/.exec(text);
            if (!tail || !i || visual[i-1].y-y > 35) return;
            const head = key(visual[i-1].text);
            if (/^\d{5,10}$/.test(head)) old.add(head + '-' + tail[1] + '-' + tail[2]);
        });
        return [...old];
    }

    function inspectLabels(rows, pages) {
        const postings = new Map(), owners = new Map();
        for (const row of rows) {
            const post = key(row.posting), id = key(row.shkId);
            if (!postings.has(post)) postings.set(post, new Set());
            if (id) postings.get(post).add(id);
        }
        for (const [post, ids] of postings) {
            if (ids.size > 1) throw new Error('В отправлении ' + post + ' указаны разные ШК. PDF этикеток не создан.');
            const id = [...ids][0] || post;
            if (owners.has(id) && owners.get(id) !== post) {
                throw new Error('Один ШК указан для разных отправлений: ' + id + '. PDF этикеток не создан.');
            }
            owners.set(id, post);
        }
        const pageIds = pages.map(page => [...new Set(page)]);
        const allIds = new Set(pageIds.flat());
        const wanted = new Map(), legacy = new Set();
        for (const [id, post] of owners) {
            // A legacy label prints the full posting number instead of the ii
            // identifier. Never fall back if an ii page is actually present.
            const actual = id !== post && !allIds.has(id) && POST.test(post) && allIds.has(post)
                ? post : id;
            wanted.set(actual, post);
        }
        const positions = new Map(), extras = [];
        pageIds.forEach((page, i) => {
            const matches = page.filter(id => wanted.has(id));
            if (matches.length !== 1) { extras.push(i+1); return; }
            const list = positions.get(matches[0]) || [];
            list.push(i);
            positions.set(matches[0],list);
        });
        const problems = [];
        const order = [...wanted].map(([id, post]) => {
            const found = positions.get(id) || [];
            if (found.length !== 1) problems.push(id + (found.length ? ' (повтор)' : ' (нет)'));
            else if (id === post) legacy.add(post);
            return found[0];
        });
        const error = extras.length || problems.length || pages.length !== wanted.size
            ? 'Этикетки не полностью совпадают. PDF не создан. ' +
                (problems.length ? 'Номера: ' + problems.slice(0,12).join(', ') + '. ' : '') +
                (extras.length ? 'Неоднозначные или лишние страницы: ' + extras.slice(0,20).join(', ') + '.' : '')
            : '';
        return { order, legacy, error };
    }

    function planLabels(rows, pages) {
        const plan = inspectLabels(rows, pages);
        if (plan.error) throw new Error(plan.error);
        return plan.order;
    }

    function priceMap(grids) {
        for (const grid of grids) {
            let from=0, sku=0, name=1;
            for (let i=0;i<Math.min(grid.length,20);i++) {
                const a=grid[i].findIndex(x => /^(артикул|арт\.?|код)/i.test(trim(x)));
                const n=grid[i].findIndex(x => /^(наименование|номенклатура|название|товар)/i.test(trim(x)));
                if (a>=0 && n>=0 && a!==n) { from=i+1; sku=a; name=n; break; }
            }
            const map=new Map();
            for (const r of grid.slice(from)) {
                if (trim(r[sku]) && trim(r[name]) && !map.has(key(r[sku]))) map.set(key(r[sku]),trim(r[name]));
            }
            if (map.size) return map;
        }
        throw new Error('В прайсе нет пар «артикул + наименование».');
    }

    function ordersMap(grids) {
        for (const grid of grids) {
            for (let i=0;i<Math.min(grid.length,25);i++) {
                const cols=grid[i].map(key);
                const doc=cols.findIndex(x => /^(?:номердокумента|№документа)$/.test(x));
                const tel=cols.findIndex(x => /^телефон1$/.test(x));
                const comment=cols.findIndex(x => x==='комментарий');
                if (doc<0 || (tel<0 && comment<0)) continue;
                const map=new Map(), conflict = new Set();
                for (const r of grid.slice(i+1)) {
                    const post=tel>=0 ? key(r[tel]) :
                        key(/(?:id|ид)\s*отправления\s*[:=№#]?\s*(\d{5,10}-\d{3,5}-\d{1,3})(?!\d)/i.exec(trim(r[comment]))?.[1]);
                    const num=trim(r[doc]);
                    if (!POST.test(post) || !num) continue;
                    if (map.has(post) && map.get(post)!==num) conflict.add(post);
                    else map.set(post,num);
                }
                for (const id of conflict) map.delete(id);
                if (map.size || conflict.size) return map;
            }
        }
        throw new Error('Нет пар «номер документа + отправление». Проверьте столбцы «Телефон 1» и «Номер документа», или «Комментарий» с ID отправления.');
    }

    function prepareRows(rows, price, orders) {
        const resolved = rows.map(({fullPosting,...r}) => {
            if (!fullPosting || !orders.has(key(fullPosting))) return r;
            // Do not guess a 1C document if both variants exist in the same file.
            return {...r, posting:fullPosting, ...(orders.has(key(r.posting)) && {ambiguousDoc:true})};
        });
        const labels = new Map();
        for (const r of resolved) {
            if (!labels.has(r.posting)) labels.set(r.posting, new Set());
            if (r.shkId) labels.get(r.posting).add(r.shkId);
        }
        return resolved.map(({bounds,...r}) => {
            const name1c = price.get(key(r.article));
            const batch = labels.get(r.posting);
            const shkId = batch.size === 1 ? [...batch][0] : r.shkId;
            return {...r, shkId, name1c:name1c || r.name, miss:!name1c, docNum:r.ambiguousDoc ? '' : orders.get(key(r.posting)) || '',
                legacy:!shkId};
        }).sort((a,b) => a.name1c.localeCompare(b.name1c,'ru'));
    }

    const api={assemblyRows,ticketCandidates,planLabels,inspectLabels,priceMap,ordersMap,prepareRows};
    if (typeof module==='object' && module.exports) module.exports=api;
    else root.OzonPicking=api;
})(globalThis);
