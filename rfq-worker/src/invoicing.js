// Stripe Invoicing uses a dedicated restricted key and a separate signed webhook.
// Existing checkout and manual-payment records are never modified by this module.
const now=()=>new Date().toISOString();
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(message,status=409)=>json({error:message},status);
const clean=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';
const idOf=v=>typeof v==='string'?v:v?.id;
function credentials(env,mode){
 if(mode==='live')return {key:env.STRIPE_INVOICE_LIVE_KEY,secret:env.STRIPE_INVOICE_LIVE_WEBHOOK_SECRET};
 if(mode==='test')return {key:env.STRIPE_INVOICE_KEY,secret:env.STRIPE_INVOICE_WEBHOOK_SECRET};
 return {};
}
function credentialMode(env,mode){
 const {key,secret}=credentials(env,mode);
 return ['test','live'].includes(mode)&&key?.startsWith('rk_'+mode+'_')&&secret?.startsWith('whsec_')?mode:null;
}
export function invoiceMode(env){
 return env.STRIPE_INVOICING_ENABLED==='true'?credentialMode(env,env.STRIPE_INVOICE_MODE):null;
}
export function billingInput(env,quote,body){
 const mode=invoiceMode(env);
 if(!mode)throw Error('Invalid invoice configuration: Stripe Invoicing is not enabled.');
 if(Boolean(quote.is_test)!==(mode==='test'))throw Error('Invalid invoice mode: test orders require sandbox; real orders require live mode.');
 const plan=body.billing_plan;
 if(!['upfront','deposit','net30'].includes(plan))throw Error('Invalid billing plan.');
 if(plan==='net30'&&body.credit_approved!==true)throw Error('Invalid credit approval: explicitly approve Net 30 terms.');
 if(body.drawing_approved!==true)throw Error('Invalid drawing approval: obtain signed approval first.');
 const drawing=clean(body.drawing_reference,200),tax=clean(body.tax_reference,300);
 const email=clean(body.billing_email,254);
 const a=body.billing_address||{};
 const address={line1:clean(a.line1,150),line2:clean(a.line2,150),city:clean(a.city,80),state:clean(a.state,50),postal_code:clean(a.postal_code,20),country:clean(a.country,2).toUpperCase()};
 if(!drawing||!tax||body.tax_confirmed!==true||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!address.line1||!address.city||!address.state||!address.postal_code||address.country!=='US')
  throw Error('Invalid billing information: confirm signed drawing, approved quote tax treatment, billing email and complete US billing address.');
 if(quote.tax_cents>quote.total_cents)throw Error('Invalid accepted quote: tax exceeds total.');
 if(quote.total_cents<(plan==='deposit'?100:50))throw Error('Invalid invoice amount.');
 return {mode,plan,email,address,drawing,tax};
}
async function stripe(env,path,params,key){
 const mode=invoiceMode(env);
 if(!mode)throw Error('Stripe invoice integration disabled.');
 const headers={'Authorization':'Bearer '+credentials(env,mode).key,'Stripe-Version':'2026-12-16.endive'};
 if(key)headers['Idempotency-Key']=key;
 const response=await fetch('https://api.stripe.com/v1/'+path,{method:params?'POST':'GET',headers:{...headers,...(params?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:params?new URLSearchParams(params):undefined});
 if(!response.ok)throw Error('Stripe invoice API request failed ('+response.status+').');
 const data=await response.json();
 if(typeof data.livemode==='boolean'&&data.livemode!==(mode==='live'))throw Error('Stripe invoice mode mismatch.');
 return data;
}
export async function getBilling(db,id){
 const plan=await db.prepare('SELECT * FROM order_billing WHERE order_id=?').bind(id).first();
 if(!plan)return null;
 plan.invoices=(await db.prepare('SELECT * FROM order_invoices WHERE order_id=? ORDER BY id').bind(id).all()).results||[];
 plan.verified_cents=plan.invoices.reduce((s,i)=>s+i.verified_cents,0);
 return plan;
}
function expectedStage(plan,order){
 if(plan.plan!=='deposit')return 'full';
 const deposit=plan.invoices.find(i=>i.stage==='deposit');
 if(!deposit||!deposit.sent_at)return 'deposit';
 if(deposit.verified_cents!==deposit.amount_cents||order.status!=='ready_to_ship')return null;
 return 'balance';
}
function invoiceLines(order,stage){
 const q=order;
 const total=q.amount_cents, half=Math.ceil(total/2), halfTax=Math.ceil(q.tax_cents/2);
 if(stage!=='full'){
  const amount=stage==='deposit'?half:total-half,tax=stage==='deposit'?halfTax:q.tax_cents-halfTax;
  return [{description:(stage==='deposit'?'50% deposit':'Remaining balance')+' for '+q.order_number+' / '+q.quote_number+' (see accepted quote)',amount:amount-tax},...(tax?[{description:'Sales tax (allocated from accepted quote)',amount:tax}]:[])].filter(l=>l.amount!==0);
 }
 return [...q.lines.map(l=>({description:(l.sku+' · '+l.description+' · Qty '+l.quantity+' × $'+(l.unit_price_cents/100).toFixed(2)).slice(0,500),amount:l.quantity*l.unit_price_cents})),
  {description:'Freight',amount:q.freight_cents},{description:'Other fees',amount:q.fees_cents},{description:'Sales tax (from accepted quote)',amount:q.tax_cents},{description:'Discount',amount:-q.discount_cents}].filter(l=>l.amount!==0);
}
async function getOrder(db,id){
 const o=await db.prepare('SELECT o.*,r.company,r.is_test,q.quote_number,q.revision,q.freight_cents,q.fees_cents,q.tax_cents,q.discount_cents FROM sales_orders o JOIN rfqs r ON r.id=o.rfq_id JOIN quotes q ON q.id=o.quote_id WHERE o.id=?').bind(id).first();
 if(o)o.lines=(await db.prepare('SELECT * FROM sales_order_lines WHERE order_id=? ORDER BY line_no').bind(id).all()).results||[];
 return o;
}
function modeMatches(env,b,o){return invoiceMode(env)===b.mode&&Boolean(o.is_test)===(b.mode==='test');}
function verifyInvoice(v,row,b){
 if(v.id!==row.stripe_invoice_id||v.currency!=='usd'||v.livemode!==(b.mode==='live')||idOf(v.customer)!==row.stripe_customer_id||v.metadata?.eden_invoice_key!==row.request_key||v.total!==row.amount_cents)
  throw Error('Stripe invoice does not match the locked order. Review in Stripe.');
}
function validUrl(v,host){try{const u=new URL(v);return u.protocol==='https:'&&u.hostname===host?v:null;}catch{return null;}}
async function syncOne(env,b,row){
 if(!row.stripe_invoice_id)return;
 const db=env.RFQ_DB,v=await stripe(env,'invoices/'+row.stripe_invoice_id);
 // Drafts may be incompletely built following a failed request; never verify.
 if(v.status==='draft')return;
 try{verifyInvoice(v,row,b);}catch(e){await db.prepare("UPDATE order_invoices SET status='review',verified_cents=0,updated_at=? WHERE id=?").bind(now(),row.id).run();return;}
 let verified=0,ids=[];
 // A manually marked paid invoice or a credit note alone is not Stripe proof.
 if(v.status==='paid'||v.status==='open'){
  const payments=await stripe(env,'invoice_payments?'+new URLSearchParams({invoice:v.id,status:'paid',limit:'100'}));
  if(payments.has_more)throw Error('Invoice has too many payments; review manually.');
  for(const p of payments.data||[]){
   if(p.status!=='paid'||p.currency!=='usd'||p.livemode!==v.livemode||idOf(p.invoice)!==v.id||p.payment?.type!=='payment_intent')continue;
   const piId=idOf(p.payment.payment_intent);
   if(!piId||ids.includes(piId))continue;
   ids.push(piId);
   const pi=await stripe(env,'payment_intents/'+piId+'?expand%5B%5D=latest_charge');
   const ch=pi.latest_charge;
   if(pi.status==='succeeded'&&pi.currency==='usd'&&pi.amount_received>=p.amount_paid&&ch&&typeof ch==='object'&&ch.paid===true&&ch.captured===true&&!ch.disputed&&!ch.refunded&&ch.amount_refunded===0&&ch.amount>=p.amount_paid)
    verified+=p.amount_paid;
  }
 }
 // Any credit note or changed balance requires manual review, never auto-release.
 if(v.pre_payment_credit_notes_amount||v.post_payment_credit_notes_amount||v.amount_overpaid||verified>row.amount_cents)verified=0;
 const paid=v.status==='paid'&&v.amount_remaining===0&&v.amount_paid===row.amount_cents&&verified===row.amount_cents;
 await db.prepare('UPDATE order_invoices SET stripe_number=?,status=?,hosted_url=?,pdf_url=?,due_date=?,paid_cents=?,verified_cents=?,payment_intents_json=?,updated_at=? WHERE id=?').bind(v.number||null,paid?'paid':v.status==='paid'?'review':v.status,validUrl(v.hosted_invoice_url,'invoice.stripe.com'),validUrl(v.invoice_pdf,'pay.stripe.com'),v.due_date||null,v.amount_paid||0,paid?verified:0,JSON.stringify(ids),now(),row.id).run();
}
export async function refreshBilling(env,id){
 const db=env.RFQ_DB,b=await getBilling(db,id),o=await getOrder(db,id);
 if(!b||!o||!modeMatches(env,b,o))throw Error('Invoice settings do not match order.');
 for(const row of b.invoices)await syncOne(env,b,row);
 const fresh=await getBilling(db,id), paid=fresh.verified_cents===o.amount_cents&&fresh.invoices.every(i=>i.status==='paid');
 await db.prepare("UPDATE sales_orders SET payment_verification=?,payment_gate=? WHERE id=?").bind(paid&&b.mode==='live'?'stripe_verified':'unverified',paid&&b.mode==='live'?'paid':'terms_approved',id).run();
 return fresh;
}
export async function billingGate(env,id,next){
 const b=await getBilling(env.RFQ_DB,id);
 if(!b)return null; // legacy order, existing rules apply
 if(next==='cancelled'){
  if(!b.invoices.length)return null;
  try{const f=await refreshBilling(env,id);return f.invoices.every(i=>i.status==='void'&&i.verified_cents===0)?null:'Void/reconcile all invoices in Stripe before cancelling; paid invoices require manual review.';}catch{return 'Could not verify invoice cancellation in Stripe.';}
 }
 if(!['in_production','ready_to_ship','shipped','completed'].includes(next))return null;
 let f;try{f=await refreshBilling(env,id);}catch{return 'Unable to verify Stripe payment. Refresh and try again.';}
 const o=await getOrder(env.RFQ_DB,id),full=f.verified_cents===o.amount_cents;
 const issued=f.invoices.some(i=>i.stage==='full'&&i.sent_at&&['open','paid'].includes(i.status));
 const deposit=f.invoices.some(i=>i.stage==='deposit'&&i.status==='paid'&&i.verified_cents===i.amount_cents);
 if(next==='completed'||(next==='shipped'&&f.plan!=='net30'))return full?null:'Full Stripe-verified payment is required.';
 if(f.plan==='net30')return issued?null:'Send the Net 30 invoice first.';
 if(f.plan==='deposit')return deposit?null:'Verify the deposit payment first.';
 return full?null:'Full Stripe-verified payment is required.';
}
// Leave draft advancement disabled until the operator explicitly sends the
// verified invoice. After sending, enable Stripe's configured reminders only
// when the production setting is deliberately enabled.
async function enableReminders(env,b,row,invoice){
 if(b.mode!=='live'||env.STRIPE_INVOICE_AUTO_REMINDERS_ENABLED!=='true'||invoice.status!=='open'||invoice.auto_advance===true)return null;
 try{
  const updated=await stripe(env,'invoices/'+row.stripe_invoice_id,{auto_advance:'true'},row.request_key+'-reminders');
  verifyInvoice(updated,row,b);
  if(updated.status==='open'&&updated.auto_advance!==true)throw Error('Reminders not enabled.');
  return null;
 }catch{
  console.error('Invoice sent; unable to confirm automatic reminders.');
  return 'Invoice sent successfully, but automatic reminders could not be confirmed. Check this invoice in Stripe.';
 }
}
export async function issueInvoice(env,id,body){
 const db=env.RFQ_DB,o=await getOrder(db,id),b=await getBilling(db,id);
 if(!o||!b)return fail('Invoice-managed order not found.',404);
 if(!modeMatches(env,b,o))return fail('Stripe invoicing is disabled or the order mode does not match.');
 if(body.confirm_send!==true)return fail('Confirm invoice sending explicitly.',400);
 if(['cancelled','shipped','completed'].includes(o.status))return fail('This order cannot issue a new invoice.');
 const stage=body.stage;
 if(!['full','deposit','balance'].includes(stage))return fail('Invalid invoice stage.',400);
 // Repeated click returns prior result; never creates another invoice for the stage.
 if(stage==='balance'){try{await refreshBilling(env,id);}catch{return fail('Could not verify deposit payment.');}b.invoices=(await getBilling(db,id)).invoices;}
 const previous=b.invoices.find(i=>i.stage===stage);
 if(previous?.sent_at)return json({ok:true,billing:b});
 if(expectedStage(b,o)!==stage)return fail('This invoice stage is not available.');
 const lines=invoiceLines(o,stage),amount=lines.reduce((s,l)=>s+l.amount,0);
 const expected=stage==='full'?o.amount_cents:stage==='deposit'?Math.ceil(o.amount_cents/2):Math.floor(o.amount_cents/2);
 if(amount!==expected||amount<50||body.expected_cents!==expected)return fail('Invoice amount changed or is invalid. Review the order total.');
 const key='eden-rfq-'+b.mode+'-'+crypto.randomUUID();
 await db.prepare('INSERT OR IGNORE INTO order_invoices(order_id,stage,amount_cents,request_key) VALUES(?,?,?,?)').bind(id,stage,amount,key).run();
 let row=await db.prepare('SELECT * FROM order_invoices WHERE order_id=? AND stage=?').bind(id,stage).first();
 if(row.sent_at)return json({ok:true,billing:await getBilling(db,id)});
 // Stripe keeps idempotency keys for at least 24 hours. Stop ambiguous retries
 // before expiry rather than accidentally create or send a duplicate.
 if(Date.now()-Date.parse(row.created_at)>20*3600000)return fail('Invoice creation needs review in Stripe; retry window expired. Do not create a duplicate.');
 try{
  const k=row.request_key;
  if(!row.stripe_customer_id){
   const a=JSON.parse(b.billing_address_json);
   const params={name:o.company,email:b.billing_email,'metadata[eden_order]':o.order_number};
   for(const [name,value] of Object.entries(a))if(value)params['address['+name+']']=value;
   const c=await stripe(env,'customers',params,k+'-customer');
   await db.prepare('UPDATE order_invoices SET stripe_customer_id=? WHERE id=?').bind(c.id,row.id).run();row.stripe_customer_id=c.id;
  }
  if(!row.stripe_invoice_id){
   const invoice=await stripe(env,'invoices',{customer:row.stripe_customer_id,collection_method:'send_invoice',days_until_due:b.plan==='net30'?'30':'0',auto_advance:'false',pending_invoice_items_behavior:'exclude','automatic_tax[enabled]':'false',description:'Accepted quote '+o.quote_number+' Rev '+String.fromCharCode(65+o.revision)+' | Customer PO: '+o.customer_po,'custom_fields[0][name]':'Purchase order','custom_fields[0][value]':o.customer_po.slice(0,30),'custom_fields[1][name]':'Sales order','custom_fields[1][value]':o.order_number,'metadata[eden_invoice_key]':k,'metadata[eden_order_id]':String(id)},k+'-invoice');
   await db.prepare("UPDATE order_invoices SET stripe_invoice_id=?,status='draft' WHERE id=?").bind(invoice.id,row.id).run();row.stripe_invoice_id=invoice.id;
  }
  let v=await stripe(env,'invoices/'+row.stripe_invoice_id);
  if(v.status==='draft'){
   for(let index=0;index<lines.length;index++){
    const l=lines[index];await stripe(env,'invoiceitems',{customer:row.stripe_customer_id,invoice:row.stripe_invoice_id,amount:String(l.amount),currency:'usd',description:l.description,discountable:'false'},k+'-line-'+index);
   }
   v=await stripe(env,'invoices/'+row.stripe_invoice_id);
   verifyInvoice(v,row,b);
   if(v.amount_due!==amount)throw Error('Unexpected invoice balance.');
   v=await stripe(env,'invoices/'+row.stripe_invoice_id+'/finalize',{auto_advance:'false'},k+'-finalize');
  }
  verifyInvoice(v,row,b);
  if(v.status!=='open'||v.amount_due!==amount)throw Error('Invoice is not payable at the expected amount.');
  v=await stripe(env,'invoices/'+row.stripe_invoice_id+'/send',{},k+'-send');
  verifyInvoice(v,row,b);
  await db.prepare('UPDATE order_invoices SET sent_at=COALESCE(sent_at,?),stripe_number=?,status=?,hosted_url=?,pdf_url=?,due_date=?,updated_at=? WHERE id=?').bind(now(),v.number||null,v.status,validUrl(v.hosted_invoice_url,'invoice.stripe.com'),validUrl(v.invoice_pdf,'pay.stripe.com'),v.due_date||null,now(),row.id).run();
  const reminder_warning=await enableReminders(env,b,row,v);
  return json({ok:true,billing:await getBilling(db,id),...(reminder_warning?{reminder_warning}:{})});
 }catch(e){console.error('Stripe invoice issuance failed; stage reserved.');return fail('Stripe could not confirm sending. Retry the same stage; do not create a separate invoice.',503);}
}
async function validSignature(secret,raw,header){
 const parts=(header||'').split(',').map(v=>v.split('=')),ts=parts.find(v=>v[0]==='t')?.[1];
 if(!/^\d+$/.test(ts||'')||Math.abs(Date.now()/1000-Number(ts))>300)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ts+'.'+raw)),sig=[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
 return parts.filter(v=>v[0]==='v1').some(v=>{const s=v[1]||'';let diff=s.length^sig.length;for(let i=0;i<sig.length;i++)diff|=sig.charCodeAt(i)^(s.charCodeAt(i)||0);return diff===0;});
}
export async function invoiceWebhook(request,env,mode){
 // The route selects the credential namespace independently of invoice
 // issuance. Reconciliation remains possible with new issuance disabled.
 if(request.method!=='POST'||!credentialMode(env,mode)||!env.RFQ_DB)return fail('Unavailable.',503);
 const raw=await request.text();
 if(raw.length>500000||!await validSignature(credentials(env,mode).secret,raw,request.headers.get('stripe-signature')))return fail('Invalid Stripe signature.',400);
 // This scoped configuration is used only by the internal reconciliation
 // code, never by an invoice creation or administrative endpoint.
 env={...env,STRIPE_INVOICING_ENABLED:'true',STRIPE_INVOICE_MODE:mode};
 try{
  const e=JSON.parse(raw),object=e.data?.object;
  if(e.livemode!==(invoiceMode(env)==='live')||!object)return fail('Invalid Stripe event.',400);
  let ids=[];
  if(e.type.startsWith('invoice.')&&object.id?.startsWith('in_')){
   const row=await env.RFQ_DB.prepare('SELECT order_id FROM order_invoices WHERE stripe_invoice_id=?').bind(object.id).first();if(row)ids.push(row.order_id);
  }else if(e.type.startsWith('credit_note.')&&idOf(object.invoice)){
   const row=await env.RFQ_DB.prepare('SELECT order_id FROM order_invoices WHERE stripe_invoice_id=?').bind(idOf(object.invoice)).first();if(row)ids.push(row.order_id);
  }else if(e.type.startsWith('charge.')&&idOf(object.payment_intent)){
   ids=(await env.RFQ_DB.prepare('SELECT DISTINCT order_id FROM order_invoices,json_each(payment_intents_json) WHERE json_each.value=?').bind(idOf(object.payment_intent)).all()).results.map(r=>r.order_id);
  }
  // Retrieving current state avoids replay and out-of-order event regressions.
  for(const id of ids)await refreshBilling(env,id);
  return json({received:true});
 }catch(e){console.error('Stripe invoice reconciliation failed.');return fail('Reconciliation failed; retry webhook.',503);}
}
