'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { verdict, numberFromCell } = require('../assets/reconciliation-board.js');

test('compare board reports discrepancy counts with correct Russian plurals', () => {
    for (const [n, text] of [[0,'Всё сошлось'], [1,'1 расхождение'], [2,'2 расхождения'],
        [14,'14 расхождений'], [21,'21 расхождение'], [102,'102 расхождения']]) {
        assert.equal(verdict('dispatch', n, false), text);
    }
});
test('cancellation counts never include unconfirmed manual matches', () => {
    assert.equal(verdict('ozon-cancel', 0, true), 'Нужна ручная проверка');
    assert.equal(verdict('ozon-cancel', 3, true), 'Точных совпадений: 3 · есть ручная проверка');
    assert.equal(verdict('yandex-cancel', 1, false), 'К отмене: 1');
    assert.equal(verdict('yandex-cancel', 0, false), 'Совпадений для отмены нет');
});
test('focus mode copies the untouched order ID without the clipboard icon', () => {
    const orderNumber = '00000000002';
    const control = { dataset: {orderNumber}, textContent: orderNumber + ' 📋' };
    const cell = { querySelector: () => control, textContent: control.textContent };
    assert.equal(numberFromCell(cell), orderNumber);
    assert.equal(numberFromCell({querySelector: () => null, textContent: ' ' + orderNumber}), orderNumber);
});
test('board loads after freshness protection on all seven reconciliation pages only', () => {
    let count = 0;
    for (const file of fs.globSync('data/*/*/index.html')) {
        const html = fs.readFileSync(file, 'utf8');
        const comparison = html.includes('data-reconciliation-next=');
        assert.equal(html.includes('reconciliation-board.css'), comparison, file);
        const script = html.indexOf('reconciliation-board.js');
        assert.equal(script !== -1, comparison, file);
        if (comparison) {
            assert.ok(html.indexOf('result-freshness.js') < script, file);
            count++;
        }
    }
    assert.equal(count, 7);
});
