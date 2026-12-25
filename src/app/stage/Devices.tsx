/**
 * Device pickers beside the mic and camera buttons.
 *
 * The kit's own caret menu puts speakers in the microphone list with no labels (you see
 * "Headphones" and "HDMI" among the mics). Ours keeps them apart: Microphone and Speaker as two
 * labelled lists, with a test sound for the speaker, and a Camera list on the camera's caret.
 * The test plays one of the meeting sounds through the speaker you picked; the meeting sounds
 * follow that choice too.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Check, ChevronUp, Mic, Video, Volume2 } from "lucide-react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { setSoundOutput, testSpeaker } from "./sound/sounds";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Kind = "audio" | "speaker" | "video";

/** The browser default is the real output until the SDK selects a particular device. */
export function selectedSpeakerId(meeting: Meeting): string {
  return meeting.self.getCurrentDevices().speaker?.deviceId || "default";
}
function announceSpeaker(meeting: Meeting) {
  const deviceId = selectedSpeakerId(meeting);
  window.dispatchEvent(new CustomEvent("sv:stage-speaker", { detail: { meeting, deviceId } }));
  return deviceId;
}
const NAME: Record<Kind, string> = { audio: "Microphone", speaker: "Speaker", video: "Camera" };
const ICON = { audio: Mic, speaker: Volume2, video: Video };

