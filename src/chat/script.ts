/**
 * Scripted runs for the preview. Each step is what the live stream would
 * deliver next: reasoning, a search, a tool call and its output, then text.
 * Papers in run 1 are real (the references of the ScholarVault white paper).
 * Counts, other references, domains and matches are samples for layout.
 */
import type { AnswerSegment } from "@/components/hairline/streaming-answer";
import type { ThinkingStep } from "@/components/hairline/thinking-trace";
import type { ToolPart } from "./parts";

export type ScriptStep =
  | { kind: "reasoning"; steps: ThinkingStep[] }
  | { kind: "search"; queries: { text: string; site?: string; results?: number; resultLabel?: string }[]; sources: { url: string; title: string; query?: number }[] }
  | { kind: "tool"; part: ToolPart; ms: number }
  | { kind: "text"; content: AnswerSegment[]; followUps?: string[] };

export interface Run {
  id: string;
  mode: string;
  prompt: string;
  steps: ScriptStep[];
}

const PAPERS = [
  {
    title: "Predatory journals: no definition, no defence",
    authors: "Grudniewicz, Moher, Cobey et al.",
    venue: "Nature",
    year: 2019,
    doi: "10.1038/d41586-019-03759-y",
    stance: "supporting" as const,
    finding: "Scholars and publishers from ten countries agreed a definition of predatory publishing; the definition is framed around journals.",
  },
  {
    title: "Predatory conferences: a systematic scoping review",
    authors: "Conroy et al.",
    venue: "BMJ Open",
    year: 2022,
    stance: "supporting" as const,
    finding: "Maps the scholarly literature on predatory conferences and describes it as a thin and largely descriptive evidence base.",
    openAccess: true,
  },
  {
    title: "Predatory Conferences: What Are the Signs?",
    authors: "Eaton",
    venue: "Journal of Scholarly Publishing",
    year: 2021,
    stance: "mixed" as const,
    finding: "Catalogues observable warning signs of predatory conferences rather than an auditing procedure.",
  },
  {
    title: "Citation gaming induced by bibliometric evaluation: a country-level comparative analysis",
    authors: "Chorus, Waltman",
    venue: "PLOS ONE",
    year: 2019,
    doi: "10.1371/journal.pone.0221212",
    stance: "supporting" as const,
    finding: "Quantitative national evaluation systems can induce citation gaming, which raises the demand for easy venues.",
    openAccess: true,
  },
];

