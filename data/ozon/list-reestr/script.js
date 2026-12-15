// Счётчик введённых номеров в поле 1С
const reestrTextEl = document.getElementById('reestrText');
const reestrCountEl = document.getElementById('reestrCount');

function updateReestrCount() {
    if (!reestrTextEl || !reestrCountEl) return;

    const count = reestrTextEl.value
        .split('\n')
        .map(v => v.trim())
        .filter(Boolean)
        .length;

    reestrCountEl.textContent = count;
}

if (reestrTextEl) {
    reestrTextEl.addEventListener('input', updateReestrCount);
}

updateReestrCount();


// Копирование номера заказа.
// После копирования строка подсвечивается.
async function copyOrderNumber(number, row) {
    try {
        await navigator.clipboard.writeText(number);
    } catch (e) {
        const ta = document.createElement('textarea');

        ta.value = number;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';

        document.body.appendChild(ta);

        ta.select();
        document.execCommand('copy');

        ta.remove();
    }

    if (row) {
        row.classList.add('copied-row');
    }
}


let listNumbers = [];
let ozonPdfGeneration = 0;
let reestrNumbers = [];
let results = [];


// Drag & drop
const uploadArea = document.getElementById('pdfUploadArea');
const pdfInput = document.getElementById('pdfFileInput');

uploadArea.addEventListener('dragover', e => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', e => {
    e.preventDefault();

    uploadArea.classList.remove('dragover');

    const file = e.dataTransfer.files[0];

    if (file && file.type === 'application/pdf') {
        handlePdf(file);
    }
});


pdfInput.addEventListener('change', e => {
    if (e.target.files[0]) {
        handlePdf(e.target.files[0]);
    }
});


async function handlePdf(file) {
    const generation = ++ozonPdfGeneration;
    listNumbers = [];
    results = [];
    document.getElementById('resultsSection').classList.add('hidden');
    document.getElementById('pdfFileName').textContent = file.name;

    const status = document.getElementById('pdfStatus');

    status.textContent = '⏳ Чтение PDF...';
    status.className = 'status';

    try {
        const buffer = await file.arrayBuffer();

        const pdf = await pdfjsLib
            .getDocument({ data: buffer, isEvalSupported: false })
            .promise;

        let text = '';

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);

            const content = await page.getTextContent();

            text += content.items
                .map(it => it.str)
                .join(' ') + '\n';

            if (generation !== ozonPdfGeneration) return;
            status.textContent = `⏳ Страница ${i} из ${pdf.numPages}`;
        }


        // Ищем номера отправления Озон
        // После 999-го порядкового номера Ozon в PDF пропадает пробел между
        // порядковым номером (4 цифры) и номером заказа, они склеиваются:
        // «100041748028-0826-1» = порядковый 1000 + заказ 41748028-0826-1.
        // Сначала разделяем такие склейки (4 цифры + номер с 8-10 цифрами
        // в первой группе), затем ищем номера обычным паттерном.

        text = text.replace(
            /\b(\d{4})(\d{8,10}-\d{3,5}-\d{1,3})\b/g,
            '$1 $2'
        );


        // Гибкий паттерн:
        // 5-10 цифр - 3-5 цифр - 1-3 цифры
        const pattern =
            /\b\d{5,10}-\d{3,5}-\d{1,3}\b/g;


        const matches =
            text.match(pattern) || [];


        if (generation !== ozonPdfGeneration) return;
        listNumbers = [...new Set(matches)];
        if (!listNumbers.length) throw new Error('В PDF не найдено номеров отправлений. Проверьте, что загружена выгрузка из ЛК, а не скан.');


        status.textContent =
            `✅ Найдено ${listNumbers.length} номеров на ${pdf.numPages} стр.`;

        status.className =
            'status success';




    } catch (err) {
        if (generation !== ozonPdfGeneration) return;
        listNumbers = [];

        status.textContent =
            '❌ Ошибка: ' + err.message;

        status.className =
            'status error';

        console.error(err);
    }
}



