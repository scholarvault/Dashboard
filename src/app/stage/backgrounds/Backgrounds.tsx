/**
 * Camera backgrounds: blur or a photo you upload.
 *
 * On compatible desktop WebGPU devices Longpipe provides temporal optical-flow matting. On other browsers Cloudflare's @cloudflare/realtimekit-virtual-background does the work:
 * it finds the person in each frame (a small TensorFlow Lite model it loads
 * from Cloudflare's CDN) and paints the rest. It is loaded only when someone
 * enters the green room; model processing starts only when an effect is requested.
 *
 * Everything stays on this device: the uploaded photo is shrunk to 1280 px
 * and kept in this browser (localStorage), never sent anywhere. Each person
 * has their own photo and choice there, keyed by their account id, so two
 * people signed in on one browser don't see each other's; only the
 * finished video goes out, as with any camera.
 *
 * Needs supported WebGL and WebAssembly (isSupported): current Chrome, Edge, Firefox and
 * Safari 17+ on a Mac. On iOS use local MediaPipe matting through the meeting canvas.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Ban, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {canUseLocalPortrait,appleMobile} from "./LocalSupport";
import { deviceHints } from "../media-quality";
import type { OpticalFlowEffect } from "./OpticalFlow";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Middleware = Parameters<Meeting["self"]["addVideoMiddleware"]>[0];
type Transformer = Awaited<ReturnType<(typeof import("@cloudflare/realtimekit-virtual-background"))["default"]["init"]>>;

export type BgChoice = "none" | "soft-blur" | "blur" | "upload";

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
type CaptureBudget = { track: MediaStreamTrack; previous: MediaTrackConstraints };
type Session = { meeting: Meeting; live: boolean; desired: BgChoice; photo: string | null; middleware: Middleware | null; optical: OpticalFlowEffect | null; transformer: Transformer | null; profileKey: string | null; enhanced: boolean; applied: BgChoice; track: string | null; queue: Promise<void>; running: boolean; failedTrack: string | null; budget: CaptureBudget | null; avoidOptical:string|null };

/** The full landscape mask stays the same; only the camera-sized processing surface
 * is lighter on modest desktops. Leave low-resolution, mobile, portrait and
 * high-resource cameras alone. Never change screen-share or microphone tracks. */
export function effectCaptureConstraints(settings: MediaTrackSettings, hints = deviceHints()): Pick<MediaTrackConstraints, "width" | "height"> | null {
  const {width=0,height=0}=settings;
  const aspect = width && height ? width/height : 0;
  if (hints.mobile || (hints.cores > 8 && (hints.memory === undefined || hints.memory > 8)) || width < 1600 || height < 900 || aspect < 1.7 || aspect > 1.85) return null;
  return {width:{ideal:1280,max:1280},height:{ideal:720,max:720}};
}

async function restoreCapture(s: Session) {
  const b=s.budget;
  if (!b) return;
  // Restore only the previously capped track, never the newly selected one.
  if (b.track.readyState!=="live") {s.budget=null;return;}
  try {
    await b.track.applyConstraints(b.previous);
    s.budget=null;
  } catch {
    // Keep the restoration snapshot so another explicit None can retry.
    throw new Error("restore-capture");
  }
}

