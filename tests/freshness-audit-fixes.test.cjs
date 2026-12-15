const test = require('node:test');
const assert = require('node:assert/strict');
const { createGate, csvCell, setText } = require('../assets/result-freshness.js');

test('stale comparison is hidden until a fresh comparison actually completes', () => {
    const gate = createGate();
    assert.equal(gate.fresh, false);
    assert.equal(gate.complete(), false);
    gate.begin();
    assert.equal(gate.complete(), true);
    assert.equal(gate.fresh, true);
    gate.invalidate();
    assert.equal(gate.ever, true);
    assert.equal(gate.fresh, false);
    assert.equal(gate.complete(), false);
    gate.begin();
    assert.equal(gate.fresh, false);
    assert.equal(gate.complete(), true);
});
test('input replacement during processing prevents late results from becoming fresh', () => {
    const gate = createGate();
    gate.begin();
    gate.invalidate();
    assert.equal(gate.complete(), false);
    assert.equal(gate.fresh, false);
    gate.begin();
    assert.equal(gate.complete(), true);
    assert.equal(gate.fresh, true);
    gate.begin();
    assert.equal(gate.fresh, false);
});
test('reusable CSV output escapes raw fields and keeps numbers and identifiers distinct', () => {
    assert.equal(csvCell('00000012'), '00000012');
    assert.equal(csvCell('a;"b"'), '"a;""b"""');
    assert.equal(csvCell('a,b', ','), '"a,b"');
    assert.equal(csvCell('=2+2'), "'=2+2");
    assert.equal(csvCell(-12), '-12');
    assert.equal(csvCell(null), '');
});
test('reusable text output does not interpret document contents as markup', () => {
    const cell = { innerHTML: 'original' };
    setText(cell, '<literal>');
    assert.equal(cell.textContent, '<literal>');
    assert.equal(cell.innerHTML, 'original');
});
