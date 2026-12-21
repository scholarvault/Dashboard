/**
 * Connecting one service. Replaces the key dialogs that copied the live
 * Connections page (one labelled field per secret, then "Save and test").
 *
 * The job is the same: get credentials from the person, prove they work,
 * and say what they will feed. The interaction is new:
 *  - Smart paste. People copy a JSON key file, a key, or a few key=value
 *    lines from a dashboard. Paste all of it in one place; we sort it into
 *    the right slots, recognise the provider from the key's prefix, and
 *    pull the service-account email out of a JSON key so it can be copied
 *    straight into GA4 or Search Console.
 *  - A live trace instead of a spinner: reach the service, sign in, read
 *    one record, map it to widgets. When a step fails, the trace stops on
 *    it and the fix is written there, with the exact address to grant.
 *  - After it works, the first record read is shown, and each widget it
 *    feeds can be switched on or off.
 * One-click (OAuth) services show what we will read beside what we never
 * do, then the same trace. Preview only: nothing leaves the browser.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ClipboardPaste, Copy, Download, ExternalLink, KeyRound, Link2, Loader2, Lock, MousePointerClick, PenLine, RotateCcw, ShieldCheck, Sparkles, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetPopup, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { Role } from "./catalog";
import type { Auth, Connector } from "./connectors";
import { SOURCES, SourceTile, type SourceId } from "./sources";
import { setConnectorOverride, refreshLiveConnections, useLiveConnections } from "./connector-state";
import { useDemo } from "@/app/demo";
import { WhatsAppConnectorPanel } from "./whatsapp-connector-panel";

const isOn = (c: Connector) => ["connected", "worker", "syncing", "failed", "rekey"].includes(c.status);

/* What each service needs. Labels are ours; the job comes from the live forms. */
type Slot = { key: string; label: string; secret?: boolean; optional?: boolean; match: RegExp };
const SLOTS: Partial<Record<SourceId, Slot[]>> = {
  ga4: [
    { key: "property", label: "Property", match: /property/i },
    { key: "sa", label: "Service account key", secret: true, match: /service|json|credential/i },
  ],
  gsc: [
    { key: "site", label: "Site", match: /site|domain|url/i },
    { key: "sa", label: "Service account key", secret: true, match: /service|json|credential/i },
  ],
  clarity: [
    { key: "project", label: "Project", match: /project/i },
    { key: "token", label: "Export token", secret: true, match: /token|key/i },
  ],
  sentry: [
    { key: "org", label: "Organization", match: /org|slug/i },
    { key: "token", label: "Auth token", secret: true, match: /token|key/i },
  ],
  resend: [
    { key: "key", label: "API key", secret: true, match: /key|token/i },
    { key: "domain", label: "Sending domain", match: /domain|from/i },
  ],
  dodo: [
    { key: "key", label: "Live key", secret: true, match: /api|key/i },
    { key: "webhook", label: "Webhook secret", secret: true, optional: true, match: /webhook|whsec|signing/i },
  ],
  omniware: [
    { key: "merchant", label: "Merchant", match: /merchant|mid/i },
    { key: "key", label: "API key", secret: true, match: /api|key/i },
    { key: "salt", label: "Salt", secret: true, match: /salt/i },
  ],
  bank: [
    { key: "name", label: "Account name", match: /name|holder/i },
    { key: "number", label: "Account number", secret: true, match: /account|number|acc/i },
    { key: "ifsc", label: "IFSC", match: /ifsc/i },
    { key: "upi", label: "UPI ID", optional: true, match: /upi|vpa/i },
  ],
  scopus: [
    { key: "key", label: "Institution key", secret: true, match: /key|api/i },
    { key: "inst", label: "Insttoken", secret: true, optional: true, match: /inst/i },
  ],
  zotero: [
    { key: "user", label: "User", match: /user/i },
    { key: "key", label: "API key", secret: true, match: /key|api/i },
  ],
  crossrefDeposit: [
    { key: "user", label: "Depositor", match: /user|depositor/i },
    { key: "pass", label: "Password", secret: true, match: /pass/i },
    { key: "prefix", label: "DOI prefix", match: /prefix|doi/i },
  ],
  ai: [
    { key: "key", label: "API key", secret: true, match: /key|api/i },
    { key: "model", label: "Model", optional: true, match: /model/i },
  ],
  brevo: [{ key: "key", label: "API key (xkeysib-…)", secret: true, match: /key|token/i }],
  sendpulse: [
    { key: "clientId", label: "Client ID", match: /client|user|id/i },
    { key: "secret", label: "Client secret", secret: true, match: /secret|key/i },
  ],
  telegram: [
    { key: "token", label: "Bot token", secret: true, match: /token|key/i },
    { key: "chatId", label: "Committee chat ID", optional: true, match: /chat/i },
  ],
  posthog: [
    { key: "key", label: "Project API key (phc_…)", secret: true, match: /key|token/i },
    { key: "host", label: "Host", optional: true, match: /host|url/i },
  ],
  cfAnalytics: [{ key: "token", label: "Web Analytics site token", secret: true, match: /token|key/i }],
  healthchecks: [{ key: "url", label: "Site or endpoint to watch", optional: true, match: /url|site|host|endpoint/i }],
  zenodo: [{ key: "key", label: "Personal access token", secret: true, optional: true, match: /token|key/i }],
  ror: [{ key: "query", label: "Institution to look up", optional: true, match: /query|name|org|institution/i }],
  ics: [{ key: "slug", label: "Conference slug", optional: true, match: /slug|id|conference/i }],
};

