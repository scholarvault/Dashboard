import { auditIdentity } from "../../../worker/audit/identity";
import { Link } from "@tanstack/react-router";
import { useQueryClient, useMutation, useIsMutating } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, ShieldCheck } from "lucide-react";
import { useTokenGetter } from "../api";
import { useDemo } from "../demo";
import { useResearcherOverview, useMyChecks, saveRealCall } from "../real/researcher";
import { toast } from "@/components/hairline/toast-stack";

export function publicLink(raw?:string|null){
  if(!raw) return "";
  try {
    const u=new URL(raw);
    if(!/^https?:$/.test(u.protocol)||u.username||u.password) return "";
    return u.href;
  } catch {return ""}
}

type Target={name:string;url?:string|null;deadline?:string|null;editionId?:string;starts?:string|null};
export function CheckLink({name,url,starts}:Target) {
  const checks=useMyChecks(20);
  const identity=url&&auditIdentity(url,name,starts??undefined);
  const hit=identity&&checks.data?.items.find(x=>x.identity===identity);
  if(hit) return <Link to="/$space/$page" params={{space:"research",page:"venue"}} search={{savedCheck:hit.id,pay:"yes"} as never}
    className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-sunken">
    <ShieldCheck className="size-4"/>{{risk:"High risk",verified:"Lower risk",caution:"Needs attention",pending:"Unconfirmed"}[hit.verdict]} · View report
  </Link>;
  return <Link to="/$space/$page" params={{space:"research",page:"venue"}}
    search={{url:publicLink(url)||name,eventName:name,eventDate:starts?.slice(0,10)} as never}
    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-sunken" aria-label={"Check with SCVS: "+name}>
    <ShieldCheck className="size-4"/>Check with SCVS
  </Link>;
}

export function ConferenceActions({name,url,deadline,editionId,starts}:Target) {
  const [demo]=useDemo();
  const overview=useResearcherOverview();
  const token=useTokenGetter();
  const qc=useQueryClient();
  const link=publicLink(url);
  const key=["save-event",editionId||link];
  const pending=useIsMutating({mutationKey:key})>0;
  const saved=editionId?overview.data?.saved.some(x=>x.edition.id===editionId):
    link && overview.data?.savedItems.some(x=>publicLink(x.url)===link && x.name===name && (!starts||!x.starts||x.starts===starts.slice(0,10)));
  const save=useMutation({
    mutationKey:key,
    mutationFn:async()=>saveRealCall(editionId?{editionId}:{name,url:link,starts,closes:deadline||undefined},await token()),
    onSuccess:async()=>{
      await qc.invalidateQueries({queryKey:["real-researcher","overview"]});
      toast.success("Saved to My conferences");
    },
    onError:()=>toast.error("Couldn’t save this conference. Please try again.")
  });
  const disabled=demo||!overview.live||(!editionId&&!link);
  return <div className="flex flex-wrap items-center justify-between gap-x-1 border-t border-line px-1.5 py-1">
    {saved?<Link className="inline-flex min-h-10 items-center gap-1 px-2 text-xs font-medium text-ok" to="/$space/$page" params={{space:"research",page:"conferences"}} search={{tab:"saved"} as never}><BookmarkCheck className="size-4"/>Saved</Link>:
      <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-medium hover:bg-sunken disabled:opacity-60" onClick={()=>save.mutate()} disabled={disabled||pending||overview.isLoading} aria-label={"Save "+name}>
        <Bookmark className="size-4"/>{pending?"Saving…":!editionId&&!link?"No link":demo?"Demo":"Save"}
      </button>}
    <CheckLink name={name} url={link} starts={starts}/>
  </div>;
}
