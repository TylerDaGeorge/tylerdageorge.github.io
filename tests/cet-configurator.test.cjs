/* UI logic and existing quote handoff checks without browser dependencies. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const catalog=JSON.parse(read('tables/cet-prices.json'));

function setup(page,query='',initialBasket=null) {
  const html=read(page);
  const ids=new Map(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],element()]));
  function element() {
    const listeners={};
    return {value:'',textContent:'',hidden:false,options:[],children:[],required:false,
      classList:{toggle(){}},setAttribute(k,v){this[k]=v},
      addEventListener(name,fn){(listeners[name]??=[]).push(fn)},
      dispatchEvent(event){for(const fn of listeners[event.type]||[])fn(event)},
      append(...children){this.children.push(...children);if(children[0]?.value)this.options.push(...children)},
      replaceChildren(...children){this.children=children},
      querySelectorAll(){return []},focus(){},scrollIntoView(){},setCustomValidity(){},reportValidity(){}};
  }
  const el=id=>{assert.ok(ids.has(id),'Missing HTML id: '+id);return ids.get(id)};
  for(const match of html.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){
    const input=el(match[1]);
    for(const option of match[2].matchAll(/<option([^>]*)>([^<]*)<\/option>/g)){
      const value=option[1].match(/value="([^"]*)"/)?.[1]??option[2];
      input.options.push({value});
      if(input.options.length===1||/\bselected\b/.test(option[1]))input.value=value;
    }
  }
  for(const match of html.matchAll(/<input\b[^>]*\bid="([^"]+)"[^>]*>/g)){
    el(match[1]).value=match[0].match(/\bvalue="([^"]*)"/)?.[1]??'';
  }
  const doc={querySelector:s=>s==='.cet-builder'&&page==='tables/index.html'?{}:s.startsWith('#')?ids.get(s.slice(1))||null:null,
    querySelectorAll:()=>[],getElementById:el,createElement:element,body:element()};
  let saved=initialBasket;
  const win={location:{search:query},localStorage:{getItem:()=>saved,setItem:(k,v)=>saved=v},crypto:{randomUUID:require('node:crypto').randomUUID},
    addEventListener(){},removeEventListener(){},dispatchEvent(){},print(){this.printed=true}};
  const ctx=vm.createContext({document:doc,window:win,location:{search:query},URLSearchParams,
    Event:class {constructor(type){this.type=type}},CustomEvent:class {},console,fetch:async()=>({ok:true,json:async()=>catalog})});
  const run=file=>vm.runInContext(read(file),ctx);
  run('script.js');
  run('assets/js/quote-basket.js');
  const select=(id,value)=>{el(id).value=value;el(id).dispatchEvent({type:'change'})};
  const click=id=>el(id).dispatchEvent({type:'click',preventDefault(){}});
  return {el,run,select,click,win,doc,html,saved:()=>saved};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const qp=url=>new URL(url,'https://edenindustrialsystems.com').searchParams;

test('all priced dimensions share one price label; accessory quote pricing is never guessed',async()=>{
  const a=setup('tables/index.html');
  a.run('tables/cet.js');await tick();
  assert.equal(a.el('cet-price-label').textContent,'Price per table');
  assert.match(a.el('cet-price-value').textContent,/^\$/);
  assert.doesNotMatch(a.html,/cet-config-status|Start with a documented size|cet-image-wrapper|cet-enable-3d/);
  assert.match(a.html,/~7 days \(Confirmed with quote\)/);
  a.select('cet-width','36');a.select('cet-depth','36');
  assert.equal(qp(a.el('cet-quote-link').href).get('unit_price'),String(catalog.prices['CET-ST-SST-36Wx36Dx30H'][0]));
  a.click('cet-add-to-basket');
  for(const opt of ['SHELF','CASTERS','BOTH']){
    a.select('cet-accessories',opt);
    assert.equal(a.el('cet-price-value').textContent,'Confirmed with quote');
    const q=qp(a.el('cet-quote-link').href);
    assert.equal(q.get('accessories'),opt);assert.equal(q.has('unit_price'),false);
    const expected='CET-ST-SST-36Wx36Dx30H'+({SHELF:'-2',CASTERS:'-1',BOTH:'-1-2'})[opt];
    assert.equal(q.get('sku'),expected);assert.equal(a.el('cet-sku').textContent,expected);
    a.click('cet-add-to-basket');
  }
  assert.equal(a.win.EISQuoteBasket.getItems().length,4);
  a.click('cet-download');
  assert.ok(a.win.printed);
  const summary=a.doc.body.children.at(-1);
  assert.match(JSON.stringify(summary.children),/CET-ST-SST-36Wx36Dx30H-1-2/);
  assert.match(JSON.stringify(summary.children),/Lower shelf \+ caster wheels with brakes/);
  a.select('cet-accessories','NONE');
  a.select('cet-quantity','6');assert.equal(qp(a.el('cet-quote-link').href).has('unit_price'),false);
  a.select('cet-quantity','0');assert.equal(a.el('cet-quote-link')['aria-disabled'],'true');
});
test('accessories round-trip through direct quote and edit links with no dimension review requirement',async()=>{
  const a=setup('tables/index.html','?tabletop=ST&material=SST&width=72&depth=36&height=30&quantity=2&accessories=BOTH');
  a.run('tables/cet.js');await tick();
  assert.equal(a.el('cet-accessories').value,'BOTH');
  const b=setup('request-a-quote/index.html','?'+qp(a.el('cet-quote-link').href));
  b.run('assets/js/quote-phase2.js');
  assert.match(b.el('requested-options').value,/Lower shelf \+ caster wheels with brakes/);
  assert.match(b.el('cet-selected-description').textContent,/Lower shelf \+ caster wheels with brakes/);
  assert.equal(b.el('cet-application').required,false);
  assert.equal(b.el('requested-sku').value,'CET-ST-SST-72Wx36Dx30H-1-2');
  assert.equal(qp(b.el('cet-edit-link').href).get('accessories'),'BOTH');
});


test('legacy 48×24×30 quote links restore all option suffixes after shared prefill and at submission',()=>{
  const base='CET-ST-SST-48Wx24Dx30H';
  for(const [accessories,suffix] of Object.entries({NONE:'',CASTERS:'-1',SHELF:'-2',BOTH:'-1-2'})){
    const b=setup('request-a-quote/index.html','?'+new URLSearchParams({product:'cet',sku:base,tabletop:'ST',material:'SST',width:'48',depth:'24',height:'30',quantity:'1',accessories}));
    assert.equal(b.el('requested-sku').value,base);
    b.run('assets/js/quote-phase2.js');
    assert.equal(b.el('requested-sku').value,base+suffix);
    b.select('product','custom');
    assert.equal(b.el('requested-sku').value,'');
    b.select('product','cet');
    assert.equal(b.el('requested-sku').value,base+suffix);
    b.el('quantity').value='2';
    b.el('quantity').dispatchEvent({type:'input'});
    assert.equal(b.el('requested-sku').value,base+suffix);
    // A stale base SKU must never be submitted when options are present.
    b.el('requested-sku').value=base;
    b.el('eis-quote-form').dispatchEvent({type:'submit',preventDefault(){assert.fail('Valid quantity rejected');}});
    assert.equal(b.el('requested-sku').value,base+suffix);
    assert.match(b.html,/id="requested-sku" name="configured_sku"/);
  }
});

test('saved configurator item shows the full SKU in the basket and multi-item quote request',async()=>{
  const base='CET-ST-SST-48Wx24Dx30H',full=base+'-1-2';
  const a=setup('tables/index.html','?tabletop=ST&material=SST&width=48&depth=24&height=30&quantity=1&accessories=BOTH');
  a.run('tables/cet.js');await tick();
  a.click('cet-add-to-basket');
  const legacy=JSON.parse(a.saved());
  legacy.items[0].sku=base;
  const saved=JSON.stringify(legacy);
  const b=setup('quote-basket/index.html','',saved);
  b.run('assets/js/quote-basket-page.js');await tick();
  assert.equal(b.el('basket-items').children[0].children[1].textContent,full);
  const c=setup('quote-request/index.html','',saved);
  c.run('assets/js/rfq-submit.js');
  assert.equal(c.el('rfq-lines').children[0].children[1].textContent,full);
  assert.equal(c.win.EISQuoteBasket.wireItem(c.win.EISQuoteBasket.getItems()[0]).configuredSku,full);
});
