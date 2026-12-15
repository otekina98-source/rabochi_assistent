const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../data/yandex-market');

function helpers(file, start, end, extra) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  return vm.runInNewContext(source.slice(source.indexOf(start), source.indexOf(end)) + '\n' + extra);
}

test('label quantities: blanks, invalid values and conflicting repeated orders need review', () => {
  const base = fs.readFileSync(path.join(root, 'podpis-etiketok/app.js'), 'utf8');
  const pick = (a,b) => base.slice(base.indexOf(a),base.indexOf(b));
  const result = vm.runInNewContext(
    pick('function normalizeHeader','/* ===== Сжатие PDF') +
    pick('function parseReestr','/* Список заказов из ЛК:') +
    pick('function decideByReestrIds','/* Решение по тексту страницы') +
    "const orders = parseReestr([['Идентификатор МП','Количество'], ['00000001',''], ['00000002','1 товар'], ['00000003',1], ['00000003',2], ['00000004',1], ['00000004','1,0']]);\n" +
    "const state = { reestr: orders }; ({ qty1:[...orders.qty1], review:[...orders.blockedQty], conflict:decideByReestrIds(['00000003']).action, good:decideByReestrIds(['00000004']).action })"
  );
  assert.equal(JSON.stringify(result), JSON.stringify({
    qty1:['00000004'], review:['00000001','00000002','00000003'], conflict:'remove', good:'keep'
  }));
});

test('cargo is counted once for exact copies and distinguishes conflicting values', () => {
  const parse = helpers('gruzomesta/script.js','function parseData(text)', 'async function startSverka()', 'parseData');
  const rows = parse('Номер заказа	Количество\n000001\t1\n000001\t1\n000002\t1\n000002\t2\n000003\t1 прим.');
  assert.equal(rows.data['000001'],1);
  assert.equal(rows.data['000002'],1);
  assert.deepEqual([...rows.duplicates],['000001','000002']);
  assert.deepEqual([...rows.conflicts],['000002']);
  assert.deepEqual([...rows.invalid],['000003']);
});
