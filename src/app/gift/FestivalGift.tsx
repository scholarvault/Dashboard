/**
 * The festival gift (17 Dec 2026), on Home's top bar. Open ScholarVault on any 7 days of a festival and the 7th
 * unwraps 20% off Gold until the festival ends (worker/gift.ts). Not in a row: a missed day resets nothing.
 *
 *   pill     a small gift with "Day 3 of 7" (phones: the gift, "3/7" and an i), glowing while today's day is unopened
 *   tap      today counts (POST /api/real/gift/visit); the gift rises to the centre and shakes with a bell shimmer,
 *            the lid pops with an opening sound, and today's circle ticks in on the 7-day calendar
 *   day 7    the gold card: 20% off Gold, saved to the account, applied by itself at Gold's checkout
 *
 * Hidden for Gold members, with Demo data on, when no festival of 7 days or more is live, or when the days left can
 * no longer reach seven. Still under Reduce Motion (no shake, no pop). Pieces: coss Dialog and Button, Lucide icons,
 * our own SVG gift, Hairline sounds (flow/sound.ts) and haptics.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { Check, Info, Star } from "lucide-react";
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { REAL_DATA, usePost, useTokenGetter } from "@/app/api";
import { useDemo } from "@/app/demo";
import { useProfile } from "@/app/profile/profile";
import { regionOf, useFestivalPreview } from "@/components/fx/festival-calendar";
import { openGold } from "@/app/billing/gold";
import { cue } from "@/app/flow/sound";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

type GiftState = {
  festival: { key: string; name: string; theme: string; ends_on: string } | null;
  days: string[];
  needed: number;
  today: string;
  left: number;
  gift: { percent: number; until: string; used: boolean; ready: boolean } | null;
  gold: boolean;
  justUnwrapped?: boolean;
};

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" });

function query(region: string, preview: string | null) {
  const q = new URLSearchParams({ region });
  if (preview) q.set("preview", preview);
  return `?${q}`;
}

/** The last answer, kept on this device so the pill is there at once after a reload (no pop-in), then refreshed. */
const LAST = "sv:festival-gift";
function readLast(key: string): GiftState | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? "null") as { key: string; s: GiftState } | null;
    return v && v.key === key ? { ...v.s, justUnwrapped: false } : undefined;
  } catch {
    return undefined;
  }
}
function saveLast(key: string, s: GiftState | null) {
  try {
    if (s) localStorage.setItem(LAST, JSON.stringify({ key, s }));
    else localStorage.removeItem(LAST);
  } catch {
    /* private mode */
  }
}

