/**
 * Academic CV (/research/cv): a CV maker for academics. Production's resume
 * maker taught the shape (one master profile, a tailored resume per role,
 * templates, a fit check, PDF and Word, a share link that counts its views);
 * this is designed fresh around what only ScholarVault has: lines that anyone
 * can check.
 *
 *   versions   one CV per purpose: faculty application, industry role, grant
 *              bio, UGC CAS. Each starts from your master record with the
 *              right template, sections and summary; changing a version never
 *              changes the master.
 *   content    the summary, section order (drag), what goes in, and the
 *              master record itself (teaching, grants, skills, languages).
 *   design     four templates, accent, font, size, density, citation style,
 *              check links and DOIs.
 *   check      what a committee or a recruiter will notice, and a match
 *              against a job or call you paste in.
 *   share      a public link with an expiry and a QR code. Each opening is
 *              counted and lands in your inbox.
 *   pages      real A4 pages, laid out by measuring. On a phone: a small
 *              thumbnail; tap to read every page full screen.
 *   out        PDF (exactly these pages), Word, LaTeX, BibTeX, plain text,
 *              and a backup of everything.
 */
import { publicProfile, useProfileSettings } from "@/app/profile/settings";
import { useEffect, useMemo, useRef, useState } from "react";
import { takeHandoff } from "@/chat/handoff";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronRight, ArrowLeft, FileUp, UserRound,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileDown,
  FileText,
  FileType2,
  Link2,
  Mail,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { EmptyState } from "@/components/hairline/empty-state";
import { LiveQR } from "@/components/hairline/live-qr";
import { RelativeTime } from "@/components/hairline/relative-time";
import { SortableList } from "@/components/hairline/sortable-list";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { toast } from "@/components/hairline/toast-stack";
import { Checkbox } from "@/components/hairline/checkbox";
import { ColorPicker } from "@/components/hairline/color-picker";
import { DatePicker } from "@/components/hairline/date-picker";
import { InlineEdit } from "@/components/hairline/inline-edit";
import { Input as HInput } from "@/components/hairline/input";
import { RadioGroup } from "@/components/hairline/radio-group";
import { Select as HSelect } from "@/components/hairline/select";
import { Slider } from "@/components/hairline/slider";
import { Textarea as HTextarea } from "@/components/hairline/textarea";
import { RichText } from "@/components/doc/rich-text";
import { plainToRich, richPlain } from "@/lib/rich";
import { PagedPreview, type PagedHandle } from "@/components/doc/paged";
import { Card, Field, Seg } from "@/components/doc/bits";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { DialogClose, Dialog, DialogPopup, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useMyCertificates } from "@/app/api";
import { useViewer } from "@/app/conference/viewer";
import { systemNote, useFlow } from "@/app/flow/store";
import { orcidOk, useProfile } from "@/app/profile/profile";
import { Ring } from "@/widgets/kit";
import {
  ACCENTS,
  buildItems,
  createVersion,
  cvState,
  cvText,
  cvUrl,
  duplicateVersion,
  importBackup,
  keywords,
  PURPOSE,
  removeVersion,
  resetCv,
  clearMyCv,
  restoreVersion,
  runChecks,
  SECTION,
  setActive,
  shareExpired,
  shareOn,
  shareSet,
  updateLook,
  updateMaster,
  updateVersion,
  useCv, useCvOwner, legacyCvExists, recoverLegacyCv,
  type Check as CheckRow,
  type Entry,
  type Item, type Master,
  type Purpose,
  type SectionKey,
  type Template,
  type Version,
} from "@/app/cv/cv";
import { validateCvBackup } from "@/app/cv/backup-validation";
import { GuidedCv, DraftReview, AIStart } from "@/app/cv/GuidedCv";
import { Intake, Picture, useLibrary } from "@/app/cv/Studio";
import { cvBlocks, cvSetup, FONT } from "@/app/cv/CvDocument";
import { AdvancedDesign } from "@/app/cv/AdvancedDesign";
import { isCustomSection,sectionTitle,sectionContent } from "@/app/cv/cv";
import { cvBackup, cvBibtex, cvDocx, cvWordFile, cvLatex, cvTxt } from "@/app/cv/cv-export";

type Tab = "content" | "design" | "check" | "share";
const TABS: { id: Tab; label: string }[] = [
  { id: "content", label: "Content" },
  { id: "design", label: "Design" },
  { id: "check", label: "Check" },
  { id: "share", label: "Share" },
];

