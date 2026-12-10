/**
 * The sign-in screens, one per workspace, in a desktop or phone frame.
 */
import { useState } from "react";
import { Seg } from "@/widgets/kit";
import { GuestLogin, OrganizerLogin, ResearcherLogin, ReviewerLogin } from "@/auth/LoginScreens";
import { cn } from "@/lib/utils";

const SCREENS = {
  researcher: { label: "Researcher", path: "/login", C: ResearcherLogin, note: "Papers deal out on both sides and drift; the pointer tilts them. Hover a page to see what ScholarVault checks on it. On a phone the stacks become a fan above the card." },
  reviewer: { label: "Reviewer", path: "/reviewer/login", C: ReviewerLogin, note: "A review fills itself in: scores, a margin note, the conflict check, then the recommendation. Apply to review is a two-step form inside the card." },
  organizer: { label: "Organizer", path: "/organizer/login", C: OrganizerLogin, note: "A dark control room. The day's programme builds itself, while operations notices slide in beside it. Apply to organize matches the live application form." },
  guest: { label: "Meeting guest", path: "/meet/[room]/sign-in", C: GuestLogin, note: "For people invited to a Virtual Stage meeting: what they are joining, when, and who is hosting, beside the sign-in." },
} as const;

export function LoginSection() {
  const [id, setId] = useState<keyof typeof SCREENS>("researcher");
  const [frame, setFrame] = useState<"desktop" | "phone">("desktop");
  const s = SCREENS[id];
  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">Sign-in screens</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          One per workspace, each showing the work behind it. They all run the live Clerk flow: Google, ORCID or LinkedIn, or an email code. The same button signs in or creates the account, and a
          Last used mark sits on the provider you used before. Try the email path: any address works, and an address containing "new" shows the new-account message.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Seg value={id} onChange={setId} options={Object.entries(SCREENS).map(([value, v]) => ({ value: value as keyof typeof SCREENS, label: v.label }))} />
        <Seg
          value={frame}
          onChange={setFrame}
          options={[
            { value: "desktop", label: "Desktop" },
            { value: "phone", label: "Phone" },
          ]}
        />
        <span className="font-mono text-[11px] text-ink-3">Live: {s.path}</span>
      </div>
      <p className="max-w-3xl text-[13px] leading-relaxed text-ink-2">{s.note}</p>
      <div className={cn("overflow-hidden border border-line shadow-float", frame === "desktop" ? "h-[880px] rounded-2xl" : "mx-auto h-[780px] w-[390px] rounded-[36px] border-[6px] border-ink")}>
        <s.C key={`${id}-${frame}`} />
      </div>
    </div>
  );
}
