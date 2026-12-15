/* Read-only indicator for existing upload status. Does not read files,
 * enable controls, or influence processing. */
(function () {
    'use strict';
    function describe(fields, disabled) {
        const ready = fields.filter(f => f.state === 'ready').length;
        const prefix = 'Готово ' + ready + ' из ' + fields.length + '. ';
        const titles = state => fields.filter(f => f.state === state).map(f => f.label).join(', ');
        if (ready === fields.length) return {
            state:disabled ? 'waiting' : 'ready',
            text: prefix + (disabled ? 'Подождите, идёт обработка.' : 'Можно запускать сборку.')
        };
        const steps=[];
        if (titles('error')) steps.push('Проверьте и загрузите заново: ' + titles('error') + '.');
        if (titles('missing')) steps.push('Осталось загрузить: ' + titles('missing') + '.');
        if (titles('loading')) steps.push('Загружается: ' + titles('loading') + '.');
        return {state:titles('error') ? 'attention' : 'waiting', text:prefix + steps.join(' ')};
    }

    if (typeof module === 'object' && module.exports) {
        module.exports = describe;
        return;
    }
    const note = document.querySelector('.picking-ready');
    if (!note) return;
    const start = document.getElementById(note.dataset.start);
    const fileNodes = note.dataset.inputs.split(';').map(entry => {
        const [id,label]=entry.split('|');
        return { node:document.getElementById(id), label };
    });
    if (!start || !fileNodes.length || fileNodes.some(f => !f.node || !f.label)) return;

    function sync() {
        const fields=fileNodes.map(({node,label}) => {
            const state=node.classList.contains('error') ? 'error'
                : node.classList.contains('success') || node.querySelector('.zone-loaded') ? 'ready'
                : /^\s*(?:⏳|Загрузка|Читаем|Чтение|Рендерим|Лист сборки: страница|Этикетки: страница)/iu.test(node.textContent)
                    ? 'loading' : 'missing';
            return {label,state};
        });
        const next=describe(fields,start.disabled);
        if (note.textContent!==next.text) note.textContent=next.text;
        note.dataset.state=next.state;
        note.dataset.active='';
    }
    const watcher=new MutationObserver(sync);
    for(const {node} of fileNodes) watcher.observe(node,{
        childList:true, characterData:true, subtree:true, attributes:true, attributeFilter:['class']
    });
    watcher.observe(start,{attributes:true,attributeFilter:['disabled']});
    sync();
})();
