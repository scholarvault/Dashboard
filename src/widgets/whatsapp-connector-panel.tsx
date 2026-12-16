/**
 * Swappable WhatsApp connector configuration & live diagnostic panel.
 * Supports Evolution API v2 (local/tunnel), OpenWA (MIT), and official
 * Meta WhatsApp Cloud API behind one 4-function Worker adapter.
 *
 * Uses Hairline SegmentedControl, WebhookWire, DeliveryList, LiveQR,
 * StatusButton, CopyButton, Stamp, and ToastStack in Cream & Ink.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Eye, EyeOff, PhoneCall, QrCode, RefreshCw, ShieldCheck, Webhook } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { LiveQR, type LiveQRStatus } from "@/components/hairline/live-qr";
import { SegmentedControl } from "@/components/hairline/segmented-control";
import { Stamp } from "@/components/hairline/stamp";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { toast } from "@/components/hairline/toast-stack";
import { useInteractionReducedMotion } from "@/components/hairline/ui-interaction-motion";
import { DeliveryList, type WebhookDelivery } from "@/components/hairline/webhook-deliveries";
import { WebhookWire } from "@/components/hairline/webhook-wire";
import { Input } from "@/components/ui/input";
import { cue } from "@/app/flow/sound";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { setConnectorOverride, useConnectorOverrides, type WhatsAppEngine } from "./connector-state";
import { useDemo } from "@/app/demo";

const ENGINE_META: Record<
  WhatsAppEngine,
  {
    label: string;
    short: string;
    license: string;
    defaultUrl: string;
    instanceLabel: string;
    instancePh: string;
    keyLabel: string;
    keyPh: string;
    webhookPath: string;
    note: string;
  }
> = {
  evolution: {
    label: "Evolution API v2",
    short: "Evolution v2",
    license: "Apache 2.0",
    defaultUrl: "http://127.0.0.1:8080",
    instanceLabel: "Instance name",
    instancePh: "scholarvault",
    keyLabel: "Evolution API key",
    keyPh: "Paste global or instance apikey",
    webhookPath: "/api/webhooks/evolution",
    note: "Runs locally on port 8080 right now; bridge to cloud later with cloudflared or a VPS.",
  },
  openwa: {
    label: "OpenWA (MIT)",
    short: "OpenWA",
    license: "MIT",
    defaultUrl: "http://127.0.0.1:2785",
    instanceLabel: "Session name",
    instancePh: "scholarvault",
    keyLabel: "x-api-key",
    keyPh: "Paste OpenWA session API key",
    webhookPath: "/api/webhooks/whatsapp?provider=openwa",
    note: "Pure MIT gateway with HMAC-SHA256 webhook verification and built-in send pacing.",
  },
  meta: {
    label: "Meta Cloud API",
    short: "Meta Cloud",
    license: "Official API",
    defaultUrl: "https://graph.facebook.com/v21.0",
    instanceLabel: "Phone Number ID",
    instancePh: "102938475610293",
    keyLabel: "System User Token",
    keyPh: "EAAG...",
    webhookPath: "/api/webhooks/whatsapp?provider=meta",
    note: "Official Meta WhatsApp Business Cloud API with template approvals and zero session QR.",
  },
};

function hostOf(raw: string, fallback: string) {
  try {
    return new URL(raw.trim()).host || fallback;
  } catch {
    return fallback;
  }
}

export function WhatsAppConnectorPanel({ onConnected }: { onConnected?: () => void }) {
  const reduced = useInteractionReducedMotion();
  const overrides = useConnectorOverrides();
  const [demo] = useDemo();
  const saved = overrides.whatsapp;

  const [engine, setEngine] = useState<WhatsAppEngine>(saved?.whatsappEngine ?? "evolution");
  const meta = ENGINE_META[engine];

  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? meta.defaultUrl);
  const [instance, setInstance] = useState(saved?.instance ?? (engine === "meta" ? "" : "scholarvault"));
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [connState, setConnState] = useState<"idle" | "open" | "connecting" | "error" | "unconfigured">("idle");
  const [connDetail, setConnDetail] = useState<string | null>(saved?.summary ?? null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [qrStatus, setQrStatus] = useState<LiveQRStatus>("live");
  const [showPreviewQr, setShowPreviewQr] = useState(false);

  const [testPhone, setTestPhone] = useState("");
  const [phoneCheckStatus, setPhoneCheckStatus] = useState<ActionStatus>("idle");
  const [phoneResult, setPhoneResult] = useState<{ ok: boolean; exists: boolean; text: string } | null>(null);

  const webhookUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://scholarvault.in";
    return `${origin}${meta.webhookPath}`;
  }, [meta.webhookPath]);

  function switchEngine(next: string) {
    const k = next as WhatsAppEngine;
    haptic("select");
    setEngine(k);
    setBaseUrl(ENGINE_META[k].defaultUrl);
    setInstance(k === "meta" ? "" : "scholarvault");
    setConnState("idle");
    setConnDetail(null);
    setQrImage(null);
    setPairingCode(null);
    setShowPreviewQr(false);
    setConnectorOverride("whatsapp", { whatsappEngine: k, baseUrl: ENGINE_META[k].defaultUrl });
  }

  async function runWireTest(event: string): Promise<WebhookDelivery> {
    const res = await fetch("/api/organizer/whatsapp/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        apiKey: apiKey.trim() || undefined,
        instance: instance.trim() || "scholarvault",
        event,
      }),
    });

    if (!res.ok && res.status >= 500) {
      throw new Error(`Worker returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      ok: boolean;
      summary: string;
      delivery: WebhookDelivery;
      whatsapp?: {
        provider: WhatsAppEngine;
        state: "open" | "connecting" | "close" | "unconfigured" | "error";
        instance: string;
        qrBase64?: string;
        pairingCode?: string;
        version?: string;
      };
    };

    const st = data.whatsapp?.state ?? (data.ok ? "open" : "error");
    setConnState(st === "close" ? "connecting" : st);
    setConnDetail(data.summary);
    setQrImage(data.whatsapp?.qrBase64 ?? null);
    setPairingCode(data.whatsapp?.pairingCode ?? null);
    setQrStatus(st === "open" ? "scanned" : "live");

    if (data.ok) {
      haptic("success");
      cue("sent");
      setConnectorOverride("whatsapp", {
        status: "connected",
        whatsappEngine: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        instance: data.whatsapp?.instance ?? (instance.trim() || "scholarvault"),
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: data.delivery.durationMs,
        summary: data.summary,
      });
      toast(`${meta.short} connected`, {
        type: "success",
        description: data.summary,
      });
      onConnected?.();
    } else if (data.whatsapp?.qrBase64) {
      haptic("warning");
      setConnectorOverride("whatsapp", {
        status: "syncing",
        whatsappEngine: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        instance: data.whatsapp?.instance ?? (instance.trim() || "scholarvault"),
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: data.delivery.durationMs,
        summary: "Scan WhatsApp QR code to finish pairing",
      });
    } else {
      haptic("warning");
      setConnectorOverride("whatsapp", {
        status: "failed",
        whatsappEngine: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        instance: instance.trim() || "scholarvault",
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: data.delivery.durationMs,
        summary: data.summary,
      });
    }

    return data.delivery;
  }

  async function runNumberCheck() {
    if (!testPhone.trim()) return;
    setPhoneCheckStatus("pending");
    setPhoneResult(null);
    try {
      const res = await fetch("/api/organizer/whatsapp/check-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: testPhone.trim(),
          provider: engine,
          baseUrl: baseUrl.trim() || meta.defaultUrl,
          apiKey: apiKey.trim() || undefined,
          instance: instance.trim() || "scholarvault",
        }),
      });
      const data = (await res.json()) as { ok: boolean; exists: boolean; normalized: string; detail?: string };
      setPhoneCheckStatus(data.ok ? "success" : "error");
      setPhoneResult({
        ok: data.ok,
        exists: data.exists,
        text: data.ok ? `${data.normalized}: ${data.detail ?? (data.exists ? "Registered" : "Not registered")}` : data.detail ?? "Check failed",
      });
      haptic(data.ok && data.exists ? "success" : "warning");
    } catch {
      setPhoneCheckStatus("error");
      setPhoneResult({ ok: false, exists: false, text: "Could not reach Worker check endpoint." });
      haptic("error");
    }
  }

  const host = hostOf(baseUrl, engine === "meta" ? "graph.facebook.com" : "127.0.0.1:8080");

  return (
    <div className="flex flex-col gap-4">
      {/* Swappable Engine Selector */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Adapter engine</span>
          <span className="rounded-full bg-sunken px-2 py-0.5 font-mono text-[10px] text-ink-2">{meta.license}</span>
        </div>
        <SegmentedControl
          label="WhatsApp engine"
          size="sm"
          block
          value={engine}
          onValueChange={switchEngine}
          options={[
            { value: "evolution", label: "Evolution API" },
            { value: "openwa", label: "OpenWA (MIT)" },
            { value: "meta", label: "Meta Cloud" },
          ]}
        />
        <p className="text-[11px] leading-relaxed text-ink-3">{meta.note}</p>
      </div>

      {/* Endpoint & Credentials */}
      <div className="grid gap-2.5 rounded-2xl border border-line bg-paper p-3.5">
        {engine !== "meta" && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-ink-2">Gateway URL</span>
            <Input
              size="sm"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={meta.defaultUrl}
              className="font-mono text-xs"
            />
          </label>
        )}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-ink-2">{meta.instanceLabel}</span>
            <Input
              size="sm"
              value={instance}
              onChange={(e) => setInstance(e.target.value)}
              placeholder={meta.instancePh}
              className="font-mono text-xs"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-ink-2">{meta.keyLabel}</span>
            <div className="relative flex items-center">
              <Input
                size="sm"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={meta.keyPh}
                className="pr-9 font-mono text-xs"
              />
              <button
                type="button"
                aria-label={showKey ? "Hide API key" : "Show API key"}
                onClick={() => setShowKey((s) => !s)}
                className="tap absolute right-1.5 grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink"
              >
                {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </label>
        </div>
      </div>

      {/* Live Hairline Request Wire */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-card">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <ShieldCheck className="size-3.5 text-brand" /> Live engine handshake
          </span>
          {connState !== "idle" && (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                connState === "open" ? "bg-ok-wash text-ok" : connState === "connecting" ? "bg-info-wash text-info" : "bg-warn-wash text-warn",
              )}
            >
              {connState === "open" ? "Connected" : connState === "connecting" ? "Needs QR scan" : connState === "unconfigured" ? "Needs API key" : "Check returned error"}
            </span>
          )}
        </div>

        <WebhookWire
          from="ScholarVault"
          host={host}
          events={["whatsapp.connection.check", "whatsapp.instance.state"]}
          onSend={runWireTest}
          onDelivered={(d) => setDeliveries((prev) => [d, ...prev].slice(0, 6))}
          reduced={reduced}
        />

        {connDetail && (
          <p className="mt-2.5 rounded-xl bg-paper px-3 py-2 text-xs leading-relaxed text-ink-2">
            {connDetail}
          </p>
        )}

        {deliveries.length > 0 && (
          <div className="mt-3 border-t border-line pt-2.5 @container">
            <DeliveryList deliveries={deliveries} loading={false} more={false} reduced={reduced} />
          </div>
        )}
      </div>

      {/* Live QR Pairing Card (shown when Evolution returns QR or toggled for preview) */}
      {engine !== "meta" && (
        <div className="rounded-2xl border border-line bg-paper p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="size-4 text-ink-2" />
              <span className="text-xs font-semibold text-ink">WhatsApp Web session QR</span>
            </div>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setShowPreviewQr((v) => !v);
              }}
              className="tap relative inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-2 hover:bg-sunken pointer-coarse:min-h-9"
            >
              <RefreshCw className="size-3" />
              {qrImage || showPreviewQr ? "Hide QR" : "Preview / scan QR"}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {(qrImage || showPreviewQr) && (
              <motion.div
                initial={reduced ? undefined : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={reduced ? undefined : { opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 flex flex-col items-center gap-3 rounded-xl border border-line bg-surface p-4 text-center sm:flex-row sm:text-left">
                  <Stamp on={connState === "open" || qrStatus === "scanned"} mark="Paired" tone="success" shape="seal" size={0.85} position="top-right">
                    {qrImage ? (
                      <img
                        src={qrImage.startsWith("data:") ? qrImage : `data:image/png;base64,${qrImage}`}
                        alt="WhatsApp pairing QR code"
                        className="size-40 rounded-lg border border-line bg-white p-1.5"
                      />
                    ) : !demo ? (
                      <span className="grid size-40 place-items-center rounded-lg border border-dashed border-line-strong bg-paper p-3 text-[11px] leading-snug text-ink-3">
                        {connState === "open" ? "Paired. No code needed." : "Run Handshake to show the pairing code"}
                      </span>
                    ) : (
                      <LiveQR
                        value={`scholarvault:${engine}:${instance || "scholarvault"}:sample-pairing`}
                        size={160}
                        status={qrStatus}
                        label="Sample WhatsApp pairing QR"
                        color="var(--brand)"
                        onRefresh={() => {
                          setQrStatus("live");
                          void runWireTest("whatsapp.qr.refresh");
                        }}
                      />
                    )}
                  </Stamp>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <p className="text-xs font-medium text-ink">
                      {qrImage ? "Scan in WhatsApp -> Linked Devices" : demo ? "Sample QR preview (run Handshake with key for live code)" : connState === "open" ? "This number is linked to the engine" : "Pair this number with WhatsApp"}
                    </p>
                    {pairingCode && (
                      <p className="font-mono text-xs text-brand-ink">
                        Pairing code: <span className="font-semibold">{pairingCode}</span>
                      </p>
                    )}
                    <p className="text-[11px] leading-relaxed text-ink-3">
                      Once your phone scans the code, Evolution keeps the session alive across restarts and sends ticks straight to your webhook.
                    </p>
                    {!qrImage && (
                      <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-2">
                        <button
                          type="button"
                          onClick={() => setQrStatus((s) => (s === "scanned" ? "live" : "scanned"))}
                          className="tap relative inline-flex h-7 items-center gap-1 rounded-full bg-sunken px-2.5 text-[11px] font-medium text-ink-2 hover:text-ink pointer-coarse:min-h-9"
                        >
                          <CheckCircle2 className="size-3" /> {qrStatus === "scanned" ? "Reset preview" : "Preview scanned"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Verify a Phone Number (checkNumber) */}
      <div className="rounded-2xl border border-line bg-surface p-3.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <PhoneCall className="size-3.5 text-ink-2" /> Test number lookup (`checkNumber`)
        </p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            size="sm"
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            placeholder="+91 98400 12345"
            aria-label="Phone number to verify on WhatsApp"
            className="flex-1 font-mono text-xs"
          />
          <StatusButton
            size="sm"
            variant="outline"
            status={phoneCheckStatus}
            onReset={() => setPhoneCheckStatus("idle")}
            onClick={runNumberCheck}
            disabled={!testPhone.trim()}
            labels={{ idle: "Verify number", pending: "Checking", success: "Verified", error: "Failed" }}
          />
        </div>
        {phoneResult && (
          <p className={cn("mt-2 rounded-lg px-2.5 py-1.5 font-mono text-[11px]", phoneResult.ok && phoneResult.exists ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>
            {phoneResult.text}
          </p>
        )}
      </div>

      {/* Inbound Webhook URL */}
      <div className="rounded-2xl border border-line bg-paper p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Webhook className="size-3.5 text-ink-2" /> Inbound webhook URL
          </span>
          <CopyButton
            text={webhookUrl}
            size="xs"
            variant="outline"
            showLabel
            label="Copy URL"
            onCopySuccess={() => {
              haptic("tap");
              cue("copied");
            }}
          />
        </div>
        <p className="mt-2 truncate rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-2">{webhookUrl}</p>
        <p className="mt-1.5 text-[11px] text-ink-3">Subscribe to `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, and `CONNECTION_UPDATE` in {meta.short}.</p>
      </div>
    </div>
  );
}
