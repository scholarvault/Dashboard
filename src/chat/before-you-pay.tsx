import {useState} from "react";
import {ChevronDown, Copy, FileText, Receipt, Search, ShieldCheck, Wallet} from "lucide-react";
import type {Audit} from "./audit-card";
import type {Report} from "@/app/research/venues";

type Props = {audit:Audit;report?:never}|{report:Report;audit?:never};

export function BeforeYouPay({audit,report}:Props){
  const [expanded,set]=useState(()=>new URLSearchParams(location.search).get("pay")==="yes");
  const [draft,show]=useState(false);
  const [status,notify]=useState("");
  const name=audit?.name??report?.name;
  const area=(id:string)=>audit?.areas.find(a=>a.id===id&&a.level>0)?.line;
  const check=(id:string)=>report?.checks.find(c=>c.id===id&&c.state!=="skip")?.found;
  const items=[
    {title:"Fees and payment",icon:Wallet,evidence:area("venue_registration")||check("D3"),ask:"What is the full fee including taxes, publication charges and any optional extras? Who receives payment?"},
    {title:"Publication terms",icon:FileText,evidence:area("publication_integrity")||check("D9"),ask:"Does registration cover presentation, proceedings or submission to a journal? What happens if my paper is declined?"},
    {title:"Indexing",icon:Search,evidence:audit?.indexingWarning||check("D2"),ask:"If indexing is advertised, can you share the exact title, ISSN or ISBN, and the index record with its coverage dates?"},
    {title:"Refund policy",icon:Receipt,evidence:undefined,ask:"Which amounts can I get back, by what date and under which cancellation or rejection terms?"}
  ];
  const questions="Hello, before I pay for "+name+", could you please confirm the following in writing?\n\n"+items.map((item,i)=>(i+1)+". "+item.ask).join("\n\n");
  const [currency,change]=useState("INR");
  const [fees,enter]=useState(["","",""]);
  const valid=fees.every(f=>!f||/^\d{1,9}(\.\d{1,2})?$/.test(f));
  const total=fees.reduce((n,f)=>n+Math.round(Number(f)*100),0)/100;
  const stop=audit?.verdict==="avoid"||report?.verdict==="risk";
  return <div className="min-w-0 rounded-2xl border border-line bg-paper text-ink [overflow-wrap:anywhere]">
    <button className="flex w-full items-center gap-2.5 p-3 text-left" aria-expanded={expanded} onClick={()=>set(!expanded)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-wash text-brand-ink"><ShieldCheck className="size-5"/></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Before you pay</span><span className="block text-xs text-ink-2">Review terms, total your quote and ask questions</span></span>
      <ChevronDown className={"size-4 shrink-0 "+(expanded?"rotate-180":"")}/>
    </button>
    {expanded&&<div className="space-y-3 px-3 pb-3">
      <p className="text-xs leading-5 text-ink-2">{stop?"SCVS flags a serious risk. Do not pay or submit. ":""}This view uses the existing report. Missing details may still appear in the organizer’s terms.</p>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface px-3">
        {items.map(({icon:Icon,title,evidence,ask})=><details key={title} className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 py-2 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
            <Icon className="size-4 shrink-0 text-ink-2"/><span className="flex-1">{title}</span>
            <span className={evidence?"text-[11px] text-ink-2":"text-[11px] text-brand-ink"}>{evidence?"View finding":"Unconfirmed"}</span>
            <ChevronDown className="size-3.5 group-open:rotate-180"/>
          </summary>
          <div className="space-y-2 pb-3 text-xs leading-5">
            <p>{evidence||"This report does not establish these terms."}</p>
            <p className="rounded-lg bg-sunken p-2.5 text-ink-2">{ask}</p>
          </div>
        </details>)}
      </div>
      <details className="group rounded-xl border border-line bg-surface px-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-semibold [&::-webkit-details-marker]:hidden">Calculate my quote <ChevronDown className="ml-auto size-4 group-open:rotate-180"/></summary>
        <div className="space-y-2 pb-3 text-xs">
          <p className="text-ink-2">Your entries only. Use one currency and leave included fees blank. Amounts stay on this screen.</p>
          <label className="flex items-center justify-between">Currency<select className="rounded-lg border border-line bg-paper p-2 text-base" value={currency} onChange={e=>{change(e.target.value);enter(["","",""])}}>{["INR","USD","EUR","GBP","AUD","CAD","SGD","MYR","AED"].map(c=><option key={c}>{c}</option>)}</select></label>
          {["Registration","Publication extra","Taxes and extras"].map((label,i)=><label className="flex items-center justify-between gap-2" key={label}>{label}
            <input inputMode="decimal" maxLength={12} className="w-28 rounded-lg border border-line bg-paper p-2 text-right text-base" placeholder="0.00" value={fees[i]} onChange={e=>enter(fees.map((f,j)=>i===j?e.target.value:f))}/>
          </label>)}
          <p aria-live="polite" className="pt-1 text-sm font-semibold">{!valid?"Use positive amounts with up to two decimals.":fees.some(Boolean)?"Entered total · "+total.toLocaleString("en-IN",{style:"currency",currency}):"Enter the fees you were quoted."}</p>
        </div>
      </details>
      <button className="min-h-11 w-full rounded-xl bg-ink px-3 text-[13px] font-medium text-paper" aria-expanded={draft} onClick={()=>show(!draft)}>{draft?"Hide questions":"Prepare questions for the organizer"}</button>
      {draft&&<div className="space-y-2"><p className="select-text whitespace-pre-wrap rounded-xl bg-surface p-3 text-xs leading-5">{questions}</p>
        <button className="flex min-h-10 items-center gap-2 text-xs font-semibold" onClick={async()=>{
          try{await navigator.clipboard.writeText(questions);notify("Copied. Nothing was sent.")}catch{notify("Select the text above to copy it.")}
        }}><Copy className="size-4"/>Copy questions</button>
        <p className="text-xs text-ink-2" role="status">{status}</p></div>}
    </div>}
  </div>
}
