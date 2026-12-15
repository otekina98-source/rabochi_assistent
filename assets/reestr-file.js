/* Import the order-number column; reconciliation still runs in the page's own script. */
(function (root) {
    'use strict';
    function readRows(rows) {
        const headers = ['идентификатормп', 'телефон1'];
        const normalize = value => String(value ?? '').toLowerCase().replace(/[^a-zа-яё0-9]/g, '');
        for (let i = 0; i < rows.length; i++) {
            const names = rows[i].map(normalize);
            const columns = headers.map(name => names.indexOf(name));
            const j = columns.find(index => index !== -1);
            if (j === undefined) continue;
            const values = rows.slice(i + 1).map(row => String(row[j] ?? '').trim()).filter(Boolean);
            const unique = [...new Set(values)];
            return { values: unique, duplicates: values.length - unique.length };
        }
        throw new Error('В таблице не найден столбец «Идентификатор МП» или «Телефон 1».');
    }
    function setup({ textareaId, inputId, statusId, dupId }) {
        const textarea = document.getElementById(textareaId);
        const input = document.getElementById(inputId);
        const status = document.getElementById(statusId);
        const warning = document.getElementById(dupId);
        let generation = 0;
        input.addEventListener('change', async () => {
            const file = input.files[0];
            if (!file) return;
            input.value = '';
            const request = ++generation;
            status.className = 'status';
            status.textContent = 'Читаю реестр…';
            warning.classList.add('hidden');
            try {
                if (!root.XLSX) throw new Error('Не удалось загрузить библиотеку Excel.');
                const source = await file.arrayBuffer();
                const workbook = root.XLSX.read(source, { type: 'array', raw: true });
                let result;
                for (const sheet of workbook.SheetNames) {
                    const rows = root.XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, defval: '', raw: false });
                    try { result = readRows(rows); } catch { continue; }
                    if (result.values.length) break;
                }
                if (!result) throw new Error('Не найден столбец «Идентификатор МП» или «Телефон 1».');
                if (!result.values.length) throw new Error('Столбец найден, но в нём нет номеров.');
                if (request !== generation) return;
                textarea.value = result.values.join('\n');
                textarea.dispatchEvent(new Event('input', { bubbles: true }));
                status.className = 'status success';
                status.textContent = 'Загружено номеров: ' + result.values.length;
                if (result.duplicates) {
                    warning.textContent = 'Пропущено повторов: ' + result.duplicates;
                    warning.classList.remove('hidden');
                }
            } catch (error) {
                if (request !== generation) return;
                status.className = 'status error';
                status.textContent = 'Ошибка: ' + error.message;
            }
        });
    }
    root.ReestrFileSupport = { setup };
    if (typeof module !== 'undefined') module.exports = { readRows };
})(typeof window === 'undefined' ? globalThis : window);
