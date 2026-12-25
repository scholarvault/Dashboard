/**
 * Camera backgrounds: blur, a few of ours, or a photo you upload.
 *
 * Cloudflare's own @cloudflare/realtimekit-virtual-background does the work:
 * it finds the person in each frame (a small TensorFlow Lite model it loads
 * from Cloudflare's CDN) and paints the rest. It is loaded only when someone
 * enters the green room; model processing starts only when an effect is requested.
 *
 * Everything stays on this device: the uploaded photo is shrunk to 1280 px
 * and kept in this browser (localStorage), never sent anywhere. Each person
 * has their own photo and choice there, keyed by their account id, so two
 * people signed in on one browser don't see each other's; only the
 * finished video goes out, as with any camera. Our backgrounds are painted on
 * a canvas here, so there are no image files to host.
 *
 * Needs supported WebGL and WebAssembly (isSupported): current Chrome, Edge, Firefox and
 * Safari 17+ on a Mac. The installed SDK rejects iOS; the picker says so.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Ban, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { deviceHints } from "../media-quality";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Middleware = Parameters<Meeting["self"]["addVideoMiddleware"]>[0];
type Transformer = Awaited<ReturnType<(typeof import("@cloudflare/realtimekit-virtual-background"))["default"]["init"]>>;

export type BgChoice = "none" | "soft-blur" | "blur" | "paper" | "study" | "dusk" | "upload";

/**
 * Storage keys for one person. The call's participant id is "<account id>:<role>", so the
 * account part stays the same in every room and role. The old keys, shared by everyone on the
 * browser, are dropped rather than handed to whoever joins next.
 */
const keysFor = (meeting: Meeting) => {
  const who = (meeting.self.customParticipantId ?? meeting.self.userId ?? "").split(":")[0] || "anon";
  return { choice: `sv:stage-bg:${who}`, upload: `sv:stage-bg-upload:${who}` };
};
const LEGACY = ["sv:stage-bg", "sv:stage-bg-upload"];

/** Our backgrounds, painted at 1280×720 in the app's colours: quiet, so the speaker stays the subject. */
function paint(kind: "paper" | "study" | "dusk") {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const g = c.getContext("2d")!;
  const glow = (x: number, y: number, r: number, from: string, to: string) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    g.fillStyle = grad;
    g.fillRect(0, 0, 1280, 720);
  };
  if (kind === "paper") {
    glow(420, 260, 1100, "#FBF9F5", "#E9E5DD");
    // A shelf line low on the wall, as in a reading room.
    g.fillStyle = "rgba(27,26,23,0.06)";
    g.fillRect(0, 560, 1280, 6);
  } else if (kind === "study") {
    glow(900, 200, 1200, "#3A3630", "#141310");
    g.fillStyle = "rgba(250,248,244,0.035)";
    for (let x = 80; x < 1280; x += 160) g.fillRect(x, 0, 2, 720);
  } else {
    glow(1040, 120, 1000, "#6B4A22", "#1B1A17");
    glow(1040, 120, 380, "rgba(224,161,69,0.35)", "rgba(224,161,69,0)");
  }
  return c.toDataURL("image/jpeg", 0.9);
}

/** Shrinks a photo to at most 1280 px on either side, as JPEG, so it fits in this browser's storage. */
async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.85);
}

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* full or blocked: the choice just isn't remembered */
  }
};

let lib: Promise<typeof import("@cloudflare/realtimekit-virtual-background")> | null = null;
const loadLib = () => (lib ??= import("@cloudflare/realtimekit-virtual-background").catch(error => { lib = null; throw error; }));

/**
 * The background on this person's camera. Remembers the choice on this device and puts it
 * back on the next meeting (and after a reconnect).
 */
