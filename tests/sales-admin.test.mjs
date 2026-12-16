import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../rfq-worker/src/index.js';
import {renderQuotePdf} from '../rfq-worker/src/quote-pdf.js';
const sqls=['0001_create_rfqs.sql','0002_notification_retry.sql','0003_sales_admin.sql','0004_test_and_payment_provenance.sql'];
const host='https://eden-rfq-intake.sales-30d.workers.dev';
function memoryDb(){
 const sql=new DatabaseSync(':memory:');
 for(const name of sqls)sql.exec(readFileSync(new URL('../rfq-worker/migrations/'+name,import.meta.url),'utf8'));
 function wrap(query,values=[]){
  return {bind(...args){return wrap(query,args);},first(){return sql.prepare(query).get(...values)||null;},all(){return {results:sql.prepare(query).all(...values)};},
   run(){const r=sql.prepare(query).run(...values);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};}};
 }
 return {raw:sql,prepare(query){return wrap(query);},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(x=>x.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
function setup(){
 const db=memoryDb();
 const env={RFQ_DB:db,ADMIN_AUTH_SECRET:'a-fake-but-long-unit-test-secret-123456789abcdef',
  MAIL_API_KEY:'test-key',MAIL_FROM:'Eden <sales@example.test>',RFQ_ENABLED:'true',TURNSTILE_SECRET_KEY:'mock'};
 const emitted=[];
 globalThis.fetch=async(url,opts)=>{
  if(String(url).includes('api.resend.com/emails')){
   const body=JSON.parse(opts.body);emitted.push(body);
   return new Response(JSON.stringify({id:'mail-test-'+emitted.length}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(String(url).includes('siteverify'))return new Response(JSON.stringify({success:true,hostname:'edenindustrialsystems.com',action:'rfq_submit'}));
  throw Error('Unexpected URL');
 };
 let cookie='';
 async function call(method,path,payload,auth=true,origin=host){
  const headers={};
  if(method!=='GET'){headers['Origin']=origin;headers['Content-Type']='application/json';}
  if(auth&&cookie)headers['Cookie']=cookie;
  const req=new Request(host+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)});
  const r=await worker.fetch(req,env,{waitUntil(){}});
  let body;if(r.headers.get('content-type')?.includes('application/json'))body=await r.json();
  else body=await r.arrayBuffer();
  return {status:r.status,body,headers:r.headers};
 }
 async function signin(){
  const start=await call('POST','/admin/api/auth/request',{});assert.equal(start.status,200);
  const msg=emitted.findLast(x=>x.subject?.includes('sign-in code'));
  assert.ok(msg);
  const code=msg.text.match(/\b\d{8}\b/)[0];
  const result=await call('POST','/admin/api/auth/verify',{code});assert.equal(result.status,200);
  cookie=result.headers.get('set-cookie')?.split(';')[0]||'';
  assert.match(cookie,/__Host-eis_sales=/);
  return cookie;
 }
 function seedRfq(isTest=false){
  db.raw.prepare("INSERT INTO rfqs(submission_key,payload_hash,customer_name,company,email,notification_status) VALUES(?,?,?,?,?,'sent')").run(
   'a-synthetic-test-submission','a'.repeat(64),'Purchasing Test','Sample Device Manufacturing','buyer@example.test');
  db.raw.prepare("INSERT INTO rfq_lines(rfq_id,line_no,product_family,sku,quantity,options_json,notes) VALUES(1,1,'cet','CET-ST-SST-48Wx24Dx30H',2,'{}','prototype')").run();
  if(isTest)db.raw.exec('UPDATE rfqs SET is_test=1 WHERE id=1');
  db.raw.prepare("INSERT INTO rfq_lines(rfq_id,line_no,product_family,sku,quantity,options_json,notes) VALUES(1,2,'csc','CSC-24Wx12Dx12H-RECIRC-PAINTED-RH-NS-NONE',1,'{}','')").run();
 }
 async function draft(){
  const r=await call('POST','/admin/api/rfqs/1/quote',{});assert.equal(r.status,201);
  const id=r.body.quoteId;
  const q=(await call('GET','/admin/api/quotes/'+id)).body;
  const items=q.lines.map((l,i)=>({sku:l.sku,description:l.description,quantity:l.quantity,unit_price_cents:i===0?125000:180000,unit_cost_cents:i===0?75000:90000}));
  const save=await call('PUT','/admin/api/quotes/'+id,{
   lines:items,freight_cents:5000,fees_cents:0,tax_cents:0,discount_cents:0,
   valid_until:'2027-01-15',lead_time:'4-6 weeks after acceptance',payment_terms:'Net 30 upon approved credit',
   delivery_terms:'Freight quoted separately as stated above',customer_note:'Subject to final engineering review',internal_note:'margin verified'
  });assert.equal(save.status,200);
  return id;
 }
 return {db,env,emitted,call,signin,seedRfq,draft};
}
test('admin data is private, login code authenticates and logout revokes cookie',async()=>{
 const r=setup();r.seedRfq();
 const outside=await r.call('GET','/admin/api/dashboard',undefined,false);
 assert.equal(outside.status,401);
 const wrong=await r.call('POST','/admin/api/auth/request',{},false,'https://untrusted.example');
 assert.equal(wrong.status,403);
 await r.signin();
 const dashboard=await r.call('GET','/admin/api/dashboard');
 assert.equal(dashboard.status,200);
 assert.equal(dashboard.body.rfqs.length,1);
 assert.equal(dashboard.body.rfqs[0].company,'Sample Device Manufacturing');
 const loggedOut=await r.call('POST','/admin/api/auth/logout',{});
 assert.equal(loggedOut.status,200);
 const after=await r.call('GET','/admin/api/dashboard');
 assert.equal(after.status,401);
});
test('quote draft, PDF, send and accepted-order conversion require explicit actions',async()=>{
 const r=setup();r.seedRfq();await r.signin();
 const id=await r.draft();
 const before=(await r.call('GET','/admin/api/quotes/'+id)).body;
 assert.equal(before.total_cents,2*125000+180000+5000);
 const pdf=await r.call('GET','/admin/api/quotes/'+id+'/pdf');
 assert.equal(pdf.status,200);
 assert.equal(new TextDecoder().decode(pdf.body.slice(0,8)),'%PDF-1.4');
 const early=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'PO-123',payment_gate:'paid'});
 assert.equal(early.status,409);
 const sent=await r.call('POST','/admin/api/quotes/'+id+'/send',{});
 assert.equal(sent.status,200);
 const sentMessage=r.emitted.find(x=>x.subject?.includes('quotation'));
 assert.ok(sentMessage);
 assert.equal(sentMessage.to[0],'buyer@example.test');
 assert.ok(sentMessage.attachments[0].content.length>100);
 const body=(await r.call('GET','/admin/api/quotes/'+id)).body;
 assert.equal(body.status,'sent');
 const edit=await r.call('PUT','/admin/api/quotes/'+id,{});assert.equal(edit.status,409);
 const accepted=await r.call('POST','/admin/api/quotes/'+id+'/decision',{status:'accepted',customer_po:'PO-123'});
 assert.equal(accepted.status,200);
 const noGate=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'PO-123',payment_gate:''});
 assert.equal(noGate.status,400);
 const order=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'PO-123',payment_gate:'terms_approved'});
 assert.equal(order.status,201);
 assert.equal(order.body.orderNumber,'EIS-SO-000001');
 const saved=(await r.call('GET','/admin/api/orders/1')).body;
 assert.equal(saved.lines.length,2);
 assert.equal(saved.customer_po,'PO-123');
 assert.equal(saved.amount_cents,before.total_cents);
 assert.equal(saved.payment_verification,'unverified');
 const duplicate=await r.call('POST','/admin/api/quotes/'+id+'/order',{payment_gate:'paid'});
 assert.equal(duplicate.status,200);
 const moved=await r.call('POST','/admin/api/orders/1/status',{status:'in_production'});assert.equal(moved.status,200);
 const invalid=await r.call('POST','/admin/api/orders/1/status',{status:'completed'});assert.equal(invalid.status,409);
});
test('sending a revision supersedes the old quote and preserves an immutable history',async()=>{
 const r=setup();r.seedRfq();await r.signin();
 const id=await r.draft();
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/send',{})).status,200);
 const revise=await r.call('POST','/admin/api/quotes/'+id+'/revise',{});
 assert.equal(revise.status,201);
 const next=(await r.call('GET','/admin/api/quotes/'+revise.body.quoteId)).body;
 assert.equal(next.revision,1);
 assert.equal(next.status,'draft');
 assert.equal(next.lines.length,2);
 const original=(await r.call('GET','/admin/api/quotes/'+id)).body;
 assert.equal(original.status,'superseded');
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/decision',{status:'accepted',customer_po:'PO-123'})).status,409);
});
test('RFQ status can be reviewed and closed but a closed request cannot be quoted',async()=>{
 const r=setup();r.seedRfq();await r.signin();
 const closed=await r.call('POST','/admin/api/rfqs/1/status',{status:'closed'});assert.equal(closed.status,200);
 assert.equal((await r.call('POST','/admin/api/rfqs/1/quote',{})).status,409);
 const reopened=await r.call('POST','/admin/api/rfqs/1/status',{status:'reviewing'});assert.equal(reopened.status,200);
 assert.equal((await r.call('POST','/admin/api/rfqs/1/quote',{})).status,201);
});
test('test flag propagates, marks PDF/email and prevents production',async()=>{
 const r=setup();r.seedRfq();await r.signin();
 assert.equal((await r.call('POST','/admin/api/rfqs/1/test',{is_test:true})).status,200);
 const d=(await r.call('GET','/admin/api/dashboard')).body;
 assert.equal(d.counts.test_rfqs,1);assert.equal(d.counts.live_rfqs,0);
 const id=await r.draft();
 const pdf=await r.call('GET','/admin/api/quotes/'+id+'/pdf');
 const contents=new TextDecoder().decode(pdf.body);
 assert.match(contents,/TEST - DO NOT ORDER/);
 assert.doesNotMatch(contents,/-\$0\.00/);
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/send',{})).status,200);
 const email=r.emitted.find(x=>x.subject?.includes('quotation'));
 assert.match(email.subject,/^\[TEST - NOT VALID\]/);
 assert.match(email.text,/NOT VALID FOR PURCHASE/);
 const quote=(await r.call('GET','/admin/api/quotes/'+id)).body;
 assert.equal(quote.is_test,1);
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/decision',{status:'accepted',customer_po:'TEST-PO'})).status,200);
 const conversion=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'TEST-PO',payment_gate:'paid'});
 assert.equal(conversion.status,201);
 const order=(await r.call('GET','/admin/api/orders/'+conversion.body.orderId)).body;
 assert.equal(order.is_test,1);assert.equal(order.payment_verification,'manual_recorded');
 assert.equal((await r.call('POST','/admin/api/orders/1/status',{status:'in_production'})).status,409);
 assert.equal((await r.call('POST','/admin/api/orders/1/status',{status:'cancelled'})).status,200);
});
test('customer input cannot claim Stripe verification',async()=>{
 const r=setup();r.seedRfq();await r.signin();const id=await r.draft();
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/send',{})).status,200);
 assert.equal((await r.call('POST','/admin/api/quotes/'+id+'/decision',{status:'accepted',customer_po:'PO-321'})).status,200);
 const bad=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'PO-321',payment_gate:'paid',payment_verification:'stripe_verified'});
 assert.equal(bad.status,400);
 assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM sales_orders').get().n,0);
 const good=await r.call('POST','/admin/api/quotes/'+id+'/order',{customer_po:'PO-321',payment_gate:'paid'});
 assert.equal(good.status,201);
 assert.equal((await r.call('GET','/admin/api/orders/'+good.body.orderId)).body.payment_verification,'manual_recorded');
});
test('test classification cannot be removed via admin API',async()=>{
 const r=setup();r.seedRfq(true);await r.signin();
 assert.equal((await r.call('POST','/admin/api/rfqs/1/test',{is_test:false})).status,400);
 assert.equal(r.db.raw.prepare('SELECT is_test FROM rfqs WHERE id=1').get().is_test,1);
});
test('pdf generator paginates long quotations safely',()=>{
 const lines=Array.from({length:24},(_,i)=>({quantity:2,unit_price_cents:125000,sku:'CET-ST-SST-48Wx24Dx30H-'+i,description:'Long item with a detailed cleanroom product specification '+i}));
 const q={quote_number:'EIS-Q-000005',revision:2,issue_date:'2026-12-15',valid_until:'2027-01-15',total_cents:6000000,
  freight_cents:0,fees_cents:0,tax_cents:0,discount_cents:0,lead_time:'4 weeks',payment_terms:'Net 30',delivery_terms:'FOB Eden',customer_note:''};
 const doc=renderQuotePdf(q,lines,{company:'Example Medical',customer_name:'Buyer',email:'buyer@example.test',destination_country:'US',destination_postal:'55401'});
 const pdf=new TextDecoder().decode(doc);
 assert.match(pdf,/^%PDF-1.4/);
 assert.ok((pdf.match(/\/Type \/Page /g)||[]).length>=2);
 assert.ok(pdf.includes('xref'));
 assert.match(pdf,/EDEN/);
 assert.match(pdf,/ACCEPTANCE \/ NEXT STEPS/);
 assert.doesNotMatch(pdf,/-\$0\.00/);
});
