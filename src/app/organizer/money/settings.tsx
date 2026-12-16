/**
 * Money settings: who issues the invoice, where the money goes, and the
 * defaults every new invoice starts from.
 *
 * One global row (`conference_slug = "*"`). A conference can override it later.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, ImageUp, Loader2, Save, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";

type Supplier = {
  name: string;
  address: string;
  gstin: string;
  state: string;
  stateCode: string;
  pan: string;
  cin: string;
  email: string;
  phone: string;
};

type Bank = {
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  upi: string;
};

type Settings = {
  supplier: Supplier;
  bank: Bank;
  defaultSac: string;
  defaultTaxRate: number;
  terms: string;
  refundPolicy: string;
  jurisdiction: string;
  invoicePrefix: string;
  proformaPrefix: string;
  isExport: boolean;
  lutNumber: string;
  signatureDataUrl: string;
  signatoryName: string;
};

const EMPTY: Settings = {
  supplier: { name: "ScholarVault", address: "", gstin: "", state: "", stateCode: "", pan: "", cin: "", email: "", phone: "" },
  bank: { bankName: "", accountName: "", accountNumber: "", ifsc: "", upi: "" },
  defaultSac: "998596",
  defaultTaxRate: 18,
  terms: "",
  refundPolicy: "",
  jurisdiction: "",
  invoicePrefix: "INV",
  proformaPrefix: "PI",
  isExport: false,
  lutNumber: "",
  signatureDataUrl: "",
  signatoryName: "",
};

/** Shrink a signature photo to a light inline image, keeping the aspect ratio. */
async function toSignatureDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxW = 640;
  const maxH = 260;
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot read the image.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return canvas.toDataURL("image/png");
}

async function readJson(res: Response) {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? `The server answered ${res.status}.`));
  return body;
}

