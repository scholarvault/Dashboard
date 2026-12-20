/**
 * Broadcast (Messages → Broadcast): who, how, what, a preview as one real recipient sees it, then hold to send.
 *
 * One designed component for both modes. Demo data on: the sample audiences (ICDS 2027). Demo data off: the
 * organizer picks the scope (a conference they run, or every app user for the platform admin), audiences are
 * counted from the real tables, the channels show their real state (Resend, the WhatsApp engine, in-app), the
 * preview uses a real recipient's first name, and the send is real: outbox + Resend, conference_notifications,
 * WhatsApp through the engine. "Send me a test first" sends the same message to the organizer only.
 * Worker: worker/prod/real/platform.ts. Hooks: src/app/real/platform.ts.
 */
import { RecipientPicker, samplePeople } from "./RecipientPicker";
import { useKeptText } from "@/lib/kept-text";
import { useEffect, useMemo, useState } from "react";
import { Bell, FlaskConical, Mail, Send, Sparkles, UserPlus } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { PillSelect } from "@/components/hairline/pill-select";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useIsAdmin } from "@/app/api";
import { SourceTile } from "@/widgets/sources";
import { useConnectorOverrides } from "@/widgets/connector-state";
import { OutlineFrame } from "@/preview/organizer/OutlineFrame";
import { useConferences, useCurrentConference } from "../conferences";
import { sentLine, useAudiences, useChannels, usePlatformPost, type Audience, type SendResult } from "@/app/real/platform";

const hold = () => new Promise<void>((r) => setTimeout(r, 600));

const SAMPLE_AUDIENCES: Audience[] = [
  { id: "all", label: "All registrants", n: 87, d: "Everyone who registered" },
  { id: "paid", label: "Paid registrants", n: 80, d: "Payment confirmed or waived" },
  { id: "unpaid", label: "Unpaid registrants", n: 7, d: "Registered, payment not confirmed" },
  { id: "authors", label: "All authors", n: 121, d: "Corresponding and co-authors" },
  { id: "accepted", label: "Accepted authors", n: 121, d: "Authors of accepted abstracts" },
  { id: "acc-unpaid", label: "Accepted, not yet paid", n: 34, d: "Accepted, no paid registration" },
  { id: "speakers", label: "Speakers", n: 5, d: "Keynote and invited" },
  { id: "committee", label: "Committee", n: 10, d: "Technical and organizing" },
  { id: "reviewers", label: "Reviewers", n: 24, d: "Active for this edition" },
];

const SAMPLE_SUBJECT = "Your registration for ICDS 2027";
const SAMPLE_BODY = "Dear {{first_name}},\n\nCongratulations again on your accepted paper. Registration closes on 31 January; please complete it so your paper stays in the programme.\n\nThe ICDS 2027 organizing committee";

/** Starting words for each quick template; {{…}} is filled per person when it is sent. */
const TEMPLATES: Record<string, { subject: string; body: string }> = {
  "Payment reminder": {
    subject: "Complete your registration payment for {{edition}}",
    body: "Dear {{first_name}},\n\nYour registration for {{edition}} is waiting for payment. Please complete it here: {{registration_link}}\n\nThe {{edition}} organizing committee",
  },
  "Accepted, please register": {
    subject: "Your registration for {{edition}}",
    body: "Dear {{first_name}},\n\nCongratulations again on your accepted paper. Please register so your paper stays in the programme: {{registration_link}}\n\nThe {{edition}} organizing committee",
  },
  "Programme update": {
    subject: "Programme update for {{edition}}",
    body: "Dear {{first_name}},\n\nThe programme for {{edition}} has been updated. \n\nThe {{edition}} organizing committee",
  },
};

const OUTLINE = [
  { id: "msg-who", title: "Who", level: 2 },
  { id: "msg-how", title: "How", level: 2 },
  { id: "msg-what", title: "What", level: 2 },
  { id: "msg-preview", title: "Preview", level: 2 },
  { id: "msg-sent", title: "Sent before", level: 2 },
];

