/**
 * Guest submissions, from the organizer's side: where papers can come from
 * without an account. Production's guest form takes CORS posts from any site;
 * here the organizer sees and controls that: on or off, which sites may embed
 * the form, the form on their own domain, and webhooks for the sheets and
 * chats they already use.
 *
 * Sample only: nothing is saved, no DNS is checked and no webhook is called.
 */
import { useRef, useState } from "react";
import { Code2, Eye, EyeOff, Globe2, ShieldCheck } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { DomainConnect, type DomainState } from "@/components/hairline/domain-connect";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { Webhooks, type WebhookEndpoint } from "@/components/hairline/webhooks";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { SAMPLE_EDITION } from "./edition";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HOST = /^(?:\*\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}$/;

export function GuestIntake() {
  const e = SAMPLE_EDITION;
  const [on, setOn] = useState(true);
  const [screen, setScreen] = useState(true);
  const [sites, setSites] = useState<TagInputTag[]>([{ id: "s1", value: "icds-conference.example.org" }]);
  const [show, setShow] = useState(false);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const src = `${origin}/c/${e.slug}/submit?embed=1`;
  const snippet = `<iframe src="${src}" title="Submit to ${e.name}" style="width:100%;min-height:720px;border:0" loading="lazy"></iframe>`;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle on={on} onChange={setOn} title="Take papers without an account" line="Authors confirm their email with a code, then get a link to their paper's page." />
        <Toggle on={screen} onChange={setScreen} title="Screen before review" line="Guest papers wait in Screening until you pass them. Recommended." disabled={!on} />
      </div>

      <div className={cn("flex flex-col gap-4", !on && "pointer-events-none opacity-50")} aria-disabled={!on}>
        <section className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Code2 className="size-4 text-ink-3" /> Put the form on your own site
          </p>
          <p className="mt-0.5 text-[11px] text-ink-3">Paste this where the form should appear. Papers land in Screening, tagged with the site they came from.</p>
          <div className="mt-3 flex items-start gap-1 rounded-lg bg-sunken p-2">
            <code className="num min-w-0 flex-1 break-all text-[11px] leading-relaxed text-ink-2">{snippet}</code>
            <CopyButton text={snippet} label="Copy code" size="sm" variant="ghost" />
          </div>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShow((s) => !s)}>
            {show ? <EyeOff /> : <Eye />} {show ? "Hide the preview" : "Preview it as embedded"}
          </Button>
          {show && (
            <div className="mt-2 overflow-hidden rounded-xl border border-line bg-paper">
              <div className="flex items-center gap-1.5 border-b border-line bg-sunken/70 px-3 py-1.5">
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="size-2 rounded-full bg-line-strong" />
                <span className="num ml-2 truncate text-[10px] text-ink-3">{sites[0]?.value ?? "your-site.example"}/submit</span>
              </div>
              <iframe src={src} title={`Embedded submit form preview for ${e.name}`} className="h-[520px] w-full border-0" loading="lazy" />
            </div>
          )}
        </section>

        <section className="rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <ShieldCheck className="size-4 text-ink-3" /> Sites allowed to embed it
          </p>
          <p className="mt-0.5 mb-3 text-[11px] text-ink-3">Anywhere else, the embedded form refuses to load, so nobody can collect papers in your name.</p>
          <TagInput
            value={sites}
            onValueChange={setSites}
            max={10}
            placeholder="Add a site, e.g. conference.example.edu"
            hint="Use *.example.edu for every subdomain."
            normalize={(v) => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")}
            validate={(v) => (HOST.test(v) ? null : `“${v}” isn't a site address.`)}
          />
        </section>

        <section className="rounded-xl border border-line bg-surface p-4">
          <DomainConnect
            title="Your own address"
            description={`Serve ${e.name}'s page and form at your own domain, e.g. submit.your-conference.org. Sample: no DNS is checked.`}
            placeholder="submit.your-conference.org"
            onAdd={async (domain) => {
              await wait(700);
              return sampleDomain(domain, 0);
            }}
            check={useDomainCheck()}
            onRemove={() => wait(400)}
          />
        </section>

        <section className="rounded-xl border border-line bg-surface p-4">
          <SampleWebhooks />
        </section>
      </div>
      {!on && (
        <p className="flex items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
          <Globe2 className="size-4 text-ink-3" /> Only signed-in authors can submit now. Embedded forms show “Submissions need an account”.
        </p>
      )}
    </div>
  );
}

