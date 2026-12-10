# ScholarVault Next: tools stack and research

## What researchers want from AI (sources at the end)

- **Answers they can verify.** In Elsevier's 2026 researcher study, 58% of researchers use AI for
  work, up from 37%, and 51% of those use it for literature review. 59% trust a tool more when it
  cites its references automatically. Recency of the literature is the next most important signal.
- **AI that supports their process, not one that replaces it.** The Perplexity research guide
  describes four uses: retrieval, analysis, comparison and evaluation. It insists on fact-checking,
  disclosing AI use and keeping records.
- **Human oversight.** Surveys of AI research-support systems repeat that every output needs
  review. Detectors and similarity tools only raise flags; a human decides.
- **The Indian context.** Promotion depends on UGC/PBAS scores, UGC-CARE lists and conference
  legitimacy. This is ScholarVault's own ground, and no competitor covers it.

## What the competitors show (screenshots in `research/screenshots/`)

| Product | Pattern worth learning | Gap we fill |
|---|---|---|
| SciSpace | One centered task box with chips (Search, Lit review, Draft, Diagrams) | Generic; nothing on venue legitimacy |
| Elicit | Search across papers, web and trials; evidence tables | No writing or integrity tools |
| Scite | Smart citations: supporting, contrasting, mentioning | Shows citation stance only; nothing on writing |
| Consensus | Left thread list; one box with Skills and Filter; a consensus meter | Dark and generic; no India context |
| R Discovery | Mode tabs (AI Assistant, Chat PDF, Lit Review, Search) above one box | Busy, with many icons in the rail |
| Paperpal | Writing plus plagiarism, aimed at Indian researchers | A writing tool, not a research home |
| Ponder | Warm, calm workspace; projects under the box; Search / Analyze / Draft | No integrity or venue checks |
| Julius | Clean task box with template tiles | A data tool, not research |

**Takeaway:** every competitor converges on "one box and some chips". Our home is a **research
desk**. The answer box is the center, and around it sit the widgets only we have: venue risk,
citation health, submission readiness and PBAS progress. The answers are generative components,
not paragraphs.

## The tools: what each one becomes

| # | Tool (today) | New version | Algorithm change |
|---|---|---|---|
| 1 | Ask (assistant) | **Research chat with generative UI** | Tool calls return typed results; every claim carries a citation chip; claim checks show a supporting / mixed / contrasting meter |
| 2 | Smart Citations | **Citation Audit** | Resolve every reference via Crossref/OpenAlex; flag retracted (Crossref `update-to` and Retraction Watch), unresolved and mismatched-metadata references; record each citing paper's stance (Semantic Scholar contexts) |
| 3 | Citation Map | **Citation Map** | OpenAlex graph with co-citation and bibliographic-coupling scores, not raw links only |
| 4 | Manuscript Studio | **Manuscript Studio** (kept, it is strong) | Keep the five-stage pipeline (outline, literature, sections, refinement, verification) and the LaTeX/two-column output. Add a live stage view and the editable draft |
| 5 | Submission Check | **Integrity Check**: similarity + AI-text signal + references + venue | Similarity: winnowing fingerprints (the MOSS algorithm, Schleimer et al. 2003) against CORE open-access full text plus the user's library, with MinHash to pick candidates. AI-text: a Binoculars-style score shown only as a signal, with its limits stated. References: the Citation Audit. Venue: SCVS |
| 6 | Abstract Polish | **Abstract Polish** | Rewrites shown as a diff the researcher accepts line by line |
| 7 | Impact & PBAS | **PBAS Tracker** | Category-wise UGC API scores with the gap to the next stage |
| 8 | Conference Verify (SCVS) | **Venue Check** | The 11 checks (D1 to D11) shown as evidence rows with a weighted score, plus the QR seal |
| 9 | Academic CV | **Academic CV** | Built from ORCID and OpenAlex records |

## Open-source code to reuse (to verify before use)

| Need | Project | Licence | Use |
|---|---|---|---|
| Prose similarity | `copydetect` (winnowing) | MIT | Reference for our winnowing port (TS now, Rust/WASM later) |
| Prose similarity | `plagiator-py` (github.com/KR1470R/plagiator-py) | check | Shows a JSON match-report format with source links |
| Code similarity | Dolos (dolos.ugent.be) | MIT | If code supplements need checking |
| AI-text signal | Binoculars (github.com/ahans30/Binoculars) | BSD-3 | Zero-shot; needs a GPU model host, so it runs as a separate service. English-strongest; its README says to use it only with human supervision |
| Paper QA | PaperQA2 (Future House) | Apache-2.0 | Pattern for cited answers over full text |
| Long reports | STORM (Stanford OVAL) | MIT | Pattern for outline-first literature reports (our Manuscript Studio already works this way) |
| Lit chat | Qurious (github.com/QuriousAI/qurious) | MIT | An open alternative to Consensus/SciSpace; read for UI flows |
| Lit chat | LitAI (github.com/harmonbhasin/litai) | MIT | A Semantic Scholar and arXiv flow |

Plagiarism honesty rule: no open corpus matches Turnitin's publisher database. The report says
which corpus was searched (CORE open access, the user's library, the web) and never claims more.

## Sources

- Elsevier, How AI is transforming researchers' daily work: https://www.elsevier.com/connect/how-ai-is-transforming-researchers-daily-work
- Perplexity, AI research guide: https://www.perplexity.ai/hub/blog/ai-research
- From Hypothesis to Publication, a survey of AI research support systems: https://arxiv.org/pdf/2503.01424
- AI for Auto-Research, roadmap: https://arxiv.org/pdf/2605.18661
- Binoculars: https://arxiv.org/abs/2401.12070 · https://github.com/ahans30/Binoculars
- Mozilla, evaluating AI-text detectors: https://www.mozillafoundation.org/fr/blog/who-wrote-that-evaluating-tools-to-detect-ai-generated-text/
- Dolos: https://arxiv.org/pdf/2402.10853
- Testing of plagiarism support tools: https://educationaltechnologyjournal.springeropen.com/track/pdf/10.1186/s41239-020-00192-4
