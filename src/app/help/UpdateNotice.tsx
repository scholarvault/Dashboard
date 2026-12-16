/**
 * After an update: one small card, once, in the corner (above the dock on
 * phones). It never blocks the page and never shows:
 *   - on someone's first visit (they get the product, not a changelog),
 *   - on the What's new page itself,
 *   - while a dialog, sheet or menu is open, or in the first moments of a
 *     page (it waits 1.8 s, then for the page to be free),
 *   - for an update not marked `notify` (small fixes only get the dot).
 *
 * "See what's new" opens the page; × dismisses. Both mark the update seen
 * (markSeen), which also clears the sidebar dot. "Later" hides it for this
 * session only. Esc is Later.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { highlightsFor, LATEST, markSeen, RELEASE, useSeen, type Space } from "./releases";
import { useIsAdmin } from "@/app/api";

const LATER = "sv:new:later";
/** Something open on screen: a dialog, sheet, menu or list. A closed drawer (inert, off screen) doesn't count. */
export const busy = () =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="sheet-popup"]')].some((el) => {
    if (el.closest("[inert]")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
  });

export function UpdateNotice({ space, page }: { space: string; page: string }) {
  const seen = useSeen();
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  const admin = useIsAdmin() === true;
  const highlights = highlightsFor(space as Space, admin);
  // Nothing new for this workspace: no notice (the seen mark still updates on the page).
  const due = RELEASE.notify && seen !== LATEST && page !== "new" && highlights.length > 0;

  useEffect(() => {
    if (seen === "") return void markSeen("first-visit");
    if (!due || sessionStorage.getItem(LATER) === LATEST) return setShow(false);
    let t = window.setTimeout(function wait() {
      if (busy()) t = window.setTimeout(wait, 1500);
      else setShow(true);
    }, 1800);
    return () => window.clearTimeout(t);
  }, [due, seen]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && later();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const later = () => (sessionStorage.setItem(LATER, LATEST), setShow(false));
  const dismiss = () => (setShow(false), markSeen("dismissed"));
  const open = () => (setShow(false), markSeen("clicked"), navigate({ to: "/$space/$page", params: { space, page: "new" } }));

  return (
    <AnimatePresence>
      {show && (
        <motion.aside
          data-update-notice=""
          role="status"
          aria-label={`New in ScholarVault: ${RELEASE.name}`}
          initial={{ opacity: 0, y: 24, scale: 0.96, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 16, scale: 0.97, filter: "blur(3px)", transition: { duration: 0.18 } }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+92px)] z-40 mx-auto max-w-sm overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_24px_60px_-24px_rgba(27,26,23,.45)] md:inset-x-auto md:bottom-5 md:right-5 md:mx-0 md:w-[360px]"
        >
          <div className="flex items-start gap-3 px-4 pb-2 pt-4">
            <span className="relative mt-0.5 grid size-2 shrink-0 place-items-center">
              <span className="absolute size-2 animate-ping rounded-full bg-brand/60 motion-reduce:hidden" />
              <span className="size-2 rounded-full bg-brand" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-ink-3">New in ScholarVault · {RELEASE.name}</p>
              <p className="mt-0.5 text-[14px] font-semibold text-ink">{highlights.length} new things to try</p>
            </div>
            <button type="button" onClick={dismiss} aria-label="Dismiss: I've seen it" className="-mr-1 -mt-1 grid size-7 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-sunken hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          <ul className="flex flex-col px-2">
            {highlights.map((h, i) => {
              const Icon = h.icon;
              return (
                <motion.li key={h.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 + i * 0.07 }}>
                  <button type="button" onClick={() => (setShow(false), markSeen("clicked"), navigate({ to: "/$space/$page", params: { space: h.space, page: h.page } }))} className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-sunken/70">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">{h.title}</span>
                      <span className="block truncate text-[11px] text-ink-3">{h.line}</span>
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                </motion.li>
              );
            })}
          </ul>
          <div className="mt-1 flex items-center gap-2 border-t border-line px-4 py-2.5">
            <button type="button" onClick={later} className="text-[12px] font-medium text-ink-3 hover:text-ink">
              Later
            </button>
            <Button size="sm" className="ml-auto" onClick={open}>
              See what's new
            </Button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
