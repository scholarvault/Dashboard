/**
 * Install ScholarVault (16 Dec 2026): one sheet that knows the device. The story first (what the app is, in four
 * slides: phone screenshots on a phone, the app on a computer), then the one way to install here:
 *   Chrome, Edge, Samsung, Opera  → Install (the browser's own prompt)
 *   iPhone and iPad               → Share → Add to Home Screen → Add, drawn step by step
 *   Safari on a Mac               → File → Add to Dock
 *   other Android browsers        → the browser's menu → Install app
 *   Firefox on a computer         → open it in Chrome or Edge (copy the link)
 * Also: the reminder toast (at most three times, days apart) and the first-launch welcome in the installed app.
 * Pieces: coss Dialog and Button, Hairline toast, own layout; story images in public/install (scripts/gen-install-story.mjs).
 */
import { whenCalm } from "@/lib/calm";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Download, EllipsisVertical, MonitorDown, Plus, Share, SquarePlus } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { getInstall, neverAskInstall, noteNudgeShown, promptInstall, shouldNudge, useInstall, type InstallState } from "./pwa";
import { askNotifications, subscribePush } from "./permissions";
import { useTokenGetter } from "@/app/api";

/* ── open / close from anywhere (Settings, the toast, the account menu) ── */
let open = false;
const subs = new Set<() => void>();
export function openInstall() {
  open = true;
  subs.forEach((s) => s());
}
function setOpen(v: boolean) {
  open = v;
  subs.forEach((s) => s());
}
const useOpen = () => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => open, () => false);

/** The story, four slides. Images: public/install/<narrow|wide>-<n>.jpg. */
const STORY = [
  { title: "One academic ecosystem", line: "Research, review and run conferences: one account, one place." },
  { title: "Your research workspace", line: "Papers from submission to certificate, your record and your Vault." },
  { title: "AI that cites its sources", line: "Checks conferences, audits references, finds papers, drafts with you." },
  { title: "Run a conference end to end", line: "Calls, reviews, letters, payments, the stage and certificates." },
];

function Story({ wide }: { wide: boolean }) {
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const form = wide ? "wide" : "narrow";
  return (
    <div>
      <div
        ref={strip}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
        data-no-drag
      >
        {STORY.map((s, i) => (
          <figure key={s.title} className="w-full shrink-0 snap-center">
            <div className={cn("overflow-hidden rounded-2xl border border-line bg-sunken", wide ? "aspect-[16/9]" : "mx-auto aspect-[9/16] max-h-[340px]")}>
              <img src={`/install/${form}-${i + 1}.jpg`} alt={s.title} loading="lazy" className="size-full object-cover object-top" />
            </div>
            <figcaption className="mt-2 text-center">
              <p className="text-[13.5px] font-semibold text-ink">{s.title}</p>
              <p className="text-[12px] text-ink-3">{s.line}</p>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="mt-2 flex justify-center gap-1.5">
        {STORY.map((s, i) => (
          <button
            key={s.title}
            type="button"
            aria-label={`Slide ${i + 1}: ${s.title}`}
            onClick={() => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" })}
            className={cn("h-1.5 rounded-full transition-all", at === i ? "w-5 bg-ink" : "w-1.5 bg-line-strong")}
          />
        ))}
      </div>
    </div>
  );
}

function Step({ n, icon, children }: { n: number; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-xl bg-sunken/60 px-3 py-2.5">
      <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-paper">{n}</span>
      <span className="min-w-0 flex-1 text-[13px] text-ink">{children}</span>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink-2 [&_svg]:size-4">{icon}</span>
    </li>
  );
}

function HowTo({ s, onDone }: { s: InstallState; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  if (s.installed)
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ok-wash px-3 py-2.5 text-[13px] font-medium text-ok">
        <Check className="size-4" /> ScholarVault is installed on this device.
      </p>
    );
  if (s.method === "prompt")
    return (
      <Button
        className="h-11 w-full text-[14px]"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await promptInstall();
          setBusy(false);
          if (ok) {
            toast.success("Installed", { description: s.mobile ? "Find ScholarVault on your home screen." : "Open it from your Start menu, Dock or desktop." });
            onDone();
          }
        }}
      >
        {s.mobile ? <Download /> : <MonitorDown />} Install ScholarVault
      </Button>
    );
  if (s.method === "ios-share")
    return (
      <ol className="flex flex-col gap-1.5">
        <Step n={1} icon={<Share />}>
          Tap <b className="font-semibold">Share</b> {s.browser === "safari" ? "in Safari's toolbar" : "in the address bar"}
        </Step>
        <Step n={2} icon={<SquarePlus />}>
          Choose <b className="font-semibold">Add to Home Screen</b>
        </Step>
        <Step n={3} icon={<Plus />}>
          Tap <b className="font-semibold">Add</b>. ScholarVault opens full screen from its icon.
        </Step>
      </ol>
    );
  if (s.method === "mac-dock")
    return (
      <ol className="flex flex-col gap-1.5">
        <Step n={1} icon={<EllipsisVertical />}>
          In Safari's menu bar, open <b className="font-semibold">File</b>
        </Step>
        <Step n={2} icon={<SquarePlus />}>
          Choose <b className="font-semibold">Add to Dock</b>, then Add
        </Step>
      </ol>
    );
  if (s.method === "desktop-menu")
    return (
      <ol className="flex flex-col gap-1.5">
        <Step n={1} icon={<MonitorDown />}>
          Click the <b className="font-semibold">install icon</b> at the right of the address bar
        </Step>
        <Step n={2} icon={<EllipsisVertical />}>
          No icon? Open the {s.browser === "edge" ? "··· menu → Apps" : "⋮ menu → Cast, save and share"} → <b className="font-semibold">Install ScholarVault</b>
        </Step>
      </ol>
    );
  if (s.method === "android-menu")
    return (
      <ol className="flex flex-col gap-1.5">
        <Step n={1} icon={<EllipsisVertical />}>
          Open the browser's <b className="font-semibold">menu</b> (⋮)
        </Step>
        <Step n={2} icon={<Download />}>
          Tap <b className="font-semibold">Install app</b> or <b className="font-semibold">Add to Home screen</b>
        </Step>
      </ol>
    );
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 px-3 py-2.5 text-[13px] text-ink-2">
      This browser can't install apps. Open ScholarVault in Chrome or Edge, then install from there.
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => void navigator.clipboard?.writeText(location.origin).then(() => toast.success("Link copied"))}
      >
        <Copy /> Copy the link
      </Button>
    </div>
  );
}

