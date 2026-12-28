import {Archive,Reference,referenceTitle} from "./Library";
import {useState} from "react";
import {ArrowRight, Search, Download, ShieldCheck} from "lucide-react";
import {GUIDE_GROUPS, searchGuides, guideFor, type Guide} from "./guide-catalog";
import {ENTRIES} from "./releases";
import {InstallSheet,openInstall} from "../install/InstallSheet";
import {useInstall} from "../install/pwa";

const aliases:Record<string,string>={"conference-finder":"conferences",submissions:"papers",scvs:"venue","research-vault":"vault","ai-resume-maker":"cv","academic-impact":"numbers"};
const submit:Guide={page:"conferences",group:"Participate & prove",tool:"Abstract submission",title:"Submit an abstract",summary:"Start on the conference page and check the call deadline and track before preparing your submission.",
steps:["Choose Submit an abstract on the correct conference. Enter your details and check the corresponding author’s email.","Enter your title, track, authors and abstract. Follow the format and length shown on the form. Check any text imported from a file before continuing.","Review the declaration and submit once. Save the reference. If you submitted as a guest, open the verification link in your inbox."],
result:"Open the reference for your Paper Passport. Sign in with the verified email to check My papers.",caution:"A submission reference confirms receipt. Wait for the editorial decision before registering as an accepted author."};
const link="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-surface";
const box="rounded-2xl border border-line bg-surface p-5";
function Install(){
 const s=useInstall();
 return <section className={box}><h2 className="text-xl font-semibold">Keep ScholarVault on your home screen</h2>
 <p className="my-4 text-sm text-ink-2">{s.installed?"You’re already using the installed app.":s.method==="ios-share"?"Open this page in Safari. Tap Share, then Add to Home Screen and confirm Add.":"Use your browser’s install option to open your workspace in its own window."}</p>
 {s.installed?<a className={link} href="/research">Open workspace</a>:<button className={link} onClick={openInstall}><Download size={16}/>Install ScholarVault</button>}<picture><source media="(max-width:640px)" srcSet="/install/narrow-1.jpg"/><img className="mx-auto mt-6 max-h-[55vh] rounded-xl border border-line" src="/install/wide-1.jpg" alt="ScholarVault workspace preview"/></picture><InstallSheet/></section>
}
export function PublicGuides(){
 const slug=location.pathname.split("/").filter(Boolean).pop()||"docs";
 const [query,set]=useState("");
 const guide:Guide|undefined=slug==="abstract-submission"?submit:guideFor(aliases[slug]||slug);
 const list=[submit,...searchGuides("")].filter(g=>query.trim().toLowerCase().split(/\s+/).every(t=>[g.title,g.tool,g.summary,g.group,...g.steps].join(" ").toLowerCase().includes(t)));
 const title=slug==="install"?"Install ScholarVault":slug==="changelog"?"What’s new":referenceTitle(slug)||guide?.title||"ScholarVault documentation";
 return <main className="min-h-dvh bg-paper px-4 pb-20 text-ink"><title>{title} · ScholarVault</title>
 <div className="mx-auto max-w-5xl"><nav className="flex flex-wrap items-center gap-4 border-b border-line py-4 text-sm"><a href="/docs" className="mr-auto flex items-center gap-2 font-semibold"><img src="/icons/icon-192.png" width="32" height="32" alt="" className="rounded-lg"/>ScholarVault Docs</a><a href="/docs/changelog">What’s new</a><a href="/install">Install</a></nav>
 <h1 className="my-7 text-balance text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
 {slug==="install"?<Install/>:slug==="changelog"?<div className="mx-auto max-w-3xl">{ENTRIES.map(e=><article key={e.id} className="grid gap-2 border-t border-line py-6 md:grid-cols-[9rem_1fr]"><time className="text-sm text-ink-2">{String(e.date).slice(0,10)}</time><div><h2 className="mb-2 font-semibold">{e.title}</h2><div className="text-sm leading-relaxed text-ink-2">{e.body}</div></div></article>)}<Archive/></div>:referenceTitle(slug)?<Reference slug={slug} query=""/>:guide?<div className="grid items-start gap-5 md:grid-cols-[2fr_1fr]"><article className={box}><p>{guide.summary}</p><ol className="my-5 divide-y divide-line">{guide.steps.map((step,i)=><li key={step} className="flex gap-3 py-4 leading-relaxed"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-sm">{i+1}</span>{step}</li>)}</ol>
 <p className="mb-4 text-ink-2">{guide.result}</p><a href={"/research/"+guide.page} className={link}>Open {guide===submit?"My conferences":guide.tool}<ArrowRight size={16}/></a></article>
 <aside className={box}><ShieldCheck className="mb-3"/><p className="text-sm leading-relaxed">{guide.caution}</p>{guide.related?.map(r=><a key={r.href} href={r.href} className="mt-4 block text-sm underline">{r.label}</a>)}<a className="mt-5 block font-medium" href="/docs">All guides →</a></aside></div>:<>
 <label className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4"><Search size={18}/><input aria-label="Search documentation" type="search" className="min-w-0 flex-1 bg-transparent py-4 text-base" placeholder="Search for abstracts, certificates, SCVS…" value={query} onChange={e=>set(e.target.value)}/></label>
 {!query&&<a href="/docs/conference-finder" className="relative mt-5 flex items-center justify-between overflow-hidden rounded-2xl bg-ink p-6 text-surface" onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.backgroundImage="radial-gradient(220px at "+(e.clientX-r.left)+"px "+(e.clientY-r.top)+"px, #d99e4044, transparent)"}} onPointerLeave={e=>e.currentTarget.style.backgroundImage=""}><span>Conference discovery<strong className="mt-1 block text-xl">Find a call and check its evidence</strong></span><ArrowRight/></a>}
 <Reference query={query} slug="docs"/>{!list.length&&<p className="py-8" role="status">No matching quick guides. <button className="underline" onClick={()=>set("")}>Clear search</button></p>}
 {GUIDE_GROUPS.map(group=>list.some(g=>g.group===group)&&<section key={group}><h2 className="mb-3 mt-7 font-semibold">{group}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.filter(g=>g.group===group).map(g=><a key={g.tool} href={"/docs/"+(g===submit?"abstract-submission":g.page)} className={box+" hover:border-ink-3 motion-safe:transition-colors"}><strong className="flex justify-between gap-2">{g.title}<ArrowRight className="shrink-0" size={16}/></strong><p className="mt-2 text-sm text-ink-2">{g.summary}</p></a>)}</div></section>)}</>}</div></main>
}
