/**
 * Desktop WebGPU background matting (Longpipe, pinned + self-hosted weights).
 * The SDK's output is fail-open; do not expose that stream directly to RealtimeKit.
 * Instead, the only published surface is our guarded canvas. Start with a black
 * surface until the effect is ready; blank it on any engine fault or frame stall.
 * This is a visual effect, not a face/anonymity or privacy guarantee.
 */
import { EffectsPipeline, type BackgroundInput } from "longpipe";

type EffectChoice = "soft-blur" | "blur" | "upload";
type Timers = { setTimeout(cb: () => void, ms: number): number; clearTimeout(id: number): void };
type Middleware = (args: { canvas: HTMLCanvasElement; WorkerTimers?: Timers }) => Promise<void>;
export type OpticalFlowEffect = { middleware: Middleware; photoPreview: HTMLCanvasElement | null; dispose(): void; failed(): boolean };

const weightsBaseUrl = () => new URL("/stage-effects/longpipe/v0.0.5/", location.origin).href;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("optical-flow-timeout")), ms);
    p.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
  });
}

export async function createOpticalFlowEffect(
  raw: MediaStreamTrack, choice: EffectChoice, photo: string | null,
  onFailure: () => void, preset: "medium" | "xs" = "medium",
): Promise<OpticalFlowEffect> {
  if (!raw || raw.readyState !== "live" || !("gpu" in navigator)) throw new Error("optical-flow-unavailable");
  const clone = raw.clone();
  const input = new MediaStream([clone]);
  const video = document.createElement("video"); video.autoplay = true; video.muted = true; video.playsInline = true;
  video.setAttribute("playsinline", "");
  let pipeline: EffectsPipeline | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let timer: number | null = null, timerApi: Timers | null = null;
  let alive = true, ready = false, attached = false, fault = false;
  let lastTime = -1, lastFrameAt = performance.now();
  let photoBitmap: ImageBitmap | null = null, mirroredPhoto: ImageBitmap | null = null;
  let photoPreview: HTMLCanvasElement | null = null;
  const blank = () => {
    const g = canvas?.getContext("2d");
    if (g && canvas) { g.save(); g.setTransform(1,0,0,1,0,0); g.fillStyle="#000"; g.fillRect(0,0,canvas.width,canvas.height); g.restore(); }
  };
  const dispose = () => {
    if (!alive) return;
    alive = false; ready = false; blank();
    if (timer !== null) timerApi ? timerApi.clearTimeout(timer) : window.clearTimeout(timer);
    timer = null;
    video.pause(); video.srcObject = null;
    pipeline?.destroy(); pipeline = null;
    clone.stop(); photoBitmap?.close(); photoBitmap = null; mirroredPhoto?.close(); mirroredPhoto=null; photoPreview?.remove(); photoPreview=null;
  };
  const fail = () => {
    if (!alive || fault) return;
    fault = true; ready = false; blank();
    // A failed effect must never silently keep displaying a raw fallback as Blur.
    if (attached) onFailure();
    dispose();
  };
  try {
    let background: BackgroundInput = {blur:{strength: choice === "soft-blur" ? 0.35 : 0.75}};
    if (choice === "upload") {
      if (!photo || !photo.startsWith("data:image/")) throw new Error("invalid-photo");
      photoBitmap = await createImageBitmap(await (await fetch(photo)).blob());
      background = photoBitmap;
      // The outgoing photo stays in its original orientation. Only the second,
      // local mirror-preview composite uses a horizontally flipped copy.
      const flipped=document.createElement("canvas");flipped.width=photoBitmap.width;flipped.height=photoBitmap.height;
      const g=flipped.getContext("2d");if(!g)throw new Error("photo-preview-canvas");
      g.translate(flipped.width,0);g.scale(-1,1);g.drawImage(photoBitmap,0,0);
      mirroredPhoto=await createImageBitmap(flipped);
    }
    const settings = raw.getSettings();
    const dimensions = settings.width && settings.height ? {w:settings.width,h:settings.height} : undefined;
    pipeline = new EffectsPipeline(input, {
      background, preset, audio:"drop", reframe: false,
      weightsBaseUrl: weightsBaseUrl(),
      ...(dimensions ? {outputResolution:dimensions} : {}),
      onError: fail,
    });
    const info = await timeout(pipeline.ready, 30000);
    if (fault || !alive || info.backend !== "webgpu") throw new Error("optical-flow-backend");
    video.srcObject = pipeline.stream;
    await timeout(video.play(), 5000);
    // The pipeline is connected before its first processed frame. Wait for the
    // model and advancing playback rather than sending the initialization passthrough.
    const end = performance.now() + 10000;
    let running = false;
    while (alive && !fault && performance.now() < end) {
      const stats = await pipeline.getStats();
      if (stats.status === "running" && stats.modelFps > 0 && video.readyState >= 2 && video.currentTime > 0) { running = true; break; }
      await wait(150);
    }
    if (!running || fault || !alive) throw new Error("optical-flow-no-frames");
    if (mirroredPhoto) {
      photoPreview=document.createElement("canvas");
      photoPreview.width=video.videoWidth;photoPreview.height=video.videoHeight;
      await timeout(pipeline.attachPreview(photoPreview),5000);
      await timeout(pipeline.setPreview({background:mirroredPhoto,fps:30}),5000);
      if (!alive || fault) throw new Error("photo-preview-failed");
    }
    ready = true;
    lastFrameAt = performance.now();
    const middleware: Middleware = async ({canvas: target, WorkerTimers}) => {
      if (!alive || !ready || fault) throw new Error("optical-flow-stopped");
      canvas = target; attached = true; timerApi = WorkerTimers ?? null;
      if (video.videoWidth && video.videoHeight) { target.width=video.videoWidth; target.height=video.videoHeight; }
      const ctx = target.getContext("2d");
      if (!ctx) { fail(); throw new Error("optical-flow-canvas"); }
      if (timer !== null) timerApi ? timerApi.clearTimeout(timer) : window.clearTimeout(timer);
      const schedule = (cb: () => void) => timerApi ? timerApi.setTimeout(cb, 33) : window.setTimeout(cb, 33);
      const tick = () => {
        if (!alive || fault || !ready) { blank(); return; }
        if (raw.readyState !== "live" || !raw.enabled) { blank(); lastFrameAt = performance.now(); timer = schedule(tick); return; }
        if (video.readyState >= 2 && video.currentTime !== lastTime) {
          lastTime = video.currentTime; lastFrameAt = performance.now();
          if (video.videoWidth && video.videoHeight && (target.width!==video.videoWidth || target.height!==video.videoHeight)) { target.width=video.videoWidth; target.height=video.videoHeight; }
          try { ctx.drawImage(video,0,0,target.width,target.height); } catch { fail(); return; }
        } else if (performance.now() - lastFrameAt > 3000) { fail(); return; }
        timer = schedule(tick);
      };
      blank(); tick();
    };
    return { middleware, photoPreview, dispose, failed: () => fault };
  } catch (error) {
    dispose(); throw error;
  }
}
