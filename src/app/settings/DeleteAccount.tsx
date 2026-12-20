/**
 * Delete your account, the way people expect it to work: say what goes and what stays (and
 * why), offer the data download first, and ask for the account's email typed out before the
 * red button wakes up. A coss Dialog.
 *
 * Connected (16 Dec 2026), as a request: the app never deletes from Supabase (the database is shared with
 * production), so the button files a request (POST /api/me/deletion → account_deletion_requests) that the team
 * completes within 30 days, and says so. An open request shows its date and can be withdrawn.
 */
import { useEffect, useState } from "react";
import { Download, Hourglass, Trash2 } from "lucide-react";
import { useTokenGetter } from "@/app/api";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const GOES = ["Your profile, photo and CV", "Your library, Research Vault and Showcase", "Drafts, checks and saved calls", "Your sign-in, on every device"];
const STAYS = [
  { what: "Certificates already issued", why: "They stay checkable at their numbers, because the organizers issued them and others rely on them." },
  { what: "Papers you submitted", why: "They stay in each conference's records, as the organizers' proceedings need." },
];

export function DeleteAccount({ open, onOpenChange, email, onDownload }: { open: boolean; onOpenChange: (o: boolean) => void; email: string; onDownload: () => void }) {
  const [typed, setTyped] = useState("");
  // With no email (sign-in off), the phrase stands in for it.
  const phrase = email || "delete my account";
  const ok = typed.trim().toLowerCase() === phrase.toLowerCase();
  const token = useTokenGetter();
  const [request, setRequest] = useState<{ requested_at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (path: string, body?: unknown) => {
    const t = await token();
    const r = await fetch(`/api/me/${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = (await r.json().catch(() => ({}))) as { request?: { requested_at: string } | null; error?: string };
    if (!r.ok) throw new Error(j.error ?? `The server answered ${r.status}`);
    return j;
  };
  // Is a request already open? Asked each time the dialog opens.
  useEffect(() => {
    if (open) void call("deletion").then((j) => setRequest(j.request ?? null)).catch(() => setRequest(null));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async () => {
    setBusy(true);
    try {
      const j = await call("deletion", { confirm: "DELETE" });
      setRequest(j.request ?? null);
      setTyped("");
      toast.success("Deletion requested", { description: "We'll delete your account within 30 days and email you when it's done. You can withdraw until then." });
    } catch (e) {
      toast.error("The request didn't go through", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    try {
      await call("deletion/cancel", {});
      setRequest(null);
      toast.success("Request withdrawn", { description: "Your account stays as it is." });
    } catch (e) {
      toast.error("Couldn't withdraw it", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  const when = request ? new Date(request.requested_at) : null;
  const by = when ? new Date(when.getTime() + 30 * 86_400_000).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <Dialog open={open} onOpenChange={(o) => (onOpenChange(o), !o && setTyped(""))}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-bad-wash text-bad">
            <Trash2 className="size-4" />
          </span>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>{request ? "Your request is with the team." : "It's done by our team within 30 days, and can't be undone after that. For a full export, contact Help before requesting deletion."}</DialogDescription>
        </DialogHeader>
        {request ? (
          <>
            <DialogPanel className="flex flex-col gap-3 text-[13px]">
              <div className="flex gap-3 rounded-xl bg-warn-wash/70 p-3">
                <Hourglass className="mt-0.5 size-4 shrink-0 text-warn" />
                <p className="leading-relaxed text-ink-2">
                  <span className="font-medium text-ink">Deletion requested on {when!.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}.</span> We'll finish by {by} and email you when it's done. Until then everything works as usual, and you can withdraw the request.
                </p>
              </div>
              <Button variant="outline" size="sm" className="self-start" onClick={onDownload}>
                <Download /> Download account summary
              </Button>
            </DialogPanel>
            <DialogFooter>
              <DialogClose render={<Button variant="ghost" />}>Close</DialogClose>
              <Button variant="outline" disabled={busy} onClick={() => void withdraw()}>
                Withdraw the request
              </Button>
            </DialogFooter>
          </>
        ) : (
        <>
        <DialogPanel className="flex flex-col gap-4 text-[13px]">
          <div>
            <p className="font-medium text-ink">Deleted</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">
              {GOES.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-medium text-ink">Kept, and why</p>
            <ul className="mt-1 space-y-1.5">
              {STAYS.map((s) => (
                <li key={s.what} className="text-ink-2">
                  <span className="font-medium text-ink">{s.what}.</span> {s.why}
                </li>
              ))}
            </ul>
          </div>
          <Button variant="outline" size="sm" className="self-start" onClick={onDownload}>
            <Download /> Download account summary
          </Button>
          <label className="flex flex-col gap-1 text-[12.5px] text-ink-2">
            <span>
              Type <span className="font-mono font-medium text-ink">{phrase}</span> to confirm
            </span>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="pointer-coarse:text-base" aria-label={`Type ${phrase} to confirm`} />
          </label>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={!ok || busy} onClick={() => void submit()}>
            Delete account
          </Button>
        </DialogFooter>
        </>
        )}
      </DialogPopup>
    </Dialog>
  );
}
