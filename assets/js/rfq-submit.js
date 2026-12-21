/* EIS Phase 3C — multi-line RFQ client. Disabled until production configuration is enabled. */
(() => {
  'use strict';
  const basket = window.EISQuoteBasket;
  const cfg = window.EIS_RFQ_CONFIG || {};
  const el = id => document.getElementById(id);
  const form = el('rfq-submit-form');
  if (!form) return;
  const itemsHost = el('rfq-lines');
  const status = el('rfq-availability');
  const errorBox = el('rfq-error');
  const submit = el('rfq-submit');
  const success = el('rfq-success');
  const KEY = 'eis.rfqSubmissionId.v1';
  let token = null;
  let widget = null;
  let processing = false;
  let lines = [];
  const text = (v,limit=200) => String(v??'').trim().slice(0,limit);
  const entry = (tag,content) => {const n=document.createElement(tag);n.textContent=content;return n;};
  const fail = message => {errorBox.textContent=message;errorBox.hidden=false;status.textContent=message;};
  function uuid() {
    if(window.crypto && typeof window.crypto.randomUUID==='function') return window.crypto.randomUUID();
    throw Error('Secure request identifiers are unavailable in this browser.');
  }
  function submissionKey() {
    try {
      let id = sessionStorage.getItem(KEY);
      if(id && /^[a-zA-Z0-9_-]{15,90}$/.test(id)) return id;
      id = uuid();
      sessionStorage.setItem(KEY,id);
      return id;
    } catch(e) {
      if(!window.__eisRfqSubmissionId)window.__eisRfqSubmissionId=uuid();
      return window.__eisRfqSubmissionId;
    }
  }
  function clearSubmissionKey() {
    try {sessionStorage.removeItem(KEY);} catch(e) { /* Session storage may be blocked. */ }
    delete window.__eisRfqSubmissionId;
  }
  function renderLines() {
    itemsHost.replaceChildren();
    try {lines = basket ? basket.getItems() : [];}
    catch(e) {lines=[];fail('Your quote cannot be read. Return to Quotes to review the saved data.');}
    el('rfq-line-summary').textContent=lines.length+' line item'+(lines.length===1?'':'s')+' selected.';
    if(!lines.length){
      itemsHost.append(entry('p','No items are selected. Add equipment to your quote before submitting.'));
      submit.disabled=true;
      return;
    }
    lines.forEach((item,index)=>{
      const panel=entry('article','');
      panel.className='rfq-line';
      panel.append(entry('strong',(index+1)+'. '+(item.productFamily==='cet'?'Clean Environment Table':'Clean Staging Chamber')));
      panel.append(entry('span',item.sku));
      panel.append(entry('span','Quantity: '+item.quantity));
      if(item.productFamily==='cet')panel.append(entry('span','Options: '+basket.accessoryLabel(item.accessories)));
      if(item.notes)panel.append(entry('span','Notes: '+item.notes));
      itemsHost.append(panel);
    });
  }
  function makePayload() {
    const val = id => text(el(id).value);
    return {
      clientSubmissionId:submissionKey(),
      contact:{name:val('rfq-name'),company:val('rfq-company'),email:val('rfq-email'),phone:val('rfq-phone')},
      destination:{country:val('rfq-country'),postalCode:val('rfq-postal')},
      timeframe:val('rfq-timeframe'),
      notes:text(el('rfq-notes').value,2000),
      items:lines.map(x=>basket.wireItem(x))
    };
  }
  function active() {
    return Boolean(cfg.enabled && /^https:\/\//.test(cfg.apiUrl||'') &&
      typeof cfg.turnstileSiteKey==='string' && cfg.turnstileSiteKey.length>=10);
  }
  async function loadChallenge() {
    if(!active()) {
      status.textContent='Online multi-item submission is not yet enabled. You can still email your quote or request one item directly.';
      submit.disabled=true;
      return;
    }
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    script.onload=()=>{
      try {
        widget=window.turnstile.render('#rfq-challenge',{
          sitekey:cfg.turnstileSiteKey,
          action:'rfq_submit',
          callback:result=>{token=result;submit.disabled=!lines.length;status.textContent='Verification complete. You can submit your RFQ.';},
          'expired-callback':()=>{token=null;submit.disabled=true;status.textContent='Verification expired. Please complete it again.';},
          'error-callback':()=>{token=null;submit.disabled=true;status.textContent='Verification unavailable. Try again later.';}
        });
        status.textContent='Complete the verification challenge to submit your RFQ.';
      }catch(e){submit.disabled=true;status.textContent='Verification could not be initialized. Please use the existing quote form.';}
    };
    script.onerror=()=>{submit.disabled=true;status.textContent='Verification could not load. Please use the existing quote form.';};
    document.head.append(script);
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(processing || !active())return;
    errorBox.hidden=true;
    if(!lines.length) {fail('Your quote is empty.');return;}
    let latest;
    try{latest=basket.getItems();}catch(e){fail('Your saved quote could not be read.');return;}
    if(JSON.stringify(latest)!==JSON.stringify(lines)){
      fail('Your quote changed in another tab. Reload and review it before submitting.');return;
    }
    if(!form.checkValidity()){form.reportValidity();return;}
    if(!token){fail('Complete the verification challenge.');return;}
    processing=true;submit.disabled=true;status.textContent='Submitting your request…';
    try{
      const payload=makePayload();
      const response=await fetch(cfg.apiUrl,{
        method:'POST',headers:{'Content-Type':'application/json','X-Turnstile-Token':token},
        body:JSON.stringify(payload)
      });
      let body;
      try{body=await response.json();}catch(e){throw Error('The server response was invalid. Please retry; your quote is still saved.');}
      if(!response.ok)throw Error((typeof body.error==='string'?body.error.replace(/quote basket/gi,'Quote'):null)||'RFQ submission failed. Your quote is preserved.');
      if(!/^EIS-RFQ-\d{6,}$/.test(body.reference||''))throw Error('A valid RFQ reference was not returned. Your quote is preserved.');
      const ref=body.reference;
      el('rfq-reference').textContent=ref;
      el('rfq-success-details').textContent=body.lineCount+' line item'+(body.lineCount===1?'':'s')+' saved. Eden will review and reply to your email.';
      clearSubmissionKey();
      try {basket.clear();}catch(e){status.textContent='Your request was received. The saved quote could not be cleared automatically.';}
      form.hidden=true;success.hidden=false;success.focus();
      window.EISConversion?.track('rfq_submitted');
    }catch(e){
      fail(e.message||'Could not save your RFQ. Your selections remain available for retry.');
      status.textContent='Your quote is retained. Retry the same request or contact Eden.';
      if(widget!==null && window.turnstile){window.turnstile.reset(widget);token=null;}
    }finally{
      processing=false;
      if(!success.hidden)submit.disabled=true;
      else submit.disabled=!token;
    }
  });
  el('rfq-copy-reference').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(el('rfq-reference').textContent);}catch(e){/* Visible text remains selectable. */}
  });
  renderLines();
  loadChallenge();
})();
