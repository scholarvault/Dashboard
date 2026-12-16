/**
 * Add your ORCID iD (16 Dec 2026): the way into "Your research in numbers", which reads OpenAlex by the iD on your
 * profile. Two ways, one dialog (coss Dialog, coss Tabs):
 *
 *   Enter it    type or paste the iD (or the orcid.org link); it's checked against ORCID's public record as you
 *               type: the name on it, the works OpenAlex has, and a warning when that name isn't yours.
 *   Find me     OpenAlex authors with your profile name who have an ORCID iD, your institution first. Several
 *               people share most names, so each row shows institution and works, and you pick only yourself.
 *
 * Saving changes only orcid_id on your profile (POST /api/me/orcid). There are no ORCID sign-in keys yet, so this
 * is typed, not "Sign in with ORCID"; the check is what makes it trustworthy.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, Loader2, Search } from "lucide-react";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTokenGetter } from "@/app/api";
import { cn } from "@/lib/utils";

type Check = { ok: true; orcid: string; name: string | null; works: number; citations: number; institution: string | null; matches: boolean | null } | { ok: false; error: string };
type Person = { orcid: string; name: string; works: number; citations: number; institution: string | null };

export function OrcidConnect({ open, onOpenChange, tab: start = "enter" }: { open: boolean; onOpenChange: (o: boolean) => void; tab?: "enter" | "find" }) {
  const token = useTokenGetter();
  const qc = useQueryClient();
  const [tab, setTab] = useState(start);
  const [value, setValue] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [findError, setFindError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const get = async <T,>(path: string, body?: unknown): Promise<T> => {
    const t = await token();
    const r = await fetch(`/api/me/${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new Error(j.error ?? `The server answered ${r.status}`);
    return j;
  };

  useEffect(() => {
    if (open) setTab(start);
  }, [open, start]);

  // Check as you type, once it looks like a whole iD.
  useEffect(() => {
    const id = value.trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, "");
    setCheck(null);
    if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dXx]$/.test(id)) return;
    setChecking(true);
    const t = window.setTimeout(() => {
      void get<Check>(`orcid/check?id=${encodeURIComponent(id)}`)
        .then(setCheck)
        .catch((e) => setCheck({ ok: false, error: e instanceof Error ? e.message : "Couldn't check it" }))
        .finally(() => setChecking(false));
    }, 350);
    return () => window.clearTimeout(t);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find me: asked once, when the tab is first opened.
  useEffect(() => {
    if (!open || tab !== "find" || people || findError) return;
    void get<{ ok: boolean; people?: Person[]; error?: string }>("orcid/suggest")
      .then((j) => (j.ok ? setPeople(j.people ?? []) : setFindError(j.error ?? "Nothing came back.")))
      .catch((e) => setFindError(e instanceof Error ? e.message : "Couldn't search"));
  }, [open, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (orcid: string) => {
    setSaving(orcid);
    try {
      const j = await get<{ name: string | null; works: number }>("orcid", { id: orcid });
      toast.success("ORCID iD added", { description: `${j.works.toLocaleString("en-IN")} works found. Your numbers fill in now.` });
      void qc.invalidateQueries();
      onOpenChange(false);
      setValue("");
    } catch (e) {
      toast.error("Couldn't save it", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-[#a6ce39]/15 text-[13px] font-bold text-[#5f7d12]">iD</span>
          <DialogTitle>Add your ORCID iD</DialogTitle>
          <DialogDescription>Your papers, citations and h-index come from OpenAlex by this iD, checked against each other.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <div role="tablist" aria-label="How to add it" className="grid grid-cols-2 gap-1 rounded-xl bg-sunken p-1 text-[12.5px] font-medium">
            {(
              [
                ["enter", "Enter it"],
                ["find", "Find me"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("rounded-lg py-1.5 transition-colors", tab === id ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink")}>
                {label}
              </button>
            ))}
          </div>

          {tab === "enter" ? (
            <div className="flex flex-col gap-2">
              <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="0000-0002-1234-5678" aria-label="Your ORCID iD" autoComplete="off" spellCheck={false} className="font-mono tracking-wide pointer-coarse:text-base" />
              <p className="text-[11.5px] text-ink-3">
                It's on your page at orcid.org, under your name. No iD yet?{" "}
                <a href="https://orcid.org/register" target="_blank" rel="noreferrer" className="font-medium text-ink underline-offset-2 hover:underline">
                  Get one free
                </a>
                .
              </p>
              {checking && (
                <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                  <Loader2 className="size-3.5 animate-spin" /> Checking with ORCID and OpenAlex
                </p>
              )}
              {check && !check.ok && <p className="rounded-lg bg-bad-wash/70 px-3 py-2 text-[12px] text-bad">{check.error}</p>}
              {check?.ok && (
                <div className={cn("rounded-xl border p-3", check.matches === false ? "border-warn/40 bg-warn-wash/50" : "border-ok/30 bg-ok-wash/50")}>
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                    {check.matches === false ? <AlertTriangle className="size-4 text-warn" /> : <BadgeCheck className="size-4 text-ok" />}
                    {check.name ?? "Name not public"}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-ink-2">
                    {[check.institution, `${check.works.toLocaleString("en-IN")} works`, `${check.citations.toLocaleString("en-IN")} citations`].filter(Boolean).join(" · ")}
                  </p>
                  {check.matches === false && <p className="mt-1.5 text-[11.5px] text-warn">This name doesn't match the one on your profile. Add it only if this record is yours.</p>}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[11.5px] text-ink-3">Researchers in OpenAlex with your name and an ORCID iD. Many people share a name: pick only yourself.</p>
              {!people && !findError && (
                <p className="flex items-center gap-1.5 py-3 text-[12px] text-ink-3">
                  <Search className="size-3.5" /> Searching OpenAlex…
                </p>
              )}
              {findError && <p className="rounded-lg bg-sunken px-3 py-2 text-[12px] text-ink-2">{findError}</p>}
              {people?.length === 0 && <p className="rounded-lg bg-sunken px-3 py-2 text-[12px] text-ink-2">No one with your name has an ORCID iD in OpenAlex. Enter yours instead.</p>}
              <ul className="flex max-h-72 flex-col divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {people?.map((p) => (
                  <li key={p.orcid} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{p.name}</span>
                      <span className="block truncate text-[11px] text-ink-3">{[p.institution ?? "Institution not listed", `${p.works.toLocaleString("en-IN")} works`].join(" · ")}</span>
                      <span className="num block text-[10.5px] text-ink-3">{p.orcid}</span>
                    </span>
                    <Button size="sm" variant="outline" disabled={Boolean(saving)} onClick={() => void save(p.orcid)}>
                      {saving === p.orcid ? <Loader2 className="animate-spin" /> : "This is me"}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          {tab === "enter" && (
            <Button disabled={!check?.ok || Boolean(saving)} onClick={() => check?.ok && void save(check.orcid)}>
              {saving ? <Loader2 className="animate-spin" /> : null} Use this iD
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
