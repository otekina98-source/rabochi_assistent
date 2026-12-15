const test=require('node:test');
const assert=require('node:assert/strict');
const {groupsFor}=require('../assets/reconciliation-next.js');

test('only unmatched orders go into the two source-specific groups; leading zeros survive', () => {
    const rows=[
        {number:'0001',inAkt:true,inReestr:false},
        {number:'0002',inAkt:false,inReestr:true},
        {number:'0003',inAkt:true,inReestr:true}
    ];
    assert.deepEqual(groupsFor('akt',rows).map(g=>g.rows),[['0001'],['0002']]);
    assert.deepEqual(groupsFor('akt',[]).map(g=>g.rows),[[],[]]);
    assert.equal(rows[0].number,'0001');
});
test('box-count discrepancies and only-in-source rows are separate', () => {
    const rows=[{number:'A',status:'mismatch'},{number:'B',status:'only_lk'},
        {number:'C',status:'only_reestr'},{number:'D',status:'match'}];
    assert.deepEqual(groupsFor('boxes',rows).map(g=>g.rows),[['A'],['B'],['C']]);
});
test('cancelled groups use only the completed matcher output', () => {
    assert.deepEqual(groupsFor('ozon-cancel',['10000002-1002-1'])[0].rows,['10000002-1002-1']);
    assert.deepEqual(groupsFor('yandex-cancel',[])[0].rows,[]);
});
