/* CET Phase 2: single-source configuration, conservative pricing and quote handoff. */
(() => {
  'use strict';
  const builder = document.querySelector('.cet-builder');
  if (!builder) return;
  const el = id => document.getElementById(id);
  const controlIds = ['cet-type','cet-material','cet-width','cet-depth','cet-height','cet-accessories','cet-quantity'];
  const currency = amount => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(amount);
  let catalog = null;
  let priceError = false;
  const params = new URLSearchParams(location.search);

  const validQuantity = raw => /^\d+$/.test(raw.trim()) && Number.isSafeInteger(Number(raw)) && Number(raw) >= 1;
  function selected() {
    const raw = el('cet-quantity').value;
    const quantity = validQuantity(raw) ? Number(raw) : null;
    const surface=el('cet-type').value,laminate=surface.includes('LT-');
    const s = {type:laminate?surface.slice(0,-4):surface,material:laminate?surface.slice(-3):el('cet-material').value,width:el('cet-width').value,depth:el('cet-depth').value,height:el('cet-height').value,accessories:el('cet-accessories').value,quantity};
    s.sku = window.EISQuoteBasket.cetSku(s,s.accessories);
    return s;
  }
  function unitPrice(s) {
    return window.EISQuoteBasket.cetUnitPrice(catalog,s,s.quantity,s.accessories);
  }
  function quoteUrl(s, custom=false) {
    const q = new URLSearchParams({product:'cet',sku:s.sku,tabletop:s.type,material:s.material,width:s.width,depth:s.depth,height:s.height,accessories:s.accessories});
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
      const option = document.createElement('option');option.value=valueString;option.textContent=valueString+' (custom)';node.append(option);
    }
    node.value=valueString;
  }
  function restore() {
    const type=params.get('tabletop'),material=params.get('material');
    const surface=window.EISQuoteBasket.isLaminate(type)?type+'-'+material:type;
    if(surface&&[...el('cet-type').options].some(x=>x.value===surface))el('cet-type').value=surface;
    if(material&&[...el('cet-material').options].some(x=>x.value===material))el('cet-material').value=material;
    for(const name of ['width','depth','height']) {
      const value=params.get(name);
      if(value && /^\d{1,4}$/.test(value)) choose('cet-'+name,value);
    }
    const accessories=params.get('accessories');
    if([...el('cet-accessories').options].some(x=>x.value===accessories))el('cet-accessories').value=accessories;
    const quantity=params.get('quantity');
    if(quantity!==null) el('cet-quantity').value=quantity;
  }
  const showError=invalid=>{
    el('cet-quantity-error').hidden=!invalid;
    el('cet-validation-note').hidden=!invalid;
    el('cet-quantity').setAttribute('aria-invalid',String(invalid));
  };
  function render(){
    const laminate=el('cet-type').value.includes('LT-');
    el('cet-material-field').hidden=laminate;
    el('cet-material').disabled=laminate;
    const s=selected(),invalid=s.quantity===null;
    showError(invalid);
    el('cet-sku').textContent=s.sku;
    el('cet-quote-link').href=quoteUrl(s);
    el('cet-custom-link').href=quoteUrl(s,true);
    const price = unitPrice(s);
    const label=el('cet-price-label'),amount=el('cet-price-value'),total=el('cet-order-total'),bulk=Boolean(s.quantity&&s.quantity>5);
    label.textContent='Price per table';
    if(invalid) {amount.textContent='Enter a valid quantity';total.textContent='Correct quantity to continue.';}
    else if(s.type!=='ST'||s.material==='SSTL'||['SHELF','BOTH'].includes(s.accessories)||bulk){
      amount.textContent='Confirmed with quote';
      total.textContent=bulk?'Orders above five tables are quoted individually.':'Equipment subtotal confirmed with quote.';
    } else if(price!==null) {
      amount.textContent=currency(price);
      total.textContent='Estimated equipment subtotal: '+currency(price*s.quantity);
    } else {
      amount.textContent=!catalog&&!priceError?'Loading current prices…':'Confirmed with quote';
      total.textContent='Equipment subtotal confirmed with quote.';
    }
    el('cet-price-note').textContent='Includes the configured table, attachment hardware and packaging supplies. Shipping and freight are additional.'+(window.EISQuoteBasket.hasCasters(s.accessories)?' Braked casters add '+currency(window.EISQuoteBasket.casterSurcharge)+' per table.':'');
    el('cet-quote-link').setAttribute('aria-disabled',String(invalid));
    el('cet-quote-link').classList.toggle('is-disabled',invalid);
    el('cet-quote-link').tabIndex=invalid?-1:0;
    el('cet-accessory-preview-note').hidden=!['SHELF','BOTH'].includes(s.accessories);
    el('cet-caster-preview-note').hidden=!window.EISQuoteBasket.hasCasters(s.accessories);
  }
  el('cet-quote-link').addEventListener('click',e=>{if(!selected().quantity){e.preventDefault();el('cet-quantity').focus();}});
  for(const id of controlIds){const node=el(id);node.addEventListener('change',render);node.addEventListener('input',render);}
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
        accessories: s.accessories,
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
      ['Top style',window.EISQuoteBasket.cetTopLabel(s.type)],
      [window.EISQuoteBasket.isLaminate(s.type)?'Top color':'Material',window.EISQuoteBasket.cetMaterialLabel(s.material)],
      ['Dimensions',s.width+' W × '+s.depth+' D × '+s.height+' H in.'],
      ['Quantity',String(s.quantity)],
      ['Options',window.EISQuoteBasket.accessoryLabel(s.accessories)],
      ['Lead time','~7 days (Confirmed with quote)'],
      ['Price per table',unitPrice(s)!==null?currency(unitPrice(s)):'Confirmed with quote'],
      ['Equipment subtotal',unitPrice(s)!==null?currency(unitPrice(s)*s.quantity):'Quotation required'],
      ['Shipping / freight','Additional, quoted separately']
    ];
    const heading=document.createElement('h1');heading.textContent='Eden Industrial Systems — CET Configuration Summary';sheet.append(heading);
    const intro=document.createElement('p');intro.textContent='Prepared '+new Date().toLocaleDateString()+' · Not a formal quotation';sheet.append(intro);
    const table=document.createElement('table');for(const [k,v] of rows){const tr=document.createElement('tr');for(const value of [k,v]){const td=document.createElement('td');td.textContent=value;tr.append(td);}table.append(tr);}sheet.append(table);
    const note=document.createElement('p');note.textContent='Equipment pricing covers the configured table, hardware and packaging supplies. Freight, tax, availability and lead time are confirmed with the quotation.';sheet.append(note);
    const link=document.createElement('p');link.textContent='edenindustrialsystems.com/tables/ · sales@edenindustrialsystems.com';sheet.append(link);
    document.body.append(sheet);
    const cleanup=()=>{sheet.remove();window.removeEventListener('afterprint',cleanup);};
    window.addEventListener('afterprint',cleanup);window.print();
  });
  restore();render();
  fetch('/tables/cet-prices.json').then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();})
    .then(data=>{if(!data || !data.prices || typeof data.prices!=='object')throw Error('Invalid catalog');catalog=data;render();})
    .catch(()=>{priceError=true;catalog=null;render();});
})();