export function AcademicCV() {
  const [demo] = useDemo();
  const viewer = useViewer();
  const flow = useFlow();
  // What the public sees: fields set to organizers-only or only-you are left out (profile settings, 17 Dec 2026).
  const vis = useProfileSettings();
  const ownProfile = useProfile();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profile = useMemo(() => publicProfile(ownProfile, vis.seen), [ownProfile, vis.settings]);
  const cv = useCv();
  const owner = useCvOwner();
  const preview = useRef<HTMLElement>(null);
  const showPreview=()=>preview.current?.scrollIntoView({behavior:"smooth",block:"start"});
  // Demo off: your real certificates fill talks, reviewing and awards (records.ts holds them); re-read when they arrive.
  const realCerts = useMyCertificates();
  const tools=useRef<HTMLDivElement>(null);
  const showShare=()=>{
    setTab("share");
    requestAnimationFrame(()=>tools.current?.scrollIntoView({block:"nearest"}));
  };
  const [tab, setTab] = useState<Tab>("content");
  const [draft,setDraft]=useState<{owner:string;text:string}|null>(null);
  useEffect(() => { if (!owner) return; const h=takeHandoff("cv",owner); if(h?.text)setDraft({owner,text:h.text}); },[owner]);
  const [handle, setHandle] = useState<PagedHandle | null>(null);
  // The three CVs a new install starts with are a design reference, not yours.
  // With the sample switch off they do not count, so the first CV is yours to make.
  const SEEDED = new Set(["v-faculty", "v-industry", "v-cas"]);
  const found = cv.versions.find((x) => x.id === cv.active) ?? cv.versions[0];
  const v = demo || (found && !SEEDED.has(found.id)) ? found : undefined;
  const email = viewer.email || (demo ? "shyam@example.edu" : "");

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const library = useLibrary(owner);
  const backupFile = useRef<HTMLInputElement>(null);
  const portrait = v && library.photos[v.id];
  const baseItems = useMemo(() => buildItems(cv.master, profile, email, demo), [cv.master, profile, email, demo, flow, realCerts.data]);
  const items = useMemo(() => [...baseItems.filter(e=>e.title.trim() && (e.from==="You" || !v?.sourceIds || v.sourceIds.includes(e.id))),...library.entries.filter(e=>v?.libraryIds?.includes(e.id))], [baseItems,library.entries,v?.libraryIds,v?.sourceIds]);
  const blocks = useMemo(() => (v ? cvBlocks(v, items, profile, email,portrait,cv.master.personal) : []), [v, items, profile, email,portrait,cv.master.personal]);
  const checks = useMemo(() => (v ? runChecks(v, items, {...profile,printName:cv.master.personal?.name??profile.printName,orcid:cv.master.personal?.orcid??profile.orcid,institution:cv.master.personal?.institution??profile.institution}, cv.master.personal?.email??email, handle?.pageCount ?? 1, orcidOk) : []), [v, items, profile, email, handle?.pageCount,cv.master.personal]);

  const review = draft?.owner===owner && draft ? <DraftReview text={draft.text} onCancel={()=>setDraft(null)} onApply={(summary,entries)=>{const target=v??createVersion("faculty","Academic CV");updateMaster({entries:[...(cv.master.entries??[]),...entries]});updateVersion(target.id,{summary:plainToRich(summary),order:[...new Set([...target.order,...entries.map(e=>e.section)])]});setDraft(null);}}/> : null;
  if (!owner) return <Card title="Academic CV"><p>Sign in to access your private CV.</p></Card>;
  if (!v)
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
        <EmptyState scene="inbox" title="Your academic CV" description="One master record, a CV for each purpose, and lines anyone can check. Your papers, talks, reviewing and awards from ScholarVault fill it in." />
        {review}
        <CreateCvLaunchpad owner={owner} library={library} items={items} sources={baseItems}/>

        {!demo && legacyCvExists() && <Button size="sm" variant="ghost" onClick={()=>{if(window.confirm("This old device-local CV may belong to another account. Recover only if it is yours. Import it into your private account?") && recoverLegacyCv()){library.recoverLegacy(email);toast.success("Local CV recovered");}}}>Recover an earlier local CV</Button>}
        <Button size="sm" variant="ghost" onClick={()=>backupFile.current?.click()}><Upload/>Restore a backup</Button>
        <BackupInput file={backupFile} library={library}/>
      </div>
    );

  const ctx = { v, items, profile, email, portrait, personal:cv.master.personal };
  const pdf = () => {
    handle?.print();
    toast.info("Choose “Save as PDF” in the print window", { description: "It saves exactly the pages you see." });
  };
  const word = () => {
    cvDocx(ctx);
    toast.success("Word file saved", { description: "Opens in Word, Google Docs and LibreOffice." });
  };
  const passed = checks.filter((c) => c.ok).length;
  const title = `${profile.printName || "Your"} · ${v.name}`;

  return (
    <div className="sv-cv-editor flex flex-col gap-4">
      <Versions active={v.id} library={library} />
      {review}

      <div className="grid gap-4 xl:grid-cols-[minmax(245px,0.8fr)_minmax(300px,1.4fr)] 2xl:grid-cols-[minmax(235px,0.75fr)_minmax(300px,1.3fr)_minmax(240px,0.8fr)]">
        <div className="order-1 min-w-0"><GuidedCv key={owner+v.id} master={cv.master} v={v} sources={baseItems} preview={showPreview} picture={<Picture store={library} v={v}/>}/></div>
        {/* Preview first on a phone: what you're making, then how. */}
        <section ref={preview} className="order-2 min-w-0 scroll-mt-4">
          <div className="rounded-2xl border border-line bg-sunken/60 p-3 shadow-card sm:p-5 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
            <div className="mb-3 flex flex-wrap items-center gap-2 max-sm:hidden">
              <Button size="sm" onClick={pdf}>
                <FileDown /> Download PDF
              </Button>
              <Button size="sm" variant="outline" onClick={word}>
                <FileType2 /> Word
              </Button>
              <ExportMenu library={library} ctx={ctx} />
              <Button size="sm" variant="ghost" className="ml-auto" onClick={showShare}>
                <Share2 /> {v.share?.on ? "Shared" : "Share"}
              </Button>
            </div>
            <PagedPreview
              blocks={blocks}
              setup={cvSetup(v,cv.master.personal)}
              title={title}
              meta={`${TEMPLATES.find((t) => t.id === v.template)?.label} · ${passed}/${checks.length} checks`}
              onReady={setHandle}
              actions={
                <>
                  <Button size="sm" onClick={pdf}>
                    <FileDown /> PDF
                  </Button>
                  <Button size="sm" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10" onClick={word}>
                    <FileType2 /> Word
                  </Button>
                  <DialogClose render={<Button size="sm" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10" />} onClick={showShare}><Share2 /> Share</DialogClose>
                </>
              }
            />
            <div className="mt-3 flex items-center gap-2 sm:hidden">
              <Button size="sm" className="flex-1" onClick={pdf}>
                <FileDown /> PDF
              </Button>
              <Button size="sm" variant="outline" className="flex-1" onClick={word}>
                <FileType2 /> Word
              </Button>
              <ExportMenu library={library} ctx={ctx} icon />
            </div>
          </div>
        </section>

        <aside className="order-3 flex min-w-0 flex-col gap-3 xl:col-span-2 2xl:col-span-1">
          <div className="sticky top-2 z-10 flex gap-0.5 overflow-x-auto rounded-xl border border-line bg-surface/90 p-1 shadow-card backdrop-blur [scrollbar-width:none]" ref={tools} role="tablist" aria-label="CV tools">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className="relative flex-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 pointer-coarse:min-h-11 text-[12.5px] font-medium text-ink-3 transition-colors aria-selected:text-paper sm:px-2">
                {tab === t.id && <motion.span layoutId="cv-tab" className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <span className="relative inline-flex items-center gap-1.5">
                  {t.label}
                  {t.id === "check" && <span className={cn("rounded px-1 text-[10px] tabular-nums", tab === t.id ? "bg-paper/20" : passed === checks.length ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{passed}/{checks.length}</span>}
                </span>
              </button>
            ))}
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="flex flex-col gap-3">
              {tab === "content" && <><Intake store={library} items={items} v={v} /><AIStart owner={owner} sources={baseItems}/><ContentTab v={v} items={items} /></>}
              {tab === "design" && <DesignTab key={v.id} v={v} store={library} items={items} profile={profile} email={email} personal={cv.master.personal} pages={handle?.pageBlocks??[]} onPreview={showPreview} />}
              {tab === "check" && <CheckTab v={v} items={items} checks={checks} go={setTab} />}
              {tab === "share" && <>
                <Card title="Share your CV">
                  <p className="text-xs leading-relaxed text-ink-2">For the exact layout and photo, open Print and share or save the PDF. Word includes your selected portrait in an editable layout. Check your contact details before sharing.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" onClick={pdf}><FileDown/>Print / PDF</Button>
                    <Button size="sm" variant="outline" onClick={async()=>{
                      try {
                        const files=[cvWordFile(ctx)];
                        if(navigator.canShare?.({files}))await navigator.share({files,title});
                        else word();
                      } catch(err){if(!(err instanceof Error && err.name==="AbortError"))toast.error("Sharing unavailable. Download Word or save a PDF instead.")}
                    }}><Share2/> {typeof navigator.canShare==="function"?"Share Word":"Download Word"}</Button>
                  </div>
                </Card>
                {demo && <details><summary className="cursor-pointer text-xs">Demo link · Only opens in this browser</summary><ShareTab v={v} name={profile.printName || "you"} email={email} /></details>}
              </>}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>
    </div>
  );
}

/* ── Versions ─────────────────────────────────────────────── */

