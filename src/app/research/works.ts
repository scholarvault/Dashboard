/**
 * Your works (sample): one list for Research in numbers and the Academic CV,
 * so the two never disagree. With real data on: ORCID works, enriched by
 * OpenAlex and Crossref, plus ScholarVault presentations.
 */
/* ── Sample works ─────────────────────────────────────────── */

export type Kind = "journal" | "conference";
export type Role = "single" | "first" | "corresponding" | "supervisor" | "other";
export type Work = { id: string; title: string; venue: string; year: number; kind: Kind; cites: number; doi: string; authors: number; role: Role; jif: number; via: string[]; flag?: string };

export const WORKS: Work[] = [
  { id: "w1", title: "Open metadata quality in Indian university repositories", venue: "Journal of Library Systems (sample)", year: 2019, kind: "journal", cites: 58, doi: "10.5555/svs.2019.011", authors: 3, role: "first", jif: 1.8, via: ["ORCID", "OpenAlex", "Crossref"] },
  { id: "w2", title: "Duplicate detection for scholarly records at scale", venue: "Information Processing Letters (sample)", year: 2020, kind: "journal", cites: 41, doi: "10.5555/svs.2020.104", authors: 4, role: "other", jif: 2.4, via: ["ORCID", "OpenAlex", "Crossref"] },
  { id: "w3", title: "Link rot in Indian theses, 2005 to 2019", venue: "Journal of Documentation Studies (sample)", year: 2020, kind: "journal", cites: 33, doi: "10.5555/svs.2020.233", authors: 2, role: "corresponding", jif: 0.9, via: ["ORCID", "OpenAlex", "Crossref"] },
  { id: "w4", title: "Persistent identifiers in regional-language repositories", venue: "Proc. Digital Libraries Asia (sample)", year: 2021, kind: "conference", cites: 22, doi: "10.5555/svs.2021.402", authors: 3, role: "first", jif: 0, via: ["OpenAlex", "Crossref"] },
  { id: "w5", title: "A citation index for Tamil-language journals", venue: "Indian Journal of Information Science (sample)", year: 2021, kind: "journal", cites: 16, doi: "10.5555/svs.2021.077", authors: 1, role: "single", jif: 0, via: ["ORCID", "OpenAlex"] },
  { id: "w6", title: "Search logs from a university research portal", venue: "Proc. Web Science India (sample)", year: 2022, kind: "conference", cites: 9, doi: "10.5555/svs.2022.318", authors: 4, role: "other", jif: 0, via: ["OpenAlex", "Crossref"] },
  { id: "w7", title: "Lightweight full-text search for small repositories", venue: "Software: Practice Notes (sample)", year: 2023, kind: "journal", cites: 8, doi: "10.5555/svs.2023.150", authors: 3, role: "first", jif: 1.2, via: ["ORCID", "OpenAlex", "Crossref"] },
  { id: "w8", title: "Measuring reference decay in Indian journals", venue: "NCRA 2025, ScholarVault", year: 2025, kind: "conference", cites: 7, doi: "10.5555/svs.2025.021", authors: 2, role: "first", jif: 0, via: ["ScholarVault", "OpenAlex"] },
  { id: "w9", title: "Teaching research data management to MTech students", venue: "Proc. Engineering Education Forum (sample)", year: 2022, kind: "conference", cites: 6, doi: "10.5555/svs.2022.090", authors: 2, role: "first", jif: 0, via: ["ORCID", "OpenAlex"] },
  { id: "w10", title: "Metadata crosswalks between ORCID and national thesis repositories", venue: "Journal of Library Systems (sample)", year: 2024, kind: "journal", cites: 5, doi: "10.5555/svs.2024.066", authors: 3, role: "corresponding", jif: 1.8, via: ["ORCID", "OpenAlex", "Crossref"] },
  { id: "w11", title: "Caching strategies for institutional repositories", venue: "ICDS 2025, ScholarVault", year: 2025, kind: "conference", cites: 4, doi: "10.5555/svs.2025.118", authors: 3, role: "first", jif: 0, via: ["ScholarVault", "OpenAlex"] },
  { id: "w12", title: "Preprint uptake among Indian computer scientists", venue: "Proc. Scholarly Communication Workshop (sample)", year: 2024, kind: "conference", cites: 2, doi: "10.5555/svs.2024.201", authors: 5, role: "other", jif: 0, via: ["OpenAlex"] },
  { id: "w13", title: "Reliable access to research data in Indian universities", venue: "Proc. Data Systems Symposium (sample)", year: 2023, kind: "conference", cites: 1, doi: "10.5555/svs.2023.012", authors: 2, role: "first", jif: 0, via: ["ORCID", "OpenAlex"] },
  { id: "w14", title: "What open access costs Indian authors", venue: "Indian Journal of Information Science (sample)", year: 2026, kind: "journal", cites: 0, doi: "10.5555/svs.2026.004", authors: 2, role: "first", jif: 0, via: ["ORCID", "Crossref"] },
  { id: "w15", title: "Catalytic oxidation over doped zeolites", venue: "Applied Catalysis Letters (sample)", year: 2014, kind: "journal", cites: 31, doi: "10.5555/svs.2014.512", authors: 6, role: "other", jif: 4.1, via: ["OpenAlex"], flag: "Matched by the name “S. R.” only. A different field, and not on your ORCID." },
];

