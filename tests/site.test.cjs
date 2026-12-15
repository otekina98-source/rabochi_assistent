const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { readRows } = require('../assets/reestr-file.js');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');

test('registry detects header below the title and keeps identifiers as strings', () => {
    assert.deepEqual(readRows([['Реестр'],['Телефон 1','Идентификатор МП'],['987','001-22-1'],['','ii0123456789'],['','001-22-1']]), {values:['001-22-1','ii0123456789'],duplicates:1});
});
test('falls back to Телефон 1 and rejects files without a known header', () => {
    assert.deepEqual(readRows([['Телефон1'],[' 007 ']]), {values:['007'],duplicates:0});
    assert.throws(() => readRows([['Сумма'],['531']]), /не найден столбец/);
});
test('marketplace tools render native links; there is no search', () => {
    const grid = {};
    const listeners = {};
    const guide = {addEventListener() {}};
    const context = vm.createContext({document: {
        addEventListener(name, fn) { listeners[name]=fn; },
        getElementById(id) { return id === 'storesGrid' ? grid : guide; },
    }});
    for (const file of ['data/general/instructions.js','data/yandex-market/checks.js','data/wildberries/checks.js','data/ozon/checks.js','app.js']) vm.runInContext(read(file),context,{filename:file});
    listeners.DOMContentLoaded();
    const links = [...grid.innerHTML.matchAll(/<a href="([^"]+)"/g)];
    assert.equal(links.length,13);
    for(const [,url] of links) assert.ok(fs.existsSync(path.join(root,url)),url);
    assert.doesNotMatch(grid.innerHTML,/onclick=/);
    assert.doesNotMatch(read('index.html')+read('app.js')+read('styles.css'),/searchInput|setupSearch|search-box/);
});
test('HTML pages have no broken local JS or CSS references', () => {
    for (const file of ['index.html', ...fs.readdirSync(path.join(root,'data'),{recursive:true}).map(f => 'data/'+f).filter(f => f.endsWith('.html'))]) {
        for (const [,url] of read(file).matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)) {
            if (/^(?:https?:)?\/\//.test(url)) continue;
            assert.ok(fs.existsSync(path.resolve(root,path.dirname(file),url.split('?')[0])), file + ': ' + url);
        }
    }
});
