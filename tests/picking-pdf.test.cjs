const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const PDFLib = require('../data/wildberries/wb-lp-pics/vendor/pdf-lib.min.js');
const fontkit = require('../data/yandex-market/podpis-etiketok/fontkit.local.js');
const pdf = require('../assets/picking-pdf.js');
const font = fs.readFileSync(require.resolve('../data/yandex-market/podpis-etiketok/DejaVuSans.ttf'));

test('WB variants keep order and identifiers; only the photo variant includes images', () => {
    const photo = { bytes: Buffer.of(137, 80) };
    const rows = [{ num: '003', article: '0001', photo, label: photo }, { num: '002' }];
    const pictures = pdf.wildberries(rows, false);
    const plain = pdf.wildberries(rows, true);
    assert.deepEqual(pictures.rows.map(r => r[1]), ['003', '002']);
    assert.equal(pictures.rows[0][2].image, photo);
    assert.equal(pictures.rows[0][7].image, photo);
    assert.equal(plain.columns.length, 5);
    assert.equal(plain.rows[0][3], '0001');
    assert.ok(plain.rows[0].every(c => !c?.image));
});

test('Ozon output keeps full barcodes, fallback numbers and optional quantity', () => {
    const posting = '12345678-1001-1';
    const old = '12345678-1002-1';
    const rows = [{ posting, qty: '2' }, { posting: old, qty: '1' }];
    const pictures = pdf.ozonImages(rows, [{ posting, shkId: 'ii1234567890' }], [old]);
    assert.equal(pictures.columns.at(-2).label, 'Кол-во');
    assert.equal(pictures.rows[0].at(-2), '2');
    assert.equal(pictures.rows[0].at(-1).value, 'ii1234567890');
    assert.deepEqual(pictures.rows[1].at(-1), { value: old, labelRule: 'ozon', fill: 'green' });
    const simple = pdf.ozonStickers([{ num: old, labelId: 'bad' }], /^ii\d{8,16}$/i);
    assert.equal(simple.rows[0].at(-1).value, old);
});

test('PDF supports all rows, Cyrillic and overflow beyond one A4 page', async () => {
    const rows = Array.from({ length: 140 }, (_, i) =>
        ({ orderId: '006' + i, sku: '00123', name: 'Чайник электрический · модель Я-5 ' + i }));
    rows[0].name += ' ' + 'очень длинное название '.repeat(450);
    const bytes = await pdf.render(pdf.yandex(rows), PDFLib, fontkit, font);
    const output = await PDFLib.PDFDocument.load(bytes);
    assert.equal(output.getTitle(), 'Заказы и наименования · Яндекс Маркет');
    assert.ok(output.getPageCount() >= 4);
    assert.equal(Math.round(output.getPage(0).getWidth()), 595);
    await assert.rejects(pdf.render(pdf.yandex([]), PDFLib, fontkit, font), /нет строк/);
});

test('all five picking PDFs number original rows once, across page breaks', async () => {
    const rows = Array.from({ length: 125 }, (_, i) => ({
        docNum: 'DOC' + i, orderId: 'ORDER' + i, num: 'TASK' + i,
        posting: 'POSTING' + i, name: i === 0 ? 'Очень длинное название '.repeat(450) : 'Товар',
        name1c: 'Товар 1С', sku: '00123', article: '00456'
    }));
    const models = [
        pdf.wildberries(rows, true), pdf.wildberries(rows, false), pdf.ozonImages(rows),
        pdf.ozonStickers(rows, /^ii\d{8,16}$/i), pdf.yandex(rows)
    ];
    for (const [i, model] of models.entries()) {
        const pages = [];
        const stub = {
            registerFontkit() {}, setTitle() {},
            embedFont: async () => ({ widthOfTextAtSize: s => s.length * 5 }),
            addPage([width]) {
                const page = { width, firstColumn: [], drawRectangle() {},
                    drawText(s, { x }) { if (x === 35) this.firstColumn.push(s); } };
                pages.push(page);
                return page;
            },
            getPages: () => pages, save() {}
        };
        await pdf.render(model, { PDFDocument: { create: () => stub }, rgb() {} }, null, null);
        assert.ok(pages.length > 1);
        assert.ok(pages.every(p => p.firstColumn[0] === '№'));
        assert.deepEqual(pages.flatMap(p => p.firstColumn.slice(1)),
            rows.map((_, n) => String(n + 1)));
        assert.equal(Math.round(pages[0].width), i < 3 ? 842 : 595);
    }
});
