/* CET Phase 2: single-source configuration, conservative pricing and quote handoff. */
(() => {
  'use strict';
  const builder = document.querySelector('.cet-builder');
  if (!builder) return;
  const el = id => document.getElementById(id);
  const controlIds = ['cet-type','cet-material','cet-width','cet-depth','cet-height','cet-quantity'];
  const currency = amount => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(amount);
  let catalog = null;
  let priceError = false;
  const defaultSize = {type:'ST',material:'SST',width:'48',depth:'24',height:'30',quantity:'1'};
  const params = new URLSearchParams(location.search);

  const validQuantity = raw => /^\d+$/.test(raw.trim()) && Number.isSafeInteger(Number(raw)) && Number(raw) >= 1;
  function selected() {
    const raw = el('cet-quantity').value;
    const quantity = validQuantity(raw) ? Number(raw) : null;
    const s = {type:el('cet-type').value,material:el('cet-material').value,width:el('cet-width').value,depth:el('cet-depth').value,height:el('cet-height').value,quantity};
    s.sku = `CET-${s.type}-${s.material}-${s.width}Wx${s.depth}Dx${s.height}H`;
    s.isStandard = s.type==='ST' && s.material==='SST' && s.height==='30' &&
      ((s.width==='48'&&s.depth==='24')||(s.width==='72'&&s.depth==='30'));
    return s;
  }
  function unitPrice(s) {
    if(!s.quantity || !catalog || s.type!=='ST' || s.material!=='SST' || s.quantity>5) return null;
    const tier = catalog.prices?.[s.sku];
    const value = Array.isArray(tier) ? tier[s.quantity-1] : null;
    return Number.isFinite(value) && value>=0 ? value : null;
  }
  function quoteUrl(s, custom=false) {
    const q = new URLSearchParams({product:'cet',sku:s.sku,tabletop:s.type,material:s.material,width:s.width,depth:s.depth,height:s.height});
    if(s.quantity) q.set('quantity',String(s.quantity));
    const price = unitPrice(s);
    if(price!==null){q.set('unit_price',String(price));q.set('estimated_total',String(price*s.quantity));}
    if(custom) q.set('custom','1');
    return '/request-a-quote/?'+q.toString();
  }
  function choose(id, value) {
    const node = el(id), valueString=String(value);
    if(!node || !/^\d+$/.test(valueString)) return;
    if(![...node.options].some(option=>option.value===valueString)){
      const option = document.createElement('option');option.value=valueString;option.textContent=valueString+' (custom review)';node.append(option);
    }
    node.value=valueString;
  }
  function restore() {
    for(const name of ['type','material']){
      const id=name==='type'?'cet-type':'cet-material';
      const value=params.get(name==='type'?'tabletop':name);
      if(value && [...el(id).options].some(x=>x.value===value))el(id).value=value;
    }
    for(const name of ['width','depth','height']) {
      const value=params.get(name);
      if(value && /^\d{1,4}$/.test(value)) choose('cet-'+name,value);
    }
    const quantity=params.get('quantity');
    if(quantity!==null) el('cet-quantity').value=quantity;
  }
  const showError=invalid=>{
    el('cet-quantity-error').hidden=!invalid;
    el('cet-validation-note').hidden=!invalid;
    el('cet-quantity').setAttribute('aria-invalid',String(invalid));
  };
  function render(){
    const s=selected(),invalid=s.quantity===null;
    showError(invalid);
    el('cet-sku').textContent=s.sku;
    el('cet-quote-link').href=quoteUrl(s);
    el('cet-custom-link').href=quoteUrl(s,true);
    el('cet-drawing-link').href=quoteUrl(s,true);
    const status=s.isStandard?'Documented standard CET model.':s.type==='PT'?'Perforated top — custom quotation and engineering review.':s.material==='SSTL'?'316L stainless — engineering review.':'Nonstandard dimensions — engineering review required.';
    el('cet-config-status').textContent=status;
    const price = unitPrice(s);
    const label=el('cet-price-label'),amount=el('cet-price-value'),total=el('cet-order-total'),bulk=Boolean(s.quantity&&s.quantity>5);
    if(invalid) {label.textContent='Price';amount.textContent='Enter a valid quantity';total.textContent='Correct quantity to continue.';}
    else if(s.type==='PT'||s.material==='SSTL'||bulk){
      label.textContent='Price';amount.textContent='Price provided after review';
      total.textContent=bulk?'Orders above five tables require a project quotation.':'Submit this configuration for a formal quotation.';
    } else if(price!==null) {
      label.textContent=s.isStandard?'Unit price':'Catalog unit price · review required';
      amount.textContent=currency(price)+' per table';
      total.textContent=(s.isStandard?'Equipment subtotal: ':'Estimated equipment subtotal · subject to review: ')+currency(price*s.quantity);
    } else {
      label.textContent='Price';amount.textContent=!catalog&&!priceError?'Loading current prices…':'Price provided after review';
      total.textContent='Submit your configuration for pricing review.';
    }
    el('cet-price-note').textContent='Includes worksurface, frame, legs, levelers, assembly hardware and packaging supplies. Shipping and freight are additional.';
    el('cet-quote-link').setAttribute('aria-disabled',String(invalid));
    el('cet-quote-link').classList.toggle('is-disabled',invalid);
    el('cet-quote-link').tabIndex=invalid?-1:0;
    const img=el('cet-preview');
    img.src=s.type==='PT'?'/assets/Table%203.PNG':'/assets/Table%201.PNG';
    img.alt=s.type==='PT'?'Representative CAD image of a perforated-top table':'Representative CAD image of a solid-top table';
  }
  el('cet-quote-link').addEventListener('click',e=>{if(!selected().quantity){e.preventDefault();el('cet-quantity').focus();}});
  for(const id of controlIds){const node=el(id);node.addEventListener('change',render);node.addEventListener('input',render);}
  document.querySelectorAll('[data-cet-preset]').forEach(button=>button.addEventListener('click',()=>{
    const [w,d,h]=button.dataset.cetPreset.split(',');
    el('cet-type').value='ST';el('cet-material').value='SST';
    choose('cet-width',w);choose('cet-depth',d);choose('cet-height',h);
    for(const id of ['cet-width','cet-depth','cet-height']) el(id).dispatchEvent(new Event('change',{bubbles:true}));
    render();el('configure-title').scrollIntoView({behavior:'smooth',block:'start'});
  }));
  document.querySelectorAll('[data-cet-style]').forEach(a=>a.addEventListener('click',()=>{
    el('cet-type').value=a.dataset.cetStyle;render();
  }));
  // Phase 3A: opt-in basket does not replace the existing single-item RFQ route.
  const editingLineId = params.get('basket_edit');
  if (editingLineId) el('cet-add-to-basket').textContent = 'Update Quote Basket Item';
  el('cet-add-to-basket').addEventListener('click', () => {
    const feedback = el('cet-add-feedback');
    const basket = window.EISQuoteBasket;
    const s = selected();
    el('cet-view-basket').hidden = true;
    if (!s.quantity || s.quantity > 999) {
      feedback.textContent = 'Enter a whole-number quantity from 1 to 999.';
      el('cet-quantity').focus();
      return;
    }
    if (!basket) {
      feedback.textContent = 'Quote basket is unavailable. Use Request a Quote Now.';
      return;
    }
    try {
      const previous = editingLineId ? basket.getItems().find(x => x.clientLineId === editingLineId) : null;
      const input = {
        productFamily: 'cet',
        sku: s.sku,
        quantity: s.quantity,
        options: {type:s.type,material:s.material,width:s.width,depth:s.depth,height:s.height},
        notes: previous ? previous.notes : ''
      };
      const result = editingLineId ? basket.replace(editingLineId, input) : basket.add(input);
      const warning = basket.status().warning;
      feedback.textContent = (editingLineId ? 'Quote item updated.' : result.merged ? 'Quantity added to your existing quote line.' : 'Table added to your quote basket.') +
        (warning ? ' ' + warning : '');
      el('cet-view-basket').hidden = false;
      window.EISConversion?.track('cet_quote_basket_added');
    } catch (error) {
      feedback.textContent = error.message || 'Unable to save the quote item.';
    }
  });
  el('cet-copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(selected().sku);el('cet-copy-status').textContent='SKU copied.';}
    catch{el('cet-copy-status').textContent='Select the SKU above to copy.';}
  });
  el('cet-download').addEventListener('click',()=>{
    const s=selected();if(!s.quantity){el('cet-quantity').focus();render();return;}
    document.querySelector('.cet-print-sheet')?.remove();
    const sheet=document.createElement('section');sheet.className='cet-print-sheet';
    const rows=[
      ['Configuration SKU',s.sku],
      ['Top style',s.type==='ST'?'Solid':'Perforated (engineering review)'],
      ['Material',s.material==='SST'?'304 stainless steel':'316L stainless steel (review)'],
      ['Dimensions',s.width+' W × '+s.depth+' D × '+s.height+' H in.'],
      ['Quantity',String(s.quantity)],
      ['Configuration status',s.isStandard?'Standard':'Engineering review required'],
      ['Equipment unit price',unitPrice(s)!==null?currency(unitPrice(s)):'Price provided after review'],
      ['Equipment subtotal',unitPrice(s)!==null?currency(unitPrice(s)*s.quantity):'Quotation required'],
      ['Shipping / freight','Additional, quoted separately']
    ];
    const heading=document.createElement('h1');heading.textContent='Eden Industrial Systems — CET Configuration Summary';sheet.append(heading);
    const intro=document.createElement('p');intro.textContent='Prepared '+new Date().toLocaleDateString()+' · Not a formal quotation';sheet.append(intro);
    const table=document.createElement('table');for(const [k,v] of rows){const tr=document.createElement('tr');for(const value of [k,v]){const td=document.createElement('td');td.textContent=value;tr.append(td);}table.append(tr);}sheet.append(table);
    const note=document.createElement('p');note.textContent='Equipment price includes worksurface, frame, four legs, levelers, hardware and packaging supplies. Freight, tax, availability and lead time are confirmed with the quotation.';sheet.append(note);
    const link=document.createElement('p');link.textContent='edenindustrialsystems.com/tables/ · sales@edenindustrialsystems.com';sheet.append(link);
    document.body.append(sheet);
    const cleanup=()=>{sheet.remove();window.removeEventListener('afterprint',cleanup);};
    window.addEventListener('afterprint',cleanup);window.print();
  });
  el('cet-enable-3d').addEventListener('click',()=>{
    if(el('cet-3d').hidden){el('cet-3d').hidden=false;el('cet-3d').dispatchEvent(new Event('eis-3d-activate'));el('cet-enable-3d').textContent='Show static image';el('cet-image-wrapper').hidden=true;}
    else{el('cet-3d').hidden=true;el('cet-image-wrapper').hidden=false;el('cet-enable-3d').textContent='View in 3D';}
  });
  restore();render();
  fetch('/tables/cet-prices.json').then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();})
    .then(data=>{if(!data || !data.prices || typeof data.prices!=='object')throw Error('Invalid catalog');catalog=data;render();})
    .catch(()=>{priceError=true;catalog=null;render();});
})();