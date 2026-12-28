/**
 * The acceptance letter as A4 pages, drawn at 794 × 1123 px (A4 at 96 dpi)
 * and scaled to fit. A new layout, not the old letterhead:
 *  Page 1  letterhead band, the letter on the left, a "Paper" credentials
 *          column on the right, what to do next, two chairs' signatures,
 *          then the seal and a verification QR in the foot.
 *  Page 2  (in-person and hybrid, or always for the dossier) the visa
 *          invitation addressed to the visa officer, passport details the
 *          author fills in when downloading, the clauses, and the technical
 *          annexure as a checklist.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import { encodeQr } from "@/components/hairline/live-qr-encode";
import { cn } from "@/lib/utils";
import { LETTER_PAGE, LETTER_FONT, LETTER_DELIVERY, LETTER_JOINING_ONLINE, LETTER_FOOTER, LETTER_ACCEPTANCE_NOT_REGISTRATION, letterVerificationUrl } from "@/lib/acceptance-letter-layout";
import type { Conference } from "../conferences";
import { dateRange } from "../conferences";
import { accentHex, fill, pagesFor, REGIMES, type Chair, type Delivery, type Letter, type SealPreset } from "./model";

const W = LETTER_PAGE.width;
const H = LETTER_PAGE.height;
const FONT = LETTER_FONT;
const SEAL: Record<SealPreset, string> = { gold: "#a8792a", ink: "#2a2620", maroon: "#7a2e2e" };
const DELIVERY = LETTER_DELIVERY;

export type Sample = { author: string; authors: string[]; title: string; track: string; number: string; delivery: Delivery; issued: string; registered?: boolean };

export function sampleFor(c: Conference | null, delivery: Delivery): Sample {
  return {
    author: "P. Iyer",
    authors: ["P. Iyer (presenting)", "R. Nair", "K. Bose"],
    title: "Adaptive, explainable mitigation of web attacks on e-commerce sites",
    track: "Security and trustworthy AI",
    number: `SV-${c?.short.replace(/\s+/g, "-") ?? "CONF"}-0412`,
    delivery,
    issued: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/**
 * Scales an A4 page to its container's width (16 Dec 2026: grows instead of cropping, and opens full size).
 * The page is never cut off: if the text runs past one A4 sheet, the page grows and a dashed line marks where A4
 * ends, so the organizer knows to shorten it. Tap (or Full size) opens the page full screen, readable on a phone,
 * scrollable and pinch-zoomable.
 */
