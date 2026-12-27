import {useState,useEffect,type ReactNode} from "react";
import {useParams} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {ArrowRight,MailCheck,Video,ShieldCheck} from "lucide-react";
import {usePublicConference} from "../conference/real-edition";
import {useMe} from "../api";
import {StageEntry} from "../conferences/StageEntry";

const action="inline-flex min-h-11 items-center justify-center gap-3 rounded-xl bg-ink px-5 text-sm font-medium text-paper disabled:opacity-50";
function Panel({title,icon,children}:{title:string;icon:ReactNode;children:ReactNode}){
 return <main className="grid min-h-dvh place-items-center bg-paper p-4 text-ink">
 <article className="w-full max-w-lg space-y-5 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8">
 <div className="flex items-center gap-3 text-sm font-medium"><span className="rounded-xl bg-sunken p-3">{icon}</span>ScholarVault</div>
 <h1 className="text-balance text-2xl font-semibold">{title}</h1>{children}</article></main>
}
function Confirm({slug}:{slug:string}){
 const [token]=useState(()=>new URLSearchParams(location.search).get("token"));
 const [busy,set]=useState(false),[error,fail]=useState("");
 useEffect(()=>{window.history.replaceState(history.state,"",location.pathname)},[]);
 async function check(){
  set(true);fail("");
  try{
   const res=await fetch("/api/conferences/"+encodeURIComponent(slug)+"/guest/access/confirm",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),referrerPolicy:"same-origin"});
   const result=await res.json();
   if(!res.ok||!result.data?.reference){fail("This link could not be confirmed. Open the latest email or contact the organizer.");return}
   location.replace("/conference/"+encodeURIComponent(slug)+"/submission/"+encodeURIComponent(result.data.reference)+"?author=1");
  }catch{fail("Couldn’t reach ScholarVault. Please try again.")}finally{set(false)}
 }
 return <Panel icon={<MailCheck/>} title="Verify your email"><p className="text-ink-2">{token?"Confirm this email link to open your private submission. You don’t need an account.":"Open the complete verification link from the email you received after submitting."}</p>
 {token&&<button className={action} disabled={busy} onClick={check}>{busy?"Verifying…":"Verify and open submission"}<ArrowRight size={16}/></button>}{error&&<p role="alert">{error}</p>}</Panel>
}
function Embed({slug}:{slug:string}){
 const origin=document.referrer?new URL(document.referrer).origin:"";
 const query=useQuery({queryKey:["embed",slug,origin],retry:false,queryFn:async()=>{
  const res=await fetch("/api/public/archives/embed/"+encodeURIComponent(slug)+"?source="+encodeURIComponent(origin),{cache:"no-store"});
  return res.ok&&(await res.json()).allowed===true;
 }});
 const mode=new URLSearchParams(location.search).get("action")==="register"?"register":"submit";
 const dest="/c/"+encodeURIComponent(slug)+"/"+mode;
 return <Panel icon={<ShieldCheck/>} title={query.isPending?"Checking access…":query.data?mode==="register"?"Conference registration":"Submit an abstract":"This website is not authorized"}>
 {query.data?<><p>Open ScholarVault in a full window to sign in and complete the form.</p><a target="_top" className={action} href={"/sign-in?returnTo="+encodeURIComponent(dest)}>Continue in ScholarVault <ArrowRight size={16}/></a></>:!query.isPending&&<p>Open the conference directly in ScholarVault or contact the organizer.</p>}</Panel>
}
function Lobby({slug}:{slug:string}){
 const q=usePublicConference(slug),e=q.data;
 const signed=useMe().data?.userId;
 const [now,tick]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const left=Math.max(0,Math.ceil((Date.parse(e?.starts||"")-1800000-now)/1000));
 const ended=e?.ends&&Date.parse(e.ends)<now;
 const target="/conference/"+encodeURIComponent(slug)+"/live";
 return <Panel icon={<Video/>} title={e?.name||(q.isPending?"Loading Virtual Stage…":"Conference unavailable")}>
 {e&&(ended?<a href={target.replace(/live$/,"replay")} className={action}>Session archive</a>:<>
 {left>0&&<><p className="text-sm text-ink-2">Virtual Stage opens in</p><div className="grid grid-cols-4 gap-2">{[Math.floor(left/86400),Math.floor(left/3600)%24,Math.floor(left/60)%60,left%60].map((n,i)=><div key={i} className="rounded-xl bg-sunken py-3 text-center"><strong className="block text-xl tabular-nums">{n}</strong><small>{["Days","Hours","Min","Sec"][i]}</small></div>)}</div></>}
 {signed?<><StageEntry slug={slug} publicPage/><a className="text-sm underline" href={target+"?room=1"}>Open original auditorium</a></>:<><p className="text-ink-2">Use the same email you registered with. Your account and registration will be checked before entry.</p><a href={"/sign-in?returnTo="+encodeURIComponent(target)} className={action}>Sign in for Virtual Stage <ArrowRight size={16}/></a></>}
 </>)}</Panel>
}
export function ConferenceGateway(){
 const {slug}=useParams({strict:false}) as {slug:string};
 const path=location.pathname.replace(/\/$/,"");
 return path.endsWith("/access")?<Confirm slug={slug}/>:path.endsWith("/embed")?<Embed slug={slug}/>:<Lobby slug={slug}/>;
}
