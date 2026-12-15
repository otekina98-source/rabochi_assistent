const stores = [
    { id: 'yandex', title: 'Яндекс Маркет', class: 'yandex', items: ymChecks },
    { id: 'wildberries', title: 'Wildberries', class: 'wildberries', items: wbChecks },
    { id: 'ozon', title: 'Ozon', class: 'ozon', items: ozonChecks }
];

document.addEventListener('DOMContentLoaded', () => {
    renderStores();
    document.getElementById('guideButton').addEventListener('click', openInstruction);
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

function openInstruction() {
    const content = document.getElementById('instructionContent');
    content.innerHTML = `
        <div class="site-instruction">
            <h2>Инструкция по работе с сайтом</h2>
            <div class="instruction-section">
                <h3>Перед сверкой или печатью</h3>
                <ol>
                    <li>Берите файлы за одну поставку или смену. Проверьте их названия и число принятых строк.</li>
                    <li>Сохраняйте исходный формат: PDF не переводите в Excel, если страница этого не требует. Номера из Excel копируйте без шапки и соседних столбцов, если вставляете их текстом.</li>
                    <li>Лист подбора в PDF и этикетки в PDF — разные файлы. Для печати этикеток берите отдельную выгрузку и проверяйте, что нет пропусков или лишних страниц.</li>
                    <li>Сайт не меняет документы в 1С и кабинетах. При ошибке сверяйте номера с исходной выгрузкой.</li>
                </ol>
            </div>
            ${stores.map(store => `
                <div class="instruction-section">
                    <h3>${store.title}</h3>
                    <ul>${store.items.map(item => `
                        <li><a href="${item.path}" class="sverka-link">${item.group ? pickingGroupTitle + ': ' + item.title.toLowerCase() : item.title}</a>
                            <p>${toolGuide[item.id] || item.description}</p></li>`).join('')}</ul>
                </div>`).join('')}
            <div class="instruction-section">
                <h3>Если что-то не получается</h3>
                <p>Посмотрите подсказку рядом с загрузкой. Если отправляете скриншот для диагностики, закройте номера заказов, имена и телефоны. Для проверки формата используйте вымышленные значения.</p>
            </div>
        </div>`;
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
