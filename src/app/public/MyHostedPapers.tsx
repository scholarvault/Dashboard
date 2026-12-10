/**
 * On the researcher's Papers page: papers sent to conferences hosted on
 * ScholarVault, including ones sent as a guest before having an account.
 * Production links guest papers to an account by verified email when the
 * portal loads; here they show up with where they came from, so a paper
 * submitted without signing in is never "missing".
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { papersFor, type Paper } from "./records";
import { useFlow } from "@/app/flow/store";

function stage(p: Paper): { label: string; tone: string } {
  if (p.decision === "accepted") return p.registration?.payment === "paid" ? { label: "Accepted · registered", tone: "bg-ok-wash/70 text-ok" } : { label: "Accepted · register now", tone: "bg-ok-wash/70 text-ok" };
  if (p.decision === "minor_revision" || p.decision === "major_revision") return { label: "Changes asked", tone: "bg-warn-wash/70 text-warn" };
  if (p.decision === "rejected") return { label: "Not accepted", tone: "bg-bad-wash/70 text-bad" };
  if (p.screening === "revision_required") return { label: "Changes asked", tone: "bg-warn-wash/70 text-warn" };
  if (p.screening === "failed") return { label: "Not taken to review", tone: "bg-bad-wash/70 text-bad" };
  if (p.screening === "pending") return { label: "First check", tone: "bg-sunken text-ink-2" };
  return { label: "In review", tone: "bg-brand-wash/70 text-brand-ink" };
}

export function MyHostedPapers() {
  const [demo] = useDemo();
  useFlow();
  const v = useViewer();
  const papers = papersFor(v.email, demo);
  if (!v.signedIn) return null;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">Hosted conferences</h2>
        <span className="text-[11px] text-ink-3">Papers sent through ScholarVault conference pages</span>
      </div>
      {papers.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-ink-3">
          {demo ? "No papers yet. Papers you send to a hosted conference, signed in or not, appear here when the email matches." : "Demo data is off. Your hosted-conference papers appear here."}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {papers.map((p) => {
            const st = stage(p);
            return (
              <li key={p.reference}>
                <Link to="/p/$reference" params={{ reference: p.reference }} className="group flex items-start gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-[10px] font-semibold text-ink-2">{p.edition.mark}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug text-ink group-hover:underline">{p.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={cn("rounded-full px-2 py-0.5 font-medium", st.tone)}>{st.label}</span>
                      <span className="num text-ink-3">{p.reference}</span>
                      {p.origin === "guest" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-ink-2" title="Sent without signing in, then matched to your account by your confirmed email.">
                          <Mail className="size-3" /> Came from a guest submission
                        </span>
                      )}
                    </span>
                  </span>
                  <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-ink-3" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