export function InstallSheet() {
  const isOpen = useOpen();
  const s = useInstall();
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <img src="/icons/icon-192.png" alt="" className="size-12 rounded-2xl shadow-card" />
            <div className="min-w-0">
              <DialogTitle>Install ScholarVault</DialogTitle>
              <DialogDescription>Its own icon, full screen, quicker to open, and it copes with a weak connection.</DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Story wide={!s.mobile} />
          <HowTo s={s} onDone={() => setOpen(false)} />
          {!s.installed && (
            <button
              type="button"
              onClick={() => {
                neverAskInstall();
                setOpen(false);
              }}
              className="self-center text-[12px] text-ink-3 hover:text-ink"
            >
              Don't remind me again
            </button>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * Mounted once in the app shell: the sheet, the reminder toast (at most three times, three days apart, from the
 * second visit), and, the first time the installed app opens, a welcome that offers notifications.
 */
export function InstallLayer({offerAlerts=false}:{offerAlerts?:boolean}) {
  const [offer,setOffer]=useState(false);
  const [asking,setAsking]=useState(false);
  const s = useInstall();
  const getToken = useTokenGetter();
  // Alerts already allowed: keep this device's push subscription current (it can be renewed by the browser).
  useEffect(() => {
    const t = window.setTimeout(() => void getToken().then((tok) => subscribePush(tok)), 6000);
    return () => window.clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The reminder and the welcome wait their turn with the other notices (src/lib/calm.ts).
  useEffect(
    () =>
      whenCalm(
        "install-reminder",
        () => {
      if (!shouldNudge()) return;
      noteNudgeShown();
      const ios = getInstall().method === "ios-share";
      toast("Install ScholarVault", {
        description: ios ? "Add it to your Home Screen: full screen, one tap away." : "Its own icon and window, quicker to open.",
        action: { label: ios ? "Show me how" : "Install", onClick: openInstall },
        duration: 12_000,
      });
        },
        { after: 60_000, holdFor: 12_000 },
      ),
    [],
  );
  useEffect(()=>{
    if(!offerAlerts||(s.os==="ios"&&!s.installed)||typeof Notification==="undefined"||Notification.permission!=="default"||!("PushManager" in window)||!("serviceWorker" in navigator))return;
    const key="sv:alerts-offered:1";
    try {if(localStorage.getItem(key))return}catch{return}
    return whenCalm("alerts-offer",()=>{
      if(Notification.permission!=="default")return;
      try {localStorage.setItem(key,"1")}catch{return}
      setOffer(true);
    },{after:8000,holdFor:14000});
  },[s.installed,s.os,offerAlerts]);
  return <><InstallSheet />
    <Dialog open={offer&&offerAlerts} onOpenChange={v=>{if(!asking)setOffer(v)}}>
      <DialogPopup className="max-w-sm p-5">
        <DialogTitle>Get alerts on this device?</DialogTitle>
        <DialogDescription className="mt-2 text-sm text-ink-2">Find out when a submission decision, review or payment needs you. You can also enable alerts later in Settings → App.</DialogDescription>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button disabled={asking} variant="ghost" onClick={()=>setOffer(false)}>Not now</Button>
          <Button disabled={asking} onClick={async()=>{
            setAsking(true);
            const state=await askNotifications(getToken);
            setAsking(false);setOffer(false);
            if(state==="granted")toast.success("Alerts are on");
            if(state==="unlinked")toast.error("Alerts couldn’t connect. Try again in Settings → App.");
            if(state==="denied")toast.info("Alerts are off. You can change this in device settings.");
          }}>{asking?"Connecting…":"Enable alerts"}</Button>
        </div>
      </DialogPopup>
    </Dialog></>;
}
