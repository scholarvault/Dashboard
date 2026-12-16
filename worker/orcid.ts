/**
 * The ORCID iD on a profile, checked (13 Dec 2026). A self-typed iD is not proof the record is yours, and ORCID's own
 * documentation examples (the made-up researcher "Josiah Carberry" and friends) get typed into forms. Those are
 * refused, and callers compare the OpenAlex author's name with the profile's name before calling numbers "yours".
 */
const EXAMPLES = new Set(["0000-0002-1825-0097", "0000-0001-5109-3700", "0000-0002-1694-233X", "0000-0001-5000-0007"]);

/** A usable ORCID iD from a profile value, or null (missing, malformed or one of ORCID's examples). */
export function profileOrcid(v: unknown): string | null {
  const o = String(v ?? "").trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, "").toUpperCase();
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(o)) return null;
  return EXAMPLES.has(o) ? null : o;
}

/** Whether an OpenAlex author name plausibly belongs to the profile name: a shared name word of 3+ letters. */
export function sameperson(profileName: unknown, authorName: unknown): boolean | null {
  const words = (s: unknown) => new Set(String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !["dr", "prof", "mr", "mrs", "ms"].includes(w)));
  const a = words(profileName);
  const b = words(authorName);
  if (!a.size || !b.size) return null;
  for (const w of a) if (b.has(w)) return true;
  return false;
}
