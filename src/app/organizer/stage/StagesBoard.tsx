/**
 * Virtual Stage (the platform's own, Cloudflare RealtimeKit): four numbers, your meetings, then each conference's
 * stage. Demo data on: the example editions. Off: the same layout from conference_live_sessions per edition you run
 * and your stage_meetings (worker /real/platform/stage). Start stage, Rehearse and Copy join link open or copy the
 * real /meet/<room>; tokens come from /api/stage/token when the room opens.
 */
import { useState } from "react";
import { withStageWorkspace } from "@/app/stage/return-workspace";
import { useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, CircleDot, Copy, FileText, Mic, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/hairline/toast-stack";
import { Tag } from "@/widgets/kit";
import { StageFilter } from "./StageFilter";
import { RecordingArchiveLauncher } from "@/app/stage/host/RecordingPanel";
import { useDemo } from "@/app/demo";
import { MeetingsPanel } from "@/preview/organizer/Meetings";
import { openConference } from "../conferences";
import { stagePhase, useStage, type StageEdition } from "@/app/real/platform";

type F = "all" | "live" | "upcoming" | "done";

export function StagesPage() {
  const [demo] = useDemo();
  return <div className="grid gap-4">
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="min-w-0 flex-1 basis-60"><h2 className="font-semibold">Speaker recordings</h2>
        <p className="mt-1 text-xs text-ink-2">Send speakers a private studio link to record slides or a shared screen with their camera and microphone. They save and send the finished video. The link gives no meeting access.</p>
      </div>
      <Button size="sm" variant="outline" render={<a href="/record-talk" target="_blank" rel="noopener"/>}>Open studio ↗</Button>
      <Button size="sm" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+"/record-talk");toast.success("Recorder link copied")}catch{toast.error("Open the recorder and copy its address.")}}}><Copy/>Copy studio link</Button>
    </section>
    {demo?<SampleStages/>:<RealStages/>}
  </div>;
}

function Stat({ k, v, s, Icon }: { k: string; v: string; s: string; Icon: typeof Radio }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <span className="grid size-9 place-items-center rounded-lg bg-sunken text-ink-2">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-ink-3">{k}</p>
        <p className="num truncate text-lg font-semibold text-ink">
          {v} <span className="text-xs font-normal text-ink-3">{s}</span>
        </p>
      </div>
    </div>
  );
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "No date yet");
const roomOf = (e: StageEdition) => e.room || e.slug;

