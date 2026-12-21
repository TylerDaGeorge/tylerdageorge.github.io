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

test('all priced dimensions and options display exact configured-SKU prices',async()=>{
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
    const q=qp(a.el('cet-quote-link').href);
    assert.equal(q.get('accessories'),opt);
    const expected='CET-ST-SST-36Wx36Dx30H'+({SHELF:'-2',CASTERS:'-1',BOTH:'-1-2'})[opt];
    const price=catalog.prices[expected][0];
    assert.equal(q.get('unit_price'),String(price));
    assert.equal(q.get('estimated_total'),String(price));
    assert.match(a.el('cet-price-value').textContent,/^\$/);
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

test('all 144 configured ST-SST SKUs and 720 quantity-tier prices resolve exactly',()=>{
  const a=setup('tables/index.html'),api=a.win.EISQuoteBasket;
  const suffixes={NONE:'',CASTERS:'-1',SHELF:'-2',BOTH:'-1-2'};
  let count=0;
  for(const width of [36,48,60,72,84,96])for(const depth of [24,30,36])for(const height of [30,36]){
    const options={type:'ST',material:'SST',width,depth,height};
    const base=api.cetSku(options);
    for(const [opt,suffix] of Object.entries(suffixes)){
      const sku=base+suffix,prices=catalog.prices[sku];
      assert.ok(Array.isArray(prices)&&prices.length===5,sku+' is complete');
      assert.equal(api.cetSku(options,opt),sku);
      for(let qty=1;qty<=5;qty++){
        assert.ok(Number.isSafeInteger(prices[qty-1])&&prices[qty-1]>0&&prices[qty-1]%5===0,sku);
        assert.equal(api.cetUnitPrice(catalog,options,qty,opt),prices[qty-1]);
        count++;
      }
      assert.equal(api.cetUnitPrice(catalog,options,6,opt),null);
      assert.equal(api.cetUnitPrice(catalog,{...options,type:'PT'},1,opt),null);
      assert.equal(api.cetUnitPrice(catalog,{...options,material:'SSTL'},1,opt),null);
    }
  }
  assert.equal(count,720);
  assert.equal(Object.keys(catalog.prices).filter(s=>s.startsWith('CET-ST-SST-')).length,144);
  const options={type:'ST',material:'SST',width:48,depth:24,height:30};
  assert.equal(api.cetUnitPrice(catalog,options,1,'INVALID'),null);
  assert.equal(api.cetUnitPrice(catalog,{...options,width:42},1,'NONE'),null);
  assert.equal(api.cetUnitPrice({prices:{[api.cetSku(options)]:[1285,1210,1185,1170,1165]}},options,1,'BOTH'),null);
  assert.equal(api.cetUnitPrice(catalog,options,0,'NONE'),null);
  assert.equal(api.cetUnitPrice(catalog,options,1.5,'NONE'),null);
});
test('configured accessory pricing survives direct quote and quantity changes and basket review',async()=>{
  const a=setup('tables/index.html','?tabletop=ST&material=SST&width=72&depth=30&height=30&quantity=2&accessories=BOTH');
  a.run('tables/cet.js');await tick();
  const base='CET-ST-SST-72Wx30Dx30H-1-2',price=catalog.prices[base][1];
  const usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  assert.equal(a.el('cet-price-value').textContent,usd(price));
  a.click('cet-add-to-basket');
  const b=setup('request-a-quote/index.html','?'+qp(a.el('cet-quote-link').href));
  b.run('assets/js/quote-phase2.js');await tick();
  assert.ok(b.el('cet-selected-pricing').textContent.includes(usd(price*2)));
  b.el('quantity').value='3';b.el('quantity').dispatchEvent({type:'input'});
  assert.ok(b.el('cet-selected-pricing').textContent.includes(usd(catalog.prices[base][2]*3)));
  const c=setup('quote-basket/index.html','',a.saved());c.run('assets/js/quote-basket-page.js');await tick();
  assert.ok(c.el('basket-total').textContent.includes(usd(price*2)));
});
test('laminate and ESD colors use canonical SKU suffixes and survive quote restoration',async()=>{
  for(const [surface,color,type,esd] of [['LT-WHT','WHT','LT',false],['LT-BLK','BLK','LT',false],['ESD-LT-WHT','WHT','ESD-LT',true],['ESD-LT-BLK','BLK','ESD-LT',true]]){
    const a=setup('tables/index.html','?'+new URLSearchParams({tabletop:type,material:color,width:'72',depth:'30',height:'30',quantity:'1'}));
    a.run('tables/cet.js');await tick();
    assert.equal(a.el('cet-type').value,surface);assert.equal(a.el('cet-material-field').hidden,true);
    for(const [opt,suffix] of Object.entries({NONE:'',CASTERS:'-1',SHELF:'-2',BOTH:'-1-2'})){
      a.select('cet-accessories',opt);
      const expected='CET-LT-'+color+'-72Wx30Dx30H'+suffix+(esd?'-3':'');
      assert.equal(a.el('cet-sku').textContent,expected);
      const q=qp(a.el('cet-quote-link').href);assert.equal(q.get('sku'),expected);assert.equal(q.has('unit_price'),false);
      a.click('cet-add-to-basket');
      const b=setup('request-a-quote/index.html','?'+q);
      b.run('assets/js/quote-phase2.js');await tick();
      assert.equal(b.el('requested-sku').value,expected);
      assert.match(b.el('cet-selected-description').textContent,esd?/ESD laminate top/:/laminate top/);
      assert.match(b.el('cet-selected-description').textContent,color==='WHT'?/White/:/Black/);
      const edit=qp(b.el('cet-edit-link').href);assert.equal(edit.get('tabletop'),type);assert.equal(edit.get('material'),color);
    }
    const c=setup('quote-basket/index.html','',a.saved());c.run('assets/js/quote-basket-page.js');await tick();
    assert.equal(c.el('basket-items').children.length,4);
    assert.match(c.el('basket-items').children[3].children[1].textContent,new RegExp('CET-LT-'+color+'.*-1-2'+(esd?'-3':'')));
    a.select('cet-type','ST');assert.equal(a.el('cet-material-field').hidden,false);
  }
});
test('CAD preview includes the isolated supplied caster, laminate and lower shelf mesh assets',()=>{
  const glb=fs.readFileSync(path.join(__dirname,'../assets/models/cet-preview-components.glb'));
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(4),2);
  assert.equal(glb.readUInt32LE(8),glb.length);
  const model=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.deepEqual(model.nodes.map(n=>n.name),['BrakedCaster','LaminateTop','ShelfPan','ShelfRail']);
  assert.equal(model.meshes.length,4);
  assert.ok(model.meshes.every(m=>m.primitives.every(p=>model.accessors[p.attributes.POSITION].count>0)));
  const viewer=read('tables/cet-3d.js');
  assert.match(viewer,/GLTFLoader/);
  assert.match(viewer,/cet-accessories'\]\.forEach/);
  assert.match(viewer,/W\/72,D\/30/);
  assert.match(viewer,/shelf=\['SHELF','BOTH'\]/);
  assert.match(viewer,/shelfW\/64,shelfD\/26/);
  assert.match(viewer,/shelfY=bottom\+12/);
  assert.match(viewer,/components\.shelfRail/);
  assert.doesNotMatch(read('tables/index.html'),/Lower shelf is included in your quote request but not shown/);
  // Validate exported CAD dimensions and origins from the actual transformed vertex coordinates.
  const binary=28+glb.readUInt32LE(12);
  const expected={ShelfPan:[64,2.0978,26],ShelfRail:[63.9044,2,2]};
  for(const node of model.nodes.filter(n=>n.name in expected)){
    const matrix=node.matrix, lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const primitive of model.meshes[node.mesh].primitives){
      const acc=model.accessors[primitive.attributes.POSITION], view=model.bufferViews[acc.bufferView];
      assert.equal(acc.componentType,5126);
      for(let i=0;i<acc.count;i++){
        const offset=binary+(view.byteOffset||0)+(acc.byteOffset||0)+i*(view.byteStride||12);
        const pos=[0,4,8].map(o=>glb.readFloatLE(offset+o));
        for(let a=0;a<3;a++){
          const x=(matrix[a]*pos[0]+matrix[a+4]*pos[1]+matrix[a+8]*pos[2]+matrix[a+12])/.0254;
          lo[a]=Math.min(lo[a],x);hi[a]=Math.max(hi[a],x);
        }
      }
    }
    expected[node.name].forEach((size,a)=>assert.ok(Math.abs(hi[a]-lo[a]-size)<.002,node.name+' dimensions'));
    assert.ok(Math.abs(hi[1]-(node.name==='ShelfPan'?0:-.0478))<.002);
  }
});


test('search product snippet has a real visible price matching the default CET catalog SKU',async()=>{
  const a=setup('tables/index.html');
  const schema=JSON.parse(a.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const sku='CET-ST-SST-48Wx24Dx30H',price=catalog.prices[sku][0],currency=catalog.currency;
  assert.equal(schema['@type'],'Product');
  assert.equal(schema.sku,sku);
  assert.equal(schema.offers['@type'],'Offer');
  assert.equal(schema.offers.price,price);
  assert.equal(schema.offers.priceCurrency,currency);
  assert.equal(schema.offers.url,'https://edenindustrialsystems.com/tables/');
  assert.equal(schema.review,undefined);assert.equal(schema.aggregateRating,undefined);
  assert.equal(schema.offers.availability,undefined);
  assert.equal(a.el('cet-type').value,'ST');assert.equal(a.el('cet-material').value,'SST');
  assert.equal(a.el('cet-width').value,'48');assert.equal(a.el('cet-depth').value,'24');assert.equal(a.el('cet-height').value,'30');
  assert.equal(a.el('cet-accessories').value,'NONE');assert.equal(a.el('cet-quantity').value,'1');
  const formatted=new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:0}).format(price);
  assert.equal(a.html.match(/<p id="cet-price-value"[^>]*>([^<]+)<\/p>/)[1],formatted);
  assert.ok(a.html.includes('Estimated equipment subtotal: '+formatted));
  a.run('tables/cet.js');await tick();
  assert.equal(a.el('cet-price-value').textContent,formatted);
});
test('quote-only CSC page does not supply an invalid Product snippet or invented offer',()=>{
  const html=read('products/csc/index.html');
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema['@type'],'WebPage');
  assert.equal(schema.offers,undefined);assert.equal(schema.review,undefined);assert.equal(schema.aggregateRating,undefined);
});