function Versions({ active, library }: { active: string; library: ReturnType<typeof useLibrary> }) {
  const cv = useCv();
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      {cv.versions.map((x) => {
        const on = x.id === active;
        return (
          <div key={x.id} className={cn("group relative flex w-60 shrink-0 items-start gap-2.5 rounded-2xl border bg-surface p-3 shadow-card transition-colors", on ? "border-ink" : "border-line hover:border-line-strong")}>
            <button type="button" onClick={() => setActive(x.id)} aria-pressed={on} className="absolute inset-0 rounded-2xl" aria-label={`Open ${x.name}`} />
            <MiniPage template={x.template} accent={x.look.accent} className="pointer-events-none" />
            <span className="pointer-events-none min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold text-ink">{x.name}</span>
              <span className="mt-0.5 block truncate text-[10.5px] text-ink-3">
                {TEMPLATES.find((t) => t.id === x.template)?.label} · <RelativeTime date={x.edited} />
              </span>
              {x.share?.on && !shareExpired(x.share) && (
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-ok-wash px-1.5 py-px text-[10px] font-medium text-ok">
                  <Link2 className="size-2.5" /> Shared · {x.share.views} {x.share.views === 1 ? "view" : "views"}
                </span>
              )}
            </span>
            {on && <VersionMenu v={x} library={library} />}
          </div>
        );
      })}
      <NewVersion
        trigger={
          <button type="button" className="flex w-40 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line-strong p-3 text-[12px] font-medium text-ink-2 transition-colors hover:bg-surface hover:text-ink">
            <Plus className="size-4" /> New version
            <span className="text-[10.5px] font-normal text-ink-3">for a job, grant or CAS</span>
          </button>
        }
      />
    </div>
  );
}

function VersionMenu({ v, library }: { v: Version; library: ReturnType<typeof useLibrary> }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(v.name);
  const del = () => {
    const at = cvState().versions.findIndex((x) => x.id === v.id);
    removeVersion(v.id);
    toast.success(`“${v.name}” deleted`, { action: { label: "Undo", onClick: () => restoreVersion(v, at) } });
  };
  return (
    <>
      <Menu>
        <MenuTrigger render={<Button size="icon-xs" variant="ghost" className="relative z-[1]" aria-label="Version options" />}>
          <MoreHorizontal />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem
            onClick={() => {
              setName(v.name);
              setRenaming(true);
            }}
          >
            Rename
          </MenuItem>
          <MenuItem onClick={() => {
            const copy = duplicateVersion(v.id);
            if (copy && library.photos[v.id]) library.save({photos:{...library.photos,[copy.id]:library.photos[v.id]}});
          }}>Duplicate</MenuItem>
          <MenuSeparator />
          <MenuItem variant="destructive" onClick={del}>
            <Trash2 /> Delete
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogPopup className="p-5">
          <DialogTitle className="text-[15px] font-semibold">Rename this version</DialogTitle>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) updateVersion(v.id, { name: name.trim() });
              setRenaming(false);
            }}
          >
            <HInput autoFocus className="flex-1" value={name} onValueChange={setName} aria-label="Name" clearable maxLength={60} error={name.trim() ? undefined : "Give it a name"} />
            <Button type="submit">Save</Button>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

