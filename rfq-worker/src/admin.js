import {billingInput,getBilling,invoiceMode,issueInvoice,refreshBilling,billingGate} from './invoicing.js';
/* Eden Phase 4 sales administration.
 * Same-origin, single-mailbox passwordless login; quote approvals are manual.
 * All private routes fail closed unless ADMIN_AUTH_SECRET and RFQ_DB are present.
 */
import { renderQuotePdf, pdfBase64 } from './quote-pdf.js';
import { ADMIN_HTML, ADMIN_JS, ADMIN_CSS } from './admin-ui.js';
const ADMIN_MAIL='sales@edenindustrialsystems.com';
const COOKIE='__Host-eis_sales';
const TTL=12*60*60*1000;
const HEADERS={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'};
const NOW=()=>new Date().toISOString();
const validNumber=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const sameOrigin=(req,url)=>req.headers.get('Origin')===url.origin;
const j=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{...HEADERS,'content-type':'application/json; charset=utf-8',...extra}});
const one=(value,max=200)=>typeof value==='string'&&value.length<=max?value.trim():null;
const money=(v)=>Number.isSafeInteger(v)&&v>=0&&v<=100000000;
function generate(bytes=32){const a=new Uint8Array(bytes);crypto.getRandomValues(a);return [...a].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function mac(secret,text){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const b=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(text));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
function equal(a,b){if(!a||!b||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function sessionCookie(value,maxAge){return COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+maxAge;}
function getCookie(req){
 const h=req.headers.get('cookie')||'',m=h.match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([0-9a-f]{64})(?:;|$)'));
 return m?.[1]||null;
}
async function auth(req,env){
 const token=getCookie(req);if(!token)return false;
 const h=await sha(token);
 const row=await env.RFQ_DB.prepare('SELECT session_hash FROM admin_sessions WHERE session_hash=? AND expires_at>?').bind(h,NOW()).first();
 return !!row;
}
async function limit(req,env){
 const ip=req.headers.get('cf-connecting-ip')||'unavailable';
 const key=await mac(env.ADMIN_AUTH_SECRET,'limit:'+ip);
 const start=new Date(Math.floor(Date.now()/3600000)*3600000).toISOString();
 await env.RFQ_DB.prepare('INSERT OR IGNORE INTO admin_rate_limits (fingerprint,window_start,attempts) VALUES (?,?,0)').bind(key,start).run();
 await env.RFQ_DB.prepare('UPDATE admin_rate_limits SET attempts=CASE WHEN window_start=? THEN attempts+1 ELSE 1 END, window_start=? WHERE fingerprint=?').bind(start,start,key).run();
 const row=await env.RFQ_DB.prepare('SELECT attempts FROM admin_rate_limits WHERE fingerprint=?').bind(key).first();
 return Number(row?.attempts)<=12;
}
async function loginRequest(req,env){
 if(!(await limit(req,env)))return j({error:'Too many attempts. Try again later.'},429);
 const recent=await env.RFQ_DB.prepare('SELECT sent_at FROM admin_login_challenges WHERE id=1').first();
 if(recent&&Date.now()-Date.parse(recent.sent_at)<90000)return j({ok:true,message:'Check the sales inbox for your sign-in code.'});
 const code=String((crypto.getRandomValues(new Uint32Array(1))[0]%100000000)).padStart(8,'0');
 const hash=await mac(env.ADMIN_AUTH_SECRET,'login:'+code);
 const sent=NOW(),expires=new Date(Date.now()+10*60*1000).toISOString();
 await env.RFQ_DB.prepare('INSERT INTO admin_login_challenges(id,code_hash,expires_at,sent_at,attempts) VALUES(1,?,?,?,0) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,sent_at=excluded.sent_at,attempts=0').bind(hash,expires,sent).run();
 try{
  const res=await fetch('https://api.resend.com/emails',{method:'POST',
   headers:{authorization:'Bearer '+env.MAIL_API_KEY,'content-type':'application/json'},
   body:JSON.stringify({from:env.MAIL_FROM,to:[ADMIN_MAIL],subject:'Eden Sales Admin sign-in code',text:'Your Eden Sales Admin sign-in code is '+code+'. It expires in 10 minutes. If you did not request this code, ignore this message.'})});
  if(!res.ok)throw Error('Email service unavailable.');
 }catch(e){
  await env.RFQ_DB.prepare('DELETE FROM admin_login_challenges WHERE id=1 AND code_hash=?').bind(hash).run();
  return j({error:'Could not send a sign-in code. Try later.'},503);
 }
 return j({ok:true,message:'Check the sales inbox for your sign-in code.'});
}
async function loginVerify(req,env,body){
 const code=one(body.code,8);
 if(!/^\d{8}$/.test(code||''))return j({error:'Enter the eight-digit code.'},400);
 if(!(await limit(req,env)))return j({error:'Too many attempts.'},429);
 const changed=await env.RFQ_DB.prepare("UPDATE admin_login_challenges SET attempts=attempts+1 WHERE id=1 AND expires_at>? AND attempts<5").bind(NOW()).run();
 if(!changed.meta?.changes)return j({error:'Code expired or too many attempts. Request another.'},401);
 const stored=await env.RFQ_DB.prepare('SELECT code_hash FROM admin_login_challenges WHERE id=1').first();
 const submitted=await mac(env.ADMIN_AUTH_SECRET,'login:'+code);
 if(!equal(stored?.code_hash,submitted))return j({error:'Code is incorrect.'},401);
 await env.RFQ_DB.prepare('DELETE FROM admin_login_challenges WHERE id=1 AND code_hash=?').bind(submitted).run();
 const token=generate(),hash=await sha(token);
 await env.RFQ_DB.prepare('INSERT INTO admin_sessions(session_hash,created_at,expires_at) VALUES(?,?,?)').bind(hash,NOW(),new Date(Date.now()+TTL).toISOString()).run();
 return j({ok:true},200,{'set-cookie':sessionCookie(token,Math.floor(TTL/1000))});
}
const parseId=value=>/^\d{1,9}$/.test(value||'')?Number(value):null;
async function bodyJson(req){
 const raw=await req.text();
 if(raw.length>60000)throw Error('Request is too large.');
 const v=JSON.parse(raw||'{}');
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Expected a JSON object.');
 return v;
}
const need=(condition,msg)=>{if(!condition)throw Error(msg);};
const formatted=id=>String(id).padStart(6,'0');
const quoteNo=id=>'EIS-Q-'+formatted(id);
const orderNo=id=>'EIS-SO-'+formatted(id);
const stamp=()=>new Date().toISOString().slice(0,10);
const quoteColumns='q.*,r.company,r.customer_name,r.email,r.phone,r.destination_country,r.destination_postal,r.timeframe,r.notes AS rfq_notes,r.is_test AS is_test';
async function fullQuote(db,id){
 const row=await db.prepare('SELECT '+quoteColumns+' FROM quotes q JOIN rfqs r ON r.id=q.rfq_id WHERE q.id=?').bind(id).first();
 if(!row)return null;
 row.lines=(await db.prepare('SELECT * FROM quote_lines WHERE quote_id=? ORDER BY line_no').bind(id).all()).results||[];
 row.events=(await db.prepare('SELECT event_type,note,created_at FROM quote_events WHERE quote_id=? ORDER BY id DESC LIMIT 50').bind(id).all()).results||[];
 return row;
}
async function fullRfq(db,id){
 const record=await db.prepare('SELECT id,created_at,company,customer_name,email,phone,destination_country,destination_postal,timeframe,notes,status,notification_status,is_test FROM rfqs WHERE id=?').bind(id).first();
 if(!record)return null;
 record.lines=(await db.prepare('SELECT line_no,product_family,sku,quantity,options_json,notes FROM rfq_lines WHERE rfq_id=? ORDER BY line_no').bind(id).all()).results||[];
 record.quotes=(await db.prepare('SELECT id,quote_number,revision,status,total_cents,created_at,sent_at,accepted_at FROM quotes WHERE rfq_id=? ORDER BY revision DESC').bind(id).all()).results||[];
 return record;
}
async function dashboard(db){
 const rfqs=(await db.prepare("SELECT r.id,r.created_at,r.company,r.customer_name,r.status,r.is_test,r.notification_status,COUNT(l.line_no) AS item_count,(SELECT id FROM quotes WHERE rfq_id=r.id ORDER BY revision DESC LIMIT 1) AS latest_quote_id,(SELECT status FROM quotes WHERE rfq_id=r.id ORDER BY revision DESC LIMIT 1) AS latest_quote_status FROM rfqs r LEFT JOIN rfq_lines l ON l.rfq_id=r.id GROUP BY r.id ORDER BY r.id DESC LIMIT 150").all()).results||[];
 const counts=await db.prepare("SELECT COUNT(*) AS all_rfqs, SUM(CASE WHEN status='new' AND is_test=0 THEN 1 ELSE 0 END) AS new_rfqs, SUM(CASE WHEN is_test=1 THEN 1 ELSE 0 END) AS test_rfqs, SUM(CASE WHEN is_test=0 THEN 1 ELSE 0 END) AS live_rfqs FROM rfqs").first();
 const orders=(await db.prepare('SELECT o.id,o.order_number,o.status,o.amount_cents,o.created_at,r.company,r.is_test,o.payment_verification,q.quote_number,q.revision FROM sales_orders o JOIN rfqs r ON r.id=o.rfq_id JOIN quotes q ON q.id=o.quote_id ORDER BY o.id DESC LIMIT 100').all()).results||[];
 return {rfqs,counts,orders};
}
async function changeRfqStatus(db,id,body){
 const current=await db.prepare('SELECT status FROM rfqs WHERE id=?').bind(id).first();
 if(!current)return j({error:'RFQ not found.'},404);
 const transitions={new:['reviewing','closed'],reviewing:['closed'],quoted:['closed'],closed:['reviewing']};
 if(!transitions[current.status]?.includes(body.status))return j({error:'Invalid RFQ status change.'},409);
 if(current.status==='closed'&&body.status==='reviewing'){
  const order=await db.prepare('SELECT id FROM sales_orders WHERE rfq_id=? LIMIT 1').bind(id).first();
  if(order)return j({error:'An RFQ with a sales order cannot be reopened.'},409);
 }
 const update=await db.prepare('UPDATE rfqs SET status=? WHERE id=? AND status=?').bind(body.status,id,current.status).run();
 if(!update.meta?.changes)return j({error:'RFQ changed; refresh.'},409);
 return j({ok:true,status:body.status});
}
async function markRfqTest(db,id,body){
 if(body.is_test!==true)return j({error:'Only explicitly marking an RFQ as TEST is supported. Existing test records require manual audit to reclassify.'},400);
 const row=await db.prepare('SELECT id,is_test FROM rfqs WHERE id=?').bind(id).first();
 if(!row)return j({error:'RFQ not found.'},404);
 if(row.is_test===1)return j({ok:true,alreadyTest:true,is_test:1});
 const billing=await db.prepare('SELECT b.order_id FROM order_billing b JOIN sales_orders o ON o.id=b.order_id WHERE o.rfq_id=? LIMIT 1').bind(id).first();
 if(billing)return j({error:'An invoice-managed order cannot be reclassified as TEST.'},409);
 const result=await db.prepare('UPDATE rfqs SET is_test=1 WHERE id=? AND is_test=0').bind(id).run();
 if(!result.meta?.changes)return j({error:'RFQ changed. Refresh.'},409);
 return j({ok:true,is_test:1});
}
async function newQuote(db,rfqId){
 const rfq=await fullRfq(db,rfqId);
 if(!rfq) return j({error:'RFQ not found.'},404);
 if(rfq.status==='closed')return j({error:'Reopen this closed RFQ before creating a quote.'},409);
 if(rfq.quotes.length)return j({error:'This RFQ already has a quote; create a revision instead.'},409);
 const quoteNumber=quoteNo(rfqId);
 const queries=[
  db.prepare("INSERT INTO quotes(rfq_id,quote_number,revision,status,lead_time,payment_terms) VALUES(?,?,0,'draft','','')").bind(rfqId,quoteNumber),
  ...rfq.lines.map(l=>db.prepare("INSERT INTO quote_lines(quote_id,line_no,sku,description,quantity,unit_price_cents,unit_cost_cents) SELECT q.id,?,?,?,?,0,NULL FROM quotes q WHERE q.rfq_id=? AND q.revision=0").bind(l.line_no,l.sku,(l.product_family==='cet'?'Clean Environment Table - ':'Clean Staging Chamber - ')+l.sku,l.quantity,rfqId)),
  db.prepare("UPDATE rfqs SET status='reviewing' WHERE id=? AND status='new'").bind(rfqId)
 ];
 try{await db.batch(queries);}
 catch(e){return j({error:'Could not create draft quote.'},409);}
 const quote=await db.prepare('SELECT id FROM quotes WHERE rfq_id=? AND revision=0').bind(rfqId).first();
 await db.prepare("INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,'created','Draft created from customer RFQ')").bind(quote.id).run();
 return j({quoteId:quote.id,quoteNumber},201);
}
function normalizeQuote(body,current){
 need(Array.isArray(body.lines)&&body.lines.length>0&&body.lines.length<=25,'Quote must contain 1–25 lines.');
 const lines=body.lines.map((line,i)=>{
  const sku=one(line.sku,120),description=one(line.description,280);
  need(sku&&description&&validNumber(line.quantity,1,999)&&money(line.unit_price_cents),'Invalid line '+(i+1));
  need(line.unit_cost_cents===null||line.unit_cost_cents===undefined||money(line.unit_cost_cents),'Invalid cost on line '+(i+1));
  return {sku,description,quantity:line.quantity,unit_price_cents:line.unit_price_cents,unit_cost_cents:line.unit_cost_cents??null};
 });
 const fields={};
 for(const key of ['freight_cents','fees_cents','tax_cents','discount_cents']){need(money(body[key]),'Invalid '+key);fields[key]=body[key];}
 for(const [key,max] of [['lead_time',120],['payment_terms',240],['delivery_terms',240],['customer_note',1200],['internal_note',1200]]){
  const v=one(body[key]??'',max);need(v!==null,'Invalid '+key);fields[key]=v;
 }
 const date=body.valid_until??'';
 need(typeof date==='string'&&(date===''||/^\d{4}-\d{2}-\d{2}$/.test(date)),'Invalid expiration date.');
 fields.valid_until=date;
 const subtotal=lines.reduce((sum,l)=>sum+l.quantity*l.unit_price_cents,0);
 const total=subtotal+fields.freight_cents+fields.fees_cents+fields.tax_cents-fields.discount_cents;
 need(Number.isSafeInteger(total)&&total>=0&&total<=2000000000,'Invalid total.');
 return {lines,...fields,subtotal_cents:subtotal,total_cents:total};
}
async function saveQuote(db,id,body){
 const q=await fullQuote(db,id);
 if(!q)return j({error:'Quote not found.'},404);
 if(q.status!=='draft')return j({error:'Only unsent drafts are editable. Create a revision.'},409);
 let data;try{data=normalizeQuote(body,q)}catch(e){return j({error:e.message},400);}
 const query=db.prepare("UPDATE quotes SET lead_time=?,payment_terms=?,delivery_terms=?,customer_note=?,internal_note=?,valid_until=?,freight_cents=?,fees_cents=?,tax_cents=?,discount_cents=?,subtotal_cents=?,total_cents=?,updated_at=? WHERE id=? AND status='draft'")
  .bind(data.lead_time,data.payment_terms,data.delivery_terms,data.customer_note,data.internal_note,data.valid_until,data.freight_cents,data.fees_cents,data.tax_cents,data.discount_cents,data.subtotal_cents,data.total_cents,NOW(),id);
 const stmts=[
  query,
  db.prepare("DELETE FROM quote_lines WHERE quote_id=? AND EXISTS (SELECT 1 FROM quotes WHERE id=? AND status='draft')").bind(id,id),
  ...data.lines.map((l,i)=>db.prepare("INSERT INTO quote_lines(quote_id,line_no,sku,description,quantity,unit_price_cents,unit_cost_cents) VALUES(?,?,?,?,?,?,?)").bind(id,i+1,l.sku,l.description,l.quantity,l.unit_price_cents,l.unit_cost_cents))
 ];
 try{const changes=await db.batch(stmts);if(!changes[0]?.meta?.changes)return j({error:'Quote is no longer editable.'},409);}
 catch(e){return j({error:'Unable to save quote. Try again.'},503);}
 await db.prepare("INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,'edited','Draft pricing and terms saved')").bind(id).run();
 return j({ok:true,total_cents:data.total_cents});
}
async function quotePdf(db,id){
 const q=await fullQuote(db,id);
 if(!q)return j({error:'Quote not found.'},404);
 const bytes=renderQuotePdf(q,q.lines,q);
 const name=q.quote_number+'-Rev'+String.fromCharCode(65+Math.min(q.revision,25))+'.pdf';
 return new Response(bytes,{headers:{...HEADERS,'content-type':'application/pdf','content-disposition':'attachment; filename="'+name+'"'}});
}
async function sendQuote(db,env,id){
 const quote=await fullQuote(db,id);
 if(!quote)return j({error:'Quote not found.'},404);
 if(quote.status==='sent')return j({ok:true,alreadySent:true});
 if(quote.status!=='draft'&&quote.status!=='sending')return j({error:'Quote cannot be sent in its current status.'},409);
 if(!quote.valid_until||!quote.payment_terms||!quote.lead_time||!quote.lines.length||quote.lines.some(l=>!l.unit_price_cents))
  return j({error:'Add valid-until date, lead time, payment terms and prices for every line before sending.'},400);
 if(quote.total_cents<=0)return j({error:'Total must be greater than zero.'},400);
 const old=new Date(Date.now()-2*60*1000).toISOString();
 const claim=await db.prepare("UPDATE quotes SET status='sending',updated_at=? WHERE id=? AND (status='draft' OR (status='sending' AND updated_at<?))").bind(NOW(),id,old).run();
 if(!claim.meta?.changes)return j({error:'Quote send already in progress.'},409);
 try{
  const bytes=renderQuotePdf({...quote,status:'sent',issue_date:stamp()},quote.lines,quote);
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{
   authorization:'Bearer '+env.MAIL_API_KEY,'content-type':'application/json',
   'Idempotency-Key':'eden-quote-'+quote.quote_number+'-rev-'+quote.revision
  },body:JSON.stringify({from:env.MAIL_FROM,to:[quote.email],reply_to:ADMIN_MAIL,
    subject:(Number(quote.is_test)===1?'[TEST - NOT VALID] ':'')+'Eden Industrial Systems quotation '+quote.quote_number+' Rev '+String.fromCharCode(65+quote.revision),
    text:(Number(quote.is_test)===1?'TEST RECORD - NOT VALID FOR PURCHASE OR FULFILLMENT.\n\n':'')+'Attached is your Eden Industrial Systems quotation '+quote.quote_number+' (Revision '+String.fromCharCode(65+quote.revision)+'). Please review pricing, lead time and terms. Reply to this email with questions or your purchase order. This message is not an order confirmation.',
    attachments:[{filename:quote.quote_number+'-Rev'+String.fromCharCode(65+quote.revision)+'.pdf',content:pdfBase64(bytes)}]})});
  if(!response.ok)throw Error('Email provider declined the message.');
  const sent=await response.json();
  const statements=[
   db.prepare("UPDATE quotes SET status='sent',issue_date=?,sent_at=?,mail_provider_id=?,updated_at=? WHERE id=? AND status='sending'").bind(stamp(),NOW(),one(sent.id,200)||'',NOW(),id),
   db.prepare("UPDATE rfqs SET status='quoted' WHERE id=? AND status IN ('new','reviewing')").bind(quote.rfq_id),
   db.prepare("INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,'sent','Email provider accepted quotation PDF')").bind(id)
  ];
  await db.batch(statements);
  return j({ok:true,sentAt:NOW(),providerAccepted:true});
 }catch(e){
  await db.prepare("UPDATE quotes SET status='draft',updated_at=? WHERE id=? AND status='sending'").bind(NOW(),id).run();
  return j({error:'Quote was not confirmed as sent. Check email provider before retrying.'},503);
 }
}
async function reviseQuote(db,id){
 const q=await fullQuote(db,id);
 if(!q)return j({error:'Quote not found.'},404);
 if(!['sent','declined','expired'].includes(q.status))return j({error:'Only sent, declined or expired quotes can be revised.'},409);
 const exists=await db.prepare('SELECT id FROM quotes WHERE quote_number=? AND revision>?').bind(q.quote_number,q.revision).first();
 if(exists)return j({error:'A newer revision already exists.'},409);
 const rev=q.revision+1; if(rev>25)return j({error:'Maximum revisions reached.'},409);
 const queries=[
  db.prepare("INSERT INTO quotes(rfq_id,quote_number,revision,status,valid_until,lead_time,payment_terms,delivery_terms,customer_note,internal_note,freight_cents,fees_cents,tax_cents,discount_cents,subtotal_cents,total_cents) SELECT rfq_id,quote_number,?,'draft',valid_until,lead_time,payment_terms,delivery_terms,customer_note,internal_note,freight_cents,fees_cents,tax_cents,discount_cents,subtotal_cents,total_cents FROM quotes WHERE id=?").bind(rev,id),
  db.prepare("INSERT INTO quote_lines(quote_id,line_no,sku,description,quantity,unit_price_cents,unit_cost_cents) SELECT q.id,l.line_no,l.sku,l.description,l.quantity,l.unit_price_cents,l.unit_cost_cents FROM quotes q JOIN quote_lines l ON l.quote_id=? WHERE q.quote_number=? AND q.revision=?").bind(id,q.quote_number,rev),
  db.prepare("UPDATE quotes SET status='superseded',updated_at=? WHERE id=? AND status IN ('sent','declined','expired')").bind(NOW(),id)
 ];
 try{await db.batch(queries);}catch(e){return j({error:'Could not create revised draft.'},409);}
 const next=await db.prepare('SELECT id FROM quotes WHERE quote_number=? AND revision=?').bind(q.quote_number,rev).first();
 await db.prepare("INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,'revised','Revision created from previous quotation')").bind(next.id).run();
 return j({quoteId:next.id,revision:rev},201);
}
async function quoteDecision(db,id,body){
 const status=body.status;
 if(!['accepted','declined','expired'].includes(status))return j({error:'Unknown decision.'},400);
 const quote=await fullQuote(db,id);if(!quote)return j({error:'Quote not found.'},404);
 if(quote.status!== 'sent')return j({error:'Only a sent quote may receive a decision.'},409);
 const po=one(body.customer_po??'',120);
 if(po===null)return j({error:'Invalid purchase order reference.'},400);
 const upd=await db.prepare("UPDATE quotes SET status=?,accepted_at=?,customer_po=?,updated_at=? WHERE id=? AND status='sent'").bind(status,status==='accepted'?NOW():null,po,NOW(),id).run();
 if(!upd.meta?.changes)return j({error:'Quote changed. Refresh.'},409);
 await db.prepare('INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,?,?)').bind(id,status,po?'Customer PO: '+po:'Manual status update').run();
 return j({ok:true,status});
}
async function convertOrder(db,env,id,body){
 const quote=await fullQuote(db,id);
 if(!quote)return j({error:'Quote not found.'},404);
 const old=await db.prepare('SELECT id,order_number FROM sales_orders WHERE quote_id=?').bind(id).first();
 if(old)return j({ok:true,existing:true,orderId:old.id,orderNumber:old.order_number});
 if(quote.status!=='accepted')return j({error:'Only accepted quotations can become sales orders.'},409);
 const invoiced=body.payment_gate==='stripe_invoice';
 const gate=invoiced?'terms_approved':body.payment_gate; // legacy schema; order_billing is authoritative
 let billing=null;
 if(invoiced)billing=billingInput(env,quote,body);
 if(!['paid','terms_approved'].includes(gate))return j({error:'Record a manually confirmed payment or manually approved credit terms.'},400);
 if(body.payment_verification==='stripe_verified'||body.stripe_verified===true)
  return j({error:'Stripe verification cannot be set manually. A trusted Stripe integration is required.'},400);
 const paymentVerification=gate==='paid'?'manual_recorded':'unverified';
 const po=one(body.customer_po??quote.customer_po??'',120);
 if(!po)return j({error:'Customer purchase order reference is required.'},400);
 const statements=[
  db.prepare("INSERT INTO sales_orders(quote_id,rfq_id,customer_po,payment_gate,payment_verification,amount_cents) VALUES(?,?,?,?,?,?)").bind(id,quote.rfq_id,po,gate,paymentVerification,quote.total_cents),
  db.prepare("INSERT INTO sales_order_lines(order_id,line_no,sku,description,quantity,unit_price_cents) SELECT o.id,l.line_no,l.sku,l.description,l.quantity,l.unit_price_cents FROM sales_orders o JOIN quote_lines l ON l.quote_id=o.quote_id WHERE o.quote_id=?").bind(id),
  db.prepare("UPDATE rfqs SET status='closed' WHERE id=?").bind(quote.rfq_id)
 ];
 if(billing)statements.push(db.prepare('INSERT INTO order_billing(order_id,plan,mode,billing_email,billing_address_json,drawing_reference,tax_reference) SELECT id,?,?,?,?,?,? FROM sales_orders WHERE quote_id=?').bind(billing.plan,billing.mode,billing.email,JSON.stringify(billing.address),billing.drawing,billing.tax,id));
 try{await db.batch(statements);}catch(e){return j({error:'Could not create sales order, or one already exists.'},409);}
 const order=await db.prepare('SELECT id FROM sales_orders WHERE quote_id=?').bind(id).first();
 await db.prepare('UPDATE sales_orders SET order_number=? WHERE id=?').bind(orderNo(order.id),order.id).run();
 await db.prepare("INSERT INTO quote_events(quote_id,event_type,note) VALUES(?,'order_converted',?)").bind(id,'Order '+orderNo(order.id)+' | payment gate: '+(invoiced?'Stripe invoicing / '+billing.plan:gate)).run();
 return j({ok:true,orderId:order.id,orderNumber:orderNo(order.id)},201);
}
async function orderStatus(db,env,id,body){
 const order=await db.prepare('SELECT o.id,o.status,r.is_test FROM sales_orders o JOIN rfqs r ON r.id=o.rfq_id WHERE o.id=?').bind(id).first();
 if(!order)return j({error:'Order not found.'},404);
 if(order.is_test===1&&body.status!=='cancelled')return j({error:'TEST orders cannot advance to production or shipping. Cancel the test order.'},409);
 const allowed={pending:['in_production','cancelled'],in_production:['ready_to_ship','cancelled'],ready_to_ship:['shipped'],shipped:['completed'],completed:[],cancelled:[]};
 if(!allowed[order.status]?.includes(body.status))return j({error:'Invalid order transition.'},409);
 const blocked=await billingGate(env,id,body.status);if(blocked)return j({error:blocked},409);
 const update=await db.prepare('UPDATE sales_orders SET status=?,updated_at=? WHERE id=? AND status=?').bind(body.status,NOW(),id,order.status).run();
 if(!update.meta?.changes)return j({error:'Order changed; refresh.'},409);
 return j({ok:true,status:body.status});
}
async function handleApi(request,env,url){
 const path=url.pathname,method=request.method,db=env.RFQ_DB;
 const rfqMatch=path.match(/^\/admin\/api\/rfqs\/(\d{1,9})$/);
 const rfqStatusMatch=path.match(/^\/admin\/api\/rfqs\/(\d{1,9})\/status$/);
 const rfqTestMatch=path.match(/^\/admin\/api\/rfqs\/(\d{1,9})\/test$/);
 const quoteCreate=path.match(/^\/admin\/api\/rfqs\/(\d{1,9})\/quote$/);
 const quoteMatch=path.match(/^\/admin\/api\/quotes\/(\d{1,9})(?:\/(pdf|send|revise|decision|order))?$/);
 const invoiceMatch=path.match(/^\/admin\/api\/orders\/(\d{1,9})\/(invoice|refresh-invoices)$/);
 if(invoiceMatch&&method==='POST'){const id=Number(invoiceMatch[1]);if(invoiceMatch[2]==='invoice')return issueInvoice(env,id,await bodyJson(request));return j(await refreshBilling(env,id));}
 const orderMatch=path.match(/^\/admin\/api\/orders\/(\d{1,9})(?:\/status)?$/);
 if(method==='GET'&&path==='/admin/api/dashboard')return j({...await dashboard(db),invoice_mode:invoiceMode(env)});
 if(method==='GET'&&rfqMatch){const v=await fullRfq(db,Number(rfqMatch[1]));return v?j(v):j({error:'RFQ not found.'},404);}
 if(method==='POST'&&rfqStatusMatch)return changeRfqStatus(db,Number(rfqStatusMatch[1]),await bodyJson(request));
 if(method==='POST'&&rfqTestMatch)return markRfqTest(db,Number(rfqTestMatch[1]),await bodyJson(request));
 if(method==='POST'&&quoteCreate)return newQuote(db,Number(quoteCreate[1]));
 if(quoteMatch){
  const id=Number(quoteMatch[1]),action=quoteMatch[2];
  if(method==='GET'&&!action){const v=await fullQuote(db,id);return v?j(v):j({error:'Quote not found.'},404);}
  if(method==='GET'&&action==='pdf')return quotePdf(db,id);
  if(method==='PUT'&&!action)return saveQuote(db,id,await bodyJson(request));
  if(method==='POST'&&action==='send')return sendQuote(db,env,id);
  if(method==='POST'&&action==='revise')return reviseQuote(db,id);
  if(method==='POST'&&action==='decision')return quoteDecision(db,id,await bodyJson(request));
  if(method==='POST'&&action==='order')return convertOrder(db,env,id,await bodyJson(request));
 }
 if(method==='GET'&&path==='/admin/api/orders')return j((await db.prepare("SELECT o.*,r.company,r.is_test,q.quote_number,q.revision FROM sales_orders o JOIN rfqs r ON r.id=o.rfq_id JOIN quotes q ON q.id=o.quote_id ORDER BY o.id DESC LIMIT 150").all()).results||[]);
 if(orderMatch){
  const id=Number(orderMatch[1]);
  if(method==='GET'&&!path.endsWith('/status')){
   const order=await db.prepare('SELECT o.*,r.company,r.email,r.customer_name,r.is_test,q.quote_number,q.revision FROM sales_orders o JOIN rfqs r ON r.id=o.rfq_id JOIN quotes q ON q.id=o.quote_id WHERE o.id=?').bind(id).first();
   if(!order)return j({error:'Order not found.'},404);
   order.lines=(await db.prepare('SELECT * FROM sales_order_lines WHERE order_id=? ORDER BY line_no').bind(id).all()).results||[];
   order.billing=await getBilling(db,id);
   order.invoice_mode=invoiceMode(env);
   return j(order);
  }
  if(method==='POST'&&path.endsWith('/status'))return orderStatus(db,env,id,await bodyJson(request));
 }
 return j({error:'Not found.'},404);
}
const SECURITY={'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:"};
export async function handleAdmin(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(path==='/admin')return Response.redirect(url.origin+'/admin/',302);
 if(path==='/admin/'&&request.method==='GET')
  return new Response(ADMIN_HTML,{headers:{...HEADERS,...SECURITY,'content-type':'text/html; charset=utf-8'}});
 if(path==='/admin/app.js'&&request.method==='GET')
  return new Response(ADMIN_JS,{headers:{...HEADERS,'content-type':'application/javascript; charset=utf-8'}});
 if(path==='/admin/app.css'&&request.method==='GET')
  return new Response(ADMIN_CSS,{headers:{...HEADERS,'content-type':'text/css; charset=utf-8'}});
 if(!path.startsWith('/admin/api/'))return j({error:'Not found.'},404);
 if(!env.RFQ_DB||!env.ADMIN_AUTH_SECRET||!env.MAIL_API_KEY||!env.MAIL_FROM)return j({error:'Admin is not configured.'},503);
 try{
  if(request.method!=='GET'&&(!sameOrigin(request,url)||!request.headers.get('content-type')?.includes('application/json')))
   return j({error:'Invalid request origin or content type.'},403);
  if(path==='/admin/api/auth/request'&&request.method==='POST')return loginRequest(request,env);
  if(path==='/admin/api/auth/verify'&&request.method==='POST')return loginVerify(request,env,await bodyJson(request));
  const signedIn=await auth(request,env);
  if(path==='/admin/api/me'&&request.method==='GET')return j({authenticated:signedIn});
  if(!signedIn)return j({error:'Sign in required.'},401);
  if(path==='/admin/api/auth/logout'&&request.method==='POST'){
   const t=getCookie(request);if(t)await env.RFQ_DB.prepare('DELETE FROM admin_sessions WHERE session_hash=?').bind(await sha(t)).run();
   return j({ok:true},200,{'set-cookie':sessionCookie('',0)});
  }
  return await handleApi(request,env,url);
 }catch(e){
  if(e instanceof SyntaxError)return j({error:'Invalid JSON.'},400);
  const message=e?.message||'Unexpected error.';
  if(message.startsWith('Invalid ')||message.startsWith('Quote ')||message.startsWith('Expected ')||message.startsWith('Request '))return j({error:message},400);
  console.error('Admin API error at',path);
  return j({error:'The admin request could not be completed.'},503);
 }
}

