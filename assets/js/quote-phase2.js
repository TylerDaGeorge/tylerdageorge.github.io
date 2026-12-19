/* Phase 2 quote handoff. Preserves native Formspree submission and CSC prefill. */
(() => {
  'use strict';
  const form=document.getElementById('eis-quote-form'); if(!form) return;
  const q=new URLSearchParams(location.search), product=document.getElementById('product');
  const sku=document.getElementById('requested-sku'), options=document.getElementById('requested-options');
  const qty=document.getElementById('quantity'), summary=document.getElementById('cet-quote-summary');
  const description=document.getElementById('cet-selected-description'), estimate=document.getElementById('cet-selected-pricing');
  const editLink=document.getElementById('cet-edit-link'), cetNotes=document.getElementById('cet-application');
  const application=document.getElementById('application');
  let initialSku='',initialOptions='',catalog=null;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  const groups=[...document.querySelectorAll('[data-eis-product-section]')];
  const onlyDigits=x=>/^\d{1,4}$/.test(x||'');
  const configured=()=>q.get('product')==='cet'&&['width','depth','height'].every(k=>onlyDigits(q.get(k)));
  const accessories=()=>['NONE','SHELF','CASTERS','BOTH'].includes(q.get('accessories'))?q.get('accessories'):'NONE';
  function showGroup(type) {
    if(type===q.get('product')) {sku.value=initialSku; options.value=initialOptions;}
    else {sku.value='';options.value='';}
    const isCET=type==='cet',isCSC=type==='csc';
    groups.forEach(fieldset=>{
      const show=fieldset.dataset.eisProductSection===(isCET?'cet':isCSC?'csc':'general');
      fieldset.hidden=!show;
      fieldset.querySelectorAll('input,select,textarea').forEach(el=>{el.disabled=!show;});
    });
    summary.hidden=!(isCET&&configured());
    application.required=isCSC;
    cetNotes.required=isCET&&q.get('custom')==='1';
    if(isCET&&configured()) updateSummary();
  }
  function updateSummary() {
    if(product.value!=='cet'||!configured())return;
    const W=q.get('width'),D=q.get('depth'),H=q.get('height');
    // The selected options, not the incoming (possibly legacy) SKU, are authoritative.
    sku.value=window.EISQuoteBasket.cetSku({type:q.get('tabletop')||'ST',material:q.get('material')||'SST',width:W,depth:D,height:H},accessories());
    const material=window.EISQuoteBasket.cetMaterialLabel(q.get('material')||'SST');
    const type=window.EISQuoteBasket.cetTopLabel(q.get('tabletop')||'ST');
    const units=qty.value && /^\d+$/.test(qty.value)?qty.value:'not entered';
    description.textContent=`${W} W × ${D} D × ${H} H in. · ${type} · ${material} · quantity ${units} · ${window.EISQuoteBasket.accessoryLabel(accessories())}`;
    const price=window.EISQuoteBasket.cetUnitPrice(catalog,{type:q.get('tabletop')||'ST',material:q.get('material')||'SST',width:W,depth:D,height:H},Number(qty.value),accessories());
    estimate.textContent=price!==null?
      `Equipment estimate: ${money(price*Number(qty.value))}. Freight and tax additional; formal quote to follow.`:
      'Equipment pricing and delivery are confirmed with the formal quotation.'+(window.EISQuoteBasket.hasCasters(accessories())?' Braked casters add '+money(window.EISQuoteBasket.casterSurcharge)+' per table.':'');
    options.value=[['top style',q.get('tabletop')],['material',q.get('material')],['width',W],['depth',D],['height',H],['options',window.EISQuoteBasket.accessoryLabel(accessories())],['quantity',qty.value]].map(([k,v])=>k+': '+(v||'')).join(' | ');
  }
  if(q.get('product')==='cet') {
    product.value='cet';
    if(configured()){
      if(q.has('quantity'))qty.value=q.get('quantity');
      const edit=new URLSearchParams();
      for(const key of ['tabletop','material','width','depth','height','quantity','accessories'])if(q.has(key))edit.set(key,q.get(key));
      editLink.href='/tables/?'+edit.toString()+'#configure-title';
    }
  }
  initialSku=sku.value; initialOptions=options.value;
  product.addEventListener('change',()=>showGroup(product.value));
  qty.addEventListener('input',updateSummary);
  form.addEventListener('submit',event=>{
    if(product.value==='cet'&&(!/^\d+$/.test(qty.value)||Number(qty.value)<1||!Number.isSafeInteger(Number(qty.value)))){
      event.preventDefault();qty.setCustomValidity('Enter a whole-number quantity of at least one.');qty.reportValidity();qty.focus();return;
    }
    qty.setCustomValidity('');
    // Ensure the full configured SKU is in the native form submission.
    updateSummary();
  });
  qty.addEventListener('input',()=>qty.setCustomValidity(''));
  showGroup(product.value);
  if(configured())fetch('/tables/cet-prices.json').then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json();})
    .then(data=>{catalog=data;updateSummary();}).catch(()=>{catalog=null;updateSummary();});
})();