function CreateCvLaunchpad({owner,library,items,sources}:{owner:string;library:ReturnType<typeof useLibrary>;items:Item[];sources:Item[]}) {
  const [open,setOpen] = useState(false);
  const [step,setStep] = useState<"choices"|"scratch"|"ai">("choices");
  const [importOpen,setImportOpen] = useState(false);
  const pendingImport = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  function move(next:typeof step) {
    setStep(next);
    requestAnimationFrame(()=>heading.current?.focus());
  }
  const choices = [
    {icon:FileText,title:"Create from scratch",description:"Start with a blank CV and choose its purpose.",action:()=>move("scratch")},
    {icon:FileUp,title:"Import an existing CV",description:"Upload a PDF, DOCX or text file and review the entries.",action:()=>{pendingImport.current=true;setOpen(false)}},
    {icon:UserRound,title:"Use ScholarVault account records",description:"Choose saved research, certificates and academic records.",action:()=>{if(!library.owns())return;const next=createVersion("faculty","Academic CV");updateVersion(next.id,{sourceIds:[]});setOpen(false)}},
    {icon:Sparkles,title:"Build with AI",description:"Draft using records and source material you select.",action:()=>move("ai")},
  ];
  return <>
    <Dialog open={open} onOpenChange={next=>{if(next)setStep("choices");setOpen(next)}} onOpenChangeComplete={next=>{if(!next&&pendingImport.current){pendingImport.current=false;setImportOpen(true)}}}>
      <DialogTrigger render={<Button ref={trigger} size="lg" className="min-w-44"><Plus/>Create a CV</Button>}/>
      <DialogPopup className="overflow-hidden max-sm:rounded-t-2xl sm:max-w-lg" finalFocus={trigger}>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <header className="pr-8">
            {step!=="choices"&&<Button type="button" size="sm" variant="ghost" className="-ml-2 mb-2" onClick={()=>move("choices")}><ArrowLeft/>Back</Button>}
            <DialogTitle ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">{step==="choices"?"How would you like to start?":step==="scratch"?"Create from scratch":"Build with AI"}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-ink-2">{step==="choices"?"Pick the best starting point for your academic CV.":step==="scratch"?"Choose a purpose to get the right sections and layout.":"Select exactly what the assistant can use. Review the result before saving."}</DialogDescription>
          </header>
          {step==="choices"&&<div className="grid gap-2">{choices.map(({icon:Icon,title,description,action})=><button type="button" key={title} onClick={action} className="group flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-wash text-brand-ink"><Icon size={18}/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{title}</span><span className="mt-0.5 block text-xs leading-relaxed text-ink-2">{description}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-3"/></button>)}</div>}
          {step==="scratch"&&<VersionForm onCancel={()=>move("choices")} onCreate={()=>setOpen(false)} />}
          {step==="ai"&&<AIStart expanded owner={owner} sources={sources}/>}
        </div>
      </DialogPopup>
    </Dialog>
    {importOpen&&<Intake store={library} items={items} launch={{onDismiss:()=>setImportOpen(false),focus:trigger}}/>}
  </>;
}

function VersionForm({onCancel,onCreate}:{onCancel:()=>void;onCreate:()=>void}) {
  const [purpose, setPurpose] = useState<Purpose>("industry");
  const [name, setName] = useState("");
  return <>
    <RadioGroup
      label="What it's for"
      variant="cards"
      value={purpose}
      onValueChange={(p) => setPurpose(p as Purpose)}
      className="mt-1 [&>div]:grid sm:[&>div]:grid-cols-2 [&_label]:p-2.5"
      options={(Object.keys(PURPOSE) as Purpose[]).map((p) => ({ value: p, label: <span className="text-[12.5px]">{PURPOSE[p].label}</span>, description: <span className="text-[11px]">{PURPOSE[p].hint}</span>, aside: <MiniPage template={PURPOSE[p].template} accent={p === "industry" ? "#1f4e79" : p === "cas" ? "#1f1d1a" : "#8a6a22"} /> }))}
    />
    <HInput className="mt-3" label="Name it (optional)" value={name} onValueChange={setName} placeholder={`${PURPOSE[purpose].label}, e.g. "Data scientist, Bengaluru"`} clearable maxLength={60} />
    <div className="mt-4 flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      <Button onClick={()=>{const v=createVersion(purpose,name.trim());onCreate();toast.success(`"${v.name}" made from your master record`);}}><Sparkles/>Make it</Button>
    </div>
  </>;
}

function NewVersion({ trigger }: { trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={trigger}/>
    <DialogPopup className="p-5 sm:max-w-xl">
      <DialogTitle className="text-[15px] font-semibold">A new version of your CV</DialogTitle>
      <DialogDescription className="mt-1 text-[12.5px] text-ink-3">It starts from your master record with the right template, sections and summary. Changing it never changes the master.</DialogDescription>
      {open&&<VersionForm onCancel={()=>setOpen(false)} onCreate={()=>setOpen(false)}/>}
    </DialogPopup>
  </Dialog>;
}

/* ── Templates: small drawings, not screenshots ───────────── */

const TEMPLATES: { id: Template; label: string; hint: string }[] = [
  { id: "classic", label: "Classic", hint: "Centred, years on the left" },
  { id: "modern", label: "Modern", hint: "Accent bars, years on the right" },
  { id: "compact", label: "Compact", hint: "Dense, for industry" },
  { id:"folio",label:"Folio",hint:"Academic portfolio" },
  { id:"journal",label:"Journal",hint:"Research papers" },
  { id:"column",label:"Column",hint:"Two-part heading" },
  { id:"studio",label:"Studio",hint:"Personal monogram" },
  { id:"ledger",label:"Ledger",hint:"Centred sections" },
  { id:"minimal",label:"Minimal",hint:"Right-aligned headings" },
  { id: "cas", label: "UGC CAS", hint: "In the Scheme's categories" },
];

function MiniPage({ template, accent, className }: { template: Template; accent: string; className?: string }) {
  const bar = (w: string, c = "#d9d3c6", h = 2) => <span className="block rounded-full" style={{ width: w, height: h, background: c }} />;
  return (
    <span className={cn("flex h-[52px] w-[38px] shrink-0 flex-col gap-[3px] rounded-[3px] bg-white p-[5px] shadow-[0_1px_2px_rgba(0,0,0,.12)] ring-1 ring-black/5", className)} aria-hidden>
      {["classic","ledger","journal","minimal"].includes(template) && (
        <>
          <span className="mx-auto">{bar("16px", "#1f1d1a", 3)}</span>
          <span className="mx-auto">{bar("20px")}</span>
          {[0, 1].map((i) => (
            <span key={i} className="mt-[2px] flex flex-col gap-[2px]">
              {bar("12px", accent)}
              <span className="flex gap-[2px]">
                {bar("4px")}
                {bar("18px")}
              </span>
            </span>
          ))}
        </>
      )}
      {["modern","studio","folio","column"].includes(template) && (
        <>
          {bar("18px", "#1f1d1a", 3)}
          {bar("14px", accent)}
          <span className="h-px w-full" style={{ background: accent }} />
          {[0, 1].map((i) => (
            <span key={i} className="mt-[1px] flex flex-col gap-[2px]">
              <span className="flex items-center gap-[2px]">
                <span className="h-[4px] w-[1.5px]" style={{ background: accent }} />
                {bar("10px", "#1f1d1a")}
              </span>
              <span className="flex justify-between">
                {bar("16px")}
                {bar("4px")}
              </span>
            </span>
          ))}
        </>
      )}
      {template === "compact" && (
        <>
          <span className="flex items-end justify-between">
            {bar("14px", "#1f1d1a", 3)}
            {bar("6px")}
          </span>
          <span className="h-px w-full" style={{ background: accent }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="flex justify-between">
              {bar(i % 3 === 0 ? "10px" : "20px", i % 3 === 0 ? accent : "#d9d3c6")}
              {i % 3 !== 0 && bar("3px")}
            </span>
          ))}
        </>
      )}
      {template === "cas" && (
        <>
          <span className="mx-auto">{bar("14px", "#1f1d1a", 3)}</span>
          <span className="block h-[4px] w-full rounded-[1px] bg-[#f3efe6]" />
          {[0, 1].map((i) => (
            <span key={i} className="flex flex-col gap-[2px]">
              <span className="block h-[4px] w-full rounded-[1px] border-l-[1.5px] bg-[#f3efe6]" style={{ borderColor: accent }} />
              {bar("100%")}
              {bar("100%")}
            </span>
          ))}
        </>
      )}
    </span>
  );
}

/* ── Content ──────────────────────────────────────────────── */

function ContentTab({ v, items }: { v: Version; items: Item[] }) {
  const cv = useCv();
  const [open, setOpen] = useState<SectionKey | null>(null);
  const [master, setMaster] = useState(false);
  const absent = ([...Object.keys(SECTION),...Object.keys(v.customSections??{})] as SectionKey[]).filter((k) => !v.order.includes(k) && (k === "summary" || isCustomSection(k) || items.some((i) => i.section === k)));
  const rows = v.order.map((k) => ({ id: k }));
  return (
    <>
      {v.order.includes("summary") && (
        <Card
          title="Summary"
          aside={
            <Menu>
              <MenuTrigger render={<Button size="xs" variant="ghost" />}>
                Master CV <ChevronDown />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem onClick={() => setMaster(true)}>Edit master CV</MenuItem>
                {richPlain(v.summary).trim() && !cv.master.summaries.some(s => s.text === v.summary) && (
                  <MenuItem onClick={() => {
                    updateMaster({ summaries: [...cv.master.summaries, { id: crypto.randomUUID(), tag: v.name, text: v.summary }] });
                    toast.success("Summary copied to master CV");
                  }}>Save this summary to master CV</MenuItem>
                )}
                {cv.master.summaries.filter(s => richPlain(s.text).trim()).map((s) => (
                  <MenuItem key={s.id} onClick={() => updateVersion(v.id, { summary: plainToRich(s.text) })}>
                    {s.tag} summary
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          }
        >
          <RichText value={v.summary} onChange={(html) => updateVersion(v.id, { summary: html })} label="Summary" placeholder="Who you are and what you work on, in three or four sentences." words={[35, 120]} minHeight={110} footer="This version only" />
        </Card>
      )}

      <Card title="Sections" aside={<span className="text-[11px] text-ink-3">drag to reorder</span>}>
        <SortableList
          items={rows}
          label="Section order"
          getLabel={(r) => sectionTitle(v,r.id as SectionKey)}
          onReorder={(next) => updateVersion(v.id, { order: next.map((r) => r.id as SectionKey) })}
          renderItem={(r) => {
            const k = r.id as SectionKey;
            const list = items.filter((i) => i.section === k);
            const hidden = v.hidden.includes(k);
            const inCount = list.filter((i) => !v.off.includes(i.id)).length;
            return (
              <div className={cn("flex min-w-0 flex-1 items-center gap-2", hidden && "opacity-50")}>
                <button type="button" className="min-w-0 flex-1 truncate text-left text-[12.5px] font-medium text-ink pointer-coarse:min-h-11" onClick={() => setOpen(open === k ? null : k)}>
                  {sectionTitle(v,k)}
                </button>
                {k !== "summary" && <span className="num shrink-0 text-[11px] text-ink-3">{inCount}/{list.length}</span>}
                <button type="button" aria-label={hidden ? `Show ${sectionTitle(v,k)}` : `Hide ${sectionTitle(v,k)}`} onClick={() => updateVersion(v.id, { hidden: hidden ? v.hidden.filter((x) => x !== k) : [...v.hidden, k] })} className="tap relative grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink pointer-coarse:size-9">
                  {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
                <button type="button" aria-label={`Remove ${sectionTitle(v,k)} from this version`} onClick={() => updateVersion(v.id, { order: v.order.filter((x) => x !== k) })} className="tap relative grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink pointer-coarse:size-9">
                  <X className="size-3.5" />
                </button>
              </div>
            );
          }}
        />
        {absent.length > 0 && (
          <Menu>
            <MenuTrigger render={<Button size="sm" variant="outline" className="mt-2.5" />}>
              <Plus /> Add a section
            </MenuTrigger>
            <MenuPopup align="start">
              {absent.map((k) => (
                <MenuItem key={k} onClick={() => updateVersion(v.id, { order: [...v.order, k], hidden: v.hidden.filter((x) => x !== k) })}>
                  {sectionTitle(v,k)}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )}
      </Card>

      {v.order.filter(isCustomSection).map(k=><Card key={k} title={sectionTitle(v,k)}><RichText label={sectionTitle(v,k)} value={sectionContent(v,k)} onChange={html=>updateVersion(v.id,{customSections:{...v.customSections,[k]:html}})}/></Card>)}
      <Card title="What goes in" aside={<span className="text-[11px] text-ink-3">this version</span>}>
        <div className="flex flex-col divide-y divide-line">
          {v.order
            .filter((k) => k !== "summary")
            .map((k) => {
              const list = items.filter((i) => i.section === k);
              if (!list.length) return null;
              const isOpen = open === k;
              return (
                <div key={k} className="py-1">
                  <button type="button" onClick={() => setOpen(isOpen ? null : k)} aria-expanded={isOpen} className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-sunken/60 pointer-coarse:min-h-11">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{sectionTitle(v,k)}</span>
                    <span className="num text-[11px] text-ink-3">{list.filter((i) => !v.off.includes(i.id)).length} in</span>
                    <ChevronDown className={cn("size-3.5 text-ink-3 transition-transform", isOpen && "rotate-180")} />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                        {list.map((i) => {
                          const inCv = !v.off.includes(i.id);
                          return (
                            <li key={i.id} className="rounded-lg px-1.5 py-1.5 hover:bg-sunken/40">
                              <div className="flex items-start gap-2">
                                <Checkbox
                                  size="sm"
                                  className="min-w-0 flex-1"
                                  checked={inCv}
                                  onCheckedChange={(c) => updateVersion(v.id, { off: c ? v.off.filter((x) => x !== i.id) : [...v.off, i.id] })}
                                  label={<span className={cn("text-[12px] leading-snug", inCv ? "text-ink" : "text-ink-3 line-through")}>{i.title}</span>}
                                  description={<span className="text-[10.5px]">{[i.year, i.from === "ScholarVault" ? "from ScholarVault" : i.from === "Works" ? "from your works" : i.from === "Profile" ? "from your profile" : "from your master record"].filter(Boolean).join(" · ")}</span>}
                                />
                                {i.check && <Check className="mt-0.5 size-3.5 shrink-0 text-ok" aria-label="Checkable" />}
                              </div>
                              {inCv && DETAILED.includes(k) && <Details v={v} id={i.id} />}
                            </li>
                          );
                        })}
                      </motion.ul>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" variant="outline" onClick={() => setMaster(true)}>
            Edit the master record
          </Button>
          <Button size="sm" variant="ghost" render={<Link to="/$space/$page" params={{ space: "research", page: "profile" }} />}>
            Positions and degrees
          </Button>
        </div>
      </Card>
      <MasterSheet open={master} onOpenChange={setMaster} />
    </>
  );
}

/** Sections whose lines can carry a few words or bullets on what you did. */
const DETAILED: SectionKey[] = ["positions", "education", "teaching", "grants", "patents", "talks", "reviewing", "awards"];

/** What you did in this role, grant or talk: rich text under the line, for this version only. */
function Details({ v, id }: { v: Version; id: string }) {
  const value = v.details?.[id] ?? "";
  const [open, setOpen] = useState(Boolean(richPlain(value).trim()));
  const set = (html: string) => updateVersion(v.id, { details: { ...v.details, [id]: html } });
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="ml-6 mt-0.5 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[11px] text-ink-3 hover:bg-sunken hover:text-ink">
        <Plus className="size-3" /> What you did
      </button>
    );
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="ml-6 mt-1.5">
      <RichText value={value} onChange={set} label="What you did" placeholder="Two or three bullets: what you led, built or found, with a number where you have one." minHeight={56} words={[10, 60]} />
      <button
        type="button"
        onClick={() => {
          set("");
          setOpen(false);
        }}
        className="mt-1 text-[11px] text-ink-3 hover:text-ink"
      >
        Remove these details
      </button>
    </motion.div>
  );
}

/* ── The master record ────────────────────────────────────── */

function MasterSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const cv = useCv();
  const m = cv.master;
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const entries = (key: "teaching" | "grants" | "patents", label: string, placeholder: [string, string]) => (
    <section className="flex flex-col gap-2">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{label}</h3>
      {m[key].map((e: Entry) => (
        <div key={e.id} className="grid grid-cols-[1fr_64px_28px] gap-1.5 rounded-xl border border-line p-2">
          <HInput size="sm" value={e.title} onValueChange={(t) => updateMaster({ [key]: m[key].map((x) => (x.id === e.id ? { ...x, title: t } : x)) })} placeholder={placeholder[0]} aria-label="Title" clearable />
          <HInput size="sm" value={e.from} inputMode="numeric" maxLength={9} onValueChange={(t) => updateMaster({ [key]: m[key].map((x) => (x.id === e.id ? { ...x, from: t } : x)) })} placeholder="Year" aria-label="Year" inputClassName="num" />
          <button type="button" aria-label="Remove" onClick={() => updateMaster({ [key]: m[key].filter((x) => x.id !== e.id) })} className="tap relative grid size-8 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
            <Trash2 className="size-3.5" />
          </button>
          <HInput size="sm" className="col-span-3" value={e.sub} onValueChange={(t) => updateMaster({ [key]: m[key].map((x) => (x.id === e.id ? { ...x, sub: t } : x)) })} placeholder={placeholder[1]} aria-label="Detail" />
        </div>
      ))}
      <Button size="xs" variant="ghost" className="self-start" onClick={() => updateMaster({ [key]: [...m[key], { id: `${key}-${Date.now()}`, title: "", sub: "", from: String(new Date().getFullYear()) }] })}>
        <Plus /> Add
      </Button>
    </section>
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup side={narrow ? "bottom" : "right"} className={cn("sv-cv-editor overflow-hidden", narrow ? "max-h-[92dvh] rounded-t-2xl" : "max-w-lg")}>
        <div className="relative flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-y-contain p-5">
          <div>
            <SheetTitle className="text-[16px] font-semibold">Your master record</SheetTitle>
            <p className="mt-1 text-[12.5px] text-ink-3">Everything a CV could hold. Every version picks from here. Papers, talks and certificates come from ScholarVault and your works, so they aren't typed in here.</p>
          </div>
          <section className="flex flex-col gap-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Summaries</h3>
            {m.summaries.map((s) => (
              <div key={s.id} className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <HInput aria-label="Summary name" size="sm" value={s.tag} onValueChange={tag => updateMaster({ summaries: m.summaries.map(x => x.id === s.id ? { ...x, tag } : x) })} />
                  <Button size="xs" variant="ghost" aria-label={`Remove ${s.tag} summary`} onClick={() => {
                    updateMaster({ summaries: m.summaries.filter(x => x.id !== s.id) });
                    toast.success("Summary removed", { action: { label: "Undo", onClick: () => updateMaster({ summaries: [...cvState().master.summaries, s] }) } });
                  }}><Trash2 /></Button>
                </div>
                <RichText value={s.text} onChange={(html) => updateMaster({ summaries: m.summaries.map((x) => (x.id === s.id ? { ...x, text: html } : x)) })} label={`${s.tag} summary`} words={[35, 120]} minHeight={72} />
              </div>
            ))}
            <Button size="xs" variant="ghost" className="self-start" onClick={() => {
              const tag = ["Faculty", "Industry", "Grant"].find(t => !m.summaries.some(s => s.tag === t)) ?? "New summary";
              updateMaster({ summaries: [...m.summaries, { id: crypto.randomUUID(), tag, text: "" }] });
            }}><Plus /> Add summary</Button>
          </section>
          {entries("teaching", "Teaching and supervision", ["Course or supervision", "Where, and for whom"])}
          {entries("grants", "Grants", ["Grant, amount and your role", "Funder · what it's for"])}
          {entries("patents", "Patents", ["Title (filed or granted)", "Office · number"])}
          <section className="flex flex-col gap-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Skills</h3>
            {m.skills.map((s) => (
              <div key={s.id} className="flex flex-col gap-1.5 rounded-xl border border-line p-2">
                <InlineEdit value={s.group} label="Skill group name" onSave={(t) => updateMaster({ skills: m.skills.map((x) => (x.id === s.id ? { ...x, group: t } : x)) })} className="text-[12.5px] font-medium text-ink" />
                <TagInput value={s.tags.map((t) => ({ id: t, value: t }))} onValueChange={(tags: TagInputTag[]) => updateMaster({ skills: m.skills.map((x) => (x.id === s.id ? { ...x, tags: tags.map((t) => t.value) } : x)) })} placeholder="Add a skill" />
              </div>
            ))}
            <Button size="xs" variant="ghost" className="self-start" onClick={() => updateMaster({ skills: [...m.skills, { id: `k-${Date.now()}`, group: "New group", tags: [] }] })}>
              <Plus /> Add a group
            </Button>
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Languages</h3>
            {m.languages.map((l) => (
              <div key={l.id} className="grid grid-cols-[1fr_1fr_28px] gap-1.5">
                <HInput size="sm" value={l.name} onValueChange={(t) => updateMaster({ languages: m.languages.map((x) => (x.id === l.id ? { ...x, name: t } : x)) })} aria-label="Language" placeholder="Language" />
                <HSelect size="sm" label="Level" hideLabel value={l.level} onValueChange={(lv) => updateMaster({ languages: m.languages.map((x) => (x.id === l.id ? { ...x, level: lv } : x)) })} options={LEVELS} />
                <button type="button" aria-label="Remove" onClick={() => updateMaster({ languages: m.languages.filter((x) => x.id !== l.id) })} className="tap relative grid size-8 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
            <Button size="xs" variant="ghost" className="self-start" onClick={() => updateMaster({ languages: [...m.languages, { id: `l-${Date.now()}`, name: "", level: "Fluent" }] })}>
              <Plus /> Add
            </Button>
          </section>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

/* ── Design ───────────────────────────────────────────────── */

function DesignTab({ v,store,items,profile,email,personal,pages,onPreview }: { v: Version; store:ReturnType<typeof useLibrary>;items:Item[];profile:Parameters<typeof cvBlocks>[2];email:string;personal?:Master["personal"];pages:string[][];onPreview:()=>void }) {
  const [all,expand] = useState(false);
  const layouts = all ? TEMPLATES : TEMPLATES.slice(0,4);
  if (!all && !layouts.some(t=>t.id===v.template)) layouts[3]=TEMPLATES.find(t=>t.id===v.template) ?? TEMPLATES[3];
  const l = v.look;
  return (
    <>
      <Card title="Templates" aside={<Button variant="ghost" size="xs" onClick={()=>expand(!all)}>{all?"Show fewer":"View all 10"}</Button>}>
        <div className="grid grid-cols-2 gap-2">
          {layouts.map(t=>{
            const candidate = {...v,template:t.id};
            const preview = cvBlocks(candidate,items,profile,email,store.photos[v.id],personal).slice(0,6);
            return <button key={t.id} type="button" aria-pressed={t.id===v.template} aria-label={t.label} data-haptic="select" onClick={()=>updateVersion(v.id,{template:t.id})}
              className="min-w-0 rounded-xl border border-line bg-sunken p-2 text-left aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand">
              <div aria-hidden inert className="relative aspect-[1.6] overflow-hidden rounded-md bg-white text-[#171717] shadow-sm [container-type:inline-size]">
                <div style={{width:720,padding:38,transformOrigin:"top left",transform:"scale(calc(100cqw / 720px))",fontFamily:FONT[l.font],fontSize:l.size}}>
                  {preview.map(b=><div key={b.id}>{b.node}</div>)}
                </div>
              </div>
              <span className="mt-2 flex items-center justify-between text-xs font-medium">{t.label}{t.id===v.template&&<span className="text-brand-ink">&#10003;</span>}</span>
              <span className="block text-[11px] text-ink-2">{t.hint}</span>
            </button>;
          })}
        </div>
      </Card>
      <Card title="Photo"><Picture store={store} v={v}/></Card>
      <Card title="Look">
        <div className="flex flex-col gap-3.5">
          <Field label="Accent">
          <ColorPicker
            hint={dark(l.accent) ? "Headings and rules take this colour" : "Too light to read on white paper: pick a deeper shade"}
            value={l.accent}
            onValueChange={(c) => c && updateLook(v.id, { accent: c })}
            swatches={ACCENTS.map((a) => a.value)}
            format="hex"
          />
          </Field>
          <Field label="Font">
          <HSelect
            label="Font"
            hideLabel
            value={l.font}
            onValueChange={(f) => updateLook(v.id, { font: f as Version["look"]["font"] })}
            options={[
              { value: "sans", label: "Sans (Inter)", description: "Clean on screen; Calibri in Word" },
              { value: "serif", label: "Serif (Source Serif)", description: "Traditional for faculty CVs; Cambria in Word" },
              {value:"arial",label:"Arial"}, {value:"georgia",label:"Georgia"}, {value:"times",label:"Times New Roman"},
            ]}
          />
          </Field>
          <Field label={`Text size · ${(l.size * 0.75).toFixed(1)} pt`} tip="The body text; headings and your name scale with it. Choose a readable size for your audience.">
            <Slider label="Text size" min={10} max={18} step={0.5} value={l.size} onValueChange={([n]) => updateLook(v.id, { size: n })} format={(n) => `${(n * 0.75).toFixed(1)} pt`} />
          </Field>
          <Field label="Spacing">
            <Seg id="density" label="Spacing" value={l.density} onChange={(d) => updateLook(v.id, { density: d })} options={[{ value: "tight", label: "Tight" }, { value: "normal", label: "Normal" }, { value: "airy", label: "Airy" }]} />
          </Field>
          <Field label="Papers cited as" tip="APA puts the year after the names; IEEE quotes the title and ends with the year. Co-authors show as “et al.” until real data brings their names.">
            <HSelect
              label="Citation style"
              hideLabel
              value={l.pubStyle}
              onValueChange={(p) => updateLook(v.id, { pubStyle: p as Version["look"]["pubStyle"] })}
              options={[
                { value: "APA", label: "APA 7", description: "R, S. et al. (2025). Title. Venue." },
                { value: "IEEE", label: "IEEE", description: "S. R et al., “Title,” Venue, 2025." },
              ]}
            />
          </Field>
        </div>
      </Card>
      <AdvancedDesign v={v} items={items} pages={pages} onPreview={onPreview}/>
      <Card title="On the page">
        <div className="flex flex-col gap-2.5">
          <Toggle label="Check links" hint="Lines with a ScholarVault record print “check” and its link" on={l.checks} set={(b) => updateLook(v.id, { checks: b })} />
          <Toggle label="DOIs" hint="Each paper's DOI, as a link" on={l.dois} set={(b) => updateLook(v.id, { dois: b })} />
          <Toggle label="Page numbers" hint="“2 / 3” at the foot of each page" on={l.numbers} set={(b) => updateLook(v.id, { numbers: b })} />
        </div>
      </Card>
    </>
  );
}

const Toggle = ({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (b: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-3">
    <span className="min-w-0 flex-1">
      <span className="block text-[12.5px] font-medium text-ink">{label}</span>
      <span className="block text-[11px] text-ink-3">{hint}</span>
    </span>
    <Switch checked={on} onCheckedChange={set} />
  </label>
);

/* ── Check ────────────────────────────────────────────────── */

function CheckTab({ v, items, checks, go }: { v: Version; items: Item[]; checks: CheckRow[]; go: (t: Tab) => void }) {
  const passed = checks.filter((c) => c.ok).length;
  const text = cvText(v, items);
  const keys = keywords(v.target);
  const found = keys.filter((k) => text.includes(k));
  const missing = keys.filter((k) => !text.includes(k));
  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <Ring value={Math.round((passed / checks.length) * 100)} size={46} stroke={4} tone={passed === checks.length ? "ok" : "brand"}>
            <span className="num text-[11.5px] font-semibold text-ink">
              {passed}/{checks.length}
            </span>
          </Ring>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">{passed === checks.length ? "Ready to send" : `${checks.length - passed} ${checks.length - passed === 1 ? "thing" : "things"} to look at`}</p>
            <p className="text-[11.5px] text-ink-3">What a committee or a recruiter notices first.</p>
          </div>
        </div>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 py-2">
              <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", c.ok ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{c.ok ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium text-ink">{c.label}</span>
                <span className="block text-[11.5px] text-ink-3">{c.detail}</span>
              </span>
              {!c.ok && c.fix && (
                <Button size="xs" variant="ghost" render={c.fix === "profile" ? <Link to="/$space/$page" params={{ space: "research", page: "profile" }} /> : undefined} onClick={c.fix === "profile" ? undefined : () => go(c.fix === "design" ? "design" : "content")}>
                  Fix
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Match a job or a call" aside={<InfoTip>Paste the advertisement. The words it leans on are compared with your CV. Add only what's true for you: added words go in this version's skills, nowhere else.</InfoTip>}>
        <HTextarea minRows={3} maxRows={10} value={v.target} onValueChange={(t) => updateVersion(v.id, { target: t })} placeholder="Paste the job advertisement or the call for applications…" aria-label="Job or call text" />
        {keys.length > 0 ? (
          <div className="mt-3">
            <div className="flex items-baseline justify-between">
              <p className="text-[12px] font-medium text-ink">
                {found.length} of {keys.length} key words are on your CV
              </p>
              <span className="num text-[11px] text-ink-3">{Math.round((found.length / keys.length) * 100)}%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
              <motion.div className="h-full rounded-full bg-ok" initial={false} animate={{ width: `${(found.length / keys.length) * 100}%` }} transition={{ type: "spring", stiffness: 200, damping: 30 }} />
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {found.map((k) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-full bg-ok-wash px-2 py-0.5 text-[11px] text-ok">
                  <Check className="size-3" /> {k}
                </span>
              ))}
              {missing.map((k) => (
                <button key={k} type="button" onClick={() => updateVersion(v.id, { extra: [...v.extra, k] })} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[11px] text-ink-2 hover:border-ink hover:text-ink" title="Add to this version's skills">
                  <Plus className="size-3" /> {k}
                </button>
              ))}
            </div>
            {missing.length > 0 && <p className="mt-2 text-[11px] text-ink-3">Tap a word to add it to this version's skills, only if it's true for you.</p>}
          </div>
        ) : (
          <p className="mt-2 text-[11.5px] text-ink-3">Nothing pasted yet.</p>
        )}
        {v.extra.length > 0 && (
          <div className="mt-3 border-t border-line pt-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Added to this version</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {v.extra.map((k) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[11px] text-ink">
                  {k}
                  <button type="button" aria-label={`Remove ${k}`} onClick={() => updateVersion(v.id, { extra: v.extra.filter((x) => x !== k) })} className="text-ink-3 hover:text-ink">
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
            {!v.order.includes("skills") && (
              <p className="mt-2 text-[11px] text-warn">
                This version has no Skills section, so they don't show.{" "}
                <button type="button" className="underline underline-offset-2" onClick={() => updateVersion(v.id, { order: [...v.order, "skills"] })}>
                  Add it
                </button>
              </p>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

/* ── Share ────────────────────────────────────────────────── */

function ShareTab({ v, name, email }: { v: Version; name: string; email: string }) {
  const s = v.share;
  const url = s ? `${location.origin}${cvUrl(s.slug)}` : "";
  const expired = s ? shareExpired(s) : false;
  if (!s)
    return (
      <Card title="Share a link">
        <p className="text-[12.5px] text-ink-2">A link to this version, for a committee or a recruiter. It opens the pages with a PDF download; every “check” line opens its record.</p>
        <ul className="mt-2.5 flex flex-col gap-1.5 text-[12px] text-ink-2">
          {["You see how many times it's opened, and get a notice each time", "Choose when it stops working; turn it off at any moment", "Never listed or searchable"].map((t) => (
            <li key={t} className="flex gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> {t}
            </li>
          ))}
        </ul>
        <Button
          className="mt-3.5 w-full"
          onClick={() => {
            shareOn(v.id, name, email);
            systemNote("platform", `Link made for “${v.name}”`, "Anyone with the link can open it until it expires.", "/research/cv");
            toast.success("Your link is ready");
          }}
        >
          <Link2 /> Make a link
        </Button>
      </Card>
    );
  return (
    <>
      <Card
        title="Your link"
        aside={
          <label className="flex items-center gap-2 text-[11.5px] text-ink-2">
            {s.on ? "On" : "Off"}
            <Switch
              checked={s.on}
              onCheckedChange={(on) => {
                shareSet(v.id, { on, at: on ? new Date().toISOString() : s.at });
                toast.success(on ? "The link works again" : "The link is off", { description: on ? undefined : "Anyone opening it now sees that it was turned off." });
              }}
            />
          </label>
        }
      >
        <div className={cn("flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2", (!s.on || expired) && "opacity-60")}>
          <Link2 className="size-3.5 shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{url.replace(/^https?:\/\//, "")}</span>
          <CopyButton text={url} size="sm" variant="ghost" />
        </div>
        {expired && <p className="mt-2 text-[11.5px] text-warn">Expired. Pick a new expiry to open it again.</p>}
        <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
          <LiveQR value={s.on && !expired ? url : ""} size={112} label={`QR code for ${v.name}`} />
          <div className="flex w-full min-w-0 flex-1 flex-col gap-2">
            <Field label="Stops working">
              <Seg id="exp" label="Expiry" value={s.expires} onChange={(e) => shareSet(v.id, { expires: e, at: new Date().toISOString(), until: e === "date" ? (s.until ?? isoDay(14)) : s.until })} options={[{ value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }, { value: "date", label: "A date" }, { value: "never", label: "Never" }]} />
              {s.expires === "date" && <DatePicker label="Last day it opens" value={s.until ?? null} min={isoDay(0)} onValueChange={(d) => d && shareSet(v.id, { until: d })} hint="Through the end of that day, India time" />}
            </Field>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" variant="outline" render={<a href={cvUrl(s.slug)} target="_blank" rel="noreferrer" />}>
                Open it
              </Button>
              <Button size="sm" variant="outline" render={<a href={`mailto:?subject=${encodeURIComponent(`CV: ${name}`)}&body=${encodeURIComponent(`My CV, with links to check each record:\n${url}`)}`} />}>
                <Mail /> Email
              </Button>
              <Button size="sm" variant="outline" render={<a href={`https://wa.me/?text=${encodeURIComponent(`My CV: ${url}`)}`} target="_blank" rel="noreferrer" />}>
                WhatsApp
              </Button>
              <Button size="sm" variant="outline" render={<a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer" />}>
                LinkedIn
              </Button>
            </div>
          </div>
        </div>
      </Card>
      <Card title="Who opened it">
        <div className="flex items-baseline gap-2">
          <span className="num text-[28px] font-semibold tracking-tight text-ink">{s.views}</span>
          <span className="text-[12.5px] text-ink-2">{s.views === 1 ? "opening" : "openings"}</span>
        </div>
        <p className="mt-0.5 text-[11.5px] text-ink-3">
          {s.lastView ? (
            <>
              Last opened <RelativeTime date={s.lastView} />.{" "}
            </>
          ) : (
            "Not opened yet. "
          )}
          Shared <RelativeTime date={s.at} />. Only counts: never who, where from, or anything about them.
        </p>
      </Card>
    </>
  );
}

/* ── Export menu ──────────────────────────────────────────── */

function ExportMenu({ ctx, icon, library }: { library:ReturnType<typeof useLibrary>; ctx: Parameters<typeof cvDocx>[0]; icon?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [demo] = useDemo();
  return (
    <>
      <Menu>
        <MenuTrigger render={icon ? <Button size="icon-sm" variant="outline" aria-label="More formats" /> : <Button size="sm" variant="outline" />}>
          {icon ? (
            <MoreHorizontal />
          ) : (
            <>
              <Download /> More <ChevronDown />
            </>
          )}
        </MenuTrigger>
        <MenuPopup align="end" className="min-w-56">
          <MenuItem onClick={() => (cvLatex(ctx), toast.success("LaTeX saved", { description: "Compiles with pdflatex, or upload it to Overleaf." }))}>
            <FileCode2 /> LaTeX (.tex)
          </MenuItem>
          <MenuItem onClick={() => (cvBibtex(ctx), toast.success("Publication list saved", { description: "Add co-authors' names before you use it." }))}>
            <FileCode2 /> Publications (.bib)
          </MenuItem>
          <MenuItem onClick={() => (cvTxt(ctx), toast.success("Plain text saved", { description: "For job portals that want pasted text." }))}>
            <FileText /> Plain text (.txt)
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => (cvBackup(cvState(), library), toast.success("Backup saved", { description: "Includes local entries and photos. Keep this file private." }))}>
            <Copy /> Back up everything (.json)
          </MenuItem>
          <MenuItem onClick={() => file.current?.click()}>
            <Upload /> Restore a backup
          </MenuItem>
          <MenuItem
            onClick={() => {
              const snapshot = JSON.stringify({ master: cvState().master, versions: cvState().versions });
              if (demo) resetCv();
              else clearMyCv(library.owner);
              toast.success(demo ? "Back to the sample CV" : "Your CV starts again, empty", { action: { label: "Undo", onClick: () => {if(!importBackup(snapshot,library.owner))toast.error("Account changed. Undo cancelled.");} } });
            }}
          >
            <RotateCcw /> {demo ? "Start again from the sample" : "Start again"}
          </MenuItem>
        </MenuPopup>
      </Menu>
      <BackupInput library={library} file={file}/>
    </>
  );
}

function BackupInput({library,file}:{library: ReturnType<typeof useLibrary>; file:React.RefObject<HTMLInputElement|null>}) {
  return (      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const raw = await f.text();
          if (!library.owns()) return toast.error("Account changed. Restore cancelled.");
          let data;
          try { data = validateCvBackup(JSON.parse(raw)); } catch { return toast.error("Invalid CV backup"); }
          if (!data) return toast.error("Invalid CV backup: check your entries, identity, design and photos.");
          if (!window.confirm("Replace your CV versions" + (data.library ? ", local entries and photos" : "") + " with this backup?")) return;
          const previous={entries:library.entries,photos:library.photos};
          if (data.library && !library.save({ entries:data.library.entries, photos:data.library.photos })) return;
          const ok = importBackup(JSON.stringify(data),library.owner);
          if (ok) toast.success("Backup restored");
          else {if(data.library&&library.owns())library.save(previous);toast.error("Could not restore the backup. Check available browser storage.");}
        }}
      />
  );
}

const LEVELS = ["Native", "Fluent", "Professional", "Conversational", "Basic"].map((x) => ({ value: x, label: x }));

/** YYYY-MM-DD, `days` from today. */
const isoDay = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** An accent dark enough for headings on white paper (WCAG contrast of 3 or more). */
function dark(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return true;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05) >= 3;
}
