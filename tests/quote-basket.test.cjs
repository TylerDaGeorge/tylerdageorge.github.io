/* Run with: node tests/quote-basket.test.cjs. No dependencies required. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '../assets/js/quote-basket.js'), 'utf8');
const KEY = 'eis.rfqBasket.v1';
function store() {
  const data = new Map();
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k,v) { data.set(k,v); },
    snapshot() { return data.get(KEY); }
  };
}
function boot(localStorage) {
  const listeners = {};
  const window = {
    localStorage,
    crypto: { randomUUID: crypto.randomUUID },
    addEventListener(name,fn) { listeners[name] = fn; },
    dispatchEvent() {}
  };
  const document = { querySelectorAll() { return []; } };
  class CustomEvent { constructor(name,config) { this.type=name; this.detail=config.detail; } }
  vm.runInNewContext(source,{window,document,CustomEvent,console,Uint8Array,Date,JSON});
  return window.EISQuoteBasket;
}
function cet(width,depth,quantity=1,notes='') {
  return { productFamily:'cet',sku:'CET-ST-SST-'+width+'Wx'+depth+'Dx30H',
    options:{type:'ST',material:'SST',width:String(width),depth:String(depth),height:'30'},
    quantity,notes };
}
function csc() {
  return { productFamily:'csc',sku:'CSC-24Wx12Dx12H-RECIRC-PAINTED-RH-NS-NONE',
    options:{width:'24',depth:'12',height:'12',airflow:'RECIRC',material:'PAINTED',door:'RH',shelf:'No',gauge:'NONE'},
    quantity:1,notes:'' };
}
test('two CET variants and a CSC persist after page reload',() => {
  const shared = store(), first = boot(shared);
  first.add(cet(48,24)); first.add(cet(72,30,2)); first.add(csc());
  const next = boot(shared);
  assert.equal(next.count(),3);
  assert.deepEqual(Array.from(next.getItems(),x=>x.quantity),[1,2,1]);
});
test('identical lines combine quantity; differing notes remain separate',() => {
  const a = boot(store());
  a.add(cet(48,24,1)); a.add(cet(48,24,3));
  assert.equal(a.count(),1); assert.equal(a.getItems()[0].quantity,4);
  a.add(cet(48,24,1,'special packaging'));
  assert.equal(a.count(),2);
});
test('editing a line preserves its ID while changing the variant',() => {
  const a = boot(store()), id = a.add(cet(48,24)).clientLineId;
  a.replace(id,cet(72,30,2));
  assert.equal(a.count(),1);
  assert.equal(a.getItems()[0].clientLineId,id);
  assert.equal(a.getItems()[0].sku,'CET-ST-SST-72Wx30Dx30H');
});
test('quantity, notes and remove affect only the chosen line',() => {
  const a = boot(store()), first=a.add(cet(48,24)).clientLineId;
  a.add(csc());
  a.setQuantity(first,5); a.setNotes(first,'inspect finish');
  assert.equal(a.getItems()[0].quantity,5);
  assert.equal(a.getItems()[0].notes,'inspect finish');
  a.remove(first);assert.equal(a.count(),1);assert.equal(a.getItems()[0].productFamily,'csc');
});
test('invalid quantities are rejected without changing storage',() => {
  const shared=store(),a=boot(shared),id=a.add(cet(48,24)).clientLineId;
  const before=shared.snapshot();
  assert.throws(()=>a.setQuantity(id,0));
  assert.throws(()=>a.add(cet(72,30,1000)));
  assert.equal(shared.snapshot(),before);
});
test('corrupt data is never silently overwritten and can be explicitly reset',() => {
  const shared=store();shared.setItem(KEY,'{corrupt json');
  const a=boot(shared);
  assert.throws(()=>a.getItems());
  assert.equal(shared.snapshot(),'{corrupt json');
  a.clear();assert.equal(a.count(),0);
});
test('blocked storage falls back to temporary memory with a warning',() => {
  const bad={getItem(){const e=new Error('blocked');e.name='SecurityError';throw e;},setItem(){throw Error('no access')}};
  const a=boot(bad);a.add(cet(48,24));
  assert.equal(a.count(),1);
  assert.equal(a.status().storageAvailable,false);
  assert.match(a.status().warning,/temporary/i);
});
