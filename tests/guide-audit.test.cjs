const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
test('the guide uses the same titles and 15 URLs as the work menu', () => {
    const source = p => fs.readFileSync(require('node:path').join(__dirname, '..', p),'utf8');
    const noop = () => {};
    const nodes = { storesGrid: {}, instructionContent: {}, guideButton: {setAttribute: noop,classList:{add:noop}},
        instructionScreen:{classList:{remove:noop}},closeInstructionButton:{focus:noop} };
    nodes.storesGrid.classList={add:noop};
    const context=vm.createContext({document:{addEventListener:noop,getElementById:id=>nodes[id]}});
    for(const f of ['data/general/instructions.js','data/yandex-market/checks.js','data/wildberries/checks.js','data/ozon/checks.js','app.js']) vm.runInContext(source(f),context);
    vm.runInContext('renderStores(); openInstruction();',context);
    const routes=txt=>[...txt.matchAll(/href="([^"]+)"/g)].map(m=>m[1]).sort();
    assert.equal(routes(nodes.storesGrid.innerHTML).length,15);
    assert.deepEqual(routes(nodes.instructionContent.innerHTML), routes(nodes.storesGrid.innerHTML));
    assert.match(nodes.instructionContent.innerHTML,/Если в файле есть «Статус»/);
});
