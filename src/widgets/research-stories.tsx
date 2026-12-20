import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight, Newspaper, SlidersHorizontal } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { isSampleProfile, useProfile } from "@/app/profile/profile";
import { useDemo } from "@/app/demo";
import { countryOption } from "@/app/countries";
import { useLocalChoice } from "@/app/use-local-choice";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Widget } from "./kit";
import { useIsAdmin } from "@/app/api";
import { parseEdition, useEdition } from "./story-feed";
import { stories as library, type Story } from "./story-edition";


const chip = "shrink-0 rounded-full border px-3 py-2 text-xs transition-colors";
const choice = (active: boolean) => cn(chip, active ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken");
const meta = "text-[11px] font-medium leading-4 text-ink-3";
const source = (s: Story) => s.source + " · " + (s.date ?? "1 min read");

export function ResearchStories() {
  return <StoryDesk />;
}

export type ReadingSelection = {
  edition:Story[];
  daily:Story[];
  readStory:(story:Story,queue:Story[])=>void;
  browse:(topic:string)=>void;
  preferences:()=>void;
  country:string;
};

export function StoryDesk({render}:{render?:(selection:ReadingSelection)=>React.ReactNode}) {
  const p = useProfile();
  const feed=useEdition();
  const admin=useIsAdmin();
  const [preview,setPreview]=useState<Story[] | null>(null);
  const [feedError,setFeedError]=useState("");
  const local=admin && import.meta.env.DEV ? preview : null;
  const stories=[...(local ?? feed.data ?? []),...library];
  const categories=["For you",...new Set(stories.map(s=>s.category)), "Saved"];
  const [demo] = useDemo();
  const profile = demo || !isSampleProfile(p) ? p : null;
  const [region, setRegion] = useLocalChoice("story-region", "Profile");
  const [read, setRead] = useLocalChoice<string[]>("story-read", []);
  const [saved, setSaved] = useLocalChoice<string[]>("story-saved", []);
  const [interests, setInterests] = useLocalChoice<string[]>("story-interests", []);
  const [followed] = useLocalChoice<string[]>("followed-topics", []);
  const [hidden, setHidden] = useLocalChoice<string[]>("story-hidden", []);
  const [topic, setTopic] = useState("For you");
  const [panel, setPanel] = useState<"edition" | "reader" | "settings" | null>(null);
  const [queue, setQueue] = useState<Story[]>([]);
  const [story, setStory] = useState(stories[0]);
  const reduce = useReducedMotion();
  const country = region === "Profile" ? (countryOption(profile?.country)?.label ?? "Global") : region;
  const areas = [...followed, ...(profile?.areas ?? []), profile?.title ?? ""].filter(Boolean);
  function match(s: Story) {
    return s.topics.find((t) =>
      areas.some(
        (a) =>
          a
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            .includes(t.toLowerCase()) ||
          (t.length > 3 && a.toLowerCase().includes(t.toLowerCase())),
      ),
    );
  }
  function score(s: Story) {
    return (
      (s.region === country && country !== "Global" ? 5 : 0) +
      (match(s) ? 6 : 0) +
      (interests.includes(s.category) ? 8 : 0) -
      (read.includes(s.id) ? 15 : 0)
    );
  }
  const edition = stories
    .filter((s) => !hidden.includes(s.id) && (s.region === "Global" || country === "Global" || country === s.region))
    .sort((a, b) => score(b) - score(a));
  const chosen=categories.includes(topic)?topic:"For you";
  const list =
    chosen === "Saved" ? stories.filter((s) => saved.includes(s.id)) : edition.filter((s) => chosen === "For you" || chosen === s.category);
  const unread = edition.filter((s) => !read.includes(s.id)).length;
  const [day,setDay]=useState(()=>new Date().toDateString());
  useEffect(()=>{
    const refresh=()=>setDay(new Date().toDateString());
    const timer=window.setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh)};
  },[]);
  const [progress,mark]=useLocalChoice<{day:string;ids:string[]}>("briefing-read",{day:"",ids:[]});
  const completed=progress.day===day?progress.ids:[];
  const daily=edition.filter(item=>!read.includes(item.id)).slice(0,Math.max(0,3-completed.length));
  const open = (s: Story) => {
    if(daily.some(item=>item.id===s.id)&&!completed.includes(s.id))mark({day,ids:[...completed,s.id]});
    if (panel !== "reader") setQueue(list);
    setStory(s);
    setPanel("reader");
    if (!read.includes(s.id)) setRead([...read, s.id]);
  };
  const toggle = (items: string[], id: string) => (items.includes(id) ? items.filter((v) => v !== id) : [...items, id]);
  const why =
    match(story) ??
    (interests.includes(story.category)
      ? story.category
      : story.region !== "Global" && country === story.region
        ? country + " edition"
        : "Global selection");
  const cover = (s: Story, cls: string) => (
    <img src={"/stories/" + s.cover + ".webp"} loading="lazy" decoding="async" alt="" className={cn("object-cover", cls)} />
  );
  const filters = (
    <div className="flex flex-wrap gap-1.5">
      {categories.map((t) => (
        <button key={t} aria-pressed={t === topic} className={choice(t === topic)} onClick={() => setTopic(t)}>
          {t}
        </button>
      ))}
    </div>
  );
  const row = (s: Story) => (
    <button
      key={s.id}
      onClick={() => open(s)}
      className="group flex w-full min-w-0 items-center gap-3 rounded-xl py-2.5 text-left hover:bg-sunken"
    >
      {cover(s, "h-16 w-[78px] shrink-0 rounded-lg")}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-brand-ink">
          {s.category}
          {read.includes(s.id) && <Check aria-label="Read" className="size-3" />}
          {saved.includes(s.id) && <Bookmark className="size-3 fill-current" aria-label="Saved" />}
        </span>
        <span className="mt-0.5 block text-[13px] font-semibold leading-[1.32] text-ink">{s.title}</span>
        <span className={meta}>{source(s)}</span>
      </span>
    </button>
  );
  const lead = list[0];
  const next = queue[queue.findIndex(item=>item.id===story.id) + 1];
  return (
    <>
    {render?render({edition,daily,country,
      readStory:(item,selection)=>{open(item);setQueue(selection)},
      browse:t=>{setTopic(t);setPanel("edition")},preferences:()=>setPanel("settings")
    }):<Widget
      title="Research Stories"
      icon={<Newspaper />}
      meta={feed.isLoading?undefined:unread ? unread + " unread" : "Caught up"}
      state={feed.isLoading?"loading":"active"} skeleton="stories"
      span={2}
      actions={
        <button
          onClick={() => setPanel("settings")}
          className="grid size-8 place-items-center rounded-full hover:bg-sunken"
          aria-label="Story preferences"
        >
          <SlidersHorizontal className="size-4" />
        </button>
      }
    >
      <div className="mb-3 flex items-center justify-between gap-2 text-xs">
        <button className="inline-flex items-center gap-1 font-medium text-ink-2" onClick={() => setPanel("edition")}>
          {topic}
          <ChevronRight className="size-3.5" />
        </button>
        <button className="inline-flex items-center gap-1.5 text-ink-2" onClick={() => setTopic(topic === "Saved" ? "For you" : "Saved")}>
          <Bookmark className="size-3.5" />
          {topic === "Saved" ? "For you" : "Saved"} {saved.length || ""}
        </button>
      </div>
      {topic==="For you" && daily.length>0 && (
        <button className="mb-3 flex min-h-11 w-full items-center gap-2 rounded-xl bg-sunken px-3 text-left text-xs font-medium" onClick={()=>{
          const picks=daily;
          open(picks[0]);setQueue(picks);
        }}>
          <span className="flex gap-1" aria-hidden>{[0,1,2].map(i=><span key={i} className={cn("h-1 w-3 rounded-full",i<daily.length?"bg-brand":"bg-line")}/>)}</span>
          Read today’s selection <span className="ml-auto text-ink-2">{daily.length} unread</span><ChevronRight className="size-4" />
        </button>
      )}
      {lead ? (
        <div className={cn("grid min-w-0 gap-1", list.length > 1 && "@xl:grid-cols-[1.15fr_1fr] @xl:gap-5")}>
          <StoryRail key={topic + country + list.map((s) => s.id).join()} items={list}>
            {list.map((item) => (
              <button
                key={item.id}
                className="shrink-0 snap-start snap-always group relative isolate flex min-h-[208px] w-full flex-col justify-end overflow-hidden rounded-xl bg-zinc-900 p-4 text-left text-white @xl:min-h-[228px]"
                onClick={() => open(item)}
              >
                {cover(item, "absolute inset-0 -z-20 size-full motion-safe:transition-transform motion-safe:duration-500 group-hover:scale-105")}
                <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/50 to-black/5" />
                <span className="mb-auto w-fit rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium backdrop-blur-md">
                  {item.category} · {item.region}
                </span>
                <span className="mt-7 max-w-[32ch] text-[21px] font-semibold leading-[1.13] tracking-[-0.025em] text-balance @2xl:text-2xl">
                  {item.title}
                </span>
                <span className="mt-2 text-xs text-white/90">{source(item)}</span>
              </button>
            ))}
          </StoryRail>
          {list.length > 1 && <div className="hidden divide-y divide-line @xl:block">{list.slice(1, 4).map(row)}</div>}
        </div>
      ) : (
        <p className="rounded-xl bg-sunken p-4 text-sm text-ink-2">
          {topic === "Saved" ? "Save a story in the reader to find it here." : "No pieces in this selection. Try another topic or edition."}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-3">
        <span className={meta}>{local ? "Local preview" : "Curated"} · {country}</span>
        <button
          className="inline-flex items-center gap-1 text-xs font-semibold"
          onClick={() => {
            setTopic("For you");
            setPanel("edition");
          }}
        >
          All stories <ChevronRight className="size-4" />
        </button>
      </div>
    </Widget>}
      <Sheet
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) setPanel(null);
        }}
      >
        <SheetPopup
          side={matchMedia("(max-width: 639px)").matches ? "bottom" : "right"}
          className="h-[92dvh] max-sm:rounded-t-3xl sm:h-full sm:max-w-[540px]"
        >
          <SheetHeader className="border-b border-line">
            <SheetTitle className="flex items-center gap-2 pr-8 text-base">
              {panel === "reader" && (
                <button aria-label="Back to stories" onClick={() => setPanel("edition")}>
                  <ArrowLeft className="size-5" />
                </button>
              )}
              {panel === "settings" ? "Story preferences" : "Research Stories"}
            </SheetTitle>
          </SheetHeader>
          <motion.div
            key={panel + story.id}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-12 text-ink"
          >
            {panel === "settings" ? (
              <div className="space-y-5 text-sm">
                <p>Choose an edition. Global includes all regions. Your profile country and research areas help order your reading.</p>
                <div className="flex flex-wrap gap-2">
                  {["Profile", "India", "United States", "Global"].map((r) => (
                    <button
                      key={r}
                      className={choice(region === r)}
                      aria-pressed={region === r}
                      onClick={() => {
                        setRegion(r);
                        setTopic("For you");
                      }}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <h3 className="font-semibold">Show more of</h3>
                <div className="flex flex-wrap gap-2">
                  {categories.slice(1, -1).map((t) => (
                    <button
                      key={t}
                      className={choice(interests.includes(t))}
                      aria-pressed={interests.includes(t)}
                      onClick={() => setInterests(toggle(interests, t))}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {!!hidden.length && (
                  <button className="underline" onClick={() => setHidden([])}>
                    Restore hidden stories ({hidden.length})
                  </button>
                )}
                <p className="text-xs text-ink-2">Your reading history, preferences and bookmarks stay in this browser.</p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button disabled={feed.isFetching || !!local} className={choice(false)} onClick={()=>void feed.refetch()}>{feed.isFetching?"Checking…":"Refresh stories"}</button>
                  <span role="status">{local?"Local preview only":feed.isError?"Showing the last available stories":feed.dataUpdatedAt?"Checked "+new Date(feed.dataUpdatedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}):""}</span>
                </div>
                {admin && import.meta.env.DEV && <details className="rounded-xl border border-line p-3">
                  <summary className="cursor-pointer font-medium">Preview an edition</summary>
                  <p className="my-2 text-xs text-ink-2">Open an edited copy of the <a href="/stories/edition.json" download className="underline">edition file</a>. Only this tab changes. Reload to exit.</p>
                  <input type="file" accept=".json" aria-label="Preview story file" className="w-full text-xs" onChange={async e=>{
                    const file=e.target.files?.[0];e.target.value="";if(!file)return;
                    try{
                      if(file.size>250000)throw Error("Choose a file under 250 KB.");
                      const items=parseEdition(JSON.parse(await file.text()));
                      setPreview(items);setTopic("For you");setFeedError("");setPanel("edition");
                    }catch(err){setFeedError(err instanceof SyntaxError?"Check your JSON formatting.":String(err))}
                  }}/>
                  {feedError && <p role="alert" className="text-xs text-bad">{feedError}</p>}
                  {local && <button className="mt-2 underline" onClick={()=>setPreview(null)}>Exit preview</button>}
                </details>}
                <button className={choice(true)} onClick={() => setPanel(null)}>
                  Done
                </button>
              </div>
            ) : panel === "edition" ? (
              <>
                {filters}
                <div className="mt-4 divide-y divide-line">{list.map(row)}</div>
                <p className="mt-4 text-center text-xs text-ink-3">{list.length ? "End of this selection." : "No stories here yet."}</p>
              </>
            ) : (
              <article>
                {cover(story, "aspect-[16/9] w-full rounded-2xl")}
                <div className="mt-4 flex items-center justify-between gap-2 text-xs text-ink-2">
                  <span>
                    {story.category} · {story.region}
                  </span>
                  <button
                    className="flex items-center gap-1 py-1"
                    aria-pressed={saved.includes(story.id)}
                    onClick={() => setSaved(toggle(saved, story.id))}
                  >
                    <Bookmark className={cn("size-4", saved.includes(story.id) && "fill-current")} />
                    {saved.includes(story.id) ? "Saved" : "Save"}
                  </button>
                </div>
                <h2 className="my-3 text-[25px] font-semibold leading-tight tracking-tight">{story.title}</h2>
                <a
                  className="inline-flex items-center gap-1 text-xs text-brand-ink underline underline-offset-4"
                  href={story.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {source(story)} <ArrowUpRight className="size-3.5" />
                </a>
                <p className="my-4 text-[15px] leading-6">{story.intro}</p>
                <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">Why you see this · {why}</p>
                <ol className="my-5 space-y-4">
                  {story.points.map((t, i) => (
                    <li key={t} className="flex gap-3 text-[15px] leading-6">
                      <span className="num text-xs leading-6 text-brand-ink">0{i + 1}</span>
                      {t}
                    </li>
                  ))}
                </ol>
                <div className="rounded-2xl border border-line bg-paper p-3.5">
                  <p className="mb-2.5 text-xs font-semibold text-ink-2">Next step</p>
                  <div className="flex flex-wrap gap-2 [&>a]:max-w-full [&>a]:text-xs [&>a]:break-words">
                {story.page ? (
                  <Link to="/$space/$page" params={{ space: "research", page: story.page }} className={choice(true)}>
                    {story.action}
                  </Link>
                ) : (
                  <a className={choice(true)} href={story.url} target="_blank" rel="noopener noreferrer">
                    {story.action} ↗
                  </a>
                )}
                    {story.page!=="venue" && /conference|publishing/i.test(story.category) &&
                      <Link to="/$space/$page" params={{space:"research",page:"venue"}} className={choice(false)}>Before you pay</Link>}
                    {!["Funding","Publishing","Conference"].includes(story.category)&&story.topics.length>0&&story.page!=="venue" &&
                      <a className={choice(false)} target="_blank" rel="noopener noreferrer" href={"https://search.crossref.org/?q="+encodeURIComponent(story.topics.slice(0,2).join(" "))}>Related papers ↗</a>}
                  </div>
                </div>
                <p className="mt-6 text-[11px] text-ink-3">ScholarVault editorial · Illustrative photo from Unsplash</p>
                <div className="mt-4 flex justify-between border-t border-line pt-4 text-xs">
                  <button
                    onClick={() => {
                      setHidden([...hidden, story.id]);
                      setPanel("edition");
                    }}
                  >
                    Not for me
                  </button>
                  <button className="font-semibold" onClick={() => (next ? open(next) : setPanel("edition"))}>
                    {next ? "Next story →" : "All stories"}
                  </button>
                </div>
              </article>
            )}
          </motion.div>
        </SheetPopup>
      </Sheet>
    </>
  );
}

/** Native momentum and snap points keep vertical scrolling free on phones. */
function StoryRail({ items, children }: { items: Story[]; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState<{ x: number; left: number } | null>(null);
  const moved = useRef(false);
  const reduced = useReducedMotion();
  function show(i: number) {
    const el = ref.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(i, items.length - 1)) * (el.clientWidth + 10), behavior: reduced ? "instant" : "smooth" });
  }
  return (
    <div
      className="min-w-0"
      role="region"
      aria-label="Featured stories"
      aria-roledescription="carousel"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          show(index + (e.key === "ArrowRight" ? 1 : -1));
        }
      }}
    >
      <div
        ref={ref}
        onPointerDown={(e) => {
          moved.current = false;
          if (e.pointerType === "mouse" && e.button === 0) setDrag({ x: e.clientX, left: e.currentTarget.scrollLeft });
        }}
        onPointerMove={(e) => {
          if (!drag || !e.buttons) return;
          const diff = drag.x - e.clientX;
          if (Math.abs(diff) < 6 && !moved.current) return;
          moved.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.scrollLeft = drag.left + diff;
        }}
        onDragStart={(e) => e.preventDefault()}
        onPointerUp={(e) => {
          if (drag && moved.current) {
            const width = e.currentTarget.clientWidth + 10;
            const shift = drag.x - e.clientX;
            const start = Math.round(drag.left / width);
            show(start + (Math.abs(shift) > width * 0.16 ? Math.sign(shift) : 0));
          }
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        onClickCapture={(e) => {
          if (moved.current && e.detail) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
        style={drag ? { scrollSnapType: "none", userSelect: "none" } : undefined}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.max(0, Math.min(items.length - 1, Math.round(el.scrollLeft / (el.clientWidth + 10)))));
        }}
        className="flex snap-x snap-mandatory gap-[10px] overflow-x-auto overscroll-x-contain rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {items.length > 1 && (
        <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
          <button
            aria-label="Previous cover"
            disabled={!index}
            onClick={() => show(index - 1)}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-line disabled:opacity-30"
          >
            <ChevronLeft className="size-4" />
          </button>
          <div className="flex min-w-0 flex-1 justify-center gap-1">
            {items.map((s, i) => (
              <button
                key={s.id}
                aria-current={i === index}
                aria-label={"Show " + s.title}
                onClick={() => show(i)}
                className="relative h-8 min-w-0 max-w-12 flex-1 overflow-hidden rounded-md"
              >
                <img alt="" src={"/stories/" + s.cover + ".webp"} className={cn("size-full object-cover", i !== index && "opacity-45")} />
                {index === i && (
                  <motion.span
                    layoutId="story-indicator"
                    transition={{ duration: reduced ? 0 : 0.2 }}
                    className="absolute inset-0 rounded-md border-2 border-brand"
                  />
                )}
              </button>
            ))}
          </div>
          <button
            aria-label="Next cover"
            disabled={index === items.length - 1}
            onClick={() => show(index + 1)}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-line disabled:opacity-30"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
