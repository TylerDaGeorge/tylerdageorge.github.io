import {mkdirSync,writeFileSync} from 'node:fs';
import {renderQuotePdf} from '../rfq-worker/src/quote-pdf.js';
const out='tests/_output';
mkdirSync(out,{recursive:true});
const customer={
 company:'Example Medical Devices, Inc.',customer_name:'Jordan Purchase',
 email:'purchasing@example.test',destination_country:'United States',destination_postal:'55346'
};
const q={
 quote_number:'EIS-Q-009101',revision:0,status:'sent',issue_date:'2026-12-16',
 valid_until:'2027-01-15',lead_time:'3-4 weeks after approved PO',
 payment_terms:'50% deposit on order, balance prior to shipment',
 delivery_terms:'Freight quoted to customer dock, liftgate subject to confirmation',
 customer_note:'All dimensions in inches. Confirm final receiving requirements prior to order release.',
 freight_cents:30000,fees_cents:4500,tax_cents:5000,discount_cents:0,
 subtotal_cents:150000,total_cents:189500,is_test:0
};
const items=[{
 line_no:1,sku:'CET-ST-SST-72Wx30Dx30H',
 description:'Clean Environment Table - Type 304 brushed stainless, removable legs and adjustable levelers',
 quantity:1,unit_price_cents:150000
}];
writeFileSync(out+'/standard-quote.pdf',renderQuotePdf(q,items,customer));
writeFileSync(out+'/test-quote.pdf',renderQuotePdf({...q,status:'draft',is_test:1},items,customer));
const many=Array.from({length:22},(_,i)=>({
 line_no:i+1,sku:'CET-ST-SST-'+(48+i)+'Wx30Dx30H',
 description:'Custom Clean Environment Table with a detailed specification requiring wrapped line descriptions and a clean stainless work surface. Item '+(i+1),
 quantity:2,unit_price_cents:125000
}));
writeFileSync(out+'/multi-page-quote.pdf',renderQuotePdf({...q,status:'sent',is_test:0,total_cents:22*2*125000+39500,subtotal_cents:22*2*125000},many,customer));
console.log('Generated three representative quote PDFs in',out);
