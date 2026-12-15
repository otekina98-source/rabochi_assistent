const stores = [
    { id: 'yandex', title: 'Яндекс Маркет', class: 'yandex', items: ymChecks },
    { id: 'wildberries', title: 'Wildberries', class: 'wildberries', items: wbChecks },
    { id: 'ozon', title: 'Ozon', class: 'ozon', items: ozonChecks }
];

document.addEventListener('DOMContentLoaded', () => {
    renderStores();
    document.getElementById('guideButton').addEventListener('click', () => openInstruction({ title: 'Инструкции', class: 'instructions' }, allInstructions[0]));
    document.getElementById('closeInstructionButton').addEventListener('click', closeInstruction);
});

const pickingGroupTitle = 'Лист подбора и этикетки';

function storeTool(item) {
    return `<li><a href="${item.path}">
        <span class="tool-title">${item.title}</span>
        <span class="tool-description">${item.description}</span>
    </a></li>`;
}

function renderStores() {
    const grid = document.getElementById('storesGrid');
    grid.innerHTML = stores.map(store => {
        const tools = store.items.filter(item => !item.group);
        const picking = store.items.filter(item => item.group === 'picking');
        const pickingId = store.id + '-picking-title';
        return `
            <section class="store-card ${store.class}" aria-labelledby="${store.id}-title">
                <h3 id="${store.id}-title">${store.title}</h3>
                <div class="store-items">
                    <ul>${tools.map(storeTool).join('')}</ul>
                    ${picking.length ? `
                        <div class="store-group">
                            <h4 id="${pickingId}">${pickingGroupTitle}</h4>
                            <ul aria-labelledby="${pickingId}">${picking.map(storeTool).join('')}</ul>
                        </div>` : ''}
                </div>
            </section>`;
    }).join('');
}

