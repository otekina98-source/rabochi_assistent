/* Presentation only. This module reads the completed comparison, not uploads,
 * and never calls or replaces a matcher. */
(function () {
    'use strict';
    function groupsFor(mode, rows) {
        const defs = {
            shk: ['inShk','В PDF с этикетками, но не в 1С','В 1С, но не в PDF с этикетками'],
            akt: ['inAkt','В акте, но не в 1С','В 1С, но не в акте'],
            dispatch: ['inList','В листе отгрузки, но не в 1С','В 1С, но не в листе отгрузки'],
            picking: ['inPodbor','В листе подбора, но не в 1С','В 1С, но не в листе подбора']
        };
        if (defs[mode]) {
            const [key, a, b] = defs[mode];
            return [
                { label:a, rows:rows.filter(r=>r[key] && !r.inReestr).map(r=>r.number) },
                { label:b, rows:rows.filter(r=>!r[key] && r.inReestr).map(r=>r.number) }
            ];
        }
        if (mode === 'boxes') return [
            {label:'Разное количество грузомест', rows:rows.filter(r=>r.status==='mismatch').map(r=>r.number)},
            {label:'В списке из ЛК, но не в 1С', rows:rows.filter(r=>r.status==='only_lk').map(r=>r.number)},
            {label:'В 1С, но не в списке из ЛК', rows:rows.filter(r=>r.status==='only_reestr').map(r=>r.number)}
        ];
        return [{label:'Отменённые в ЛК, которые есть в реестре 1С',rows}];
    }

    if (typeof module === 'object' && module.exports) {
        module.exports = {groupsFor};
        return;
    }
    const box=document.querySelector('[data-reconciliation-next]');
    if(!box) return;
    const mode=box.dataset.reconciliationNext;
    const cancelMode=mode==='ozon-cancel' || mode==='yandex-cancel';
    const resultBody=document.getElementById(mode==='yandex-cancel'?'result':'resultsBody');
    const start=document.getElementById('startBtn') || document.querySelector('[onclick="findIntersection()"]');
    if(!start || !resultBody) return;
    const groupList=box.querySelector('.reconciliation-next__groups');
    const feedback=box.querySelector('.reconciliation-next__feedback');
    const nextNote=box.querySelector('.reconciliation-next__note');
    const manual=box.querySelector('.reconciliation-next__manual');
    const isInput=el=>el instanceof Element && el.matches('input[type="file"], textarea:not([readonly])');
    const existingClear=mode==='yandex-cancel' ? document.querySelector('[onclick="clearAll()"]') : null;
    const quickReset=existingClear ? null : document.createElement('button');
    if (quickReset) {
        quickReset.type='button';
        quickReset.className='reconciliation-next__reset reconciliation-next__reset--quick';
        quickReset.textContent='Начать новую сверку';
        quickReset.hidden=true;
        start.insertAdjacentElement('afterend',quickReset);
        quickReset.addEventListener('click',restart);
    }
    let version=0, expected=-1, didRun=false;
    const resultsArea=document.getElementById('resultsSection');
    const rowData=()=>{
        if (mode==='yandex-cancel') return [...resultBody.querySelectorAll('.order-chip')].map(e=>e.textContent);
        if (mode==='ozon-cancel') return typeof matches !== 'undefined' ? matches : null;
        return typeof results !== 'undefined' ? results : null;
    };

    function clearPanel() {
        box.hidden=true;
        groupList.replaceChildren();
        feedback.textContent='';
        manual.value='';
        manual.hidden=true;
    }

    function invalidate(e) {
        if (isInput(e.target) || (e.type==='drop' && e.dataTransfer?.files?.length && e.target.closest?.('.upload-area,.ozon-instruction,.reestr-panel,.postings-panel'))) {
            version++;
            if (quickReset) quickReset.hidden=false;
            clearPanel();
        }
    }

    function newRun() {
        expected=version;
        didRun=true;
        clearPanel();
    }

    async function copy(numbers, button) {
        const copyVersion=version;
        const text=numbers.join('\n');
        try {
            await navigator.clipboard.writeText(text);
            if (version!==copyVersion || !button.isConnected) return;
            manual.hidden=true;
            manual.value='';
            feedback.textContent='Скопировано номеров: '+numbers.length+'.';
        } catch (_) {
            if (version!==copyVersion || !button.isConnected) return;
            manual.value=text;
            manual.hidden=false;
            manual.focus();
            manual.select();
            feedback.textContent='Браузер не дал скопировать автоматически. Номера выделены: скопируйте их вручную.';
        }
    }

    function render() {
        if (!didRun || expected!==version || resultsArea?.classList.contains('hidden')) return;
        // A failed read can leave an earlier built result on some pages.
        // Never offer new bulk-copy buttons while an input shows an error.
        const unsafe = window.WorkResultSafety?.inputsBlocked;
        if (unsafe ? unsafe() : document.querySelector('.status.error') || [...document.querySelectorAll('.status')].some(s =>
            /^\s*(?:⏳|Страница\s+\d|Чтение)/iu.test(s.textContent))) return;
        if (mode==='yandex-cancel' && !document.getElementById('list1')?.value.trim() &&
            !document.getElementById('list2')?.value.trim()) return;
        const rows=rowData();
        if (!Array.isArray(rows)) return;
        clearPanel();
        let count=0;
        for(const group of groupsFor(mode,rows)) {
            const values=[...new Set(group.rows.map(x=>String(x ?? '').trim()).filter(Boolean))];
            if (!values.length) continue;
            count+=values.length;
            const item=document.createElement('li');
            const label=document.createElement('span');
            label.textContent=group.label+': '+values.length;
            const button=document.createElement('button');
            button.type='button';
            button.className='reconciliation-next__button';
            button.textContent='Скопировать номера ('+values.length+')';
            button.setAttribute('aria-label','Скопировать номера: '+group.label+' ('+values.length+')');
            button.addEventListener('click',()=>void copy(values,button));
            item.append(label,button);
            groupList.append(item);
        }
        nextNote.textContent=count
            ? cancelMode ? 'Скопируйте номера для проверки в 1С. Сайт ничего не отменяет автоматически.'
                : 'Скопируйте нужную группу и сверьте эти номера в исходных выгрузках.'
            : cancelMode ? 'В реестре 1С нет совпадений со списком отмен.'
                : 'Расхождений в этой сверке нет.';
        groupList.hidden=!count;
        box.hidden=false;
    }

    function restart() {
        if (!window.confirm('Очистить файлы, введённые номера и результат этой сверки?')) return;
        if (existingClear) {
            didRun=false;
            clearPanel();
            existingClear.click();
            document.getElementById('list1')?.focus();
            return;
        }
        // A clean document resets in-memory data as well as file controls.
        // Clear form values before reloading so browser restoration won't revive them.
        for(const field of document.querySelectorAll('input[type="file"],textarea:not([readonly])')) {
            field.setAttribute('autocomplete','off');
            field.value='';
        }
        window.scrollTo(0,0);
        window.location.reload();
    }

    for(const type of ['input','change','drop']) document.addEventListener(type,invalidate,true);
    start.addEventListener('click',newRun,true);
    existingClear?.addEventListener('click',()=>{didRun=false;clearPanel();});
    box.querySelector('.reconciliation-next__reset').addEventListener('click',restart);
    // Compare views populate this body in one DOM write per comparison.
    // Watching only direct children ignores copy indicators inside the old table.
    new MutationObserver(render).observe(resultBody,{childList:true});
})();
