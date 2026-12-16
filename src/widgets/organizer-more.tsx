/**
 * More organizer widgets, from parts of the live portal the first pass
 * missed: wires to approve, travel grants and waiver codes, acceptance
 * letters, speakers and committee, reviewer invitations, messages, the
 * series roll-up and the conference-day stage. Sample data.
 */
import { useState } from "react";
import { BookUser, CalendarDays, FileCheck2, HandCoins, Mail, Mic, Radio, Send, Ticket, UserPlus, UsersRound } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Meter, Ring, Row, SampleNote, Seg, Source, SplitBar, Tag, Widget } from "./kit";
import { useDemo } from "@/app/demo";
import { daysUntil, useConferences, useCurrentConference, type Conference } from "@/app/organizer/conferences";
import { LiveGrants, LiveInvites, LiveLetters, LiveMessages, LiveSpeakers, LiveWires, useLiveEdition } from "./organizer-live";

const hold = () => new Promise<void>((r) => setTimeout(r, 600));

export function WiresWidget() {
  const live = useLiveEdition();
  if (live) return <LiveWires {...live} />;
  return <SampleWiresWidget />;
}

function SampleWiresWidget() {
  return (
    <Widget
      title="Payments to approve"
      icon={<HandCoins />}
      meta="bank wires matched by UTR"
      source="Your bank statement upload"
      footer={<SampleNote />}
      empty={{ icon: <HandCoins />, title: "Bank transfers land here", body: "Delegates who pay by NEFT, RTGS or UPI appear here with their UTR. Approve once it matches your statement." }}
    >
      <ul className="flex flex-col gap-2">
        {[
          ["V. Krishnan", "₹2,499", "UTR 4021 7781", true],
          ["T. Bose", "₹4,999", "UTR not given", false],
        ].map(([n, a, u, match]) => (
          <li key={n as string} className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
            <div className="flex items-center gap-2">
              <p className="flex-1 text-[13px] font-medium text-ink">{n}</p>
              <span className="num text-[13px] font-semibold text-ink">{a}</span>
            </div>
            <div className="flex items-center gap-2">
              <Tag className={match ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn"}>{match ? "Matches statement" : "No match yet"}</Tag>
              <span className="font-mono text-[10px] text-ink-3">{u}</span>
            </div>
            {match ? (
              <HoldToConfirm onConfirm={hold} labels={{ idle: "Hold to approve", success: "Approved" }} />
            ) : (
              <Button size="xs" variant="outline" className="self-start">
                Ask for the UTR
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Widget>
  );
}

export function GrantsWidget() {
  const live = useLiveEdition();
  if (live) return <LiveGrants {...live} />;
  return <SampleGrantsWidget />;
}

function SampleGrantsWidget() {
  return (
    <Widget title="Travel grants and waivers" icon={<Ticket />} meta="codes issued with decisions" footer={<SampleNote />} empty={{ icon: <Ticket />, title: "No grants yet", body: "Grant a full or partial waiver with an acceptance; the author gets a one-time code for checkout.", action: "Set grant rules" }}>
      <div className="flex items-center gap-3">
        <Ring value={58} size={52}>
          <span className="num text-xs font-semibold text-ink">7/12</span>
        </Ring>
        <p className="text-xs text-ink-2">
          <span className="block text-[13px] font-medium text-ink">7 of 12 codes used</span>5 unused, 2 expire in a week
        </p>
      </div>
      <SplitBar
        className="mt-3"
        parts={[
          { value: 4, className: "bg-ok", label: "Full waiver" },
          { value: 6, className: "bg-brand", label: "50%" },
          { value: 2, className: "bg-line-strong", label: "Dismissed" },
        ]}
      />
      <Button size="xs" variant="ghost" className="-ml-2 mt-2">
        Remind unused
      </Button>
    </Widget>
  );
}

export function LettersWidget() {
  const live = useLiveEdition();
  if (live) return <LiveLetters {...live} />;
  return <SampleLettersWidget />;
}

function SampleLettersWidget() {
  return (
    <Widget title="Acceptance letters" icon={<FileCheck2 />} meta="121 accepted" footer={<SampleNote />} empty={{ icon: <FileCheck2 />, title: "No letters yet", body: "Letters go out with each acceptance. Set up the letterhead first.", action: "Open letterhead" }}>
      <dl className="grid grid-cols-3 gap-2">
        {[
          ["118", "sent"],
          ["96", "downloaded"],
          ["3", "bounced"],
        ].map(([v, l]) => (
          <div key={l}>
            <dt className={cn("num text-xl font-semibold", l === "bounced" ? "text-bad" : "text-ink")}>{v}</dt>
            <dd className="text-[11px] text-ink-3">{l}</dd>
          </div>
        ))}
      </dl>
      <Meter value={81} className="mt-3" />
      <p className="mt-2 text-[11px] text-ink-3">Visa-bound authors (9) get the two-page dossier.</p>
    </Widget>
  );
}

export function SpeakersWidget() {
  const live = useLiveEdition();
  if (live) return <LiveSpeakers {...live} />;
  return (
    <Widget title="Speakers and committee" icon={<Mic />} meta="on the conference site" footer={<SampleNote />} empty={{ icon: <Mic />, title: "No speakers yet", body: "Add keynote speakers and the committee; they publish to your conference site in the order you set.", action: "Add speaker" }}>
      <ul className="flex flex-col">
        <Row lead={<UsersRound className="size-4 text-ink-3" />} title="Keynote speakers" sub="4 confirmed · 1 invited" trail={<span className="num text-[13px] font-semibold">5</span>} />
        <Row lead={<BookUser className="size-4 text-ink-3" />} title="Committee" sub="10 confirmed by ORCID" trail={<span className="num text-[13px] font-semibold">10</span>} />
      </ul>
      <Button size="xs" variant="outline" className="mt-2">
        <UserPlus /> Add speaker
      </Button>
    </Widget>
  );
}

export function ReviewerInvitesWidget() {
  const live = useLiveEdition();
  if (live) return <LiveInvites {...live} />;
  return (
    <Widget title="Reviewer invitations" icon={<UserPlus />} meta="24 active reviewers" footer={<SampleNote />} empty={{ icon: <UserPlus />, title: "Invite reviewers", body: "Invite by email or pick from people who applied on your site. They see only papers you assign.", action: "Invite reviewers" }}>
      <SplitBar
        parts={[
          { value: 24, className: "bg-ok", label: "Accepted" },
          { value: 6, className: "bg-warn", label: "Pending" },
          { value: 2, className: "bg-bad", label: "Declined" },
        ]}
      />
      <ul className="mt-3 flex flex-col">
        <Row title="6 waiting more than 3 days" sub="Invitations expire after 7" trail={<Button size="xs" variant="ghost">Nudge</Button>} />
        <Row title="3 papers need a second reviewer" sub="Applied ML 2 · Networks 1" trail={<Button size="xs" variant="ghost">Assign</Button>} />
      </ul>
    </Widget>
  );
}

export function MessagesWidget() {
  const live = useLiveEdition();
  if (live) return <LiveMessages {...live} />;
  return <SampleMessagesWidget />;
}

function SampleMessagesWidget() {
  const [seg, setSeg] = useState<"suggested" | "sent">("suggested");
  return (
    <Widget title="Messages" icon={<Send />} meta="email and in-app" footer={<SampleNote />} empty={{ icon: <Mail />, title: "Nothing sent yet", body: "Write once to registrants, authors, speakers or reviewers. You see who receives it before it goes.", action: "New message" }}>
      <Seg
        value={seg}
        onChange={setSeg}
        className="mb-2"
        options={[
          { value: "suggested", label: "Suggested" },
          { value: "sent", label: "Sent" },
        ]}
      />
      {seg === "suggested" ? (
        <ul className="flex flex-col">
          <Row title="Accepted, not yet paid" sub="34 authors · registration closes 10 Feb" trail={<Button size="xs">Draft</Button>} />
          <Row title="Unpaid registrants" sub="7 delegates · checkout not finished" trail={<Button size="xs" variant="outline">Draft</Button>} />
        </ul>
      ) : (
        <ul className="flex flex-col">
          <Row title="Programme update" sub="112 people · 28 Nov · 71% opened" />
          <Row title="Payment reminder" sub="9 people · 20 Nov · 5 paid since" />
        </ul>
      )}
    </Widget>
  );
}

export function SeriesWidget() {
  const [demo] = useDemo();
  const confs = useConferences();
  if (!demo) return <LiveSeries confs={confs} />;
  return (
    <Widget title="Conference series" icon={<CalendarDays />} meta="3 series · 5 editions" span={2} footer={<SampleNote />} empty={{ icon: <CalendarDays />, title: "Start a series", body: "A series carries its name, site and committee from year to year. Each year is an edition.", action: "New series" }}>
      <div className="grid gap-2 @lg:grid-cols-3">
        {[
          ["ICDS", "2027 upcoming", "1,010 abstracts", 66],
          ["AIH", "2026 completed", "18 abstracts", 100],
          ["RAI", "2026 completed", "72 abstracts", 100],
        ].map(([m, s, a, p]) => (
          <div key={m as string} className="rounded-xl border border-line p-3">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-lg bg-brand-wash text-[10px] font-bold text-brand-ink">{m}</span>
              <span className="text-xs text-ink-2">{s}</span>
            </div>
            <p className="num mt-2 text-[13px] font-medium text-ink">{a}</p>
            <Meter value={p as number} tone={p === 100 ? "ok" : "brand"} className="mt-1.5" />
          </div>
        ))}
      </div>
    </Widget>
  );
}

/** Shows only on conference day; the rest of the year it is Empty, saying when. */
export function StageDayWidget() {
  const c = useCurrentConference();
  if (c?.live) {
    const d = c.starts ? daysUntil(c.starts) : NaN;
    return (
      <Widget title="Virtual Stage" icon={<Radio />} meta={c.short} state="empty" empty={{ icon: <Mic />, title: Number.isNaN(d) ? "Set the conference day" : d > 0 ? `Stage opens in ${d} days` : d === 0 ? "Conference day is today" : "This edition has ended", body: d >= 0 ? "Sessions you schedule appear here on the day, with who's watching and questions waiting." : "Recordings and attendance stay in Virtual Stage.", action: "Open Virtual Stage" }}>
        {null}
      </Widget>
    );
  }
  return (
    <Widget
      title="Virtual Stage"
      icon={<Radio />}
      meta="live · Main stage"
      source="Cloudflare RealtimeKit"
      footer={<SampleNote />}
      empty={{ icon: <Mic />, title: "Stage opens on 20 Feb", body: "This widget wakes up one hour before the first session. Until then, rehearse from the edition.", action: "Rehearse" }}
    >
      <div className="flex items-center gap-2">
        <span className="size-2.5 animate-pulse rounded-full bg-bad" />
        <p className="text-[13px] font-semibold text-ink">Session 2 · Applied ML</p>
        <span className="num ml-auto text-xs text-ink-3">00:34:12</span>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["142", "watching"],
          ["3", "rooms"],
          ["12", "questions"],
        ].map(([v, l]) => (
          <div key={l}>
            <dt className="num text-lg font-semibold text-ink">{v}</dt>
            <dd className="text-[11px] text-ink-3">{l}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex gap-2">
        <Button size="sm">Enter as host</Button>
        <Button size="sm" variant="outline">
          Room console
        </Button>
      </div>
    </Widget>
  );
}

/** Series from the conferences this account runs: name, editions, papers. Nothing invented. */
function LiveSeries({ confs }: { confs: Conference[] }) {
  const groups = Object.values(
    confs.reduce<Record<string, Conference[]>>((m, c) => ((m[c.series] = [...(m[c.series] ?? []), c]), m), {}),
  );
  return (
    <Widget
      title="Conference series"
      icon={<CalendarDays />}
      meta={`${groups.length} series · ${confs.length} editions`}
      span={2}
      state={groups.length ? "active" : "empty"}
      footer={<Source>conference_series and conference_editions · live</Source>}
      empty={{ icon: <CalendarDays />, title: "Start a series", body: "A series carries its name, site and committee from year to year. Each year is an edition. Your first conference starts one.", action: "New conference" }}
    >
      <div className="grid gap-2 @lg:grid-cols-3">
        {groups.map((g) => {
          const latest = [...g].sort((a, b) => b.starts.localeCompare(a.starts))[0];
          const papers = g.reduce((n, c) => n + c.numbers.papers, 0);
          return (
            <div key={latest.series} className="rounded-xl border border-line p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-brand-wash px-1 text-[10px] font-bold text-brand-ink">{latest.series.slice(0, 6)}</span>
                <span className="truncate text-xs text-ink-2">
                  {latest.short} · {latest.phase === "completed" ? "completed" : "upcoming"}
                </span>
              </div>
              <p className="mt-2 truncate text-[12px] text-ink-3">{latest.seriesName}</p>
              <p className="num mt-1 text-[13px] font-medium text-ink">
                {papers} {papers === 1 ? "paper" : "papers"} · {g.length} {g.length === 1 ? "edition" : "editions"}
              </p>
            </div>
          );
        })}
      </div>
    </Widget>
  );
}
