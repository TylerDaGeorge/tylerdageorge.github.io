/* Small self-contained, no-external-font PDF quote renderer for Workers.
 * Returns Uint8Array. Uses standard PDF Helvetica to stay portable.
 */
const ascii = v => String(v ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g,'?');
const esc = v => ascii(v).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
const price = n => '$' + (Number(n||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export function renderQuotePdf(q, lines, customer) {
  const pages=[];
  let commands=[],y=0;
  const line=(str,x=45,font=10,color='0.16 0.23 0.19')=>{
    commands.push(color+' rg BT /F1 '+font+' Tf 1 0 0 1 '+x+' '+y+' Tm ('+esc(str)+') Tj ET');
  };
  const start=()=>{
    commands=[];
    commands.push('0.09 0.24 0.19 rg 0 734 612 58 re f');
    y=755;line('EDEN INDUSTRIAL SYSTEMS',45,17,'1 1 1');
    y=738;line('STAINLESS WORKSTATIONS  |  CONTROLLED ENVIRONMENTS',45,8,'0.90 0.95 0.91');
    y=711;
    line(q.quote_number+'  /  REV '+String.fromCharCode(65+Math.min(q.revision,25)),45,14);
    if(q.status==='draft'){y=711;line('DRAFT - NOT ISSUED',426,9,'0.72 0.14 0.14');}
    y=693;line('Date: '+(q.issue_date||new Date().toISOString().slice(0,10))+'    Valid until: '+(q.valid_until||'Per confirmation'),45,9);
    y=679;line('Customer: '+customer.company,45,10);
    y=665;line('Attention: '+customer.customer_name+'    Email: '+customer.email,45,9);
    y=648;line('Ship to: '+[customer.destination_country,customer.destination_postal].filter(Boolean).join(' '),45,9);
    y=630;commands.push('0.76 0.84 0.78 RG 45 626 m 567 626 l S');
    y=609;line('Item / SKU',45,10);line('Qty',379,10);line('Unit',440,10);line('Ext.',520,10);
    y=599;commands.push('0.76 0.84 0.78 RG 45 594 m 567 594 l S');
    y=578;
    const workY=y;y=45;line('sales@edenindustrialsystems.com  |  edenindustrialsystems.com',45,8,'0.35 0.43 0.36');
    y=31;line('Quote for review only. No order is accepted until written confirmation.',45,7,'0.40 0.46 0.41');y=workY;
  };
  const commit=()=>{pages.push(commands.join('\n'));start()};
  const wrap=(txt,max)=>{
    const words=ascii(txt).split(/\s+/);const result=[];let current='';
    for(const word of words){if((current+' '+word).length>max&&current){result.push(current);current='';}current+=(current?' ':'')+word;}
    if(current)result.push(current);return result.length?result:[''];
  };
  start();
  let subtotal=0;
  for(let i=0;i<lines.length;i++){
    const item=lines[i],ext=item.quantity*item.unit_price_cents;subtotal+=ext;
    const desc=wrap((i+1)+'. '+item.description,55);
    const sku=wrap(item.sku,55);
    const height=Math.max(38,desc.length*13+sku.length*12+10);
    if(y-height<135)commit();
    const top=y;
    for(const t of desc){line(t,45,9);y-=13;}
    for(const t of sku){line(t,45,8,'0.35 0.40 0.37');y-=12;}
    const current=y;y=top;
    line(String(item.quantity),379,9);line(price(item.unit_price_cents),440,9);line(price(ext),520,9);
    y=current-8;
    commands.push('0.88 0.91 0.89 RG 45 '+y+' m 567 '+y+' l S');y-=17;
  }
  if(y<290)commit();
  const total=Number(q.total_cents),rows=[
    ['Equipment subtotal',price(subtotal)],
    ['Freight',price(q.freight_cents)],
    ['Other fees',price(q.fees_cents)],
    ['Tax (if applicable)',price(q.tax_cents)],
    ['Discount','-'+price(q.discount_cents)],
    ['TOTAL',price(total)]
  ];
  for(const [name,value] of rows){line(name,355,name==='TOTAL'?11:9);line(value,482,name==='TOTAL'?11:9);y-=19;}
  y-=12;
  for(const [name,value] of [['Lead time',q.lead_time],['Payment terms',q.payment_terms],['Delivery',q.delivery_terms],['Notes',q.customer_note]]){
    if(!value)continue;
    for(const t of wrap(name+': '+value,92)){
      if(y<90)commit();line(t,45,8);y-=12;
    }
  }
  pages.push(commands.join('\n'));
  const objects=[null];
  const add=v=>(objects.push(v),objects.length-1);
  const catalog=add('<< /Type /Catalog /Pages 2 0 R >>');
  const pagesRef=add('');
  const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids=[];
  pages.forEach((contents,index)=>{
    const stream=add('<< /Length '+new TextEncoder().encode(contents).length+' >>\nstream\n'+contents+'\nendstream');
    const page=add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 '+font+' 0 R >> >> /Contents '+stream+' 0 R >>');
    kids.push(page+' 0 R');
  });
  objects[pagesRef]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>';
  let data='%PDF-1.4\n';const offsets=[0];const encoder=new TextEncoder();
  for(let i=1;i<objects.length;i++){
    offsets.push(encoder.encode(data).length);
    data+=i+' 0 obj\n'+objects[i]+'\nendobj\n';
  }
  const xref=encoder.encode(data).length;
  data+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(let i=1;i<objects.length;i++)data+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  data+='trailer\n<< /Size '+objects.length+' /Root '+catalog+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return encoder.encode(data);
}
export function pdfBase64(bytes){
  let output='';
  for(let i=0;i<bytes.length;i+=4096)output+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(output);
}
