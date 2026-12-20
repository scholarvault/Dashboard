/**
 * Swappable WhatsApp connector configuration & live diagnostic panel.
 * Supports Evolution API v2 (local/tunnel), OpenWA (MIT), and official
 * Meta WhatsApp Cloud API behind one 4-function Worker adapter.
 *
 * Uses Hairline SegmentedControl, WebhookWire, DeliveryList, LiveQR,
 * StatusButton, CopyButton, Stamp, and ToastStack in Cream & Ink.
 */
import { useTokenGetter } from "@/app/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Eye, EyeOff, PhoneCall, QrCode, RefreshCw, ShieldCheck, Webhook } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { type LiveQRStatus } from "@/components/hairline/live-qr";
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

  const saved = overrides.whatsapp;

  const [engine, setEngine] = useState<WhatsAppEngine>(saved?.whatsappEngine ?? "evolution");
  const meta = ENGINE_META[engine];

  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? meta.defaultUrl);
  const [instance, setInstance] = useState(saved?.status === "failed" && engine === "evolution" && saved.instance === "scholarvault" && saved.baseUrl === meta.defaultUrl ? "" : saved?.instance ?? "");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [connState, setConnState] = useState<"idle" | "open" | "connecting" | "error" | "unconfigured">("idle");
  const [connDetail, setConnDetail] = useState<string | null>(saved?.summary ?? null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [qrStatus, setQrStatus] = useState<LiveQRStatus>("live");
  const getToken = useTokenGetter();
  const [showPreviewQr, setShowPreviewQr] = useState(true);

  const [refreshing, setRefreshing] = useState(false);
  const [pairUntil, setPairUntil] = useState(0);
  const seenAt = useRef(0);
  const lastImage = useRef<string | null>(null);
  const wireVersion = useRef(0);
  function clearPairing() {
    wireVersion.current++;
    lastImage.current=null;
    setQrImage(null);
    setPairingCode(null);
    setPairUntil(0);
    setQrStatus("live");
    setConnState("idle");
    setConnDetail(null);
  }
  // Follow the current code only during a user-started scan. No new session on a timer.
  useEffect(()=>{
    if(!showPreviewQr || !pairUntil || engine!=="evolution") return;
    const version=wireVersion.current;
    const controller=new AbortController();
    let timer:number;
    const poll=async()=>{
      if(controller.signal.aborted || version!==wireVersion.current) return;
      try {
        if(Date.now()>=pairUntil) return;
        if(!document.hidden){
          const token=await getToken();
          const res=await fetch("/api/organizer/whatsapp/test",{
            method:"POST",signal:controller.signal,
            headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
            body:JSON.stringify({provider:engine,baseUrl:baseUrl.trim()||meta.defaultUrl,instance:instance.trim(),apiKey:apiKey.trim()||undefined,event:"whatsapp.qr.current"})
          });
          const data=res.ok ? await res.json() : null;
          if(controller.signal.aborted || version!==wireVersion.current)return;
          const rotated=data?.whatsapp?.qrBase64;
          if(rotated && rotated!==lastImage.current){
            lastImage.current=rotated;
            seenAt.current=Date.now();
            setQrImage(rotated);
            setConnDetail("Scan the current code.");
          }
          if(data?.whatsapp?.state==="open" && data.ok){
            clearPairing();
            setConnState("open");
            setQrStatus("scanned");
            setConnDetail("WhatsApp connected.");
            setConnectorOverride("whatsapp",{status:"connected",whatsappEngine:engine,baseUrl:baseUrl.trim()||meta.defaultUrl,instance:data.whatsapp.instance,lastCheckedAt:new Date().toISOString(),summary:"WhatsApp connected."});
            onConnected?.();
            return;
          }
        }
      }catch { /* Keep the visible code during a transient connection error. */ }
      if(!controller.signal.aborted)timer=window.setTimeout(poll,3500);
    };
    const expire=window.setInterval(()=>{
      if(Date.now()>=pairUntil){
        setPairUntil(0);
        setQrImage(null);
        setPairingCode(null);
        setConnDetail("Scan window ended. Refresh to check your connection.");
      }else if(Date.now()-seenAt.current>20000){
        setQrImage(null);
        setConnDetail("Waiting for the next code from Evolution...");
      }
    },1000);
    timer=window.setTimeout(poll,3500);
    return ()=>{controller.abort();window.clearTimeout(timer);window.clearInterval(expire)};
  },[pairUntil,showPreviewQr,engine,instance,baseUrl,apiKey]);

  const [testPhone, setTestPhone] = useState("");
  const [phoneCheckStatus, setPhoneCheckStatus] = useState<ActionStatus>("idle");
  const [phoneResult, setPhoneResult] = useState<{ ok: boolean; exists: boolean; text: string } | null>(null);

  const webhookUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://scholarvault.in";
    return `${origin}${meta.webhookPath}`;
  }, [meta.webhookPath]);

  function switchEngine(next: string) {
    clearPairing();
    const k = next as WhatsAppEngine;
    haptic("select");
    setEngine(k);
    setBaseUrl(ENGINE_META[k].defaultUrl);
    setInstance("");
    setConnState("idle");
    setConnDetail(null);
    setQrImage(null);
    setPairingCode(null);
    setShowPreviewQr(false);
    setConnectorOverride("whatsapp", { whatsappEngine: k, baseUrl: ENGINE_META[k].defaultUrl, instance: "" });
  }

  async function runWireTest(event: string): Promise<WebhookDelivery> {
    const request=++wireVersion.current;
    setPairUntil(0);
    const token = await getToken();
    if(request!==wireVersion.current)throw Error("Settings changed");
    setQrImage(null);
    setPairingCode(null);
    const res = await fetch("/api/organizer/whatsapp/test", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? {Authorization:"Bearer "+token} : {}) },
      body: JSON.stringify({
        provider: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        apiKey: apiKey.trim() || undefined,
        instance: instance.trim(),
        event,
      }),
    });

    if(request!==wireVersion.current)throw Error("Settings changed");
    if (!res.ok) {
      setConnState("error");
      setConnDetail("Connection check failed. Confirm your access and try again.");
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

    if(request!==wireVersion.current)return data.delivery;
    const st = data.whatsapp?.state ?? (data.ok ? "open" : "error");
    if (!instance.trim() && data.whatsapp?.instance && (data.ok || data.whatsapp.qrBase64)) setInstance(data.whatsapp.instance);
    setConnState(st === "close" ? "connecting" : st);
    setConnDetail(data.summary);
    const image = data.whatsapp?.qrBase64 ?? null;
    if (image && engine==="evolution") setPairUntil(Date.now()+120000);
    if (image && image === lastImage.current && engine === "evolution" && Date.now() >= seenAt.current + 20000) {
      setConnDetail("Evolution still has the previous code. Wait a moment, then refresh.");
      return data.delivery;
    }
    if (image && image !== lastImage.current) {
      lastImage.current = image;
      seenAt.current=Date.now();
    }
    if (st === "open") lastImage.current = null;
    setQrImage(image);
    if (data.whatsapp?.qrBase64 || data.whatsapp?.pairingCode) setShowPreviewQr(true);
    setPairingCode(data.whatsapp?.pairingCode ?? null);
    setQrStatus(st === "open" ? "scanned" : "live");

    if (data.ok && st==="open") {
      haptic("success");
      cue("sent");
      setConnectorOverride("whatsapp", {
        status: "connected",
        whatsappEngine: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        instance: instance.trim(),
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: data.delivery.durationMs,
        summary: data.summary,
      });
      toast(`${meta.short} connected`, {
        type: "success",
        description: data.summary,
      });
      onConnected?.();
    } else if (data.whatsapp?.qrBase64 || data.whatsapp?.pairingCode) {
      haptic("warning");
      setConnectorOverride("whatsapp", {
        status: "syncing",
        whatsappEngine: engine,
        baseUrl: baseUrl.trim() || meta.defaultUrl,
        instance: instance.trim(),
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
        instance: instance.trim(),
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
          instance: instance.trim(),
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
              onChange={(e) => {clearPairing();setBaseUrl(e.target.value)}}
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
              onChange={(e) => {clearPairing();setInstance(e.target.value)}}
              placeholder={engine === "evolution" ? "Use configured instance" : meta.instancePh}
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
                onChange={(e) => {clearPairing();setApiKey(e.target.value)}}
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

      {engine === "evolution" && <p className="-mt-2 px-1 text-xs text-ink-2">Instance names are case-sensitive. Leave blank to use the server setting.</p>}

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
                if(showPreviewQr && connState!=="open") clearPairing();
                setShowPreviewQr((v) => !v);
              }}
              className="tap relative inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-2 hover:bg-sunken pointer-coarse:min-h-9"
            >
              <RefreshCw className="size-3" />
              {showPreviewQr ? "Hide QR" : qrImage ? "Show QR" : "Pairing details"}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showPreviewQr && (
              <motion.div
                initial={reduced ? undefined : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={reduced ? undefined : { opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 flex flex-col items-center gap-3 rounded-xl border border-line bg-surface p-3 text-center">
                  <Stamp on={connState === "open" || qrStatus === "scanned"} mark="Paired" tone="success" shape="seal" size={0.85} position="top-right">
                    {qrImage ? (
                      <img
                        src={qrImage.startsWith("data:") ? qrImage : `data:image/png;base64,${qrImage}`}
                        alt="WhatsApp pairing QR code"
                        className="aspect-square h-auto w-64 max-w-full rounded-lg border border-line bg-white p-3 sm:w-56"
                      />
                    ) : (
                      <span className="grid size-40 place-items-center rounded-lg border border-dashed border-line-strong bg-paper p-3 text-[11px] leading-snug text-ink-3">
                        {connState === "open" ? "Paired. No code needed." : connDetail || "Choose Refresh QR to request a pairing code."}
                      </span>
                    )}
                  </Stamp>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <p className="text-xs font-medium text-ink">
                      {qrImage ? "WhatsApp → Linked Devices → Link a Device" : connState === "open" ? "This number is linked to the engine" : "Pair this number with WhatsApp"}
                    </p>
                    {pairingCode && (
                      <p className="font-mono text-xs text-brand-ink">
                        Pairing code: <span className="font-semibold">{pairingCode}</span>
                      </p>
                    )}
                    <p className="text-[11px] leading-relaxed text-ink-3">
                      Once your phone scans the code, Evolution keeps the session alive across restarts and sends ticks straight to your webhook.
                    </p>
                    {engine === "evolution" && connState !== "open" && (
                      <button type="button" disabled={refreshing} className="tap inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-line bg-paper px-3 text-xs font-medium text-ink disabled:opacity-60"
                        onClick={async () => {
                          setRefreshing(true);
                          try { await runWireTest("whatsapp.qr.refresh"); }
                          catch { setConnDetail("Could not refresh. Check the gateway and try again."); }
                          finally { setRefreshing(false); }
                        }}>
                        <RefreshCw className="size-3.5" /> {refreshing ? "Checking…" : "Refresh QR"}
                      </button>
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