async function lightenCapture(s: Session) {
  const track=s.meeting.self.rawVideoTrack;
  if (!track || track.readyState!=="live") return false;
  if (s.budget?.track===track) return true;
  if (s.budget) { // Camera changed: restore the prior track if it is still held by the SDK.
    await restoreCapture(s).catch(()=>{s.budget=null;});
  }
  const settings=track.getSettings();
  const cap=effectCaptureConstraints(settings);
  if (!cap || typeof track.applyConstraints!=="function" || typeof track.getConstraints!=="function") return false;
  const original=track.getConstraints();
  // When the browser didn't report original width/height constraints, restore the
  // original camera's dimensions as an ideal, avoiding an unintended quality drop.
  const previous={...original,width:original.width??{ideal:settings.width},height:original.height??{ideal:settings.height}};
  try {
    await track.applyConstraints({...original,...cap});
    if (s.meeting.self.rawVideoTrack!==track || track.readyState!=="live") return false;
    const changed=track.getSettings();
    if ((changed.width??settings.width??0)>1280 || (changed.height??settings.height??0)>720) {
      await track.applyConstraints(previous).catch(()=>{s.budget={track,previous};});
      return false;
    }
    s.budget={track,previous};return true;
  } catch {
    // Unsupported/overconstrained camera: preserve the original capture and effect.
    return false;
  }
}
/** The bundled MLKit model is square. On capable 16:9 desktops the bundled Meet full model
 * better preserves landscape proportions. Wait for the resized GPU frame before inference:
 * async/deferred readback can apply an older mask to the current camera frame. */
export function backgroundQuality(pipeline: "webgl2"|"canvas2dCpu", hints = deviceHints(), aspect = 16/9, forceSquare = false) {
  const enhanced = pipeline === "webgl2" && !hints.mobile && hints.cores >= 6 && (hints.memory === undefined || hints.memory >= 4);
  const landscape = enhanced && !forceSquare && Number.isFinite(aspect) && aspect >= 1.45 && aspect <= 2.4;
  const model = landscape ? "meet" as const : "mlkit" as const;
  const inputResolution = landscape ? "256x144" as const : "256x256" as const;
  const postProcessingConfig = landscape
    ? { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 1.25, sigmaColor: 0.08 }, coverage: [0.78, 0.97] as [number,number], lightWrapping: 0.1, blendMode: "screen" as const }
    : enhanced ? { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 1.5, sigmaColor: 0.08 }, coverage: [0.45, 0.82] as [number,number], lightWrapping: 0.15, blendMode: "screen" as const }
    : { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 1, sigmaColor: 0.1 }, coverage: [0.5, 0.75] as [number,number], lightWrapping: 0.3, blendMode: "screen" as const };
  return { enhanced, segmentationConfig: { model, inputResolution, backend: "wasmSimd" as const, pipeline, targetFps: pipeline === "canvas2dCpu" ? 18 : landscape ? 24 : enhanced ? 30 : 24, deferInputResizing: !enhanced }, postProcessingConfig };
}
function profileKey(q: ReturnType<typeof backgroundQuality>) {const c=q.segmentationConfig;return `${c.pipeline}:${c.model}:${c.inputResolution}:${c.targetFps}:${c.deferInputResizing}`;}
function cameraAspect(meeting:Meeting) {const s=meeting.self.rawVideoTrack?.getSettings();return s?.width&&s?.height?s.width/s.height:s?.aspectRatio??16/9;}const knownChoices: BgChoice[] = ["none", "soft-blur", "blur", "upload"];

