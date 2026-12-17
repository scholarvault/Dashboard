/**
 * Camera backgrounds: blur, a few of ours, or a photo you upload.
 *
 * Cloudflare's own @cloudflare/realtimekit-virtual-background does the work:
 * it finds the person in each frame (a small TensorFlow Lite model it loads
 * from Cloudflare's CDN) and paints the rest. It is loaded only when someone
 * first picks a background, so the room doesn't carry it otherwise.
 *
 * Everything stays on this device: the uploaded photo is shrunk to 1280 px
 * and kept in this browser (localStorage), never sent anywhere. Each person
 * has their own photo and choice there, keyed by their account id, so two
 * people signed in on one browser don't see each other's; only the
 * finished video goes out, as with any camera. Our backgrounds are painted on
 * a canvas here, so there are no image files to host.
 *
 * Needs WebGL2 and WebAssembly (isSupported): current Chrome, Edge, Firefox and
 * Safari 17+ on a Mac. The library says no to every iPhone and iPad; the picker says so.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Ban, ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";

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

/** Shrinks a photo to at most 1280 px wide, as JPEG, so it fits in this browser's storage. */
async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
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
const loadLib = () => (lib ??= import("@cloudflare/realtimekit-virtual-background"));

/**
 * The background on this person's camera. Remembers the choice on this device and puts it
 * back on the next meeting (and after a reconnect).
 */
/**
 * Sharper edges than the library's defaults (ML Kit at a square 256 x 256,
 * which squashes a 16:9 camera picture).
 *  - Google Meet's full landscape model at 256 x 144: the same shape as the
 *    camera, so hair and shoulders keep their outline. Cheaper per frame too
 *    (36,864 pixels against 65,536).
 *  - The joint bilateral filter snaps the mask to colour edges in the real
 *    frame; a wider reach (sigmaSpace 2) follows hair and fingers further.
 *  - A narrower coverage band turns "probably you" into "you" sooner, so the
 *    edge is crisper and the background doesn't bleed through at the rim.
 *  - Less light wrapping: at 0.3 the blurred background glowed round the head.
 * Safari falls back to the library's canvas pipeline on its own.
 */
const SEGMENTATION = { model: "meet", inputResolution: "256x144", backend: "wasmSimd", pipeline: "webgl2", targetFps: 30 } as const;
const EDGES = { smoothSegmentationMask: true, jointBilateralFilter: { sigmaSpace: 2, sigmaColor: 0.1 }, coverage: [0.55, 0.72] as [number, number], lightWrapping: 0.15, blendMode: "screen" } as const;

export function useBackground(meeting: Meeting | undefined) {
  // Known only once the call says who this is: until then, nothing is chosen.
  const [choice, setChoice] = useState<BgChoice>("none");
  const [upload, setUpload] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  const transformer = useRef<{ meeting: Meeting; t: Transformer } | null>(null);
  const current = useRef<Middleware | null>(null);
  const urls = useRef<Partial<Record<"paper" | "study" | "dusk", string>>>({});

  async function apply(next: BgChoice, image = upload) {
    if (!meeting) return;
    setBusy(true);
    setError("");
    try {
      if (current.current) await meeting.self.removeVideoMiddleware(current.current);
      current.current = null;
      if (next !== "none") {
        const { default: VB } = await loadLib();
        if (!VB.isSupported()) throw new Error("unsupported");
        if (transformer.current?.meeting !== meeting) {
          // The library draws each frame itself: faster and sharper than the SDK's per-frame canvas.
          await meeting.self.setVideoMiddlewareGlobalConfig({ disablePerFrameCanvasRendering: true });
          transformer.current = { meeting, t: await VB.init({ meeting, segmentationConfig: SEGMENTATION, postProcessingConfig: EDGES }) };
        }
        const t = transformer.current.t;
        const mw =
          next === "soft-blur" ? await t.createBackgroundBlurVideoMiddleware(30)
          : next === "blur" ? await t.createBackgroundBlurVideoMiddleware(70)
          : await t.createStaticBackgroundVideoMiddleware(next === "upload" ? image! : (urls.current[next] ??= paint(next)));
        await meeting.self.addVideoMiddleware(mw);
        current.current = mw;
      }
      setChoice(next);
      write(keysFor(meeting).choice, next);
    } catch (e) {
      const unsupported = e instanceof Error && e.message === "unsupported";
      if (unsupported) setSupported(false);
      setError(unsupported ? "This browser can't change backgrounds. Chrome, Edge, Firefox and Safari 17 or later can." : "The background didn't load. Try again.");
      setChoice("none");
    } finally {
      setBusy(false);
    }
  }

  // Put the remembered background back on each new meeting object (a new call or a reconnect).
  useEffect(() => {
    if (!meeting) return;
    current.current = null;
    void loadLib().then(({ default: VB }) => setSupported(VB.isSupported()));
    LEGACY.forEach((k) => write(k, null));
    const keys = keysFor(meeting);
    const photo = read(keys.upload);
    const saved = (read(keys.choice) as BgChoice) || "none";
    setUpload(photo);
    setChoice("none");
    if (saved !== "none" && (saved !== "upload" || photo)) void apply(saved, photo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting]);

  async function uploadPhoto(file: File) {
    if (!meeting) return;
    setBusy(true);
    try {
      const url = await shrink(file);
      setUpload(url);
      write(keysFor(meeting).upload, url);
      await apply("upload", url);
    } catch {
      setError("That file isn't a photo this browser can read. Try a JPG or PNG.");
      setBusy(false);
    }
  }

  /** Deletes this person's photo from the browser; if it's on the camera, the camera goes back to no background. */
  async function removePhoto() {
    if (!meeting) return;
    if (choice === "upload") await apply("none");
    setUpload(null);
    write(keysFor(meeting).upload, null);
  }

  return { choice, upload, busy, error, supported, apply, uploadPhoto, removePhoto };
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
  return (
    <div className={cn("space-y-2", className)}>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Camera background">
        {TILES.map((t) => (
          <Tile key={t.id} label={t.label} on={bg.choice === t.id} disabled={bg.busy || (t.id !== "none" && bg.supported === false)} onClick={() => void bg.apply(t.id)}>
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
            <Tile label="Your photo" on={bg.choice === "upload"} disabled={bg.busy || bg.supported === false} onClick={() => void bg.apply("upload")}>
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
        <Tile label={bg.upload ? "Replace photo" : "Upload"} on={false} disabled={bg.busy || bg.supported === false} onClick={() => file.current?.click()}>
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
        ) : bg.supported === false ? (
          // RealtimeKit's background library turns itself off on iPhone and iPad (its isSupported() says no to iOS),
          // so the tiles stay greyed; say why instead of leaving them silent (17 Dec 2026).
          /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
            ? "Blur and backgrounds aren't available on iPhone and iPad yet. They work on a computer and on Android."
            : "This browser can't change backgrounds. Chrome, Edge, Firefox and Safari 17 or later can."
        ) : (
          "Done on this device. Your photo isn't uploaded anywhere."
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