function EditionArchive({edition}:{edition:StageEdition}) {
  const rooms=edition.rooms?.length?[...new Map(edition.rooms.map(r=>[r.room,r])).values()]:(edition.room?[{room:edition.room,main:true,scheduledAt:null}]:[]);
  const [selected,setSelected]=useState(rooms.find(r=>r.main)?.room??rooms[0]?.room??"");
  const room=rooms.find(r=>r.room===selected)?.room??rooms[0]?.room;
  if(!room)return null;
  return <div className="space-y-2 border-t border-line pt-3">
    {rooms.length>1&&<label className="block text-xs text-ink-2">Recording room
      <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-2 text-sm" value={room} onChange={e=>setSelected(e.target.value)}>
        {rooms.map((r,i)=><option key={r.room} value={r.room}>{r.main?"Main stage":`Session room ${i+1}`} · {r.room}</option>)}
      </select>
    </label>}
    <RecordingArchiveLauncher key={room} room={room}/>
  </div>;
}
function RealStages() {
  const [f, setF] = useState<F>("all");
  const q = useStage();
  const navigate = useNavigate();
  const eds = q.data?.editions ?? [];
  const live = eds.filter((e) => stagePhase(e) === "live");
  const upcoming = eds.filter((e) => stagePhase(e) === "upcoming").sort((a, b) => (a.starts ?? "").localeCompare(b.starts ?? ""));
  const done = eds.filter((e) => stagePhase(e) === "done").sort((a, b) => (b.starts ?? "").localeCompare(a.starts ?? ""));
  const liveMeetings = (q.data?.meetings ?? []).filter((m) => m.status === "live").length;
  const replays = done.reduce((n, e) => n + e.recorded, 0);
  const next = upcoming[0];
  const copy = (e: StageEdition) => {
    void navigator.clipboard?.writeText(`${window.location.origin}/meet/${roomOf(e)}`).catch(() => undefined);
    toast("Join link copied");
  };
  const open = (room: string) => window.open(withStageWorkspace(`/meet/${room}`), "_blank", "noopener");
  const onTheDay = (e: StageEdition) => {
    if (e.live) return true;
    if (!e.starts) return false;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const s = new Date(e.starts).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const en = new Date(e.ends ?? e.starts).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return today >= s && today <= en;
  };
  const go = (slug: string, page: string) => {
    openConference(slug);
    void navigate({ to: "/$space/$page", params: { space: "organize", page } });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat k="Open rooms" v={String(live.length + liveMeetings)} s={live.length + liveMeetings ? "available to join" : "none open"} Icon={Radio} />
        <Stat k="Upcoming" v={String(upcoming.length)} s={next ? `${next.short} · ${new Date(next.starts ?? "").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "none booked"} Icon={CalendarDays} />
        <Stat k="Concluded" v={String(done.length)} s={replays ? `${replays} replays kept` : "no replays kept"} Icon={Check} />
        {/* Delegates in a room right now: zero is true when nothing is live; while live, the room itself shows it. */}
        <Stat k="Connected" v={live.length + liveMeetings ? "–" : "0"} s="delegates" Icon={CircleDot} />
      </div>
      <MeetingsPanel />
      <StageFilter
        value={f}
        onChange={setF}
        options={[
          { value: "all", label: "All", count: eds.length },
          { value: "live", label: "Live", count: live.length },
          { value: "upcoming", label: "Upcoming", count: upcoming.length },
          { value: "done", label: "Concluded", count: done.length },
        ]}
      />
      {q.isLoading ? (
        <div className="h-40 animate-pulse rounded-xl border border-line bg-surface" aria-busy />
      ) : eds.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-paper p-6 text-center text-[13px] text-ink-3">No conference has a stage yet. Sessions you create for a conference show here, with a live dot on the day.</div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
          {(f === "all" || f === "live" || f === "upcoming") &&
            [...(f === "upcoming" ? [] : live), ...(f === "live" ? [] : upcoming)].map((e) => {
              const isLive = stagePhase(e) === "live";
              const ready = onTheDay(e);
              return (
                <div key={e.slug} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                  <div className="flex items-center justify-between">
                    <Tag className="bg-sunken text-ink-2">{e.short}</Tag>
                    {isLive ? <Tag className="bg-bad-wash text-bad">Live now</Tag> : <Tag className="bg-info-wash text-info">Upcoming</Tag>}
                  </div>
                  <p className="text-[15px] font-semibold text-ink">{e.name}</p>
                  <p className="text-xs text-ink-3">
                    {day(e.starts)} · host: {e.host ?? "not set"} · {e.sessions ? `${e.sessions} ${e.sessions === 1 ? "room" : "rooms"} planned` : "no rooms yet"}
                  </p>
                  <p className="rounded-lg bg-sunken/60 px-3 py-2 text-xs text-ink-2">Stage opens for speakers one hour before the first session. Delegates see a Live row in their menu then.</p>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <Button size="sm" variant="outline" onClick={() => open(`${e.slug}-rehearsal`)}>
                      <Mic /> Rehearse
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => copy(e)}>
                      <Copy /> Copy join link
                    </Button>
                    <Button size="sm" className="col-span-2 sm:ml-auto" disabled={!ready} onClick={() => open(roomOf(e))}>
                      {isLive ? "Rejoin stage" : ready ? "Start stage" : "Start stage · on the day"}
                    </Button>
                  </div>
                </div>
              );
            })}
          {(f === "all" || f === "done") &&
            done.map((e) => (
              <div key={e.slug} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  <Tag className="bg-sunken text-ink-2">{e.short}</Tag>
                  <Tag className="bg-brand-wash text-brand-ink">Concluded · archived</Tag>
                </div>
                <p className="text-[15px] font-semibold text-ink">{e.name}</p>
                <p className="text-xs text-ink-3">
                  {day(e.starts)} · {e.recorded ? `${e.sessions} sessions kept, ${e.recorded} with replays` : `${e.sessions} ${e.sessions === 1 ? "session" : "sessions"} · no recorded sessions`}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => window.open(`/c/${e.slug}`, "_blank", "noopener")}>
                    <FileText /> Conference page
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => go(e.slug, "credentials")}>
                    Credentials
                  </Button>
                </div>
                <EditionArchive edition={e}/>
              </div>
            ))}
        </div>
      )}
      <p className="text-[11px] text-ink-3">Built on Cloudflare RealtimeKit. In the menu this lives inside the edition group once a stage is scheduled, with a live dot on the day.</p>
    </div>
  );
}

/** Demo data on: the example editions (creator's dev server only). */
function SampleStages() {
  const [f, setF] = useState<F>("all");
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat k="Live now" v="0" s="off-air" Icon={Radio} />
        <Stat k="Upcoming" v="1" s="ICDS 2027 · 20 Feb" Icon={CalendarDays} />
        <Stat k="Concluded" v="2" s="replays kept" Icon={Check} />
        <Stat k="Connected" v="0" s="delegates" Icon={CircleDot} />
      </div>
      <MeetingsPanel samples />
      <StageFilter
        value={f}
        onChange={setF}
        options={[
          { value: "all", label: "All", count: 3 },
          { value: "live", label: "Live", count: 0 },
          { value: "upcoming", label: "Upcoming", count: 1 },
          { value: "done", label: "Concluded", count: 2 },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        {(f === "all" || f === "upcoming") && (
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <Tag className="bg-sunken text-ink-2">ICDS</Tag>
              <Tag className="bg-info-wash text-info">Upcoming</Tag>
            </div>
            <p className="text-[15px] font-semibold text-ink">International Conference on Data Systems 2027</p>
            <p className="text-xs text-ink-3">20 Feb 2027 · host: General chair · 3 rooms planned</p>
            <p className="rounded-lg bg-sunken/60 px-3 py-2 text-xs text-ink-2">Stage opens for speakers one hour before the first session. Delegates see a Live row in their menu then.</p>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button size="sm" variant="outline">
                <Mic /> Rehearse
              </Button>
              <Button size="sm" variant="ghost">
                <Copy /> Copy join link
              </Button>
              <Button size="sm" className="col-span-2 sm:ml-auto" disabled>
                Start stage · on the day
              </Button>
            </div>
          </div>
        )}
        {(f === "all" || f === "done") &&
          ["Research Integrity and Responsible AI Summit 2026", "AI in Healthcare and Clinical Research 2026"].map((t, i) => (
            <div key={t} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <Tag className="bg-sunken text-ink-2">{i ? "AIH" : "RAI"}</Tag>
                <Tag className="bg-brand-wash text-brand-ink">Concluded · archived</Tag>
              </div>
              <p className="text-[15px] font-semibold text-ink">{t}</p>
              <p className="text-xs text-ink-3">{i ? "22 Aug 2026 · no recorded sessions" : "14 Nov 2026 · 69 sessions kept with replays"}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline">
                  <FileText /> Proceedings
                </Button>
                <Button size="sm" variant="outline">
                  Credentials
                </Button>
              </div>
            </div>
          ))}
      </div>
      <p className="text-[11px] text-ink-3">Built on Cloudflare RealtimeKit. In the menu this lives inside the edition group once a stage is scheduled, with a live dot on the day.</p>
    </div>
  );
}