export const RUNS: Run[] = [
  {
    id: "lit",
    mode: "ask",
    prompt: "Are predatory conferences studied as much as predatory journals?",
    steps: [
      {
        kind: "reasoning",
        steps: [
          { label: "Split the question: evidence on conferences, evidence on journals" },
          { label: "Search OpenAlex and Semantic Scholar for reviews from 2012 onward" },
          { label: "Read abstracts, classify each paper's stance on the claim" },
        ],
      },
      {
        kind: "search",
        queries: [
          { text: "predatory conferences scoping review", site: "openalex.org", results: 38, resultLabel: "works" },
          { text: "predatory journals definition consensus", site: "semanticscholar.org", results: 112, resultLabel: "papers" },
        ],
        sources: [
          { url: "https://bmjopen.bmj.com", title: "BMJ Open", query: 0 },
          { url: "https://www.nature.com", title: "Nature", query: 1 },
          { url: "https://journals.plos.org", title: "PLOS ONE", query: 1 },
          { url: "https://utpjournals.press", title: "Journal of Scholarly Publishing", query: 0 },
        ],
      },
      { kind: "tool", ms: 1800, part: { type: "tool-searchPapers", state: "output-available", input: { query: "predatory conferences vs journals" }, output: { papers: PAPERS, total: 38 } } },
      {
        kind: "tool",
        ms: 1200,
        part: {
          type: "tool-checkClaim",
          state: "output-available",
          input: { claim: "Predatory conferences are less studied than predatory journals" },
          output: {
            claim: "Predatory conferences are less studied than predatory journals",
            counts: { supporting: 9, mixed: 3, contrasting: 1 },
            summary: "Most papers that address the question describe conference research as thinner and more descriptive than journal research. One paper argues the two cannot be separated, since the same operators run both.",
          },
        },
      },
      {
        kind: "text",
        content: [
          "Not yet. Agreed definitions of predatory publishing are framed around journals ",
          { type: "citation", label: "1", href: "https://doi.org/10.1038/d41586-019-03759-y" },
          ", while the conference literature is mapped as thin and mostly descriptive ",
          { type: "citation", label: "2" },
          ". Warning-sign checklists exist for conferences ",
          { type: "citation", label: "3" },
          ", but none of them is an auditing procedure.\n\nFor your white paper, this supports the gap statement in §2. Pair it with the evaluation-pressure argument ",
          { type: "citation", label: "4", href: "https://doi.org/10.1371/journal.pone.0221212" },
          ".",
        ],
        followUps: ["Draft the gap paragraph for §2", "Show only open-access papers", "Map who cites the scoping review"],
      },
    ],
  },
  {
    id: "cite",
    mode: "cite",
    prompt: "Check every reference in Chapter 2 of my thesis",
    steps: [
      {
        kind: "reasoning",
        steps: [
          { label: "Extract 44 references from Chapter 2", detail: "44 found" },
          { label: "Resolve each against Crossref, then OpenAlex", detail: "41 resolved" },
          { label: "Compare titles, years and authors with your text" },
          { label: "Look up retraction notices", detail: "Crossref update-to" },
        ],
      },
      {
        kind: "tool",
        ms: 2600,
        part: {
          type: "tool-verifyCitations",
          state: "output-available",
          input: { document: "thesis-chapter-2.docx" },
          output: {
            rows: [
              { n: 3, text: "Sample Author A. (2018). An example study on sensor networks. Sample Journal of Engineering.", state: "mismatch", note: "Year in your text is 2017; the publisher's record says 2018." },
              { n: 9, text: "Sample Author B. (2020). Example survey of deep learning. Sample Transactions.", state: "ok" },
              { n: 17, text: "Sample Author C. (2019). Example retracted article. Sample Letters.", state: "retracted", note: "Retraction notice published 2024. Replace or remove." },
              { n: 22, text: "Sample Author D. (2021). Example conference paper. Proc. Sample Conf.", state: "missing", note: "No DOI and no match in Crossref or OpenAlex. Add a link or a DOI." },
              { n: 31, text: "Sample Author E. (2016). Example book chapter. Sample Press.", state: "mismatch", note: "Second author's name differs from the record." },
              { n: 40, text: "Sample Author F. (2022). Example dataset paper. Sample Data Journal.", state: "missing", note: "Not indexed. A dataset DOI may exist on Zenodo." },
            ],
          },
        },
      },
      {
        kind: "text",
        content: [
          "Four references need attention before you submit. Reference [17] is retracted, so replace it. [22] and [40] could not be found anywhere I can check. The other 38 resolve cleanly.",
        ],
        followUps: ["Suggest replacements for [17]", "Fix the metadata mismatches", "Export as BibTeX"],
      },
    ],
  },
  {
    id: "venue",
    mode: "venue",
    prompt: "Is globalsummit-eng.example a safe conference to submit to?",
    steps: [
      { kind: "reasoning", steps: [{ label: "Fetch the site and its call for papers" }, { label: "Run the 11 venue checks in parallel", detail: "D1 to D11" }, { label: "Weigh the results: domain, payments and publisher count most" }] },
      {
        kind: "tool",
        ms: 3400,
        part: {
          type: "tool-verifyConference",
          state: "output-available",
          input: { url: "https://globalsummit-eng.example" },
          output: {
            name: "Global Summit on Engineering 2027",
            domain: "globalsummit-eng.example",
            verdict: "caution",
            score: 0.38,
            checks: [
              { id: "D1", label: "Domain age", state: "warn", evidence: "Registered 7 months before the event date (RDAP)." },
              { id: "D2", label: "Scopus source", state: "pass", evidence: "The proceedings publisher's series is listed in Scopus." },
              { id: "D3", label: "Payment forensics", state: "pass", evidence: "The merchant ID is not shared with any listed venue." },
              { id: "D4", label: "Content fingerprint", state: "pass", evidence: "The call-for-papers text matches no known venue." },
              { id: "D5", label: "Shared hosting", state: "pass", evidence: "Not co-hosted with flagged domains." },
              { id: "D6", label: "Editorial board", state: "warn", evidence: "4 of 12 board members could not be matched to an ORCID or an institution." },
              { id: "D7", label: "Venue recognition", state: "pass", evidence: "Earlier editions are indexed in OpenAlex." },
              { id: "D8", label: "Acceptance timeline", state: "pass", evidence: "States 4 weeks of review." },
              { id: "D9", label: "Publisher profile", state: "pass", evidence: "Publisher has no complaints on record." },
              { id: "D10", label: "UGC-CARE", state: "skip", evidence: "Not applicable to conference proceedings." },
              { id: "D11", label: "Web presence", state: "pass", evidence: "Cited by 23 papers from earlier editions." },
            ],
          },
        },
      },
      {
        kind: "text",
        content: ["Caution, not a red flag. The domain is new and a third of the board can't be matched to real people. Everything that predicts high risk (payments, publisher, reused text) is clean. Ask the organisers for the board members' affiliations before you pay."],
        followUps: ["Draft an email to the organisers", "Compare with 3 verified venues in my field", "Save this check to my submission"],
      },
    ],
  },
  {
    id: "integrity",
    mode: "integrity",
    prompt: "Check my draft before I submit it",
    steps: [
      {
        kind: "reasoning",
        steps: [
          { label: "Read the draft", detail: "edge-caching-telemedicine-v4.docx" },
          { label: "Resolve each reference against Crossref, then OpenAlex", detail: "18 of 20 resolved" },
          { label: "Look up retraction notices", detail: "Crossref update-to" },
          { label: "Find phrasing repeated inside the draft" },
        ],
      },
      {
        kind: "tool",
        ms: 2400,
        part: {
          type: "tool-verifyCitations",
          state: "output-available",
          input: { document: "edge-caching-telemedicine-v4.docx" },
          output: {
            rows: [
              { n: 4, text: "Sample Author G. (2019). Example caching study. Sample Letters.", state: "retracted", note: "Retraction notice published 2023. Replace or remove." },
              { n: 11, text: "Sample Author H. (2021). Example edge network paper. Proc. Sample Conf.", state: "missing", note: "No DOI and no match in Crossref or OpenAlex. Add a link or a DOI." },
              { n: 15, text: "Sample Author I. (2020). Example telemedicine survey. Sample Health Journal.", state: "ok" },
            ],
          },
        },
      },
      { kind: "text", content: ["One reference is retracted and one can't be found; fix those two first. One sentence about the cache policy appears twice, in the Introduction and in Methods: keep it in Methods. This check reads your draft only. It doesn't compare your text with other people's work."], followUps: ["Show me the repeated sentence", "Open the Integrity check", "Replace reference [4]"] },
    ],
  },
];
