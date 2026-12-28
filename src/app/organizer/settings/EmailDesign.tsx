import {useState} from "react";
import {designOf,type MailDesign} from "@/lib/conferenceMail";
const samples=[
 ["Abstract","Abstract received","Confirm your email to track the editorial decision.","Verify email"],
 ["Payment","Registration pending","Your seat is awaiting payment. Check the fee before continuing.","Review payment"],
 ["Decision","Paper accepted","Open your record for the decision and next steps.","View decision"],
 ["Brochure","Conference brochure","Find the programme and participation details in the brochure.","Open brochure"]
];
export function EmailDesign({value,change,tag}:{value:MailDesign;change:(v:MailDesign)=>void;tag:string}){
 const [sample,pick]=useState(0),[phone,size]=useState(true);
 const [,title,line,action]=samples[sample];
 const safe=designOf({email_design:value});
 return <div className="grid min-w-0 gap-4">
 <div className="grid gap-4 rounded-xl border border-line bg-surface p-4">
 <label className="grid gap-2 text-sm">Conference logo URL<input type="url" maxLength={400} className="w-full rounded-lg border border-line bg-sunken p-3 text-base" value={value.logo} placeholder="https://…scholarvault.in/logo.png" onChange={e=>change({...value,logo:e.target.value.trim()})}/><span className="text-xs text-ink-3">{value.logo&&!safe.logo?"Choose a direct HTTPS PNG or JPG on a ScholarVault domain.":"Optional · PNG or JPG hosted on a ScholarVault domain"}</span></label>
 <label className="grid gap-2 text-sm">Closing line<input className="w-full rounded-lg border border-line bg-sunken p-3 text-base" maxLength={110} value={value.signature} placeholder="The organizing committee" onChange={e=>change({...value,signature:e.target.value})}/></label>
 <label className="flex items-center gap-3 text-sm"><input type="color" value={value.accent} onChange={e=>change({...value,accent:e.target.value})}/>Accent · {value.accent}</label>
 </div>
 <div className="rounded-xl border border-line bg-sunken p-3">
 <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">{samples.map(([label],i)=><button type="button" key={label} aria-pressed={sample===i} className="rounded-lg p-2 aria-pressed:bg-surface" onClick={()=>pick(i)}>{label}</button>)}<button type="button" className="ml-auto rounded-lg border border-line p-2" onClick={()=>size(!phone)}>{phone?"Show desktop":"Show mobile"}</button></div>
 <div className="mx-auto rounded-2xl bg-white p-5 text-sm text-[#24211e] transition-[max-width]" style={{maxWidth:phone?340:600,overflowWrap:"anywhere"}}>
 <div className="mb-5 h-1 rounded-full" style={{background:safe.accent}}/>
 {safe.logo&&<img alt="Conference logo" src={safe.logo} referrerPolicy="no-referrer" className="mb-4 w-28"/>}
 <p className="flex flex-wrap justify-between gap-2"><b>ScholarVault</b><span>{tag}</span></p>
 <p className="mt-6">Dear Researcher,</p><h3 className="my-3 text-xl font-semibold">{title}</h3><p>{line}</p>
 <span className="my-5 inline-block rounded-lg bg-[#211e1a] px-4 py-3 font-semibold text-white">{action}</span>
 <p>{safe.signature}</p><p className="mt-4 border-t border-[#eee] pt-3 text-xs">ScholarVault Conferences · support@scholarvault.in</p></div>
 <p className="mt-3 text-xs text-ink-3">Illustrative previews. Branding applies to conference notifications for this edition. Delivery addresses, secure links and decision text stay managed by ScholarVault.</p></div></div>;
}
