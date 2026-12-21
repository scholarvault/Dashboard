import type { Item, SectionKey } from "./cv";

export type Candidate = Pick<Item,"title"|"year"|"section"> & { selected: boolean };
const headings: [RegExp,SectionKey][] = [
  [/^(education|academic qualifications|degrees|qualifications|academic background)$/i,"education"],
  [/^((professional |work |research )?experience|employment( history)?|positions|academic appointments)$/i,"positions"],
  [/^(publications|journal articles|research papers|selected publications)$/i,"journals"],
  [/^(conferences?|conference papers|presentations)$/i,"conferences"],
  [/^(funding|grants|research grants)$/i,"grants"],
  [/^(awards|honours|honors|awards and honours)$/i,"awards"],
  [/^(teaching|teaching experience|supervision)$/i,"teaching"],
  [/^(patents)$/i,"patents"],
  [/^(talks|invited talks)$/i,"talks"],
  [/^(peer review|service|reviewing)$/i,"reviewing"],
];

// Only propose entries under recognizable headings. No contact details or inferred credentials.
export function extractRows(text: string): Candidate[] {
  let section: SectionKey | undefined;
  const rows: Candidate[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-•·]\s*/, "").replace(/\s+/g," ");
    if (!line) continue;
    const heading = headings.find(([re])=>re.test(line.replace(/:$/, "")));
    if (heading) { section = heading[1]; continue; }
    if (/^(references|contact|personal details|languages|skills|summary|interests|profile|objective|certifications|hobbies|about me)\b/i.test(line) || line.endsWith(":")) section = undefined;
    if (!section || line.length < 4 || line.includes("@")) continue;
    const dates = /\b(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|present))?\b/i.exec(line);
    const year = dates?.[0] ?? "";
    const title = year && line.startsWith(year) ? line.slice(year.length).replace(/^[\s:–—,-]+/,"") : line;
    if (title) rows.push({title,year,section,selected:false});
  }
  return rows;
}
