import type { SupabaseClient } from "@supabase/supabase-js";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { Resend } from "./prod/shim/resend";
import { createInvoice, type Invoice } from "./quickpay";
import { moneyPaise, PAY_ORIGIN, SAVED_QUICKPAY_CHANNEL } from "./quickpay-saved";

type Env = { RESEND_API_KEY?: string };
type Row = Record<string, any>;
type Snapshot = {
  code:string; order:string; reference:string; purpose:string; paidAt:string; amount:number;
  name:string; email:string; phone:string; invoice:Invoice|null;
};
const DOCUMENTS="quickpay_documents";
const TOKEN=/^[a-f0-9]{64}$/;
const CODE=/^SVL-[A-Z0-9]{6}$/;
const ORDER=/^SV-QP-[A-Z0-9-]{8,24}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY=86400000;
const MAX_ATTEMPTS=5;
const safe=(x:unknown,max=500)=>typeof x==="string"?x.trim().replace(/[\x00-\x1f\x7f]/g," ").slice(0,max):"";
const date=(x:string)=>new Date(x).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
const inr=(n:number)=>"INR "+n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

export function verifiedQuickPayDocumentSource(tx:Row,link:Row|null) {
  const amount=moneyPaise(tx.amount);
  const stamp=Date.parse(tx.bank_result?.at||"");
  return !!link && tx.channel===SAVED_QUICKPAY_CHANNEL && tx.status==="confirmed" &&
    tx.bank_result?.state==="confirmed" && Number.isFinite(stamp) &&
    CODE.test(tx.link_id||"") && ORDER.test(tx.order_id||"") && link.id===tx.link_id &&
    link.status==="paid" && link.order_id===tx.order_id && typeof tx.gateway_reference==="string" &&
    !!tx.gateway_reference.trim() && tx.utr===tx.gateway_reference && link.utr===tx.gateway_reference &&
    amount!==null && moneyPaise(link.amount)===amount && !!safe(tx.payer_name,100) &&
    EMAIL.test(safe(tx.payer_email,100)) && Number.isFinite(Date.parse(link.paid_at||""));
}

function snapshotMatches(s:Snapshot,tx:Row,link:Row) {
  return s.code===link.id && s.order===tx.order_id && s.reference===tx.gateway_reference &&
    moneyPaise(s.amount)===moneyPaise(tx.amount) && s.email===safe(tx.payer_email,100).toLowerCase();
}

const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const validToken=(doc:Row,token:string,now=Date.now())=>TOKEN.test(token)&&doc.download_token===token&&Date.parse(doc.token_expires_at)>now;

