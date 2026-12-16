/* Eden's self-contained quotation PDF for the Cloudflare Workers runtime.
 * US Letter, paginated tables, standard PDF Helvetica / Helvetica-Bold fonts.
 * Escaped printable ASCII is intentional: the Worker needs no font assets.
 */
const safe = value => String(value ?? '').normalize('NFKD')
  .replace(/[\u2013\u2014]/g,'-').replace(/\u2022/g,'*').replace(/[^\x20-\x7e]/g,'?');
const escapePdf = value => safe(value).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
const cash = cents => '$'+(Number(cents||0)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const COLORS={
  forest:'0.075 0.22 0.16', green:'0.14 0.38 0.26', muted:'0.37 0.44 0.39',
  pale:'0.92 0.96 0.93', line:'0.82 0.87 0.83', white:'1 1 1',
  ink:'0.13 0.20 0.16', red:'0.68 0.17 0.15', cream:'0.99 0.97 0.91'
};
const cleanNum=n=>String(Number(n.toFixed(2)));
function approximateWidth(text,size,bold=false){
  let width=0;
  for(const c of safe(text)){
    if('il.,:;!|'.includes(c))width+=.25;
    else if('mwMW@'.includes(c))width+=.83;
    else if('ABCDEFGHJKLMNOPQRSTUVWXYZ0123456789'.includes(c))width+=.62;
    else if(c===' ')width+=.28;
    else width+=bold?.56:.51;
  }
  return width*size;
}
function wrap(text,maxWidth,size=9,bold=false){
  const result=[],words=safe(text).split(/\s+/).filter(Boolean);
  let line='';
  const pushWord=word=>{
    while(approximateWidth(word,size,bold)>maxWidth && word.length>1){
      let cut=1;
      while(cut<word.length && approximateWidth(word.slice(0,cut+1),size,bold)<=maxWidth)cut++;
      const first=word.slice(0,cut);word=word.slice(cut);
      if(line){result.push(line);line='';}
      result.push(first);
    }
    return word;
  };
  for(let word of words){
    word=pushWord(word);
    const next=line?line+' '+word:word;
    if(line&&approximateWidth(next,size,bold)>maxWidth){result.push(line);line=word;}
    else line=next;
  }
  if(line)result.push(line);
  return result.length?result:[''];
}
function pdfObjectStream(contents){
  return '<< /Length '+new TextEncoder().encode(contents).length+' >>\nstream\n'+contents+'\nendstream';
}
export function renderQuotePdf(q,items,customer=q){
  if(!q||!Array.isArray(items))throw Error('Invalid quote document input');
  const isTest=Number(q.is_test)===1;
  const isDraft=q.status==='draft';
  const ref=safe(q.quote_number||'EIS QUOTATION');
  const rev=String.fromCharCode(65+Math.min(Number(q.revision)||0,25));
  const pages=[];
  let p=[],y=0,pageKind='items';
  function rect(x,bottom,w,h,fill,stroke){
    if(fill)p.push(fill+' rg');
    if(stroke)p.push(stroke+' RG 0.7 w');
    p.push(cleanNum(x)+' '+cleanNum(bottom)+' '+cleanNum(w)+' '+cleanNum(h)+' re '+(fill&&stroke?'B':fill?'f':'S'));
  }
  function rule(x1,yy,x2,color=COLORS.line,width=.6){p.push(color+' RG '+width+' w '+x1+' '+cleanNum(yy)+' m '+x2+' '+cleanNum(yy)+' l S');}
  function text(s,x,yy,size=9,color=COLORS.ink,bold=false){
    p.push(color+' rg BT /'+(bold?'FB':'FR')+' '+size+' Tf 1 0 0 1 '+cleanNum(x)+' '+cleanNum(yy)+' Tm ('+escapePdf(s)+') Tj ET');
  }
  function right(s,x,yy,size=9,color=COLORS.ink,bold=false){
    text(s,x-approximateWidth(s,size,bold),yy,size,color,bold);
  }
  function lineBlock(s,x,yy,width,size=9,color=COLORS.ink,bold=false,leading=13){
    const lines=wrap(s,width,size,bold);
    for(const part of lines){text(part,x,yy,size,color,bold);yy-=leading;}
    return yy;
  }
  function header(continued=false,termsPage=false){
    p=[];
    rect(0,704,612,88,COLORS.forest);
    rect(0,699,612,5,COLORS.green);
    text('EDEN',45,747,29,COLORS.white,true);
    text('INDUSTRIAL SYSTEMS',162,748,11,COLORS.white,true);
    text('CLEAN ENVIRONMENT EQUIPMENT',164,729,8,'0.82 0.91 0.84');
    right('edenindustrialsystems.com',566,716,8,COLORS.white);
    rect(45,639,522,45,COLORS.pale);
    text(termsPage?'TERMS / ACCEPTANCE':'QUOTATION',55,664,8,COLORS.green,true);
    text(ref+'  /  REV '+rev,55,647,15,COLORS.forest,true);
    if(isTest){rect(414,656,143,19,COLORS.cream);right('TEST - DO NOT ORDER',547,661,8,COLORS.red,true);if(isDraft)right('DRAFT - NOT ISSUED',548,628,8,COLORS.red,true);}
    else if(isDraft)right('DRAFT - NOT ISSUED',552,662,8,COLORS.red,true);
    if(termsPage){
      text('QUOTATION DETAILS - CONTINUED',48,608,10,COLORS.forest,true);
      y=580;pageKind='terms';return;
    }
    text('CUSTOMER',48,614,8,COLORS.green,true);
    text('QUOTATION DETAILS',364,614,8,COLORS.green,true);
    let leftY=595;
    leftY=lineBlock(customer.company||'',48,leftY,293,10,COLORS.ink,true,13);
    leftY=lineBlock(customer.customer_name||'',48,leftY-1,293,8,COLORS.muted,false,12);
    leftY=lineBlock(customer.email||'',48,leftY,293,8,COLORS.muted,false,12);
    const country=[customer.destination_country,customer.destination_postal].filter(Boolean).join(' ');
    if(country)leftY=lineBlock('Destination: '+country,48,leftY-1,293,8,COLORS.muted,false,12);
    text('Issue date',364,595,8,COLORS.muted);
    text(q.issue_date||new Date().toISOString().slice(0,10),475,595,9,COLORS.ink,true);
    text('Valid through',364,576,8,COLORS.muted);
    text(q.valid_until||'To be confirmed',475,576,9,COLORS.ink,true);
    text('Reference',364,557,8,COLORS.muted);
    text(ref,475,557,9,COLORS.ink,true);
    if(continued)text('CONTINUED',48,525,8,COLORS.muted,true);
    const tableTop=Math.min(512,leftY-14);
    text('ITEM / DESCRIPTION',54,tableTop+2,8,COLORS.forest,true);
    text('QTY',378,tableTop+2,8,COLORS.forest,true);
    right('UNIT',478,tableTop+2,8,COLORS.forest,true);
    right('AMOUNT',559,tableTop+2,8,COLORS.forest,true);
    rule(45,tableTop-9,567,COLORS.green,1);
    y=tableTop-31;pageKind='items';
  }
  function finishPage(){pages.push(p.join('\n'));}
  function nextPage(terms=false){finishPage();header(!terms,terms);}
  header(false,false);
  let subtotal=0;
  for(let i=0;i<items.length;i++){
    const item=items[i];
    const ext=item.quantity*item.unit_price_cents;
    subtotal+=ext;
    const description=wrap((i+1)+'. '+(item.description||item.sku),305,9,true);
    const sku=wrap(item.sku||'',305,8);
    const height=Math.max(49,description.length*12+sku.length*11+12);
    if(y-height<205)nextPage(false);
    const start=y;
    if(i%2===1)rect(45,y-height+7,522,height+5,'0.975 0.985 0.975');
    for(const part of description){text(part,54,y,9,COLORS.ink,true);y-=12;}
    for(const part of sku){text(part,54,y-1,8,COLORS.muted);y-=11;}
    text(String(item.quantity),379,start,9,COLORS.ink);
    right(cash(item.unit_price_cents),479,start,9,COLORS.ink);
    right(cash(ext),559,start,9,COLORS.ink,true);
    y=start-height;
    rule(45,y+14,567);
  }
  // Pricing and terms form one logical block. Start another page if it will crowd the footer.
  const rows=[
    ['Equipment subtotal',subtotal],
    ['Freight',q.freight_cents||0],
    ['Other fees',q.fees_cents||0],
    ['Tax',q.tax_cents||0]
  ];
  if(Number(q.discount_cents)>0)rows.push(['Discount',-Number(q.discount_cents)]);
  const summaryHeight=(rows.length+1)*23+18;
  if(y-summaryHeight<196)nextPage(true);
  let sy=y-23;
  text('PRICING SUMMARY',350,sy,9,COLORS.green,true);
  sy-=18;
  for(const [label,value] of rows){
    text(label,350,sy,9,COLORS.muted);
    right((value<0?'-':'')+cash(Math.abs(value)),557,sy,9,COLORS.ink);
    sy-=23;
  }
  rect(342,sy-9,224,33,COLORS.pale);
  text('TOTAL (USD)',350,sy+2,10,COLORS.forest,true);
  right(cash(q.total_cents),556,sy+2,12,COLORS.forest,true);
  const terms=[
    ['Lead time',q.lead_time],
    ['Payment terms',q.payment_terms],
    ['Delivery terms',q.delivery_terms],
    ['Additional notes',q.customer_note]
  ].filter(x=>x[1]);
  let ty=y-23;
  text('TERMS & DETAILS',48,ty,9,COLORS.green,true);ty-=20;
  for(const [label,value] of terms){
    if(ty<115){nextPage(true);ty=y-5;}
    text(label.toUpperCase(),48,ty,7,COLORS.muted,true);ty-=13;
    for(const part of wrap(value,278,8)){
      if(ty<114){nextPage(true);ty=y-5;}
      text(part,48,ty,8,COLORS.ink);ty-=12;
    }
    ty-=8;
  }
  const acceptanceTop=Math.min(ty,sy-55);
  if(acceptanceTop<142){nextPage(true);ty=y-12;}
  else ty=acceptanceTop;
  rect(45,ty-53,522,58,COLORS.pale);
  text(isTest?'TEST QUOTATION - NOT VALID FOR PURCHASE':'ACCEPTANCE / NEXT STEPS',55,ty-12,9,isTest?COLORS.red:COLORS.forest,true);
  text(isTest?'For internal workflow testing only. No real order is authorized.':
    'To accept, reply with written confirmation or a purchase order.',55,ty-28,8,COLORS.ink);
  text('Send questions and purchase orders to sales@edenindustrialsystems.com.',55,ty-42,8,COLORS.muted);
  finishPage();

  const streams=pages.map((body,index)=>{
    const n=index+1;
    const last=pages.length;
    const footer=[
      COLORS.line+' RG 0.7 w 45 64 m 567 64 l S',
      COLORS.muted+' rg BT /FR 8 Tf 1 0 0 1 46 49 Tm (sales@edenindustrialsystems.com) Tj ET',
      COLORS.muted+' rg BT /FR 8 Tf 1 0 0 1 46 35 Tm (Quotation only - no order is placed until separately confirmed.) Tj ET',
      COLORS.muted+' rg BT /FR 8 Tf 1 0 0 1 518 49 Tm (Page '+n+' of '+last+') Tj ET'
    ];
    if(isTest)footer.push(COLORS.red+' rg BT /FB 8 Tf 1 0 0 1 442 35 Tm (TEST RECORD) Tj ET');
    return body+'\n'+footer.join('\n');
  });
  const objects=[null],add=obj=>(objects.push(obj),objects.length-1);
  const catalog=add('<< /Type /Catalog /Pages 2 0 R >>');
  const pagesRef=add('');
  const regular=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const kids=[];
  for(const stream of streams){
    const contentRef=add(pdfObjectStream(stream));
    const pageRef=add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /FR '+regular+' 0 R /FB '+bold+' 0 R >> >> /Contents '+contentRef+' 0 R >>');
    kids.push(pageRef+' 0 R');
  }
  objects[pagesRef]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>';
  const encoder=new TextEncoder();
  let pdf='%PDF-1.4\n';const offsets=[0];
  for(let i=1;i<objects.length;i++){
    offsets.push(encoder.encode(pdf).length);
    pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';
  }
  const xref=encoder.encode(pdf).length;
  pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(let i=1;i<objects.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size '+objects.length+' /Root '+catalog+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return encoder.encode(pdf);
}
export function pdfBase64(bytes){
  let output='';
  for(let i=0;i<bytes.length;i+=4096)output+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(output);
}
