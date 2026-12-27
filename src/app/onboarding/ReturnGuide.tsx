import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Award, BookOpen, Compass, FileText, History, Newspaper, Search, UserRound, X } from "lucide-react";
import { useMe, useResearch } from "../api";
import { useAccount } from "../account-state";
import { openSearch } from "../organizer/ui";
import { startTour } from "./onboarding";

export function ReturnGuide({ replay = false, stories, customize }: { customize?:()=>void; replay?: boolean; stories?: () => void }) {
  const navigate = useNavigate();
  const me = useMe().data;
  const record = useResearch();
  const account = useAccount();
  const key = "sv:workspace-guide:v3:" + me?.userId;
  const [closed, setClosed] = useState("");
  const [discover, setDiscover] = useState(false);
  if (!replay) {
    if (!me || account.kind !== "returning" || closed === key) return null;
    try { if (localStorage.getItem(key)) return null; } catch { /* session only */ }
  }
  function dismiss() {
    if (replay) return;
    setClosed(key);
    try { localStorage.setItem(key, "seen"); } catch { /* session only */ }
  }
  const items = [
    ["Papers", "papers", FileText, record.data?.submissions.length],
    ["Certificates", "certificates", Award, record.data?.credentials.length],
    ["Past checks", "venue", History, me?.checks],
    ["Profile", "profile", UserRound, undefined],
  ] as const;
  return <section className="relative rounded-2xl border border-line bg-surface p-4 shadow-card">
    <div className="flex items-center gap-2 text-xs font-semibold text-brand-ink"><Compass className="size-4"/>Workspace guide</div>
    {!replay && <button aria-label="Dismiss workspace guide" className="absolute right-2 top-2 grid size-9 place-items-center rounded-full hover:bg-sunken" onClick={dismiss}><X className="size-4"/></button>}
    <h2 className="mt-2 text-lg font-semibold tracking-tight">{replay ? "Find your way around" : "Welcome back"}</h2>
    <div className="my-3 flex gap-1 border-b border-line text-[13px]">
      {["Your records","Discover"].map((name,i)=><button key={name} aria-pressed={discover===!!i} onClick={()=>setDiscover(!!i)} className={"border-b-2 px-2 py-2 font-medium "+(discover===!!i?"border-ink":"border-transparent text-ink-2")}>{name}</button>)}
    </div>
    {discover ? <div className="grid gap-2 sm:grid-cols-2">
      <button className="flex gap-3 rounded-xl bg-sunken p-3 text-left text-sm" onClick={stories ?? (()=>navigate({to:"/$space/$page", params:{space:"research",page:"home"},search:{widget:"stories"} as never}))}>
        <Newspaper className="size-5 shrink-0"/><span><b>Research Stories</b><span className="mt-1 block text-xs text-ink-2">Browse new topics and save a story. Use Add widget if it’s hidden.</span></span>
      </button>
      <Link className="flex gap-3 rounded-xl bg-sunken p-3 text-sm" to="/$space/$page" params={{space:"research",page:"showcase"}}><Award className="size-5 shrink-0"/><span><b>Showcase</b><span className="mt-1 block text-xs text-ink-2">Choose the work and achievements you want to highlight.</span></span></Link>
      <Link className="inline-flex items-center gap-2 py-2 text-sm font-medium" to="/$space/$page" params={{space:"research",page:"help"}}><BookOpen className="size-4"/>Explore tool guides <ArrowUpRight className="size-4"/></Link>
    </div> : <>
      <p className="mb-3 text-[13px] leading-relaxed text-ink-2">Use the same sign-in as before. Open your records here or search by title or certificate number.</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map(([name,page,Icon,n])=><Link key={page} to="/$space/$page" params={{space:"research",page}} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-2 text-[13px] font-medium hover:bg-sunken">
          <Icon className="size-4 shrink-0 text-brand-ink"/>{name}
          {n!=null && n>0 && <span className="ml-auto text-xs text-ink-2">{n}</span>}
        </Link>)}
      </div>
      <div className="mt-3 rounded-xl bg-sunken p-3 text-[13px]">
        <Link to="/$space/$page" params={{space:"research",page:"conferences"}} className="inline-flex min-h-10 items-center gap-2 font-medium">My conferences <ArrowUpRight size={15}/></Link>
        <p className="text-ink-2">Check paid seats and upcoming events here. Use the email you registered with. If a payment is missing, check your receipt before paying again.</p>
        <div className="mt-2 flex flex-wrap gap-x-4 font-medium">
          <Link to="/$space/$page" params={{space:"research",page:"profile"}} className="inline-flex min-h-10 items-center">{me?.hasProfile?"Review profile strength":"Complete profile"}</Link>
          <Link to="/$space/$page" params={{space:"research",page:"connectors"}} className="inline-flex min-h-10 items-center">Review connections</Link>
          {customize&&<button className="min-h-10" onClick={()=>{dismiss();customize()}}>Customize Home</button>}
        </div>
        <p className="text-xs text-ink-2">Reconnect only the services that ask you to sign in again.</p>
      </div>
      {record.error && <p className="mt-2 text-xs text-warn">We couldn’t load your record summary. Try again before adding anything twice.</p>}
    </>}
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] font-medium">
      <button onClick={()=>{dismiss();startTour()}} className="min-h-10 rounded-xl bg-ink px-4 text-paper">Take the tour</button>
      <button className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 hover:bg-sunken" onClick={openSearch}><Search className="size-4"/>Search</button>
    </div>
  </section>;
}