function pdf(doc:Row):Uint8Array {
  const s=doc.snapshot as Snapshot;
  const inv=s.invoice;
  const out=new jsPDF({unit:"mm",format:"a4",orientation:"portrait"});
  // Stable metadata: a retried Resend request has the exact same PDF bytes.
  out.setFileId(String(doc.id).replaceAll("-","").toUpperCase());
  out.setCreationDate(new Date(doc.created_at));
  const ink=[31,36,48] as const, muted=[107,106,102] as const;
  const text=(value:string,x:number,y:number,size=9,bold=false,align:"left"|"right"="left")=>{
    out.setFont("helvetica",bold?"bold":"normal");out.setFontSize(size);out.setTextColor(...ink);out.text(value,x,y,{align});
  };
  const wrap=(value:string,x:number,y:number,width:number,size=9)=>{
    out.setFont("helvetica","normal");out.setFontSize(size);out.setTextColor(...muted);
    const lines=out.splitTextToSize(value,width) as string[];out.text(lines,x,y);return y+lines.length*size*0.40;
  };
  const divide=(y:number)=>{out.setDrawColor(205,203,197);out.setLineWidth(0.25);out.line(16,y,194,y);};
  const supplier=inv?.supplierSnapshot;
  text(supplier?.name.toUpperCase()||"SCHOLARVAULT",16,19,13,true);
  text(inv?"TAX INVOICE":"PAYMENT RECEIPT",194,19,11,true,"right");
  text(doc.receipt_number,194,25,10,true,"right");
  let left=wrap(inv?"Conference services":"Official payment portal",16,24,106,8);
  if(supplier?.gstin)left=wrap("GSTIN "+supplier.gstin+(supplier.state?" | "+supplier.state:""),16,left,106,8);
  if(supplier?.address)left=wrap(supplier.address,16,left,106,8);
  if(supplier?.email||supplier?.phone)left=wrap([supplier.email,supplier.phone].filter(Boolean).join(" | "),16,left,106,8);
  text("Original for recipient",194,30,8,false,"right");
  let y=Math.max(left+5,36);divide(y);y+=7;
  text(inv?"BILLED TO":"PAYER",16,y,8,true);text("PAYMENT CONFIRMED",194,y,9,true,"right");y+=6;
  text(inv?.payerName||s.name,16,y,11,true);text("Paid: "+date(s.paidAt),194,y,9,false,"right");y+=5;
  if(inv?.contactPerson)y=wrap("Attn: "+inv.contactPerson,16,y,100,9);
  if(inv?.payerAddress)y=wrap(inv.payerAddress,16,y,100,9);
  if(inv?.payerGstin)y=wrap("GSTIN "+inv.payerGstin,16,y,100,9);
  y=wrap(inv?.payerEmail||s.email,16,y,100,9);
  y=wrap(inv?.payerPhone||s.phone,16,y,100,9);
  if(inv){
    y=wrap("Place of supply: "+(inv.placeOfSupply||inv.placeOfSupplyCode||"")+" | SAC: "+(inv.sacCode||"")+" | Reverse charge: "+(inv.reverseCharge?"Yes":"No"),16,y+4,178,8);
  }
  const items=inv?.lineItems;
  autoTable(out,{startY:y+4,margin:{left:16,right:16},theme:"plain",
    head:[inv?["Item","Qty","Rate","Amount"]:["Payment description","Amount"]],
    body:items?items.map(l=>[l.label,String(l.qty),inr(l.rate),inr(l.qty*l.rate)]):[[s.purpose,inr(s.amount)]],
    headStyles:{textColor:[107,106,102],fontSize:9,fillColor:[244,241,234]},
    bodyStyles:{fontSize:9,textColor:[31,36,48],lineColor:[205,203,197],lineWidth:0.15},
    columnStyles:inv?{1:{halign:"right"},2:{halign:"right"},3:{halign:"right"}}:{1:{halign:"right"}}});
  y=(out as any).lastAutoTable.finalY+8;
  const total=(label:string,n:number,bold=false)=>{text(label,113,y,10,bold);text(inr(n),194,y,10,bold,"right");y+=5;};
  if(inv){
    total("Subtotal",inv.subtotal);
    if(inv.taxMode==="cgst_sgst"){total("CGST "+(inv.taxRate/2)+"%",inv.cgstAmount);total("SGST "+(inv.taxRate/2)+"%",inv.sgstAmount);}
    else if(inv.taxMode==="igst")total("IGST "+inv.taxRate+"%",inv.igstAmount);
    else total("Tax",inv.taxAmount);
  }
  divide(y-2);total("Total paid",s.amount,true);y+=6;
  y=wrap("Payment reference: "+s.code+" | Order: "+s.order,16,y,178,9);
  y=wrap("Bank reference: "+s.reference,16,y,178,9);
  y=wrap("Federal Bank secure payment gateway",16,y,178,9);
  if(inv){
    for(const t of [inv.notes,inv.terms&&"Terms: "+inv.terms,inv.refundPolicy&&"Refunds: "+inv.refundPolicy,inv.jurisdiction&&"Subject to "+inv.jurisdiction+" jurisdiction."]){if(t){if(y>240){out.addPage();y=19;}y=wrap(t,16,y+4,178,8);}}
    if(inv.signatureSnapshot && /^data:image\/(?:png|jpeg);base64,/.test(inv.signatureSnapshot)){
      if(y>245){out.addPage();y=19;}
      out.addImage(inv.signatureSnapshot,inv.signatureSnapshot.startsWith("data:image/png")?"PNG":"JPEG",146,y+4,48,12);y+=20;
    }
    if(inv.signatoryName)text(inv.signatoryName,194,y+5,8,false,"right");
  }
  if(y>260){out.addPage();y=19;}
  y=Math.max(y+10,260);divide(y);wrap(inv?"Computer-generated tax invoice.":"This receipt records a confirmed payment. It is not a tax invoice and does not establish GST input tax credit.",16,y+6,178,8);
  return new Uint8Array(out.output("arraybuffer"));
}