export function A4({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.5);
  const [h, setH] = useState<number>(H);
  const [full, setFull] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    const page = inner.current;
    if (!el || !page) return;
    const fit = () => {
      setK(el.getBoundingClientRect().width / W);
      setH(Math.max(H, page.offsetHeight));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    ro.observe(page);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [full]);
  const over = h > H + 2;
  return (
    <div className="relative">
      <div
        ref={ref}
        role="button"
        tabIndex={0}
        aria-label={`${label}. Open full size`}
        onClick={() => setFull(true)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setFull(true))}
        className="group relative w-full cursor-zoom-in overflow-hidden rounded-md bg-white shadow-[0_1px_2px_rgba(0,0,0,.06),0_12px_32px_-12px_rgba(0,0,0,.25)] ring-1 ring-black/5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        style={{ height: h * k }}
      >
        <div ref={inner} className="absolute left-0 top-0 origin-top-left" style={{ width: W, minHeight: H, transform: `scale(${k})` }}>
          {children}
        </div>
        {over && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-bad/60" style={{ top: H * k }}>
            <span className="absolute right-1 top-0 -translate-y-[calc(100%+2px)] rounded bg-bad px-1 py-px text-[9px] font-semibold text-white">A4 ends here: shorten the text</span>
          </div>
        )}
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2 py-1 text-[11px] font-medium text-paper opacity-90 transition-opacity lg:opacity-0 lg:group-hover:opacity-100">
          <Maximize2 className="size-3" /> Full size
        </span>
      </div>
      {full &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[80] flex flex-col bg-ink/85 backdrop-blur-sm">
            <div className="flex items-center gap-2 px-3 py-2 text-paper">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{label}</span>
              <button type="button" onClick={() => setFull(false)} className="tap relative grid size-9 place-items-center rounded-full bg-paper/15 hover:bg-paper/25" aria-label="Close full size">
                <X className="size-4" />
              </button>
            </div>
            {/* Real width on a phone (scroll sideways, pinch to zoom); fits the screen on a desktop. */}
            <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-3 pb-6" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
              <div className="mx-auto overflow-hidden rounded-md bg-white shadow-2xl" style={{ width: W * fullK(), height: h * fullK() }}>
                <div className="origin-top-left" style={{ width: W, minHeight: H, transform: `scale(${fullK()})` }}>
                  {children}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Full-size scale: readable text on a phone (wider than the screen, so it scrolls), the whole width on a desktop. */
function fullK() {
  if (typeof window === "undefined") return 1;
  const vw = window.innerWidth;
  return vw < 640 ? 0.82 : Math.min(1.15, (vw - 48) / W);
}

export function LetterPages({ l, c, s }: { l: Letter; c: Conference | null; s: Sample }) {
  const pages = pagesFor(l, s.delivery);
  const kind = c?.mode === "online" ? "Virtual Conference" : c?.mode === "hybrid" ? "Hybrid Conference" : "In-person Conference";
  const vars = {
    author_name: s.author,
    paper_title: s.title,
    track: s.track,
    conference_name: c?.name ?? "Your conference",
    conference_date: c ? dateRange(c) : "the conference dates",
    submission_number: s.number,
    venue: s.delivery === "virtual" ? "online" : l.venue,
    session: l.session,
    // As the letter engine fills them (worker/prod acceptanceLetterEngine): the kind of event and how papers were reviewed.
    event_kind: kind,
    event_kind_article: /^[aeiou]/i.test(kind) ? "an" : "a",
    review_process: "peer review",
  };
  return (
    <div className="flex flex-col gap-4">
      <A4 label={`Page 1 of ${pages}: letter of acceptance`}>
        <PageOne l={l} c={c} s={s} vars={vars} pages={pages} />
      </A4>
      {pages === 2 && (
        <A4 label={s.delivery === "virtual" ? "Page 2 of 2: technical annexure" : "Page 2 of 2: visa invitation and technical annexure"}>
          <PageTwo l={l} c={c} s={s} />
        </A4>
      )}
    </div>
  );
}

function Page({ l, children }: { l: Letter; children: ReactNode }) {
  const style: CSSProperties = { fontSize: FONT[l.scale], fontFamily: "Inter, system-ui, sans-serif", color: "#1f1c17", ["--acc" as string]: accentHex(l.accent) };
  return (
    <div className="relative flex flex-col" style={{ ...style, minHeight: H }}>
      <div className="h-[6px] w-full" style={{ background: "var(--acc)" }} />
      {children}
    </div>
  );
}

function Head({ l, c, s, page, pages }: { l: Letter; c: Conference | null; s: Sample; page: number; pages: number }) {
  return (
    <header className="flex items-start gap-5 px-14 pt-9">
      {l.logo ? (
        <img src={l.logo} alt="" className="size-[68px] shrink-0 rounded-lg object-contain" />
      ) : (
        <span className="grid size-[68px] shrink-0 place-items-center rounded-lg text-[20px] font-bold text-white" style={{ background: "var(--acc)" }}>
          {c?.short.split(" ")[0].slice(0, 4) ?? "SV"}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[1.45em] font-semibold leading-tight tracking-[-0.01em]">{c?.name ?? "Your conference"}</p>
        <p className="mt-1 text-[0.85em] text-[#6b655c]">
          {c ? dateRange(c) : "Dates"} · {s.delivery === "virtual" ? "Online" : l.venue}
        </p>
      </div>
      <div className="text-right text-[0.72em] leading-relaxed text-[#6b655c]">
        <p className="font-mono">{s.number}</p>
        <p>Issued {s.issued}</p>
        <p>
          Page {page} of {pages}
        </p>
      </div>
    </header>
  );
}

function PageOne({ l, c, s, vars, pages }: { l: Letter; c: Conference | null; s: Sample; vars: Record<string, string>; pages: number }) {
  const facts: [string, string][] = [
    ["Submission", s.number],
    ["Track", s.track],
    ["Presentation", DELIVERY[s.delivery]],
    ["Slot", l.session],
    ["Proceedings", l.proceedings],
  ];
  return (
    <Page l={l}>
      <Head l={l} c={c} s={s} page={1} pages={pages} />
      <div className="mx-14 mt-6 flex items-center gap-3 border-t border-[#e8e2d6] pt-6">
        <h1 className="text-[2em] font-semibold leading-none tracking-[-0.02em]">Letter of acceptance</h1>
        <span className="rounded-full px-3 py-1 text-[0.75em] font-semibold uppercase tracking-wider text-white" style={{ background: "#2f7a4f" }}>
          Accepted
        </span>
      </div>

      <div className="mx-14 mt-6 grid flex-1 grid-cols-[1fr_210px] gap-8">
        <div className="whitespace-pre-line leading-[1.6]">
          {fill(l.body, vars)}
          {l.directives && (
            <div className="mt-5 rounded-lg border-l-[3px] bg-[#f7f3ea] px-4 py-3 text-[0.9em]" style={{ borderColor: "var(--acc)" }}>
              <p className="mb-1 text-[0.78em] font-semibold uppercase tracking-wider text-[#6b655c]">Before the conference</p>
              {fill(l.directives, vars)}
            </div>
          )}
          {!s.registered && <p className="mt-4 text-[0.88em] text-[#4a453d]">{LETTER_ACCEPTANCE_NOT_REGISTRATION}</p>}
          <p className="mt-4 text-[0.88em] text-[#4a453d]">
            {s.delivery === "virtual" ? LETTER_JOINING_ONLINE : "Venue: " + (l.address || l.venue || "Details supplied by the organizers")}
          </p>
        </div>
        <aside className="self-start rounded-xl border border-[#e8e2d6] bg-[#fbf9f4] p-4">
          <p className="mb-3 text-[0.72em] font-semibold uppercase tracking-wider text-[#6b655c]">Paper</p>
          <p className="mb-3 text-[0.9em] font-semibold leading-snug">{s.title}</p>
          <dl className="flex flex-col gap-2.5 text-[0.78em]">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-[#8a8378]">{k}</dt>
                <dd className={cn("font-medium leading-snug", k === "Submission" && "font-mono")}>{v}</dd>
              </div>
            ))}
            <div>
              <dt className="text-[#8a8378]">Authors</dt>
              {s.authors.map((a) => (
                <dd key={a} className="font-medium leading-snug">
                  {a}
                </dd>
              ))}
            </div>
          </dl>
        </aside>
      </div>

      <Signatures chairs={l.chairs} />
      <Foot l={l} c={c} s={s} />
    </Page>
  );
}

function PageTwo({ l, c, s }: { l: Letter; c: Conference | null; s: Sample }) {
  const virtual = s.delivery === "virtual";
  const clauses = virtual ? [] : l.clauses.filter((x) => x.on);
  const regimes = virtual ? [] : REGIMES.filter((r) => l.regimes.includes(r.id));
  const specs = l.specs.filter((x) => x.on);
  return (
    <Page l={l}>
      <Head l={l} c={c} s={s} page={2} pages={2} />
      <div className="mx-14 mt-6 border-t border-[#e8e2d6] pt-6">
        <h1 className="text-[1.6em] font-semibold leading-none tracking-[-0.02em]">{virtual ? "Technical annexure" : "Invitation for visa purposes"}</h1>
        {!virtual && <p className="mt-4 leading-[1.6]">
          To the visa officer: we confirm that the person named below is invited to present an accepted paper at {c?.name ?? "the conference"}, {c ? dateRange(c) : ""}, at {l.address || l.venue || "the venue announced by the organizers"}. The dates of stay cover the conference and one day either side.
        </p>}
      </div>
      {!virtual && l.passport && (
        <div className="mx-14 mt-5 grid grid-cols-4 overflow-hidden rounded-lg border border-[#e8e2d6] text-[0.78em]">
          {[
            ["Name as in passport", s.author.toUpperCase()],
            ["Nationality", "Filled in by the author"],
            ["Passport number", "Filled in by the author"],
            ["Date of birth", "Filled in by the author"],
          ].map(([k, v], i) => (
            <div key={k} className={cn("p-3", i < 3 && "border-r border-[#e8e2d6]")}>
              <p className="text-[#8a8378]">{k}</p>
              <p className={cn("mt-0.5 font-medium", v.startsWith("Filled") && "text-[#b0a99d]")}>{v}</p>
            </div>
          ))}
        </div>
      )}
      <ol className="mx-14 mt-5 flex flex-col gap-3 text-[0.9em] leading-[1.55]">
        {clauses.map((x, i) => (
          <li key={x.id} className="grid grid-cols-[22px_1fr]">
            <span className="font-semibold" style={{ color: "var(--acc)" }}>
              {i + 1}.
            </span>
            <span>
              <span className="font-semibold">{x.title}.</span> {x.text}
            </span>
          </li>
        ))}
      </ol>
      {regimes.length > 0 && <p className="mx-14 mt-3 text-[0.72em] text-[#6b655c]">Written to meet: {regimes.map((r) => r.label).join(" · ")}.</p>}

      {specs.length > 0 && (
        <div className="mx-14 mt-6">
          <p className="mb-2 text-[0.72em] font-semibold uppercase tracking-wider text-[#6b655c]">Technical annexure</p>
          <div className="grid grid-cols-2 gap-2">
            {specs.map((x) => (
              <div key={x.id} className="flex gap-2.5 rounded-lg border border-[#e8e2d6] p-3 text-[0.8em]">
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-sm text-[10px] text-white" style={{ background: "var(--acc)" }}>
                  ✓
                </span>
                <span>
                  <span className="block font-semibold">{x.label}</span>
                  <span className="text-[#4a453d]">{x.value}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex-1" />
      <Signatures chairs={[l.chairs[0]]} />
      <Foot l={l} c={c} s={s} />
    </Page>
  );
}

function Signatures({ chairs }: { chairs: Chair[] }) {
  return (
    <div className="mx-14 mt-6 flex gap-12">
      {chairs.map((ch) => (
        <div key={ch.title} className="w-56">
          <div className="flex h-14 items-end">
            {ch.sign.image ? (
              <img src={ch.sign.image} alt="" className="max-h-14 max-w-full object-contain" />
            ) : null}
          </div>
          <div className="mt-1 border-t border-[#2a2620] pt-1.5 text-[0.78em] leading-snug">
            <p className="font-semibold">{ch.name || "Name"}</p>
            <p className="text-[#6b655c]">{ch.title}</p>
            <p className="text-[#6b655c]">{ch.org}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Foot({ l, s }: { l: Letter; c?: Conference | null; s: Sample }) {
  const url = letterVerificationUrl(s.number);
  return (
    <footer className="mx-14 mb-9 mt-6 flex items-end gap-5 border-t border-[#e8e2d6] pt-5">
      {/* Only the organizer's uploaded seal is printed (16 Dec 2026). */}
      {l.seal.on && l.seal.image && <img src={l.seal.image} alt="" className="size-[92px] object-contain" />}
      <p className="flex-1 text-[0.68em] leading-relaxed text-[#6b655c]">
        {LETTER_FOOTER}{l.contact ? " Questions: " + l.contact : ""}
      </p>
      {l.qr && (
        <div className="flex flex-col items-center gap-1">
          <QrSvg value={url} size={84} />
          <p className="font-mono text-[0.6em] text-[#6b655c]">Scan to verify</p>
        </div>
      )}
    </footer>
  );
}

/** A round seal drawn in SVG: text runs round the rim, the conference in the middle. */
export function Seal({ preset, top, bottom, centre, size = 96 }: { preset: SealPreset; top: string; bottom: string; centre: string; size?: number }) {
  const col = SEAL[preset];
  const id = `seal-${preset}-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <path id={`${id}-t`} d="M 18 60 A 42 42 0 0 1 102 60" />
        <path id={`${id}-b`} d="M 14 60 A 46 46 0 0 0 106 60" />
      </defs>
      <circle cx="60" cy="60" r="57" fill="none" stroke={col} strokeWidth="2.5" />
      <circle cx="60" cy="60" r="52" fill="none" stroke={col} strokeWidth="0.8" />
      <circle cx="60" cy="60" r="31" fill="none" stroke={col} strokeWidth="0.8" strokeDasharray="2 2.4" />
      <text fill={col} fontSize="8.4" fontWeight="700" letterSpacing="1.6" fontFamily="Inter, sans-serif">
        <textPath href={`#${id}-t`} startOffset="50%" textAnchor="middle">
          {top.toUpperCase().slice(0, 26)}
        </textPath>
      </text>
      <text fill={col} fontSize="6.6" fontWeight="600" letterSpacing="1.2" fontFamily="Inter, sans-serif">
        <textPath href={`#${id}-b`} startOffset="50%" textAnchor="middle">
          {bottom.toUpperCase().slice(0, 32)}
        </textPath>
      </text>
      <text x="60" y="58" textAnchor="middle" fill={col} fontSize="13" fontWeight="800" fontFamily="Inter, sans-serif">
        {centre.split(" ")[0].slice(0, 5)}
      </text>
      <text x="60" y="72" textAnchor="middle" fill={col} fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
        {centre.split(" ")[1] ?? ""}
      </text>
      <text x="20" y="64" textAnchor="middle" fill={col} fontSize="7">
        ★
      </text>
      <text x="100" y="64" textAnchor="middle" fill={col} fontSize="7">
        ★
      </text>
    </svg>
  );
}

/** A static QR for print. */
export function QrSvg({ value, size = 84 }: { value: string; size?: number }) {
  const qr = encodeQr(value, "M");
  if (!qr) return null;
  const n = qr.size;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules[y * n + x]) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" aria-label="Verification code">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#1f1c17" />
    </svg>
  );
}