// A release must not mix the previous surcharge implementation with the new catalog.
test('all pricing pages load release-versioned calculation scripts and catalog',()=>{
  const version='20261221';
  for(const [page,script] of [['tables/index.html','tables/cet.js'],['quote-basket/index.html','assets/js/quote-basket-page.js'],['request-a-quote/index.html','assets/js/quote-phase2.js']]){
    assert.ok(read(page).includes('src="/assets/js/quote-basket.js?v='+version+'b"'));
    const scriptVersion=script==='assets/js/quote-phase2.js'?version:version+'b';
    assert.ok(read(page).includes('src="/'+script+'?v='+scriptVersion+'"'));
    assert.ok(read(script).includes("fetch('/tables/cet-prices.json?v="+version+"'"));
  }
});

test('CET preview stays illustrative and the signed drawing approval process is clear',()=>{
  const html=read('tables/index.html');
  assert.match(html,/Illustrative 3D preview/);
  assert.doesNotMatch(html,/cet-shelf-preview-note|lower shelf preview shows an earlier construction/);
  assert.doesNotMatch(read('tables/cet.js'),/cet-shelf-preview-note/);
  assert.match(html,/Manufacturing begins after the signed approval drawing is returned/);
});

test('customer-facing quote labels are consistent while legacy links and IDs remain intact',async()=>{
  for(const page of ["index.html","products/csc/index.html","request-a-quote/index.html","products/index.html","quote-basket/index.html","404.html","resources/index.html","contact/index.html","about/index.html","cleanroom-tables/index.html","stainless-steel-lab-tables/index.html","tables/index.html","quote-request/index.html"]){
    const html=read(page);
    assert.match(html,/data-basket-link(?: aria-current="page")?>Quotes </,page);
    assert.doesNotMatch(html,/>Quote Basket |Add to Quote Basket|View your quote basket/);
    assert.match(html,/\/assets\/js\/quote-basket\.js\?v=20261221b/);
  }
  for(const [page,id] of [['tables/index.html','cet-add-to-basket'],['products/csc/index.html','csc-add-to-basket']]){
    assert.match(read(page),new RegExp('id="'+id+'"[^>]*>Add to Quote<'));
    assert.match(read(page),/>View Quote →</);
  }
  const a=setup('tables/index.html');a.run('tables/cet.js');await tick();a.click('cet-add-to-basket');
  assert.match(a.el('cet-add-feedback').textContent,/Table added to your quote\./);
  assert.match(read('quote-basket/index.html'),/Your quote\./);
  assert.match(read('quote-basket/index.html'),/>Copy Quote Details</);
});
