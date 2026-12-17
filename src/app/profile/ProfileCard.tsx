/**
 * The profile card at the top of Profile: who you are at a glance, laid out like BoardUI's
 * AI Profile template (a cover band, the photo over its edge, name and handle, Share and Edit,
 * one headline number, stat tiles, an activity heatmap). That template is BoardUI Pro, so this
 * is our own build in the house style: cream and ink, the cover drawn in code (no image file),
 * amber only on the verified ORCID mark.
 *
 *   cover      contour lines drawn from your name, so each person's band is their own
 *   photo      the one you cropped in "You" below, or your initials
 *   share      copies your public Showcase address
 *   edit       scrolls to the form and puts the cursor in your name
 *   numbers    papers, certificates, library records and reviews, each a link to its page
 *   activity   Hairline Activity heatmap: its total is the headline number; one colour in
 *              steps, a readout as you point
 *
 * Sample data with Demo data on, like the rest of the page; off, a new account's own numbers.
 */
import { heatmapDays, useRealVault, useResearchActivity, useResearcherOverview } from "@/app/real/researcher";
import { publicUrl, usePublicHandle } from "./PublicPageCard";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { toast } from "@/components/hairline/toast-stack";
import { useProfileSettings, type Cover } from "./settings";
import { usePhoto } from "@/app/clerk";
import { useMemo, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { BadgeCheck, BookOpen, Crown, ImageIcon, ImagePlus, RotateCcw, Share2, FileText, MapPin, PenLine, ScrollText, Stamp } from "lucide-react";
import { GoldRing } from "@/components/brand/gold-ring";
import { useMe, useMyCertificates, useReviewHome } from "@/app/api";
import { ActivityHeatmap, type HeatmapDay } from "@/components/hairline/activity-heatmap";
import { CopyButton } from "@/components/hairline/copy-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SAMPLE_CREDENTIALS, SAMPLE_REFERENCES } from "@/app/public/records";
import { PAPERS as REVIEWS } from "@/app/review/papers";
import { useRecords } from "@/app/research/records";
import { SHOWCASE_SLUG } from "@/app/research/ShowcasePage";
import { orcidOk, type Profile } from "./profile";

/** The day the sample is set on (the same as the home board's activity). */
const TODAY = "2026-12-05";

/** `sample`: Demo data is on, so the numbers and the year are the sample's; off, a new account's own (none yet). */
export function ProfileCard({ p, sample = true, onEdit }: { p: Profile; sample?: boolean; onEdit: () => void }) {
  const photo = usePhoto().url;
  const me = useMe();
  const ps = useProfileSettings();
  const handle = usePublicHandle();
  // A Gold member's card wears it: a gold ring round the photo and a "Gold member" mark by the name (17 Dec 2026).
  const gold = !sample && ["gold", "institution"].includes(String(me.data?.plan ?? "").toLowerCase());
  const records = useRecords();
  // Real accounts (17 Dec 2026): the same activity as Home's widget, and the tiles from the real records.
  const act = useResearchActivity();
  const ov = useResearcherOverview();
  const myCerts = useMyCertificates();
  const vault = useRealVault();
  const reviewing = useReviewHome();
  const days = useMemo(() => (sample ? yearOfDays() : heatmapDays(act.data?.days)), [sample, act.data]);
  const name = p.printName.trim() || "Your name";
  const role = [p.title, p.department].filter(Boolean).join(", ");
  const place = [p.institution, p.country].filter(Boolean).join(", ");
  const orcid = p.orcid.trim() && orcidOk(p.orcid.trim()) ? p.orcid.trim() : "";
  const certs = sample ? SAMPLE_CREDENTIALS.filter((c) => c.recipient === "Shyam R").length : (myCerts.data?.items.length ?? 0);

  const tiles = [
    { label: "Papers", value: sample ? SAMPLE_REFERENCES.length : (ov.data?.submissions.length ?? 0), icon: FileText, page: "papers" },
    { label: "Certificates", value: certs, icon: Stamp, page: "certificates" },
    { label: "In your library", value: sample ? records.length : (vault.data ? vault.data.documents.length + vault.data.items.length : 0), icon: BookOpen, page: "vault" },
    { label: "Reviews", value: sample ? Object.keys(REVIEWS).length : (reviewing.data?.stats.completed ?? 0), icon: ScrollText, space: "review", page: "assignments" },
  ];

  return (
    <section aria-label="Your profile card" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <ProfileCover seed={name} cover={ps.settings.cover} onChange={sample ? undefined : (c) => void ps.save({ cover: c }).catch(() => toast.error("The cover wasn't saved", { description: "Check your connection and try again." }))} />

      <div className="px-4 pb-4 sm:px-5">
        <div className="flex items-end justify-between gap-3">
          <GoldRing on={gold} thick className="relative -mt-11">
            <Photo name={name} src={photo} lifted={!gold} />
          </GoldRing>
          <div className="flex items-center gap-1.5 pb-1">
            {/* Share (17 Dec 2026): your public page's link when it's on; otherwise it takes you to switch it on. */}
            {sample || (handle.data?.published && handle.data.handle) ? (
              <CopyButton
                text={sample ? `${location.origin}/s/${SHOWCASE_SLUG}` : publicUrl(handle.data!.handle!)}
                label="Share"
                copiedLabel="Link copied"
                showLabel
                variant="outline"
                aria-label="Copy the link to your public page"
              />
            ) : (
              <Button size="sm" variant="outline" onClick={() => document.getElementById("profile-public")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
                <Share2 /> Share
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onEdit}>
              <PenLine /> Edit
            </Button>
          </div>
        </div>

        <div className="mt-3 min-w-0">
          <h2 className="flex min-w-0 items-center gap-2 text-[20px] font-semibold tracking-[-0.015em] text-ink">
            <span className="truncate">{name}</span>
            {gold && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[linear-gradient(135deg,#f6dc8c,#d9a441)] px-2 py-0.5 text-[11px] font-semibold tracking-normal text-[#3d2a08] shadow-[inset_0_1px_0_rgba(255,255,255,.5)]">
                <Crown className="size-3" /> Gold member
              </span>
            )}
          </h2>
          {role && <p className="mt-0.5 text-[13px] text-ink-2">{role}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
            {place && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {place}
              </span>
            )}
            {orcid && (
              <span className="inline-flex items-center gap-1 font-mono">
                <BadgeCheck className="size-3.5 text-[#E0A145]" aria-label="Checked ORCID iD" /> {orcid}
              </span>
            )}
            {sample && <span className="rounded bg-sunken px-1.5 py-px text-[10px] font-medium text-ink-3">Sample</span>}
          </div>
          {p.areas.length > 0 && (
            <ul aria-label="Research areas" className="mt-2.5 flex flex-wrap gap-1">
              {p.areas.map((a) => (
                <li key={a} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-2">
                  {a}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tiles.map((t) => (
              <li key={t.label}>
                <Link
                  to="/$space/$page"
                  params={{ space: t.space ?? "research", page: t.page }}
                  className="group flex h-full flex-col gap-1 rounded-xl bg-sunken/70 px-3 py-2.5 transition-colors hover:bg-sunken"
                >
                  <span className="num text-[17px] font-semibold leading-none text-ink">{t.value}</span>
                  <span className="flex items-center gap-1 text-[11.5px] text-ink-3 group-hover:text-ink-2">
                    <t.icon className="size-3.5 shrink-0" /> {t.label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 min-w-0 overflow-hidden">
          <ActivityHeatmap
            className="!rounded-none !bg-transparent !p-0 !shadow-none [&>div>div]:!p-0"
            title="Activity"
            description={sample ? "Reads, notes, checks and drafts, a square a day" : "Checks, papers, drafts and saves, a square a day"}
            data={days}
            end={sample ? TODAY : new Date().toISOString().slice(0, 10)}
            weeks={sample ? 53 : 26}
            weekStart={1}
            color="var(--ink)"
            unit={{ one: "action", other: "actions" }}
          />
        </div>
      </div>
    </section>
  );
}

/** Your photo, or your initials, over the cover's edge. */
function Photo({ name, src, lifted = true }: { name: string; src: string | null; lifted?: boolean }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className={cn("relative grid size-[88px] shrink-0 place-items-center overflow-hidden rounded-full bg-sunken text-[26px] font-semibold text-ink-2", lifted && "-mt-11 ring-4 ring-surface")}>
      {src ? <img src={src} alt={`${name}'s photo`} className="size-full object-cover" /> : <span aria-label={`${name}'s initials`}>{initials}</span>}
    </span>
  );
}

/**
 * The cover band: contour lines, as on a survey map, drawn from a hash of your name. Ink at low
 * strength on the page colour, so it reads in light and dark and never fights the content.
 */
/** Cover colours: a soft wash each, and whether the lines on it are light (dark covers). */
const TONES: Record<string, { bg: string; dark?: boolean; label: string }> = {
  sand: { bg: "var(--sunken)", label: "Sand" },
  sage: { bg: "linear-gradient(120deg,#e4ebdf,#cfdccb)", label: "Sage" },
  sea: { bg: "linear-gradient(120deg,#e2eaf3,#c9d7e8)", label: "Sea" },
  rose: { bg: "linear-gradient(120deg,#f3e4de,#e6c9bf)", label: "Rose" },
  dusk: { bg: "linear-gradient(120deg,#2b2520,#6b4a22)", dark: true, label: "Dusk" },
  ink: { bg: "linear-gradient(120deg,#1c1b18,#34302a)", dark: true, label: "Ink" },
};

/**
 * The cover band (17 Dec 2026: yours to choose). Patterns: contour lines drawn from your name (the default), dots,
 * waves, or plain; on a colour (sand, sage, sea, rose, dusk, ink); or your own photo. Kept on the account
 * (profile settings). Low strength, so it reads in light and dark and never fights the content.
 */
export function ProfileCover({ seed, cover, onChange, className }: { seed: string; cover: Cover | null; onChange?: (c: Cover | null) => void; className?: string }) {
  const still = useReducedMotion();
  const lines = useMemo(() => contours(seed), [seed]);
  const kind = cover?.kind ?? "contours";
  const tone = TONES[cover?.tone ?? "sand"] ?? TONES.sand;
  const ink = tone.dark ? "#f4efe4" : "currentColor";
  return (
    <div className={cn("relative h-24 overflow-hidden sm:h-32", className)} style={{ background: kind === "photo" ? undefined : tone.bg }}>
      {kind === "photo" && cover?.image && <img src={cover.image} alt="" className="absolute inset-0 size-full object-cover" />}
      {kind === "contours" && (
        <svg aria-hidden viewBox="0 0 800 160" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full text-ink">
          {lines.map((d, i) => (
            <motion.path key={i} d={d} fill="none" stroke={ink} strokeWidth={1} strokeOpacity={(tone.dark ? 0.14 : 0.08) + (i % 4) * 0.03} initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay: i * 0.035, ease: [0.16, 1, 0.3, 1] }} />
          ))}
        </svg>
      )}
      {kind === "dots" && <div aria-hidden className="absolute inset-0" style={{ backgroundImage: `radial-gradient(${tone.dark ? "rgba(244,239,228,.22)" : "rgba(27,26,23,.14)"} 1.2px, transparent 1.4px)`, backgroundSize: "16px 16px" }} />}
      {kind === "waves" && (
        <svg aria-hidden viewBox="0 0 800 160" preserveAspectRatio="none" className="absolute inset-0 size-full">
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M0 ${40 + i * 24} C 160 ${10 + i * 24}, 320 ${70 + i * 24}, 480 ${40 + i * 24} S 720 ${20 + i * 24}, 800 ${45 + i * 24}`} fill="none" stroke={ink} strokeOpacity={tone.dark ? 0.2 : 0.1} strokeWidth={1.4} />
          ))}
        </svg>
      )}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface/60 to-transparent" />
      {onChange && <CoverPicker cover={cover} onChange={onChange} />}
    </div>
  );
}

/** "Cover" in the band's corner: patterns, colours, your photo, or back to the default. */
function CoverPicker({ cover, onChange }: { cover: Cover | null; onChange: (c: Cover | null) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const pick = (patch: Partial<Cover>) => onChange({ kind: cover?.kind && cover.kind !== "photo" ? cover.kind : "contours", tone: cover?.tone, ...patch } as Cover);
  return (
    <>
      <Menu>
        <MenuTrigger aria-label="Change the cover" className="absolute right-2 top-2 inline-flex h-8 items-center gap-1.5 rounded-full bg-surface/85 px-3 text-[12px] font-medium text-ink shadow-card backdrop-blur outline-none transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring/50">
          <ImageIcon className="size-3.5" /> Cover
        </MenuTrigger>
        <MenuPopup align="end" className="w-64">
          <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-ink-3">Pattern</p>
          <div className="grid grid-cols-4 gap-1 px-1.5 pb-1.5">
            {(["contours", "dots", "waves", "plain"] as const).map((k) => (
              <MenuItem key={k} onClick={() => pick({ kind: k })} className={cn("!h-auto flex-col !gap-1 rounded-lg !px-1 !py-1.5 !text-[11px]", (cover?.kind ?? "contours") === k && "bg-sunken")}>
                {k[0].toUpperCase() + k.slice(1)}
              </MenuItem>
            ))}
          </div>
          <MenuSeparator />
          <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-ink-3">Colour</p>
          <div className="flex flex-wrap gap-1.5 px-2 pb-2">
            {Object.entries(TONES).map(([k, t]) => (
              <MenuItem key={k} aria-label={t.label} title={t.label} onClick={() => pick({ tone: k })} className={cn("!size-8 !min-h-0 rounded-full !p-0 ring-offset-2 ring-offset-popover", (cover?.tone ?? "sand") === k && cover?.kind !== "photo" && "ring-2 ring-ink")} style={{ background: t.bg }}>
                <span className="sr-only">{t.label}</span>
              </MenuItem>
            ))}
          </div>
          <MenuSeparator />
          <MenuItem onClick={() => file.current?.click()} className="gap-2 !text-[13px]">
            <ImagePlus className="size-3.5" /> Your photo
          </MenuItem>
          {cover && (
            <MenuItem onClick={() => onChange(null)} className="gap-2 !text-[13px]">
              <RotateCcw className="size-3.5" /> Back to the default
            </MenuItem>
          )}
        </MenuPopup>
      </Menu>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            onChange({ kind: "photo", image: await shrinkCover(f) });
          } catch {
            toast.error("That photo didn't load", { description: "Try a JPG or PNG." });
          }
        }}
      />
    </>
  );
}

/** A cover photo at most 1200 px wide, as JPEG, kept under about 400 KB. */
async function shrinkCover(file: File) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.7, 0.58, 0.45]) {
    const url = c.toDataURL("image/jpeg", q);
    if (url.length <= 540_000) return url;
  }
  throw new Error("too large");
}

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Closed wavy rings around two centres, smoothed with quadratic curves. */
function contours(seed: string) {
  let h = hash(seed);
  const rand = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h % 10000) / 10000);
  const centres = [
    { x: 150 + rand() * 200, y: 60 + rand() * 60 },
    { x: 480 + rand() * 220, y: 50 + rand() * 70 },
  ];
  const out: string[] = [];
  for (const c of centres) {
    const phase = rand() * Math.PI * 2;
    const wob = 0.12 + rand() * 0.1;
    for (let k = 1; k <= 11; k++) {
      const r = k * 22;
      const pts = Array.from({ length: 36 }, (_, i) => {
        const a = (i / 36) * Math.PI * 2;
        const rr = r * (1 + wob * Math.sin(a * 3 + phase + k * 0.35) + wob * 0.5 * Math.cos(a * 5 - phase));
        return [c.x + Math.cos(a) * rr * 1.6, c.y + Math.sin(a) * rr];
      });
      const mid = (i: number) => {
        const a = pts[i % pts.length];
        const b = pts[(i + 1) % pts.length];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      };
      let d = `M${mid(0)[0].toFixed(1)} ${mid(0)[1].toFixed(1)}`;
      for (let i = 1; i <= pts.length; i++) {
        const p = pts[i % pts.length];
        const m = mid(i);
        d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
      }
      out.push(d + "Z");
    }
  }
  return out;
}

/**
 * A sample year of research actions: busier on weekdays, quiet in two holiday spells, and a
 * spike in the week of a conference deadline. Seeded, so it's the same on every load.
 */
function yearOfDays(): HeatmapDay[] {
  const days: HeatmapDay[] = [];
  const end = new Date(`${TODAY}T00:00:00Z`);
  let seed = 11;
  for (let i = 370; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86_400_000);
    seed = (seed * 9301 + 49297) % 233280;
    const r = seed / 233280;
    const iso = d.toISOString().slice(0, 10);
    const wd = d.getUTCDay();
    const month = d.getUTCMonth();
    const quiet = (month === 4 && d.getUTCDate() > 10) || (month === 9 && d.getUTCDate() < 8);
    const deadline = month === 8 && d.getUTCDate() >= 14 && d.getUTCDate() <= 20;
    let v = wd === 0 || wd === 6 ? (r > 0.8 ? Math.round(r * 3) : 0) : r > 0.35 ? Math.round(1 + r * 6) : 0;
    if (quiet) v = r > 0.9 ? 1 : 0;
    if (deadline) v += 5 + Math.round(r * 5);
    days.push({ date: iso, value: v });
  }
  return days;
}
