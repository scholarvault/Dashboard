/**
 * Before and after the call: the waiting room, and the screen you see when the call ends.
 *
 * Waiting room (a huddle card): the people who can let you in, and you, arriving. If the
 * session hasn't started, the host's seat is empty and says so: you're early, not forgotten.
 * Who is in comes from the Worker (POST /api/stage/presence), read every 10 s; RealtimeKit
 * tells a waiting person nothing about the room.
 *
 * After the call, one screen per way it can end, each with the one next step that makes sense:
 *   left      you left: Rejoin, or back to ScholarVault in a minute (paused while you rate it)
 *   withdrew  you left the waiting room before anyone let you in: ask again, nothing to rate
 *   ended     the host ended it: thanks, and how was it
 *   dropped   the connection dropped: we rejoin by ourselves in a few seconds, or as soon as
 *             you're back online; you can rejoin now or stay out
 *   kicked    a host removed you: no rejoin
 *   rejected  the host didn't let you in (or the room is locked): ask again
 * The stars send to POST /api/stage/feedback.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Check, DoorOpen, Hourglass, Lock, LogIn, RotateCw, ShieldX, Star, WifiOff } from "lucide-react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { stageReturn } from "./return-workspace";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Post = <T>(path: string, body: unknown) => Promise<T>;
export type Ending = "left" | "withdrew" | "kicked" | "role-changed" | "rejected" | "ended" | "dropped";

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

function Shell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("w-full max-w-md rounded-[28px] border border-line bg-surface p-6 shadow-float sm:p-7", className)}>{children}</section>;
}

/* ── waiting room ────────────────────────────────────────── */

type Presence = { live: boolean; hosts: { name: string }[]; here: number };

function usePresence(room: string, post: Post) {
  const [p, setP] = useState<Presence | null>(null);
  useEffect(() => {
    let gone = false;
    const read = () =>
      post<Presence>("/stage/presence", { room })
        .then((got) => !gone && setP(got))
        .catch(() => {});
    void read();
    const id = setInterval(read, 10_000);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, [room, post]);
  return p;
}

function useSeconds() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return s;
}

