/** The live roster, shared by hosts, speakers and viewers. Moderation uses
 * RealtimeKit's permissions and the authorized stage role/name routes. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Check, Crown, Hand, Loader2, Mic, MicOff, MoreHorizontal, PenLine, Pin, PinOff, Presentation, ScreenShareOff, UserMinus, UserRound, Users, Video, VideoOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerPopup, DrawerPanel, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { Input } from "@/components/hairline/input";
import { StatusButton } from "@/components/hairline/status-button";
import { cn } from "@/lib/utils";
import { roleOf, useCanHost, useWaiting, type StageStore } from "./host/HostPanel";
import { askToStop } from "./host/stop-share";
import type { StageIdentity } from "./identity";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Peer = ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];
type Person = Peer | Meeting["self"];
type Tab = "waiting" | "participants" | "viewers";
type Role = "host" | "speaker" | "audience";
type DialogAction = { kind: "rename" | "remove"; person: Person; self: boolean } | {kind:"deny"; id:string; name:string} | {kind:"role"; person:Peer; role:Role; title:string};
type Action = {icon:ReactNode; label:string; run:()=>void; group:"participant"|"moderation"|"role"|"danger"; destructive?:boolean};
const admitStyle = {
  backgroundColor: "color-mix(in srgb, var(--sv-stage-accent) 15%, var(--surface))",
  borderColor: "color-mix(in srgb, var(--sv-stage-accent) 38%, var(--line))",
  color: "var(--sv-stage-accent)",
};
const denyStyle = { backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink-2)" };

export type ParticipantsPanelProps = {
  meeting: Meeting;
  room: string;
  post: StageIdentity["post"];
  stage: StageStore;
  onClose: () => void;
  initialTab?: Tab;
  originalParticipant?: string | null;
  inBreakout?:boolean;
  /** Broadcast delivery to the sender is not guaranteed. Reconnect self after
   * successful server rename, using Room's existing reconnect procedure. */
  onSelfRenamed?: (name: string) => void;
};

