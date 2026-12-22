'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const build = require('../scripts/build-shared-css.cjs');

test('shared styles match their canonical sources and every tool loads one correct bundle', () => {
    build(true);
    const data = path.join(__dirname, '../data');
    let pages = 0;
    for (const [market, palette] of [['wildberries', 'wb'], ['ozon', 'ozon'], ['yandex-market', 'yandex']]) {
        for (const dir of fs.readdirSync(path.join(data, market))) {
            const file = path.join(data, market, dir, 'index.html');
            if (!fs.existsSync(file)) continue;
            const html = fs.readFileSync(file, 'utf8');
            const links = [...html.matchAll(/assets\/shared-css\/([\w-]+)\.css/g)];
            assert.equal(links.length, 1, file);
            assert.ok(links[0][1].startsWith(palette + '-'), file);
            pages++;
        }
    }
    assert.equal(pages, 15);
});
