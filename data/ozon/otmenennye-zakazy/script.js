let reestrNumbers = [];    // номера из столбика Телефон1 (реестр 1С)
let cancelledNumbers = []; // номера из столбика Номер отправления (отменённые из ЛК)
let matches = [];
let manualMatches = [];
let postingsReady = false;
let postingsGeneration = 0;
let reestrGeneration = 0;


/* ---------- Утилиты ---------- */

function normText(v) {
    // Приводим ячейку к строке и убираем всё лишнее: пробелы, неразрывные
    // пробелы, кавычки и апострофы, которые Excel/1С иногда добавляют.
    if (v === null || v === undefined) return '';

    return String(v)
        .replace(/[\s\u00A0\u2028\u2029]+/g, '')
        .replace(/^['"`«»]+|['"`«»]+$/g, '');
}


function normNumber(v) {
    return normText(v).toLowerCase();
}


// Мягкий ключ: убираем ведущие нули в каждой группе, чтобы
// «0197595052-0004-1» и «197595052-4-1» считались одним номером.
function lenientKey(num) {
    return num
        .split('-')
        .map(g => g.replace(/^0+/, '') || '0')
        .join('-');
}


function plural(n, one, few, many) {

    const m10 = n % 10;
    const m100 = n % 100;

    if (m10 === 1 && m100 !== 11) return one;

    if (
        m10 >= 2 &&
        m10 <= 4 &&
        (m100 < 10 || m100 >= 20)
    ) {
        return few;
    }

    return many;
}


function isExcelLike(file) {
    return /\.(xlsx|xls|csv)$/i.test(file.name);
}


function libReady() {
    return typeof XLSX !== 'undefined';
}


// Разворачиваем файл в массив листов,
// каждый — массив строк (через SheetJS).
async function readSheets(file) {

    if (/\.csv$/i.test(file.name)) {

        const text = await file.text();

        const wb = XLSX.read(
            text,
            {
                type: 'string'
            }
        );

        return wb.SheetNames.map(
            name =>
                XLSX.utils.sheet_to_json(
                    wb.Sheets[name],
                    {
                        header: 1,
                        raw: false,
                        defval: null
                    }
                )
        );
    }


    const buffer =
        await file.arrayBuffer();


    const wb =
        XLSX.read(
            buffer,
            {
                type: 'array'
            }
        );


    return wb.SheetNames.map(
        name =>
            XLSX.utils.sheet_to_json(
                wb.Sheets[name],
                {
                    header: 1,
                    raw: false,
                    defval: null
                }
            )
    );
}


// Ищем в листе строку заголовков
// и столбик с нужным названием.
//
// Заголовки могут быть не в первой строке
// (в реестре 1С — в третьей),
// поэтому сканируем первые 100 строк каждого листа.
function findColInSheet(rows, targetHeader) {

    const limit =
        Math.min(rows.length, 100);


    for (let r = 0; r < limit; r++) {

        const row =
            rows[r] || [];


        for (let c = 0; c < row.length; c++) {

            if (
                normText(row[c]).toLowerCase() === targetHeader
            ) {

                return {
                    col: c,
                    headerRow: r
                };

            }

        }

    }


    return null;
}


// Собираем значения столбика со всех листов
// уникальные, в порядке следования.
// Попутно считаем дубли.
//
// Возвращает { values, dups }
// или null, если столбик не найден ни в одном листе.
function collectColumn(sheets, targetHeader) {

    const seen =
        new Map();


    let foundIn = 0;


    for (const rows of sheets) {

        const found =
            findColInSheet(
                rows,
                targetHeader
            );


        if (!found) continue;


        foundIn++;


        for (
            let r = found.headerRow + 1;
            r < rows.length;
            r++
        ) {

            const key =
                normNumber(
                    (rows[r] || [])[found.col]
                );


            if (!key) continue;


            seen.set(
                key,
                (seen.get(key) || 0) + 1
            );

        }

    }


    if (foundIn === 0) {
        return null;
    }


    const values = [];
    const dups = [];


    seen.forEach(
        (count, key) => {

            values.push(key);

            if (count > 1) {
                dups.push(key);
            }

        }
    );


    return {
        values,
        dups
    };
}


/* ---------- Загрузка файлов ---------- */

function setupUpload(
    areaId,
    inputId,
    handler
) {

    const area =
        document.getElementById(areaId);


    const input =
        document.getElementById(inputId);


    area.addEventListener(
        'dragover',
        e => {

            e.preventDefault();

            area.classList.add(
                'dragover'
            );

        }
    );


    area.addEventListener(
        'dragleave',
        () =>
            area.classList.remove(
                'dragover'
            )
    );


    area.addEventListener(
        'drop',
        e => {

            e.preventDefault();

            area.classList.remove(
                'dragover'
            );


            const file =
                e.dataTransfer.files[0];


            if (
                file &&
                isExcelLike(file)
            ) {

                handler(file);

            }

        }
    );


    input.addEventListener(
        'change',
        e => {

            if (e.target.files[0]) {

                handler(
                    e.target.files[0]
                );

            }

        }
    );
}


/* ---------- Загрузка реестра 1С ---------- */

async function handleReestr(file) {
    const generation = ++reestrGeneration;
    invalidateResults();

    document
        .getElementById('reestrFileName')
        .textContent =
        file.name;


    const status =
        document.getElementById(
            'reestrStatus'
        );


    status.textContent =
        '⏳ Чтение файла...';


    status.className =
        'status';


    reestrNumbers = [];


    if (!libReady()) {

        status.textContent =
            '❌ Не загрузилась библиотека для чтения Excel. Проверьте интернет и обновите страницу.';

        status.className =
            'status error';

        return;

    }


    try {

        const sheets =
            await readSheets(file);
        if (generation !== reestrGeneration) return;

        const res =
            collectColumn(
                sheets,
                'телефон1'
            );


        if (!res) {

            status.textContent =
                '❌ Не нашли столбик «Телефон1» — проверьте, тот ли файл загружен.';

            status.className =
                'status error';

            return;

        }


        reestrNumbers =
            res.values;


        let msg =
            `✅ Найдено ${res.values.length} ${plural(
                res.values.length,
                'номер',
                'номера',
                'номеров'
            )} (столбик «Телефон1»)`;


        if (res.dups.length) {

            msg +=
                `\n⚠️ Внимание, есть дубли: ${res.dups
                    .slice(0, 10)
                    .join(', ')}${res.dups.length > 10 ? '…' : ''}`;

        }


        status.textContent =
            msg;


        status.className =
            'status' +
            (
                res.dups.length
                    ? ' error'
                    : ' success'
            );


    } catch (err) {
        if (generation !== reestrGeneration) return;

        status.textContent =
            '❌ Ошибка: ' +
            err.message;


        status.className =
            'status error';


        console.error(err);

    }

}


/* ---------- Загрузка отменённых из ЛК ---------- */

const POSTING_RE = /^\d{1,10}-\d{1,5}-\d{1,3}$/;

function invalidateResults() {
    matches = [];
    manualMatches = [];
    document.getElementById('resultsSection').classList.add('hidden');
}

function isCancelledStatus(value) {
    const status = String(value ?? '')
        .trim().toLowerCase().replace(/ё/g, 'е').replace(/^[\x22'«]+|[\x22'»]+$/g, '').trim();
    // Reject incomplete/negated statuses ("ожидает отмены", "не отменён").
    return /^(?:отменен(?:а|о|ы)?(?:\s+(?:покупателем|продавцом|озоном|службой доставки|магазином|клиентом))?|отмена|cancelled|canceled)$/.test(status);
}

function collectCancelled(sheets, allowStatusless) {
    const records = new Map(), statusless = new Set();
    let foundAny = false, hasStatusCol = false, invalid = 0;
    for (const rows of sheets) {
        const col = findColInSheet(rows, 'номеротправления');
        if (!col) continue;
        foundAny = true;
        const header = rows[col.headerRow] || [];
        const statusCol = header.findIndex(v => normText(v).toLowerCase() === 'статус');
        hasStatusCol ||= statusCol >= 0;
        for (const row of rows.slice(col.headerRow + 1)) {
            const number = normNumber(row?.[col.col]);
            if (!number) continue;
            if (!POSTING_RE.test(number)) { invalid++; continue; }
            if (statusCol < 0) { statusless.add(number); continue; }
            const value = isCancelledStatus(row[statusCol]);
            if (!records.has(number)) records.set(number, new Set());
            records.get(number).add(value);
        }
    }
    const conflicts = [...records].filter(([, values]) => values.size > 1).map(([number]) => number);
    const numbers = hasStatusCol
        ? [...records].filter(([, values]) => values.size === 1 && values.has(true)).map(([number]) => number)
        : allowStatusless ? [...statusless] : [];
    return { foundAny, hasStatusCol, statusless: statusless.size, invalid, conflicts, numbers };
}

function compareCancelled(reestr, cancelled) {
    const exact = new Set(cancelled);
    const left = new Map(), right = new Map();
    const add = (map, num) => {
        if (!POSTING_RE.test(num)) return;
        const key = lenientKey(num);
        if (!map.has(key)) map.set(key, new Set());
        map.get(key).add(num);
    };
    reestr.forEach(num => add(left, num));
    cancelled.forEach(num => add(right, num));
    const matches = [], manual = [];
    for (const num of reestr) {
        if (!POSTING_RE.test(num)) continue;
        if (exact.has(num)) { matches.push(num); continue; }
        const key = lenientKey(num), candidates = right.get(key);
        if (!candidates?.size) continue;
        manual.push({num, candidates:[...candidates],
            ambiguous: candidates.size !== 1 || left.get(key).size !== 1});
    }
    return { matches, manual };
}

async function handlePostings(file) {
    const generation = ++postingsGeneration;
    invalidateResults();
    postingsReady = false;
    cancelledNumbers = [];
    document.getElementById('postingsFileName').textContent = file.name;
    const status = document.getElementById('postingsStatus');
    status.textContent = '⏳ Чтение файла…';
    status.className = 'status';
    if (!libReady()) {
        status.textContent = 'Не загрузилась библиотека чтения Excel. Обновите страницу.';
        status.className = 'status error';
        return;
    }
    try {
        const sheets = await readSheets(file);
        if (generation !== postingsGeneration) return;
        const allowStatusless = document.getElementById('postingsMode').value === 'cancelled-only';
        const res = collectCancelled(sheets, allowStatusless);
        if (!res.foundAny) throw new Error('В файле нет столбца «Номер отправления».');
        if (!res.hasStatusCol && !allowStatusless) {
            throw new Error('В общей выгрузке нужен столбец «Статус». Для отдельного списка отмен без статусов выберите соответствующий режим и загрузите файл заново.');
        }
        cancelledNumbers = res.numbers;
        postingsReady = true;
        const messages = ['Найдено отменённых отправлений: ' + cancelledNumbers.length + '.'];
        if (!res.hasStatusCol) messages.push('Принят отдельный список отмен без колонки «Статус».');
        if (res.hasStatusCol && res.statusless) messages.push('Пропущены листы без статуса: ' + res.statusless + ' отправлений.');
        if (res.invalid) messages.push('Строк с неполным номером: ' + res.invalid + '.');
        if (res.conflicts.length) messages.push('Противоречивые статусы: ' + res.conflicts.slice(0, 10).join(', ') +
            (res.conflicts.length > 10 ? '…' : '') + '. Такие номера не включены, проверьте их в ЛК.');
        status.textContent = messages.join(' ');
        status.className = 'status success';
    } catch (err) {
        if (generation !== postingsGeneration) return;
        status.textContent = 'Ошибка: ' + err.message;
        status.className = 'status error';
    }
}

async function startSverka() {
    if (!reestrNumbers.length) { alert('Загрузите реестр 1С'); return; }
    if (!postingsReady) { alert('Загрузите выгрузку из ЛК Ozon'); return; }
    const result = compareCancelled(reestrNumbers, cancelledNumbers);
    matches = result.matches;
    manualMatches = result.manual;
    document.getElementById('progressSection').classList.add('hidden');
    showResults();
}

/* ---------- Результаты ---------- */

function showResults() {
    const review = document.getElementById('manualReview');
    const list = document.getElementById('manualMatches');
    list.replaceChildren();
    manualMatches.forEach(({num,candidates,ambiguous}) => {
        const item = document.createElement('li');
        item.textContent = '1С: ' + num + '; ЛК: ' + candidates.join(', ') +
            (ambiguous ? ' (неоднозначно)' : ' (отличаются ведущие нули)');
        list.append(item);
    });
    review.hidden = !manualMatches.length;

    document
        .getElementById(
            'summary'
        )
        .innerHTML = `

        <div class="summary-card ok">

            <span class="num">
                ${reestrNumbers.length}
            </span>

            <div class="lbl">
                Номеров в реестре 1С
            </div>

        </div>


        <div class="summary-card ok">

            <span class="num">
                ${cancelledNumbers.length}
            </span>

            <div class="lbl">
                Отменённых в ЛК
            </div>

        </div>


        <div class="summary-card miss">

            <span class="num">
                ${matches.length}
            </span>

            <div class="lbl">
                Отменённых из реестра
            </div>

        </div>

    `;


    if (
        matches.length === 0
    ) {

        document
            .getElementById(
                'resultsBody'
            )
            .innerHTML = `

            <tr>

                <td
                    colspan="2"
                    style="
                        text-align:center;
                        padding:30px;
                        color:#28a745;
                        font-family:-apple-system, sans-serif;
                    "
                >

                    Точных совпадений нет. Если ниже есть варианты, проверьте их в ЛК вручную.

                </td>

            </tr>

        `;

    } else {

        document
            .getElementById(
                'resultsBody'
            )
            .innerHTML =

            matches
                .map(
                    (num, i) => `

                <tr>

                    <td class="col-num">

                        ${i + 1}

                    </td>


                    <td>

                        <span
                            class="order-copy"
                            title="Скопировать номер"
                            onclick="copySingleNumber('${num}', this.closest('tr'))"
                        >

                            ${num}

                        </span>

                    </td>

                </tr>

            `
                )
                .join('');

    }


    document
        .getElementById(
            'resultsSection'
        )
        .classList
        .remove('hidden');

}


/* ---------- Копирование ОДНОГО номера ---------- */

function copySingleNumber(
    number,
    row
) {

    const done = () => {

        if (row) {

            row.classList.add(
                'copied-row'
            );

        }

    };


    if (
        navigator.clipboard &&
        navigator.clipboard.writeText
    ) {

        navigator.clipboard
            .writeText(number)
            .then(done)
            .catch(
                () =>
                    fallbackCopy(
                        number,
                        done
                    )
            );

    } else {

        fallbackCopy(
            number,
            done
        );

    }

}


/* ---------- Копировать весь список ---------- */

function copyList(btn) {

    if (
        matches.length === 0
    ) {
        return;
    }


    const text =
        matches.join('\n');


    const done = () => {

        if (btn) {

            const old =
                btn.textContent;


            btn.textContent =
                '✅ Скопировано!';


            setTimeout(
                () =>
                    btn.textContent =
                    old,
                1500
            );

        }

    };


    if (
        navigator.clipboard &&
        navigator.clipboard.writeText
    ) {

        navigator.clipboard
            .writeText(text)
            .then(done)
            .catch(
                () =>
                    fallbackCopy(
                        text,
                        done
                    )
            );

    } else {

        fallbackCopy(
            text,
            done
        );

    }

}


function fallbackCopy(
    text,
    done
) {

    const ta =
        document.createElement(
            'textarea'
        );


    ta.value =
        text;


    ta.style.position =
        'fixed';


    ta.style.opacity =
        '0';


    document.body
        .appendChild(ta);


    ta.select();


    try {

        document.execCommand(
            'copy'
        );

    } catch (e) {}


    document.body
        .removeChild(ta);


    done();

}


/* ---------- CSV ---------- */

function exportCSV() {
    if (!matches.length) return;

    const csv =
        [
            'Номер',
            ...matches
        ]
        .join('\n');


    const blob =
        new Blob(
            [
                '\ufeff' +
                csv
            ],
            {
                type:
                    'text/csv;charset=utf-8;'
            }
        );


    const a =
        document.createElement(
            'a'
        );


    a.href =
        URL.createObjectURL(
            blob
        );


    a.download =
        'otmenennye_iz_reestra.csv';


    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);

}


/* ---------- Инициализация ---------- */

document.getElementById('postingsMode').addEventListener('change', () => {
    ++postingsGeneration;
    cancelledNumbers = [];
    postingsReady = false;
    invalidateResults();
    const status = document.getElementById('postingsStatus');
    status.textContent = 'Режим изменён. Загрузите файл заново.';
    status.className = 'status';
    document.getElementById('postingsFileInput').value = '';
});

setupUpload(
    'reestrUploadArea',
    'reestrFileInput',
    handleReestr
);


setupUpload(
    'postingsUploadArea',
    'postingsFileInput',
    handlePostings
);