function useRoster(meeting: Meeting) {
  const [, tick] = useState(0);
  useEffect(() => {
    const bump = () => tick(n => n + 1);
    type Events = { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    const map = meeting.participants.joined as unknown as Events;
    const self = meeting.self as unknown as Events;
    const events = ["participantJoined", "participantLeft", "participantsCleared", "participantsUpdate", "audioUpdate", "videoUpdate", "screenShareUpdate", "pinned", "unpinned", "stageStatusUpdate", "participantUpdated"];
    const selfEvents = ["audioUpdate", "videoUpdate", "screenShareUpdate", "pinned", "unpinned", "stageStatusUpdate"];
    events.forEach(e => map.on(e, bump));
    selfEvents.forEach(e => self.on(e, bump));
    meeting.self.permissions.on("permissionsUpdate", bump);
    return () => {
      events.forEach(e => map.removeListener(e, bump));
      selfEvents.forEach(e => self.removeListener(e, bump));
      meeting.self.permissions.removeListener("permissionsUpdate", bump);
    };
  }, [meeting]);
  return meeting.participants.joined.toArray().filter(p => p.id !== meeting.self.id);
}


export function ParticipantsPanel({ meeting, room, post, stage, onClose, initialTab, originalParticipant, onSelfRenamed, inBreakout=false }: ParticipantsPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setPortalContainer(panelRef.current?.closest<HTMLElement>(".sv-stage-skin") ?? null);
  }, [meeting]);
  const personRole = (p: Person) => originalParticipant && p.customParticipantId === originalParticipant ? "Host" : roleOf(p);
  const participant = (p: Person) => Boolean(personRole(p)) || p.stageStatus === "ON_STAGE";
  const label = (p: Person) => personRole(p) ?? (p.stageStatus === "ON_STAGE" ? "On stage" : p.stageStatus === "REQUESTED_TO_JOIN_STAGE" ? "Requesting stage access" : p.stageStatus === "ACCEPTED_TO_JOIN_STAGE" ? "Invited to stage" : "Viewer");
  const peers = useRoster(meeting);
  const canHost = useCanHost(meeting);
  const waitlisted = useWaiting(meeting);
  const [tab, setTab] = useState<Tab>(initialTab ?? (participant(meeting.self) ? "participants" : "viewers"));
  const [busy, setBusy] = useState<string | null>(null);
  const lock=useRef(false);
  const [manageId,setManageId]=useState<string|null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [name, setName] = useState("");
  const waiting = canHost ? waitlisted : [];
  const all = [meeting.self, ...peers];
  const participants = all.filter(participant);
  const viewers = all.filter(p => !participant(p));
  const current = tab === "waiting" && !canHost ? (participant(meeting.self) ? "participants" : "viewers") : tab;
  const canModerate = () => Boolean(meeting.self.permissions.kickParticipant);
  const isStillHere = (p: Person) => p.id === meeting.self.id || Boolean(meeting.participants.joined.get(p.id));

  async function perform(key: string, action: () => void | Promise<unknown>, done: string) {
    if (lock.current) return false;
    lock.current=true;
    setBusy(key);
    setNotice(null);
    try {
      const result=await action();
      if(result && typeof result==="object" && "success" in result && result.success===false) throw new Error("The room could not complete this action. Try again.");
      setNotice({ text: done, error: false });
      return true;
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "That action did not work. Try again.", error: true });
      return false;
    } finally {
      lock.current=false;
      setBusy(null);
    }
  }
  const moderate = (p: Peer, run: () => void | Promise<unknown>, done: string) => perform(p.id, () => {
    if (!canModerate() || !isStillHere(p) || personRole(meeting.participants.joined.get(p.id) ?? p) === "Host") throw new Error("This participant can no longer be moderated.");
    return run();
  }, done);
  const changeRole = (p: Peer, role: Role) => moderate(p, async () => {
    if (inBreakout || !meeting.self.permissions.canChangeParticipantPermissions || !p.customParticipantId) throw new Error("You cannot change this participant's role.");
    const reply=await post<{rejoinRequired?:boolean}>("/stage/role", { room, participant: p.customParticipantId, role });
    // A confirmed server-side demotion disconnects the old privileged session.
    // Do not broadcast an automatic reconnect after that kick.
    if(!reply?.rejoinRequired) await meeting.participants.broadcastMessage("sv-role", { participant: p.customParticipantId, role });
  }, role==="audience"?"Role updated. They can rejoin with their new permissions.":"Role updated.");
  const admit = (id: string, yes: boolean) => perform(id, async () => {
    if (!canModerate() || !meeting.participants.waitlisted.get(id)) throw new Error("This waiting-room request is no longer available.");
    if (yes && stage.locked) throw new Error("Unlock this room before admitting anyone.");
    if (yes) return meeting.participants.acceptWaitingRoomRequest(id);
    return meeting.participants.rejectWaitingRoomRequest(id);
  }, yes ? "Participant admitted." : "Request denied.");
  const admitAll = () => perform("waiting-all", async () => {
    if (!canModerate()) throw new Error("You cannot admit participants.");
    if(stage.locked)throw new Error("Unlock this room before admitting anyone.");
    const ids = meeting.participants.waitlisted.toArray().map(p => p.id);
    if (!ids.length) throw new Error("No one is waiting for admission.");
    return meeting.participants.acceptAllWaitingRoomRequest(ids);
  }, "Waiting-room requests admitted.");

  const showRename = (p: Person, self: boolean) => {
    setNotice(null);
    setName(p.name);
    setDialog({ kind: "rename", person: p, self });
  };
  const saveDialog = async () => {
    if (!dialog) return;
    if(dialog.kind==="deny"){if(await admit(dialog.id,false))setDialog(null);return;}
    if(dialog.kind==="role"){if(await changeRole(dialog.person,dialog.role))setDialog(null);return;}
    const { person: p, self, kind } = dialog;
    const clean = name.replace(/\s+/g, " ").trim();
    if (kind === "rename" && (!clean || clean === p.name)) { setDialog(null); return; }
    const success = await perform(p.id, async () => {
      if (!isStillHere(p)) throw new Error("This participant has already left.");
      if (kind === "remove") {
        if (!canModerate() || self || personRole(meeting.participants.joined.get(p.id) ?? p) === "Host") throw new Error("This participant cannot be removed.");
        return (p as Peer).kick();
      }
      if (inBreakout || (!self && !canModerate()) || !p.customParticipantId) throw new Error("You cannot rename this participant.");
      await post("/stage/rename", { room, participant: p.customParticipantId, name: clean });
      if (self && onSelfRenamed) onSelfRenamed(clean);
      else await meeting.participants.broadcastMessage("sv-rename", { participant: p.customParticipantId, name: clean });
    }, kind === "rename" ? "Name updated." : "Participant removed.");
    if (success) setDialog(null);
  };

  function actions(p:Person):Action[] {
    const self=p.id===meeting.self.id, remote=p as Peer, role=personRole(p);
    const mod=canHost&&!self&&role!=="Host";
    const result:Action[]=[];
    const add=(icon:ReactNode,label:string,run:()=>void,group:Action["group"]="participant",destructive=false)=>result.push({icon,label,run,group,destructive});
    if(!inBreakout&&p.customParticipantId&&(self||canHost))add(<PenLine/>,self?"Rename yourself":"Rename",()=>showRename(p,self));
    if(canHost&&p.stageStatus==="ON_STAGE"&&(self||role!=="Host"))add(p.isPinned?<PinOff/>:<Pin/>,p.isPinned?"End spotlight":self?"Spotlight me":"Spotlight",()=>void perform(p.id,()=>{if(!canModerate()||!isStillHere(p))throw new Error("Spotlight is no longer available.");return p.isPinned?p.unpin():p.pin();},p.isPinned?"Spotlight ended.":"Spotlight updated."));
    if(mod){
      if(p.audioEnabled)add(<MicOff/>,"Mute microphone",()=>void moderate(remote,()=>remote.disableAudio(),"Microphone muted."),"moderation");
      if(p.videoEnabled)add(<VideoOff/>,"Turn camera off",()=>void moderate(remote,()=>remote.disableVideo(),"Camera turned off."),"moderation");
      if(p.screenShareEnabled)add(<ScreenShareOff/>,"Stop presenting",()=>void moderate(remote,()=>askToStop(meeting,p.id),"Stop-presenting request sent."),"moderation");
      if(p.stageStatus==="ON_STAGE"&&role!=="Co-host")add(<Presentation/>,"Move off stage",()=>void moderate(remote,()=>meeting.stage.kick([p.userId]),"Participant moved off stage."),"moderation");
      if(p.stageStatus!=="ON_STAGE"&&p.stageStatus!=="ACCEPTED_TO_JOIN_STAGE")add(<Presentation/>,p.stageStatus==="REQUESTED_TO_JOIN_STAGE"?"Let on stage":"Invite on stage",()=>void moderate(remote,()=>meeting.stage.grantAccess([p.userId]),"Invitation sent."),"moderation");
      if(!inBreakout&&meeting.self.permissions.canChangeParticipantPermissions&&p.customParticipantId){
        const roleAction=(next:Role,title:string)=>{setNotice(null);setDialog({kind:"role",person:remote,role:next,title});};
        if(role!=="Co-host")add(<Mic/>,role==="Speaker"?"Make viewer":"Make speaker",()=>roleAction(role==="Speaker"?"audience":"speaker",role==="Speaker"?"Make viewer":"Make speaker"),"role");
        add(<Crown/>,role==="Co-host"?"Remove co-host role":"Make co-host",()=>roleAction(role==="Co-host"?"audience":"host",role==="Co-host"?"Remove co-host role":"Make co-host"),"role");
      }
      add(<UserMinus/>,"Remove from meeting",()=>{setNotice(null);setDialog({kind:"remove",person:remote,self:false});},"danger",true);
    }
    return result;
  }
  function row(p: Person) {
    const self=p.id===meeting.self.id, role=personRole(p), items=actions(p);
    return <li key={p.id} className="flex min-w-0 items-center gap-2 px-3 py-3">
      <Face name={p.name} picture={p.picture}/>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-[13px] font-semibold text-ink" title={p.name}>{p.name||"Participant"}{self&&<span className="font-normal text-ink-3"> (you)</span>}</p>
        <p className={cn("mt-0.5 text-[12px] leading-snug text-ink-3",(role==="Host"||role==="Co-host")&&"font-medium text-ink-2")}>{label(p)}{p.isPinned?" · Spotlighted":""}</p>
        <div className="mt-1 flex items-center gap-1.5 text-ink-3 max-sm:flex sm:hidden">
          {stage.hands.some(h=>h.userId===p.userId)&&<Hand className="size-3.5 text-brand-ink" aria-label="Hand raised"/>}
          {p.audioEnabled?<Mic className="size-3.5 text-ink-2" aria-label="Microphone on"/>:<MicOff className="size-3.5" aria-label="Microphone off"/>}
          {p.videoEnabled?<Video className="size-3.5 text-ink-2" aria-label="Camera on"/>:<VideoOff className="size-3.5" aria-label="Camera off"/>}
        </div>
      </div>
      <span className="hidden shrink-0 items-center gap-1.5 text-ink-3 sm:flex">
        {stage.hands.some(h=>h.userId===p.userId)&&<Hand className="size-4 text-brand-ink" aria-label="Hand raised"/>}
        {p.audioEnabled?<Mic className="size-4 text-ink-2" aria-label="Microphone on"/>:<MicOff className="size-4" aria-label="Microphone off"/>}
        {p.videoEnabled?<Video className="size-4 text-ink-2" aria-label="Camera on"/>:<VideoOff className="size-4" aria-label="Camera off"/>}
      </span>
      {items.length>0&&<>
        <button type="button" aria-label={`More actions for ${p.name||"participant"}`} disabled={!!busy} onClick={()=>setManageId(p.id)} className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-line px-2 text-xs font-medium text-ink-2 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:hidden">{busy===p.id?<Loader2 className="size-4 animate-spin motion-reduce:animate-none"/>:<MoreHorizontal className="size-4"/>}Manage</button>
        <div className="hidden sm:block">
          <Menu>
            <MenuTrigger aria-label={`More actions for ${p.name||"participant"}`} disabled={!!busy} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11">{busy===p.id?<Loader2 className="size-4 animate-spin motion-reduce:animate-none"/>:<MoreHorizontal className="size-5"/>}</MenuTrigger>
            <MenuPopup portalProps={{container:portalContainer}} align="end" className="w-56 max-w-[calc(100vw-24px)]">
              {items.map((a,i)=><ReactAction key={a.label} separator={i>0&&items[i-1].group!==a.group} action={a} disabled={!!busy}/>)}
            </MenuPopup>
          </Menu>
        </div>
      </>}
    </li>;
  }
  const managed=all.find(p=>p.id===manageId);
  const managedActions=managed?actions(managed):[];
  const roster = (people: Person[], empty: string) => people.length ? <ul className="divide-y divide-line rounded-2xl border border-line">{people.map(row)}</ul> : <Empty icon={<Users />} title={empty} />;

  return <aside ref={panelRef} aria-label="Participants" className="flex h-full min-w-0 flex-col overflow-hidden bg-surface" aria-busy={!!busy}>
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2">
      <Users className="size-5 shrink-0 text-ink-2" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-ink">Participants</h2>
        <p className="text-xs text-ink-3">{all.length} in the meeting{waiting.length ? ` · ${waiting.length} waiting` : ""}</p>
      </div>
      <button type="button" aria-label="Close participants" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"><X className="size-4" /></button>
    </header>
    {inBreakout&&<p className="shrink-0 border-b border-line px-4 py-2 text-xs text-ink-3">Return to the main meeting to change meeting-wide roles or names. Local breakout media controls still work.</p>}
    <Tabs value={current} onValueChange={(v) => setTab(v as Tab)} className="min-h-0 min-w-0 flex-1 gap-0">
      <TabsList variant="underline" activateOnFocus aria-label="Participant groups" className={cn("grid w-full shrink-0 gap-0 border-b border-line px-2 py-1 [&_[data-slot=tab-indicator]]:bg-[var(--sv-stage-accent)]", canHost ? "grid-cols-3" : "grid-cols-2")}>
        {canHost && <GroupTab value="waiting" caption="Waiting room" count={waiting.length} attention={waiting.length > 0}/>}
        <GroupTab value="participants" caption="Participants" count={participants.length}/>
        <GroupTab value="viewers" caption="Viewers" count={viewers.length}/>
      </TabsList>
      {busy && <div role="status" className="mx-4 mt-3 flex shrink-0 items-center gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-xs text-ink-2"><Loader2 className="size-4 animate-spin motion-reduce:animate-none"/>Updating the room…</div>}
      {notice && <div role={notice.error ? "alert" : "status"} className={cn("mx-4 mt-3 shrink-0 rounded-xl border px-3 py-2 text-xs", notice.error ? "border-bad/40 bg-bad/10 text-bad" : "border-line bg-sunken text-ink-2")}>{notice.text}</div>}
      {canHost && <TabsPanel value="waiting" className="min-h-0 overflow-y-auto overscroll-y-contain p-4">
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-[13px] text-ink-3">{waiting.length} {waiting.length === 1 ? "person" : "people"} waiting for admission</p>
          {waiting.length > 0 && <Button variant="outline" size="sm" style={admitStyle} className="pointer-coarse:min-h-11 hover:brightness-110" disabled={!!busy||stage.locked} onClick={() => void admitAll()}>Admit all</Button>}
        </div>
        {waiting.length ? <ul className="divide-y divide-line rounded-2xl border border-line">
          {waiting.map(w => <li key={w.id} className="flex min-w-0 flex-wrap items-center gap-2.5 px-3 py-3">
            <Face name={w.name} picture={w.picture}/>
            <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-ink" title={w.name}>{w.name}</p><p className="text-xs text-ink-3">Waiting to join</p></div>
            <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:justify-end">
              <Button variant="outline" size="sm" style={denyStyle} className="pointer-coarse:min-h-11 hover:brightness-125" disabled={!!busy} aria-label={`Deny ${w.name}`} onClick={() => {setNotice(null);setDialog({kind:"deny",id:w.id,name:w.name});}}>Deny</Button>
              <Button variant="outline" size="sm" style={admitStyle} className="pointer-coarse:min-h-11 hover:brightness-110" disabled={!!busy||stage.locked} aria-label={`Admit ${w.name}`} onClick={() => void admit(w.id,true)}><Check className="size-3.5"/> Admit</Button>
            </div>
          </li>)}
        </ul> : <Empty icon={<UserRound/>} title="No one is waiting" detail="New join requests will appear here."/>}
      </TabsPanel>}
      <TabsPanel value="participants" className="min-h-0 overflow-y-auto overscroll-y-contain p-4">
        {roster(participants, "No speakers or hosts here yet.")}
      </TabsPanel>
      <TabsPanel value="viewers" className="min-h-0 overflow-y-auto overscroll-y-contain p-4">
        {roster(viewers, "No viewers here yet.")}
      </TabsPanel>
    </Tabs>
    <Drawer open={!!manageId} onOpenChange={open=>{if(!open)setManageId(null)}}>
      <DrawerPopup showBar portalProps={{container:portalContainer}} backdropClassName="backdrop-blur-none bg-black/45" className="border-line bg-surface">
        <DrawerPanel className="max-h-[min(75dvh,700px)] overflow-y-auto overscroll-y-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-3 flex items-center gap-3">
            {managed&&<Face name={managed.name} picture={managed.picture}/>}
            <div className="min-w-0 flex-1"><DrawerTitle className="break-words text-base">{managed?.name||"Participant unavailable"}</DrawerTitle><DrawerDescription className="text-xs">{managed?label(managed):"This person has left the room."}</DrawerDescription></div>
            <button type="button" aria-label="Close participant actions" onClick={()=>setManageId(null)} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 focus-visible:ring-2 focus-visible:ring-ring"><X className="size-5"/></button>
          </div>
          {managedActions.length?managedActions.map((a,i)=><div key={a.label} className={cn(i>0&&managedActions[i-1].group!==a.group&&"mt-2 border-t border-line pt-2")}>
            {i===0||managedActions[i-1].group!==a.group?<p className="px-2 py-1 text-xs font-medium text-ink-3">{({participant:"Participant",moderation:"Stage & media",role:"Meeting role",danger:"Remove"})[a.group]}</p>:null}
            <button type="button" disabled={!!busy} onClick={()=>{setManageId(null);a.run()}} className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-ink hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",a.destructive&&"text-bad")}>{a.icon}{a.label}</button>
          </div>):<p className="py-3 text-sm text-ink-3">There are no available actions for this participant.</p>}
        </DrawerPanel>
      </DrawerPopup>
    </Drawer>
    <Dialog open={!!dialog} onOpenChange={(open) => { if (!open && !busy) setDialog(null); }}>
      {dialog && <DialogPopup portalProps={{ container: portalContainer }} className="max-sm:pb-[env(safe-area-inset-bottom)]">
        <form className="min-h-0 overflow-y-auto" onSubmit={e => { e.preventDefault(); void saveDialog(); }}>
          <DialogHeader>
            <DialogTitle>{dialog.kind==="rename"?"Change display name":dialog.kind==="deny"?"Deny admission?":dialog.kind==="role"?dialog.title+"?":"Remove participant?"}</DialogTitle>
            <DialogDescription>{dialog.kind==="rename"?"This name is only used in this meeting.":dialog.kind==="deny"?`${dialog.name} will not be admitted to the meeting.`:dialog.kind==="role"?dialog.role==="host"?`${dialog.person.name} will be able to moderate this meeting as a co-host.`:dialog.role==="speaker"?`${dialog.person.name} will receive speaker permissions.`:`${dialog.person.name} will become a viewer and may need to rejoin.`:`${dialog.person.name} will be removed from this meeting.`}</DialogDescription>
          </DialogHeader>
          <div className="px-6 py-2">
            {dialog.kind === "rename" && <Input autoFocus aria-label="Display name" value={name} maxLength={60} onValueChange={setName} className="w-full pointer-coarse:text-base"/>}
            {notice?.error && <p role="alert" className="mt-2 text-sm text-bad">{notice.text}</p>}
          </div>
          <DialogFooter variant="bare">
            <Button variant="outline" type="button" disabled={!!busy} onClick={() => setDialog(null)}>Cancel</Button>
            {dialog.kind === "rename" ? <StatusButton type="submit" status={busy ? "pending" : "idle"} disabled={!!busy || !name.trim()} labels={{idle:"Save name",pending:"Saving name"}}/> : <Button type="submit" variant={dialog.kind==="role"&&dialog.role!=="audience"?"default":"destructive"} disabled={!!busy}>{busy?"Updating…":dialog.kind==="deny"?"Deny admission":dialog.kind==="role"?dialog.title:"Remove participant"}</Button>}
          </DialogFooter>
        </form>
      </DialogPopup>}
    </Dialog>
  </aside>;
}
function GroupTab({ value, caption, count, attention }: { value: Tab; caption: string; count: number; attention?: boolean }) {
  return <TabsTab value={value} className="flex h-auto min-h-12 min-w-0 flex-col gap-0.5 whitespace-normal px-1 py-1.5 text-center text-[11px] leading-tight data-active:text-[var(--sv-stage-accent)] sm:text-xs">
    <span>{caption}</span><span className={cn("num rounded-full px-2 py-0.5 text-[11px] leading-none", attention ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-3")}>{count}</span>
  </TabsTab>;
}
function Face({ name, picture }: { name: string; picture?: string }) {
  const initials = (name || "?").trim().split(/\s+/).filter(Boolean).slice(0,2).map(word => word[0]).join("").toUpperCase();
  return picture ? <img src={picture} alt="" className="size-9 shrink-0 rounded-full object-cover" /> : <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">{initials}</span>;
}
function Empty({ icon, title, detail }: { icon: ReactNode; title: string; detail?: string }) {
  return <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-8 text-center">
    <span className="grid size-11 place-items-center rounded-full bg-sunken text-ink-3 [&_svg]:size-5">{icon}</span>
    <p className="text-sm font-medium text-ink">{title}</p>{detail && <p className="text-xs text-ink-3">{detail}</p>}
  </div>;
}

function ReactAction({separator,action,disabled}:{separator:boolean;action:Action;disabled:boolean}){
  return <>{separator&&<MenuSeparator/>}<MenuItem className="pointer-coarse:min-h-11" disabled={disabled} variant={action.destructive?"destructive":"default"} onClick={action.run}>{action.icon}{action.label}</MenuItem></>;
}
