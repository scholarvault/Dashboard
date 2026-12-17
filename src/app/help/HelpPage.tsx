/**
 * Help and feedback (/<space>/help): the other end of every "ask the
 * ScholarVault team" button. One thread per request: what you asked,
 * where from, and the team's answer when it comes.
 *
 *   ask        help, something broken, or an idea: askTeam() puts it in the
 *              team's queue (a platform-side notice) and gives you a receipt
 *   requests   everything you've asked, open first; expert reviews from
 *              Conference check, evidence checks from Showcase and wrong
 *              matches from Research in numbers land here too
 *   from us    notices the team sent everyone (maintenance and the like)
 *   answers    short, true answers about how this app works
 *
 * Data: teamRequests() and the inbox's platform notices. With real data on:
 * a team_requests table and the team's console (not built yet), with an
 * email when they answer.
 */
import { useParams } from "@tanstack/react-router";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bug, CircleHelp, Lightbulb, MessageSquareText, Radar, Send, ShieldCheck, Wrench } from "lucide-react";
import { FaqAccordion } from "@/components/hairline/faq-accordion";
import { RelativeTime } from "@/components/hairline/relative-time";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { usePost } from "@/app/api";
import { askTeam, TEAM_TOPIC, teamRequests, useFlow, type TeamTopic } from "@/app/flow/store";

const TOPIC_ICON: Record<TeamTopic, typeof Bug> = { expert_review: Radar, evidence: ShieldCheck, help: CircleHelp, bug: Bug, idea: Lightbulb };
const WHERE: Partial<Record<TeamTopic, string>> = { expert_review: "From Conference check", evidence: "From Showcase" };
const ASKABLE: { id: TeamTopic; label: string; hint: string; placeholder: string }[] = [
  { id: "help", label: "Help with something", hint: "How to do something, or why something looks the way it does.", placeholder: "I can't find where to change the name on my certificate…" },
  { id: "bug", label: "Something's broken", hint: "What you did, what happened, and what you expected.", placeholder: "On my phone, the Papers page…" },
  { id: "idea", label: "An idea", hint: "Something you'd like ScholarVault to do.", placeholder: "It would help if…" },
];

const SAMPLE_ANSWER = { question: "What does “Sample” mean on a page?", answer: "With Demo data switched on (on this computer only), pages show invented examples, each marked Sample, so you can see how a busy account looks. Switch it off and every page shows your real account. Nothing marked Sample is ever saved." };
const TEAM_ANSWER = { question: "How fast does the team answer?", answer: "Within two working days. The answer comes by email." };

