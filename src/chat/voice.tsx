/**
 * Voice questions in any Indian language (Phase A, 11 Dec 2026). Tap to record, tap to stop (30 s at most); the
 * recording goes to the Worker, which asks Sarvam's speech-to-text (it detects the language itself), and the words
 * land in the composer for the person to check before sending. Nothing is kept: the recording lives in memory
 * until it is transcribed. Costs no credit (Sarvam charges ₹0.49 a minute); the question is charged when sent.
 */
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { Loader2, Mic, Square } from "lucide-react";
import { CLERK_ON } from "@/app/clerk";
import { toast } from "@/components/hairline/toast-stack";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { Hint } from "@/components/hint";

const LIMIT = 30;
const LANG: Record<string, string> = {
  "hi-IN": "Hindi",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "bn-IN": "Bengali",
  "mr-IN": "Marathi",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "gu-IN": "Gujarati",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
  "en-IN": "English",
};

export function VoiceButton({ onText }: { onText: (text: string) => void }) {
  // CLERK_ON is fixed for the life of the app, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const auth = CLERK_ON ? useAuth() : null;
  const [state, setState] = useState<"idle" | "recording" | "sending">("idle");
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearInterval(timer.current);
      rec.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const send = async (blob: Blob) => {
    setState("sending");
    try {
      // iPhones record "audio/mp4;codecs=mp4a.40.2"; Sarvam takes the plain type only (17 Dec 2026).
      const type = (blob.type || "audio/webm").split(";")[0].trim();
      const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("mpeg") ? "mp3" : type.includes("wav") ? "wav" : "webm";
      const form = new FormData();
      form.append("file", new Blob([blob], { type }), `question.${ext}`);
      const token = auth ? await auth.getToken() : null;
      const res = await fetch("/api/voice/transcribe", { method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const j = (await res.json().catch(() => ({}))) as { text?: string; language?: string | null; error?: string };
      if (!res.ok || !j.text) throw new Error(j.error ?? "Nothing was heard. Try again, a little closer to the microphone.");
      onText(j.text);
      haptic("success");
      if (j.language && LANG[j.language] && j.language !== "en-IN") toast.success(`Heard in ${LANG[j.language]}`, { description: "The answer comes back in the same language." });
    } catch (e) {
      toast.error("Your voice question didn't go through", { description: e instanceof Error && e.message.length < 140 ? e.message : "Try again, or type your question." });
    } finally {
      setState("idle");
    }
  };

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (rec.current?.state === "recording") rec.current.stop();
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("This browser can't record. Type your question instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        if (blob.size > 1000) void send(blob);
        else setState("idle");
      };
      rec.current = r;
      r.start();
      haptic("tap");
      setSecs(0);
      setState("recording");
      timer.current = window.setInterval(() => {
        setSecs((s) => {
          if (s + 1 >= LIMIT) stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      toast.error("Voice needs the microphone. Allow it from the lock icon in the address bar, or type your question.");
    }
  };

  return (
    <Hint label={state === "recording" ? "Stop and transcribe" : "Ask by voice, in any Indian language (up to 30 seconds)"}>
    <button
      type="button"
      onClick={() => (state === "recording" ? stop() : state === "idle" ? void start() : undefined)}
      aria-label={state === "recording" ? "Stop recording" : "Ask by voice, in any Indian language"}
      className={cn(
        "tap relative inline-flex h-8 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium transition-colors [&_svg]:size-3.5",
        state === "recording" ? "bg-bad-wash text-bad" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {state === "sending" ? <Loader2 className="animate-spin" /> : state === "recording" ? <Square className="fill-current" /> : <Mic />}
      {state === "recording" && <span className="num">0:{String(secs).padStart(2, "0")}</span>}
      {state === "sending" && <span>Listening</span>}
    </button>
    </Hint>
  );
}
