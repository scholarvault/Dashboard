/**
 * A researcher's public showcase (/s/<slug>), sample: the shelf of three,
 * then the rest of the record, each line saying how it is known to be true.
 * Issued certificates link to their own check page. Hidden items and
 * participation (unless shown) never appear.
 *
 * Sample: the showcase lives in this browser, for the local sample viewer.
 * With real data on: a showcase_items table and the credentials, read on the
 * Worker by slug, with the owner's choice to publish.
 */
import { publicProfile, useProfileSettings } from "@/app/profile/settings";
import { useEffect, useMemo } from "react";
import { useParams } from "@tanstack/react-router";
import { ArrowUpRight, ShieldCheck, UserRoundX } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useProfile } from "@/app/profile/profile";
import { usePrivacy } from "@/app/settings/privacy";
import { credentialUrl } from "@/app/public/records";
import { PublicFrame } from "@/app/public/PublicFrame";
import { ICON, KIND, loadSaved, PROOF, publicShowcase, SHOWCASE_SLUG, type Item } from "@/app/research/ShowcasePage";

const OWNER = "shyam@example.edu";

export function PublicShowcase() {
  const { slug } = useParams({ strict: false }) as { slug: string };
  const [demo] = useDemo();
  // What the public sees: fields set to organizers-only or only-you are left out (profile settings, 17 Dec 2026).
  const vis = useProfileSettings();
  const ownProfile = useProfile();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profile = useMemo(() => publicProfile(ownProfile, vis.seen), [ownProfile, vis.settings]);
  const priv = usePrivacy();
  // A private Showcase answers like a missing one, so nobody can tell it exists (Settings → Privacy and data).
  const found = demo && slug === SHOWCASE_SLUG && priv.showcase;
  // Search engines: asked not to list it unless its owner allowed them to.
  useEffect(() => {
    if (found && priv.indexing) return;
    const meta = Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" });
    document.head.append(meta);
    return () => meta.remove();
  }, [found, priv.indexing]);
  const { shelf, rest } = found ? publicShowcase(OWNER, demo, loadSaved()) : { shelf: [], rest: [] };
  const url = typeof location !== "undefined" ? location.href : "";

  if (!found)
    return (
      <PublicFrame width="sm">
        <div className="mx-auto mt-16 flex max-w-sm flex-col items-center text-center">
          <span className="grid size-11 place-items-center rounded-2xl bg-sunken text-ink-3">
            <UserRoundX className="size-5" />
          </span>
          <p className="mt-4 text-[15px] font-semibold text-ink">No showcase at this address</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">The link may be mistyped, or its owner hasn't published one.</p>
        </div>
      </PublicFrame>
    );

  return (
    <PublicFrame width="md">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 py-8">
        <header className="flex flex-col gap-1.5">
          <span className="self-start rounded-full bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-ink-3">Sample page</span>
          <h1 className="text-[26px] font-semibold tracking-tight text-ink">{profile.printName || "Shyam R"}</h1>
          <p className="text-[13.5px] text-ink-2">{[profile.title, profile.department, profile.institution].filter(Boolean).join(" · ")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-wash px-2 py-0.5 text-[11px] font-medium text-ok">
              <ShieldCheck className="size-3" /> {[...shelf, ...rest].filter((i) => i.proof === "issued" || i.proof === "checked").length} items issued or checked by ScholarVault
            </span>
            <CopyButton text={url} label="Copy this page's link" variant="outline" size="sm" showLabel />
          </div>
        </header>

        {shelf.length > 0 && (
          <section>
            <h2 className="mb-2.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Featured</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {shelf.map((it) => (
                <Featured key={it.id} it={it} />
              ))}
            </div>
          </section>
        )}

        {rest.length > 0 && (
          <section>
            <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">Also on the record</h2>
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {rest.map((it) => (
                <Row key={it.id} it={it} />
              ))}
            </ul>
          </section>
        )}

        <footer className="flex flex-col gap-1.5 border-t border-line pt-4 text-[11.5px] text-ink-3">
          {(Object.keys(PROOF) as (keyof typeof PROOF)[]).map((p) => (
            <p key={p}>
              <b className="font-medium text-ink-2">{PROOF[p].label}.</b> {PROOF[p].say}
            </p>
          ))}
        </footer>
      </div>
    </PublicFrame>
  );
}

function Proof({ it }: { it: Item }) {
  return <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[10.5px] font-medium", PROOF[it.proof].tone)}>{(it.proof === "issued" || it.proof === "checked") && <ShieldCheck className="size-3" />}{PROOF[it.proof].label}</span>;
}

function Featured({ it }: { it: Item }) {
  const Icon = ICON[it.kind];
  return (
    <article className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <span className="grid size-9 place-items-center rounded-xl bg-sunken text-ink-2">
        <Icon className="size-4" />
      </span>
      <p className="text-[13.5px] font-semibold leading-snug text-ink">{it.title}</p>
      <p className="text-[11.5px] text-ink-3">
        {KIND[it.kind]} · {it.by} · {it.year}
      </p>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        <Proof it={it} />
        {it.check && <CheckLink n={it.check} />}
      </div>
    </article>
  );
}

function Row({ it }: { it: Item }) {
  const Icon = ICON[it.kind];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-3" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">{it.title}</p>
        <p className="text-[11.5px] text-ink-3">
          {KIND[it.kind]} · {it.by} · {it.year}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Proof it={it} />
          {it.check && <CheckLink n={it.check} />}
        </div>
      </div>
    </li>
  );
}

const CheckLink = ({ n }: { n: string }) => (
  <a href={credentialUrl(n)} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
    Check {n} <ArrowUpRight className="size-3" />
  </a>
);