/** Fake values only, so the preview can show the sorting without a real secret. */
const SAMPLE: Partial<Record<SourceId, string>> = {
  ga4: 'property=527828028\n{"type":"service_account","project_id":"icds-analytics","client_email":"sv-reader@icds-analytics.iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\\nSAMPLE\\n-----END PRIVATE KEY-----"}',
  gsc: 'sc-domain:icds2027.org\n{"type":"service_account","project_id":"icds-analytics","client_email":"sv-reader@icds-analytics.iam.gserviceaccount.com","private_key":"SAMPLE"}',
  resend: "re_SAMPLE_9f2c41ab  mail.icds2027.org",
  omniware: "merchant_id = SAMPLE00412\napi_key = sample_ak_8c1e2f\nsalt = sample_salt_77ab",
  dodo: "api_key: sample_live_4f2a90\nwebhook_secret: whsec_SAMPLE_c19d",
  ai: "sk-ant-SAMPLE-0b7e3c",
  sentry: "org=icds\nsntrys_SAMPLE_a81f",
  zotero: "user=1234567\nkey=SAMPLEzoteroKey9",
  crossrefDeposit: "username=icds_dep\npassword=sample-pass\nprefix=10.12345",
};

type Sniffed = { values: Record<string, string>; sa?: { email: string; project: string }; provider?: "anthropic" | "openai"; unknown: string[] };

function sniff(text: string, slots: Slot[]): Sniffed {
  const out: Sniffed = { values: {}, unknown: [] };
  const free = (pred: (s: Slot) => boolean) => slots.find((s) => !out.values[s.key] && pred(s));
  let rest = text;
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (json) {
    try {
      const j = JSON.parse(json) as Record<string, string>;
      if (j.type === "service_account" && j.client_email) {
        out.sa = { email: j.client_email, project: j.project_id };
        const s = free((x) => x.key === "sa");
        if (s) out.values[s.key] = `${j.project_id}.json`;
      }
      rest = text.replace(json, " ");
    } catch {
      /* not JSON after all; fall through to tokens */
    }
  }
  for (const raw of rest.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    // BotFather tokens and similar "id:secret" strings are one value, not key = value.
    if (/^\d{5,}:[A-Za-z0-9_-]{10,}$/.test(line)) {
      const s = free((x) => !!x.secret);
      if (s) out.values[s.key] = line;
      else out.unknown.push(line.slice(0, 12));
      continue;
    }
    const kv = line.match(/^([\w .-]+?)\s*[=:]\s*(.+)$/);
    if (kv && !/^sc-domain$/i.test(kv[1]) && !/^https?$/i.test(kv[1])) {
      const s = free((x) => x.match.test(kv[1]));
      if (s) out.values[s.key] = kv[2].trim();
      else out.unknown.push(kv[1]);
      continue;
    }
    for (const tok of line.split(/\s+/)) {
      let s: Slot | undefined;
      if (/^sk-ant-/.test(tok)) (out.provider = "anthropic"), (s = free((x) => x.key === "key"));
      else if (/^sk-/.test(tok)) (out.provider = "openai"), (s = free((x) => x.key === "key"));
      else if (/^(re_|sntrys_|whsec_)/.test(tok)) s = tok.startsWith("whsec_") ? free((x) => x.key === "webhook") : free((x) => !!x.secret);
      else if (/^sc-domain:|^https?:\/\//.test(tok)) s = free((x) => x.key === "site");
      else if (/^10\.\d{4,}$/.test(tok)) s = free((x) => x.key === "prefix");
      else if (/^\d{5,12}$/.test(tok)) s = free((x) => !x.secret && /property|project|user|merchant/i.test(x.label));
      else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(tok)) s = free((x) => x.key === "domain" || x.key === "site");
      else s = free((x) => !!x.secret);
      if (s) out.values[s.key] = tok;
      else out.unknown.push(tok.slice(0, 12));
    }
  }
  return out;
}

