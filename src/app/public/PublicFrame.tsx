/**
 * The frame every public page shares: a slim bar (ScholarVault or the
 * conference's mark, and who is looking), the page, a footer of the public
 * tools, a cookie strip that defaults to essentials only, and an error
 * boundary that gives a reference to quote. Sample-only: a small "Preview"
 * pill to look at the page as a guest or in another state.
 */
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Cookie, Eye, RotateCcw, TriangleAlert } from "lucide-react";
import { CookieConsent, type CookieChoices } from "@/components/hairline/cookie-consent";
import { DropdownMenu, type MenuEntry } from "@/components/hairline/dropdown-menu";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CLERK_ON } from "@/app/clerk";
import { useDemo } from "@/app/demo";
import { useViewer, ViewerChip } from "@/app/conference/viewer";
import { WorkspaceReturn } from "@/app/conference/navigation";
import { FlowBell, FlowToasts } from "@/app/flow/FlowLayer";
import { setPreview, usePreview } from "./preview";

/** A signed-in author gets their inbox and its toasts on public pages too. */
function AuthorInbox() {
  const v = useViewer();
  const [demo] = useDemo();
  if (!v.signedIn || !demo) return null;
  return (
    <>
      <FlowBell side="author" />
      <FlowToasts side="author" />
    </>
  );
}

export type PreviewStates = { page: string; label: string; options: { value: string; label: string }[] };

