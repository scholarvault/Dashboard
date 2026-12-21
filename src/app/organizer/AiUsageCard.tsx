import {useTokenGetter} from "@/app/api";
"use client";

/**
 * What the researcher chat is costing, for the organizer.
 *
 * The number that matters is rupees against the Sarvam grant, not turns: a
 * turn is cheap, a thousand turns is not. The meter is hairline's
 * `usage-meter`, so it turns amber at a fifth left and red at the grant.
 */
import * as React from "react";
import { Coins, TriangleAlert } from "lucide-react";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { cn } from "@/lib/utils";

type Summary = {
  turns: number;
  users: number;
  total_paise: number;
  total_credits: number;
  prompt_tokens: number;
  completion_tokens: number;
  cached_tokens: number;
};

type Row = { user_id: string; name?: string | null; turns: number; paise: number; credits: number; last_turn_at: string | null };
type Alert = { id: string; title: string; body: string; created_at: string; read_at: string | null };

type Payload = { summary: Summary; byUser: Row[]; alerts: Alert[]; grantPaise: number };

const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function AiUsageCard({ className }: { className?: string }) {
  const token=React.useRef(useTokenGetter());
  const [data, setData] = React.useState<Payload | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    token.current().then(t=>fetch("/api/organizer/ai-usage",{headers:t?{Authorization:"Bearer "+t}:{}}))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Payload) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [token]);

  if (failed) {
    return (
      <div className={cn("rounded-xl border border-line bg-surface p-4", className)}>
        <p className="text-[13px] font-semibold text-ink">AI spend</p>
        <p className="mt-1 text-xs text-ink-3">The usage breakdown is temporarily unavailable.</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className={cn("rounded-xl border border-line bg-surface p-4", className)}>
        <p className="text-[13px] font-semibold text-ink">AI spend</p>
        <p className="mt-1 text-xs text-ink-3">Reading the ledger…</p>
      </div>
    );
  }

  const spent = Number(data.summary.total_paise ?? 0);
  const grant = data.grantPaise;

  return (
    <div className={cn("flex flex-col gap-4 rounded-xl border border-line bg-surface p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Coins className="size-4 text-brand" /> Researcher chat spend
          </p>
          <p className="mt-0.5 text-xs text-ink-3">
            {data.summary.turns.toLocaleString("en-IN")} {data.summary.turns === 1 ? "turn" : "turns"} by {data.summary.users.toLocaleString("en-IN")} {data.summary.users === 1 ? "person" : "people"}, measured from Sarvam's own token counts.
          </p>
        </div>
        <p className="shrink-0 font-mono text-sm text-ink">{inr(spent)}</p>
      </div>

      <UsageMeter
        used={Math.round(spent) / 100}
        limit={Math.round(grant) / 100}
        unit="rupees"
        label="Sarvam grant"
        lowAt={0.2}
      />

      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Prompt tokens" value={data.summary.prompt_tokens} />
        <Stat label="Cached" value={data.summary.cached_tokens} />
        <Stat label="Completion" value={data.summary.completion_tokens} />
      </div>

      {data.byUser.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Heaviest users</p>
          {data.byUser.slice(0, 5).map((u) => (
            <div key={u.user_id} className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate text-ink-2">{u.name ?? u.user_id}</span>
              <span className="shrink-0 text-ink-3">
                {u.turns} {u.turns === 1 ? "turn" : "turns"} · {inr(Number(u.paise))}
              </span>
            </div>
          ))}
        </div>
      )}

      {data.alerts.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-50/70 p-3">
          {data.alerts.map((a) => (
            <div key={a.id} className="flex gap-2">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <div>
                <p className="text-xs font-semibold text-ink">{a.title}</p>
                <p className="text-[11px] leading-4 text-ink-2">{a.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-sunken px-2 py-1.5">
      <p className="font-mono text-[13px] text-ink">{value.toLocaleString("en-IN")}</p>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}