const mask = (v: string) => (v.length <= 8 ? "••••••" : `${v.slice(0, 4)}••••${v.slice(-4)}`);

/* What the first read looks like, per service. Sample values. */
const FIRST_READ: Partial<Record<SourceId, [string, string][]>> = {
  ga4: [["Sessions, last 7 days", "1,204"], ["Top page", "/call-for-papers"], ["Top source", "google / organic"]],
  gsc: [["Clicks, last 28 days", "862"], ["Top query", "icds 2027"]],
  resend: [["Domain", "verified"], ["Last email", "delivered 2 h ago"]],
  dodo: [["Last payment", "₹4,500 · succeeded"], ["Webhook", "receiving"]],
  omniware: [["Merchant", "active"], ["Last settlement", "3 Dec"]],
  ai: [["Model answered", "in 1.2 s"], ["Rate limit", "within plan"]],
  orcid: [["Works", "24"], ["Employment", "1 current"]],
  zotero: [["Library", "312 items"], ["Collections", "9"]],
};

type Phase = "idle" | "auth" | "trace" | "ok" | "bad";

/** Connectors the Worker can really check from here (POST /api/organizer/connectors/test). */
const SERVER_TEST = new Set<SourceId>(["ror", "zenodo", "brevo", "sendpulse", "telegram", "healthchecks", "ics", "posthog", "cfAnalytics"]);

type LiveRead = { ok: boolean; firstRead: [string, string][]; summary: string };

