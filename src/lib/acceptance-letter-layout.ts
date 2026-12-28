/* A4 geometry and neutral wording shared by Letter Studio and the official PDF renderer. */
export const LETTER_PAGE = { width: 794, height: 1123, margin: 56, accentBar: 6, logo: 68, sidebar: 210, columnGap: 32 } as const;
export const LETTER_FONT = { large: 15.5, standard: 13.5, compact: 11.5 } as const;
export const LETTER_PALETTE = { ink: "#1f1c17", muted: "#6b655c", label: "#8a8378", bodyMuted: "#4a453d", border: "#e8e2d6", paper: "#fbf9f4", note: "#f7f3ea", accepted: "#2f7a4f", defaultAccent: "#B48C32" } as const;
export const LETTER_JOINING_ONLINE = "Joining online: your session link and joining instructions are emailed before the conference day.";
export const LETTER_STAGE_CHECK = "Follow the organizer's session link and audio/video instructions for ScholarVault Stage or the specified session platform.";
export const LETTER_DEFAULT_BODY = `Dear {{author_name}},

On behalf of the Programme Committee of {{conference_name}}, we are pleased to tell you that your paper

"{{paper_title}}"

has been accepted after {{review_process}} for presentation in the {{track}} track at {{conference_name}}, {{event_kind_article}} {{event_kind}} held on {{conference_date}}.

We invite you and your co-authors to present your work. Details of your session will reach you before the conference day.`;
export const LETTER_DEFAULT_DIRECTIVES = "Please complete your registration and prepare your slides in 16:9 format (PPTX) before the deadline.";
export const LETTER_ACCEPTANCE_NOT_REGISTRATION = "Editorial acceptance does not constitute registration; presenter registration confirms your participation.";
export const LETTER_FOOTER = "Issued electronically by the organising committee through ScholarVault. Valid without a handwritten signature when the code verifies.";
export const LETTER_VISA_REGIMES = [
  { id: "us", label: "US 9 FAM 402.2-5(B)" },
  { id: "uk", label: "UK Visitor: academic and conference" },
  { id: "schengen", label: "Schengen Visa Code (EC) 810/2009" },
  { id: "india", label: "India MHA conference visa" },
] as const;
export const LETTER_DELIVERY = { virtual: "Online presentation", "in-person": "In-person presentation", hybrid: "Hybrid: in person or online" } as const;
export function letterVerificationUrl(reference: string, origin = "https://app.scholarvault.in") {
  return origin.replace(/\/+$/, "") + "/p/" + encodeURIComponent(reference);
}
