import { useCallback,useEffect,useRef,useState } from "react";
import { ArrowLeft,DoorOpen,Loader2,Plus,RefreshCw,Users,X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canManageBreakouts,closeAllBreakouts,closeBreakout,createBreakout,currentRoom,moveBreakout,personLabel,roomLabel,roomList,type BreakoutMeeting,type BreakoutPresets,type ResolveBreakoutRoles,type BreakoutSnapshot } from "./breakout-actions";

function useBreakouts(meeting:BreakoutMeeting) {
  const [snapshot,setSnapshot]=useState<BreakoutSnapshot|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [switching,setSwitching]=useState(false);
  const [,bump]=useState(0);
  const revision=useRef(0);
  const refresh=useCallback(async()=>{
    const id=++revision.current;
    setLoading(true);
    try {
      const next=await meeting.connectedMeetings.getConnectedMeetings();
      if(id===revision.current){setSnapshot(next);setError("");}
      return next;
    } catch {
      if(id===revision.current)setError("Could not read the breakout rooms. Refresh to try again.");
      return null;
    } finally {if(id===revision.current)setLoading(false);}
  },[meeting]);
  useEffect(()=>{
    setSnapshot(null);setError("");setSwitching(false);
    if(!meeting.connectedMeetings){setLoading(false);return;}
    const update=(next:BreakoutSnapshot)=>{setSnapshot(next);setError("");setLoading(false);};
    const changing=()=>setSwitching(true);
    const changed=()=>setSwitching(false);
    const permissions=()=>bump(n=>n+1);
    meeting.connectedMeetings.on("stateUpdate",update);
    meeting.connectedMeetings.on("changingMeeting",changing);
    meeting.connectedMeetings.on("meetingChanged",changed);
    meeting.self.permissions.on("permissionsUpdate",permissions);
    void refresh();
    return ()=>{
      revision.current++;
      meeting.connectedMeetings.removeListener("stateUpdate",update);
      meeting.connectedMeetings.removeListener("changingMeeting",changing);
      meeting.connectedMeetings.removeListener("meetingChanged",changed);
      meeting.self.permissions.removeListener("permissionsUpdate",permissions);
    };
  },[meeting,refresh]);
  // The active SDK client can change while a move is in flight.
  return {snapshot,error,loading,switching,refresh};
}

