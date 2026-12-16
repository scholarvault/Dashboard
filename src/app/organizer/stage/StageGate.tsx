/**
 * Virtual Stage, by who is asking. The platform admin (and the team) get ScholarVault's stage, which runs on the
 * platform's own Cloudflare account and is already connected. Every other organizer connects their own provider.
 * The Worker enforces the same split: only the admin opens rooms and hosts on the platform account.
 */
import { lazy, Suspense } from "react";
import { useIsAdmin } from "@/app/api";
import { BringYourOwnVideo } from "./BringYourOwnVideo";

const PlatformStage = lazy(() => import("@/preview/organizer/OrganizerPages").then((m) => ({ default: m.StagesPage })));
const Wait = () => <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />;

export function StageGate() {
  const admin = useIsAdmin();
  if (admin === undefined) return <Wait />;
  if (!admin) return <BringYourOwnVideo />;
  return (
    <Suspense fallback={<Wait />}>
      <PlatformStage />
    </Suspense>
  );
}