export function useBackground(meeting: Meeting | undefined) {
  const [choice, setChoice] = useState<BgChoice>("none");
  const [desired, setDesired] = useState<BgChoice>("none");
  const [upload, setUpload] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  const [edgeProfile, setEdgeProfile] = useState<"enhanced"|"balanced"|null>(null);
  const [motionQuality,setMotionQuality]=useState(false);
  const [effectEngine,setEffectEngine]=useState<"optical-flow"|"cloudflare"|"local"|null>(null);
  const [photoPreview,setPhotoPreview]=useState<HTMLCanvasElement|null>(null);
  const session = useRef<Session | null>(null);

  function enqueue(s: Session, explicit = false) {
    if (!s.live || (!explicit && s.running)) return s.queue;
    s.running = true;
    s.queue = s.queue.catch(() => {}).then(async () => {
      if (!s.live) return;
      const next = s.desired, id = rawId(s.meeting);
      if (next !== "none" && !id) { setChoice("none"); return; }
      if (!explicit && s.failedTrack === id) return;
      if (!explicit && s.middleware && s.track === id && s.applied === next && processed(s.meeting)) {
        s.track = id; setChoice(next); return;
      }
      setBusy(true); setError("");
      try {
        if (s.middleware) {
          const removed = await s.meeting.self.removeVideoMiddleware(s.middleware);
          if (!removed.success) throw new Error("remove");
          s.middleware = null; s.optical?.dispose(); s.optical = null; s.applied = "none"; s.track = null;
          if (s.live) { setChoice("none"); setEdgeProfile(null);setEffectEngine(null);setPhotoPreview(null); }
        }
        if (!s.live) return;
        if (next === "none") {await restoreCapture(s);setMotionQuality(false);return;}
        // Reuse the Recording Studio's same MediaPipe blur on desktop and iOS.
        // Uploaded photos keep the established desktop GPU mirror path.
        const local=canUseLocalPortrait()&&(appleMobile()||next!=="upload")&&s.avoidOptical!==rawId(s.meeting);
        let VB=local||appleMobile()?null:(await loadLib().catch(()=>null))?.default;
        if (!local && !VB?.isSupported()) throw new Error("unsupported");
        if (!rawId(s.meeting)) return;
        const hints = deviceHints(), aspect = cameraAspect(s.meeting);
        const webkit = /Safari/i.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(navigator.userAgent);
        const opticalCandidate = local || !hints.mobile && "gpu" in navigator && !!s.meeting.self.rawVideoTrack && s.avoidOptical!==rawId(s.meeting);
        let reducedCapture=false;
        // The optical compositor limits its own output; only cap raw capture for the older SDK engine.
        if (opticalCandidate) { if(s.budget) await restoreCapture(s); } else reducedCapture=await lightenCapture(s);
        if (!s.live || !rawId(s.meeting)) return;
        const primary = backgroundQuality(webkit ? "canvas2dCpu" : "webgl2", hints, aspect);
        const profiles = [primary];
        if(primary.segmentationConfig.model === "meet") profiles.push(backgroundQuality("webgl2", hints, aspect, true));
        if(!webkit) profiles.push(backgroundQuality("canvas2dCpu", hints, aspect));
        let applied = false;
        let appliedRawId:string|null=null;
        // Optical-flow matting is only selected where WebGPU is present. Keep the
        // existing tested compatibility path on iOS, mobile and non-WebGPU browsers.
        if (opticalCandidate && s.meeting.self.rawVideoTrack) {
          let optical: OpticalFlowEffect | null = null;
          try {
            const track = s.meeting.self.rawVideoTrack;
            const createEffect = local ? (await import("./LocalPortrait")).createLocalPortrait
              : (await import("./OpticalFlow")).createOpticalFlowEffect;
            await s.meeting.self.setVideoMiddlewareGlobalConfig({disablePerFrameCanvasRendering:true});
            optical = await createEffect(track, next, s.photo, () => {
              if (!s.live || s.optical !== optical) return;
              s.failedTrack = rawId(s.meeting); if(!appleMobile())s.avoidOptical=s.failedTrack;setChoice("none"); setEdgeProfile(null);setEffectEngine(null);setPhotoPreview(null);
              setError(appleMobile()?"The effect stopped. Video is blanked; choose None or retry.":"The effect stopped. Video is blanked; choose None, or retry with the compatibility engine.");
            }, hints.cores <= 8 || (hints.memory !== undefined && hints.memory <= 4) ? "xs" : "medium", () => {
              if(s.live&&s.optical===optical){setEffectEngine("local");setMotionQuality(true);}
            });
            if (!s.live || rawId(s.meeting) !== track.id) { optical.dispose(); return; }
            const mw: Middleware = optical.middleware;
            const result = await s.meeting.self.addVideoMiddleware(mw);
            if (!result.success) throw new Error("attach-optical");
            s.middleware = mw; s.optical = optical;
            for (let n=0;n<30 && s.live && rawId(s.meeting)===track.id && !processed(s.meeting);n++) await delay(100);
            if (!s.live) return;
            if (!processed(s.meeting) || optical.failed() || rawId(s.meeting) !== track.id) throw new Error("optical-track");
            s.enhanced = !local; appliedRawId=track.id; applied=true;
          } catch {
            // If the runtime cannot start, fall back to the existing effects engine.
            // Do not leave an attached, failed canvas or camera clone behind.
            if (s.optical && s.middleware) {
              const removed = await s.meeting.self.removeVideoMiddleware(s.middleware);
              if (!removed.success) throw new Error("remove");
              s.middleware=null; s.optical=null;
            }
            optical?.dispose();
          }
        }
        if(!applied&&!VB&&!appleMobile())VB=(await loadLib().catch(()=>null))?.default;
        if (!applied && !VB?.isSupported()) throw new Error(local?"local-effect":"unsupported");
        if (!applied && opticalCandidate) reducedCapture=await lightenCapture(s);
        for (const q of applied ? [] : profiles) {
          if (!s.live || !rawId(s.meeting)) return;
          try {
            const key=profileKey(q);
            if (!s.transformer || s.profileKey!==key) {
              s.transformer?.destruct(); s.transformer = null; s.profileKey=null;
              await s.meeting.self.setVideoMiddlewareGlobalConfig({ disablePerFrameCanvasRendering: true });
              s.transformer = await VB!.init({ meeting: s.meeting, segmentationConfig: q.segmentationConfig, postProcessingConfig: q.postProcessingConfig });
              s.profileKey=key; s.enhanced = q.enhanced;
            }
            appliedRawId=rawId(s.meeting);
            if (!s.live) return;
            const t = s.transformer!;
            const mw = next === "soft-blur" ? await t.createBackgroundBlurVideoMiddleware(30)
              : next === "blur" ? await t.createBackgroundBlurVideoMiddleware(70)
              : await t.createStaticBackgroundVideoMiddleware(s.photo!);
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
        s.applied = next; s.track = appliedRawId; s.failedTrack = null;
        if (s.live) { setChoice(next); setEffectEngine(s.optical?(local?"local":"optical-flow"):"cloudflare");setPhotoPreview(s.optical?.photoPreview??null); setEdgeProfile(s.enhanced ? "enhanced" : "balanced");setMotionQuality(reducedCapture); }
      } catch (e) {
        if (!s.live) return;
        s.failedTrack = rawId(s.meeting);
        const reason = e instanceof Error ? e.message : "effect";
        if(!s.middleware){try{await restoreCapture(s);setMotionQuality(false);}catch{/* explicit None can retry */}}
        if (reason === "unsupported") setSupported(false);
        setError(reason === "restore-capture" ? "Could not restore the camera quality. Select None again or restart your camera." : reason === "remove" ? "Could not remove the current effect. Turn the camera off and retry." : "The effect could not be applied to the live camera. Try again or turn the camera off for privacy.");
      } finally {
        if (s.live) setBusy(false);
      }
    }).finally(() => { s.running = false; if(s.live && s.desired!=="none" && rawId(s.meeting) && s.track!==rawId(s.meeting) && s.failedTrack!==rawId(s.meeting)) void enqueue(s); });
    return s.queue;
  }

  useEffect(() => {
    if (!meeting) return;
    LEGACY.forEach(k => write(k, null));
    const keys = keysFor(meeting), photo = read(keys.upload), stored = read(keys.choice) as BgChoice;
    const saved = knownChoices.includes(stored) && (stored !== "upload" || photo) ? stored : "none";
    // Retired presets resolve to None; preserve the independently stored personal photo.
    if (stored && stored !== saved) write(keys.choice, saved);
    const s: Session = { meeting, live: true, desired: saved, photo, middleware: null, optical: null, transformer: null, profileKey: null, enhanced: false, applied: "none", track: null, queue: Promise.resolve(), running: false, failedTrack: null, budget: null, avoidOptical:null };
    session.current = s;
    setUpload(photo); setEdgeProfile(null);setEffectEngine(null);setPhotoPreview(null);setMotionQuality(false); setChoice("none"); setDesired(saved); setBusy(false); setError(""); setSupported(null);
    if(canUseLocalPortrait()){setSupported(true);if(saved!=="none")void enqueue(s,true)}
    else void loadLib().then(({default: VB}) => { if (s.live) { const ok = VB.isSupported() && typeof WebAssembly !== "undefined"; setSupported(ok); if (ok && saved !== "none") void enqueue(s, true); } }).catch(() => { if (s.live) setSupported(false); });
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      if (!s.live) return;
      if (!rawId(meeting)) { s.optical?.dispose(); setChoice("none"); setEdgeProfile(null);setEffectEngine(null);setPhotoPreview(null);setMotionQuality(false); s.track=null; s.failedTrack = null; s.avoidOptical=null; return; }
      if (s.desired !== "none") timer = setTimeout(() => void enqueue(s), 350);
    };
    meeting.self.on("videoUpdate", sync); meeting.self.on("roomJoined", sync);
    return () => {
      s.live = false; clearTimeout(timer);
      meeting.self.off("videoUpdate", sync); meeting.self.off("roomJoined", sync);
      void s.queue.catch(() => {}).then(async () => {
        try { if (s.middleware) await meeting.self.removeVideoMiddleware(s.middleware); await restoreCapture(s); } finally { s.optical?.dispose(); s.transformer?.destruct(); }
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
  return { choice, desired, edgeProfile, effectEngine, photoPreview, motionQuality, pending: desired !== "none" && desired !== choice, upload, busy, error, supported, apply, uploadPhoto, removePhoto };
}
export type BackgroundState = ReturnType<typeof useBackground>;

const TILES: { id: Exclude<BgChoice, "upload">; label: string }[] = [
  { id: "none", label: "None" },
  { id: "soft-blur", label: "Slight blur" },
  { id: "blur", label: "Blur" },
];

/** The picker: one row of tiles that wraps; the chosen one has an ink ring. */
export function BackgroundPicker({ bg, className }: { bg: BackgroundState; className?: string }) {
  const file = useRef<HTMLInputElement>(null);
  if (bg.supported === false) {
    const apple=appleMobile();
    return <section className={cn("space-y-2 text-sm", className)} aria-live="polite">
      <h3 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4"/>{apple ? "Portrait blur" : "Camera effects unavailable"}</h3>
      <p className="text-xs leading-relaxed text-ink-2">{apple
        ? "This browser lacks the video processing support needed for backgrounds. Turn on your front camera. Swipe down from the top right to open Control Centre. If video controls appear for this call, tap them and choose Portrait. Check your preview before joining."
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
            ) : (
              <span className={cn("grid size-full place-items-center bg-[linear-gradient(135deg,#D9D3C7,#8E897E)]", t.id === "blur" && "bg-[linear-gradient(135deg,#C9C2B4,#5E5A51)]")}>
                <Sparkles className="size-4 text-white/90" />
              </span>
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
        <Tile label={bg.upload ? "Replace photo" : "Upload your own"} on={false} disabled={bg.busy || bg.supported === null} onClick={() => file.current?.click()}>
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
          bg.effectEngine==="local" && !bg.pending ? bg.motionQuality ? "Lightweight background effect active for smoother motion." : "Live background effect applied on this device." : bg.pending ? "Camera off or effect pending. Turn the camera on to check the live preview." : bg.choice === "upload" && bg.photoPreview ? "Your mirrored self-view keeps photo text readable. The photo stays on this device." : bg.choice === "upload" && bg.effectEngine === "cloudflare" ? "This browser shows the photo as other participants see it. Separate mirrored photo previews require supported WebGPU." : bg.choice !== "none" && bg.effectEngine === "optical-flow" ? "Adaptive background effect active (up to HD). Camera effects stay on your device." : bg.choice !== "none" && bg.motionQuality ? "Smoother effects mode (up to 720p). Normal camera quality returns when effects are off." : bg.choice !== "none" && bg.edgeProfile === "enhanced" ? "Enhanced desktop background effects are active. Your photo stays on this device." : "Done on this device. Your photo isn't uploaded anywhere."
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
      <span className="w-full text-center">{label}</span>
    </button>
  );
}
