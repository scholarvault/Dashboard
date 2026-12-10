/**
 * Delete your account, the way people expect it to work: say what goes and what stays (and
 * why), offer the data download first, and ask for the account's email typed out before the
 * red button wakes up. A coss Dialog.
 *
 * Not connected yet: deleting needs the server to remove the Supabase rows as well as the Clerk
 * sign-in, so the last button says plainly that nothing was deleted. Wiring it is on the owed list.
 */
import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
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

  return (
    <Dialog open={open} onOpenChange={(o) => (onOpenChange(o), !o && setTyped(""))}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-bad-wash text-bad">
            <Trash2 className="size-4" />
          </span>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>This can't be undone. Download your data first if you want a copy.</DialogDescription>
        </DialogHeader>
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
            <Download /> Download my data first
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
          <Button
            variant="destructive"
            disabled={!ok}
            onClick={() => {
              onOpenChange(false);
              setTyped("");
              toast("Nothing was deleted", { description: "Deleting accounts isn't switched on in this preview yet. Your account and data are as they were." });
            }}
          >
            Delete account
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