async function sourceByOrder(db:SupabaseClient,order:string) {
  if(!ORDER.test(order))return null;
  const {data:tx,error}=await db.from("quickpay_transactions").select("id,order_id,link_id,amount,payer_name,payer_email,payer_phone,purpose,channel,status,gateway_reference,utr,bank_result").eq("order_id",order).maybeSingle();
  if(error||!tx)return null;
  const {data:link,error:le}=await db.from("quickpay_links").select("id,order_id,status,amount,utr,paid_at,invoice_policy").eq("id",tx.link_id).maybeSingle();
  return !le&&link&&verifiedQuickPayDocumentSource(tx,link)?{tx,link}:null;
}

async function deliver(db:SupabaseClient,doc:Row,env:Env) {
  if(!env.RESEND_API_KEY?.trim() || !["pending","failed","sending"].includes(doc.delivery_status))return false;
  const now=Date.now(), attempts=Number(doc.attempts);
  // Resend idempotency keys last 24h. Never automatically resend outside that window.
  if(!Number.isSafeInteger(attempts)||attempts>=MAX_ATTEMPTS||Date.parse(doc.created_at)+23*3600000<=now)return false;
  if(doc.delivery_status==="sending" && Date.parse(doc.lease_until||"")>now)return false;
  const lease=new Date(now+5*60_000).toISOString();
  let claim=db.from(DOCUMENTS).update({delivery_status:"sending",attempts:attempts+1,lease_until:lease,last_error:null})
    .eq("id",doc.id).eq("attempts",attempts).eq("delivery_status",doc.delivery_status);
  if(doc.delivery_status==="sending")claim=claim.lte("lease_until",new Date(now).toISOString());
  const claimed=await claim.select("id").maybeSingle();
  if(claimed.error||!claimed.data)return false;
  try {
    const s=doc.snapshot as Snapshot;
    const source=await sourceByOrder(db,s.order);
    if(!source||!snapshotMatches(s,source.tx,source.link)||!validToken(doc,doc.download_token))throw new Error("verification");
    const bytes=pdf(doc);
    let encoded="";for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const kind=doc.kind==="tax_invoice"?"tax invoice":"payment receipt";
    const download=PAY_ORIGIN+"/q/"+s.code+"/receipt#t="+doc.download_token;
    const result=await new Resend(env.RESEND_API_KEY).emails.send({
      from:"ScholarVault <hello@scholarvault.in>",to:[s.email],
      subject:"Payment confirmed | "+s.code,
      text:"Dear "+s.name+",\n\nWe have confirmed your payment of "+inr(s.amount)+" for "+s.purpose+". Your "+kind+" is attached.\n\nPayment reference: "+s.code+"\nBank reference: "+s.reference+"\nSecure download: "+download+"\n\nRegards,\nScholarVault",
      attachments:[{filename:doc.receipt_number+".pdf",content:btoa(encoded)}]
    },{idempotencyKey:"quickpay-document-"+doc.id});
    if(result.error||!result.data?.id)throw new Error("delivery");
    const saved=await db.from(DOCUMENTS).update({delivery_status:"sent",provider_message_id:result.data.id,sent_at:new Date().toISOString(),lease_until:null,last_error:null})
      .eq("id",doc.id).eq("attempts",attempts+1).eq("lease_until",lease);
    return !saved.error;
  } catch {
    // Do not persist a provider response which could contain customer data or download tokens.
    await db.from(DOCUMENTS).update({delivery_status:"failed",last_error:"Document delivery requires retry",lease_until:null})
      .eq("id",doc.id).eq("attempts",attempts+1).eq("lease_until",lease);
    return false;
  }
}

