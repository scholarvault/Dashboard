/**
 * A researcher's public profile (17 Dec 2026): app.scholarvault.in/<handle>, once its owner switches it on in Profile.
 * Read from GET /api/public/profile/:handle: only the fields they set to Everyone, and records that check themselves.
 *
 *   the card    their cover, their photo (a turning gold ring for Gold members), name, role, institution, ORCID, areas
 *   badges      earned from the record: Gold member, ORCID iD, conference checker, scam spotter, member since
 *   numbers     certificates, accepted papers, conferences checked, scams reported (NumberRoll)
 *   activity    their research activity, the same count as their Home (Hairline ActivityHeatmap), when there is any
 *   the record  each certificate opens its own check page (/v/…), each accepted paper its passport (/p/…)
 *   empty       a new researcher still gets a good page: what they've done, and what will show here
 *
 * Pieces: own layout; Hairline NumberRoll and CopyButton; the profile's own cover (ProfileCover) and GoldRing;
 * Lucide icons; Motion for the entrance.
 */
import { useMemo } from "react";
import { ActivityHeatmap } from "@/components/hairline/activity-heatmap";
import { heatmapDays } from "@/app/real/researcher";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { Award, BadgeCheck, CalendarDays, Crown, FileCheck2, Flag, MapPin, ShieldCheck, Sparkles, UserX } from "lucide-react";
import { NumberRoll } from "@/components/hairline/number-roll";
import { CopyButton } from "@/components/hairline/copy-button";
import { GoldRing } from "@/components/brand/gold-ring";
import { PublicFrame } from "@/app/public/PublicFrame";
import { ProfileCover } from "@/app/profile/ProfileCard";
import type { Cover } from "@/app/profile/settings";
import { cn } from "@/lib/utils";

type Pub = {
  handle: string;
  name: string;
  title: string | null;
  department: string | null;
  institution: string | null;
  country: string | null;
  orcid: string | null;
  areas: string[];
  gold: boolean;
  since: string | null;
  photo: string | null;
  cover: Cover | null;
  certificates: { number: string; title: string | null; kind: string | null; at: string | null; edition: string | null }[];
  papers: { reference: string; title: string | null; edition: string | null }[];
  checks: number;
  reports: number;
  activity?: { days: Record<string, number>; total: number };
};

const KIND: Record<string, string> = { presentation: "Presentation", participation: "Participation", reviewer: "Reviewer", keynote: "Keynote", chair: "Session chair", committee: "Committee", best_paper: "Best paper", attendance: "Attendance" };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

