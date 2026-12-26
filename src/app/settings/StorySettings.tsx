import {useRef,useState} from "react";
import {useAccountScope,useMe,useTokenGetter} from "@/app/api";
import {useDemo} from "@/app/demo";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/hairline/input";
import {Textarea} from "@/components/hairline/textarea";
import {useStoryPreferences} from "@/widgets/story-preferences";
import {STORY_REGIONS} from "@/widgets/story-ranking";

const categories=["Research","AI","Publishing","Funding","Integrity","Startups","Conferences"];
export function StorySettings(){
  const {preferences,set}=useStoryPreferences();
  const [topic,setTopic]=useState("");
  const [demo]=useDemo();
  const me=useMe(),scope=useAccountScope();
  const account=!demo&&me.live&&me.data?.userId===scope?scope:null;
  const button="rounded-full border border-line px-3 py-2 text-xs aria-pressed:bg-ink aria-pressed:text-paper";
  return <section className="space-y-5 rounded-2xl border border-line bg-surface p-4 sm:p-5">
    <div><h2 className="text-lg font-semibold">Research Stories</h2><p className="mt-1 text-sm text-ink-2">Choose what you want to read. Your research profile also helps us find relevant stories.</p></div>
    <div className="space-y-2"><h3 className="text-sm font-semibold">Preferred region</h3><div className="flex flex-wrap gap-2">{[...new Set([...STORY_REGIONS,preferences.region])].map(r=><button type="button" key={r} aria-pressed={preferences.region===r} className={button} onClick={()=>set("region",r)}>{r}</button>)}</div></div>
    <div className="space-y-2"><h3 className="text-sm font-semibold">Show more of</h3><div className="flex flex-wrap gap-2">{categories.map(t=><button type="button" key={t} aria-pressed={preferences.interests.includes(t)} className={button} onClick={()=>set("interests",old=>old.includes(t)?old.filter(x=>x!==t):[...old,t])}>{t}</button>)}</div></div>
    <div className="space-y-2"><h3 className="text-sm font-semibold">Followed topics</h3><div className="flex flex-wrap gap-2">{preferences.followed.map(t=><button key={t} aria-label={"Unfollow "+t} className={button} onClick={()=>set("followed",old=>old.filter(x=>x!==t))}>{t} x</button>)}</div><form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();const term=topic.trim();if(term)set("followed",old=>old.some(x=>x.toLowerCase()===term.toLowerCase())?old:[...old,term]);setTopic("");}}><input aria-label="Follow a topic" value={topic} maxLength={120} onChange={e=>setTopic(e.target.value)} placeholder="e.g. Bioinformatics" className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-base"/><Button size="sm" disabled={!topic.trim()}>Follow</Button></form></div>
    {account?<SourceSuggestion key={account} account={account}/>:<p className="text-xs text-ink-3">Sign in to suggest a trusted source for editorial review.</p>}
  </section>
}
function SourceSuggestion({account}:{account:string}){
  const getToken=useTokenGetter(),scope=useAccountScope();const current=useRef(scope);current.current=scope;
  const [url,setUrl]=useState(""),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState(false);
  async function submit(){if(busy)return;setBusy(true);setStatus("");setError(false);
    try{const token=await getToken();if(!token||current.current!==account)throw Error("Sign in again to submit.");
      const response=await fetch("/api/me/story-source-suggestions",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({url:url.trim(),reason:reason.trim()}),cache:"no-store"});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error??"Could not send your suggestion.");
      if(current.current===account){setUrl("");setReason("");setStatus("Suggestion submitted for editorial review.");}
    }catch(e){if(current.current===account){setError(true);setStatus(e instanceof Error?e.message:"Could not send your suggestion.");}}finally{setBusy(false)}
  }
  return <form onSubmit={e=>{e.preventDefault();void submit()}} className="space-y-3 border-t border-line pt-4"><h3 className="text-sm font-semibold">Suggest a source</h3><p className="text-xs text-ink-2">Share a trusted research website or feed and tell us why it is useful. Our editors review suggestions before adding a source.</p><Input label="Source URL" type="url" inputMode="url" placeholder="https://..." maxLength={2048} value={url} onChange={e=>setUrl(e.target.value)} required/><Textarea label="Why is it useful?" value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} minRows={3} maxRows={5} required/><Button size="sm" loading={busy} disabled={busy||!url.trim()||!reason.trim()}>Submit suggestion</Button>{status&&<p role={error?"alert":"status"} className={error?"text-xs text-bad":"text-xs text-ok"}>{status}</p>}</form>
}
