/**
 * Virtual Stage for organizers other than the platform admin.
 *
 * ScholarVault's stage runs on the platform's own Cloudflare account, which only the ScholarVault team uses. Every
 * other organizer connects their own provider here: Cloudflare RealtimeKit (the same engine as our stage), LiveKit,
 * or a meeting link they already use. Keys are tested against the provider before they are saved, stored
 * encrypted by the Worker (worker/video.ts) and never sent back; only their last four characters show.
 *
 * Honest about scope: connecting is real (tested and saved); running sessions on the organizer's own account
 * from these screens is the next step and is said so on the page.
 *
 * Pieces: provider cards (radio, own build), numbered setup steps, Hairline `input`, `status-button`,
 * `hold-to-confirm`, `copy-button`; coss `Button`.
 */
import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, CircleAlert, ExternalLink, KeyRound, Link2, Lock, Plug, Radio, Unplug, Video } from "lucide-react";
import { Input } from "@/components/hairline/input";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { toast } from "@/components/hairline/toast-stack";
import { BRAND_ICONS } from "@/widgets/brand-icons.generated";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

type Provider = "cloudflare" | "livekit" | "link";
type Connection = { provider: Provider; accountId?: string; appId?: string; tokenHint?: string; url?: string; apiKey?: string; secretHint?: string; link?: string; connectedAt?: string; checkedAt?: string; ok?: boolean | null; note?: string | null };
type State = { platform: boolean; canStoreKeys: boolean; connection: Connection | null };
type Check = { ok: boolean; note: string; ms: number };

const PROVIDERS: { id: Provider; name: string; line: string; best: string }[] = [
  { id: "cloudflare", name: "Cloudflare RealtimeKit", line: "The engine our own stage runs on: rooms, waiting room, hands, screen share, recording.", best: "Best for conferences" },
  { id: "livekit", name: "LiveKit", line: "Open source. LiveKit Cloud's free tier, or your own server.", best: "Open source" },
  { id: "link", name: "A meeting link", line: "Zoom, Google Meet, Teams or Jitsi: paste the link you already use.", best: "No keys" },
];

