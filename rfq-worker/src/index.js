import {invoiceWebhook} from './invoicing.js';
import { handleAdmin } from './admin.js';
/* Eden Industrial Systems — isolated RFQ intake Worker.
 * Never operates on Stripe orders. Only reports success after durable D1 persistence.
 * Bind RFQ_DB to dedicated D1 database. Configure verified outbound mail separately.
 */
const ORIGINS = new Set(['https://edenindustrialsystems.com','https://www.edenindustrialsystems.com']);
const MAX_BYTES=45000,MAX_LINES=25;
const sendJson=(data,status=200,headers={})=>new Response(JSON.stringify(data),{
 status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}
});
const str=(v,max=200)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
const validEmail=email=>typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const isInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const digits=(v)=>typeof v==='string'&&/^\d{1,4}$/.test(v);
const boolString=v=>v==='Yes'||v==='No';
// Legacy clients send the base SKU with this generated first line. Keep the
// normalized base SKU in the idempotency hash, and store the configured SKU.
const CET_OPTION_SUFFIXES=new Map([
 ['CET options: Caster wheels with brakes','-1'],
 ['CET options: Lower shelf','-2'],
 ['CET options: Lower shelf + caster wheels with brakes','-1-2']
]);
function normalizeItem(item){
 if(!item||typeof item!=='object'||Array.isArray(item))throw Error('Invalid quote item.');
 const family=item.productFamily,opts=item.options;
 if(family!=='cet'&&family!=='csc')throw Error('Unsupported product family.');
 if(!opts||typeof opts!=='object'||Array.isArray(opts))throw Error('Missing product options.');
 if(!isInt(item.quantity,1,999))throw Error('Quantity must be 1–999.');
 if(typeof item.notes!=='string'||item.notes.length>500)throw Error('Item notes must be 500 characters or fewer.');
 let fields,sku,esd=false;
 if(family==='cet'){
  fields=['type','material','width','depth','height'];
  const laminate=['LT','ESD-LT'].includes(opts.type);
  esd=opts.type==='ESD-LT';
  if(!(laminate?['WHT','BLK'].includes(opts.material):['ST','PT'].includes(opts.type)&&['SST','SSTL'].includes(opts.material))||!digits(opts.width)||!digits(opts.depth)||!digits(opts.height))throw Error('Invalid CET options.');
  sku=`CET-${laminate?'LT':opts.type}-${opts.material}-${opts.width}Wx${opts.depth}Dx${opts.height}H`;
 }else{
  fields=['width','depth','height','airflow','material','door','shelf','gauge'];
  if(!digits(opts.width)||!digits(opts.depth)||!digits(opts.height)||opts.airflow!=='RECIRC'||!['PAINTED','304','316L'].includes(opts.material)||!['RH','LH'].includes(opts.door)||!boolString(opts.shelf)||!['NONE','MINIHELIC','MAGNEHELIC'].includes(opts.gauge))throw Error('Invalid CSC options.');
  sku=['CSC',opts.width+'Wx'+opts.depth+'Dx'+opts.height+'H',opts.airflow,opts.material,opts.door,opts.shelf==='Yes'?'SH':'NS',opts.gauge].join('-');
 }
 if(Object.keys(opts).some(x=>!fields.includes(x))||fields.some(x=>typeof opts[x]!=='string'))throw Error('Unexpected product options.');
 const notes=item.notes.trim();
 const suffix=family==='cet'?(CET_OPTION_SUFFIXES.get(notes.split(/\r?\n/,1)[0])||''):'';
 const configuredSku=sku+suffix+(esd?'-3':'');
 if(esd)sku+='-3';
 if(item.sku!==sku && item.sku!==configuredSku)throw Error('SKU does not match product configuration.');
 if(item.configuredSku!==undefined && (family!=='cet'||item.configuredSku!==configuredSku))throw Error('SKU does not match product configuration.');
 const options=Object.fromEntries(fields.map(k=>[k,opts[k]]));
 return {productFamily:family,sku,quantity:item.quantity,options,notes,configuredSku};
}
function normalize(body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Invalid request.');
 const key=body.clientSubmissionId;
 if(typeof key!=='string'||! /^[A-Za-z0-9_-]{15,90}$/.test(key))throw Error('Invalid submission identifier.');
 const c=body.contact;
 if(!c||typeof c!=='object')throw Error('Contact details required.');
 const name=str(c.name,120),company=str(c.company,160),email=str(c.email,254),phone=str(c.phone??'',60);
 if(!name||!company||!validEmail(email)||phone===null)throw Error('Name, company and valid email are required.');
 const d=body.destination??{};
 if(typeof d!=='object'||Array.isArray(d))throw Error('Invalid destination.');
 const country=str(d.country??'',40),postal=str(d.postalCode??'',30);
 const timeframe=str(body.timeframe??'',160),notes=str(body.notes??'',2000);
 if([country,postal,timeframe,notes].some(x=>x===null))throw Error('A request field is too long.');
 if(!Array.isArray(body.items)||body.items.length===0||body.items.length>MAX_LINES)throw Error('Quote basket must contain 1–25 lines.');
 const items=body.items.map(normalizeItem);
 return {key,contact:{name,company,email:email.toLowerCase(),phone},destination:{country,postal},timeframe,notes,items};
}
async function fingerprint(value){
 const canonical=JSON.stringify({contact:value.contact,destination:value.destination,timeframe:value.timeframe,notes:value.notes,items:value.items.map(({configuredSku,...legacy})=>legacy)});
 const bytes=new TextEncoder().encode(canonical);
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
function cors(origin){
 return ORIGINS.has(origin)?{'access-control-allow-origin':origin,'vary':'Origin','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type, x-turnstile-token','access-control-max-age':'600'}:{};
}
function ref(id){return 'EIS-RFQ-'+String(id).padStart(6,'0');}
const MAIL_RETRY_LIMIT=6;
const RETRY_LEASE_MS=2*60*1000;
const MAX_RETRY_BATCH=15;
const iso=ms=>new Date(ms).toISOString();
async function notify(env,id,now=Date.now()){
 if(!env.MAIL_API_KEY||!env.MAIL_FROM)return false;
 // Atomic claim prevents concurrent client retries and cron runs sending twice.
 const leasedUntil=iso(now+RETRY_LEASE_MS);
 const claim=await env.RFQ_DB.prepare(
   "UPDATE rfqs SET notification_attempts=notification_attempts+1, notification_claimed_until=? WHERE id=? AND notification_status IN ('pending','failed') AND notification_attempts<? AND (notification_claimed_until IS NULL OR notification_claimed_until<=?) AND (notification_next_attempt_at IS NULL OR notification_next_attempt_at<=?)"
 ).bind(leasedUntil,id,MAIL_RETRY_LIMIT,iso(now),iso(now)).run();
 if(!claim?.meta?.changes)return false;
 const record=await env.RFQ_DB.prepare('SELECT * FROM rfqs WHERE id=?').bind(id).first();
 if(!record)return false;
 const lines=(await env.RFQ_DB.prepare('SELECT * FROM rfq_lines WHERE rfq_id=? ORDER BY line_no').bind(id).all()).results||[];
 const content=[
   'New Eden RFQ '+ref(id),
   'Name: '+record.customer_name,'Company: '+record.company,'Email: '+record.email,'Phone: '+(record.phone||''),
   'Destination: '+[record.destination_country,record.destination_postal].filter(Boolean).join(' '),
   'Timeframe: '+(record.timeframe||''),'Notes: '+(record.notes||''),
   ...lines.flatMap(x=>['','Line '+x.line_no+': '+x.product_family.toUpperCase()+' / '+x.sku,'Quantity: '+x.quantity,'Options: '+x.options_json,'Notes: '+x.notes])
 ].join('\n');
 try {
   const response=await fetch('https://api.resend.com/emails',{
     method:'POST',
     headers:{
       authorization:'Bearer '+env.MAIL_API_KEY,
       'content-type':'application/json',
       'Idempotency-Key':'eden-rfq-notification-'+String(id)
     },
     body:JSON.stringify({
       from:env.MAIL_FROM,
       to:['sales@edenindustrialsystems.com'],
       reply_to:record.email,
       subject:'New '+ref(id)+' — '+record.company.replace(/[\r\n]/g,' ').slice(0,110),
       text:content
     })
   });
   if(!response.ok)throw Error('Mail provider did not accept notification.');
   await env.RFQ_DB.prepare(
     "UPDATE rfqs SET notification_status='sent', notification_claimed_until=NULL, notification_next_attempt_at=NULL WHERE id=?"
   ).bind(id).run();
   return true;
 }catch(error){
   const delay=Math.min(12*60*60*1000,Math.pow(2,record.notification_attempts)*5*60*1000);
   try {
     await env.RFQ_DB.prepare(
       "UPDATE rfqs SET notification_status='failed', notification_claimed_until=NULL, notification_next_attempt_at=? WHERE id=?"
     ).bind(iso(Date.now()+delay),id).run();
   }catch(_){ /* Keep existing lease; the scheduler can recover when it expires. */ }
   console.error('RFQ notification needs retry:',ref(id));
   return false;
 }
}
async function retryNotifications(env){
 if(!env.RFQ_DB||!env.MAIL_API_KEY||!env.MAIL_FROM)return;
 const now=iso(Date.now());
 const rows=(await env.RFQ_DB.prepare(
   "SELECT id FROM rfqs WHERE notification_status IN ('pending','failed') AND notification_attempts<? AND (notification_next_attempt_at IS NULL OR notification_next_attempt_at<=?) AND (notification_claimed_until IS NULL OR notification_claimed_until<=?) ORDER BY id LIMIT ?"
 ).bind(MAIL_RETRY_LIMIT,now,now,MAX_RETRY_BATCH).all()).results||[];
 await Promise.allSettled(rows.map(row=>notify(env,row.id)));
}
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(retryNotifications(env));},
 async fetch(request,env,ctx){
  const origin=request.headers.get('Origin')||'';
  const headers=cors(origin);
  if(request.method==='OPTIONS')return ORIGINS.has(origin)?new Response(null,{status:204,headers}):sendJson({error:'Origin not allowed.'},403);
  const url=new URL(request.url);
  if(url.pathname==='/api/stripe-invoices/webhook')return invoiceWebhook(request,env,'test');
  if(url.pathname==='/api/stripe-invoices/live/webhook')return invoiceWebhook(request,env,'live');
  if(url.pathname==='/admin'||url.pathname.startsWith('/admin/')) return handleAdmin(request,env);
  if(url.pathname==='/health'&&request.method==='GET')return sendJson({service:'eden-rfq',status:env.RFQ_ENABLED==='true'?'accepting':'staged'});
  if(url.pathname!=='/api/rfqs'||request.method!=='POST')return sendJson({error:'Not found.'},404,headers);
  if(!ORIGINS.has(origin))return sendJson({error:'Origin not allowed.'},403,headers);
  if(!env.RFQ_DB)return sendJson({error:'Quote intake is temporarily unavailable.'},503,headers);
  const len=Number(request.headers.get('content-length'));
  if(Number.isFinite(len)&&len>MAX_BYTES)return sendJson({error:'Request is too large.'},413,headers);
  if(!request.headers.get('content-type')?.toLowerCase().includes('application/json'))return sendJson({error:'JSON required.'},415,headers);
  let payload;
  try{
   const text=await request.text();if(text.length>MAX_BYTES)return sendJson({error:'Request is too large.'},413,headers);
   payload=normalize(JSON.parse(text));
  }catch(error){return sendJson({error:error.message||'Invalid request.'},400,headers);}
  const hash=await fingerprint(payload);
  // Idempotent retries must work even when a previous Turnstile token has already been consumed.
  try{
   const previous=await env.RFQ_DB.prepare('SELECT id,payload_hash,created_at FROM rfqs WHERE submission_key=?').bind(payload.key).first();
   if(previous){
    if(previous.payload_hash!==hash)return sendJson({error:'Submission identifier already used for a different request.'},409,headers);
    const n=await env.RFQ_DB.prepare('SELECT COUNT(*) AS n FROM rfq_lines WHERE rfq_id=?').bind(previous.id).first();
    if(Number(n?.n)===payload.items.length)return sendJson({reference:ref(previous.id),submittedAt:previous.created_at,lineCount:payload.items.length},200,headers);
   }
  }catch(error){return sendJson({error:'Quote intake is temporarily unavailable.'},503,headers);}
  // Fail closed unless database, bot check and verified mail provider are configured.
  if(env.RFQ_ENABLED!=='true'||!env.TURNSTILE_SECRET_KEY||!env.MAIL_API_KEY||!env.MAIL_FROM)
   return sendJson({error:'Online quote submission is not yet enabled.'},503,headers);
  const token=request.headers.get('x-turnstile-token');
  if(!token)return sendJson({error:'Complete the verification challenge.'},400,headers);
  const form=new FormData();form.set('secret',env.TURNSTILE_SECRET_KEY);form.set('response',token);
  let verified;
  try{
   const verification=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:form});
   if(!verification.ok)throw Error('Siteverify unavailable.');
   verified=await verification.json();
  }catch(error){return sendJson({error:'Verification is temporarily unavailable. Please retry.'},503,headers);}
  if(verified?.success!==true||verified.action!=='rfq_submit'||
     !['edenindustrialsystems.com','www.edenindustrialsystems.com'].includes(verified.hostname))
    return sendJson({error:'Verification failed. Please complete the challenge again.'},400,headers);
  try{
   const hash=await fingerprint(payload);
   const d=env.RFQ_DB;
   const stmts=[
    d.prepare('INSERT OR IGNORE INTO rfqs(submission_key,payload_hash,customer_name,company,email,phone,destination_country,destination_postal,timeframe,notes) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(
      payload.key,hash,payload.contact.name,payload.contact.company,payload.contact.email,payload.contact.phone,
      payload.destination.country,payload.destination.postal,payload.timeframe,payload.notes),
    ...payload.items.map((item,index)=>d.prepare(
      'INSERT OR IGNORE INTO rfq_lines(rfq_id,line_no,product_family,sku,quantity,options_json,notes) SELECT id,?,?,?,?,?,? FROM rfqs WHERE submission_key=? AND payload_hash=?'
    ).bind(index+1,item.productFamily,item.configuredSku,item.quantity,JSON.stringify(item.options),item.notes,payload.key,hash))
   ];
   await d.batch(stmts); // D1 batch executes transactionally.
   const row=await d.prepare('SELECT id,payload_hash,created_at FROM rfqs WHERE submission_key=?').bind(payload.key).first();
   if(!row||row.payload_hash!==hash)return sendJson({error:'Submission identifier already used for a different request.'},409,headers);
   const counts=await d.prepare('SELECT COUNT(*) AS n FROM rfq_lines WHERE rfq_id=?').bind(row.id).first();
   if(Number(counts?.n)!==payload.items.length)return sendJson({error:'Could not confirm all quote lines. Please retry.'},503,headers);
   if(ctx&&typeof ctx.waitUntil==='function')ctx.waitUntil(notify(env,row.id));
   return sendJson({reference:ref(row.id),submittedAt:row.created_at,lineCount:payload.items.length},201,headers);
  }catch(error){
   console.error('RFQ persistence failure');
   return sendJson({error:'Quote request could not be saved. Please retry.'},503,headers);
  }
 }
};