export function PublicFrame({ children, mark, width = "md", states, conferenceNavigation }: { children: ReactNode; mark?: { text: string; name: string; to?: string }; width?: "sm" | "md" | "lg"; states?: PreviewStates; conferenceNavigation?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
          {mark ? (
            <a href={mark.to ?? "#"} className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-ink text-[9px] font-bold text-paper">{mark.text}</span>
              <span className="truncate">{mark.name}</span>
            </a>
          ) : (
            <Logo size={24} />
          )}
          <span className="ml-auto" />
          <SamplePreview states={states} />
          <AuthorInbox />
          <ViewerChip />
        </div>
        {conferenceNavigation && <WorkspaceReturn />}
      </header>
      <main className={cn("mx-auto w-full flex-1 px-4 pb-20 pt-6 sm:px-6 sm:pt-10", { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-5xl" }[width])}>
        <PublicErrorBoundary>{children}</PublicErrorBoundary>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 text-[11px] text-ink-3 sm:px-6">
          <span className="flex items-center gap-1.5">
            <Logo size={14} label={false} /> Hosted on ScholarVault
          </span>
          <span className="ml-auto" />
          <Link to="/v/$number" params={{ number: "check" }} className="hover:text-ink">
            Check a certificate
          </Link>
          <Link to="/p/$reference" params={{ reference: "find" }} className="hover:text-ink">
            Find a paper
          </Link>
          <CookieLink />
        </div>
      </footer>
    </div>
  );
}

/* ── cookies: essentials only until someone says otherwise ─── */

const COOKIES = "sv:cookies";
const CATEGORIES = [
  { id: "necessary", label: "Necessary", description: "Sign-in, security, and remembering this choice.", required: true },
  { id: "analytics", label: "Analytics", description: "Optional Google Analytics counts visits, successful research steps and verified purchases. No manuscript text or search terms are included in these custom events." },
];
let openConsent: (() => void) | null = null;

export function CookieLink() {
  return (
    <button type="button" onClick={() => openConsent?.()} className="hover:text-ink">
      Cookie choices
    </button>
  );
}

export function CookieStrip() {
  const [saved, setSaved] = useState(() => {try{return typeof localStorage !== "undefined" && !!localStorage.getItem(COOKIES)}catch{return false}});
  const [open, setOpen] = useState(false);
  openConsent = () => setOpen(true);
  const save = async (choices: CookieChoices) => {
    try{localStorage.setItem(COOKIES, JSON.stringify(choices))}catch{}
    window.dispatchEvent(new Event("sv:analytics-consent"));
    setSaved(true);
    setTimeout(() => setOpen(false), 700);
  };
  if (open)
    return (
      <div data-cookie-strip className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-4 sm:bottom-4">
        <div className="relative">
          <CookieConsent categories={CATEGORIES} defaultValue={(()=>{try{return {necessary:true,analytics:JSON.parse(localStorage.getItem(COOKIES)||"null")?.analytics===true}}catch{return {necessary:true,analytics:false}}})()} onSave={save} title="Cookies on this page" description="Only what the page needs is on. Analytics stays off unless you turn it on." name="Crumb" />
          <button type="button" onClick={() => setOpen(false)} className="absolute right-4 top-4 z-20 rounded-md bg-paper/80 px-2 py-0.5 text-[11px] text-ink-2 hover:bg-paper">
            Close
          </button>
        </div>
      </div>
    );
  if (saved) return null;
  return (
    <div data-cookie-strip className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-card backdrop-blur animate-[ui-fade-up_.3s_ease-out] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm">
      <Cookie className="size-4 shrink-0 text-ink-3" />
      <p className="min-w-0 flex-1 text-[12px] leading-snug text-ink-2">Essential cookies only. Optional analytics stays off unless you allow it.</p>
      <Button size="xs" variant="ghost" onClick={() => setOpen(true)}>
        Choose
      </Button>
      <Button size="xs" onClick={() => save({ necessary: true, analytics: false })}>
        OK
      </Button>
    </div>
  );
}

/* ── errors: say what happened and give a reference ──────── */

class PublicErrorBoundary extends Component<{ children: ReactNode }, { ref: string | null }> {
  state = { ref: null as string | null };
  static getDerivedStateFromError() {
    // The reference is what support asks for. With Sentry wired, it becomes the event id.
    return { ref: `ERR-${Math.random().toString(36).slice(2, 8).toUpperCase()}` };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[public page]", this.state.ref, error, info.componentStack);
  }
  render() {
    if (!this.state.ref) return this.props.children;
    return <ErrorState reference={this.state.ref} onRetry={() => this.setState({ ref: null })} />;
  }
}

export function ErrorState({ reference, onRetry, title = "This page hit a problem", line = "Nothing you entered was lost on our side. Try again; if it keeps happening, send us the reference below." }: { reference: string; onRetry?: () => void; title?: string; line?: string }) {
  return (
    <div className="mx-auto mt-10 flex max-w-sm flex-col items-center text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-bad-wash text-bad">
        <TriangleAlert className="size-5" />
      </span>
      <p className="mt-4 text-lg font-semibold">{title}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{line}</p>
      <p className="num mt-3 rounded-md bg-sunken px-2 py-1 text-xs text-ink-2">Reference {reference}</p>
      {onRetry && (
        <Button size="sm" className="mt-4" onClick={onRetry}>
          <RotateCcw /> Try again
        </Button>
      )}
      <p className="mt-3 text-[11px] text-ink-3">Error reports are not connected in this build, so the reference is local.</p>
    </div>
  );
}

/* ── sample-only preview pill ────────────────────────────── */

function SamplePreview({ states }: { states?: PreviewStates }) {
  const p = usePreview();
  const [demo] = useDemo();
  if (CLERK_ON && !demo) return null;
  const items: MenuEntry[] = [
    ...(!CLERK_ON
      ? ([
          { type: "label", label: "Look at it as" },
          { type: "checkbox", id: "as-member", label: "Signed in (Shyam R)", checked: p.as === "member", onCheckedChange: () => setPreview({ as: "member" }) },
          { type: "checkbox", id: "as-guest", label: "A guest, signed out", checked: p.as === "guest", onCheckedChange: () => setPreview({ as: "guest" }) },
        ] as MenuEntry[])
      : []),
    ...(states
      ? ([
          { type: "separator" },
          { type: "label", label: states.label },
          ...states.options.map((o) => ({ type: "checkbox", id: `st-${o.value}`, label: o.label, checked: (p.state[states.page] ?? states.options[0].value) === o.value, onCheckedChange: () => setPreview({ state: { [states.page]: o.value } }) })),
        ] as MenuEntry[])
      : []),
  ];
  if (!items.length || !demo) return null;
  return (
    <div>
      <DropdownMenu
        side="bottom"
        align="end"
        minWidth={220}
        items={items}
        trigger={
          <button type="button" aria-label="Sample preview" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-2.5 text-[11px] font-medium text-ink-2 hover:bg-sunken">
            <Eye className="size-3.5" /> <span className="hidden sm:inline">Sample preview</span>
          </button>
        }
      />
    </div>
  );
}
