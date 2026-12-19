import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../rfq-worker/src/index.js';

const createSql=readFileSync(new URL('../rfq-worker/migrations/0001_create_rfqs.sql',import.meta.url),'utf8');
const migration=readFileSync(new URL('../rfq-worker/migrations/0002_notification_retry.sql',import.meta.url),'utf8');
const standard={
  productFamily:'cet',sku:'CET-ST-SST-48Wx24Dx30H',quantity:2,
  options:{type:'ST',material:'SST',width:'48',depth:'24',height:'30'},notes:''
};
const second={
  productFamily:'cet',sku:'CET-ST-SST-72Wx30Dx30H',quantity:1,
  options:{type:'ST',material:'SST',width:'72',depth:'30',height:'30'},notes:''
};
const chamber={
  productFamily:'csc',sku:'CSC-24Wx12Dx12H-RECIRC-PAINTED-RH-NS-NONE',quantity:1,
  options:{width:'24',depth:'12',height:'12',airflow:'RECIRC',material:'PAINTED',door:'RH',shelf:'No',gauge:'NONE'},notes:''
};
const payload=()=>({
  clientSubmissionId:'00000000-1111-4444-8888-123456789000',
  contact:{name:'Test Buyer',company:'Example Manufacturing',email:'buyer@example.test',phone:''},
  destination:{country:'US',postalCode:'55401'},timeframe:'Next quarter',notes:'',
  items:[structuredClone(standard),structuredClone(second),structuredClone(chamber)]
});
function database(){
  const raw=new DatabaseSync(':memory:');
  raw.exec(createSql);
  raw.exec(migration);
  function stmt(sql,params=[]){
    return {
      bind(...args){return stmt(sql,args)},
      first(){return raw.prepare(sql).get(...params)??null},
      all(){return {results:raw.prepare(sql).all(...params)}},
      run(){const r=raw.prepare(sql).run(...params);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid??0)}}}
    };
  }
  return {
    raw,
    prepare(sql){return stmt(sql)},
    async batch(statements){
      raw.exec('BEGIN');
      try{const results=statements.map(s=>s.run());raw.exec('COMMIT');return results;}
      catch(error){raw.exec('ROLLBACK');throw error;}
    }
  };
}
function context(){
  const waits=[];
  return {waitUntil(p){waits.push(p)},async settle(){await Promise.all(waits)}};
}
function rig(){
  const db=database();
  const env={
    RFQ_DB:db,RFQ_ENABLED:'true',
    TURNSTILE_SECRET_KEY:'test-secret-not-real',
    MAIL_API_KEY:'test-api-key-not-real',MAIL_FROM:'Eden <quotes@example.test>'
  };
  const state={site:{success:true,hostname:'edenindustrialsystems.com',action:'rfq_submit'},mailStatus:200,mail:[],verify:0};
  globalThis.fetch=async (url,init)=>{
    const target=String(url);
    if(target.includes('turnstile/v0/siteverify')){
      state.verify+=1;
      return new Response(JSON.stringify(state.site),{status:200,headers:{'content-type':'application/json'}});
    }
    if(target.includes('api.resend.com/emails')){
      state.mail.push({headers:init.headers,body:JSON.parse(init.body)});
      return new Response(JSON.stringify({id:'mock-email-id'}),{status:state.mailStatus,headers:{'content-type':'application/json'}});
    }
    throw Error('Unexpected external URL: '+target);
  };
  async function send(body=payload(),options={}){
    const headers={
      Origin:options.origin??'https://edenindustrialsystems.com',
      'Content-Type':'application/json'
    };
    if(options.token!==false)headers['X-Turnstile-Token']='test-token';
    const c=context();
    const response=await worker.fetch(new Request('https://worker.invalid/api/rfqs',{
      method:'POST',headers,body:JSON.stringify(body)
    }),env,c);
    const json=await response.json();
    await c.settle();
    return {status:response.status,json};
  }
  return {db,env,state,send};
}
test('new submissions fail closed until enabled and email configured',async()=>{
  const r=rig();r.env.RFQ_ENABLED='false';
  const inactive=await r.send();
  assert.equal(inactive.status,503);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,0);
  r.env.RFQ_ENABLED='true';delete r.env.MAIL_API_KEY;
  const noMail=await r.send();
  assert.equal(noMail.status,503);
  assert.equal(r.state.mail.length,0);
});
test('valid 2 CET plus CSC request is durable and notifies sales',async()=>{
  const r=rig();const response=await r.send();
  assert.equal(response.status,201);
  assert.equal(response.json.reference,'EIS-RFQ-000001');
  assert.equal(response.json.lineCount,3);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfq_lines').get().n,3);
  assert.equal(r.db.raw.prepare('SELECT notification_status FROM rfqs WHERE id=1').get().notification_status,'sent');
  assert.equal(r.state.mail.length,1);
  assert.equal(r.state.mail[0].headers['Idempotency-Key'],'eden-rfq-notification-1');
  assert.deepEqual(r.state.mail[0].body.to,['sales@edenindustrialsystems.com']);
});
test('same key and payload replay returns same ref without new mail or Turnstile',async()=>{
  const r=rig();const one=await r.send();
  const verified=r.state.verify;
  const two=await r.send(payload(),{token:false});
  assert.equal(one.status,201);assert.equal(two.status,200);
  assert.equal(two.json.reference,one.json.reference);
  assert.equal(r.state.verify,verified);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,1);
  assert.equal(r.state.mail.length,1);
});
test('same key but different payload is blocked',async()=>{
  const r=rig();await r.send();
  const changed=payload();changed.contact.company='Another Company';
  const replay=await r.send(changed,{token:false});
  assert.equal(replay.status,409);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,1);
});
test('spoofed origin and missing challenge are rejected',async()=>{
  const r=rig();
  assert.equal((await r.send(payload(),{origin:'https://evil.example'})).status,403);
  assert.equal((await r.send(payload(),{token:false})).status,400);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,0);
});
test('invalid action or hostname from siteverify fails closed',async()=>{
  const r=rig();
  r.state.site={success:true,hostname:'evil.example',action:'rfq_submit'};
  assert.equal((await r.send()).status,400);
  r.state.site={success:true,hostname:'edenindustrialsystems.com',action:'login'};
  assert.equal((await r.send()).status,400);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,0);
});
test('invalid SKU, option or quantity fails before durable save',async()=>{
  const r=rig();
  for(const variant of ['sku','quantity','option']){
    const p=payload();
    if(variant==='sku')p.items[0].sku='CET-ST-SST-99Wx99Dx99H';
    if(variant==='quantity')p.items[1].quantity=0;
    if(variant==='option')p.items[2].options.door='DOUBLE';
    assert.equal((await r.send(p)).status,400);
  }
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,0);
});
test('notification failure is recorded and cron can retry once due',async()=>{
  const r=rig();r.state.mailStatus=503;
  const one=await r.send();
  assert.equal(one.status,201);
  const failed=r.db.raw.prepare('SELECT notification_status,notification_attempts FROM rfqs').get();
  assert.equal(failed.notification_status,'failed');
  assert.equal(failed.notification_attempts,1);
  r.db.raw.exec("UPDATE rfqs SET notification_next_attempt_at='2000-01-01T00:00:00Z'");
  r.state.mailStatus=200;
  const c=context();await worker.scheduled({cron:'*/5 * * * *'},r.env,c);await c.settle();
  const final=r.db.raw.prepare('SELECT notification_status,notification_attempts FROM rfqs').get();
  assert.equal(final.notification_status,'sent');
  assert.equal(final.notification_attempts,2);
  assert.equal(r.state.mail.length,2);
});
test('simultaneous duplicate requests result in one RFQ and one notification',async()=>{
  const r=rig();
  const [one,two]=await Promise.all([r.send(),r.send()]);
  assert.ok([200,201].includes(one.status));assert.ok([200,201].includes(two.status));
  assert.equal(one.json.reference,two.json.reference);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,1);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfq_lines').get().n,3);
  assert.equal(r.state.mail.length,1);
});
test('public RFQ browser config includes a deliberate flag, valid endpoint and no secrets',()=>{
  const config=readFileSync(new URL('../assets/js/rfq-config.js',import.meta.url),'utf8');
  assert.match(config,/enabled:\s*(true|false)/);
  assert.match(config,/apiUrl:\s*'https:\/\//);
  assert.match(config,/turnstileSiteKey:/);
  assert.doesNotMatch(config,/TURNSTILE_SECRET_KEY|MAIL_API_KEY/);
  const frontend=readFileSync(new URL('../assets/js/rfq-submit.js',import.meta.url),'utf8');
  assert.match(frontend,/action:'rfq_submit'/);
  assert.match(frontend,/basket\.clear\(\)/);
});

test('CET accessory selections survive the existing RFQ line-note contract',async()=>{
  const r=rig(), body=payload();
  body.items[0].notes='CET options: Lower shelf + caster wheels with brakes\nCustom note';
  const response=await r.send(body);
  assert.equal(response.status,201);
  assert.equal(r.db.raw.prepare('SELECT notes FROM rfq_lines WHERE line_no=1').get().notes, body.items[0].notes);
  assert.match(r.state.mail[0].body.text,/Lower shelf \+ caster wheels with brakes/);
  assert.equal(r.db.raw.prepare('SELECT sku FROM rfq_lines WHERE line_no=1').get().sku,body.items[0].sku+'-1-2');
  assert.match(r.state.mail[0].body.text,/CET-ST-SST-48Wx24Dx30H-1-2/);
});

test('CET options map to the canonical SKU, with a compatible payload',async()=>{
  const r=rig();
  const expected=[['Caster wheels with brakes','-1'],['Lower shelf','-2'],['Lower shelf + caster wheels with brakes','-1-2']];
  for(let i=0;i<expected.length;i++){
    const body=payload(),[label,suffix]=expected[i],base=body.items[0].sku;
    body.clientSubmissionId+='-'+i;
    body.items[0].notes='CET options: '+label;
    body.items[0].configuredSku=base+suffix;
    const res=await r.send(body);
    assert.equal(res.status,201);
    assert.equal(r.db.raw.prepare('SELECT sku FROM rfq_lines WHERE rfq_id=? AND line_no=1').get(i+1).sku,base+suffix);
  }
});
test('RFQ Worker rejects mismatched configured SKU suffixes',async()=>{
  const r=rig(),body=payload();
  body.items[0].notes='CET options: Lower shelf';
  body.items[0].configuredSku=body.items[0].sku+'-1';
  assert.equal((await r.send(body)).status,400);
  assert.equal(r.db.raw.prepare('SELECT COUNT(*) AS n FROM rfqs').get().n,0);
});
test('legacy and configured accessory payloads retain the same idempotency identity',async()=>{
  const r=rig(),body=payload();
  body.items[0].notes='CET options: Caster wheels with brakes';
  const first=await r.send(body);
  assert.equal(first.status,201);
  body.items[0].configuredSku=body.items[0].sku+'-1';
  const retry=await r.send(body,{token:false});
  assert.equal(retry.status,200);
  assert.equal(retry.json.reference,first.json.reference);
  assert.equal(r.state.mail.length,1);
});

test('new Worker preserves the pre-suffix payload hash for existing retries',async()=>{
  const r=rig(),body=payload();
  body.items[0].notes='CET options: Caster wheels with brakes';
  body.items[0].configuredSku=body.items[0].sku+'-1';
  const legacy={contact:body.contact,destination:{country:body.destination.country,postal:body.destination.postalCode},
    timeframe:body.timeframe,notes:body.notes,
    items:body.items.map(({productFamily,sku,quantity,options,notes})=>({productFamily,sku,quantity,options,notes}))};
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(legacy)));
  const expected=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  assert.equal((await r.send(body)).status,201);
  assert.equal(r.db.raw.prepare('SELECT payload_hash FROM rfqs WHERE id=1').get().payload_hash,expected);
});


test('RFQ persists colored laminate and ESD SKUs with canonical option order',async()=>{
  const r=rig(),body=payload(),base='CET-LT-BLK-72Wx30Dx30H';
  body.items=[{productFamily:'cet',sku:base+'-3',configuredSku:base+'-1-2-3',quantity:1,options:{type:'ESD-LT',material:'BLK',width:'72',depth:'30',height:'30'},notes:'CET options: Lower shelf + caster wheels with brakes'},
    {productFamily:'cet',sku:'CET-LT-WHT-72Wx30Dx30H',quantity:1,options:{type:'LT',material:'WHT',width:'72',depth:'30',height:'30'},notes:''}];
  assert.equal((await r.send(body)).status,201);
  const lines=r.db.raw.prepare('SELECT sku FROM rfq_lines ORDER BY line_no').all();
  assert.deepEqual(lines.map(l=>l.sku),[base+'-1-2-3','CET-LT-WHT-72Wx30Dx30H']);
  assert.match(r.state.mail[0].body.text,/CET-LT-BLK-72Wx30Dx30H-1-2-3/);
  body.clientSubmissionId+='-invalid';
  body.items[0].configuredSku=base+'-3-1-2';
  assert.equal((await r.send(body)).status,400);
});
