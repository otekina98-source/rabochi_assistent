const test=require('node:test');
const assert=require('node:assert/strict');
const describe=require('../assets/picking-readiness.js');

test('counts successful files and names the exact missing file',()=>{
    const fields=[
        {label:'лист сборки',state:'ready'}, {label:'этикетки',state:'ready'},
        {label:'прайс 1С',state:'ready'}, {label:'заказы из 1С',state:'missing'}
    ];
    assert.deepEqual(describe(fields,true),{
        state:'waiting',text:'Готово 3 из 4. Осталось загрузить: заказы из 1С.'
    });
});
test('distinguishes an unreadable file from files still loading or not supplied',()=>{
    const fields=[{label:'реестр',state:'error'},{label:'прайс',state:'loading'},{label:'этикетки',state:'missing'}];
    const actual=describe(fields,true);
    assert.equal(actual.state,'attention');
    assert.match(actual.text,/Готово 0 из 3.*загрузите заново: реестр.*Осталось загрузить: этикетки.*Загружается: прайс/);
});
test('does not claim the build is available when a disabled button is processing',()=>{
    const fields=[{label:'лист сборки',state:'ready'}];
    assert.match(describe(fields,true).text,/идёт обработка/);
    assert.equal(describe(fields,false).state,'ready');
});
