// Node 24+ synthetic QuickPay document integration. No provider calls and no production DB.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes, createRequire } from "node:module";
const require=createRequire(import.meta.url);
const {jsPDF}=require("jspdf"), autoTable=require("jspdf-autotable").default;
let invoiceResult={ok:false,receiptOnly:true},invoiceCalls=0,sendFailure=false,sends=[];
const createInvoice=async()=>{invoiceCalls++;return invoiceResult};
class Resend{emails={send:async(msg,opts)=>{sends.push({msg,opts});return sendFailure?{error:{message:"synthetic"}}:{data:{id:"fake-message"}}}}}
const moneyPaise=v=>{const x=String(v);return /^\d+(?:\.\d{1,2})?$/.test(x)&&Number(x)>=10&&Number(x)<=100000?Math.round(Number(x)*100):null};
const PAY_ORIGIN="https://pay.scholarvault.in",SAVED_QUICKPAY_CHANNEL="Federal Bank Omniware (saved link)";
const code=readFileSync(new URL("../worker/quickpay-documents.ts",import.meta.url),"utf8").replace(/^import.*;\r?\n/gm,"").replace(/^export /gm,"");
const f=new Function("jsPDF","autoTable","Resend","createInvoice","moneyPaise","PAY_ORIGIN","SAVED_QUICKPAY_CHANNEL",stripTypeScriptTypes(code)+"\nreturn {ensureQuickPayDocument,getQuickPayDocumentDownload,verifiedQuickPayDocumentSource};");
const {ensureQuickPayDocument:ensure,getQuickPayDocumentDownload:download,verifiedQuickPayDocumentSource:valid}=f(jsPDF,autoTable,Resend,createInvoice,moneyPaise,PAY_ORIGIN,SAVED_QUICKPAY_CHANNEL);
const now=new Date().toISOString();
const tx={id:"b0c0b890-2fad-43c4-a0a4-567222d5a121",link_id:"SVL-ABC123",order_id:"SV-QP-ABCDEFGH",amount:123.45,payer_name:"Test Person",payer_email:"test@example.invalid",payer_phone:"9876543210",purpose:"Synthetic payment",channel:SAVED_QUICKPAY_CHANNEL,status:"confirmed",gateway_reference:"BANK123",utr:"BANK123",bank_result:{state:"confirmed",code:"0",at:now}};
const link={id:tx.link_id,order_id:tx.order_id,status:"paid",amount:tx.amount,utr:tx.utr,paid_at:now,invoice_policy:{mode:"receipt_only"}};
const matches=(r,fs)=>fs.every(([k,v,op])=>op==="lte"?r[k]<=v:r[k]===v);
function mock(t=tx,l=link){
 const tables={quickpay_transactions:[structuredClone(t)],quickpay_links:[structuredClone(l)],quickpay_documents:[]};
 function from(table){
  let mode="select",filters=[],data=null;
  const q={select(){return q},eq(k,v){filters.push([k,v]);return q},lte(k,v){filters.push([k,v,"lte"]);return q},update(x){mode="update";data=x;return q},insert(x){mode="insert";data=x;return q},
   then(resolve,reject){try{return resolve(run())}catch(e){return reject(e)}},
   maybeSingle(){return Promise.resolve(run(true))}};
  function run(single=false){let rows=tables[table].filter(r=>matches(r,filters));if(mode==="insert"){if(tables[table].some(r=>r.transaction_id===data.transaction_id))return {data:null,error:{code:"23505"}};tables[table].push(structuredClone(data));return{data:null,error:null};} if(mode==="update"){for(const r of rows)Object.assign(r,structuredClone(data));}return{data:structuredClone(single?rows[0]||null:rows),error:null}}
  return q;
 }
 return {tables,from};
}
const env={RESEND_API_KEY:"fake-test"};
assert.equal(valid(tx,link),true);
for(const [t,l] of [[{...tx,status:"pending"},link],[{...tx,bank_result:null},link],[{...tx,bank_result:{...tx.bank_result,state:"failed"}},link],[{...tx,utr:"bad"},link],[tx,{...link,amount:12}],[tx,{...link,order_id:"bad"}]])assert.equal(valid(t,l),false);
const db=mock();sendFailure=true;
assert.equal(await ensure(db,tx.order_id,env),true);
assert.equal(db.tables.quickpay_documents.length,1);
const doc=db.tables.quickpay_documents[0];
assert.equal(doc.kind,"payment_receipt");assert.equal(doc.invoice_id,null);assert.equal(doc.delivery_status,"failed");assert.equal(invoiceCalls,0);
assert.equal(doc.download_token.length,64);assert.equal(sends.length,1);
sendFailure=false;
await Promise.all([ensure(db,tx.order_id,env),ensure(db,tx.order_id,env)]);
assert.equal(db.tables.quickpay_documents.length,1);assert.equal(doc.delivery_status,"sent");assert.equal(sends.length,2);
assert.deepEqual(sends[0],sends[1]);assert.ok(sends[1].msg.text.includes("/receipt#t="));assert.ok(!sends[1].msg.text.includes("/receipt?t="));assert.ok(sends[1].msg.attachments[0].content.startsWith("JVBERi"));
assert.equal(await ensure(db,tx.order_id,env),true);assert.equal(sends.length,2);
assert.equal((await download(db,tx.link_id,"0".repeat(64))).status,404);
assert.equal((await download(db,"SVL-FOO001",doc.download_token)).status,404);
const response=await download(db,tx.link_id,doc.download_token);
assert.equal(response.status,200);assert.equal(response.headers.get("Content-Type"),"application/pdf");
assert.equal(response.headers.get("Referrer-Policy"),"no-referrer");
assert.equal((await response.text()).slice(0,5),"%PDF-");
const expires=doc.token_expires_at;doc.token_expires_at="2020-01-01T00:00:00Z";
assert.equal((await download(db,tx.link_id,doc.download_token)).status,404);doc.token_expires_at=expires;
db.tables.quickpay_transactions[0].utr="tampered";
assert.equal((await download(db,tx.link_id,doc.download_token)).status,404);
const bad=mock({...tx,status:"pending"});assert.equal(await ensure(bad,tx.order_id,env),false);assert.equal(bad.tables.quickpay_documents.length,0);
const missing=mock(tx,{...link,invoice_policy:{mode:"tax_invoice_inclusive"}});invoiceCalls=0;
assert.equal(await ensure(missing,tx.order_id,env),true);assert.equal(invoiceCalls,1);assert.equal(missing.tables.quickpay_documents[0].kind,"payment_receipt");
invoiceResult={ok:false,error:"synthetic DB error"};const transient=mock(tx,{...link,invoice_policy:{mode:"tax_invoice_inclusive"}});
assert.equal(await ensure(transient,tx.order_id,env),false);assert.equal(transient.tables.quickpay_documents.length,0);
invoiceResult={ok:true,invoice:{id:"invoice-id",number:"INV-0001",status:"paid",currency:"INR",total:123.45,subtotal:104.62,taxAmount:18.83,taxRate:18,taxMode:"cgst_sgst",cgstAmount:9.42,sgstAmount:9.41,payerName:"Test Person",payerEmail:tx.payer_email,lineItems:[{label:"Synthetic payment",qty:1,rate:104.62}],supplierSnapshot:{name:"Synthetic supplier",gstin:"TESTGSTIN",address:"Synthetic address",state:"Tamil Nadu"},placeOfSupply:"Tamil Nadu",sacCode:"123456"}};
const taxable=mock(tx,{...link,invoice_policy:{mode:"tax_invoice_inclusive"}});invoiceCalls=0;
assert.equal(await ensure(taxable,tx.order_id,env),true);assert.equal(await ensure(taxable,tx.order_id,env),true);
assert.equal(invoiceCalls,1);assert.equal(taxable.tables.quickpay_documents.length,1);assert.equal(taxable.tables.quickpay_documents[0].invoice_id,"invoice-id");assert.equal(taxable.tables.quickpay_documents[0].kind,"tax_invoice");
console.log("QuickPay documents: verified source, failed delivery/retry & duplicate, secure download, tampering, empty tax config, DB error, invoice linkage fixtures passed");
