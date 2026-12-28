import {AsYouType,getCountries,getCountryCallingCode,isSupportedCountry,parsePhoneNumberFromString,type CountryCode} from "libphonenumber-js/max";
export const channels=["WhatsApp","Phone call","SMS","Telegram","LINE","Viber","Messenger"] as const;
export type Channel=typeof channels[number];
export type Contact={method:Channel;value:string};
export const isPhone=(m:string)=>["WhatsApp","Phone call","SMS","Viber"].includes(m);
export const regions=getCountries();
export const region=(code?:string):CountryCode=>code&&isSupportedCountry(code as CountryCode)?code as CountryCode:"IN";
export const dial=(code:string)=>"+"+getCountryCallingCode(region(code));
export function formatContact(raw:string,code:string){
 const s=raw.trim().replace(/^00/,"+");
 const f=new AsYouType(region(code));
 const formatted=f.input(s);
 return {code:s.startsWith("+")?f.getCountry()||code:code,display:s.startsWith('+')&&f.getNumber()?.isValid()?f.getNumber()!.formatNational():/^\+?[\d\s().-]*$/.test(s)?formatted:raw};
}
export function normalizeContact(method:string,raw:string,code?:string):Contact|null{
 const value=raw.trim();
 if(!value)return null;
 if(!channels.includes(method as Channel))throw Error("Choose a contact method.");
 if(isPhone(method)){
   const s=value.replace(/^00/,"+");
   const p=s.length<=40&&/^\+?[\d\s().-]+$/.test(s)&&parsePhoneNumberFromString(s,{defaultCountry:code?region(code):undefined,extract:false});
   if(!p||!p.isValid()||p.ext)throw Error("Check the calling code and number, or leave it blank.");
   return {method:method as Channel,value:p.number};
 }
 if(!/^@?[\p{L}\p{N}_.-]{2,64}$/u.test(value))throw Error("Enter a username or ID without a link, or leave it blank.");
 return {method:method as Channel,value};
}
export function contactFields(c:Contact|null){
 if(!c)return {};
 return {contact_method:c.method,contact_value:c.value,...(isPhone(c.method)?{phone:c.value}:{}),...(c.method==="WhatsApp"?{author_whatsapp:c.value}:{})};
}
export function formContact(form:FormData){
 const legacy=String(form.get("author_whatsapp")||form.get("whatsapp")||"");
 return normalizeContact(String(form.get("contact_method")||"WhatsApp"),String(form.get("contact_value")??legacy),String(form.get("dial_region")||"")||undefined);
}
