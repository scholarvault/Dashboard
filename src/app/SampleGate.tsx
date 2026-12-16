/**
 * Sample content is for the creator only (rule set 12 Dec 2026): it shows when the Demo data switch is on, and that
 * switch exists only on the development server. Everywhere else, real users and the creator with demo off, a page
 * that isn't wired to real records yet says so plainly instead of showing invented data.
 *
 * Wrap any page or panel whose content is a sample in <SampleGate>. When the page is wired to real data, remove the
 * gate and render the real thing.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Database } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { useDemo } from "./demo";

export function useSamples() {
  const [demo] = useDemo();
  return demo;
}

export function SampleGate({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return useSamples() ? <>{children}</> : <>{fallback}</>;
}

/** Inside a workspace: the page exists, its records aren't connected yet. */
export function NotConnected({ what, line }: { what: string; line?: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-line bg-surface px-6 py-12 text-center shadow-card">
      <span className="grid size-10 place-items-center rounded-full bg-sunken text-ink-2">
        <Database className="size-4" />
      </span>
      <p className="mt-3 text-[14px] font-semibold text-ink">{what} will show your real records</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{line ?? "This page is being connected to your conference's data. Until then it shows nothing rather than examples."}</p>
    </div>
  );
}

/** A public page (a conference, a paper, a certificate) that isn't served from real records yet. */
export function PublicNotConnected() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-5 text-center text-ink">
      <div className="max-w-sm">
        <Logo size={36} label="wide" className="justify-center" />
        <p className="mt-6 text-[16px] font-semibold">This page isn't available here yet</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-3">It is being connected to ScholarVault's records. If you followed a link to a conference, paper or certificate, open it on app.scholarvault.in for now.</p>
        <Link to="/sign-in" className="mt-5 inline-flex h-9 items-center rounded-full border border-line bg-surface px-4 text-[13px] font-medium text-ink hover:bg-sunken">
          Go to ScholarVault
        </Link>
      </div>
    </div>
  );
}
