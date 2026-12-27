import type { PublicConference } from "@/app/conference/real-edition";
import type { PublicPaper } from "./records";

/** Public eligibility only; individual registrations are resolved after verified author access. */
export function presenterRegistrationAvailable(conference: PublicConference | null | undefined, paper: PublicPaper, now: number): boolean {
  if (!conference || conference.slug !== paper.edition.slug || paper.decision !== "accepted" || paper.edition.over || paper.certificates.some(c => /present/i.test(c.kind))) return false;
  if (!conference.open.registration || !["published", "submission_open", "registration_open", "live"].includes(conference.status)) return false;
  if (conference.registrationOpens && !(Date.parse(conference.registrationOpens) <= now)) return false;
  if (conference.registrationCloses && !(Date.parse(conference.registrationCloses) >= now)) return false;
  if (conference.ends && !(Date.parse(conference.ends) >= now)) return false;
  return conference.fees.some(f => f.type === "presenter" || /^(student_scholar|faculty_researcher|industry_professional|co_author)(?:_(?:inr|usd|myr))?$/.test(f.code ?? ""));
}