// The SDK's square segmentation model supports both portrait and landscape input.
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const rawId = (m: Meeting) => m.self.videoEnabled && m.self.rawVideoTrack?.readyState === "live" ? m.self.rawVideoTrack.id : null;
const processed = (m: Meeting) => Boolean(rawId(m) && m.self.videoTrack?.readyState === "live" && m.self.videoTrack.id !== rawId(m));
type Session = { meeting: Meeting; live: boolean; desired: BgChoice; photo: string | null; middleware: Middleware | null; transformer: Transformer | null; enhanced: boolean; applied: BgChoice; track: string | null; queue: Promise<void>; running: boolean; failedTrack: string | null };
export function backgroundQuality(pipeline: "webgl2"|"canvas2dCpu", hints = deviceHints()) {
  const enhanced = pipeline === "webgl2" && !hints.mobile && hints.cores >= 6 && (hints.memory === undefined || hints.memory >= 4);
  return { enhanced, segmentationConfig: { model: "mlkit" as const, inputResolution: "256x256" as const, backend: "wasmSimd" as const, pipeline, targetFps: enhanced ? 30 : pipeline === "canvas2dCpu" ? 18 : 24, deferInputResizing: true }, postProcessingConfig: enhanced ? { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 1.5, sigmaColor: 0.08 }, coverage: [0.45, 0.82] as [number,number], lightWrapping: 0.15, blendMode: "screen" as const } : { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 1, sigmaColor: 0.1 }, coverage: [0.5, 0.75] as [number,number], lightWrapping: 0.3, blendMode: "screen" as const } };
}
const knownChoices: BgChoice[] = ["none", "soft-blur", "blur", "paper", "study", "dusk", "upload"];

