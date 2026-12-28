export type MailDesign={logo:string;signature:string;accent:string};
export function designOf(settings:unknown):MailDesign{
 const s=settings as {email_design?:Partial<MailDesign>;brand_color?:string}|undefined;
 const d=s?.email_design;
 const accent=d?.accent||s?.brand_color;
 return {
   logo:typeof d?.logo==="string"&&/^https:\/\/(?:[\w-]+\.)*scholarvault\.in\/[\w./%-]+\.(?:png|jpg|jpeg)$/i.test(d.logo)&&d.logo.length<=400?d.logo:"",
   signature:typeof d?.signature==="string"?d.signature.trim().slice(0,110):"",
   accent:typeof accent==="string"&&/^#[0-9a-f]{6}$/i.test(accent)?accent:"#B57219"
 };
}
export function mailHeader(design:MailDesign){
 return '<div style="height:5px;background:'+design.accent+';border-radius:6px;margin-bottom:22px"></div>'+
 (design.logo?'<img width="112" alt="Conference logo" style="display:block;max-width:100%;height:auto;margin-bottom:18px" src="'+design.logo+'">':"");
}