/** Quick answers for each workspace: what people in that role actually ask. */
const ANSWERS: Record<"research" | "review" | "organize", { question: string; answer: string }[]> = {
  research: [
    SAMPLE_ANSWER,
    { question: "What does an Ask AI answer cost?", answer: "One credit an answer, two when you attach files. Each answer shows what it used and how many you have left. 250 credits come free every month; packs top you up and never expire." },
    { question: "Is Conference check a guarantee?", answer: "No. It reads public evidence and ScholarVault's own audit records, and says what it found and where. It can be wrong when a site changes or a claim needs offline confirmation. Ask for an expert review when it matters." },
    { question: "Is Integrity check a similarity score?", answer: "Not yet. Today it checks that your references resolve, flags retracted or risky sources, and points out repeated phrases inside your own draft. A pre-submission similarity check is being built; it will never be an 'AI percentage'." },
    { question: "Who can see my Research Vault and my attachments?", answer: "Only you. Files you attach in Ask AI are read on your device and only their text is sent for that answer; nothing is kept. Sending a paper to a conference is always a separate step you take." },
    { question: "How does someone check one of my certificates?", answer: "Every certificate has a number and a check page. The QR code and the link on the certificate open it; it shows who issued it, to whom, and whether it was reissued or withdrawn." },
    TEAM_ANSWER,
  ],
  review: [
    SAMPLE_ANSWER,
    { question: "Do authors ever see who I am?", answer: "No. Authors receive your comments to them, never your name. Notes you mark for the chair only go to the chair." },
    { question: "Who sees my rating of a conference?", answer: "Nobody sees yours. Researchers see only an average, and only once five or more reviewers have rated that conference. Your note goes to the ScholarVault team alone." },
    { question: "How do my reviews reach ORCID?", answer: "Turn on 'Send each review to my ORCID peer-review section' in Recognition. Each completed review is added with the conference, never the paper or its authors." },
    { question: "What if I have a conflict with a paper?", answer: "Say so at the fairness gate before the paper opens. The chair reassigns it; declaring a conflict never counts against you." },
    TEAM_ANSWER,
  ],
  organize: [
    SAMPLE_ANSWER,
    { question: "How do I run sessions on my own video account?", answer: "Virtual Stage → Your own stage. Connect Cloudflare RealtimeKit, LiveKit or a meeting link you already use. Keys are tested first and kept encrypted; only their last four characters are shown." },
    { question: "How do researchers see whether my conference is genuine?", answer: "Conference check and Ask AI read your public site, ScholarVault's audit records and, once five reviewers have rated it, how your reviewers rate your review process. Verified organizers read as genuine." },
    { question: "Where are my conference's payments?", answer: "Inside the conference: Registrations and payments. Fees, waivers, bank wires matched to each delegate, and receipts." },
    { question: "Can reviewers rate my conference?", answer: "Yes, once they finish a review for it. Ratings are anonymous and shown only as an average of five or more, so one unhappy reviewer can't sink you, and a pattern can't hide." },
    TEAM_ANSWER,
  ],
};