const STEPS: Record<Provider, { text: string; href?: string; hrefLabel?: string }[]> = {
  cloudflare: [
    { text: "In the Cloudflare dashboard, open Realtime → RealtimeKit and create an app.", href: "https://dash.cloudflare.com/?to=/:account/realtime/kit", hrefLabel: "Open RealtimeKit" },
    { text: "Copy the app ID, and your account ID from the dashboard's right column." },
    { text: "Create an API token with Realtime: Edit permission for that account.", href: "https://dash.cloudflare.com/profile/api-tokens", hrefLabel: "Create a token" },
    { text: "Paste the three below and press Test. Nothing is saved until the test passes." },
  ],
  livekit: [
    { text: "Create a project on LiveKit Cloud (free tier), or use your own LiveKit server.", href: "https://cloud.livekit.io", hrefLabel: "Open LiveKit Cloud" },
    { text: "In Settings → Keys, create an API key and secret." },
    { text: "Copy the project's server URL (it starts with wss://)." },
    { text: "Paste them below and press Test. Nothing is saved until the test passes." },
  ],
  link: [
    { text: "Create a recurring meeting in Zoom, Google Meet, Teams or Jitsi." },
    { text: "Copy its join link (https://…) and paste it below." },
  ],
};

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/organizer/video${path}`, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(out.error ?? `The server answered ${res.status}.`), { body: out });
  return out;
}

function Mark({ id, className }: { id: Provider; className?: string }) {
  const icon = id === "cloudflare" ? BRAND_ICONS.realtime : null;
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-white", className)}>
      {icon ? <svg viewBox={icon.viewBox} className="size-5" dangerouslySetInnerHTML={{ __html: icon.body }} /> : id === "livekit" ? <Radio className="size-5 text-[#1f2430]" /> : <Link2 className="size-5 text-[#1f2430]" />}
    </span>
  );
}

export function BringYourOwnVideo() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setState(await call<State>(""));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read your video connection.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (error)
    return (
      <p className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad-wash/50 p-3 text-[13px] text-bad">
        <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
      </p>
    );
  if (!state) return <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-paper">
            <Video className="size-5" />
          </span>
          <div className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full">
            <h2 className="text-[16px] font-semibold tracking-tight text-ink">Your own stage</h2>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-2">
              ScholarVault's Virtual Stage runs on the ScholarVault team's own video account. For your conferences, connect yours: sessions, recordings and
              costs stay on your account, with your provider's limits.
            </p>
          </div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium max-sm:ml-auto", state.connection ? "bg-ok-wash text-ok" : "bg-sunken text-ink-3")}>
            <span className={cn("size-1.5 rounded-full", state.connection ? "bg-ok" : "bg-ink-3")} />
            {state.connection ? "Connected" : "Not connected"}
          </span>
        </div>
      </section>

      {state.connection ? <Connected c={state.connection} onChange={load} /> : <Setup canStoreKeys={state.canStoreKeys} onSaved={load} />}

      <p className="text-[11px] leading-relaxed text-ink-3">
        Connecting tests your keys against the provider and saves them encrypted; we never show them again. Opening sessions on your own account from
        these screens is the next step being built; until then your provider's own dashboard runs the rooms.
      </p>
    </div>
  );
}

/* ── setup ────────────────────────────────────────────────── */

function Setup({ canStoreKeys, onSaved }: { canStoreKeys: boolean; onSaved: () => void }) {
  const reduce = useReducedMotion();
  const [p, setP] = useState<Provider>("cloudflare");
  const [f, setF] = useState<Record<string, string>>({});
  const [test, setTest] = useState<ActionStatus>("idle");
  const [save, setSave] = useState<ActionStatus>("idle");
  const [result, setResult] = useState<Check | null>(null);
  const set = (k: string) => (v: string) => (setF((x) => ({ ...x, [k]: v })), setResult(null), setTest("idle"));
  const needsKeys = p !== "link";
  const blocked = needsKeys && !canStoreKeys;

  const runTest = async () => {
    setTest("pending");
    try {
      const r = await call<Check>("/check", { provider: p, ...f });
      setResult(r);
      setTest(r.ok ? "success" : "error");
      haptic(r.ok ? "success" : "error");
    } catch (e) {
      setResult({ ok: false, note: e instanceof Error ? e.message : "No answer.", ms: 0 });
      setTest("error");
    }
  };
  const runSave = async () => {
    setSave("pending");
    try {
      await call("/connect", { provider: p, ...f });
      setSave("success");
      toast.success("Video connected", { description: PROVIDERS.find((x) => x.id === p)?.name });
      setTimeout(onSaved, 500);
    } catch (e) {
      setSave("error");
      toast.error(e instanceof Error ? e.message : "Could not save.");
    }
  };

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div role="radiogroup" aria-label="Video provider" className="flex flex-col gap-2">
        {PROVIDERS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={p === x.id}
            onClick={() => (haptic("select"), setP(x.id), setF({}), setResult(null), setTest("idle"))}
            className={cn(
              "tap relative flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-[border-color,box-shadow,background-color] active:scale-[0.995]",
              p === x.id ? "border-ink bg-surface shadow-md ring-1 ring-ink" : "border-line bg-paper hover:border-line-strong",
            )}
          >
            <Mark id={x.id} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-medium text-ink">{x.name}</span>
                <span className="rounded-full bg-sunken px-2 py-0.5 text-[10px] text-ink-3">{x.best}</span>
              </span>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">{x.line}</span>
              {x.id === "link" && (
                <span className="mt-1.5 flex gap-1">
                  {(["zoom", "teams"] as const).map((k) => (
                    <span key={k} className="grid size-5 place-items-center rounded border border-line bg-white">
                      <svg viewBox={BRAND_ICONS[k].viewBox} className="size-3" dangerouslySetInnerHTML={{ __html: BRAND_ICONS[k].body }} />
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border transition-colors", p === x.id ? "border-ink bg-ink text-paper" : "border-line-strong text-transparent")}>
              <Check className="size-3" />
            </span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={p}
          initial={reduce ? false : { opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? undefined : { opacity: 0, x: -8 }}
          transition={{ duration: 0.18 }}
          className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
        >
          <ol className="flex flex-col gap-2.5">
            {STEPS[p].map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[12.5px] leading-relaxed text-ink-2">
                <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full border border-line-strong text-[10.5px] font-semibold text-ink-3">{i + 1}</span>
                <span className="min-w-0">
                  {s.text}
                  {s.href && (
                    <a href={s.href} target="_blank" rel="noreferrer" className="tap relative ml-1.5 inline-flex items-center gap-1 font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
                      {s.hrefLabel} <ExternalLink className="size-3" />
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ol>

          <div className="flex flex-col gap-3 border-t border-dashed border-line pt-4">
            {p === "cloudflare" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="Account ID" placeholder="32 characters" value={f.accountId ?? ""} onValueChange={set("accountId")} autoComplete="off" spellCheck={false} />
                  <Input label="RealtimeKit app ID" placeholder="From the app's page" value={f.appId ?? ""} onValueChange={set("appId")} autoComplete="off" spellCheck={false} />
                </div>
                <Input label="API token" type="password" placeholder="Realtime: Edit" value={f.apiToken ?? ""} onValueChange={set("apiToken")} autoComplete="new-password" />
              </>
            )}
            {p === "livekit" && (
              <>
                <Input label="Server URL" placeholder="wss://your-project.livekit.cloud" value={f.url ?? ""} onValueChange={set("url")} autoComplete="off" spellCheck={false} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="API key" placeholder="API…" value={f.apiKey ?? ""} onValueChange={set("apiKey")} autoComplete="off" spellCheck={false} />
                  <Input label="API secret" type="password" value={f.apiSecret ?? ""} onValueChange={set("apiSecret")} autoComplete="new-password" />
                </div>
              </>
            )}
            {p === "link" && <Input label="Meeting link" placeholder="https://meet.google.com/abc-defg-hij" value={f.link ?? ""} onValueChange={set("link")} autoComplete="off" spellCheck={false} />}

            {needsKeys && (
              <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
                <Lock className="size-3" /> Encrypted on the server. Only the last four characters are ever shown again.
              </p>
            )}
            {blocked && (
              <p className="rounded-lg border border-warn/30 bg-warn-wash/50 px-2.5 py-2 text-[11.5px] text-warn">
                This server is not set up to store keys yet. You can test them; saving needs the ScholarVault team to switch storage on.
              </p>
            )}

            <AnimatePresence>
              {result && (
                <motion.p
                  initial={reduce ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[12px]", result.ok ? "bg-ok-wash text-ok" : "bg-bad-wash text-bad")}
                  role="status"
                >
                  {result.ok ? <Check className="mt-0.5 size-3.5 shrink-0" /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1">{result.note}</span>
                  {result.ms > 0 && <span className="num shrink-0 text-[10.5px] opacity-70">{result.ms} ms</span>}
                </motion.p>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <StatusButton variant="outline" status={test} onClick={() => void runTest()} labels={{ idle: "Test", pending: "Testing", success: "Works", error: "Test again" }} />
              <StatusButton
                status={save}
                disabled={!result?.ok || blocked}
                onClick={() => void runSave()}
                labels={{ idle: "Connect", pending: "Saving", success: "Connected", error: "Try again" }}
              />
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

/* ── connected ────────────────────────────────────────────── */

function Connected({ c, onChange }: { c: Connection; onChange: () => void }) {
  const [check, setCheck] = useState<ActionStatus>("idle");
  const [last, setLast] = useState<{ ok: boolean | null | undefined; note: string | null | undefined; at?: string }>({ ok: c.ok, note: c.note, at: c.checkedAt });
  const name = PROVIDERS.find((x) => x.id === c.provider)?.name ?? c.provider;
  const rows: [string, string | undefined][] =
    c.provider === "cloudflare"
      ? [["Account", c.accountId], ["App", c.appId], ["API token", c.tokenHint]]
      : c.provider === "livekit"
        ? [["Server", c.url], ["API key", c.apiKey], ["API secret", c.secretHint]]
        : [["Link", c.link]];

  const recheck = async () => {
    setCheck("pending");
    try {
      const r = await call<Check>("/recheck", {});
      setLast({ ok: r.ok, note: r.note, at: new Date().toISOString() });
      setCheck(r.ok ? "success" : "error");
      haptic(r.ok ? "success" : "error");
    } catch (e) {
      setLast({ ok: false, note: e instanceof Error ? e.message : "No answer.", at: new Date().toISOString() });
      setCheck("error");
    }
  };

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex items-center gap-3">
          <Mark id={c.provider} />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-ink">{name}</p>
            <p className="text-[11.5px] text-ink-3">Connected {c.connectedAt ? new Date(c.connectedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}</p>
          </div>
          <Plug className="size-4 text-ok" />
        </div>
        <dl className="mt-4 divide-y divide-line rounded-xl border border-line bg-paper">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <dt className="flex items-center gap-1.5 text-ink-3">
                {/secret|token/i.test(k) && <KeyRound className="size-3" />}
                {k}
              </dt>
              <dd className="min-w-0 truncate font-mono text-[11.5px] text-ink-2">{v ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <p className="text-[13px] font-medium text-ink">Health</p>
        <p className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[12px]", last.ok ? "bg-ok-wash text-ok" : last.ok === false ? "bg-bad-wash text-bad" : "bg-sunken text-ink-3")}>
          {last.ok ? <Check className="mt-0.5 size-3.5 shrink-0" /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0" />}
          <span>{last.note ?? "Not checked yet."}</span>
        </p>
        {last.at && <p className="text-[11px] text-ink-3">Last checked {new Date(last.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <StatusButton variant="outline" status={check} onClick={() => void recheck()} labels={{ idle: "Check now", pending: "Checking", success: "Works", error: "Check again" }} />
          <HoldToConfirm
            duration={1000}
            icon={<Unplug />}
            className="h-9! border-bad/30! bg-transparent! text-bad! hover:bg-bad-wash!"
            labels={{ idle: "Hold to disconnect", holding: "Keep holding", pending: "Disconnecting", success: "Disconnected" }}
            onConfirm={async () => {
              await call("/disconnect", {});
              toast.success("Disconnected", { description: "The saved keys were wiped." });
              setTimeout(onChange, 400);
            }}
          />
        </div>
      </div>
    </section>
  );
}