function openInstruction(store, item) {
    const content = document.getElementById('instructionContent');
    
    // Если это главная инструкция по сайту — показываем HTML напрямую
    if (item.isMainInstruction) {
        content.innerHTML = `
            <div class="site-instruction">
                <h2> Инструкция по работе с сайтом "Рабочий Ассистент"</h2>
                
                <div class="instruction-section">
                    <h3> Что это за сайт?</h3>
                    <p><strong>Рабочий Ассистент</strong> — это единая платформа для сбора всех сверок и инструкций по работе с маркетплейсами (Яндекс Маркет, Ozon, Wildberries).</p>
                    <p><strong>Цель:</strong> собрать все необходимые инструменты в одном месте для удобной и быстрой работы.</p>
                </div>

                <div class="instruction-section warning">
                    <h3>⚠️ ВАЖНО!</h3>
                    <p><strong>Если в инструкции к сверке НЕ написано, что нужно переводить PDF файл в Excel или какой-то другой формат, то мы этого НЕ ДЕЛАЕМ!</strong></p>
                    <p>Загружайте файлы в том формате, в котором они указаны в инструкции (PDF остаётся PDF, Excel остаётся Excel).</p>
                </div>

                <div class="instruction-section">
                    <h3>📚 Разделы сайта</h3>
                    <h4>Инструкция</h4>
                    <p>Здесь описано, как пользоваться сайтом. Выберите инструмент ниже — название ведёт на его страницу.</p>
                    <h4>🚚 Яндекс Маркет</h4>
                    <ul>
                        <li><a href="data/yandex-market/shk-reestr/index.html" class="sverka-link">Этикетки ↔ реестр 1С</a> — Загрузите PDF с ШК и вставьте реестр номеров из 1С, затем сравните списки.</li>
                        <li><a href="data/yandex-market/akt-reestr/index.html" class="sverka-link">Акт ↔ реестр 1С</a> — Загрузите акт в PDF и вставьте реестр номеров из 1С, чтобы найти расхождения.</li>
                        <li><a href="data/yandex-market/gruzomesta/index.html" class="sverka-link">Сверка грузомест</a> — Вставьте номера и количество грузомест из ЛК и из реестра 1С, затем сравните.</li>
                        <li><a href="data/yandex-market/podpis-etiketok/index.html" class="sverka-link">Подпись этикеток</a> — Загрузите реестр 1С, этикетки PDF, прайс и список заказов из ЛК; подпишите этикетки товаров. Останутся заказы с количеством 1 из реестра.</li>
                        <li><a href="data/yandex-market/vycherk-zakazov/index.html" class="sverka-link">Вычерк заказов из акта</a> — Загрузите PDF-акт и добавьте номера ранее отгруженных заказов, чтобы выделить их в акте.</li>
                        <li><a href="data/yandex-market/otmeny/index.html" class="sverka-link">Отмены ↔ реестр 1С</a> — Вставьте номера отменённых заказов из ЛК и номера из реестра 1С; найдите совпадения — заказы, которые нужно отменить в 1С.</li>
                    </ul>
                    <h4>🏪 Ozon</h4>
                    <ul>
                        <li><a href="data/ozon/list-reestr/index.html" class="sverka-link">Лист отгрузки ↔ реестр 1С</a> — Загрузите лист отгрузки в PDF и добавьте реестр 1С, затем сравните номера отправлений.</li>
                        <li><a href="data/ozon/otmenennye-zakazy/index.html" class="sverka-link">Отмены ↔ реестр 1С</a> — Загрузите реестр 1С и файл отменённых заказов из ЛК Ozon; получите список заказов, которые нужно отменить в 1С.</li>
                        <li><a href="data/ozon/podbor-stickers/index.html" class="sverka-link">Лист подбора и этикетки: без фото</a> — Загрузите прайс Excel, лист сборки PDF и этикетки PDF; скачайте лист подбора в Excel или PDF и отдельный PDF с этикетками в порядке листа.</li>
                        <li><a href="data/ozon/sortirovka-LP-kartinki/index.html" class="sverka-link">Лист подбора и этикетки: с фото товаров</a> — Загрузите лист сборки PDF, этикетки PDF, прайс и заказы из 1С; скачайте лист с фото в Excel или PDF и отдельно PDF с этикетками в порядке строк.</li>
                    </ul>
                    <h4>🏪 Wildberries</h4>
                    <ul>
                        <li><a href="data/wildberries/couriers/index.html" class="sverka-link">Курьеры Экспресс</a> — Загрузите Excel с данными курьеров, выберите даты, статус и склады; скачайте два Word-файла — с наименованиями и без.</li>
                        <li><a href="data/wildberries/wb-lp-pics/index.html" class="sverka-link">Лист подбора и этикетки: с фото товаров</a> — Загрузите лист подбора PDF, этикетки ШК PDF, прайс и заказы из 1С; скачайте лист с фото в Excel или PDF и отдельно PDF с этикетками в том же порядке.</li>
                        <li><a href="data/wildberries/wb-lp-no-pics/index.html" class="sverka-link">Лист подбора и этикетки: без фото</a> — Загрузите те же четыре файла, что и в варианте с картинками; скачайте лист в Excel или PDF с колонками «№ документа», «№ задания», «Наименование 1С», «Артикул», «Стикер» и отдельный PDF с ШК в том же порядке.</li>
                    </ul>
                </div>

                <div class="instruction-section">
                    <h3>💡 Советы по работе</h3>
                    <ol>
                        <li><strong>Всегда проверяйте формат файлов</strong> — загружайте только те форматы, которые указаны в инструкции</li>
                        <li><strong>Следите за обновлениями</strong> — инструкция может дополняться новыми сверками</li>
                    </ol>
                </div>

                <div class="instruction-section">
                    <h3>❓ Вопросы</h3>
                    <p>Если возникли вопросы или проблемы:</p>
                    <ol>
                        <li>Проверьте, правильно ли загружены файлы</li>
                        <li>Убедитесь, что формат файлов соответствует инструкции</li>
                        <li>Попробуйте обновить страницу</li>
                        <li><strong>Если выходит ошибка — сделайте скриншот экрана</strong>, чтобы можно было быстро её устранить</li>
                        <li><strong>Обратитесь к разработчику</strong> и отправьте скриншот ошибки</li>
                    </ol>
                </div>

                <div class="instruction-section footer">
                    <p><strong>Удачной работы! </strong></p>
                </div>
            </div>
        `;
    } else {
        // Обычная инструкция
        content.innerHTML = `
            <h2>${item.title}</h2>
            <p>${store.title}</p>
            <div class="instruction-steps">
                <ol>${item.steps.map(s => `<li>${s}</li>`).join('')}</ol>
            </div>
            ${item.messageTemplate ? `
                <div class="message-template">
                    <h4>📝 Шаблон сообщения</h4>
                    <p id="templateText">${item.messageTemplate}</p>
                    <button class="copy-btn" onclick="copyTemplate()">📋 Копировать</button>
                </div>
            ` : ''}
        `;
    }
    
    document.getElementById('instructionScreen').classList.remove('hidden');
    document.getElementById('storesGrid').classList.add('hidden');
    document.getElementById('guideButton').setAttribute('aria-expanded', 'true');
    document.getElementById('guideButton').classList.add('hidden');
    document.getElementById('closeInstructionButton').focus();
}

function closeInstruction() {
    document.getElementById('instructionScreen').classList.add('hidden');
    document.getElementById('storesGrid').classList.remove('hidden');
    const guide = document.getElementById('guideButton');
    guide.classList.remove('hidden');
    guide.setAttribute('aria-expanded', 'false');
    guide.focus();
}

function copyTemplate() {
    const text = document.getElementById('templateText').textContent;
    navigator.clipboard.writeText(text).then(() => {
        const btn = document.querySelector('.copy-btn');
        btn.textContent = '✅ Скопировано!';
        setTimeout(() => btn.textContent = '📋 Копировать', 1500);
    });
}
