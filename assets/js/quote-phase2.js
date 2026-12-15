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
  let initialSku='',initialOptions='';
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
  const groups=[...document.querySelectorAll('[data-eis-product-section]')];
  const onlyDigits=x=>/^\d{1,4}$/.test(x||'');
  const configured=()=>['width','depth','height'].every(k=>onlyDigits(q.get(k)));
  const standard=()=>configured() && q.get('tabletop')==='ST' && q.get('material')==='SST' && q.get('height')==='30' && ((q.get('width')==='48'&&q.get('depth')==='24')||(q.get('width')==='72'&&q.get('depth')==='30'));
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
    cetNotes.required=isCET&&(q.get('custom')==='1'||(configured()&&!standard()));
    if(isCET&&configured()) updateSummary();
  }
  function updateSummary() {
    if(product.value!=='cet'||!configured())return;
    const W=q.get('width'),D=q.get('depth'),H=q.get('height');
    const material=q.get('material')==='SSTL'?'316L stainless':'304 stainless';
    const type=q.get('tabletop')==='PT'?'perforated top':'solid top';
    const units=qty.value && /^\d+$/.test(qty.value)?qty.value:'not entered';
    description.textContent=`${W} W × ${D} D × ${H} H in. · ${type} · ${material} · quantity ${units}${standard()?' · documented standard size':' · engineering review'}`;
    const originalQty=q.get('quantity'),total=Number(q.get('estimated_total'));
    estimate.textContent=originalQty===qty.value && originalQty && Number.isFinite(total) && total>=0 && q.has('estimated_total') ?
      `Equipment estimate from configurator: ${money(total)}. Freight and tax additional; formal quote to follow.` :
      'Equipment pricing and delivery are confirmed with the formal quotation.';
    options.value=[['top style',q.get('tabletop')],['material',q.get('material')],['width',W],['depth',D],['height',H],['quantity',qty.value]].map(([k,v])=>k+': '+(v||'')).join(' | ');
  }
  if(q.get('product')==='cet') {
    product.value='cet';
    if(configured()){
      sku.value=q.get('sku')||`CET-${q.get('tabletop')||'ST'}-${q.get('material')||'SST'}-${q.get('width')}Wx${q.get('depth')}Dx${q.get('height')}H`;
      if(q.has('quantity'))qty.value=q.get('quantity');
      const edit=new URLSearchParams();
      for(const key of ['tabletop','material','width','depth','height','quantity'])if(q.has(key))edit.set(key,q.get(key));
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
  });
  qty.addEventListener('input',()=>qty.setCustomValidity(''));
  showGroup(product.value);
})();