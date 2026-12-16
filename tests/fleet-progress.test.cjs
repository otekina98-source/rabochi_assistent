'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('existing marketplace progress bars load the matching decorative van', () => {
    const markets = new Set();
    for (const file of fs.globSync('data/*/*/index.html')) {
        const html = fs.readFileSync(file, 'utf8');
        const needsFleet = html.includes('class="progress-bar"') || html.includes('reconciliation-board.js');
        assert.equal(html.includes('fleet-progress.css'), needsFleet, file);
        if (!needsFleet) continue;
        const market = file.split(/[\\/]/)[1];
        assert.match(html, new RegExp('data-fleet-market="' + market + '"'), file);
        markets.add(market);
    }
    const styles = fs.readFileSync('assets/fleet-progress.css', 'utf8');
    assert.equal(markets.size, 3);
    const art = [...markets].map(market => styles.match(new RegExp(
        'data-fleet-market="' + market + '"\\] \\{\\s*--fleet-van-art: url\\("([^"]+)"'))?.[1]);
    assert.ok(art.every(url => url?.startsWith('data:image/svg+xml,')));
    assert.equal(new Set(art).size, 3);
});
