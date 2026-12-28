/**
 * The acceptance letter studio (Dec 2026). Replaces the old letterhead form.
 * Left: every setting in a Base UI Accordion, one open at a time, each
 * header saying what is set. Right: the letter itself, live, as A4 pages.
 * "Preview as" switches the author's mode, so you see the routing work:
 * an online talk gets one page; in person and hybrid add the visa page.
 * On a phone, Edit and Preview are two tabs of one screen.
 *
 * With Demo data off the studio opens the conference's saved letter
 * (edition settings.acceptance_letter; production's GET/POST
 * acceptance-letter), previews it with a real accepted paper when there is
 * one, renders production's own PDF from the unsaved settings
 * (acceptance-letter/sample) and saves through production's route.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useOrgApi, useRealMode, useRealSlug } from "@/app/real/organizer";
import { authorOf, useRealAbstracts } from "@/app/real/abstracts";
import { useTokenGetter } from "@/app/api";
import { fromProd, toProd } from "./prod";
import { Accordion } from "@base-ui/react/accordion";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, FileText, ImageUp, Languages, PenLine, Plane, QrCode, RotateCcw, Stamp, Type, Upload, X } from "lucide-react";
import { Checkbox } from "@/components/hairline/checkbox";
import { Input } from "@/components/hairline/input";
import { RadioGroup } from "@/components/hairline/radio-group";
import { SignaturePad } from "@/components/hairline/signature-pad";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Seg } from "@/widgets/kit";
import { useCurrentConference } from "../conferences";
import { AsyncButton, wait } from "../kit";
import { LetterPages, sampleFor } from "./LetterPdf";
import { ColorPicker } from "@/components/hairline/color-picker";
import { conferenceTileColor, useLogoColor } from "./accent-suggest";
import { accentHex, DEFAULT_ACCENT, FIELDS, pagesFor, readImage, REGIMES, resetLetter, saveLetter, useLetter, type Chair, type Delivery, type Letter } from "./model";


/** Letter-friendly accents: the PDF's gold, amber, ink, navy, green, maroon, olive. Any other colour is one tap away. */
const ACCENT_SWATCHES = ["#B48C32", "#B5741F", "#24211C", "#23406E", "#2F7A4F", "#7A2E2E", "#4F6800"] as const;

