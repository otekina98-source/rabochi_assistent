/* Read-only coordination around the existing processing UI. */
(function (root) {
    'use strict';

    function createGate() {
        let revision = 0, pending = null, completed = null, ever = false;
        return {
            begin() {
                pending = revision;
                completed = null;
            },
            invalidate() {
                revision++;
                pending = null;
                completed = null;
            },
            complete() {
                if (pending === null || pending !== revision) return false;
                pending = null;
                completed = revision;
                ever = true;
                return true;
            },
            get fresh() { return completed !== null && completed === revision; },
            get ever() { return ever; }
        };
    }

    // Render raw input via textContent. For downloadable CSV, escape fields and
    // prevent cells originating in a document from becoming formulas.
    function csvCell(value, separator = ';') {
        let text = String(value ?? '');
        if (typeof value !== 'number' && /^[\s\uFEFF]*[=+@-]/.test(text)) text = "'" + text;
        return text.includes(separator) || /["\r\n]/.test(text)
            ? '"' + text.replace(/"/g, '""') + '"' : text;
    }
    function setText(element, value) { element.textContent = String(value ?? ''); }
    const api = { createGate, csvCell, setText };
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
        return;
    }
    root.WorkResultSafety = api;

    const route = document.body?.dataset.workTool ||
        /\/data\/[^/]+\/([^/]+)(?:\/|$)/.exec(location.pathname)?.[1];
    const byId = id => document.getElementById(id);
    const yandexCancel = route === 'otmeny';
    const courier = route === 'couriers';
    const sign = route === 'podpis-etiketok';
    const start = byId('startBtn') || byId('runBtn') || byId('btnStartProcess') ||
        byId('generateBtn') || (yandexCancel ? document.querySelector('[onclick="findIntersection()"]') : null);
    const area = byId('resultsSection') || byId('resultSection') ||
        (yandexCancel ? document.querySelector('.result-panel') : null);
    const marker = yandexCancel ? byId('result') : sign ? byId('resultStats') :
        route === 'vycherk-zakazov' ? byId('pdfStatus') : byId('summary') || byId('resultsBody');
    if (!start || (!area && !courier)) return;

    const gate = createGate();
    const optionalArea = sign ? byId('removedPlaque') : null;
    const hint = document.createElement('p');
    hint.className = 'work-result-freshness';
    hint.setAttribute('role', 'status');
    hint.hidden = true;
    start.insertAdjacentElement('afterend', hint);

    // Keep diagnostics, input controls and original visibility classes intact.
    function protectArea(node) { if (node) node.dataset.workResultStale = ''; }
    function revealArea(node) { if (node) delete node.dataset.workResultStale; }

    function hideResult() {
        protectArea(area);
        protectArea(optionalArea);
        if (courier) for (const modal of document.querySelectorAll('.preview-modal')) modal.remove();
    }
    function invalidate() {
        gate.invalidate();
        hideResult();
        if (gate.ever) {
            hint.textContent = 'Данные изменились. Запустите обработку заново, чтобы увидеть актуальный результат.';
            hint.hidden = false;
        }
    }

    let manualRegistry = false;

    function inputsBlocked() {
        return Array.from(document.querySelectorAll(
            '.status, [data-upload-state], .drop-zone'
        )).some(node => {
            if (node.closest('.results-section,.result-section,.result-panel')) return false;
            // Ozon accepts manual registry input as a deliberate fallback after
            // an invalid Excel upload. Only skip that single warning once the user edits.
            if (manualRegistry && node.id === 'reestrFileStatus' && node.classList.contains('error')) return false;
            const unsafe = node.classList.contains('error') || node.dataset.uploadState === 'error';
            const busy = node.dataset.uploadState === 'loading' || node.querySelector('.dz-spinner') ||
                (node.classList.contains('status') && !node.classList.contains('success') &&
                 /^\s*(?:⏳|чита(?:ю|ем|ется)|чтение|рендер|загружа|страница\s+\d)/iu.test(node.textContent));
            return !!(unsafe || busy);
        });
    }

    api.inputsBlocked = inputsBlocked;

    function cancelClick(event) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    document.addEventListener('click', event => {
        if (!(event.target instanceof Element)) return;
        const el = event.target;
        if (el.closest('#reestrReset,#labelsReset,#priceReset,#lkReset,[onclick="clearAll()"]')) {
            invalidate();
            return;
        }
        // Result exports outside the panel (the Яндекс cancellation page).
        if ((el.closest('[data-work-result-stale]') ||
             (yandexCancel && el.closest('[onclick="copyAll()"],[onclick="resetCopied()"]')) ||
             (courier && el.closest('.preview-modal .preview-actions'))) && !gate.fresh) {
            cancelClick(event);
            return;
        }
        if (!start.contains(el) || start.disabled) return;
        if (inputsBlocked()) {
            invalidate();
            hint.textContent = 'Дождитесь загрузки и проверьте сообщения у файлов, затем запустите обработку.';
            hint.hidden = false;
            cancelClick(event);
            return;
        }
        gate.begin();
        hideResult();
        hint.hidden = true;
    }, true);

    function relevantInput(el) {
        if (!(el instanceof Element) || area?.contains(el) || optionalArea?.contains(el) ||
            el.closest('.reconciliation-next,.preview-modal')) return false;
        return el.matches('input[type="file"],textarea:not([readonly])') ||
            (sign && el.matches('.settings-controls input,.settings-controls select, #settings input,#settings select')) ||
            (courier && el.matches('#statusFilter,[name="date"],[name="warehouse"]')) ||
            el.matches('[data-work-result-input]');
    }
    for (const type of ['input', 'change']) {
        document.addEventListener(type, event => {
            if (!relevantInput(event.target)) return;
            if (event.target.type === 'file' && (type !== 'change' || !event.target.files?.length)) return;
            if (route === 'list-reestr') {
                if (event.target.id === 'reestrText' && type === 'input' && event.isTrusted) manualRegistry = true;
                if (event.target.id === 'reestrFileInput' && type === 'change') manualRegistry = false;
            }
            invalidate();
        }, true);
    }
    document.addEventListener('drop', event => {
        if (event.dataTransfer?.files?.length && event.target instanceof Element &&
            event.target.closest('.upload-area,.drop-zone,.ozon-instruction,.reestr-panel,.postings-panel')) invalidate();
    }, true);

    function orientTables() {
        if (!area || !gate.fresh) return;
        for (const table of area.querySelectorAll('.table-wrapper')) {
            const overflow = table.scrollWidth > table.clientWidth + 2;
            if (overflow && !table.hasAttribute('tabindex')) {
                table.tabIndex = 0;
                table.setAttribute('aria-label', 'Таблица результатов: можно прокручивать по горизонтали');
                table.dataset.workTableScroll = '';
                const tip = document.createElement('p');
                tip.className = 'work-table-scroll-hint';
                tip.textContent = 'Если не все столбцы видны, прокрутите таблицу вправо.';
                table.before(tip);
            } else if (!overflow && table.hasAttribute('data-work-table-scroll')) {
                if (table.previousElementSibling?.classList.contains('work-table-scroll-hint')) table.previousElementSibling.remove();
                table.removeAttribute('tabindex');
                table.removeAttribute('aria-label');
                delete table.dataset.workTableScroll;
            }
        }
    }

    function reveal() {
        if (!gate.complete()) return;
        revealArea(area);
        revealArea(optionalArea);
        hint.hidden = true;
        requestAnimationFrame(() => {
            orientTables();
            // The original Ozon pages scroll immediately after rendering; the
            // panel was still guarded during that call, so restore that motion.
            if (gate.fresh && (route === 'sortirovka-LP-kartinki' || route === 'podbor-stickers')) {
                area?.scrollIntoView?.({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
            }
        });
    }
    // Each legacy workflow writes its summary only following a successful run.
    // Wait for this write rather than trusting that an old panel was still visible.
    const watch = new MutationObserver(records => {
        if (courier) {
            if (records.some(record => Array.from(record.addedNodes)
                .some(node => node instanceof Element && node.matches('.preview-modal')))) reveal();
            return;
        }
        if (area?.classList.contains('hidden')) return;
        if (route === 'vycherk-zakazov' && !/^\s*готово(?:[.!:]|\s|$)/iu.test(marker?.textContent || '')) return;
        if (marker && records.some(record => record.target === marker || marker.contains(record.target))) reveal();
    });
    if (courier) watch.observe(document.body, { childList: true });
    else if (marker) watch.observe(marker, { childList:true, subtree:true, characterData:true });
    root.addEventListener('resize', orientTables, { passive:true });
})(typeof globalThis === 'object' ? globalThis : this);