/** Keep aliases recognizable; they may follow different Windows system routes. */
export function deviceLabel(device: Pick<MediaDeviceInfo,"label"|"deviceId">, kind: Kind, i: number) {
  const name = device.label.replace(/^(Default|Communications) - /i,"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,"");
  const alias = device.deviceId === "default" ? "System default" : device.deviceId === "communications" ? "Communications default" : "";
  return alias ? name ? `${alias} · ${name}` : alias : name || `${NAME[kind]} ${i + 1}`;
}

/** Read actual SDK state; do not make a failed selection appear checked. */
function useDevices(meeting: Meeting, kinds: Kind[], open: boolean) {
  const [lists, setLists] = useState<Partial<Record<Kind, MediaDeviceInfo[]>>>({});
  const [current, setCurrent] = useState<Partial<Record<Kind, string>>>({});
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const readCurrent = () => {
    const now = meeting.self.getCurrentDevices();
    setCurrent(Object.fromEntries(kinds.map(k => [k, k === "speaker" ? selectedSpeakerId(meeting) : now[k]?.deviceId || "default"])));
  };
  useEffect(() => {
    if (!open) return;
    let gone = false;
    const read = async () => {
      const get = { audio: () => meeting.self.getAudioDevices(), speaker: () => meeting.self.getSpeakerDevices(), video: () => meeting.self.getVideoDevices() };
      const got = await Promise.all(kinds.map(k => get[k]().catch(() => [] as MediaDeviceInfo[])));
      if (gone) return;
      setLists(Object.fromEntries(kinds.map((k, i) => [k, got[i]])));
      readCurrent();
    };
    const onDevice = ({ device, preview }: { device: MediaDeviceInfo; preview?: boolean }) => {
      if (preview) return;
      readCurrent();
      if (device.kind === "audiooutput") announceSpeaker(meeting);
    };
    readCurrent();
    void read();
    navigator.mediaDevices?.addEventListener("devicechange", read);
    meeting.self.on("deviceUpdate", onDevice);
    return () => {
      gone = true;
      navigator.mediaDevices?.removeEventListener("devicechange", read);
      meeting.self.removeListener("deviceUpdate", onDevice);
    };
    // kinds is a constant per caret.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting, open]);
  const pick = async (kind: Kind, d: MediaDeviceInfo) => {
    // Synchronous lock also prevents rapid double clicks before React renders disabled buttons.
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      await meeting.self.setDevice(d);
      const actual = kind === "speaker" ? selectedSpeakerId(meeting) : meeting.self.getCurrentDevices()[kind]?.deviceId || "default";
      readCurrent();
      if (kind === "speaker") {
        announceSpeaker(meeting);
        try {
          await setSoundOutput(actual);
        } catch {
          setError("Speaker selected. Meeting-cue output could not be switched; use Test speaker to check it.");
          return;
        }
      }
      if (actual !== (d.deviceId || "default")) {
        setError(`${NAME[kind]} follows the browser's current device. Check the selected row.`);
      }
    } catch {
      readCurrent();
      setError(`Could not set this ${NAME[kind].toLowerCase()}. Check your browser and system device settings, then try again.`);
    } finally {
      pending.current = false; setBusy(false);
    }
  };
  return { lists, current, pick, busy, error };
}

function List({ kind, devices, current, onPick, busy }: { kind: Kind; devices: MediaDeviceInfo[]; current?: string; onPick: (d: MediaDeviceInfo) => void; busy: boolean }) {
  const Icon = ICON[kind];
  return (
    <section className="space-y-0.5">
      <h3 className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
        <Icon className="size-3.5" /> {NAME[kind]}
      </h3>
      {devices.length ? (
        <>
        {current === "default" && !devices.some(d => !d.deviceId || d.deviceId === "default") && <p className="flex items-center gap-2 px-2 py-2 text-xs"><Check className="size-4"/>System default</p>}
        {devices.map((d, i) => {
          const on = (d.deviceId || "default") === current;
          return (
            <button
              key={d.deviceId || `${d.label}-${i}`}
              type="button"
              role="menuitemradio"
              aria-checked={on}
              disabled={busy}
              onClick={() => onPick(d)}
              className={cn("flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-white/10", on ? "font-medium text-ink" : "text-ink-2")}
            >
              <span className="grid size-4 shrink-0 place-items-center">{on && <Check className="size-4" />}</span>
              <span className="min-w-0 flex-1 truncate">{deviceLabel(d, kind, i)}</span>
            </button>
          );
        })}
        </>
      ) : (
        <p className="px-2 py-1.5 text-xs text-ink-3">{kind === "speaker" ? "System default · managed by this browser." : "None found. Check the browser's permission."}</p>
      )}
    </section>
  );
}

/** Read native capture/output sizes without starting another camera or inventing a 4K label. */
export function cameraResolution(meeting: Meeting) {
  if (!meeting.self.videoEnabled) return null;
  const dimensions = (track?: MediaStreamTrack | null) => {
    if (!track || track.readyState !== "live") return null;
    const {width,height}=track.getSettings();
    return width && height ? `${width} × ${height}` : null;
  };
  const capture=dimensions(meeting.self.rawVideoTrack),output=dimensions(meeting.self.videoTrack);
  return capture ? {capture,output:output??capture} : null;
}
/** The caret beside the mic (microphone and speaker) or the camera. */
export function DeviceCaret({ meeting, kind, container }: { meeting: Meeting; kind: "mic" | "camera"; container: React.RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false);
  const kinds: Kind[] = kind === "mic" ? ["audio", "speaker"] : ["video"];
  const { lists, current, pick, busy, error } = useDevices(meeting, kinds, open);
  const [resolution,setResolution]=useState<ReturnType<typeof cameraResolution>>(null);
  useEffect(()=>{
    if(!open||kind!=="camera")return;
    const read=()=>setResolution(cameraResolution(meeting));read();
    meeting.self.on("videoUpdate",read);const timer=setInterval(read,1000);
    return()=>{clearInterval(timer);meeting.self.off("videoUpdate",read);};
  },[meeting,open,kind]);
  const [test, setTest] = useState<{busy:boolean;message:string;failed:boolean}>({busy:false,message:"",failed:false});
  async function runTest() {
    if (test.busy || busy) return;
    setTest({busy:true,message:"Testing selected speaker…",failed:false});
    try {
      await testSpeaker(selectedSpeakerId(meeting));
      setTest({busy:false,message:"Test tone sent to the selected output. Did you hear it?",failed:false});
    } catch (e) {
      setTest({busy:false,message:e instanceof Error?e.message:"Speaker test failed. Check your sound settings.",failed:true});
    }
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<button type="button" aria-label={kind === "mic" ? "Microphone and speaker" : "Camera"} className={cn("-ml-1 grid h-10 w-6 place-items-center rounded-lg text-ink-2 hover:bg-white/10 hover:text-ink max-sm:hidden", open && "bg-white/15 text-ink")} />}
      >
        <ChevronUp className="size-4" />
      </PopoverTrigger>
      <PopoverPopup side="top" align="start" sideOffset={12} portalProps={{ container }} className="w-80 max-w-[calc(100vw-1rem)] rounded-2xl border-white/15 bg-[var(--sv-stage-surface)] p-1.5 shadow-[0_16px_48px_-12px_rgb(0_0_0/0.8)] sm:backdrop-blur-xl">
        <div className="max-h-[60vh] space-y-1 overflow-y-auto" role="menu">
          {kinds.map((k, i) => (
            <div key={k} className={cn(i > 0 && "border-t border-white/10 pt-1")}>
              <List kind={k} devices={lists[k] ?? []} current={current[k]} busy={busy||test.busy} onPick={(d) => void pick(k, d)} />
              {k === "speaker" && (
                <button type="button" disabled={busy||test.busy} onClick={() => void runTest()} className="ml-8 mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-medium text-ink hover:bg-white/10">
                  <Volume2 className="size-3.5" /> {test.busy?"Testing…":"Test speaker"}
                </button>
              )}
            </div>
          ))}
          {kind === "camera" && <div className="mx-2 border-t border-line px-1 py-2 text-xs text-ink-2" aria-live="polite">
            {resolution ? <><p className="font-medium">Local camera: {resolution.capture}</p>{resolution.output!==resolution.capture && <p>Effect output: {resolution.output}</p>}<p className="mt-0.5 text-ink-3">Actual call quality also depends on your connection and device.</p></> : <p>Turn on the camera to check its current resolution.</p>}
          </div>}
          {error && <p role="alert" className="px-2 py-2 text-xs text-bad">{error}</p>}
          {test.message && <p role={test.failed?"alert":"status"} className={cn("px-2 py-2 text-xs",test.failed?"text-bad":"text-ink-2")}>{test.message}</p>}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
