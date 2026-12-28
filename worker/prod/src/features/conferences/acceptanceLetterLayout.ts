/** Worker-safe drawing of the approved Letter Studio A4 layout, not a second credential design. */
import { jsPDF } from "jspdf";
import type { AcceptanceLetterData } from "./acceptanceLetterEngine";
import { LETTER_PAGE, LETTER_FONT, LETTER_PALETTE as C, LETTER_DELIVERY, LETTER_JOINING_ONLINE, LETTER_FOOTER, LETTER_ACCEPTANCE_NOT_REGISTRATION, LETTER_VISA_REGIMES } from "../../../../../src/lib/acceptance-letter-layout";
type Qr = (doc: jsPDF, x: number, y: number, size: number, url: string) => void;
type Face = "normal" | "bold";
const mm = (px: number) => px * 210 / LETTER_PAGE.width;
const left = mm(LETTER_PAGE.margin), right = 210-left, wide=right-left;
const sidebar = mm(LETTER_PAGE.sidebar), gap = mm(LETTER_PAGE.columnGap), main = wide-sidebar-gap;
const pt = 25.4/72;
const footerTop=257;
const signatureGap=mm(24);
const logoSize=mm(LETTER_PAGE.logo);
const formatText = (value: unknown) => String(value ?? "").replace(/\r\n/g,"\n").replace(/\t/g," ");
function accent(doc:jsPDF,d:AcceptanceLetterData){const col=d.accentRgb??[180,140,50];doc.setFillColor(col[0],col[1],col[2]);}
function font(doc:jsPDF,size:number,face:Face="normal",color:string=C.ink){doc.setFont("helvetica",face);doc.setFontSize(size);doc.setTextColor(color);}
function measure(doc:jsPDF,value:unknown,w:number,size:number,face:Face="normal",leading=1.5){
  font(doc,size,face);
  const text=formatText(value);
  const lines=text?text.split("\n").flatMap(p=>p ? doc.splitTextToSize(p,w) as string[] : [""]):[];
  return {lines,line:size*pt*leading,h:lines.length*size*pt*leading,size,face};
}
type Measure=ReturnType<typeof measure>;
function block(doc:jsPDF,m:Measure,x:number,y:number,color:string=C.ink,paint=true,align:"left"|"right"|"center"="left"){
  if(paint){font(doc,m.size,m.face,color);m.lines.forEach((l,i)=>doc.text(l,x,y+m.size*pt*.86+i*m.line,{align}));}
  return y+m.h;
}
function text(doc:jsPDF,value:unknown,x:number,y:number,w:number,size:number,face:Face="normal",color:string=C.ink,leading=1.5,paint=true,align:"left"|"right"|"center"="left"){
  return block(doc,measure(doc,value,w,size,face,leading),x,y,color,paint,align);
}
function rule(doc:jsPDF,y:number){doc.setDrawColor(C.border);doc.setLineWidth(.23);doc.line(left,y,right,y);}
function card(doc:jsPDF,x:number,y:number,w:number,h:number,fill:string=C.paper){doc.setFillColor(fill);doc.setDrawColor(C.border);doc.setLineWidth(.23);doc.roundedRect(x,y,w,h,2.6,2.6,"FD");}
/** Contain the organizer's real uploaded images; never invent a seal or handwritten signature. */
function image(doc:jsPDF,src:string|undefined,x:number,y:number,w:number,h:number){
  if(!src?.startsWith("data:image/"))return false;
  try {const props=doc.getImageProperties(src), scale=Math.min(w/props.width,h/props.height), dw=props.width*scale,dh=props.height*scale;
    const type=src.includes("image/jpeg")||src.includes("image/jpg")?"JPEG":src.includes("image/webp")?"WEBP":"PNG";
    doc.addImage(src,type,x+(w-dw)/2,y+(h-dh)/2,dw,dh,undefined,"FAST");return true;
  }catch{return false;}
}
function baseSize(d:AcceptanceLetterData){return (LETTER_FONT[d.typographyScale==="prominent"?"large":d.typographyScale] ?? LETTER_FONT.standard)*.75;}
function delivery(d:AcceptanceLetterData){return d.isVirtual?"virtual":d.presentationModality==="in_person"?"in-person":"hybrid";}
function header(doc:jsPDF,d:AcceptanceLetterData,page:number,pages:number,base:number){
  accent(doc,d);doc.rect(0,0,210,mm(LETTER_PAGE.accentBar),"F");
  const y=mm(42),tx=left+logoSize+mm(20),metaWidth=44;
  const titleWidth=right-metaWidth-tx-mm(14);
  if(!image(doc,d.conferenceLogo,left,y,logoSize,logoSize)){
    accent(doc,d);doc.roundedRect(left,y,logoSize,logoSize,2,2,"F");
    font(doc,15,"bold","#ffffff");doc.text(d.conferenceShortName.split(/\s/)[0].slice(0,4)||"SV",left+logoSize/2,y+logoSize/2+2,{align:"center"});
  }
  const a=text(doc,d.conferenceName,tx,y,titleWidth,base*1.45,"bold",C.ink,1.22);
  const b=text(doc,[d.conferenceDates,d.isVirtual?"Online":d.place||d.venueDetails].filter(Boolean).join(" · "),tx,a+1.3,titleWidth,base*.85,"normal",C.muted,1.4);
  const meta=[d.referenceId,"Issued "+d.dateOfIssue,"Page "+page+" of "+pages].join("\n");
  const z=text(doc,meta,right,y,metaWidth,Math.max(6.5,base*.72),"normal",C.muted,1.45,true,"right");
  const bottom=Math.max(b,z,y+logoSize)+mm(24);
  rule(doc,bottom);return bottom+mm(24);
}
type Chair={name:string;title:string;org:string;sig?:string};
function chairs(d:AcceptanceLetterData,page2:boolean):Chair[]{
  const c=[{name:d.generalChairName,title:d.generalChairTitle,org:d.generalChairAffiliation,sig:d.generalChairSignature},{name:d.tpcChairName,title:d.tpcChairTitle,org:d.tpcChairAffiliation,sig:d.tpcChairSignature}];
  return (page2?c.slice(0,1):c).filter(x=>x.name||x.org||x.sig);
}
function signatures(doc:jsPDF,d:AcceptanceLetterData,page2:boolean,base:number,paint:boolean,y:number){
  const list=chairs(d,page2),cw=mm(224),space=mm(48);
  if(!list.length)return text(doc,"Issued by the Organising Committee",left,y,wide,Math.max(7,base*.78),"bold",C.muted,1.35,paint);
  let bottom=y;
  list.forEach((ch,i)=>{
    const x=left+i*(cw+space);const h=mm(56);
    if(paint){image(doc,ch.sig,x,y,cw,h);doc.setDrawColor(C.ink);doc.setLineWidth(.25);doc.line(x,y+h+1,x+cw,y+h+1);}
    let a=y+h+mm(7);
    const s=Math.max(7,base*.78);
    a=text(doc,ch.name,x,a,cw,s,"bold",C.ink,1.3,paint);
    a=text(doc,ch.title,x,a,cw,s,"normal",C.muted,1.3,paint);
    a=text(doc,ch.org,x,a,cw,s,"normal",C.muted,1.3,paint);
    bottom=Math.max(bottom,a);
  });return bottom;
}
function footer(doc:jsPDF,d:AcceptanceLetterData,qr:Qr,base:number){
  rule(doc,footerTop);
  const qSize=mm(84),sealSize=mm(92),qX=right-qSize,fy=footerTop+mm(19);
  const hasSeal=image(doc,d.sealImage,left,fy,sealSize,sealSize);
  const fX=hasSeal?left+sealSize+mm(20):left;
  let copy=LETTER_FOOTER+(d.contact?" Questions: "+d.contact:"");
  const fine=Math.max(6.2,base*.68);
  const m=measure(doc,copy,qX-fX-mm(20),fine,"normal",1.5);
  block(doc,m,fX,fy+Math.max(0,sealSize-m.h),C.muted);
  qr(doc,qX,fy,qSize,d.verificationUrl);
  text(doc,"Scan to verify",qX+qSize/2,fy+qSize+1,qSize,6.2,"normal",C.muted,1.2,true,"center");
  doc.link(qX,fy,qSize,qSize+5,{url:d.verificationUrl});
}
function bodyOne(doc:jsPDF,d:AcceptanceLetterData,base:number,y:number,paint:boolean){
  const x=left, sx=left+main+gap, pad=mm(16);
  let ly=y;
  for(const p of d.bodyParagraphs){ly=text(doc,p,x,ly,main,base,"normal",C.ink,1.6,paint)+base*pt*1.35;}
  if(d.notesText){
    const size=Math.max(7,base*.9);
    const head=measure(doc,"BEFORE THE CONFERENCE",main-2*pad,size*.78,"bold",1.25);
    const note=measure(doc,d.notesText,main-2*pad,size,"normal",1.55);
    const h=2*pad+head.h+1+note.h;
    ly+=mm(3);
    if(paint){doc.setFillColor(C.note);doc.roundedRect(x,ly,main,h,2,2,"F");accent(doc,d);doc.rect(x,ly,.8,h,"F");}
    block(doc,head,x+pad,ly+pad,C.muted,paint);
    block(doc,note,x+pad,ly+pad+head.h+1,C.ink,paint);
    ly+=h+mm(16);
  }
  if(!d.registered)ly=text(doc,LETTER_ACCEPTANCE_NOT_REGISTRATION,x,ly,main,Math.max(7,base*.88),"normal",C.bodyMuted,1.5,paint)+mm(8);
  ly=text(doc,d.coauthorOnly?"Optional attendance is subject to the conference registration process.":d.isVirtual?LETTER_JOINING_ONLINE:"Venue: "+(d.place||d.venueDetails||"Details supplied by the organizers"),x,ly,main,Math.max(7,base*.88),"normal",C.bodyMuted,1.45,paint);

  const inner=sidebar-pad*2;
  const items:[string,string][]=[
    ["Submission",d.referenceId],["Track",d.trackName],
    ["Paper presentation",LETTER_DELIVERY[delivery(d)]],["Slot",d.coauthorOnly?"For the designated presenter":d.sessionDuration],["Proceedings",d.archivalText],["Authors",d.displayAuthors.join("\n")],
  ];
  const heading=measure(doc,"PAPER",inner,Math.max(6.5,base*.72),"bold",1.2);
  const title=measure(doc,d.paperTitle,inner,Math.max(7,base*.9),"bold",1.32);
  const small=Math.max(6.9,base*.78);
  const facts=items.map(([k,v])=>[measure(doc,k,inner,small,"normal",1.2),measure(doc,v,inner,small,"bold",1.3)] as const);
  const ch=pad*2+heading.h+mm(12)+title.h+mm(12)+facts.reduce((sum,[k,v],i)=>sum+k.h+v.h+(i===facts.length-1?0:mm(10)),0);
  if(paint)card(doc,sx,y,sidebar,ch);
  let ry=y+pad;
  ry=block(doc,heading,sx+pad,ry,C.muted,paint)+mm(12);
  ry=block(doc,title,sx+pad,ry,C.ink,paint)+mm(12);
  for(const [k,v] of facts){ry=block(doc,k,sx+pad,ry,C.label,paint);ry=block(doc,v,sx+pad,ry,C.ink,paint)+mm(10);}
  return Math.max(ly,y+ch);
}
function pageOne(doc:jsPDF,d:AcceptanceLetterData,qr:Qr,pages:number){
  const base=baseSize(d);
  const y=header(doc,d,1,pages,base);
  font(doc,base*2,"bold");const headline="Letter of acceptance";
  doc.text(headline,left,y+base*2*pt*.88);
  const titleW=doc.getTextWidth(headline);
  const pillX=left+titleW+mm(12),pillY=y+base*.1*pt;
  const pSize=Math.max(7,base*.75);
  font(doc,pSize,"bold","#ffffff");
  const pillW=doc.getTextWidth("ACCEPTED")+mm(24),pillH=pSize*pt+mm(8);
  doc.setFillColor(C.accepted);doc.roundedRect(pillX,pillY,pillW,pillH,pillH/2,pillH/2,"F");
  doc.text("ACCEPTED",pillX+pillW/2,pillY+pillH*.68,{align:"center"});
  const top=y+base*2*pt+mm(24);
  // Preserve typography choice; adapt only unusually long records to fit the existing A4 layout.
  for(const factor of [1,.95,.9,.85,.8,.75,.7]){
    const f=Math.max(7.2,base*factor);
    const sh=signatures(doc,d,false,f,false,0);
    const sigY=footerTop-signatureGap-sh;
    if(bodyOne(doc,d,f,top,false)+mm(8)>sigY)continue;
    bodyOne(doc,d,f,top,true);
    signatures(doc,d,false,f,true,sigY);
    footer(doc,d,qr,f);return;
  }
  throw new Error("Acceptance letter body and paper details exceed the A4 layout. Shorten the Letter Studio text and try again.");
}
function visaBody(doc:jsPDF,d:AcceptanceLetterData,base:number,y:number,paint:boolean) {
  let cy=y;
  if(!d.isVirtual){
    cy=text(doc,"To the visa officer: we confirm that the person named below is invited to present an accepted paper at "+d.conferenceName+", "+d.conferenceDates+", at "+(d.place||"the venue announced by the organizers")+". The dates of stay cover the conference and one day either side.",left,cy,wide,base,"normal",C.ink,1.6,paint)+mm(20);
    if(d.passport){
      const fields=[["Name as in passport",d.authorName.toUpperCase()],["Nationality","Filled in by the author"],["Passport number","Filled in by the author"],["Date of birth","Filled in by the author"]];
      const cw=wide/4,pad=mm(12),s=Math.max(7,base*.78);
      const cells=fields.map(([k,v])=>[measure(doc,k,cw-pad*2,s,"normal",1.3),measure(doc,v,cw-pad*2,s,"bold",1.3)] as const);
      const h=pad*2+Math.max(...cells.map(([k,v])=>k.h+v.h+1));
      if(paint)card(doc,left,cy,wide,h,"#ffffff");
      cells.forEach(([k,v],i)=>{const x=left+i*cw;if(paint&&i){doc.setDrawColor(C.border);doc.line(x,cy,x,cy+h);}const a=block(doc,k,x+pad,cy+pad,C.label,paint)+1;block(doc,v,x+pad,a,i?C.label:C.ink,paint);});
      cy+=h+mm(20);
    }
    const clauses=[["employment","No employment or payment",d.nonRemunerationText],["finance","Who pays",d.financialClauseText],["return","Return after the conference",d.consularAuthorityText]].filter(([id])=>d.clauseIds.includes(id));
    const size=Math.max(7,base*.9);
    clauses.forEach(([,label,value],i)=>{
      const color=d.accentRgb ? "#"+d.accentRgb.map(x=>x.toString(16).padStart(2,"0")).join(""):C.defaultAccent;
      text(doc,String(i+1)+".",left,cy,mm(22),size,"bold",color,1.55,paint);
      const xx=left+mm(22),ww=wide-mm(22);
      cy=text(doc,label+".",xx,cy,ww,size,"bold",C.ink,1.3,paint);
      cy=text(doc,value,xx,cy,ww,size,"normal",C.ink,1.55,paint)+mm(12);
    });
    const regs=LETTER_VISA_REGIMES.filter(r=>d.regimes.includes(r.id));
    if(regs.length)cy=text(doc,"Written to meet: "+regs.map(r=>r.label).join(" · ")+".",left,cy,wide,Math.max(6.5,base*.72),"normal",C.muted,1.4,paint)+mm(12);
  }
  const specs=d.specs.filter(s=>s.on);
  if(specs.length){
    cy=text(doc,"TECHNICAL ANNEXURE",left,cy,wide,Math.max(6.5,base*.72),"bold",C.muted,1.3,paint)+mm(8);
    const space=mm(8),cw=(wide-space)/2,pad=mm(12),size=Math.max(7,base*.8),icon=mm(16),inner=cw-pad*2-icon-mm(10);
    for(let i=0;i<specs.length;i+=2){
      const row=specs.slice(i,i+2).map(s=>[measure(doc,s.label,inner,size,"bold",1.32),measure(doc,s.value,inner,size,"normal",1.35)] as const);
      const h=pad*2+Math.max(...row.map(([k,v])=>k.h+v.h));
      row.forEach(([k,v],j)=>{const x=left+j*(cw+space);if(paint){card(doc,x,cy,cw,h,"#ffffff");accent(doc,d);doc.roundedRect(x+pad,cy+pad,icon,icon,.6,.6,"F");doc.setDrawColor("#ffffff");doc.setLineWidth(.4);doc.line(x+pad+.9,cy+pad+2.1,x+pad+1.9,cy+pad+3);doc.line(x+pad+1.9,cy+pad+3,x+pad+3.4,cy+pad+1.3);}
        const xx=x+pad+icon+mm(10),a=block(doc,k,xx,cy+pad,C.ink,paint);block(doc,v,xx,a,C.bodyMuted,paint);
      });cy+=h+space;
    }
  }
  return cy;
}
function pageTwo(doc:jsPDF,d:AcceptanceLetterData,qr:Qr){
  doc.addPage();
  const base=baseSize(d),y=header(doc,d,2,2,base);
  const title=d.isVirtual?"Technical annexure":"Invitation for visa purposes";
  const top=text(doc,title,left,y,wide,base*1.6,"bold",C.ink,1.18)+mm(16);
  for(const factor of [1,.95,.9,.85,.8,.75,.7]){
    const f=Math.max(7.2,base*factor),h=signatures(doc,d,true,f,false,0),sigY=footerTop-signatureGap-h;
    if(visaBody(doc,d,f,top,false)+mm(8)>sigY)continue;
    visaBody(doc,d,f,top,true);signatures(doc,d,true,f,true,sigY);footer(doc,d,qr,f);return;
  }
  throw new Error("Visa invitation and annexure exceed the A4 layout. Shorten the Letter Studio text and try again.");
}
export function renderDesignedAcceptanceLetter(data:AcceptanceLetterData,pages:1|2,qr:Qr){
  const doc=new jsPDF({unit:"mm",format:"a4",orientation:"portrait",compress:true});
  pageOne(doc,data,qr,pages);
  if(pages===2)pageTwo(doc,data,qr);
  return doc;
}
