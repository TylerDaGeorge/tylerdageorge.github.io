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

test('old CET basket entries without accessories still load with levelers',()=>{
  const shared=store(), a=boot(shared);
  a.add(cet(48,24));
  const legacy=JSON.parse(shared.snapshot());
  delete legacy.items[0].accessories;
  shared.setItem(KEY,JSON.stringify(legacy));
  assert.equal(boot(shared).getItems()[0].accessories,'NONE');
});
test('CET accessory combinations stay separate and survive edits and reloads',()=>{
  const shared=store(), a=boot(shared);
  a.add(cet(36,36));
  a.add({...cet(36,36),accessories:'SHELF'});
  const both=a.add({...cet(36,36),accessories:'BOTH'}).clientLineId;
  a.add({...cet(36,36),accessories:'BOTH'});
  const b=boot(shared);
  assert.equal(b.count(),3);
  assert.equal(b.getItems().find(x=>x.clientLineId===both).quantity,2);
  b.setNotes(both,'Keep clean');
  b.replace(both,{...cet(72,30,2,'Keep clean'),accessories:'CASTERS'});
  const changed=boot(shared).getItems().find(x=>x.clientLineId===both);
  assert.equal(changed.accessories,'CASTERS');
  assert.equal(changed.notes,'Keep clean');
  assert.equal(changed.sku,'CET-ST-SST-72Wx30Dx30H-1');
});
test('wire payload uses accepted RFQ fields and protects accessory details from notes edits',()=>{
  const a=boot(store()),id=a.add({...cet(48,24),accessories:'BOTH'}).clientLineId;
  a.setNotes(id,'Custom note');
  const line=a.getItems()[0], outgoing=a.wireItem(line);
  assert.equal(outgoing.notes,'CET options: Lower shelf + caster wheels with brakes\nCustom note');
  assert.equal(line.sku,'CET-ST-SST-48Wx24Dx30H-1-2');
  assert.equal(outgoing.sku,'CET-ST-SST-48Wx24Dx30H');
  assert.equal(outgoing.configuredSku,line.sku);
  assert.deepEqual(Object.keys(outgoing).sort(),['configuredSku','notes','options','productFamily','quantity','sku']);
  assert.deepEqual(Object.keys(outgoing.options).sort(),['depth','height','material','type','width']);
  assert.throws(()=>a.setNotes(id,'x'.repeat(a.noteLimit('BOTH')+1)));
  assert.throws(()=>a.add({...cet(48,24),accessories:'UNKNOWN'}));
  a.setNotes(id,'');
  assert.equal(a.wireItem(a.getItems()[0]).notes,'CET options: Lower shelf + caster wheels with brakes');
  a.add(csc());
  assert.equal(a.wireItem(a.getItems()[1]).notes,'');
});

test('CET suffixes are canonical, and previously saved accessory lines migrate without loss',()=>{
  const shared=store(),a=boot(shared);
  const suffixes={NONE:'',CASTERS:'-1',SHELF:'-2',BOTH:'-1-2'};
  for(const [accessories,suffix] of Object.entries(suffixes)){
    const input={...cet(48,24),accessories};
    a.add(input);
    assert.equal(a.getItems().at(-1).sku,input.sku+suffix);
  }
  const legacy=JSON.parse(shared.snapshot());
  legacy.items.forEach(item=>item.sku='CET-ST-SST-48Wx24Dx30H');
  shared.setItem(KEY,JSON.stringify(legacy));
  const next=boot(shared);
  assert.deepEqual(Array.from(next.getItems(),item=>item.sku),Object.values(suffixes).map(s=>'CET-ST-SST-48Wx24Dx30H'+s));
  assert.throws(()=>next.add({...cet(48,24),accessories:'SHELF',sku:'CET-ST-SST-48Wx24Dx30H-1'}));
});
