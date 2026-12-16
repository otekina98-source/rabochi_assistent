'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const routes = [
    'ozon/list-reestr', 'ozon/podbor-reestr', 'ozon/otmenennye-zakazy',
    'yandex-market/akt-reestr', 'yandex-market/shk-reestr',
    'yandex-market/gruzomesta', 'yandex-market/otmeny'
];
test('discrepancies come before the optional next-step panel in each reconciliation view', () => {
    for (const route of routes) {
        const html = fs.readFileSync(path.join(__dirname, '../data', route, 'index.html'), 'utf8');
        assert.equal(html.match(/data-reconciliation-next=/g)?.length, 1, route);
        assert.match(html, /class="[^"]*\breconciliation-result\b[^"]*"/, route);
        const result = html.indexOf(route === 'yandex-market/otmeny' ? 'id="result"' : 'id="resultsBody"');
        assert.ok(result >= 0 && result < html.indexOf('data-reconciliation-next='), route);
        assert.match(html, /<details class="reconciliation-next"[^>]* hidden>\s*<summary>Что делать дальше<\/summary>/, route);
        assert.doesNotMatch(html, /<details class="reconciliation-next"[^>]*\bopen\b/, route);
        assert.match(html, /-reconcile\.css\?v=3"/, route);
    }
});
