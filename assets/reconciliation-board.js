/* A view of the current, already checked result. No parsers or exports are called. */
(function () {
    'use strict';
    function plural(count, forms) {
        const last = count % 10, lastTwo = count % 100;
        return forms[lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2];
    }
    function verdict(mode, count, manual) {
        if (mode === 'ozon-cancel' && manual) {
            return count ? 'Точных совпадений: ' + count + ' · есть ручная проверка' : 'Нужна ручная проверка';
        }
        if (mode === 'ozon-cancel' || mode === 'yandex-cancel') {
            return count ? 'К отмене: ' + count : 'Совпадений для отмены нет';
        }
        return count ? count + ' ' + plural(count, ['расхождение', 'расхождения', 'расхождений']) : 'Всё сошлось';
    }
    function numberFromCell(cell) {
        const control = cell.querySelector('[data-order-number], .order-copy');
        return (control?.dataset.orderNumber ?? control?.textContent ?? cell.textContent).trim();
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = { verdict, numberFromCell };
        return;
    }
    const helper = document.querySelector('[data-reconciliation-next]');
    const result = helper?.closest('.reconciliation-result');
    const mode = helper?.dataset.reconciliationNext;
    const chips = mode === 'yandex-cancel';
    const tbody = document.getElementById(chips ? 'result' : 'resultsBody');
    const start = document.getElementById('startBtn') || document.querySelector('[onclick="findIntersection()"]');
    if (!result || !tbody || !start) return;

    function el(tag, className, value) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (value) node.textContent = value;
        return node;
    }
    function button(className, label) {
        const node = el('button', className, label);
        node.type = 'button';
        return node;
    }
    const board = el('section', 'ra-compare-board');
    board.hidden = true;
    board.setAttribute('aria-label', 'Табло сверки');
    const label = el('p', 'ra-compare-board__label');
    label.setAttribute('role', 'status');
    const enter = button('ra-compare-board__enter', 'Только результат');
    enter.hidden = true;
    const track = el('div', 'ra-compare-board__track');
    track.setAttribute('aria-hidden', 'true');
    track.append(el('span', 'ra-compare-board__parcel'));
    board.append(label, enter, track);
    result.before(board);

    const dialog = el('dialog', 'ra-compare-focus');
    dialog.setAttribute('aria-labelledby', 'ra-compare-focus-title');
    const header = el('header', 'ra-compare-focus__header');
    const heading = el('h2', '', 'Только результат');
    heading.id = 'ra-compare-focus-title';
    const subtitle = el('p', 'ra-compare-focus__subtitle');
    const exit = button('ra-compare-focus__exit', 'К сверке');
    exit.autofocus = true;
    const status = el('p', 'ra-compare-focus__status');
    status.setAttribute('role', 'status');
    const fallback = el('input', 'ra-compare-focus__fallback');
    fallback.type = 'text';
    fallback.readOnly = true;
    fallback.hidden = true;
    fallback.setAttribute('aria-label', 'Номер для ручного копирования');
    const list = el('ul', 'ra-compare-focus__list');
    const manualHint = el('p', 'ra-compare-focus__manual', 'В обычном результате есть отдельный список для ручной проверки. Эти номера не включены сюда.');
    manualHint.hidden = true;
    header.append(heading, exit, subtitle, manualHint, status, fallback);
    dialog.append(header, list);
    document.body.append(dialog);

    const review = document.getElementById('manualReview');
    let ready = false, checked = new Set(), frame = 0, copyVersion = 0;
    const column = mode === 'ozon-cancel' ? 1 : 0;
    const isCurrent = () => ready && !result.hasAttribute('data-work-result-stale') && !result.classList.contains('hidden') &&
        !window.WorkResultSafety?.inputsBlocked();
    const nodes = () => chips ? [...tbody.querySelectorAll('.order-chip')] :
        [...tbody.rows].filter(row => row.cells[column] && !row.cells[0].hasAttribute('colspan'));
    function invalidateView() {
        checked = new Set();
        copyVersion++;
        if (dialog.open) dialog.close();
    }
    const uploads = [...document.querySelectorAll('.status,[data-upload-state],.drop-zone')]
        .filter(node => !result.contains(node));
    function uploadBusy(node) {
        return !node.classList.contains('error') && node.dataset.uploadState !== 'error' &&
            (node.dataset.uploadState === 'loading' || !!node.querySelector('.dz-spinner') ||
            (!node.classList.contains('success') && /^\s*(?:⏳|чита(?:ю|ем|ется)|чтение|рендер|загружа|страница\s+\d)/iu.test(node.textContent)));
    }
    function paint() {
        frame = 0;
        const running = isCurrent() ? false : !!start.disabled;
        const loading = uploads.some(uploadBusy);
        const busy = running || loading;
        const current = isCurrent() && !busy;
        const count = current ? nodes().length : 0;
        const manual = !!review && !review.hidden;
        board.hidden = !busy && !current;
        board.dataset.state = busy ? 'busy' : count || (current && manual) ? 'attention' : 'ready';
        enter.hidden = !current || !count || typeof dialog.showModal !== 'function';
        const text = busy ? (running ? 'Сверяем заказы…' : 'Читаем файлы…') :
            current ? verdict(mode, count, manual) : '';
        if (label.textContent !== text) label.textContent = text;
        if (!current && dialog.open) dialog.close();
    }
    const requestPaint = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const observer = new MutationObserver(requestPaint);
    for (const node of uploads) observer.observe(node, {attributes:true, childList:true, characterData:true, subtree:true});
    observer.observe(result, {attributes:true, attributeFilter:['class', 'data-work-result-stale']});
    observer.observe(start, {attributes:true, attributeFilter:['disabled']});
    if (review) observer.observe(review, {attributes:true, attributeFilter:['hidden']});
    new MutationObserver(() => {
        ready = true;
        invalidateView();
        requestPaint();
    }).observe(tbody, {childList:true});
    start.addEventListener('click', requestPaint);

    async function copyNumber(number) {
        if (!dialog.open || !isCurrent()) return;
        const attempt = ++copyVersion;
        fallback.hidden = true;
        fallback.value = '';
        try {
            await navigator.clipboard.writeText(number);
            if (dialog.open && isCurrent() && attempt === copyVersion) status.textContent = 'Скопировано: ' + number;
        } catch (_) {
            if (!dialog.open || !isCurrent() || attempt !== copyVersion) return;
            status.textContent = 'Скопируйте выделенный номер вручную.';
            fallback.value = number;
            fallback.hidden = false;
            fallback.focus();
            fallback.select();
        }
    }
    enter.addEventListener('click', () => {
        if (!isCurrent() || dialog.open || typeof dialog.showModal !== 'function') return;
        const headers = chips ? [] : [...tbody.parentElement.querySelectorAll('thead th')].map(th => th.textContent.trim());
        const fragment = document.createDocumentFragment();
        const rows = nodes();
        if (!rows.length) return;
        for (const row of rows) {
            const number = chips ? row.textContent.trim() : numberFromCell(row.cells[column]);
            if (!number) continue;
            const item = el('li', 'ra-compare-focus__row');
            item.classList.toggle('is-checked', checked.has(row));
            const id = button('ra-compare-focus__number', number);
            id.setAttribute('aria-label', 'Скопировать номер ' + number);
            id.addEventListener('click', () => void copyNumber(number));
            const mark = el('label', 'ra-compare-focus__mark');
            const checkbox = el('input');
            checkbox.type = 'checkbox';
            checkbox.checked = checked.has(row);
            checkbox.setAttribute('aria-label', 'Проверен заказ ' + number);
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) checked.add(row);
                else checked.delete(row);
                item.classList.toggle('is-checked', checkbox.checked);
            });
            mark.append(checkbox, document.createTextNode('Проверено'));
            item.append(id, mark);
            if (!chips && mode !== 'ozon-cancel') {
                const meta = el('div', 'ra-compare-focus__meta');
                for (let i = 1; i < row.cells.length; i++) {
                    if (headers[i]) meta.append(el('span', '', headers[i] + ': ' + row.cells[i].textContent.trim()));
                }
                item.append(meta);
            }
            fragment.append(item);
        }
        if (!fragment.childNodes.length) return;
        list.replaceChildren(fragment);
        copyVersion++;
        status.textContent = '';
        fallback.value = '';
        fallback.hidden = true;
        subtitle.textContent = label.textContent + ' · нажми на номер, чтобы скопировать';
        manualHint.hidden = !review || review.hidden;
        dialog.showModal();
        list.scrollTop = 0;
    });
    exit.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
        if (dialog.open) return;
        copyVersion++;
        list.replaceChildren();
        status.textContent = '';
        fallback.value = '';
        fallback.hidden = true;
    });
    requestPaint();
})();
