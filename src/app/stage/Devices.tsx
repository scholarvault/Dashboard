/**
 * Device pickers beside the mic and camera buttons.
 *
 * The kit's own caret menu puts speakers in the microphone list with no labels (you see
 * "Headphones" and "HDMI" among the mics). Ours keeps them apart: Microphone and Speaker as two
 * labelled lists, with a test sound for the speaker, and a Camera list on the camera's caret.
 * The test plays one of the meeting sounds through the speaker you picked; the meeting sounds
 * follow that choice too.
 */
import { useEffect, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Check, ChevronUp, Mic, Video, Volume2 } from "lucide-react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { play, setSoundOutput } from "./sound/sounds";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Kind = "audio" | "speaker" | "video";

/** The devices of each kind, and which one is in use; re-read on plug and unplug. */
function useDevices(meeting: Meeting, kinds: Kind[], open: boolean) {
  const [lists, setLists] = useState<Partial<Record<Kind, MediaDeviceInfo[]>>>({});
  const [current, setCurrent] = useState<Partial<Record<Kind, string>>>({});
  useEffect(() => {
    if (!open) return;
    let gone = false;
    const read = async () => {
      const get = { audio: () => meeting.self.getAudioDevices(), speaker: () => meeting.self.getSpeakerDevices(), video: () => meeting.self.getVideoDevices() };
      const got = await Promise.all(kinds.map((k) => get[k]().catch(() => [] as MediaDeviceInfo[])));
      if (gone) return;
      setLists(Object.fromEntries(kinds.map((k, i) => [k, got[i]])));
      const now = meeting.self.getCurrentDevices() as Partial<Record<Kind, MediaDeviceInfo | undefined>>;
      setCurrent(Object.fromEntries(kinds.map((k) => [k, now[k]?.deviceId ?? ""])));
    };
    void read();
    navigator.mediaDevices?.addEventListener("devicechange", read);
    return () => {
      gone = true;
      navigator.mediaDevices?.removeEventListener("devicechange", read);
    };
    // kinds is a constant per caret
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting, open]);
  const pick = async (kind: Kind, d: MediaDeviceInfo) => {
    setCurrent((c) => ({ ...c, [kind]: d.deviceId }));
    await meeting.self.setDevice(d).catch(() => {});
    if (kind === "speaker") setSoundOutput(d.deviceId);
  };
  return { lists, current, pick };
}

const NAME: Record<Kind, string> = { audio: "Microphone", speaker: "Speaker", video: "Camera" };
const ICON = { audio: Mic, speaker: Volume2, video: Video };
// Browsers add "Default - " and "Communications - " copies of the real device: keep the names short.
// Before the browser has mic or camera permission it gives no names: number them instead.
const tidy = (label: string, kind: Kind, i: number) => label.replace(/^(Default|Communications) - /, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "") || `${NAME[kind]} ${i + 1}`;

function List({ kind, devices, current, onPick }: { kind: Kind; devices: MediaDeviceInfo[]; current?: string; onPick: (d: MediaDeviceInfo) => void }) {
  const Icon = ICON[kind];
  return (
    <section className="space-y-0.5">
      <h3 className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
        <Icon className="size-3.5" /> {NAME[kind]}
      </h3>
      {devices.length ? (
        devices.map((d, i) => {
          const on = d.deviceId === current;
          return (
            <button
              key={d.deviceId || d.label}
              type="button"
              role="menuitemradio"
              aria-checked={on}
              onClick={() => onPick(d)}
              className={cn("flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-white/10", on ? "font-medium text-ink" : "text-ink-2")}
            >
              <span className="grid size-4 shrink-0 place-items-center">{on && <Check className="size-4" />}</span>
              <span className="min-w-0 flex-1 truncate">{tidy(d.label, kind, i)}</span>
            </button>
          );
        })
      ) : (
        <p className="px-2 py-1.5 text-xs text-ink-3">{kind === "speaker" ? "This browser picks the speaker for you." : "None found. Check the browser's permission."}</p>
      )}
    </section>
  );
}

/** The caret beside the mic (microphone and speaker) or the camera. */
export function DeviceCaret({ meeting, kind, container }: { meeting: Meeting; kind: "mic" | "camera"; container: React.RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false);
  const kinds: Kind[] = kind === "mic" ? ["audio", "speaker"] : ["video"];
  const { lists, current, pick } = useDevices(meeting, kinds, open);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<button type="button" aria-label={kind === "mic" ? "Microphone and speaker" : "Camera"} className={cn("-ml-1 grid h-10 w-6 place-items-center rounded-lg text-ink-2 hover:bg-white/10 hover:text-ink max-sm:hidden", open && "bg-white/15 text-ink")} />}
      >
        <ChevronUp className="size-4" />
      </PopoverTrigger>
      <PopoverPopup side="top" align="start" sideOffset={12} portalProps={{ container }} className="w-80 max-w-[calc(100vw-1rem)] rounded-2xl border-white/15 bg-[#2E2B26] sm:bg-[#2E2B26]/95 p-1.5 shadow-[0_16px_48px_-12px_rgb(0_0_0/0.8)] sm:backdrop-blur-xl">
        <div className="max-h-[60vh] space-y-1 overflow-y-auto" role="menu">
          {kinds.map((k, i) => (
            <div key={k} className={cn(i > 0 && "border-t border-white/10 pt-1")}>
              <List kind={k} devices={lists[k] ?? []} current={current[k]} onPick={(d) => void pick(k, d)} />
              {k === "speaker" && (
                <button type="button" onClick={() => play("admitted", true)} className="ml-8 mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-medium text-ink hover:bg-white/10">
                  <Volume2 className="size-3.5" /> Test speaker
                </button>
              )}
            </div>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