/** Only invoke for a signed reconciled order (or the bounded recovery poll). Never call from a public status request. */
export async function ensureQuickPayDocument(db:SupabaseClient,orderId:string,env:Env):Promise<boolean> {
  const source=await sourceByOrder(db,orderId);if(!source)return false;
  const {tx,link}=source;
  let found=await db.from(DOCUMENTS).select("*").eq("transaction_id",tx.id).maybeSingle();
  if(found.error)return false;
  if(!found.data){
    let inv:Invoice|null=null;
    if(link.invoice_policy?.mode==="tax_invoice_inclusive"){
      const result=await createInvoice(db,{quickpayTransactionId:tx.id},"quickpay-settlement");
      if(result.ok&&result.invoice&&result.invoice.status==="paid"&&result.invoice.currency==="INR"&&moneyPaise(result.invoice.total)===moneyPaise(tx.amount))inv=result.invoice;
      else if(result.receiptOnly!==true)return false; // retry transient or ambiguous engine results; never create a conflicting receipt
      // Missing legal configuration: the bank-verified receipt is the only document.
    }
    const id=crypto.randomUUID(), now=new Date().toISOString();
    const snapshot:Snapshot={code:link.id,order:tx.order_id,reference:tx.gateway_reference,purpose:safe(tx.purpose,200)||"ScholarVault payment",
      paidAt:link.paid_at,amount:Number(tx.amount),name:safe(tx.payer_name,100),email:safe(tx.payer_email,100).toLowerCase(),
      phone:safe(tx.payer_phone,30),invoice:inv};
    const inserted=await db.from(DOCUMENTS).insert({id,transaction_id:tx.id,invoice_id:inv?.id??null,kind:inv?"tax_invoice":"payment_receipt",
      receipt_number:inv?.number??"QPR-"+tx.id.replaceAll("-","").toUpperCase(),snapshot,download_token:randomToken(),
      token_expires_at:new Date(Date.now()+30*DAY).toISOString(),delivery_status:"pending",attempts:0,created_at:now});
    if(inserted.error&&inserted.error.code!=="23505")return false;
    found=await db.from(DOCUMENTS).select("*").eq("transaction_id",tx.id).maybeSingle();
  }
  if(found.error||!found.data||!snapshotMatches(found.data.snapshot,tx,link))return false;
  await deliver(db,found.data,env);
  return true;
}

const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const notFound=()=>new Response("Receipt unavailable.",{status:404,headers});
export async function getQuickPayDocumentDownload(db:SupabaseClient,code:string,token:string):Promise<Response>{
  if(!CODE.test(code)||!TOKEN.test(token))return notFound();
  const result=await db.from(DOCUMENTS).select("*").eq("download_token",token).maybeSingle();
  const doc=result.data;
  if(result.error||!doc||!validToken(doc,token)||doc.snapshot?.code!==code)return notFound();
  const source=await sourceByOrder(db,doc.snapshot.order);
  if(!source||source.tx.id!==doc.transaction_id||!snapshotMatches(doc.snapshot,source.tx,source.link))return notFound();
  try{
    const bytes=pdf(doc);
    return new Response(bytes.buffer as ArrayBuffer,{headers:{...headers,"Content-Type":"application/pdf",
      "Content-Disposition":'attachment; filename="'+safe(doc.receipt_number,100).replace(/[^A-Za-z0-9_-]/g,"_")+'.pdf"'}});
  }catch{return notFound();}
}

/** Recovery is bounded and cannot scan or send legacy/unverified orders. */
export async function retryQuickPayDocuments(db:SupabaseClient,env:Env){
  const since=new Date(Date.now()-23*3600000).toISOString();
  const existing=await db.from(DOCUMENTS).select("snapshot").in("delivery_status",["pending","failed","sending"])
    .lt("attempts",MAX_ATTEMPTS).gte("created_at",since).or("lease_until.is.null,lease_until.lte."+new Date().toISOString()).order("created_at").limit(12);
  for(const row of existing.data||[]){if(typeof row.snapshot?.order==="string")await ensureQuickPayDocument(db,row.snapshot.order,env).catch(()=>false);}
  const missing=await db.from("quickpay_transactions").select("order_id,quickpay_documents!left(id)").eq("status","confirmed").eq("channel",SAVED_QUICKPAY_CHANNEL)
    .eq("bank_result->>state","confirmed").gte("updated_at",since).is("quickpay_documents",null).order("updated_at").limit(12);
  for(const row of missing.data||[]){await ensureQuickPayDocument(db,row.order_id,env).catch(()=>false);}
}