/** Host/co-host management using actual connected-meeting state. No room is fabricated locally. */
export function BreakoutPanel({meeting,presets,resolveRoles}:{meeting:BreakoutMeeting;presets?:BreakoutPresets|null;resolveRoles?:ResolveBreakoutRoles}) {
  const {snapshot,error:loadError,loading,refresh,switching}=useBreakouts(meeting);
  const [title,setTitle]=useState("");
  const [pending,setPending]=useState("");
  const busy=useRef(false);
  const [feedback,setFeedback]=useState("");
  const [actionError,setActionError]=useState(false);
  const [target,setTarget]=useState<Record<string,string>>({});
  const [confirm,setConfirm]=useState<string|null>(null);
  const generation=useRef(0);
  useEffect(()=>{generation.current++;setPending("");setFeedback("");busy.current=false;return()=>{generation.current++;};},[meeting]);
  const allowed=canManageBreakouts(meeting),rooms=snapshot?roomList(snapshot):[];
  const current=snapshot?currentRoom(meeting,snapshot):undefined;
  const main=snapshot?.parentMeeting?.id;
  async function run(key:string,fn:()=>Promise<unknown>,message:string) {
    if(busy.current||!allowed)return;
    const revision=generation.current;
    busy.current=true;setPending(key);setFeedback("");setActionError(false);setConfirm(null);
    try {
      await fn();
      if(revision===generation.current){setFeedback(message);await refresh();}
    } catch(e) {
      if(revision===generation.current){setActionError(true);setFeedback(e instanceof Error?e.message:"This action did not work. Refresh before retrying.");await refresh();}
    } finally {if(revision===generation.current){busy.current=false;setPending("");}}
  }
  if(!allowed||!presets||!resolveRoles) return <section aria-label="Breakout rooms" className="rounded-xl border border-line p-3 text-xs text-ink-3"><p className="font-medium text-ink">Breakout rooms</p><p>Breakout management isn't available for this meeting. Rejoin the main meeting to refresh host permissions.</p></section>;
  return <section aria-label="Breakout rooms" className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-[13px] font-semibold">Breakout rooms</h3>
      <button type="button" aria-label="Refresh breakout rooms" disabled={!!pending||loading} onClick={()=>void refresh()} className="grid size-8 place-items-center rounded-lg hover:bg-sunken disabled:opacity-50"><RefreshCw className={loading?"size-4 animate-spin":"size-4"}/></button>
    </div>
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <p className="text-xs text-ink-2">{snapshot?.meetings.length??0} open · Assign participants from the roster; their call moves automatically.</p>
      <form className="flex min-w-0 gap-2" onSubmit={e=>{e.preventDefault();void run("create",async()=>{await createBreakout(meeting,title,presets);setTitle("");},"Breakout room opened.");}}>
        <Input aria-label="Breakout room name" placeholder="Room name" value={title} onChange={e=>setTitle(e.target.value)} maxLength={60} disabled={!!pending||!main} className="min-w-0 flex-1 pointer-coarse:text-base"/>
        <Button type="submit" disabled={!!pending||!title.trim()||!main} size="sm" aria-label="Create room"><Plus className="size-4"/>Create</Button>
      </form>
      {loading&&!snapshot&&<p role="status" className="flex items-center gap-1.5 text-xs"><Loader2 className="size-3.5 animate-spin"/>Reading rooms…</p>}
      {loadError&&<p role="alert" className="text-xs text-bad">{loadError}</p>}
      {!!pending&&<p role="status" className="flex items-center gap-1.5 text-xs"><Loader2 className="size-3.5 animate-spin"/>Waiting for the room service…</p>}
      {feedback&&<p role={actionError?"alert":"status"} className={actionError?"text-xs text-bad":"text-xs text-ink-2"}>{feedback}</p>}
      {switching&&<p role="status" className="text-xs text-ink-2">Switching rooms…</p>}
    </div>
    {snapshot&&rooms.map(room=>{
      const isMain=room.id===main,isCurrent=room.id===current?.id;
      const label=roomLabel(snapshot,room);
      return <div key={room.id} className="min-w-0 space-y-2 rounded-2xl border border-line p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="break-words text-[13px] font-medium">{label}</p><p className="flex items-center gap-1 text-xs text-ink-3"><Users className="size-3"/>{room.participants.length} {room.participants.length===1?"person":"people"}{isCurrent?" · You're here":""}</p></div>
          {!isMain&&!isCurrent&&<button aria-label={`Close ${label}`} type="button" disabled={!!pending} onClick={()=>setConfirm(room.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-bad/10 hover:text-bad"><X className="size-4"/></button>}
        </div>
        {!room.participants.length&&<p className="text-xs text-ink-3">No participants assigned.</p>}
        {room.participants.map((person,i)=>{
          const id=person.customParticipantId;
          const self=id===meeting.self.customParticipantId;
          const destinations=rooms.filter(r=>r.id!==room.id);
          const name=personLabel(person)+(self?" (you)":"");
          return <div key={id||person.id||i} className="space-y-1.5 border-t border-line pt-2">
            <p className="break-words text-xs font-medium">{name}</p>
            {!!id&&destinations.length>0&&<div className="flex min-w-0 items-center gap-1.5">
              <select aria-label={`Destination for ${name}`} value={target[id]&&destinations.some(r=>r.id===target[id])?target[id]:""} onChange={e=>setTarget(v=>({...v,[id]:e.target.value}))} disabled={!!pending} className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[13px] pointer-coarse:text-base"><option value="">Move to…</option>{destinations.map(r=><option key={r.id} value={r.id}>{roomLabel(snapshot,r)}</option>)}</select>
              <button type="button" disabled={!!pending||!destinations.some(r=>r.id===target[id])} onClick={()=>void run(id,()=>moveBreakout(meeting,room.id,target[id],[id],presets,resolveRoles),self?"Switching your room…":"Participant moved.")} className="h-9 shrink-0 rounded-lg border border-line px-2 text-xs font-medium hover:bg-sunken disabled:opacity-40">Move</button>
            </div>}
          </div>;
        })}
        {!isMain&&isCurrent&&main&&<Button type="button" variant="outline" size="sm" disabled={!!pending} onClick={()=>void run("return",()=>moveBreakout(meeting,room.id,main,[meeting.self.customParticipantId],presets,resolveRoles),"Returning to main meeting…")}><ArrowLeft className="size-4"/>Return to main meeting</Button>}
        {confirm===room.id&&<div className="space-y-2 rounded-lg border border-bad/30 p-2 text-xs"><p>Return everyone in this breakout to the main meeting and close it?</p><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="destructive" onClick={()=>void run("close",()=>closeBreakout(meeting,room.id,presets,resolveRoles),"Breakout room closed.")}>Confirm close</Button><Button type="button" size="sm" variant="ghost" onClick={()=>setConfirm(null)}>Cancel</Button></div></div>}
      </div>;
    })}
    {!!snapshot?.meetings.length&&current?.id===main&&<div className="space-y-2">
      {confirm==="all"?<div className="space-y-2 rounded-xl border border-bad/30 p-3 text-xs"><p>Return everyone to the main meeting and close all breakout rooms?</p><div className="flex flex-wrap gap-2"><Button type="button" variant="destructive" size="sm" onClick={()=>void run("close-all",()=>closeAllBreakouts(meeting,presets,resolveRoles),"All requested breakout rooms closed.")}>Confirm close all</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setConfirm(null)}>Cancel</Button></div></div>:<Button type="button" variant="outline" size="sm" disabled={!!pending} onClick={()=>setConfirm("all")} className="w-full">Close all breakout rooms</Button>}
    </div>}
  </section>;
}

/** Current location for every role. Guests join the room only when assigned by a host. */
export function BreakoutStatus({meeting,presets,resolveRoles}:{meeting:BreakoutMeeting;presets?:BreakoutPresets|null;resolveRoles?:ResolveBreakoutRoles}) {
  const {snapshot,switching,refresh}=useBreakouts(meeting);
  const [sending,setSending]=useState(false),[error,setError]=useState("");
  useEffect(()=>{setSending(false);setError("");},[meeting]);
  useEffect(()=>{
    if(!sending)return;
    const timeout=window.setTimeout(()=>{
      setSending(false);setError("The room switch has not been confirmed. Check with your host before retrying.");
      void refresh();
    },12000);
    return()=>window.clearTimeout(timeout);
  },[sending,refresh]);
  if(!snapshot?.meetings.length&&!switching)return null;
  const current=snapshot?currentRoom(meeting,snapshot):undefined;
  const parent=snapshot?.parentMeeting?.id;
  const inside=!!current&&!!parent&&current.id!==parent;
  const canReturn=inside&&canManageBreakouts(meeting)&&!!presets&&!!resolveRoles;
  async function goBack(){
    if(!current||!parent||sending)return;
    setSending(true);setError("");
    try{await moveBreakout(meeting,current.id,parent,[meeting.self.customParticipantId],presets,resolveRoles);}
    catch(e){setSending(false);setError(e instanceof Error?e.message:"Could not return to the main meeting.");await refresh();}
  }
  return <div className="max-w-full rounded-xl border border-line bg-[var(--sv-stage-surface)] px-2.5 py-1.5 text-xs text-ink-2" aria-label="Breakout room status">
    <div className="flex flex-wrap items-center gap-2"><DoorOpen className="size-4 shrink-0"/><span role="status" className="min-w-0 break-words">{switching||sending?"Switching rooms…":inside&&snapshot?roomLabel(snapshot,current):`${snapshot?.meetings.length??0} breakout room${snapshot?.meetings.length===1?"":"s"} open`}</span>
      {canReturn&&!switching&&!sending&&<button type="button" className="rounded-md border border-line px-2 py-1 font-medium text-ink hover:bg-sunken" onClick={()=>void goBack()}>Return to main</button>}
    </div>
    {!inside&&!switching&&!sending&&!canManageBreakouts(meeting)&&<p className="mt-0.5 text-[11px] text-ink-3">Your host will move you when assigned.</p>}
    {inside&&!canReturn&&<p className="mt-0.5 text-[11px] text-ink-3">Ask the host to return you to the main meeting.</p>}
    {error&&<p role="alert" className="mt-1 text-bad">{error}</p>}
  </div>;
}