async function startSverka() {
    const pdfGenerationAtStart = ozonPdfGeneration;

    const text =
        document
            .getElementById('reestrText')
            .value
            .trim();


    if (!text) {
        alert('Введите номера из 1С');
        return;
    }


    if (listNumbers.length === 0) {
        alert('Загрузите читаемый PDF: Лист отгрузки');
        return;
    }


    // Парсим номера из 1С
    // Каждый с новой строки, убираем пробелы

    reestrNumbers = [
        ...new Set(

            text
                .split('\n')
                .map(n => n.trim())
                .filter(n => /^\d{1,10}-\d{1,5}-\d{1,3}$/.test(n))

        )
    ];
    if (!reestrNumbers.length) { alert('В списке 1С нет полных номеров отправлений Ozon.'); return; }


    document
        .getElementById('progressSection')
        .classList
        .remove('hidden');


    document
        .getElementById('resultsSection')
        .classList
        .add('hidden');


    document
        .getElementById('startBtn')
        .disabled = true;



    const all =
        new Set([
            ...listNumbers,
            ...reestrNumbers
        ]);


    const pdfSet = new Set(listNumbers), reestrSet = new Set(reestrNumbers);
    const total = all.size;

    let done = 0;

    results = [];



    for (const num of all) {

        const inList =
            pdfSet.has(num);

        const inReestr =
            reestrSet.has(num);


        results.push({
            number: num,
            inList,
            inReestr
        });


        done++;


        const pct =
            Math.round(
                (done / total) * 100
            );


        document
            .getElementById('progressFill')
            .style.width =
            pct + '%';


        document
            .getElementById('progressPercent')
            .textContent =
            pct + '%';


        document
            .getElementById('progressDetails')
            .textContent =
            `Обработано ${done}/${total} | Лист: ${listNumbers.length} | 1С: ${reestrNumbers.length}`;


        if (done % 10 === 0) {

            await new Promise(
                r =>
                    setTimeout(r, 10)
            );

        }
    }


    if (pdfGenerationAtStart === ozonPdfGeneration) showResults();
    else results = [];


    document
        .getElementById('startBtn')
        .disabled = false;
}



function showResults() {

    const match =
        results.filter(
            r =>
                r.inList &&
                r.inReestr
        ).length;


    const onlyList =
        results.filter(
            r =>
                r.inList &&
                !r.inReestr
        ).length;


    const onlyReestr =
        results.filter(
            r =>
                !r.inList &&
                r.inReestr
        ).length;


    const totalDiff =
        onlyList +
        onlyReestr;



    document
        .getElementById('summary')
        .innerHTML = `

        <div class="summary-card miss">

            <span class="num">
                ${totalDiff}
            </span>

            <div class="lbl">
                Всего расхождений
            </div>

        </div>


        <div class="summary-card miss">

            <span class="num">
                ${onlyList}
            </span>

            <div class="lbl">
                Только в листе
            </div>

        </div>


        <div class="summary-card miss">

            <span class="num">
                ${onlyReestr}
            </span>

            <div class="lbl">
                Только в 1С
            </div>

        </div>

    `;



    // Показываем только расхождения

    const diff =
        results.filter(
            r =>
                !(
                    r.inList &&
                    r.inReestr
                )
        );



    if (diff.length === 0) {

        document
            .getElementById('resultsBody')
            .innerHTML = `

            <tr>

                <td
                    colspan="4"
                    style="
                        text-align:center;
                        padding:30px;
                        color:#28a745;
                        font-family:-apple-system, sans-serif;
                    "
                >

                    ✅ Все номера совпадают!
                    Расхождений нет.

                </td>

            </tr>

        `;

    } else {


        // Сортируем:
        // сначала только в листе,
        // потом только в 1С

        const sorted =
            [...diff]
                .sort(
                    (a, b) => {

                        if (
                            a.inList &&
                            !b.inList
                        ) {
                            return -1;
                        }


                        if (
                            !a.inList &&
                            b.inList
                        ) {
                            return 1;
                        }


                        return 0;
                    }
                );



        document
            .getElementById('resultsBody')
            .innerHTML =

            sorted
                .map(r => {

                    let badge;


                    if (
                        r.inList &&
                        !r.inReestr
                    ) {

                        badge =
                            '⚠️ Только в листе';

                    } else {

                        badge =
                            '⚠️ Только в 1С';

                    }


                    return `

                    <tr>

                        <td>

                            <span
                                class="order-copy"
                                title="Скопировать номер"
                                onclick="copyOrderNumber('${r.number}', this.closest('tr'))"
                            >

                                ${r.number}

                            </span>

                        </td>


                        <td>

                            ${
                                r.inList
                                    ? '✅'
                                    : '❌'
                            }

                        </td>


                        <td>

                            ${
                                r.inReestr
                                    ? '✅'
                                    : '❌'
                            }

                        </td>


                        <td>

                            <span class="badge miss">

                                ${badge}

                            </span>

                        </td>

                    </tr>

                `;

                })
                .join('');
    }


    document
        .getElementById('resultsSection')
        .classList
        .remove('hidden');
}



function exportCSV() {

    const diff =
        results.filter(
            r =>
                !(
                    r.inList &&
                    r.inReestr
                )
        );


    const csv = [

        'Номер;В листе;В 1С;Статус',

        ...diff.map(
            r =>
                `${r.number};${r.inList ? 'Да' : 'Нет'};${r.inReestr ? 'Да' : 'Нет'};${r.inList ? 'Только в листе' : 'Только в 1С'}`
        )

    ].join('\n');


    const blob =
        new Blob(
            ['\ufeff' + csv],
            {
                type:
                    'text/csv;charset=utf-8;'
            }
        );


    const a =
        document.createElement('a');


    a.href =
        URL.createObjectURL(blob);


    a.download =
        'raschozhdeniya_ozon_list.csv';


    a.click();
}