import { useState } from "react";
import { Bell, Check, Search, X } from "lucide-react";

export type Recipient = {id:string;name:string;hint:string};
export const samplePeople: Recipient[] = [
  {id:"example-1",name:"Priya Iyer",hint:"p•••@example.org"},
  {id:"example-2",name:"Ravi Nair",hint:"r•••@example.org"},
  {id:"example-3",name:"Sara Khan",hint:"s•••@example.org"},
];

export function RecipientPicker({people,selected,onChange,loading,error,retry}:{
  people:Recipient[];selected:string[];onChange:(ids:string[])=>void;loading:boolean;error:boolean;retry:()=>void;
}) {
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(12);
  const visible=people.filter(p=>p.name.toLowerCase().includes(query.toLowerCase().trim()));
  const remove=(id:string)=>onChange(selected.filter(i=>i!==id));
  return <section className="min-w-0 space-y-2">
    <label className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 focus-within:ring-2 focus-within:ring-ring">
      <Search className="size-4 text-ink-2"/>
      <input type="search" aria-label="Find an account by name" placeholder="Find an account by name" className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm" value={query} onChange={e=>{setLimit(12);setQuery(e.target.value)}}/>
    </label>
    <div aria-live="polite" className="flex flex-wrap gap-1">
      {people.filter(p=>selected.includes(p.id)).map(p=><button key={p.id} onClick={()=>remove(p.id)} aria-label={"Remove "+p.name} className="inline-flex max-w-full items-center gap-1 rounded-full bg-ink px-3 py-2 text-xs text-paper"><span className="truncate">{p.name}</span><X className="size-3 shrink-0"/></button>)}
    </div>
    <div className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line" role="group" aria-label="Eligible accounts">
      {error ? <p role="alert" className="p-3 text-sm">Couldn’t load accounts. <button className="underline" onClick={retry}>Try again</button></p> :
        loading ? <p role="status" className="p-3 text-sm">Loading accounts…</p> :
        !visible.length ? <p className="p-3 text-sm">{query ? "No names match this search." : "No linked accounts in this audience."}</p> :
        visible.slice(0,limit).map(p=>{
          const on=selected.includes(p.id);
          return <button key={p.id} type="button" aria-pressed={on} disabled={!on && selected.length>=25} onClick={()=>on?remove(p.id):onChange([...selected,p.id])} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-sunken aria-pressed:bg-brand-wash disabled:opacity-60">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-xs font-semibold text-brand-ink">{p.name.split(/\s+/).slice(0,2).map(n=>n[0]).join("")}</span>
            <span className="min-w-0 flex-1 break-words text-sm font-medium">{p.name}<span className="block text-xs font-normal text-ink-2">{p.hint}</span></span>
            <span className="grid size-5 shrink-0 place-items-center rounded-md border border-line-strong bg-surface">{on && <Check className="size-4"/>}</span>
          </button>})}
      {visible.length>limit && <button className="w-full py-2 text-sm font-medium" onClick={()=>setLimit(limit+12)}>Show more</button>}
    </div>
    <p className="flex items-center gap-2 text-xs text-ink-2"><Bell className="size-4"/>In-app only · {selected.length} of 25 selected</p>
  </section>;
}
