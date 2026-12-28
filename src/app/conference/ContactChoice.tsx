import {useState} from "react";
import {Combobox} from "@/components/hairline/combobox";
import {COUNTRY_OPTIONS} from "../countries";
import {channels,dial,formatContact,isPhone,region,regions,type Channel} from "@/lib/abstractContact";
export type Choice={method:Channel;raw:string;code?:string};
export const emptyChoice:Choice={method:"WhatsApp",raw:""};
const places=regions.map(value=>{
 const name=COUNTRY_OPTIONS.find(x=>x.value===value)?.label||value;
 return {value,label:dial(value)+" · "+name,keywords:[value,name,dial(value)],icon:<span aria-hidden>{String.fromCodePoint(...[...value].map(c=>127397+c.charCodeAt(0)))}</span>};
});
export function ContactChoice({country,value,onChange}:{country?:string;value:Choice;onChange:(v:Choice)=>void}){
 const [opened,open]=useState(false);
 const {method,raw}=value,code=value.code||region(country);
 const phone=isPhone(method);
 if(!opened&&!raw)return <button type="button" className="min-h-10 text-left text-sm font-medium text-ink underline decoration-dotted underline-offset-4" onClick={()=>open(true)}>+ Add another contact (optional)</button>;
 return <section className="grid min-w-0 gap-3 rounded-xl border border-line bg-sunken p-3 text-sm">
 <div className="flex items-center justify-between"><b>Alternate contact</b><button type="button" className="min-h-9 px-2 underline" onClick={()=>{open(false);onChange(emptyChoice)}}>Remove</button></div>
 <p className="text-xs text-ink-2">For updates about this submission only. Official decisions still arrive by email.</p>
 <div className="grid gap-2 sm:grid-cols-2"><select aria-label="Contact method" className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base" value={method} onChange={e=>onChange({method:e.target.value as Channel,raw:""})}>{channels.map(m=><option key={m}>{m}</option>)}</select>
 {phone&&<Combobox label="Calling country" value={places.find(x=>x.value===code)??null} options={places} onValueChange={o=>o&&onChange({...value,code:o.value,raw:raw.startsWith("+")?"":raw})} placeholder="Calling code" searchPlaceholder="Country or code"/>}</div>
 <label className="grid gap-1">{method} {phone?"number":"ID"} (optional)
 <input className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base" type={phone?"tel":"text"} autoComplete={phone?"tel":"off"} autoCapitalize="none" maxLength={phone?40:65} placeholder={phone?"Local number or +country code":"Username or ID"} value={raw} onChange={e=>{const input=e.target.value;if(!phone)return onChange({...value,raw:input});const f=formatContact(input,code);onChange({method,raw:f.display,code:input?f.code:undefined})}}/></label></section>
}