export function MessageComposer() {
  const [demo] = useDemo();
  const admin = useIsAdmin();
  const conferences = useConferences();
  const current = useCurrentConference();
  const live = conferences.filter((c) => c.live);
  /** Demo: the sample edition. Real: a conference you run (slug), or "all" (every app user, admin only). */
  const [scope, setScope] = useState<string | null>(null);
  const realScope = demo ? null : scope ?? (current?.live ? current.id : live[0]?.id ?? (admin ? "all" : null));
  const everyone = realScope === "all";

  const [who, setWho] = useState<Set<string>>(new Set(["acc-unpaid"]));
  useEffect(() => {
    // A new scope has its own audiences: start from the one a scope is most often written to.
    if (!demo) setWho(new Set([everyone ? "everyone" : "acc-unpaid"]));
  }, [demo, everyone, realScope]);
  const pick = useMemo(() => [...who], [who]);
  const [direct,setDirect] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);
  const aud = useAudiences(demo ? null : realScope, direct ? [] : pick, direct);
  const directory = demo ? samplePeople : aud.data?.directory ?? [];
  const selectedPeople = directory.filter(p=>selected.includes(p.id));
  const channels = useChannels();
  const post = usePlatformPost();

  const [email, setEmail] = useState(true);
  const [inapp, setInapp] = useState(true);
  const [whatsapp, setWhatsapp] = useState(false);
  const overrides = useConnectorOverrides();
  const waConnected = demo ? overrides.whatsapp?.status === "connected" : Boolean(channels.data?.whatsapp.connected);
  const waLine = demo ? (waConnected ? "Through your Evolution session" : "Connect WhatsApp in Connectors first") : channels.isLoading ? "Checking the WhatsApp engine…" : channels.data?.whatsapp.detail ?? "Connect WhatsApp in Connectors first";
  const emailOk = demo || channels.data?.email.ok === true;
  const emailLine = demo ? "Through Resend · domain verified" : channels.data?.email.detail ?? "Through Resend";

  const [subject, setSubject] = useState(demo ? SAMPLE_SUBJECT : TEMPLATES["Accepted, please register"].subject);
  const [body, setBody, forgetBody] = useKeptText("organizer-message", demo ? SAMPLE_BODY : TEMPLATES["Accepted, please register"].body);
  const [stage, setStage] = useState<"edit" | "preview">("edit");
  const [testing, setTesting] = useState(false);
  // Draft with AI: a one-line brief; Sarvam writes the subject and body (Demo data on: a sample draft, nothing called).
  const [drafting, setDrafting] = useState<null | "open" | "busy">(null);
  const [brief, setBrief] = useState("");

  const audiences = demo ? SAMPLE_AUDIENCES : aud.data?.audiences ?? [];
  const groupCount = demo ? SAMPLE_AUDIENCES.filter((a) => who.has(a.id)).reduce((n, a) => n + a.n, 0) : aud.data?.picked.count ?? 0;
  const accounts = direct ? selectedPeople.length : demo ? Math.round(groupCount * 0.6) : aud.data?.picked.accounts ?? 0;
  const count = direct || (!(email && emailOk) && !(whatsapp && waConnected) && inapp) ? accounts : groupCount;
  const valid = count>0 && !!subject.trim() && !!body.trim() && (direct ? selectedPeople.length===selected.length && !aud.error && subject.length<=200 && body.length<=1000 : ((email && emailOk) || inapp || (whatsapp && waConnected)));
  useEffect(()=>{setSelected([]);setStage("edit");},[realScope,demo,direct]);
  useEffect(()=>{setStage("edit");},[subject,body,who,selected,email,inapp,whatsapp,emailOk,waConnected,count]);
  const edShort = demo ? "ICDS 2027" : aud.data?.scope?.short ?? (everyone ? "ScholarVault" : "");
  const edName = demo ? "INTERNATIONAL CONFERENCE ON DATA SYSTEMS 2027" : (aud.data?.scope?.name ?? (everyone ? "ScholarVault" : "")).toUpperCase();
  const chosenPerson = selectedPeople[0];
  const first = direct ? (chosenPerson ? {name:chosenPerson.name,firstName:chosenPerson.name.split(" ")[0]} : null) : demo ? { name: "P. Iyer", firstName: "Priya" } : aud.data?.picked.first ?? null;
  const fillPreview = (t: string) =>
    first
      ? t
          .replaceAll("{{first_name}}", first.firstName)
          .replaceAll("{{name}}", first.name)
          .replaceAll("{{edition}}", edShort)
          .replaceAll("{{registration_link}}", aud.data?.scope ? `scholarvault.in/c/${aud.data.scope.slug}/register` : "scholarvault.in")
      : t.replaceAll("{{edition}}", edShort);

  const scopeOptions = demo
    ? [{ value: "icds-2027", label: "ICDS 2027", description: "International Conference on Data Systems 2027" }]
    : [...live.map((c) => ({ value: c.id, label: c.short, description: c.name })), ...(admin ? [{ value: "all", label: "All app users", description: "Every ScholarVault account (team only)" }] : [])];

  const payload = (test: boolean) => ({ scope: realScope, pick:direct ? [] : pick, individualIds:direct ? selected : undefined, channels: direct ? {email:false,whatsapp:false,inapp:true} : { email: email && emailOk, inapp, whatsapp: waConnected && whatsapp }, subject, body, test });

  async function send() {
    if (!valid || stage!=="preview") throw new Error("Review the recipients first");
    if (demo) return hold();
    try {
      const r = await post<SendResult>("/messages/send", payload(false));
      toast.success(`Sent to ${r.recipients} ${r.recipients === 1 ? "person" : "people"}`, { description: sentLine(r) });
      forgetBody();
      setStage("edit");
    } catch (e) {
      toast.error("Not sent", { description: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }

  async function test() {
    if (demo) {
      toast("Test sent to you", { description: "Sample: nothing was sent." });
      return;
    }
    setTesting(true);
    try {
      const r = await post<SendResult>("/messages/send", payload(true));
      toast.success("Test sent to you", { description: sentLine(r) });
    } catch (e) {
      toast.error("Test not sent", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  }

  const loadingCounts = !demo && aud.isLoading;
  const names = direct ? selectedPeople.map(p=>p.name) : demo ? ["P. Iyer", "R. Nair", "S. Khan"] : aud.data?.picked.names ?? [];
  const skipped = direct ? 0 : demo ? 3 : aud.data?.picked.skipped ?? 0;
  const sent = demo
    ? [
        { id: "s1", subject: "Programme update", n: 112, at: "28 Nov" },
        { id: "s2", subject: "Payment reminder", n: 9, at: "20 Nov" },
      ]
    : (aud.data?.sent ?? []).map((s) => ({ ...s, at: new Date(s.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) }));
  const noScope = !demo && !realScope;

  return (
    <OutlineFrame title="New message" rail="none" pillUntil="xl" items={OUTLINE}>
      {/* Long registration links must not set the minimum width of the recipient grid. */}
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-4">
          <StepHead id="msg-who" n={1} title="Who" note={loadingCounts ? "Counting…" : `${count} ${count === 1 ? "person" : "people"} · duplicates sent once`} />
          <PillSelect label="Write to" options={scopeOptions} value={demo ? "icds-2027" : realScope ?? ""} onValueChange={(v) => setScope(v)} placeholder="Choose a conference" className="min-w-0 max-w-full self-start" />
          {!noScope && <div role="group" aria-label="Recipient type" className="flex rounded-xl bg-sunken p-1">
            {["Groups","Individuals"].map((label,i)=><button key={label} type="button" aria-pressed={direct===!!i} className="min-h-9 min-w-0 flex-1 rounded-lg pointer-coarse:min-h-11 text-[13px] font-medium aria-pressed:bg-surface aria-pressed:shadow-sm" onClick={()=>setDirect(!!i)}>{label}</button>)}
          </div>}
          {direct && !noScope ? <RecipientPicker key={realScope ?? "demo"} people={directory} selected={selected} onChange={setSelected} loading={loadingCounts} error={!demo && (!!aud.error || (!!aud.data && !aud.data.directory))} retry={()=>void aud.refetch()}/> : noScope ? (
            <p className="rounded-xl border border-dashed border-line-strong bg-paper p-4 text-center text-xs text-ink-3">Open or create a conference to write to its people.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
              {(audiences.length ? audiences : loadingCounts ? SAMPLE_AUDIENCES.map((a) => ({ ...a, n: -1 })) : []).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={who.has(a.id)}
                  onClick={() =>
                    setWho((o) => {
                      const n = new Set(o);
                      if (n.has(a.id)) n.delete(a.id);
                      else n.add(a.id);
                      return n;
                    })
                  }
                  className={cn("min-w-0 rounded-xl border p-2.5 text-left", who.has(a.id) ? "border-brand bg-brand-wash/40" : "border-line hover:bg-sunken/60")}
                >
                  <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 text-[13px] font-medium text-ink">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{a.label}</span> {a.n < 0 ? <span className="h-3 w-5 animate-pulse rounded bg-sunken" /> : <span className="num">{a.n}</span>}
                  </span>
                  <span className="block truncate text-[11px] text-ink-3">{a.d}</span>
                </button>
              ))}
            </div>
          )}
          {!direct && <><StepHead id="msg-how" n={2} title="How" />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <label className={cn("flex items-center gap-3 rounded-xl border p-3", emailOk ? "border-line" : "border-dashed border-line-strong bg-paper")}>
              <SourceTile id="resend" />
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="block font-medium text-ink">Email</span>
                <span className="block text-[11px] text-ink-3">{emailLine}</span>
              </span>
              <Switch checked={email && emailOk} disabled={!emailOk} onCheckedChange={setEmail} />
            </label>
            <label className="flex items-center gap-3 rounded-xl border border-line p-3">
              <span className="grid size-7 place-items-center rounded-md bg-sunken">
                <Bell className="size-4 text-ink-2" />
              </span>
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="block font-medium text-ink">In-app notice</span>
                <span className="block text-[11px] text-ink-3">
                  {accounts} of {groupCount} have a ScholarVault account
                </span>
              </span>
              <Switch checked={inapp} onCheckedChange={setInapp} />
            </label>
            <label className={cn("flex items-center gap-3 rounded-xl border p-3", waConnected ? "border-line" : "border-dashed border-line-strong bg-paper")}>
              <SourceTile id="whatsapp" />
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="block font-medium text-ink">WhatsApp</span>
                <span className="block text-[11px] text-ink-3">{waConnected && !demo && aud.data ? `${waLine} · ${aud.data.picked.phones} with a number` : waLine}</span>
              </span>
              <Switch checked={waConnected && whatsapp} disabled={!waConnected} onCheckedChange={setWhatsapp} aria-label="Also send on WhatsApp" />
            </label>
          </div>
          </>}
          <StepHead id="msg-what" n={direct?2:3} title="What" />
          <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-2">
            {Object.keys(TEMPLATES).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setSubject(TEMPLATES[t].subject.replaceAll("{{edition}}", demo ? "ICDS 2027" : "{{edition}}"));
                  setBody(TEMPLATES[t].body.replaceAll("{{edition}}", demo ? "ICDS 2027" : "{{edition}}"));
                }}
                className="tap relative h-7 rounded-full border border-line px-3 text-xs text-ink-2 hover:bg-sunken pointer-coarse:h-9"
              >
                {t}
              </button>
            ))}
            <Button size="xs" variant="ghost" className="ml-auto" aria-expanded={drafting !== null} onClick={() => setDrafting((d) => (d ? null : "open"))}>
              <Sparkles /> Draft with AI
            </Button>
          </div>
          {drafting && (
            <form
              className="flex flex-col gap-2 rounded-xl border border-line bg-sunken/50 p-2.5 sm:flex-row sm:items-center"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (drafting === "busy") return;
                if (demo) {
                  setSubject(SAMPLE_SUBJECT);
                  setBody(SAMPLE_BODY);
                  setDrafting(null);
                  toast("Drafted", { description: "Sample: no AI was called." });
                  return;
                }
                setDrafting("busy");
                try {
                  const labels = audiences.filter((a) => who.has(a.id)).map((a) => a.label);
                  const r = await post<{ subject: string; body: string }>("/messages/draft", { scope: realScope, brief, audience: labels, subject, body: brief.trim() ? undefined : body });
                  setSubject(r.subject);
                  setBody(r.body);
                  setDrafting(null);
                  setBrief("");
                  toast.success("Drafted with AI", { description: "Read it through and edit before you send." });
                } catch (e) {
                  setDrafting("open");
                  toast.error("No draft this time", { description: e instanceof Error ? e.message : String(e) });
                }
              }}
            >
              <Input value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="What should it say? Leave empty to polish the current text" aria-label="What the message should say" className="h-8 flex-1 text-sm" autoFocus />
              <Button type="submit" size="sm" disabled={drafting === "busy"}>
                <Sparkles /> {drafting === "busy" ? "Writing…" : "Write it"}
              </Button>
            </form>
          )}
          <Input aria-label="Message subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
          <Textarea aria-label="Message body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3 pointer-coarse:gap-2">
            Insert
            {["{{name}}", "{{first_name}}", "{{edition}}", "{{registration_link}}"].map((t) => (
              <button key={t} type="button" onClick={() => setBody((b) => b + " " + t)} className="tap relative rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[11px] text-ink-2 pointer-coarse:min-h-9">
                {t}
              </button>
            ))}
          </div>
          {direct && <p className="text-xs text-ink-2">Subject {subject.length}/200 · Message {body.length}/1,000</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
            {stage === "edit" ? (
              <Button onClick={() => setStage("preview")} disabled={!valid}>
                <UserPlus /> Preview recipients
              </Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setStage("edit")}>
                  Back
                </Button>
                <Button variant="outline" onClick={() => void test()} disabled={testing}>
                  <FlaskConical /> {testing ? "Sending test…" : "Send me a test first"}
                </Button>
                <HoldToConfirm onConfirm={send} icon={<Send className="size-4" />} labels={{ idle: `Hold to send to ${count}`, success: "Sending" }} />
              </>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
          <div id="msg-preview" className="scroll-mt-4 overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center gap-1.5 border-b border-line bg-sunken/50 px-3 py-2 text-[11px] text-ink-3">
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="size-2 rounded-full bg-line-strong" />
              <span className="ml-2">{first ? `Preview · as ${first.name} sees it` : "Preview"}</span>
            </div>
            <div className="p-4">
              {edName && <p className="text-[10px] font-semibold tracking-wide text-brand-ink">{edName}</p>}
              <p className="mt-2 text-[15px] font-semibold text-ink">{fillPreview(subject) || "Your subject"}</p>
              <p className="mt-2 break-words whitespace-pre-line text-xs leading-relaxed text-ink-2">{fillPreview(body)}</p>
              <p className="mt-3 border-t border-line pt-2 text-[10px] text-ink-3">{everyone ? "Sent by the ScholarVault team." : `Sent by the ${edShort} organizers through ScholarVault.`}</p>
            </div>
          </div>
          {stage === "preview" && (
            <div className="rounded-xl border border-line bg-surface p-3 text-xs">
              <p className="font-medium text-ink">{count} {count === 1 ? "recipient" : "recipients"}</p>
              <p className="mt-1 text-ink-3">
                {names.join(", ")}
                {count > names.length ? ` and ${count - names.length} more` : ""}.{skipped ? ` ${skipped} ${skipped === 1 ? "has" : "have"} bounced before and ${skipped === 1 ? "is" : "are"} skipped.` : ""}
              </p>
            </div>
          )}
          <div id="msg-sent" className="scroll-mt-4 rounded-xl border border-line bg-surface p-3">
            <p className="text-[13px] font-semibold text-ink">{everyone ? "Sent to every app user" : "Sent from this edition"}</p>
            {sent.length ? (
              <ul className="mt-2 flex flex-col gap-2 text-xs">
                {sent.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <Mail className="size-3.5 text-ink-3" /> <span className="min-w-0 flex-1 truncate text-ink-2">{s.subject} · {s.n} {s.n === 1 ? "person" : "people"}</span> <span className="text-ink-3">{s.at}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-ink-3">No broadcasts from here yet.</p>
            )}
          </div>
        </div>
      </div>
    </OutlineFrame>
  );
}

function StepHead({ id, n, title, note }: { id?: string; n: number; title: string; note?: string }) {
  return (
    <p id={id} className="flex scroll-mt-4 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold text-ink">
      <span className="num grid size-5 place-items-center rounded-full bg-sunken text-[11px]">{n}</span>
      {title}
      {note && <span className="ml-auto text-right text-xs font-normal text-ink-3">{note}</span>}
    </p>
  );
}