export function useBackground(meeting: Meeting | undefined) {
  const [choice, setChoice] = useState<BgChoice>("none");
  const [desired, setDesired] = useState<BgChoice>("none");
  const [upload, setUpload] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  const [edgeProfile, setEdgeProfile] = useState<"enhanced"|"balanced"|null>(null);
  const session = useRef<Session | null>(null);
  const urls = useRef<Partial<Record<"paper" | "study" | "dusk", string>>>({});

  function enqueue(s: Session, explicit = false) {
    if (!s.live || (!explicit && s.running)) return s.queue;
    s.running = true;
    s.queue = s.queue.catch(() => {}).then(async () => {
      if (!s.live) return;
      const next = s.desired, id = rawId(s.meeting);
      if (next !== "none" && !id) { setChoice("none"); return; }
      if (!explicit && s.failedTrack === id) return;
      if (!explicit && s.middleware && s.applied === next && processed(s.meeting)) {
        s.track = id; setChoice(next); return;
      }
      setBusy(true); setError("");
      try {
        if (s.middleware) {
          const removed = await s.meeting.self.removeVideoMiddleware(s.middleware);
          if (!removed.success) throw new Error("remove");
          s.middleware = null; s.applied = "none"; s.track = null;
          if (s.live) { setChoice("none"); setEdgeProfile(null); }
        }
        if (!s.live || next === "none") return;
        const { default: VB } = await loadLib();
        if (!VB.isSupported()) throw new Error("unsupported");
        if (!rawId(s.meeting)) return;
        const pipelines = s.transformer ? [null, "canvas2dCpu"] as const : ["webgl2", "canvas2dCpu"] as const;
        let applied = false;
        for (const pipeline of pipelines) {
          if (!s.live || !rawId(s.meeting)) return;
          try {
            if (pipeline !== null) {
              s.transformer?.destruct(); s.transformer = null;
              await s.meeting.self.setVideoMiddlewareGlobalConfig({ disablePerFrameCanvasRendering: true });
              const actualPipeline = /Safari/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(navigator.userAgent) ? "canvas2dCpu" : pipeline;
              const q = backgroundQuality(actualPipeline);
              s.transformer = await VB.init({ meeting: s.meeting, segmentationConfig: q.segmentationConfig, postProcessingConfig: q.postProcessingConfig });
              s.enhanced = q.enhanced;
            }
            if (!s.live) return;
            const t = s.transformer!;
            const mw = next === "soft-blur" ? await t.createBackgroundBlurVideoMiddleware(30)
              : next === "blur" ? await t.createBackgroundBlurVideoMiddleware(70)
              : await t.createStaticBackgroundVideoMiddleware(next === "upload" ? s.photo! : (urls.current[next] ??= paint(next)));
            if (!s.live || !rawId(s.meeting)) return;
            const result = await s.meeting.self.addVideoMiddleware(mw);
            if (!result.success) throw new Error("attach");
            s.middleware = mw;
            // A successful API response alone does not guarantee a processed camera track.
            for (let n = 0; n < 30 && s.live && rawId(s.meeting) && !processed(s.meeting); n++) await delay(100);
            if (!s.live) return;
            if (!rawId(s.meeting)) return;
            if (!processed(s.meeting)) throw new Error("track");
            applied = true; break;
          } catch {
            if (s.middleware) {
              const removed = await s.meeting.self.removeVideoMiddleware(s.middleware);
              if (!removed.success) throw new Error("remove");
              s.middleware = null;
            }
          }
        }
        if (!applied) throw new Error("effect");
        s.applied = next; s.track = rawId(s.meeting); s.failedTrack = null;
        if (s.live) { setChoice(next); setEdgeProfile(s.enhanced ? "enhanced" : "balanced"); }
      } catch (e) {
        if (!s.live) return;
        s.failedTrack = rawId(s.meeting);
        const reason = e instanceof Error ? e.message : "effect";
        if (reason === "unsupported") setSupported(false);
        setError(reason === "remove" ? "Could not remove the current effect. Turn the camera off and retry." : "The effect could not be applied to the live camera. Try again or turn the camera off for privacy.");
      } finally {
        if (s.live) setBusy(false);
      }
    }).finally(() => { s.running = false; });
    return s.queue;
  }

  useEffect(() => {
    if (!meeting) return;
    LEGACY.forEach(k => write(k, null));
    const keys = keysFor(meeting), photo = read(keys.upload), stored = read(keys.choice) as BgChoice;
    const saved = knownChoices.includes(stored) && (stored !== "upload" || photo) ? stored : "none";
    const s: Session = { meeting, live: true, desired: saved, photo, middleware: null, transformer: null, enhanced: false, applied: "none", track: null, queue: Promise.resolve(), running: false, failedTrack: null };
    session.current = s;
    setUpload(photo); setEdgeProfile(null); setChoice("none"); setDesired(saved); setBusy(false); setError(""); setSupported(null);
    void loadLib().then(({default: VB}) => { if (s.live) { const ok = VB.isSupported() && typeof WebAssembly !== "undefined"; setSupported(ok); if (ok && saved !== "none") void enqueue(s, true); } }).catch(() => { if (s.live) setSupported(false); });
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      if (!s.live) return;
      if (!rawId(meeting)) { setChoice("none"); s.failedTrack = null; return; }
      if (s.desired !== "none") timer = setTimeout(() => void enqueue(s), 350);
    };
    meeting.self.on("videoUpdate", sync); meeting.self.on("roomJoined", sync);
    return () => {
      s.live = false; clearTimeout(timer);
      meeting.self.off("videoUpdate", sync); meeting.self.off("roomJoined", sync);
      void s.queue.catch(() => {}).then(async () => {
        try { if (s.middleware) await meeting.self.removeVideoMiddleware(s.middleware); } finally { s.transformer?.destruct(); }
      }).catch(() => {});
    };
  }, [meeting]);

  async function apply(next: BgChoice, image = upload) {
    const s = session.current;
    if (!s || s.meeting !== meeting || !s.live) return;
    s.desired = next; s.photo = image; s.failedTrack = null;
    setDesired(next); setError(""); write(keysFor(s.meeting).choice, next);
    await enqueue(s, true);
  }
  async function uploadPhoto(file: File) {
    const s = session.current;
    if (!s || !s.live) return;
    setBusy(true);
    try {
      const url = await shrink(file);
      if (!s.live) return;
      setUpload(url); write(keysFor(s.meeting).upload, url); await apply("upload", url);
    } catch { if (s.live) setError("That file isn't a photo this browser can read. Try a JPG or PNG."); }
    finally { if (s.live) setBusy(false); }
  }
  async function removePhoto() {
    const s = session.current;
    if (!s || !s.live) return;
    if (s.desired === "upload" || s.applied === "upload") await apply("none");
    if (!s.live || s.applied === "upload") return;
    setUpload(null); s.photo = null; write(keysFor(s.meeting).upload, null);
  }
  return { choice, desired, edgeProfile, pending: desired !== "none" && desired !== choice, upload, busy, error, supported, apply, uploadPhoto, removePhoto };
}
export type BackgroundState = ReturnType<typeof useBackground>;