export function useGift() {
  const [demo] = useDemo();
  const token = useTokenGetter();
  const profile = useProfile();
  const region = regionOf(profile.country);
  const preview = useFestivalPreview();
  const q = useQuery({
    queryKey: ["festival-gift", region, preview],
    enabled: REAL_DATA && !demo,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const t = await token();
      const res = await fetch(`/api/real/gift${query(region, preview)}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!res.ok) return null;
      const next = (await res.json()) as GiftState;
      saveLast(`${region}|${preview ?? ""}`, next);
      return next;
    },
    // Shown at once from the last answer, still fetched fresh; a new day shows when the app comes back to the front.
    initialData: () => readLast(`${region}|${preview ?? ""}`),
    initialDataUpdatedAt: 0,
    refetchOnWindowFocus: true,
  });
  return { data: demo ? null : (q.data ?? null), path: `/real/gift/visit${query(region, preview)}`, key: ["festival-gift", region, preview] };
}

/** Our own gift box: a lid that can pop, a ribbon and a bow. */
function GiftBox({ size = 28, lid = false, className }: { size?: number; lid?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden className={className}>
      <rect x="4" y="12" width="20" height="14" rx="2.2" fill="#f1d27a" />
      <rect x="12.5" y="12" width="3" height="14" fill="#c8302c" />
      <g className={lid ? "sv-gift-lid" : undefined}>
        <rect x="2.5" y="8.5" width="23" height="5" rx="1.8" fill="#e0a145" />
        <rect x="12.5" y="8.5" width="3" height="5" fill="#c8302c" />
        <path d="M14 8.5 C9.5 2 4.5 4.6 8 7.6 Z M14 8.5 C18.5 2 23.5 4.6 20 7.6 Z" fill="#c8302c" />
      </g>
    </svg>
  );
}

export function FestivalGiftPill() {
  const g = useGift();
  const post = usePost();
  const qc = useQueryClient();
  const reduce = Boolean(useReducedMotion());
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<"gift" | "card">("card");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = g.data;
  // Gone for Gold members, once the gift is used, and when no festival gift is live.
  if (!s?.festival || s.gold || s.gift?.used) return null;
  const count = s.days.length;
  const openedToday = s.days.includes(s.today);
  // Seven can no longer be reached: hide it rather than tease.
  if (!s.gift && count + s.left - (openedToday ? 1 : 0) < s.needed) return null;

  const tap = async () => {
    haptic("tap");
    if (openedToday || s.gift || busy) {
      setStage("card");
      setFresh(null);
      setOpen(true);
      return;
    }
    setBusy(true);
    setStage(reduce ? "card" : "gift");
    setOpen(true);
    cue("gift");
    const started = Date.now();
    try {
      const next = await post<GiftState>(g.path, {});
      qc.setQueryData(g.key, next);
      saveLast(String(g.key.slice(1).join("|")), next);
      window.setTimeout(
        () => {
          cue("unwrap");
          haptic(next.justUnwrapped ? "success" : "select");
          setFresh(next.today);
          setStage("card");
        },
        reduce ? 0 : Math.max(0, 1250 - (Date.now() - started)),
      );
    } catch {
      setStage("card");
    } finally {
      setBusy(false);
    }
  };

  const label = s.gift ? "Gold gift unwrapped" : count === 0 ? "A gift for you" : `Day ${count} of ${s.needed}`;
  return (
    <>
      <button
        type="button"
        onClick={tap}
        aria-label={s.gift ? "Your Gold gift" : openedToday ? `Festival gift, day ${count} of ${s.needed}` : "Open today's festival gift"}
        className={cn(
          "relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#1c1b18] pl-1 pr-2 text-[12px] font-semibold text-[#f4efe4] ring-1 ring-[#d8a23a]/40 transition-transform active:scale-95 sm:pr-3 dark:bg-[#f4efe4] dark:text-[#1c1b18]",
          !openedToday && !s.gift && !reduce && "sv-gift-glow",
        )}
      >
        <GiftBox size={24} className={!openedToday && !s.gift && !reduce ? "sv-gift-wiggle" : undefined} />
        <span className="hidden sm:inline">{label}</span>
        <span className="sm:hidden">{s.gift ? "20%" : `${count}/${s.needed}`}</span>
        <Info className="size-3.5 opacity-70 sm:hidden" aria-hidden />
        {!openedToday && !s.gift && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-[#c8302c] ring-2 ring-paper" aria-hidden />}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup bottomStickOnMobile={false} className="max-w-[26rem] overflow-hidden p-0">
          {stage === "gift" ? (
            <div className="grid h-[22rem] place-items-center bg-gradient-to-b from-[#fbf6ea] to-surface dark:from-[#2a251c]">
              <DialogTitle className="sr-only">Opening today's gift</DialogTitle>
              <motion.div
                initial={{ y: 140, scale: 0.4, opacity: 0 }}
                animate={{ y: 0, scale: 1, opacity: 1, rotate: [0, 0, -9, 8, -6, 5, -2, 0] }}
                transition={{ duration: 1.15, ease: "easeOut", rotate: { delay: 0.4, duration: 0.7 } }}
              >
                <GiftBox size={150} lid />
              </motion.div>
            </div>
          ) : (
            <div className={cn("flex flex-col gap-4 p-6", s.gift && "pt-12")}>
              {s.gift ? (
                <motion.div
                  initial={reduce ? false : { scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex flex-col gap-1.5 rounded-2xl bg-gradient-to-br from-[#1c1b18] to-[#3a3328] p-5 text-[#f4efe4]"
                >
                  <span className="w-fit rounded-full bg-[#f1d27a] px-2 py-0.5 text-[11px] font-bold text-[#1c1b18]">{s.justUnwrapped ? "Unwrapped" : "Your gift"}</span>
                  <DialogTitle className="text-2xl font-extrabold tracking-tight text-[#f1d27a]">{s.gift.percent}% off your first Gold payment</DialogTitle>
                  <DialogDescription className="text-[13px] leading-relaxed text-[#e6dfd2]">
                    {s.gift.used ? "Used. Thank you for going Gold." : s.gift.ready ? `Applies once at checkout through ${fmt(s.gift.until)}.` : `Saved to your account until ${fmt(s.gift.until)}. We'll apply it at checkout as soon as festival discounts open.`}
                  </DialogDescription>
                </motion.div>
              ) : (
                <div className="pr-8">
                  <p className="text-xs font-semibold text-[#8a5a12] dark:text-[#e9c27a]">{s.festival.name} gift</p>
                  <DialogTitle className="mt-1 text-xl font-bold tracking-tight text-ink">{fresh ? `Day ${count} of ${s.needed}: ticked` : `Day ${count} of ${s.needed}`}</DialogTitle>
                  <DialogDescription className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                    {s.needed - count === 1 ? "One more day to unwrap 20% off Gold." : `Open ScholarVault on ${s.needed - count} more days before ${fmt(s.festival.ends_on)} to unwrap 20% off Gold. Any days, not in a row.`}
                  </DialogDescription>
                </div>
              )}

              <ol className="grid grid-cols-7 gap-1.5" aria-label={`${count} of ${s.needed} days`}>
                {Array.from({ length: s.needed }, (_, i) => {
                  const done = i < count;
                  const last = i === s.needed - 1;
                  const isFresh = done && fresh && s.days[i] === fresh;
                  return (
                    <li key={i} className="flex flex-col items-center gap-1">
                      <motion.span
                        initial={isFresh && !reduce ? { scale: 0.3 } : false}
                        animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 420, damping: 14 }}
                        className={cn(
                          "grid size-9 place-items-center rounded-full",
                          done ? (last ? "bg-[#f1d27a] text-[#1c1b18]" : "bg-ink text-[#f1d27a] dark:text-[#8a5a12]") : "border-[1.5px] border-dashed border-line-strong text-ink-3",
                        )}
                      >
                        {last ? <Star className="size-4" fill={done ? "currentColor" : "none"} /> : done ? <Check className="size-4" strokeWidth={3} /> : null}
                      </motion.span>
                      <span className="text-[10.5px] text-ink-3">Day {i + 1}</span>
                    </li>
                  );
                })}
              </ol>

              {s.gift && !s.gift.used ? (
                <Button
                  size="lg"
                  onClick={() => {
                    setOpen(false);
                    openGold();
                  }}
                >
                  Use it: see Gold
                </Button>
              ) : (
                <Button size="lg" variant="outline" onClick={() => setOpen(false)}>
                  Got it
                </Button>
              )}
              <p className="text-center text-[11px] leading-snug text-ink-3">One gift per account each festival. Renewals are at the regular price. A day counts when you open your gift that day, signed in.</p>
            </div>
          )}
        </DialogPopup>
      </Dialog>
    </>
  );
}