export function LetterStudio() {
  const c = useCurrentConference();
  const real = useRealMode();
  const slug = useRealSlug();
  const api = useOrgApi();
  const token = useTokenGetter();
  // Real letters live in their own slot, so a browser draft of the sample never mixes with the saved one.
  const conf = real ? `real:${slug ?? "none"}` : (c?.id ?? "none");
  const [l, set] = useLetter(conf);
  const [as, setAs] = useState<Delivery>(c?.mode === "online" ? "virtual" : c?.mode === "hybrid" ? "hybrid" : "in-person");
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const pages = pagesFor(l, as);
  const stored = useQuery({
    queryKey: ["org-letter", slug],
    enabled: Boolean(real && slug),
    queryFn: () => api<{ edition: { settings?: { acceptance_letter?: Record<string, unknown> } | null } }>(`/real/organizer/${slug}/settings`),
  });
  const saved = stored.data?.edition.settings?.acceptance_letter ?? null;
  // True once the saved letter is in the editor (real), so the accent preset reads its logo, not the default's.
  const [loaded, setLoaded] = useState(!real);
  useEffect(() => {
    if (real && stored.data) {
      set(fromProd(saved, c));
      setLoaded(true);
    }
  }, [real, stored.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // The conference's own colours, offered first (16 Dec 2026): the logo's main colour and its switcher colour.
  const logo = useLogoColor(l.logo);
  const logoColor = logo.color;
  const tileColor = conferenceTileColor(c?.tone);
  // The brand colour the organizer set in Conference settings → Basics comes first.
  const brandRaw = (stored.data?.edition as { settings?: { brand_color?: unknown } } | undefined)?.settings?.brand_color;
  const brandColor = typeof brandRaw === "string" && /^#[0-9a-f]{6}$/i.test(brandRaw) ? brandRaw.toUpperCase() : null;
  const suggested = brandColor ?? logoColor ?? tileColor;
  // No accent saved yet: start from the conference's colour. It shows as an unsaved change, so Save keeps it and
  // the PDF matches; the organizer can pick anything else.
  const presetDone = useRef(false);
  useEffect(() => {
    if (presetDone.current || !loaded || !logo.done || !suggested) return;
    presetDone.current = true;
    const hasSaved = real ? Boolean(saved && typeof saved.accent_color === "string" && saved.accent_color) : l.accent !== DEFAULT_ACCENT;
    if (!hasSaved) set({ accent: suggested });
  }, [suggested, logo.done, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  // The preview reads a real accepted paper when there is one.
  const R = useRealAbstracts();
  const first = R.subs.find((x) => x.decision_status === "accepted");
  const base = sampleFor(c, as);
  const who = real
    ? first
      ? { ...base, author: authorOf(first)?.name ?? "Author", authors: [...(first.authors ?? [])].sort((a, b) => (a.author_order ?? 0) - (b.author_order ?? 0)).map((a, i) => (i === 0 ? `${a.name} (presenting)` : a.name)), title: first.title, track: first.track?.name ?? "", number: first.submission_number }
      : { ...base, author: "Author's name", authors: ["Author's name (presenting)"], title: "The accepted paper's title", track: "Its track", number: `${c?.short ?? "CONF"} reference` }
    : base;
  const realPdf = async () => {
    const w = window.open("", "_blank");
    try {
      const t = await token();
      const res = await fetch(`/api/conferences/organizer/${slug}/acceptance-letter/sample`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ settings: toProd(l), format: pagesFor(l, as) === 2 ? "two_page_dossier" : "single_page_compact", ...(first ? { reference: first.submission_number } : {}) }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The server answered ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      if (w) w.location.href = url;
    } catch (e) {
      w?.close();
      toast.error("No PDF", { description: e instanceof Error ? e.message : undefined });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <p className="text-[13px] font-semibold text-ink">Acceptance letter for {c?.short ?? "this conference"}</p>
          <p className="text-xs text-ink-3">{real ? (first ? `Every accepted author downloads their own, filled in. Shown with ${first.submission_number}.` : "Every accepted author downloads their own, filled in. No paper is accepted yet, so the fields show their names.") : "Every accepted author downloads their own, filled in. Sample author shown."}</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (real) {
              set(fromProd(saved, c));
              toast.success("Back to the saved letter");
              return;
            }
            resetLetter(conf);
            toast.success("Letter reset to the defaults");
          }}
        >
          <RotateCcw /> {real ? "Undo changes" : "Reset"}
        </Button>
        {real && slug && (
          <Button size="sm" variant="outline" onClick={() => void realPdf()}>
            <FileText /> Author's PDF
          </Button>
        )}
        <AsyncButton
          disabled={real && !slug}
          run={async () => {
            if (real) {
              await api(`/conferences/organizer/${slug}/acceptance-letter`, { method: "POST", body: JSON.stringify({ settings: toProd(l) }) });
              void stored.refetch();
              toast.success("Letter saved", { description: "Every accepted author's download uses it from now on." });
              return;
            }
            await wait(600);
            if (!saveLetter(conf)) throw new Error("too large");
            toast.success("Letter saved", { description: "Kept in this browser for this conference. Sample." });
          }}
          labels={{ idle: "Save letter", pending: "Saving", success: "Saved", error: "Images too large" }}
        />
      </div>

      <div className="lg:hidden">
        <Seg
          value={pane}
          onChange={setPane}
          options={[
            { value: "edit", label: "Edit" },
            { value: "preview", label: `Preview · ${pages} ${pages === 1 ? "page" : "pages"}` },
          ]}
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <div className={cn(pane === "preview" && "hidden lg:block")}>
          <Editor l={l} set={set} as={as} suggest={{ brand: brandColor, logo: logoColor, tile: tileColor }} />
        </div>
        <aside className={cn("flex flex-col gap-3 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-y-auto lg:pb-4", pane === "edit" && "hidden lg:flex")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-3">Preview as</span>
            <Seg
              value={as}
              onChange={setAs}
              options={[
                { value: "virtual", label: "Online" },
                { value: "in-person", label: "In person" },
                { value: "hybrid", label: "Hybrid" },
              ]}
            />
            <motion.span key={pages} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="ml-auto rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-2">
              {pages} {pages === 1 ? "page" : "pages"}
            </motion.span>
          </div>
          <LetterPages l={l} c={c} s={who} />
        </aside>
      </div>
    </div>
  );
}

type SetFn = (patch: Partial<Letter> | ((l: Letter) => Partial<Letter>)) => void;

function Editor({ l, set, as, suggest }: { l: Letter; set: SetFn; as: Delivery; suggest?: { brand?: string | null; logo: string | null; tile: string | null } }) {
  const FORMAT = { auto: "Choose by mode", single: "Single page (online)", dossier: "Two-page dossier" };
  const signed = l.chairs.filter((ch) => ch.sign.image || ch.sign.typed).length;
  return (
    <Accordion.Root defaultValue={["format"]} className="flex flex-col gap-2">
      <Section value="format" icon={<FileText />} title="Format and pages" summary={`${FORMAT[l.format]} · ${l.scale}`}>
        <RadioGroup
          label="Format"
          variant="cards"
          value={l.format}
          onValueChange={(v) => set({ format: v as Letter["format"] })}
          options={[
            { value: "auto", label: "Choose by mode", description: "Online talks get one page; in person and hybrid add the visa page." },
            { value: "single", label: "Single page (online)", description: "Online acceptance and credentials on one page; in-person and hybrid still include visa details." },
            { value: "dossier", label: "Two-page dossier", description: "Always add page 2: visa invitation and annexure." },
          ]}
        />
        <RadioGroup
          label="Text size"
          variant="cards"
          orientation="horizontal"
          value={l.scale}
          onValueChange={(v) => set({ scale: v as Letter["scale"] })}
          options={[
            { value: "large", label: "Large", description: "Fills the page; easiest to read" },
            { value: "standard", label: "Standard", description: "Balanced margins" },
            { value: "compact", label: "Compact", description: "For 5+ authors or long titles" },
          ]}
        />
        {/* The letter's accent (16 Dec 2026): any colour, saved with the letter and used by the PDF authors download
            (headings, rules, the title box and notes). The uploaded seal and signatures are images and keep their own colours. */}
        <ColorPicker
          label="Accent colour"
          hint="Headings, rules and boxes on the letter. Your seal and signatures keep their own colours."
          value={accentHex(l.accent)}
          onValueChange={(v) => v && set({ accent: accentHex(v) })}
          format="hex"
          swatches={[...new Set([suggest?.brand, suggest?.logo, suggest?.tile, ...ACCENT_SWATCHES].filter((x): x is string => Boolean(x)))]}
        />
        {(suggest?.brand || suggest?.logo || suggest?.tile) && (
          <div className="-mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-3">Suggested:</span>
            {[
              suggest?.brand && { color: suggest.brand, label: "Conference brand" },
              suggest?.logo && suggest.logo !== suggest?.brand && { color: suggest.logo, label: "From your logo" },
              suggest?.tile && suggest.tile !== suggest?.logo && suggest.tile !== suggest?.brand && { color: suggest.tile, label: "Switcher colour" },
            ]
              .filter((x): x is { color: string; label: string } => Boolean(x))
              .map((x) => (
                <button
                  key={x.label}
                  type="button"
                  onClick={() => set({ accent: x.color })}
                  aria-pressed={accentHex(l.accent) === x.color}
                  className={cn("tap relative inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition-colors", accentHex(l.accent) === x.color ? "border-ink bg-sunken text-ink" : "border-line text-ink-2 hover:bg-sunken/60")}
                >
                  <span className="size-3 rounded-full ring-1 ring-black/10" style={{ background: x.color }} /> {x.label}
                </button>
              ))}
          </div>
        )}
      </Section>

      <Section value="head" icon={<ImageUp />} title="Letterhead and venue" summary={l.logo ? "Your logo" : "Default crest"}>
        <ImagePick label="Logo" hint="Square, transparent PNG works best." value={l.logo} onChange={(logo) => set({ logo })} />
        <Input label="Venue line" hint="Printed in the header" value={l.venue} onValueChange={(venue) => set({ venue })} />
        <Input label="Venue address" hint="For in-person letters and the visa page" value={l.address} onValueChange={(address) => set({ address })} />
        <Input label="Session format" value={l.session} onValueChange={(session) => set({ session })} />
        <Input label="Proceedings line" value={l.proceedings} onValueChange={(proceedings) => set({ proceedings })} />
      </Section>

      <Section value="text" icon={<Languages />} title="Letter text" summary={`${l.body.split(/\s+/).length} words`}>
        <MergeText label="Body" value={l.body} onChange={(body) => set({ body })} />
        <Textarea label="Before the conference (optional)" hint="Shown in a box under the letter" value={l.directives} onValueChange={(directives) => set({ directives })} minRows={2} />
        <Input label="Questions go to" value={l.contact} onValueChange={(contact) => set({ contact })} />
      </Section>

      <Section value="visa" icon={<Plane />} title="Visa page" summary={pagesFor(l, as) === 2 ? `${l.clauses.filter((x) => x.on).length} clauses · on page 2` : "Not on this author's letter"}>
        <p className="text-xs text-ink-3">In-person and hybrid presentations always include the visa invitation. Online authors only get a second technical annexure when a dossier is selected.</p>
        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-2">Written to meet</p>
          <div className="flex flex-wrap gap-1.5">
            {REGIMES.map((r) => {
              const on = l.regimes.includes(r.id);
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => set((x) => ({ regimes: on ? x.regimes.filter((i) => i !== r.id) : [...x.regimes, r.id] }))} className={cn("h-7 rounded-full border px-2.5 text-xs transition-colors", on ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken")}>
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>
        <Checkbox checked={l.passport} onCheckedChange={(passport) => set({ passport })} label="Ask for passport details" description="Name as in passport, nationality, number, date of birth: the author types them when they download. Never stored." />
        {l.clauses.map((cl, i) => (
          <div key={cl.id} className="rounded-xl border border-line bg-paper p-3">
            <Checkbox checked={cl.on} onCheckedChange={(on) => set((x) => ({ clauses: x.clauses.map((y, j) => (j === i ? { ...y, on } : y)) }))} label={cl.title} />
            <AnimatePresence initial={false}>
              {cl.on && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <Textarea className="mt-2" aria-label={cl.title} value={cl.text} onValueChange={(text) => set((x) => ({ clauses: x.clauses.map((y, j) => (j === i ? { ...y, text } : y)) }))} minRows={2} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
        <p className="text-[11px] font-medium text-ink-2">Technical annexure</p>
        {l.specs.map((sp, i) => (
          <div key={sp.id} className="flex items-start gap-2">
            <Checkbox size="sm" checked={sp.on} onCheckedChange={(on) => set((x) => ({ specs: x.specs.map((y, j) => (j === i ? { ...y, on } : y)) }))} aria-label={sp.label} className="mt-2" />
            <Input className="flex-1" label={sp.label} value={sp.value} onValueChange={(value) => set((x) => ({ specs: x.specs.map((y, j) => (j === i ? { ...y, value } : y)) }))} disabled={!sp.on} />
          </div>
        ))}
      </Section>

      {l.chairs.map((ch, i) => (
        <Section key={i} value={`chair-${i}`} icon={<PenLine />} title={i === 0 ? "General chair signature" : "Programme chair signature"} summary={ch.sign.image || ch.sign.typed ? `${ch.name} · signed` : "Not signed"}>
          <ChairEditor ch={ch} onChange={(next) => set((x) => ({ chairs: x.chairs.map((y, j) => (j === i ? next : y)) as [Chair, Chair] }))} />
        </Section>
      ))}

      <Section value="seal" icon={<Stamp />} title="Seal and verification" summary={`${l.seal.on ? "Seal" : "No seal"} · ${l.qr ? "QR" : "no QR"} · ${signed}/2 signed`}>
        {/* Only a seal the organizer uploads is printed (16 Dec 2026): no built-in seal. */}
        <ImagePick
          label="Official seal"
          hint="Your organization's seal: a round PNG with a transparent background. Leave empty for no seal."
          value={l.seal.image}
          onChange={(image) => set((x) => ({ seal: { ...x.seal, image, on: Boolean(image) } }))}
        />
        <label className="flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-ink">
          <span>
            <span className="flex items-center gap-1.5">
              <QrCode className="size-4 text-ink-3" /> Verification QR
            </span>
            <span className="block text-xs text-ink-3">Anyone, an embassy included, can scan it to see the letter is real.</span>
          </span>
          <Switch checked={l.qr} onCheckedChange={(qr) => set({ qr })} />
        </label>
      </Section>
    </Accordion.Root>
  );
}

function Section({ value, icon, title, summary, children }: { value: string; icon: ReactNode; title: string; summary: string; children: ReactNode }) {
  return (
    <Accordion.Item value={value} className="overflow-hidden rounded-xl border border-line bg-surface data-[open]:shadow-card">
      <Accordion.Header>
        <Accordion.Trigger className="group flex w-full items-center gap-3 px-3.5 py-3 text-left outline-none focus-visible:bg-sunken/60">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-4 group-data-[panel-open]:bg-ink group-data-[panel-open]:text-paper">{icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-ink">{title}</span>
            <span className="block truncate text-xs text-ink-3">{summary}</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-data-[panel-open]:rotate-180" />
        </Accordion.Trigger>
      </Accordion.Header>
      <Accordion.Panel className="h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] data-[ending-style]:h-0 data-[starting-style]:h-0">
        <div className="flex flex-col gap-4 border-t border-line px-3.5 pb-4 pt-3.5">{children}</div>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

/** Body text with {{fields}}: tap a chip to insert it where the cursor is. */
function MergeText({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const insert = (f: string) => {
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    const tag = `{{${f}}}`;
    onChange(value.slice(0, at) + tag + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + tag.length, at + tag.length);
    });
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {FIELDS.map((f) => (
          <button key={f} type="button" onClick={() => insert(f)} className="h-6 rounded-md border border-line bg-paper px-1.5 font-mono text-[10.5px] text-ink-2 transition-colors hover:border-ink hover:text-ink">
            + {f}
          </button>
        ))}
      </div>
      <Textarea ref={ref} label={label} value={value} onValueChange={onChange} minRows={8} maxRows={18} />
    </div>
  );
}

function ImagePick({ label, hint, value, onChange }: { label: string; hint: string; value?: string; onChange: (v?: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong bg-paper p-3">
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-sunken">{value ? <img src={value} alt="" className="size-full object-contain" /> : <ImageUp className="size-5 text-ink-3" />}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">{label}</p>
        <p className="text-xs text-ink-3">{hint}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onChange(await readImage(f));
          e.target.value = "";
        }}
      />
      <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
        <Upload /> {value ? "Change" : "Upload"}
      </Button>
      {value && (
        <Button size="icon-sm" variant="ghost" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange(undefined)}>
          <X />
        </Button>
      )}
    </div>
  );
}

/** A chair's name, title and signature: draw it, upload a PNG of it, or type it. */
function ChairEditor({ ch, onChange }: { ch: Chair; onChange: (c: Chair) => void }) {
  const set = (p: Partial<Chair>) => onChange({ ...ch, ...p });
  const sign = (p: Partial<Chair["sign"]>) => onChange({ ...ch, sign: { ...ch.sign, ...p } });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Full name" value={ch.name} onValueChange={(name) => set({ name })} />
        <Input label="Title" value={ch.title} onValueChange={(title) => set({ title })} />
      </div>
      <Input label="Institution" value={ch.org} onValueChange={(org) => set({ org })} />
      <div className="flex flex-col gap-2">
        <Seg
          value={ch.sign.mode}
          onChange={(mode) => sign({ mode })}
          options={[
            { value: "draw", label: <span className="flex items-center gap-1.5"><PenLine className="size-3.5" /> Draw</span> },
            { value: "upload", label: <span className="flex items-center gap-1.5"><Upload className="size-3.5" /> Upload</span> },
            { value: "type", label: <span className="flex items-center gap-1.5"><Type className="size-3.5" /> None</span> },
          ]}
        />
        {ch.sign.mode === "draw" && <SignaturePad name={ch.name} label="Sign here" onSign={(r) => sign({ image: r.dataUrl, typed: r.typed })} onClear={() => sign({ image: undefined })} />}
        {ch.sign.mode === "upload" && <ImagePick label="Signature image" hint="PNG on a transparent or white background" value={ch.sign.image} onChange={(image) => sign({ image, typed: undefined })} />}
        {ch.sign.mode === "type" && (
          <p className="rounded-lg bg-paper px-3 py-2 text-xs text-ink-2">No signature yet: the letter prints a line above the name. Draw or upload a signature to sign it.</p>
        )}
      </div>
    </>
  );
}
