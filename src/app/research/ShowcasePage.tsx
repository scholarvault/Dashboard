/**
 * Showcase (/research/showcase): the short list of what you'd want someone
 * to see first: awards, talks, chairing, reviewing, grants. New to this app
 * (production's /showcase is a reel of tool videos, a different job).
 *
 *   shelf     three featured items, in the order you choose
 *   record    everything, each with how it is known to be true:
 *               issued here    a ScholarVault certificate, with a check link
 *               checked        evidence the ScholarVault team looked at
 *               evidence       a file or link you added, not checked yet
 *               self-reported  your word only
 *             Hide what you don't want shown; participation is hidden
 *             to start with.
 *   add       an award, grant, patent or talk from elsewhere, with a link
 *   check     "Ask us to check" sends the evidence to the ScholarVault team
 *             (askTeam, topic evidence); their answer comes to the inbox
 *   preview   how the page reads to someone else. Publishing it waits
 *             for real data, and the page says so.
 *
 * Data: certificates from credentialsFor(); the rest is sample, kept on
 * this device. With real data on: credentials plus a showcase_items table
 * (kind, title, issuer, year, evidence_url, proof, hidden, position).
 */
import { publicProfile, useProfileSettings } from "@/app/profile/settings";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ArrowDown, ArrowUp, Award, BookOpenCheck, Eye, EyeOff, FileCheck2, HandCoins, Lightbulb, Link2, Mic, Paperclip, Pin, Plus, ShieldCheck, Trophy, UsersRound, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { toast } from "@/components/hairline/toast-stack";
import { Hint, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { askTeam, teamRequests, useFlow } from "@/app/flow/store";
import { credentialsFor, credentialUrl } from "@/app/public/records";
import { useProfile } from "@/app/profile/profile";
import { useMyCertificates, useReviewHome, type ReviewHome } from "@/app/api";
import { useResearcherOverview, type ResearcherOverview } from "@/app/real/researcher";
import type { Credential } from "@/app/public/records";

export type Kind = "award" | "talk" | "review" | "paper" | "grant" | "patent" | "attended";
export type Proof = "issued" | "checked" | "evidence" | "self";
export type Item = { id: string; kind: Kind; title: string; by: string; year: string; proof: Proof; check?: string; link?: string };

export const ICON: Record<Kind, typeof Trophy> = { award: Trophy, talk: Mic, review: BookOpenCheck, paper: FileCheck2, grant: HandCoins, patent: Lightbulb, attended: UsersRound };
export const KIND: Record<Kind, string> = { award: "Award", talk: "Talk or chairing", review: "Reviewing", paper: "Paper presented", grant: "Grant", patent: "Patent", attended: "Took part" };
export const PROOF: Record<Proof, { label: string; tone: string; say: string }> = {
  issued: { label: "Issued on ScholarVault", tone: "bg-ok-wash text-ok", say: "A certificate the organizers issued here. Anyone can check it." },
  checked: { label: "Checked by ScholarVault", tone: "bg-ok-wash text-ok", say: "The ScholarVault team looked at the evidence." },
  evidence: { label: "Evidence attached", tone: "bg-info-wash text-info", say: "A file or link is attached. Not checked yet." },
  self: { label: "Your word", tone: "bg-sunken text-ink-3", say: "Nothing attached. Shown as self-reported." },
};

/** Things from elsewhere (sample). */
const OWN: Item[] = [
  { id: "own-1", kind: "award", title: "Young Researcher Award", by: "State science council (sample)", year: "2025", proof: "checked", link: "https://example.org/awards/2025" },
  { id: "own-2", kind: "grant", title: "Seed research grant, ₹4 lakh", by: "Your university (sample)", year: "2024", proof: "evidence", link: "https://example.edu/grants/seed-2024.pdf" },
  { id: "own-3", kind: "patent", title: "Patent filed: offline-first repository mirror", by: "Indian Patent Office (sample)", year: "2025", proof: "self" },
];

export type Saved = { shelf: string[]; hidden: string[]; added: Item[]; auto: boolean; seeded?: boolean };
const KEY = "sv:showcase:v1";
/** Demo off: your own shelf and additions, kept apart from the sample's. */
const REAL_KEY = "sv:showcase:real:v1";
const START: Saved = { shelf: ["SVC-ICDS25-000502", "own-1", "SVC-NCRA26-000008"], hidden: [], added: [], auto: true };
const REAL_START: Saved = { shelf: [], hidden: [], added: [], auto: true };
export function loadSaved(real = false): Saved {
  try {
    return { ...(real ? REAL_START : START), ...JSON.parse(localStorage.getItem(real ? REAL_KEY : KEY) ?? "{}") };
  } catch {
    return real ? REAL_START : START;
  }
}

/** A certificate as a showcase item: issued here, with its check link. */
const certItem = (c: Credential): Item => {
  const k = c.kind.toLowerCase();
  const kind: Kind = k.includes("award") ? "award" : k.includes("chair") || k.includes("talk") || k.includes("speaker") ? "talk" : k.includes("review") ? "review" : k.includes("participation") || k.includes("attend") ? "attended" : "paper";
  return { id: c.number, kind, title: c.for, by: c.edition.name, year: (c.issuedAt ?? "").slice(0, 4), proof: "issued", check: c.number };
};

/**
 * Demo off: what ScholarVault's own records show about you, beside your certificates: conferences you chair or
 * organise, papers accepted, and reviews completed (per conference). Each is a record here, so it reads as checked.
 */
function recordItems(ov: ResearcherOverview | undefined, rv: ReviewHome | undefined): Item[] {
  const out: Item[] = [];
  const year = (iso: string | null | undefined) => (iso ?? "").slice(0, 4);
  for (const r of ov?.roles ?? []) {
    // Staff roles (certificate or finance managers) are permissions, not something to show.
    if (/manager|staff|admin|finance|support/i.test(r.role)) continue;
    const role = r.role.replace(/[_-]/g, " ");
    out.push({ id: `role-${r.role}-${r.edition.id}`, kind: /review/i.test(r.role) ? "review" : "talk", title: `${role.charAt(0).toUpperCase()}${role.slice(1)}, ${r.edition.fullName || r.edition.name}`, by: r.edition.name, year: year(r.edition.startsAt), proof: "checked", link: r.edition.website ?? `/c/${r.edition.slug}` });
  }
  for (const p of ov?.submissions ?? []) if (p.decision === "accepted") out.push({ id: `paper-${p.id}`, kind: "paper", title: `Accepted: “${p.title}”`, by: p.edition?.name ?? "", year: year(p.edition?.startsAt ?? p.updatedAt), proof: "checked", link: p.number ? `/p/${p.number}` : undefined });
  const done = new Map<string, { n: number; at: string }>();
  for (const a of rv?.items ?? []) if (a.status === "done") done.set(a.conference, { n: (done.get(a.conference)?.n ?? 0) + 1, at: a.completedAt ?? "" });
  for (const [conf, d] of done) out.push({ id: `review-${conf}`, kind: "review", title: `Reviewed ${d.n} ${d.n === 1 ? "paper" : "papers"} for the programme committee`, by: conf, year: year(d.at), proof: "checked" });
  return out;
}

/** Every item for an account: its issued certificates, then the rest. */
export function showcaseItems(email: string, demo: boolean, added: Item[]): Item[] {
  if (!demo) return [];
  const certs: Item[] = credentialsFor(email, demo)
    .filter((c) => c.status === "issued")
    .map(certItem);
  return [...certs, ...OWN, ...added];
}

/** What a visitor sees: the shelf first, then everything not hidden. Participation stays hidden unless shown. */
export function publicShowcase(email: string, demo: boolean, saved: Saved) {
  const items = showcaseItems(email, demo, saved.added);
  const hidden = new Set([...saved.hidden, ...items.filter((i) => i.kind === "attended" && !saved.hidden.includes(`show:${i.id}`)).map((i) => i.id)]);
  const shown = items.filter((i) => !hidden.has(i.id));
  const shelf = saved.shelf.map((id) => shown.find((i) => i.id === id)).filter(Boolean) as Item[];
  return { shelf, rest: shown.filter((i) => !saved.shelf.includes(i.id)) };
}

export function ShowcasePage() {
  const [demo] = useDemo();
  const v = useViewer();
  const flow = useFlow();
  const [saved, setSaved] = useState<Saved>(() => loadSaved(!demo));
  const realCerts = useMyCertificates();
  const ov = useResearcherOverview();
  const reviews = useReviewHome();
  const [filter, setFilter] = useState<"all" | Proof>("all");
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(demo ? KEY : REAL_KEY, JSON.stringify(saved));
    } catch {
      /* private mode */
    }
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // eslint-disable-next-line react-hooks/exhaustive-deps -- flow: a certificate issued elsewhere shows at once
  const items = useMemo<Item[]>(
    () => (demo ? showcaseItems(v.email, demo, saved.added) : [...(realCerts.data?.items ?? []).filter((c) => c.status === "issued").map(certItem), ...recordItems(ov.data, reviews.data), ...saved.added]),
    [demo, v.email, flow, saved.added, realCerts.data, ov.data, reviews.data],
  );
  // Demo off, first visit: the shelf starts with your first three records, as the designed page does; after that it is yours.
  const ready = !demo && !realCerts.isLoading && !ov.isLoading && !reviews.isLoading;
  useEffect(() => {
    if (!ready || saved.seeded || saved.shelf.length || !items.length) return;
    setSaved({ ...saved, seeded: true, shelf: items.filter((i) => i.kind !== "attended").slice(0, 3).map((i) => i.id) });
  }, [ready, items]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!demo && (realCerts.isLoading || ov.isLoading)) return <div className="h-48 animate-pulse rounded-2xl bg-sunken" aria-busy="true" />;

  // Participation is weak evidence of anything: hidden unless you show it.
  const hidden = new Set([...saved.hidden, ...items.filter((i) => i.kind === "attended" && !saved.hidden.includes(`show:${i.id}`)).map((i) => i.id)]);
  const isHidden = (id: string) => hidden.has(id);
  const toggleHidden = (it: Item) => {
    if (it.kind === "attended") {
      const key = `show:${it.id}`;
      setSaved({ ...saved, hidden: saved.hidden.includes(key) ? saved.hidden.filter((x) => x !== key) : [...saved.hidden, key] });
    } else setSaved({ ...saved, hidden: saved.hidden.includes(it.id) ? saved.hidden.filter((x) => x !== it.id) : [...saved.hidden, it.id], shelf: saved.shelf.filter((x) => x !== it.id) });
  };
  const shelf = saved.shelf.map((id) => items.find((i) => i.id === id)).filter(Boolean) as Item[];
  const pin = (id: string) => {
    if (saved.shelf.includes(id)) setSaved({ ...saved, shelf: saved.shelf.filter((x) => x !== id) });
    else if (saved.shelf.length >= 3) toast.error("The shelf holds three. Take one off first.");
    else setSaved({ ...saved, shelf: [...saved.shelf, id] });
  };
  const move = (i: number, d: -1 | 1) => {
    const s = [...saved.shelf];
    [s[i], s[i + d]] = [s[i + d], s[i]];
    setSaved({ ...saved, shelf: s });
  };
  const asked = (id: string) => teamRequests(flow).find((r) => r.topic === "evidence" && r.ref === id);
  const ask = (it: Item) => {
    askTeam({ topic: "evidence", subject: it.title, body: `${KIND[it.kind]} from ${it.by}, ${it.year}. Evidence: ${it.link}`, ref: it.id });
    toast.success("Sent to the ScholarVault team. The answer comes to your inbox.");
  };
  const shown = items.filter((i) => !isHidden(i.id));
  const list = items.filter((i) => filter === "all" || i.proof === filter);
  const counts = (p: Proof) => items.filter((i) => i.proof === p).length;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Shelf */}
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[15px] font-semibold text-ink">The shelf</h2>
            <InfoTip>The three things someone sees first. Pin from the list below; the arrows change the order.</InfoTip>
          </div>
          <LayoutGroup>
            <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[0, 1, 2].map((i) => {
                const it = shelf[i];
                if (!it)
                  return (
                    <li key={`empty-${i}`} className="grid min-h-14 place-items-center rounded-xl border border-dashed sm:min-h-[132px] border-line-strong p-3 text-center text-[12px] text-ink-3">
                      Pin something from the list
                    </li>
                  );
                const Icon = ICON[it.kind];
                return (
                  <motion.li layout key={it.id} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border border-brand/30 sm:flex sm:min-h-[132px] sm:flex-col sm:items-stretch bg-gradient-to-b from-brand-wash/60 to-surface p-3">
                    <div className="contents sm:flex sm:items-start sm:justify-between sm:gap-2">
                      <span className="col-start-1 row-span-2 grid size-9 place-items-center rounded-full bg-surface text-brand-ink shadow-card">
                        <Icon className="size-4" />
                      </span>
                      <div className="col-start-3 row-span-2 row-start-1 flex gap-0.5 pointer-coarse:gap-2">
                        <Hint label="Earlier">
                          <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move earlier" className="tap relative grid size-6 place-items-center rounded-md text-ink-3 hover:bg-sunken disabled:opacity-30 pointer-coarse:size-9">
                            <ArrowUp className="size-3.5 sm:-rotate-90" />
                          </button>
                        </Hint>
                        <Hint label="Later">
                          <button type="button" disabled={i === shelf.length - 1} onClick={() => move(i, 1)} aria-label="Move later" className="tap relative grid size-6 place-items-center rounded-md text-ink-3 hover:bg-sunken disabled:opacity-30 pointer-coarse:size-9">
                            <ArrowDown className="size-3.5 sm:-rotate-90" />
                          </button>
                        </Hint>
                        <Hint label="Take off the shelf">
                          <button type="button" onClick={() => pin(it.id)} aria-label="Take off the shelf" className="tap relative grid size-6 place-items-center rounded-md text-ink-3 hover:bg-sunken pointer-coarse:size-9">
                            <X className="size-3.5" />
                          </button>
                        </Hint>
                      </div>
                    </div>
                    <p className="col-start-2 row-start-1 line-clamp-2 text-[13px] font-semibold leading-snug text-ink sm:mt-2">{it.title}</p>
                    <p className="col-start-2 row-start-2 text-[11.5px] text-ink-3 sm:mt-auto sm:pt-1">
                      {it.by} · {it.year}
                    </p>
                  </motion.li>
                );
              })}
            </ol>
          </LayoutGroup>
        </section>

        {/* Record */}
        <section className="rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[15px] font-semibold text-ink">Everything</h2>
              <InfoTip>Each line says how it's known to be true. Hidden lines stay here but don't show to anyone else.</InfoTip>
            </div>
            <span className="flex-1" />
            <Button size="sm" variant="outline" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
              <Plus /> Add from elsewhere
            </Button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto border-b border-line px-4 py-2.5 [scrollbar-width:none]" role="radiogroup" aria-label="Show">
            {(["all", "issued", "checked", "evidence", "self"] as const).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)} className={cn("tap relative shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors", filter === f ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken")}>
                {f === "all" ? `All ${items.length}` : `${PROOF[f].label} ${counts(f)}`}
              </button>
            ))}
          </div>
          <AnimatePresence initial={false}>
            {adding && <AddForm onAdd={(it) => (setSaved({ ...saved, added: [...saved.added, it] }), setAdding(false), toast.success("Added. It shows as yours to vouch for until it's checked."))} onCancel={() => setAdding(false)} />}
          </AnimatePresence>
          <ul className="divide-y divide-line">
            {list.map((it) => {
              const Icon = ICON[it.kind];
              const off = isHidden(it.id);
              const req = asked(it.id);
              const onShelf = saved.shelf.includes(it.id);
              return (
                <li key={it.id} className={cn("flex items-start gap-3 px-4 py-3", off && "opacity-55")}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-snug text-ink">{it.title}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink-3">
                      {KIND[it.kind]} · {it.by} · {it.year}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[10.5px] font-medium", PROOF[it.proof].tone)}>
                        {it.proof === "evidence" && <Paperclip className="size-3" />}
                        {(it.proof === "issued" || it.proof === "checked") && <ShieldCheck className="size-3" />}
                        {PROOF[it.proof].label}
                      </span>
                      {it.check && (
                        <a href={credentialUrl(it.check)} target="_blank" rel="noreferrer" className="tap relative font-mono text-[10.5px] text-ink-3 underline-offset-2 hover:text-ink hover:underline">
                          check {it.check}
                        </a>
                      )}
                      {it.link && !it.check && (
                        <a href={it.link} target="_blank" rel="noreferrer" className="tap relative inline-flex items-center gap-1 text-[10.5px] text-ink-3 hover:text-ink">
                          <Link2 className="size-3" /> evidence
                        </a>
                      )}
                      {it.proof === "evidence" &&
                        demo &&
                        (req ? (
                          <span className="text-[10.5px] font-medium text-ink-3">{req.status === "open" ? "With the team" : "Answered: see your inbox"}</span>
                        ) : (
                          <button type="button" onClick={() => ask(it)} className="tap relative text-[10.5px] font-medium text-ink-2 underline underline-offset-2 hover:text-ink">
                            Ask us to check
                          </button>
                        ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5 pointer-coarse:gap-2">
                    <Hint label={onShelf ? "Take off the shelf" : "Put on the shelf"}>
                      <button type="button" disabled={off} onClick={() => pin(it.id)} aria-pressed={onShelf} aria-label={onShelf ? "Take off the shelf" : "Put on the shelf"} className={cn("tap relative grid size-8 place-items-center rounded-md hover:bg-sunken disabled:opacity-40 pointer-coarse:size-9", onShelf ? "text-brand" : "text-ink-3")}>
                        <Pin className="size-4" fill={onShelf ? "currentColor" : "none"} />
                      </button>
                    </Hint>
                    <Hint label={off ? "Show it" : "Hide it from others"}>
                      <button type="button" onClick={() => toggleHidden(it)} aria-pressed={off} aria-label={off ? "Show it" : "Hide it from others"} className="tap relative grid size-8 place-items-center rounded-md text-ink-3 hover:bg-sunken pointer-coarse:size-9">
                        {off ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </Hint>
                  </div>
                </li>
              );
            })}
          </ul>
          <label className="flex cursor-pointer items-center gap-3 border-t border-line px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-ink">New certificates go on by themselves</span>
              <span className="block text-[11.5px] text-ink-3">When an organizer issues you one, it joins the list. Participation stays hidden.</span>
            </span>
            <Switch checked={saved.auto} onCheckedChange={(c) => setSaved({ ...saved, auto: c })} />
          </label>
        </section>
      </div>

      <Preview name={v.name} shelf={shelf} shown={shown} />
    </div>
  );
}

/* ── Add from elsewhere ───────────────────────────────────── */

function AddForm({ onAdd, onCancel }: { onAdd: (it: Item) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<Kind>("award");
  const [title, setTitle] = useState("");
  const [by, setBy] = useState("");
  const [year, setYear] = useState("2026");
  const [link, setLink] = useState("");
  const ok = title.trim().length > 2 && by.trim().length > 1 && /^\d{4}$/.test(year);
  const field = "h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink placeholder:text-ink-3";
  return (
    <motion.form
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      className="overflow-hidden border-b border-line bg-sunken/50"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const url = link.trim();
        onAdd({ id: `own-${Date.now()}`, kind, title: title.trim(), by: by.trim(), year, proof: /^https?:\/\//.test(url) ? "evidence" : "self", link: /^https?:\/\//.test(url) ? url : undefined });
      }}
    >
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          What it is
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={field}>
            {(["award", "grant", "patent", "talk", "review"] as Kind[]).map((k) => (
              <option key={k} value={k}>
                {KIND[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          Year
          <input value={year} onChange={(e) => setYear(e.target.value)} inputMode="numeric" maxLength={4} className={cn(field, "num")} />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3 sm:col-span-2">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Best poster, Women in Computing Summit" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          Given by
          <input value={by} onChange={(e) => setBy(e.target.value)} placeholder="Who gave it" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          Evidence link (optional)
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" inputMode="url" className={field} />
        </label>
      </div>
      <div className="flex items-center justify-end gap-2 px-4 pb-4">
        <p className="mr-auto text-[11.5px] text-ink-3">{link ? "With a link, you can ask us to check it." : "Without a link it shows as your word."}</p>
        <Button size="sm" variant="ghost" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" type="submit" disabled={!ok}>
          Add it
        </Button>
      </div>
    </motion.form>
  );
}

/** The sample viewer's public page address (/s/<slug>). */
export const SHOWCASE_SLUG = "shyam-r";

/* ── How it reads to someone else ─────────────────────────── */

function Preview({ name: account, shelf, shown }: { name: string; shelf: Item[]; shown: Item[] }) {
  // What the public sees: fields set to organizers-only or only-you are left out (profile settings, 17 Dec 2026).
  const vis = useProfileSettings();
  const ownProfile = useProfile();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profile = useMemo(() => publicProfile(ownProfile, vis.seen), [ownProfile, vis.settings]);
  const [demo] = useDemo();
  const name = profile.printName || account;
  const checkable = shown.filter((i) => i.check);
  const links = checkable.map((i) => `${i.title} (${i.by}): ${location.origin}${credentialUrl(i.check!)}`).join("\n");
  const groups: { k: Kind[]; label: string }[] = [
    { k: ["award"], label: "Awards" },
    { k: ["talk"], label: "Talks and chairing" },
    { k: ["paper"], label: "Papers presented" },
    { k: ["review"], label: "Reviewing" },
    { k: ["grant", "patent"], label: "Grants and patents" },
    { k: ["attended"], label: "Took part" },
  ];
  return (
    <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4 xl:self-start">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">How it reads to someone else</p>
        {demo && <span className="rounded-md bg-sunken px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-3">Sample</span>}
      </div>
      {/* Paper-white in both themes: it's what a committee sees. */}
      <article className="rounded-2xl border border-[#e6e1d6] bg-white p-5 text-[#1f1d19] shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-[#f1ede5] text-[15px] font-semibold">{name.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">{name}</p>
            <p className="text-[12px] text-[#6b665c]">{[profile.title, profile.department, profile.institution].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        {shelf.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-1.5">
            {shelf.map((it) => {
              const Icon = ICON[it.kind];
              return (
                <div key={it.id} className="flex min-w-0 flex-col items-center gap-1 rounded-lg border border-[#eadfc8] bg-[#fbf6ea] px-1.5 py-2 text-center">
                  <Icon className="size-4 text-[#8a6418]" />
                  <p className="line-clamp-2 text-[10.5px] font-semibold leading-tight">{it.title}</p>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-col gap-3">
          {groups.map((g) => {
            const rows = shown.filter((i) => g.k.includes(i.kind));
            if (!rows.length) return null;
            return (
              <div key={g.label}>
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#8b8577]">{g.label}</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {rows.map((i) => (
                    <li key={i.id} className="flex items-baseline gap-2 text-[12px] leading-snug">
                      <span className="min-w-0 flex-1">
                        {i.title} <span className="text-[#8b8577]">· {i.by}, {i.year}</span>
                      </span>
                      {(i.proof === "issued" || i.proof === "checked") && <ShieldCheck className="size-3 shrink-0 translate-y-0.5 text-[#2f7a4f]" aria-label={PROOF[i.proof].label} />}
                      {i.proof === "self" && <span className="shrink-0 text-[10px] text-[#8b8577]">self-reported</span>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="mt-4 border-t border-[#eee9df] pt-3 text-[10.5px] text-[#8b8577]">A shield means ScholarVault issued it or checked the evidence.</p>
      </article>
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <p className="text-[13px] font-semibold text-ink">Share it</p>
        <p className="mt-0.5 text-[11.5px] text-ink-3">Your public page, or just the check links: each link opens the certificate's own record.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {demo && (
            <Button size="sm" render={<a href={`/s/${SHOWCASE_SLUG}`} target="_blank" rel="noreferrer" />}>
              <Eye /> Open your public page
            </Button>
          )}
          <CopyButton text={links} label={`Copy ${checkable.length} check links`} variant="outline" showLabel />
        </div>
        {demo ? <p className="mt-1.5 font-mono text-[10.5px] text-ink-3">{location.host}/s/{SHOWCASE_SLUG} · Sample page</p> : <p className="mt-1.5 text-[10.5px] text-ink-3">A public Showcase page comes later; each check link works now.</p>}
        <ul className="mt-3 flex flex-col gap-1.5">
          {(Object.keys(PROOF) as Proof[]).map((p) => (
            <li key={p} className="flex items-start gap-2 text-[11.5px] text-ink-3">
              <span className={cn("mt-0.5 shrink-0 rounded px-1 py-px text-[10px] font-medium", PROOF[p].tone)}>{p === "self" ? "Word" : p === "evidence" ? "Evidence" : <ShieldCheck className="size-3" />}</span>
              <span>
                <b className="font-medium text-ink-2">{PROOF[p].label}.</b> {PROOF[p].say}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
        <Award className="size-3.5 shrink-0" /> Organizers issue certificates; you can't edit those lines, only show or hide them.
      </p>
    </aside>
  );
}