function Toggle({ on, onChange, title, line, disabled }: { on: boolean; onChange: (v: boolean) => void; title: string; line: string; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-3 rounded-xl border border-line bg-surface p-3", disabled && "opacity-50")}>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-ink">{title}</span>
        <span className="block text-[11px] leading-snug text-ink-3">{line}</span>
      </span>
      <Switch checked={on && !disabled} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

/** DNS records point at a reserved .invalid name: plainly a sample, never a real host. */
function sampleDomain(domain: string, checks: number): DomainState {
  const host = domain.split(".")[0];
  const done = checks >= 2;
  return {
    domain,
    status: checks >= 3 ? "active" : done ? "issuing" : "pending",
    records: [
      { type: "CNAME", name: host, value: "pages.scholarvault-sample.invalid", status: done ? "verified" : "pending" },
      { type: "TXT", name: `_sv-verify.${host}`, value: "sv-verify=sample-4f7a1c", status: checks >= 1 ? "verified" : "pending" },
    ],
    message: done ? null : "Waiting for the records to show up. This can take a few minutes after you save them.",
  };
}

function useDomainCheck() {
  const n = useRef(0);
  return async (domain: string, { signal }: { signal: AbortSignal }) => {
    await wait(900);
    if (signal.aborted) throw new Error("Stopped");
    n.current += 1;
    return sampleDomain(domain, n.current);
  };
}

const EVENTS = [
  { value: "submission.received", description: "A paper arrived, from the page or an embedded form" },
  { value: "submission.screened", description: "You passed it, asked for changes or declined it" },
  { value: "decision.sent", description: "An accept or reject email went to the authors" },
  { value: "registration.paid", description: "A registration was paid or confirmed" },
  { value: "certificate.issued", description: "A certificate was issued or replaced" },
];

function SampleWebhooks() {
  const [hooks, setHooks] = useState<WebhookEndpoint[]>([{ id: "w1", url: "https://script.example.com/macros/s/sample/exec", events: ["submission.received", "registration.paid"], enabled: true, lastDelivery: { status: 200, at: Date.now() - 26 * 60_000 } }]);
  return (
    <Webhooks
      title="Send events to your tools"
      description="A sheet that lists every paper, a chat that pings on payment. Sample: nothing is called."
      appName="ScholarVault"
      events={EVENTS}
      value={hooks}
      onValueChange={setHooks}
      onCreate={async ({ url, events }) => {
        await wait(600);
        if (!url.startsWith("https://")) throw new Error("Use an https address.");
        return { id: `w${Date.now()}`, url, events, enabled: true, lastDelivery: null };
      }}
      onTest={async (_endpoint, event) => {
        await wait(800);
        return { id: `d${Date.now()}`, event, status: 200, durationMs: 212, at: Date.now(), attempt: 1, request: JSON.stringify({ type: event, edition: "ICDS 2027", sample: true }, null, 2), response: '{"ok":true}' };
      }}
      loadDeliveries={async (endpoint, before) => {
        await wait(500);
        if (before) return [];
        const t = Date.now();
        return endpoint.events.flatMap((event, i) => [
          { id: `${endpoint.id}-${i}a`, event, status: 200, durationMs: 180 + i * 40, at: t - (26 + i * 90) * 60_000, attempt: 1, request: JSON.stringify({ type: event, sample: true }), response: '{"ok":true}' },
          ...(i === 0 ? [{ id: `${endpoint.id}-${i}b`, event, status: 500, durationMs: 3010, at: t - 5 * 3600_000, attempt: 1, request: JSON.stringify({ type: event, sample: true }), response: "Script timed out" }] : []),
        ]);
      }}
      onRedeliver={async (d) => {
        await wait(700);
        return { ...d, id: `${d.id}-r`, status: 200, durationMs: 240, at: Date.now(), attempt: (d.attempt ?? 1) + 1, response: '{"ok":true}' };
      }}
      onRevealSecret={async () => {
        await wait(300);
        return "whsec_sample_not_a_real_secret";
      }}
      onToggle={() => wait(300)}
      onDelete={() => wait(400)}
    />
  );
}
