/* Phase 3A/3B preview: persistent quote basket review, no automatic RFQ submission. */
(function () {
  'use strict';
  const basket = window.EISQuoteBasket;
  const el = id => document.getElementById(id);
  const list = el('basket-items');
  if (!list) return;
  const status = el('basket-status');
  const empty = el('basket-empty');
  const overview = el('basket-overview');
  const total = el('basket-total');
  const count = el('basket-line-count');
  const emailButton = el('basket-email');
  const copyButton = el('basket-copy');
  const clearButton = el('basket-clear');
  const submitOnline = el('basket-submit-online');
  const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  let catalog = null;
  let latestItems = [];

  function node(tag, className, text) {
    const out = document.createElement(tag);
    if (className) out.className = className;
    if (text !== undefined) out.textContent = text;
    return out;
  }
  function label(item) { return item.productFamily === 'cet' ? 'Clean Environment Table (CET)' : 'Clean Staging Chamber (CSC)'; }
  function details(item) {
    const o = item.options;
    if (item.productFamily === 'cet') {
      return o.width + ' W × ' + o.depth + ' D × ' + o.height + ' H in. · ' +
        (o.type === 'ST' ? 'solid top' : 'perforated top') + ' · ' + (o.material === 'SST' ? 'Type 304 stainless' : '316L stainless');
    }
    return o.width + ' W × ' + o.depth + ' D × ' + o.height + ' H in. · ' +
      o.material + ' · ' + o.door + ' door · shelf ' + o.shelf + ' · ' + o.gauge;
  }
  function standardCET(item) {
    const o = item.options;
    return item.productFamily === 'cet' && o.type === 'ST' && o.material === 'SST' && o.height === '30' &&
      ((o.width === '48' && o.depth === '24') || (o.width === '72' && o.depth === '30'));
  }
  function linePrice(item) {
    if (!catalog || !standardCET(item) || item.quantity > 5) return null;
    const tiers = catalog.prices && catalog.prices[item.sku];
    const unit = Array.isArray(tiers) ? tiers[item.quantity - 1] : null;
    return Number.isFinite(unit) && unit >= 0 ? { unit: unit, total: unit * item.quantity } : null;
  }
  function editUrl(item) {
    const q = new URLSearchParams({ basket_edit: item.clientLineId, quantity: String(item.quantity) });
    const o = item.options;
    if (item.productFamily === 'cet') {
      q.set('tabletop',o.type);q.set('material',o.material);
      for (const key of ['width','depth','height']) q.set(key,o[key]);
      return '/tables/?' + q.toString() + '#configure-title';
    }
    for (const key of ['width','depth','height','airflow','material','door','shelf','gauge']) q.set(key,o[key]);
    return '/products/csc/?' + q.toString() + '#csc-configure-title';
  }
  function asText(items) {
    const lines = ['Eden Industrial Systems — Quote basket details',''];
    items.forEach((item,index) => {
      lines.push((index+1)+'. '+label(item));
      lines.push('SKU: '+item.sku);
      lines.push('Configuration: '+details(item));
      lines.push('Quantity: '+item.quantity);
      if (item.notes) lines.push('Notes: '+item.notes);
      lines.push('');
    });
    lines.push('Please confirm pricing, availability, shipping, freight and lead time.');
    lines.push('No order or payment is authorized by this inquiry.');
    return lines.join('\n');
  }
  function render() {
    if (!basket) {
      status.textContent = 'Quote basket is unavailable. You can still request a quote from an individual product page.';
      return;
    }
    let items;
    try { items = basket.getItems(); }
    catch(error) {
      list.replaceChildren();
      status.textContent = error.message || 'Saved quote basket could not be read.';
      empty.hidden = true;
      overview.hidden = true;
      clearButton.hidden = false;
      clearButton.textContent = 'Reset unreadable basket';
      return;
    }
    latestItems = items;
    list.replaceChildren();
    status.textContent = basket.status().warning || '';
    const isEmpty = items.length === 0;
    empty.hidden = !isEmpty;
    overview.hidden = isEmpty;
    if(submitOnline) submitOnline.hidden = isEmpty || !Boolean(window.EIS_RFQ_CONFIG && window.EIS_RFQ_CONFIG.enabled);
    clearButton.hidden = isEmpty;
    clearButton.textContent = 'Clear basket';
    count.textContent = String(items.length);
    if (isEmpty) return;
    let pricedAll = true, subtotal = 0;
    items.forEach((item,index)=>{
      const card = node('article','basket-item');
      const title = node('div','basket-item-title');
      const heading = node('h2','',label(item));
      const line = node('span','basket-line-index','Item '+(index+1));
      title.append(heading,line);
      card.append(title);
      const sku = node('p','basket-sku',item.sku);
      card.append(sku,node('p','basket-item-options',details(item)));
      const pricing = linePrice(item);
      if (pricing) {subtotal += pricing.total;card.append(node('p','basket-item-price',money(pricing.unit)+' per table · equipment subtotal '+money(pricing.total)));}
      else {
        pricedAll = false;
        card.append(node('p','basket-review-price','Pricing confirmed with formal quotation.'));
      }
      const controls = node('div','basket-item-controls');
      const qtyGroup = node('div','basket-quantity-group');
      const qtyLabel = node('label','', 'Quantity');
      const qtyId = 'basket-qty-'+item.clientLineId;
      qtyLabel.htmlFor = qtyId;
      const qtyInput = node('input','basket-quantity');
      qtyInput.id = qtyId;qtyInput.type='number';qtyInput.min='1';qtyInput.max='999';qtyInput.step='1';
      qtyInput.inputMode='numeric';qtyInput.value=String(item.quantity);
      qtyInput.addEventListener('change',()=>{
        try {
          if (!/^\d+$/.test(qtyInput.value.trim())) throw Error('Enter a whole-number quantity from 1 to 999.');
          basket.setQuantity(item.clientLineId, Number(qtyInput.value));
          status.textContent = 'Quantity updated.';
        } catch(error){status.textContent=error.message || 'Could not update quantity.';qtyInput.value=String(item.quantity);qtyInput.focus();}
      });
      qtyGroup.append(qtyLabel,qtyInput);
      const edit = node('a','button secondary small','Edit configuration');
      edit.href=editUrl(item);
      const remove = node('button','button secondary small','Remove');
      remove.type='button';
      remove.addEventListener('click',()=>{try{basket.remove(item.clientLineId);status.textContent='Item removed.';}catch(error){status.textContent=error.message;}});
      controls.append(qtyGroup,edit,remove);
      card.append(controls);
      const notesLabel=node('label','basket-notes-label','Notes for this item (optional)');
      const notes=node('textarea','basket-notes');
      notes.id='basket-notes-'+item.clientLineId;
      notesLabel.htmlFor=notes.id;
      notes.rows=2;notes.maxLength=500;notes.value=item.notes;
      notes.placeholder='Special dimensions, installation or application details.';
      notes.addEventListener('change',()=>{try{basket.setNotes(item.clientLineId,notes.value);status.textContent='Item notes saved.';}catch(error){status.textContent=error.message;}});
      card.append(notesLabel,notes);
      list.append(card);
    });
    total.textContent = pricedAll ? 'Equipment subtotal (excludes freight and tax): '+money(subtotal) :
      'Some items require engineering quotation. No complete basket total is shown.';
  }
  copyButton.addEventListener('click',async()=>{
    if (!latestItems.length) return;
    try {await navigator.clipboard.writeText(asText(latestItems));status.textContent='Basket details copied. Paste them into an email to sales@edenindustrialsystems.com.';}
    catch(error){status.textContent='Copy unavailable in this browser. Use the Email Eden option or contact sales@edenindustrialsystems.com.';}
  });
  emailButton.addEventListener('click',()=>{
    if (!latestItems.length) return;
    const url = 'mailto:sales@edenindustrialsystems.com?subject='+
      encodeURIComponent('EIS — Multi-item quotation inquiry')+'&body='+encodeURIComponent(asText(latestItems));
    if (url.length > 6000) {
      status.textContent='This basket is too long for a mail link. Use Copy Basket Details and paste them into an email to sales@edenindustrialsystems.com.';
      return;
    }
    status.textContent='Your email app will open. The request is not sent until you send the email.';
    window.location.href=url;
  });
  clearButton.addEventListener('click',()=>{
    if (!window.confirm('Remove all items from this quote basket? This cannot be undone.')) return;
    try { basket.clear();status.textContent='Basket cleared.'; }
    catch(error){status.textContent=error.message || 'Could not clear basket.';}
  });
  window.addEventListener('eis:quote-basket-changed',render);
  render();
  fetch('/tables/cet-prices.json').then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json();})
    .then(data=>{if(data && data.prices && typeof data.prices==='object') catalog=data;render();})
    .catch(()=>{catalog=null;render();});
})();