export function PublicProfile({ handle: forced }: { handle?: string }) {
  const params = useParams({ strict: false }) as { space?: string };
  const handle = (forced ?? params.space ?? "").toLowerCase();
  const q = useQuery({
    queryKey: ["public-profile", handle],
    queryFn: async (): Promise<Pub | null> => {
      const r = await fetch(`/api/public/profile/${encodeURIComponent(handle)}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`The profile couldn't load (${r.status}).`);
      return (await r.json()) as Pub;
    },
  });

  if (q.isLoading)
    return (
      <PublicFrame width="lg">
        <div className="h-[420px] animate-pulse rounded-3xl border border-line bg-surface" aria-busy="true" />
      </PublicFrame>
    );
  if (!q.data)
    return (
      <PublicFrame width="lg">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-20 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-sunken text-ink-3">
            <UserX className="size-5" />
          </span>
          <p className="text-[16px] font-semibold text-ink">No profile at this address</p>
          <p className="text-[13px] leading-relaxed text-ink-2">{q.error ? (q.error as Error).message : "The link may be mistyped, or its owner hasn't made their profile public."}</p>
          <a href="/" className="mt-1 text-[13px] font-medium text-ink underline underline-offset-2">
            Make your own on ScholarVault
          </a>
        </div>
      </PublicFrame>
    );
  return (
    <PublicFrame width="lg">
      <Profile p={q.data} />
    </PublicFrame>
  );
}

function Profile({ p }: { p: Pub }) {
  const still = useReducedMotion();
  // Built once: a new array every render restarts the heatmap (it showed 0 on the public page).
  const activityDays = useMemo(() => heatmapDays(p.activity?.days), [p.activity]);
  const role = [p.title, p.department].filter(Boolean).join(", ");
  const place = [p.institution, p.country].filter(Boolean).join(", ");
  const year = p.since ? new Date(p.since).getFullYear() : null;
  const url = typeof window === "undefined" ? `/${p.handle}` : `${location.origin}/${p.handle}`;
  const badges = [
    p.orcid && { icon: BadgeCheck, text: "ORCID iD" },
    p.checks >= 3 && { icon: ShieldCheck, text: "Checks conferences before submitting" },
    p.reports > 0 && { icon: Flag, text: "Helps flag predatory conferences" },
    p.certificates.length > 0 && { icon: Award, text: "Verified certificates" },
    year && { icon: CalendarDays, text: `On ScholarVault since ${year}` },
  ].filter(Boolean) as { icon: typeof Crown; text: string; gold?: boolean }[];
  const numbers = [
    { label: "Certificates", value: p.certificates.length, icon: Award },
    { label: "Papers accepted", value: p.papers.length, icon: FileCheck2 },
    { label: "Conferences checked", value: p.checks, icon: ShieldCheck },
    { label: "Scams reported", value: p.reports, icon: Flag },
  ];
  const rise = (i: number) => (still ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] as const } });

  return (
    <div className="flex flex-col gap-4">
      {/* The card */}
      <motion.section {...rise(0)} className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
        <ProfileCover seed={p.name} cover={p.cover} className="h-32 sm:h-44" />
        <div className="px-5 pb-5 sm:px-7 sm:pb-6">
          <div className="flex items-end justify-between gap-3">
            <GoldRing on={p.gold} thick className="relative -mt-14 sm:-mt-16">
              <Avatar name={p.name} src={p.photo} lifted={!p.gold} />
            </GoldRing>
            <CopyButton text={url} label="Share" copiedLabel="Link copied" showLabel variant="outline" aria-label="Copy the link to this profile" />
          </div>
          <h1 className="mt-3 flex flex-wrap items-center gap-2 text-[24px] font-semibold tracking-[-0.02em] text-ink sm:text-[28px]">
            {p.name}
            {p.gold && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[linear-gradient(135deg,#f6dc8c,#d9a441)] px-2 py-0.5 text-[11.5px] font-semibold tracking-normal text-[#3d2a08] shadow-[inset_0_1px_0_rgba(255,255,255,.5)]">
                <Crown className="size-3" /> Gold member
              </span>
            )}
          </h1>
          {role && <p className="mt-0.5 text-[14px] text-ink-2">{role}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-ink-3">
            {place && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {place}
              </span>
            )}
            {p.orcid && (
              <a href={`https://orcid.org/${p.orcid}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-mono hover:text-ink">
                <BadgeCheck className="size-3.5 text-[#E0A145]" /> {p.orcid}
              </a>
            )}
          </div>
          {p.areas.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {p.areas.map((a) => (
                <span key={a} className="rounded-full border border-line bg-paper px-2.5 py-1 text-[12px] text-ink-2">
                  {a}
                </span>
              ))}
            </div>
          )}
          {badges.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              {badges.map((b) => (
                <span key={b.text} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", b.gold ? "bg-[#f6ead2] text-[#7a5310] dark:bg-[#3a2e18] dark:text-[#e9c27a]" : "bg-sunken text-ink-2")}>
                  <b.icon className="size-3.5" /> {b.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </motion.section>

      {/* The numbers */}
      <motion.section {...rise(1)} className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="In numbers">
        {numbers.map((n) => (
          <div key={n.label} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <n.icon className="size-4 text-ink-3" />
            <p className="num mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink">
              <NumberRoll value={n.value} duration={900} />
            </p>
            <p className="mt-1 text-[12px] text-ink-3">{n.label}</p>
          </div>
        ))}
      </motion.section>

      {/* Research activity, the same count as their Home (checks, papers, drafts and saves), last 26 weeks. */}
      {(p.activity?.total ?? 0) > 0 && (
        <motion.section {...rise(2)} className="overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <ActivityHeatmap
            className="!rounded-none !bg-transparent !p-0 !shadow-none [&>div>div]:!p-0"
            title="Research activity"
            description="Checks, papers, drafts and saves, a square a day"
            data={activityDays}
            end={new Date().toISOString().slice(0, 10)}
            weeks={26}
            weekStart={1}
            color="var(--ink)"
            unit={{ one: "action", other: "actions" }}
          />
        </motion.section>
      )}

      {/* The record */}
      <motion.section {...rise(3)} className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
        {/* One line, even on small phones (17 Dec 2026). */}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h2 className="shrink-0 whitespace-nowrap text-[16px] font-semibold text-ink">The record</h2>
          <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] text-ink-3">
            <ShieldCheck className="size-3.5 shrink-0 text-ok" />
            <span className="truncate">Verified on ScholarVault</span>
          </span>
        </div>
        {p.certificates.length === 0 && p.papers.length === 0 ? (
          <div className="mt-4 flex items-start gap-3 rounded-2xl bg-paper p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-wash text-brand-ink">
              <Sparkles className="size-4" />
            </span>
            <div className="text-[13px] leading-relaxed text-ink-2">
              <p className="font-medium text-ink">Certificates and accepted papers will show here.</p>
              <p>
                {p.checks > 0
                  ? `${p.name.split(" ")[0]} has checked ${p.checks} ${p.checks === 1 ? "conference" : "conferences"} before submitting${p.reports > 0 ? ` and reported ${p.reports} ${p.reports === 1 ? "scam" : "scams"}` : ""}.`
                  : "Every certificate issued through ScholarVault, and every accepted paper, appears here with its own check page."}
              </p>
            </div>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {p.certificates.map((c) => (
              <li key={c.number}>
                <a href={`/v/${encodeURIComponent(c.number)}`} className="group flex items-center gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f6ead2] text-[#8a5a12] dark:bg-[#3a2e18] dark:text-[#e9c27a]">
                    <Award className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink group-hover:underline">{c.title || `${KIND[c.kind ?? ""] ?? "Certificate"}${c.edition ? `, ${c.edition}` : ""}`}</span>
                    <span className="block truncate text-[12px] text-ink-3">
                      {[KIND[c.kind ?? ""] ?? "Certificate", c.edition, day(c.at)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="num hidden shrink-0 text-[11px] text-ink-3 sm:block">{c.number}</span>
                </a>
              </li>
            ))}
            {p.papers.map((x) => (
              <li key={x.reference}>
                <a href={`/p/${encodeURIComponent(x.reference)}`} className="group flex items-center gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ok-wash text-ok">
                    <FileCheck2 className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink group-hover:underline">{x.title || "Accepted paper"}</span>
                    <span className="block truncate text-[12px] text-ink-3">{["Accepted", x.edition].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="num hidden shrink-0 text-[11px] text-ink-3 sm:block">{x.reference}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </motion.section>

      <p className="pb-2 text-center text-[11.5px] text-ink-3">
        Only what {p.name.split(" ")[0]} chose to share. Certificates and papers are checked against the issuing conference's records.
      </p>
    </div>
  );
}

function Avatar({ name, src, lifted }: { name: string; src: string | null; lifted: boolean }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className={cn("relative grid size-[104px] shrink-0 place-items-center overflow-hidden rounded-full bg-sunken text-[30px] font-semibold text-ink-2 sm:size-[120px]", lifted && "-mt-14 ring-4 ring-surface sm:-mt-16")}>
      {src ? <img src={src} alt={`${name}'s photo`} className="size-full object-cover" /> : <span aria-label={`${name}'s initials`}>{initials}</span>}
    </span>
  );
}
