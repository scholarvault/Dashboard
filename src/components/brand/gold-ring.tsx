/**
 * The Gold member's ring (17 Dec 2026): a gold gradient that turns slowly around the photo, with a thin gap in the
 * page colour so the face stays clean. `on` false renders the photo as it is. CSS in index.css (.sv-gold-ring);
 * still under reduced motion.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function GoldRing({ on, children, className, thick = false }: { on: boolean; children: ReactNode; className?: string; thick?: boolean }) {
  if (!on) return <>{children}</>;
  return (
    <span className={cn("sv-gold-ring", thick && "sv-gold-ring-thick", className)} title="Gold member">
      {children}
    </span>
  );
}