export function MoneySettings() {
  const [s, setS] = useState<Settings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const body = await readJson(await fetch("/api/organizer/invoice-settings?conferenceSlug=*"));
      const raw = (body.settings ?? {}) as Record<string, unknown>;
      const supplier = (raw.supplier ?? {}) as Record<string, unknown>;
      const bank = (raw.bank ?? {}) as Record<string, unknown>;
      setS({
        supplier: {
          name: String(supplier.name ?? "ScholarVault"),
          address: String(supplier.address ?? ""),
          gstin: String(supplier.gstin ?? ""),
          state: String(supplier.state ?? ""),
          stateCode: String(supplier.stateCode ?? ""),
          pan: String(supplier.pan ?? ""),
          cin: String(supplier.cin ?? ""),
          email: String(supplier.email ?? ""),
          phone: String(supplier.phone ?? ""),
        },
        bank: {
          bankName: String(bank.bankName ?? ""),
          accountName: String(bank.accountName ?? ""),
          accountNumber: String(bank.accountNumber ?? ""),
          ifsc: String(bank.ifsc ?? ""),
          upi: String(bank.upi ?? ""),
        },
        defaultSac: String(raw.defaultSac ?? "998596"),
        defaultTaxRate: Number(raw.defaultTaxRate ?? 18),
        terms: String(raw.terms ?? ""),
        refundPolicy: String(raw.refundPolicy ?? ""),
        jurisdiction: String(raw.jurisdiction ?? ""),
        invoicePrefix: String(raw.invoicePrefix ?? "INV"),
        proformaPrefix: String(raw.proformaPrefix ?? "PI"),
        isExport: Boolean(raw.isExport),
        lutNumber: String(raw.lutNumber ?? ""),
        signatureDataUrl: String(raw.signatureDataUrl ?? ""),
        signatoryName: String(raw.signatoryName ?? ""),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await readJson(
        await fetch("/api/organizer/invoice-settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conferenceSlug: "*", ...s }),
        }),
      );
      toast.success("Invoice settings saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the settings.");
    } finally {
      setSaving(false);
    }
  };

  const setSupplier = (k: keyof Supplier, v: string) => setS((x) => ({ ...x, supplier: { ...x.supplier, [k]: v } }));
  const setBank = (k: keyof Bank, v: string) => setS((x) => ({ ...x, bank: { ...x.bank, [k]: v } }));

  const pickSignature = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("That image is over 8 MB. Choose a smaller one.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await toSignatureDataUrl(file);
      if (dataUrl.length > 380_000) throw new Error("That image is still too large after shrinking. Try a tighter crop.");
      setS((x) => ({ ...x, signatureDataUrl: dataUrl }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that image.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface p-6 text-sm text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Reading settings…
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <Settings2 className="size-4" />
          </span>
          <div>
            <p className="text-[14px] font-semibold text-ink">Invoice settings</p>
            <p className="mt-0.5 text-xs text-ink-3">These details print on every invoice and proforma. Set them once.</p>
          </div>
        </div>
      </div>

      <Section title="Supplier" note="The legal entity that issues the invoice. This is what a university checks first.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Legal name" value={s.supplier.name} onValueChange={(v) => setSupplier("name", v)} placeholder="ScholarVault" />
          <Input label="GSTIN" value={s.supplier.gstin} onValueChange={(v) => setSupplier("gstin", v)} placeholder="33AAAAA0000A1Z5" hint="15 characters" />
        </div>
        <Textarea label="Registered address" value={s.supplier.address} onValueChange={(v) => setSupplier("address", v)} minRows={2} placeholder="Street, city, state, PIN" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="State" value={s.supplier.state} onValueChange={(v) => setSupplier("state", v)} placeholder="Tamil Nadu" />
          <Input label="State code" value={s.supplier.stateCode} onValueChange={(v) => setSupplier("stateCode", v)} placeholder="33" hint="Decides CGST/SGST vs IGST" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="PAN" value={s.supplier.pan} onValueChange={(v) => setSupplier("pan", v)} placeholder="AAAAA0000A" />
          <Input label="CIN" value={s.supplier.cin} onValueChange={(v) => setSupplier("cin", v)} placeholder="U80900TN2024PTC000000" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Email" value={s.supplier.email} onValueChange={(v) => setSupplier("email", v)} placeholder="billing@scholarvault.in" />
          <Input label="Phone" value={s.supplier.phone} onValueChange={(v) => setSupplier("phone", v)} placeholder="+91 98765 43210" />
        </div>
      </Section>

      <Section title="Bank and UPI" note="Printed on the proforma, so the institution can pay without asking.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Bank name" value={s.bank.bankName} onValueChange={(v) => setBank("bankName", v)} placeholder="HDFC Bank" />
          <Input label="Account name" value={s.bank.accountName} onValueChange={(v) => setBank("accountName", v)} placeholder="ScholarVault" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Account number" value={s.bank.accountNumber} onValueChange={(v) => setBank("accountNumber", v)} placeholder="50100000000000" />
          <Input label="IFSC" value={s.bank.ifsc} onValueChange={(v) => setBank("ifsc", v)} placeholder="HDFC0000001" />
        </div>
        <Input label="UPI ID" value={s.bank.upi} onValueChange={(v) => setBank("upi", v)} placeholder="scholarvault@hdfcbank" hint="Shown as a QR on the proforma" />
      </Section>

      <Section title="Defaults" note="What a new invoice starts with. You can still change each one.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="SAC code" value={s.defaultSac} onValueChange={(v) => setS((x) => ({ ...x, defaultSac: v }))} placeholder="998596" hint="Conference and event services" />
          <Input label="Tax rate %" value={String(s.defaultTaxRate)} onValueChange={(v) => setS((x) => ({ ...x, defaultTaxRate: Number(v) || 0 }))} placeholder="18" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Tax invoice prefix" value={s.invoicePrefix} onValueChange={(v) => setS((x) => ({ ...x, invoicePrefix: v }))} placeholder="INV" hint="Max 4 characters" />
          <Input label="Proforma prefix" value={s.proformaPrefix} onValueChange={(v) => setS((x) => ({ ...x, proformaPrefix: v }))} placeholder="PI" hint="Separate series" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Jurisdiction" value={s.jurisdiction} onValueChange={(v) => setS((x) => ({ ...x, jurisdiction: v }))} placeholder="Chennai" hint="For disputes" />
          <Input label="LUT number" value={s.lutNumber} onValueChange={(v) => setS((x) => ({ ...x, lutNumber: v }))} placeholder="AD3300000000000" hint="Only for exports" />
        </div>
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={s.isExport} onChange={(e) => setS((x) => ({ ...x, isExport: e.target.checked }))} className="size-4 accent-[var(--color-brand)]" />
          Zero-rated export by default
        </label>
      </Section>

      <Section title="Terms" note="Printed in small type at the foot of the invoice.">
        <Textarea label="Payment terms" value={s.terms} onValueChange={(v) => setS((x) => ({ ...x, terms: v }))} minRows={2} placeholder="Payment due within 14 days of the invoice date." />
        <Textarea label="Cancellation and refund policy" value={s.refundPolicy} onValueChange={(v) => setS((x) => ({ ...x, refundPolicy: v }))} minRows={2} placeholder="Cancellations before 30 days are refunded in full; after that, 50%." />
      </Section>

      <Section title="Signature" note="Uploaded once, printed above the Authorised signatory line on every invoice and proforma.">
        <Input label="Signatory name" value={s.signatoryName} onValueChange={(v) => setS((x) => ({ ...x, signatoryName: v }))} placeholder="A. Signatory, Director" hint="Printed under the signature line" />
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => void pickSignature(e.target.files?.[0])}
        />
        {s.signatureDataUrl ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-sunken/60 p-3">
            <img src={s.signatureDataUrl} alt="Signature" className="h-14 w-auto max-w-[220px] object-contain" />
            <div className="ml-auto flex items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="animate-spin" /> : <ImageUp />} Replace
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setS((x) => ({ ...x, signatureDataUrl: "" }))}>
                <Trash2 /> Remove
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex w-full items-center gap-3 rounded-lg border border-dashed border-line bg-sunken/40 p-4 text-left transition-colors hover:bg-sunken disabled:opacity-60"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-ink-2">
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
            </span>
            <span>
              <span className="block text-[13px] font-medium text-ink">Upload signature image</span>
              <span className="mt-0.5 block text-[11px] text-ink-3">PNG with a transparent background looks best. Up to 8 MB, shrunk automatically.</span>
            </span>
          </button>
        )}
      </Section>

      {error && (
        <p className="flex items-start gap-1.5 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => void save()} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />} Save settings
        </Button>
        <span className="text-[11px] text-ink-3">Applies to new invoices. Old invoices keep the details they were issued with.</span>
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      <p className="mt-0.5 text-[11px] text-ink-3">{note}</p>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </div>
  );
}