function Seat({ name, picture, you, empty, delay = 0 }: { name: string; picture?: string; you?: boolean; empty?: boolean; delay?: number }) {
  const still = useReducedMotion();
  return (
    <motion.div initial={still ? false : { opacity: 0, y: 8, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay, type: "spring", stiffness: 380, damping: 26 }} className="flex w-[72px] flex-col items-center gap-1.5">
      <div className="relative grid size-16 place-items-center">
        {you && !still && (
          <>
            <motion.span animate={{ scale: [1, 1.45], opacity: [0.45, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }} className="absolute inset-0 rounded-full border-2 border-brand/50" />
            <motion.span animate={{ scale: [1, 1.45], opacity: [0.45, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut", delay: 1.2 }} className="absolute inset-0 rounded-full border-2 border-brand/50" />
          </>
        )}
        {empty ? (
          <motion.span animate={still ? undefined : { opacity: [0.55, 1, 0.55] }} transition={{ duration: 2.8, repeat: Infinity }} className="grid size-16 place-items-center rounded-full border-2 border-dashed border-line-strong text-ink-3">
            <Hourglass className="size-5" />
          </motion.span>
        ) : picture ? (
          <img src={picture} alt="" className="size-16 rounded-full object-cover" />
        ) : (
          <span className={cn("grid size-16 place-items-center rounded-full text-lg font-semibold", you ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-2")}>{initialsOf(name)}</span>
        )}
      </div>
      <span className={cn("max-w-full truncate text-xs", you ? "font-medium text-ink" : "text-ink-2")}>{you ? "You" : name}</span>
    </motion.div>
  );
}

export function WaitingRoom({ meeting, title, name, picture, room, post }: { meeting: Meeting; title: string; name: string; picture?: string; room: string; post: Post }) {
  const presence = usePresence(room, post);
  const waited = useSeconds();
  const hosts = presence?.hosts ?? [];
  const started = !!presence?.live && hosts.length > 0;
  const others = Math.max(0, (presence?.here ?? 0) - hosts.length);
  return (
    <Shell className="text-center">
      <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-ink-3">
        <span className={cn("size-1.5 rounded-full", started ? "bg-ok" : "bg-ink-3")} /> Waiting room · {title}
      </p>

      {/* The huddle: who can let you in, and you. */}
      <div className="mt-6 flex items-start justify-center gap-3">
        {started ? (
          hosts.map((h, i) => <Seat key={h.name + i} name={h.name} delay={i * 0.06} />)
        ) : (
          <Seat name="Host" empty />
        )}
        <span className="mt-8 h-px w-6 shrink-0 bg-line-strong" />
        <Seat name={name} picture={picture} you delay={0.15} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={started ? "in" : "early"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
          <h1 className="mt-6 text-[22px] font-semibold leading-tight tracking-[-0.02em]">{started ? "The host will let you in" : "Waiting for the host to start"}</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            {started ? (
              <>
                {hosts.length === 1 ? hosts[0].name : "The hosts"} can see you're here as <span className="font-medium text-ink">{name}</span>.
              </>
            ) : (
              "The session hasn't started yet. You'll go in as soon as a host lets you in. Keep this page open."
            )}
          </p>
        </motion.div>
      </AnimatePresence>

      <div className="mt-5 flex items-center justify-center gap-3 text-xs text-ink-3">
        <span className="font-mono tabular-nums">Waiting {mmss(waited)}</span>
        {started && others > 0 && (
          <>
            <span className="size-1 rounded-full bg-line-strong" />
            <span>
              {others} {others === 1 ? "other person" : "others"} inside
            </span>
          </>
        )}
      </div>

      <Button variant="outline" className="mt-6 rounded-full" onClick={() => void meeting.leave()}>
        Leave the waiting room
      </Button>
    </Shell>
  );
}

/* ── after the call ──────────────────────────────────────── */

const ENDINGS: Record<Ending, { icon: React.ElementType; title: string; line: string; tone: "plain" | "warn" | "bad" }> = {
  left: { icon: DoorOpen, title: "You left the session", line: "The room stays open for the others.", tone: "plain" },
  withdrew: { icon: DoorOpen, title: "You left the waiting room", line: "The host no longer sees your request. You can ask again any time.", tone: "plain" },
  ended: { icon: Check, title: "The session has ended", line: "Thanks for coming. The host ended it for everyone.", tone: "plain" },
  dropped: { icon: WifiOff, title: "Your connection dropped", line: "It happens. We'll take you back in.", tone: "warn" },
  "role-changed": { icon: RotateCw, title: "Your meeting role changed", line: "Rejoin when you are ready. Your new permissions will apply.", tone: "plain" },
  kicked: { icon: ShieldX, title: "A host removed you", line: "If that was a mistake, ask the organizers for the link again.", tone: "bad" },
  rejected: { icon: Lock, title: "The host didn't let you in", line: "The room may be locked for now. You can ask again; the host sees each request.", tone: "warn" },
};

/** A ring that empties as `left` runs down from `total`. */
function Ring({ left, total, size = 44, children }: { left: number; total: number; size?: number; children?: React.ReactNode }) {
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      {/* !size-full + viewBox: a Button shrinks every svg inside it to 16 px, which clipped this ring. */}
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 !size-full -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={2.5} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
      </svg>
      {children}
    </span>
  );
}

/** Counts down once a second while `running`; calls `done` at zero. */
function useCountdown(total: number, running: boolean, done: () => void) {
  const [left, setLeft] = useState(total);
  const fire = useRef(done);
  fire.current = done;
  useEffect(() => {
    if (!running) return;
    if (left <= 0) return void fire.current();
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left, running]);
  return [left, setLeft] as const;
}

function useOnline() {
  const [on, setOn] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return on;
}

const rejoin = () => location.reload();


export function Farewell({ title, ending, room, post }: { title: string; ending: Ending; room: string; post: Post }) {
  const e = ENDINGS[ending];
  const target=stageReturn(location.search,document.referrer,location.origin);
  const home=()=>location.assign(target.path);
  const online = useOnline();
  const [busy, setBusy] = useState(false); // rating: hold the clock
  const [stayOut, setStayOut] = useState(false);

  // Dropped: back in after 5 s once online. Left: home after a minute, unless you're busy here.
  const autoBack = ending === "dropped" && online && !stayOut;
  const [backIn] = useCountdown(5, autoBack, rejoin);
  const leaving = ending === "left" && !busy;
  const [homeIn] = useCountdown(60, leaving, home);

  const tone = e.tone === "bad" ? "bg-bad-wash text-bad" : e.tone === "warn" ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2";
  const Icon = e.icon;
  const feedback = ending === "left" || ending === "ended" || ending === "dropped";

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-3">
      <Shell>
        <div className="flex items-start gap-4">
          {ending === "dropped" && autoBack ? (
            <Ring left={backIn} total={5} size={48}>
              <span className="font-mono text-sm font-semibold tabular-nums">{backIn}</span>
            </Ring>
          ) : (
            <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 22 }} className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", tone)}>
              <Icon className="size-6" />
            </motion.span>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink-3">Virtual Stage · {title}</p>
            <h1 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-[-0.02em]">{e.title}</h1>
            <p className="mt-1 text-sm text-ink-2" aria-live="polite">
              {ending === "dropped" ? (!online ? "You're offline. We'll take you back in as soon as the internet is back." : autoBack ? `Rejoining in ${backIn} s.` : "You can rejoin when you're ready.") : e.line}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {ending === "left" && (
            <>
              <Button className="rounded-full" onClick={rejoin}>
                <LogIn /> Rejoin
              </Button>
              {/* The minute runs down inside the button that it ends in. */}
              <Button variant="outline" className="rounded-full pl-2" onClick={home} aria-label={busy ? target.label : `${target.label}, automatically in ${homeIn} seconds`}>
                <Ring left={homeIn} total={60} size={22}>
                  <ArrowLeft className="size-3" />
                </Ring>
                {target.label}
                <span className="font-mono text-xs tabular-nums text-ink-3">{busy ? "paused" : mmss(homeIn)}</span>
              </Button>
            </>
          )}
          {ending === "dropped" && (
            <>
              <Button className="rounded-full" onClick={rejoin} disabled={!online}>
                <RotateCw /> Rejoin now
              </Button>
              {autoBack ? (
                <Button variant="ghost" className="rounded-full" onClick={() => setStayOut(true)}>
                  Stay out
                </Button>
              ) : (
                <Button variant="outline" className="rounded-full" onClick={home}>
                  {target.label}
                </Button>
              )}
            </>
          )}
          {(ending === "rejected" || ending === "withdrew") && (
            <>
              <Button className="rounded-full" onClick={rejoin}>
                <RotateCw /> Ask again
              </Button>
              <Button variant="outline" className="rounded-full" onClick={home}>
                {target.label}
              </Button>
            </>
          )}
          {ending === "role-changed" && (
            <>
              <Button className="rounded-full" onClick={rejoin}><LogIn /> Rejoin with new role</Button>
              <Button variant="outline" className="rounded-full" onClick={home}>{target.label}</Button>
            </>
          )}
          {(ending === "ended" || ending === "kicked") && (
            <Button className="rounded-full" onClick={home}>
              <ArrowLeft /> {target.label}
            </Button>
          )}
        </div>

      </Shell>

      {feedback && <Rate room={room} post={post} onBusy={setBusy} />}
    </div>
  );
}

/* ── how was it ──────────────────────────────────────────── */

const WORDS = ["", "Poor", "Not great", "Okay", "Good", "Great"];
const ISSUES = ["Audio", "Video", "Screen share", "Connection", "Joining", "Something else"];

function Rate({ room, post, onBusy }: { room: string; post: Post; onBusy: (b: boolean) => void }) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [issues, setIssues] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const still = useReducedMotion();
  const shown = hover || stars;

  const pick = (n: number) => {
    setStars(n);
    onBusy(true);
    haptic("select");
  };
  const send = async () => {
    setState("sending");
    try {
      await post("/stage/feedback", { room, stars, issues, note: note.trim().slice(0, 500) });
      setState("sent");
      haptic("success");
      onBusy(false);
    } catch {
      setState("failed");
    }
  };

  if (state === "sent")
    return (
      <Shell className="py-5">
        <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-6 place-items-center rounded-full bg-ok-wash text-ok">
            <Check className="size-3.5" />
          </span>
          Thanks. The organizers read every one.
        </motion.p>
      </Shell>
    );

  return (
    <Shell className="py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">How was the session?</h2>
        <span className="text-xs text-ink-3" aria-live="polite">
          {WORDS[shown]}
        </span>
      </div>
      <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = n <= shown;
          return (
            <motion.button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} of 5, ${WORDS[n]}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => pick(n)}
              whileTap={still ? undefined : { scale: 0.85 }}
              animate={!still && stars === n ? { scale: [1, 1.25, 1] } : { scale: 1 }}
              transition={{ duration: 0.3 }}
              className="tap relative grid size-11 place-items-center rounded-xl hover:bg-sunken"
            >
              <Star className={cn("size-7 transition-colors duration-150", on ? "fill-brand text-brand" : "text-line-strong")} />
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {stars > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="pt-4">
              {stars <= 3 && (
                <>
                  <p className="text-xs text-ink-2">What got in the way?</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ISSUES.map((i) => {
                      const on = issues.includes(i);
                      return (
                        <button key={i} type="button" aria-pressed={on} onClick={() => setIssues((l) => (on ? l.filter((x) => x !== i) : [...l, i]))} className={cn("h-8 rounded-full border px-3 text-xs font-medium transition", on ? "border-ink bg-ink text-primary-foreground" : "border-line text-ink-2 hover:border-line-strong hover:text-ink")}>
                          {i}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder={stars >= 4 ? "What worked well? (optional)" : "Anything else? (optional)"} className="mt-3 w-full resize-none rounded-xl border border-line bg-paper px-3 py-2 text-sm pointer-coarse:text-base outline-none placeholder:text-ink-3 focus:border-line-strong" />
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-xs text-bad" aria-live="polite">
                  {state === "failed" ? "That didn't send. Try again in a moment." : ""}
                </span>
                <Button size="sm" className="rounded-full" disabled={state === "sending"} onClick={() => void send()}>
                  {state === "sending" ? "Sending…" : "Send"}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}
