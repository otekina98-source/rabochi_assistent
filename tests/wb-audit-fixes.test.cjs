const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const PDFLib = require('../data/wildberries/wb-lp-pics/vendor/pdf-lib.min.js');
const script = fs.readFileSync(require.resolve('../data/wildberries/wb-lp-pics/script.js'), 'utf8');
function context() {
    const node = { addEventListener() {} };
    return vm.createContext({
        document: { body: { dataset: { lpMode: 'without-images' } }, currentScript: { src: 'https://test.local/script.js' }, getElementById() { return node; } },
        pdfjsLib: { GlobalWorkerOptions: {} }, PickingPDF: { mirror() {}, bind() {} },
        PDFLib: { PDFDocument: { load: PDFLib.PDFDocument.load.bind(PDFLib.PDFDocument),
            create: async () => {
                const doc = await PDFLib.PDFDocument.create();
                const copy = doc.copyPages.bind(doc);
                doc.copyPages = (from, indexes) => copy(from, Array.from(indexes));
                return doc;
            } } }, URL, Map, Set,
    });
}
test('WB labels only exports a fully matched batch in requested order', async () => {
    const c = context();
    vm.runInContext(script, c);
    const input = await PDFLib.PDFDocument.create();
    for (const width of [100, 150]) input.addPage([width, 100]);
    const shk = { bytes: await input.save(), byStickerIdx: new Map([['A', 0], ['B', 1]]) };
    const exact = await c.buildShkPdf([{ sticker: 'B' }, { sticker: 'A' }], shk);
    assert.deepEqual((await PDFLib.PDFDocument.load(exact)).getPages().map(p => p.getWidth()), [150, 100]);
    assert.equal(await c.buildShkPdf([{ sticker: 'A' }, { sticker: 'C' }], shk), null);
    assert.equal(await c.buildShkPdf([{ sticker: 'A' }], shk), null);
    assert.equal(await c.buildShkPdf([{ sticker: 'A' }, { sticker: 'A' }], shk), null);
});
test('WB labels distinguish duplicate source pages and duplicate tasks', () => {
    const c = context();
    vm.runInContext(script, c);
    const result = c.planWbLabels([{num:'1',sticker:'A'},{num:'2',sticker:'C'},{num:'3',sticker:'C'}],
        { pages: 3, byStickerIdx:new Map([['C',2]]),pagesBySticker:new Map([['A',[0,1]],['C',[2]]]) });
    assert.deepEqual(Array.from(result.ambiguous), ['1','2','3']);
    assert.equal(result.extras, 3);
});