const TILES: { id: Exclude<BgChoice, "upload">; label: string }[] = [
  { id: "none", label: "None" },
  { id: "soft-blur", label: "Slight blur" },
  { id: "blur", label: "Blur" },
  { id: "paper", label: "Reading room" },
  { id: "study", label: "Study" },
  { id: "dusk", label: "Dusk" },
];

/** The picker: one row of tiles that wraps; the chosen one has an ink ring. */
export function BackgroundPicker({ bg, className }: { bg: BackgroundState; className?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [thumbs] = useState(() => ({ paper: paint("paper"), study: paint("study"), dusk: paint("dusk") }));
  if (bg.supported === false) {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return <section className={cn("space-y-2 text-sm", className)} aria-live="polite">
      <h3 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4"/>{apple ? "Portrait blur" : "Camera effects unavailable"}</h3>
      <p className="text-xs leading-relaxed text-ink-2">{apple
        ? "In-app backgrounds are unavailable on iPhone and iPad. Turn on your front camera. Swipe down from the top right to open Control Centre. If video controls appear for this call, tap them and choose Portrait. Check your preview before joining."
        : "This browser does not support in-app backgrounds. Try a different browser or your device’s camera effects."}</p>
      {apple && <p className="text-xs text-ink-2">If Portrait is missing, this call cannot use blur. Switch off the camera for privacy.</p>}
    </section>;
  }
  return (
    <div className={cn("space-y-2", className)}>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Camera background">
        {TILES.map((t) => (
          <Tile key={t.id} label={t.label} on={bg.choice === t.id} disabled={bg.busy || (t.id !== "none" && bg.supported === null)} onClick={() => void bg.apply(t.id)}>
            {t.id === "none" ? (
              <Ban className="size-4 text-ink-3" />
            ) : t.id === "soft-blur" || t.id === "blur" ? (
              <span className={cn("grid size-full place-items-center bg-[linear-gradient(135deg,#D9D3C7,#8E897E)]", t.id === "blur" && "bg-[linear-gradient(135deg,#C9C2B4,#5E5A51)]")}>
                <Sparkles className="size-4 text-white/90" />
              </span>
            ) : (
              <img src={thumbs[t.id]} alt="" className="size-full object-cover" />
            )}
          </Tile>
        ))}
        {bg.upload && (
          <div className="relative">
            <Tile label="Your photo" on={bg.choice === "upload"} disabled={bg.busy || bg.supported === null} onClick={() => void bg.apply("upload")}>
              <img src={bg.upload} alt="" className="size-full object-cover" />
            </Tile>
            <button
              type="button"
              aria-label="Remove your photo"
              title="Remove your photo"
              disabled={bg.busy}
              onClick={() => void bg.removePhoto()}
              className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border border-line bg-surface text-ink-2 transition hover:bg-bad hover:text-white hover:border-bad disabled:opacity-50"
            >
              <X className="size-3" />
            </button>
          </div>
        )}
        <Tile label={bg.upload ? "Replace photo" : "Upload"} on={false} disabled={bg.busy || bg.supported === null} onClick={() => file.current?.click()}>
          <ImagePlus className="size-4 text-ink-2" />
        </Tile>
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void bg.uploadPhoto(f);
        }}
      />
      <p className="flex min-h-4 items-center gap-1.5 text-xs text-ink-3" aria-live="polite">
        {bg.busy ? (
          <>
            <Loader2 className="size-3 animate-spin" /> Applying… the first time takes a few seconds
          </>
        ) : bg.error ? (
          <span className="text-bad">{bg.error}</span>
        ) : (
          bg.pending ? "Camera off or effect pending. Turn the camera on to check the live preview." : bg.choice !== "none" && bg.edgeProfile === "enhanced" ? "Enhanced desktop edge refinement is active. Your photo stays on this device." : "Done on this device. Your photo isn't uploaded anywhere."
        )}
      </p>
    </div>
  );
}

function Tile({ children, label, on, disabled, onClick }: { children: React.ReactNode; label: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="group flex flex-col items-center gap-1 text-[11px] text-ink-2 disabled:opacity-50"
    >
      <span className={cn("grid aspect-video w-full place-items-center overflow-hidden rounded-lg border border-line bg-sunken transition", on ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "group-hover:border-line-strong")}>{children}</span>
      <span className="w-full truncate text-center">{label}</span>
    </button>
  );
}
