# ScholarVault Next: tech stack

A new project, separate from `D:\cloudflare-testing`. It shares no code with the old dashboard except
the Supabase database and the logic of the existing tools, which is ported, not copied.

## Runtime and hosting

| Layer | Choice | Why |
|---|---|---|
| Host | Cloudflare Workers + static assets | One deploy serves the app and the API at the edge. No Next.js and no vinext. |
| Build | Vite 8 + `@cloudflare/vite-plugin` | `vite dev` runs the Worker in workerd, the same runtime production uses. The first build takes seconds. |
| API | Hono on the Worker (`worker/index.ts`, `/api/*`) | Small, typed, and native to Workers. |
| Long jobs | Cloudflare Workflows (later) | The manuscript pipeline, plagiarism scans and audits run for minutes and must survive retries. Results are written to Supabase. |
| Storage | Supabase only: Postgres, pgvector, Storage for PDFs | Existing accounts and data live there. No D1, KV or R2. |
| Auth | Clerk (existing accounts) | Users keep their sign-in. |
| Deploy | Manual: `pnpm build`, then `wrangler deploy` | You deploy yourself. Nothing in this repo deploys on its own. |

## Front end

| Concern | Choice |
|---|---|
| Framework | React 19 + TypeScript 7 (native compiler) |
| Styling | Tailwind CSS v4, design tokens in `src/index.css` |
| Base controls | **coss ui** (Base UI primitives): button, input, select, menu, dialog, tabs, switch, tooltip and others |
| Expressive and AI parts | **Hairline UI**: prompt composer, thinking trace, tool call, web research, citation, streaming answer, plan, approval card, charts, sidebar, command palette, notification inbox, toast stack, hold to confirm, empty state |
| Routing | TanStack Router |
| Server state | TanStack Query |
| AI chat | Vercel AI SDK (`ai`, `@ai-sdk/react`): `useChat` streams message parts, and each tool result renders as a component, not text |
| Motion | `motion`, plus Hairline's own CSS motion |
| Icons | lucide-react |
| Type | Inter Variable for all text; Geist Mono for DOIs, IDs and code. No serif, no italics. |

## Generative UI: how it works

The assistant does not answer in plain text alone. The model calls typed tools, and each tool's
result has its own component:

```
user prompt
  -> Worker: streamText({ tools: { searchPapers, checkClaim, verifyCitations,
                                    verifyConference, similarityScan, chartData } })
  -> streamed UIMessage parts: text | reasoning | tool-<name> (input -> output)
  -> client: parts.map(part => registry[part.type](part))
       tool-searchPapers     -> <PaperResults/>     paper cards with save and cite actions
       tool-checkClaim       -> <ClaimMeter/>       supporting / mixed / contrasting evidence
       tool-verifyCitations  -> <CitationAudit/>    each reference resolved, retracted or missing
       tool-verifyConference -> <ConferenceVerdict/> Verified / Caution / High-Risk with 11 checks
       tool-similarityScan   -> <SimilarityReport/> overlap ring and matched passages
       tool-chartData        -> <EvidenceChart/>    a chart drawn from the papers' data
```

The preview runs the same renderer from scripted parts, so connecting it to the live model replaces
the script, not the components.

## Rust, where it earns its place

The Rust toolchain is not installed on this machine yet. Rust (compiled to WASM and run inside the
Worker) is proposed for one job only, **document fingerprinting for the plagiarism check**:
winnowing over k-gram hashes plus MinHash/LSH for candidate retrieval. It is CPU-bound and runs on
every upload, so it gains from WASM speed and Workers CPU limits. Everything else stays TypeScript.
Until then, a TypeScript version of the same algorithm runs.

## Scholarly data sources (all free or open)

OpenAlex (works, authors, venues, citations) · Crossref (DOIs, Retraction Watch data,
`update-to` for retractions) · Semantic Scholar (citation contexts, embeddings) · CORE (open-access
full text, the plagiarism corpus) · arXiv · Unpaywall (open PDFs) · ORCID · ROR · UGC-CARE
(India) · the existing SCVS blacklist and whitelist in Supabase.

## Quality gate (before any push)

1. `pnpm typecheck`: the app, the Worker and the config together
2. `pnpm build`: must finish without errors
3. Manual check in the browser preview

Nothing is committed or pushed without your approval.