export function ConnectDialog({ c, role, trigger }: { c: Connector; role: Role; trigger: ReactNode }) {
  const s = SOURCES[c.id];
  const ways = [c.auth, ...(c.also ?? [])];
  const [way, setWay] = useState<Auth>(c.auth);
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempt, setAttempt] = useState(0);
  const [paste, setPaste] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [live, setLive] = useState<LiveRead | null>(null);
  const [livePending, setLivePending] = useState(false);
  /** What the last real probe said, so a failed check names its own reason. */
  const liveRow = useLiveConnections()[c.id];
  const slots = SLOTS[c.id] ?? [{ key: "key", label: "API key", secret: true, match: /key|token/i }];
  const sn = useMemo(() => sniff(paste, slots), [paste, slots]);
  const values = { ...sn.values, ...manual };
  const needed = slots.filter((x) => !x.optional);
  const complete = needed.every((x) => values[x.key]);
  const keyed = way === "API key" || way === "Institution key";
  const willFail = c.status === "failed" && attempt === 0;
  /** WhatsApp is a live adapter: real handshake, QR pairing, number check, webhook URL. */
  const isWhatsApp = c.id === "whatsapp";

  async function runServerTest() {
    setLivePending(true);
    setLive(null);
    try {
      const res = await fetch("/api/organizer/connectors/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, values }),
      });
      const data = (await res.json()) as { ok?: boolean; summary?: string; firstRead?: [string, string][] };
      setLive({ ok: Boolean(data.ok), summary: data.summary ?? "", firstRead: data.firstRead ?? [] });
      if (data.ok) {
        setConnectorOverride(c.id, {
          status: "connected",
          lastCheckedAt: new Date().toISOString(),
          summary: data.summary ?? "",
        });
        // Persist it: the badge reads the database, not this browser.
        void fetch(`/api/connectors/${c.id}/connect`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config: { label: SOURCES[c.id].name } }),
        })
          .then(() => refreshLiveConnections())
          .catch(() => {});
      }
    } catch {
      setLive({ ok: false, summary: "Could not reach the Worker check endpoint.", firstRead: [] });
    } finally {
      setLivePending(false);
    }
  }

  function run() {
    setPhase(way === "Sign in" ? "auth" : "trace");
    if (way === "Sign in") setTimeout(() => setPhase("trace"), 1300);
    if (SERVER_TEST.has(c.id)) void runServerTest();
  }
  function reset() {
    setPhase("idle");
    setAttempt(0);
    setPaste("");
    setManual({});
    setLive(null);
    setLivePending(false);
  }

  return (
    <Sheet defaultOpen={import.meta.env.DEV && isWhatsApp && role==="organizer" && new URLSearchParams(location.search).get("pair")==="whatsapp"} onOpenChange={(o) => !o && setTimeout(reset, 300)}>
      <SheetTrigger render={<button type="button" className="block h-full w-full text-left" />}>{trigger}</SheetTrigger>
      <SheetPopup showCloseButton={false} className="max-w-[540px] overflow-hidden bg-surface">
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain">
          <Handshake id={c.id} phase={phase} />

          <div className="px-6 pb-2 pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-ink">{isOn(c) && phase === "idle" ? s.name : `Connect ${s.name}`}</h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{c.gives}</p>
              </div>
              <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
                <X className="size-4" />
              </SheetClose>
            </div>
            {c.status === "worker" && phase === "idle" && <Note tone="ok">Working now on the key set as a Worker secret. Add your own below to use it instead.</Note>}
            {c.status === "rekey" && phase === "idle" && <Note tone="warn">The saved key stopped working. Paste a new one; nothing else changes.</Note>}
            {c.status === "failed" && phase === "idle" && <Note tone="warn">The last check failed{liveRow?.last_check_note ? `: ${liveRow.last_check_note}` : ""}. Paste the key again and we'll show you where it breaks.</Note>}
          </div>

          <div className="flex flex-col gap-5 px-6 pb-6">
            {c.status === "soon" ? (
              <Soon name={s.name} />
            ) : isWhatsApp && phase === "idle" ? (
              <WhatsAppConnectorPanel />
            ) : phase === "idle" ? (
              <>
                {ways.length > 1 && <Ways ways={ways} way={way} onChange={setWay} name={s.name} />}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={way} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="flex flex-col gap-4">
                    {way === "Sign in" && <Consent c={c} />}
                    {keyed && <Paste id={c.id} paste={paste} setPaste={setPaste} slots={slots} values={values} sn={sn} setManual={(k, v) => setManual((m) => ({ ...m, [k]: v }))} />}
                    {way === "Free, no sign-in" && <Free c={c} role={role} />}
                    {way === "Profile link" && <ProfileLink />}
                    {way === "Calendar link" && <CalendarLink />}
                    {way === "Export file" && <Plain icon={Download}>No API for {s.name}. We write the file in its own import format; you upload it there.</Plain>}
                    {way === "Built in" && <Plain icon={Sparkles}>Part of ScholarVault. Nothing to set up.</Plain>}
                  </motion.div>
                </AnimatePresence>
              </>
            ) : (
              <Trace
                c={c}
                way={way}
                phase={phase}
                fail={willFail}
                sa={sn.sa?.email}
                live={live}
                livePending={livePending}
                onEnd={(ok) => setPhase(ok ? "ok" : "bad")}
                onRetry={() => {
                  setAttempt((a) => a + 1);
                  setPhase("trace");
                  if (SERVER_TEST.has(c.id)) void runServerTest();
                }}
                key={attempt}
              />
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-line bg-paper/70 px-6 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {isOn(c) && c.status !== "worker" && phase === "idle" && (
            <Button variant="ghost" size="sm" className="mr-auto text-bad hover:bg-bad-wash">
              Disconnect
            </Button>
          )}
          {phase === "ok" && (
            <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-ok">
              <Lock className="size-3.5" /> Stored encrypted. Read-only.
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {phase !== "idle" && phase !== "ok" && (
              <Button variant="ghost" size="sm" onClick={reset}>
                <RotateCcw /> Start over
              </Button>
            )}
            {isWhatsApp && phase === "idle" ? (
              <SheetClose render={<Button />}>Done</SheetClose>
            ) : (
              <Primary c={c} way={way} phase={phase} complete={complete} onRun={run} />
            )}
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

/** The service and ScholarVault, joined by a line that carries the state. */
function Handshake({ id, phase }: { id: SourceId; phase: Phase }) {
  const busy = phase === "auth" || phase === "trace";
  const color = phase === "ok" ? "var(--color-ok)" : phase === "bad" ? "var(--color-bad)" : "var(--color-ink-3)";
  return (
    <div className="relative flex items-center justify-center overflow-hidden border-b border-line bg-paper py-7">
      <div className="pointer-events-none absolute inset-0 opacity-[0.5] [background-image:radial-gradient(var(--color-line-strong)_1px,transparent_1px)] [background-size:14px_14px]" />
      <motion.div animate={busy ? { y: [0, -2, 0] } : {}} transition={{ duration: 1.2, repeat: Infinity }} className="relative rounded-2xl bg-surface p-1.5 shadow-card">
        <SourceTile id={id} size="xl" />
      </motion.div>
      <div className="relative mx-3 h-6 w-28">
        <svg viewBox="0 0 112 24" className="absolute inset-0 h-full w-full overflow-visible">
          <motion.line x1="4" y1="12" x2="108" y2="12" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeDasharray={phase === "ok" ? "0" : "3 5"} animate={{ strokeDashoffset: busy ? [0, -16] : 0 }} transition={{ duration: 0.6, repeat: busy ? Infinity : 0, ease: "linear" }} />
          {phase === "bad" && <path d="M50 6 L56 12 L50 18 M62 6 L56 12 L62 18" fill="none" stroke={color} strokeWidth="1.5" />}
        </svg>
        <AnimatePresence>
          {busy && <motion.span initial={{ left: "0%" }} animate={{ left: ["0%", "92%"] }} transition={{ duration: 1, repeat: Infinity, ease: [0.4, 0, 0.2, 1] }} exit={{ opacity: 0 }} className="absolute top-1/2 size-2 -translate-y-1/2 rounded-full bg-ink" />}
          {phase === "ok" && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18 }} style={{ x: "-50%", y: "-50%" }} className="absolute left-1/2 top-1/2 grid size-6 place-items-center rounded-full bg-ok text-white">
              <Check className="size-3.5" />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="relative rounded-2xl bg-surface p-1.5 shadow-card">
        <SourceTile id="scholarvault" size="xl" />
      </div>
    </div>
  );
}

const WAY: Record<Auth, { label: string; line: (n: string) => string; icon: typeof KeyRound }> = {
  "Sign in": { label: "One click", line: (n) => `Sign in to ${n} and allow read access.`, icon: MousePointerClick },
  "API key": { label: "Paste a key", line: () => "From the service's dashboard. We sort it out.", icon: KeyRound },
  "Institution key": { label: "Institution key", line: () => "Your library has it. We'll tell you what to ask for.", icon: KeyRound },
  "Free, no sign-in": { label: "Public data", line: () => "Nothing to sign in to.", icon: Sparkles },
  "Profile link": { label: "Profile link", line: () => "No API. We show the link.", icon: Link2 },
  "Export file": { label: "Export", line: () => "A file in its import format.", icon: Download },
  "Calendar link": { label: "Calendar link", line: () => "A private feed URL.", icon: Link2 },
  "Built in": { label: "Built in", line: () => "Already part of ScholarVault.", icon: Sparkles },
};

function Ways({ ways, way, onChange, name }: { ways: Auth[]; way: Auth; onChange: (w: Auth) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label="How to connect" className="grid gap-2" style={{ gridTemplateColumns: `repeat(${ways.length}, minmax(0,1fr))` }}>
      {ways.map((w) => {
        const m = WAY[w];
        const on = w === way;
        return (
          <button key={w} type="button" role="radio" aria-checked={on} onClick={() => onChange(w)} className={cn("relative rounded-xl border p-3 text-left transition", on ? "border-ink bg-surface" : "border-line bg-paper hover:border-line-strong")}>
            {on && <motion.span layoutId="way-ring" className="absolute inset-0 rounded-xl ring-1 ring-ink" />}
            <m.icon className={cn("size-4", on ? "text-ink" : "text-ink-3")} />
            <p className="mt-2 text-[13px] font-semibold text-ink">{m.label}</p>
            <p className="text-[11px] leading-snug text-ink-3">{m.line(name)}</p>
          </button>
        );
      })}
    </div>
  );
}

function Consent({ c }: { c: Connector }) {
  const s = SOURCES[c.id];
  const reads = c.scopes ?? [`Read your ${s.name} data`];
  const never = [`Post, send or change anything in ${s.name}`, "Share what we read with anyone else", "Keep reading after you disconnect"];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line">
      <div className="p-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-ok">Will read</p>
        <ul className="mt-2 flex flex-col gap-2">
          {reads.map((r) => (
            <li key={r} className="flex gap-2 text-[13px] leading-snug text-ink">
              <Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> {r}
            </li>
          ))}
        </ul>
      </div>
      <div className="border-l border-line bg-paper p-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Never</p>
        <ul className="mt-2 flex flex-col gap-2">
          {never.map((r) => (
            <li key={r} className="flex gap-2 text-[13px] leading-snug text-ink-2">
              <X className="mt-0.5 size-3.5 shrink-0 text-ink-3" /> {r}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Paste({ id, paste, setPaste, slots, values, sn, setManual }: { id: SourceId; paste: string; setPaste: (v: string) => void; slots: Slot[]; values: Record<string, string>; sn: Sniffed; setManual: (k: string, v: string) => void }) {
  const [focus, setFocus] = useState(false);
  const [copied, setCopied] = useState(false);
  const [demo] = useDemo();
  // The fake-values paste is a demo aid: with Demo data off only real keys go in.
  const sample = demo ? SAMPLE[id] : undefined;
  return (
    <>
      <div className={cn("relative rounded-2xl border-2 border-dashed transition", focus ? "border-ink/40 bg-surface" : paste ? "border-line bg-surface" : "border-line-strong bg-paper")}>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          rows={paste ? 4 : 3}
          spellCheck={false}
          aria-label="Paste credentials"
          className="block w-full resize-none bg-transparent px-4 py-3.5 font-mono text-[11px] leading-relaxed text-ink-2 outline-none"
        />
        {!paste && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
            <ClipboardPaste className="size-5 text-ink-3" />
            <p className="text-[13px] font-medium text-ink">Paste anything from {SOURCES[id].name}</p>
            <p className="text-[11px] text-ink-3">A JSON key file, a key, or several key = value lines. We sort it.</p>
          </div>
        )}
        {paste && (
          <button type="button" onClick={() => setPaste("")} aria-label="Clear" className="absolute right-2 top-2 grid size-6 place-items-center rounded-full text-ink-3 hover:bg-sunken">
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {!paste && sample && (
        <button type="button" onClick={() => setPaste(sample)} className="-mt-2 self-start text-[11px] font-medium text-brand underline-offset-2 hover:underline">
          Paste a sample with fake values
        </button>
      )}

      <AnimatePresence>
        {sn.sa && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="rounded-2xl border border-info/25 bg-info-wash/50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-info">One more thing in {id === "gsc" ? "Search Console" : "GA4"}</p>
              <p className="mt-1 text-[13px] text-ink">Give this address {id === "gsc" ? "access as a user" : "Viewer access"}, or the read will fail:</p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink">{sn.sa.email}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1300);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-primary-foreground"
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-ink-3">{id === "gsc" ? "Settings → Users and permissions → Add user." : "Admin → Property access management → Add users."}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div>
        <p className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-3">
          What we need
          {sn.provider && (
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2 py-0.5 normal-case tracking-normal text-ink-2">
              <SourceTile id={sn.provider} size="sm" className="size-4 border-0" /> {sn.provider === "anthropic" ? "Anthropic key" : "OpenAI key"}
            </motion.span>
          )}
        </p>
        <div className="flex flex-col gap-1.5">
          {slots.map((x) => (
            <SlotRow key={x.key} slot={x} value={values[x.key]} onSet={(v) => setManual(x.key, v)} />
          ))}
        </div>
        {sn.unknown.length > 0 && <p className="mt-2 text-[11px] text-ink-3">Not used: {sn.unknown.slice(0, 3).join(", ")}{sn.unknown.length > 3 ? "…" : ""}</p>}
      </div>
    </>
  );
}

function SlotRow({ slot, value, onSet }: { slot: Slot; value?: string; onSet: (v: string) => void }) {
  const [edit, setEdit] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (edit) ref.current?.focus();
  }, [edit]);
  return (
    <div className={cn("flex h-11 items-center gap-3 rounded-xl border px-3 transition-colors", value ? "border-ok/30 bg-ok-wash/40" : "border-line bg-surface")}>
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full transition", value ? "bg-ok text-white" : "border border-dashed border-line-strong")}>
        <AnimatePresence>{value && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="size-3" /></motion.span>}</AnimatePresence>
      </span>
      <span className="w-32 shrink-0 text-[13px] text-ink-2">
        {slot.label}
        {slot.optional && <span className="text-ink-3"> · optional</span>}
      </span>
      {edit ? (
        <input
          ref={ref}
          defaultValue={value}
          onBlur={(e) => {
            onSet(e.target.value.trim());
            setEdit(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          type={slot.secret ? "password" : "text"}
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
        />
      ) : (
        <button type="button" onClick={() => setEdit(true)} className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={value ?? "empty"} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className={cn("truncate font-mono text-xs", value ? "text-ink" : "text-ink-3")}>
              {value ? (slot.secret && !value.endsWith(".json") ? mask(value) : value) : "type it instead"}
            </motion.span>
          </AnimatePresence>
          <PenLine className="size-3 shrink-0 text-ink-3" />
        </button>
      )}
    </div>
  );
}

const TRACE = (c: Connector, way: Auth) => [
  `Reach ${SOURCES[c.id].name}`,
  way === "Sign in" ? `${SOURCES[c.id].name} approved read access` : "Sign in with what you pasted",
  "Read one record",
  `Map it to ${c.feeds?.length ?? 1} widget${(c.feeds?.length ?? 1) === 1 ? "" : "s"}`,
];

function Trace({ c, way, phase, fail, sa, live, livePending, onEnd, onRetry }: { c: Connector; way: Auth; phase: Phase; fail: boolean; sa?: string; live?: LiveRead | null; livePending?: boolean; onEnd: (ok: boolean) => void; onRetry: () => void }) {
  const [demo] = useDemo();
  const steps = TRACE(c, way);
  const stopAt = fail ? 2 : steps.length;
  const [at, setAt] = useState(0);
  const [feeds, setFeeds] = useState<string[]>(c.feeds ?? []);
  useEffect(() => {
    if (phase !== "trace") return;
    if (at >= stopAt) {
      // A real check decides the outcome; wait for it rather than guessing.
      if (livePending) return;
      onEnd(live ? live.ok : !fail);
      return;
    }
    const id = setTimeout(() => setAt(at + 1), 620);
    return () => clearTimeout(id);
  }, [at, phase, stopAt, fail, live, livePending, onEnd]);

  if (phase === "auth")
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-paper py-8 text-center">
        <Loader2 className="size-5 animate-spin text-ink-3" />
        <p className="text-[13px] font-medium text-ink">Waiting for {SOURCES[c.id].name}</p>
        <p className="max-w-[280px] text-[11px] text-ink-3">A {SOURCES[c.id].name} window asks you to allow read access. Come back here after.</p>
      </div>
    );

  // A real first read when the Worker returned one; the sample read only with Demo data on, never invented numbers.
  const read: [string, string][] = live?.firstRead?.length ? live.firstRead : demo ? (FIRST_READ[c.id] ?? [["Record", "read"]]) : [];
  return (
    <div className="flex flex-col gap-4">
      <ol className="relative flex flex-col">
        {steps.map((st, i) => {
          const failedAt = live && !live.ok ? Math.min(2, steps.length - 1) : stopAt;
          const shown = phase === "bad" ? failedAt : at;
          const done = i < shown;
          const bad = phase === "bad" && i === failedAt;
          const running = phase === "trace" && i === at;
          return (
            <li key={st} className="relative flex gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && <span className={cn("absolute left-[11px] top-6 h-[calc(100%-16px)] w-px", done ? "bg-ok" : "bg-line-strong")} />}
              <span className={cn("relative z-10 grid size-6 shrink-0 place-items-center rounded-full border transition", done ? "border-ok bg-ok text-white" : bad ? "border-bad bg-bad text-white" : running ? "border-ink bg-surface" : "border-line-strong bg-surface")}>
                {done ? <Check className="size-3.5" /> : bad ? <TriangleAlert className="size-3" /> : running ? <Loader2 className="size-3 animate-spin" /> : null}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className={cn("text-[13px]", done || running || bad ? "font-medium text-ink" : "text-ink-3")}>{st}</p>
                {bad && (
                  <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 rounded-xl border border-bad/25 bg-bad-wash/50 p-3">
                    <p className="text-[13px] text-ink">
                      {c.id === "ga4" ? (
                        <>
                          GA4 answered <span className="font-mono text-xs">403</span>: the service account can't read this property yet.
                        </>
                      ) : live?.summary ? (
                        <>{live.summary}</>
                      ) : (
                        <>{SOURCES[c.id].name} accepted the key but returned nothing. The key may not have read access.</>
                      )}
                    </p>
                    {c.id === "ga4" && (
                      <p className="mt-1.5 text-[11px] text-ink-2">
                        Add <span className="font-mono">{sa ?? "the service account's email"}</span> as a Viewer in Admin → Property access management. It can take a minute to apply.
                      </p>
                    )}
                    <Button size="sm" variant="outline" onClick={onRetry} className="mt-2.5">
                      <RotateCcw /> I've done it, try again
                    </Button>
                  </motion.div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <AnimatePresence>
        {phase === "ok" && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4">
            {read.length > 0 && (
            <div className="rounded-2xl border border-line bg-paper p-3.5">
              <p className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                First read <span className={cn("rounded-full px-1.5 py-px text-[9px]", live ? "bg-ok-wash text-ok" : "bg-sunken text-ink-3")}>{live ? "Live" : "Sample"}</span>
              </p>
              <dl className="mt-2 flex flex-col gap-1.5">
                {read.map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="num min-w-0 truncate text-right font-medium text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              {live?.summary && <p className="mt-2 border-t border-line pt-2 text-[11px] leading-relaxed text-ink-3">{live.summary}</p>}
            </div>
            )}
            {c.feeds && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Show it on</p>
                <div className="flex flex-col gap-1.5">
                  {c.feeds.map((f) => (
                    <label key={f} className="flex h-10 items-center justify-between rounded-xl border border-line px-3 text-[13px] text-ink">
                      {f}
                      <Switch checked={feeds.includes(f)} onCheckedChange={(v) => setFeeds((x) => (v ? [...x, f] : x.filter((y) => y !== f)))} />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Primary({ c, way, phase, complete, onRun }: { c: Connector; way: Auth; phase: Phase; complete: boolean; onRun: () => void }) {
  const s = SOURCES[c.id];
  if (c.status === "soon") return <Button>Tell me when it works</Button>;
  if (phase === "ok") return <SheetClose render={<Button />}>Done</SheetClose>;
  if (phase !== "idle") return <Button disabled>{phase === "bad" ? "Stopped at one step" : "Checking"}</Button>;
  if (way === "Sign in")
    return (
      <Button onClick={onRun}>
        <SourceTile id={c.id} size="sm" className="size-4 rounded border-0" /> {isOn(c) ? "Sign in again" : `Continue with ${s.name}`} <ExternalLink />
      </Button>
    );
  if (way === "API key" || way === "Institution key")
    return (
      <Button onClick={onRun} disabled={!complete}>
        <ShieldCheck /> Connect and check
      </Button>
    );
  if (way === "Export file")
    return (
      <Button>
        <Download /> Download file
      </Button>
    );
  return <SheetClose render={<Button />}>Done</SheetClose>;
}

function Free({ c, role }: { c: Connector; role: Role }) {
  const s = SOURCES[c.id];
  return (
    <label className="flex items-center gap-3 rounded-2xl border border-line p-3.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-ink">Use {s.name}</span>
        <span className="block text-[11px] text-ink-3">{role === "researcher" ? "Matched to you by your ORCID iD. Nothing to sign in to." : "Public data. Nothing to sign in to."}</span>
      </span>
      <Switch defaultChecked={isOn(c)} />
    </label>
  );
}

function ProfileLink() {
  const [v, setV] = useState("");
  const user = v.match(/[?&]user=([\w-]+)/)?.[1];
  return (
    <>
      <label className="flex h-11 items-center gap-2 rounded-2xl border border-line-strong px-3 focus-within:ring-2 focus-within:ring-brand/20">
        <Link2 className="size-4 text-ink-3" />
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste your profile link" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
        {user && <span className="rounded-full bg-ok-wash px-2 py-0.5 font-mono text-[10px] text-ok">user {user}</span>}
      </label>
      <Note tone="warn">No public API. We show the link on your profile; any number you type from it is marked self-reported.</Note>
    </>
  );
}

function CalendarLink() {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-paper px-3 py-2.5">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-2">webcal://scholarvault.in/cal/r/sample.ics</span>
        <button
          type="button"
          onClick={() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1300);
          }}
          className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-primary-foreground"
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm">
          <SourceTile id="gcal" size="sm" className="border-0" /> Google Calendar
        </Button>
        <Button variant="outline" size="sm">
          <SourceTile id="outlook" size="sm" /> Outlook
        </Button>
      </div>
      <p className="text-[11px] text-ink-3">Private to you. Reset it any time if it's shared by mistake.</p>
    </>
  );
}

function Soon({ name }: { name: string }) {
  return (
    <div className="flex flex-col gap-3">
      <Plain icon={Sparkles}>{name} isn't built yet. We build next whatever most people ask for.</Plain>
      <label className="flex items-center justify-between rounded-2xl border border-line p-3.5 text-[13px]">
        <span>
          <span className="block font-semibold text-ink">Email me when it works</span>
          <span className="text-[11px] text-ink-3">One email, then nothing.</span>
        </span>
        <Switch />
      </label>
    </div>
  );
}

function Plain({ icon: Icon, children }: { icon: typeof KeyRound; children: ReactNode }) {
  return (
    <p className="flex gap-2.5 rounded-2xl bg-paper p-3.5 text-[13px] leading-relaxed text-ink-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-3" /> {children}
    </p>
  );
}

function Note({ tone, children }: { tone: "ok" | "warn"; children: ReactNode }) {
  return <p className={cn("mt-3 rounded-xl px-3 py-2 text-xs leading-relaxed", tone === "ok" ? "bg-ok-wash/70 text-ok" : "bg-warn-wash/70 text-warn")}>{children}</p>;
}