export function HelpPage() {
  const [demo] = useDemo();
  const params = useParams({ strict: false }) as { space?: string };
  // The "Sample" answer only makes sense where samples can show: Demo data on, on the creator's dev server.
  const answers = ANSWERS[(params.space === "review" || params.space === "organize" ? params.space : "research") as keyof typeof ANSWERS].filter((x) => demo || x !== SAMPLE_ANSWER);
  const flow = useFlow();
  const [topic, setTopic] = useState<TeamTopic>("help");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const requests = demo ? [...teamRequests(flow)].sort((a, b) => Number(a.status === "answered") - Number(b.status === "answered") || b.at.localeCompare(a.at)) : [];
  const fromUs = demo ? flow.inbox.filter((n) => n.side === "author" && n.source === "scholarvault" && n.kind === "platform" && !n.ref) : [];
  const ask = ASKABLE.find((a) => a.id === topic)!;
  const ok = subject.trim().length > 3 && body.trim().length > 10;

  const post = usePost();
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (!ok || sending) return;
    if (!demo) {
      // The real account: to the team's feedback inbox (POST /api/help/request); the answer comes by email.
      setSending(true);
      try {
        await post("/help/request", { topic, subject: subject.trim(), body: body.trim(), route: location.pathname, portal: params.space === "review" ? "reviewer" : params.space === "organize" ? "organizer" : "researcher" });
        setSubject("");
        setBody("");
        toast.success("Sent to the ScholarVault team", { description: "People answer within two working days, by email." });
      } catch {
        toast.error("It couldn't be sent", { description: "Check your connection and try again." });
      } finally {
        setSending(false);
      }
      return;
    }
    askTeam({ topic, subject: subject.trim(), body: body.trim() });
    setSubject("");
    setBody("");
    toast.success("Sent to the ScholarVault team", { description: "You'll get the answer in your inbox." });
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Ask */}
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h2 className="text-[15px] font-semibold text-ink">Ask the ScholarVault team</h2>
          <p className="mt-0.5 text-[12px] text-ink-3">People answer, within two working days.</p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="What it's about">
            {ASKABLE.map((a) => {
              const Icon = TOPIC_ICON[a.id];
              return (
                <button key={a.id} type="button" role="radio" aria-checked={topic === a.id} onClick={() => setTopic(a.id)} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2.5 pointer-coarse:min-h-11 text-left text-[12.5px] font-medium transition-colors", topic === a.id ? "border-ink bg-ink text-paper" : "border-line text-ink hover:bg-sunken")}>
                  <Icon className="size-4 shrink-0" />
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11.5px] text-ink-3">{ask.hint}</p>
          <div className="mt-3 flex flex-col gap-2">
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="In a few words" aria-label="Subject" className="h-9 rounded-lg border border-line bg-surface px-3 text-[13px] text-ink placeholder:text-ink-3" />
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder={ask.placeholder} aria-label="Details" className="resize-y rounded-lg border border-line bg-surface p-3 text-[13px] text-ink placeholder:text-ink-3" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-ink-3">Don't include passwords or card numbers.</p>
            <Button size="sm" onClick={() => void send()} disabled={!ok || sending}>
              <Send /> Send
            </Button>
          </div>
        </section>

        {/* Requests */}
        <section className="rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line p-4">
            <h2 className="text-[15px] font-semibold text-ink">What you've asked us</h2>
            <span className="text-[12px] text-ink-3">{requests.filter((r) => r.status === "open").length} open</span>
          </div>
          {requests.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-ink-3">Nothing yet. Questions you send, and requests from Conference check, Showcase or Research in numbers, show here.</p>
          ) : (
            <ul className="divide-y divide-line">
              {requests.map((r) => {
                const Icon = TOPIC_ICON[r.topic];
                const isOpen = open === r.id;
                return (
                  <li key={r.id}>
                    <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-sunken/60">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium leading-snug text-ink">{r.subject}</span>
                        <span className="mt-0.5 block text-[11.5px] text-ink-3">
                          {TEAM_TOPIC[r.topic]}
                          {(r.ref === "numbers" ? " · From Research in numbers" : WHERE[r.topic] ? ` · ${WHERE[r.topic]}` : "")} · <RelativeTime date={r.at} />
                        </span>
                      </span>
                      <span className={cn("shrink-0 rounded px-1.5 py-px text-[10.5px] font-medium", r.status === "answered" ? "bg-ok-wash text-ok" : "bg-sunken text-ink-2")}>{r.status === "answered" ? "Answered" : "With the team"}</span>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div className="flex flex-col gap-2 px-4 pb-4 pl-[60px]">
                            <div className="rounded-xl rounded-tl-sm bg-sunken p-3">
                              <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">You</p>
                              <p className="mt-1 whitespace-pre-wrap text-[12.5px] text-ink">{r.body}</p>
                            </div>
                            {r.answer ? (
                              <div className="rounded-xl rounded-tr-sm border border-line p-3">
                                <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">ScholarVault team · {r.answeredAt && <RelativeTime date={r.answeredAt} />}</p>
                                <p className="mt-1 text-[12.5px] text-ink">{r.answer}</p>
                              </div>
                            ) : (
                              <p className="flex items-center gap-1.5 text-[11.5px] text-ink-3">
                                <MessageSquareText className="size-3.5" /> The answer will show here and in your inbox.
                              </p>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <aside className="flex min-w-0 flex-col gap-4">
        {fromUs.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Wrench className="size-3.5 text-ink-3" /> From the team
            </h3>
            <ul className="mt-2 flex flex-col gap-3">
              {fromUs.map((n) => (
                <li key={n.id}>
                  <p className="text-[12.5px] font-medium text-ink">{n.title}</p>
                  <p className="mt-0.5 text-[11.5px] text-ink-2">{n.body}</p>
                  <p className="mt-0.5 text-[11px] text-ink-3">
                    <RelativeTime date={n.at} />
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h3 className="text-[13px] font-semibold text-ink">Quick answers</h3>
          <FaqAccordion items={answers} className="mt-2" />
        </section>
      </aside>
    </div>
  );
}
