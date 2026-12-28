import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccountScope } from "@/app/api";
import {
  DRIVE_SCOPE, PDF_MIME, DOCX_MIME, downloadPickedDriveFile, narrowDriveToken,
  readGoogleDriveConfig, type DriveConfig, type PickedDriveFile, type DriveDownloadOptions,
} from "./google-drive-file";

type Token = { error?: unknown; access_token?: unknown; scope?: unknown };
type TokenClient = { requestAccessToken(options: { prompt: string }): void };
type OAuth = { initTokenClient(config: {
  client_id: string; scope: string; include_granted_scopes: boolean;
  callback(token: Token): void; error_callback(error: { type?: string }): void;
}): TokenClient };
type View = { setMimeTypes(mimes: string): View; setMode(mode: unknown): View; setSelectFolderEnabled(enabled: boolean): View };
type Picker = { setVisible(visible: boolean): Picker; dispose(): void };
type PickerEvent = { action?: unknown; docs?: PickedDriveFile[] };
type Builder = {
  addView(view: View): Builder; setAppId(id: string): Builder; setDeveloperKey(key: string): Builder;
  setOAuthToken(token: string): Builder; setSelectableMimeTypes(mimes: string): Builder; setMaxItems(max: number): Builder;
  setOrigin(origin: string): Builder; setCallback(callback: (e: PickerEvent) => void): Builder; build(): Picker;
};
type PickerNamespace = {
  PickerBuilder: new () => Builder; DocsView: new (id: unknown) => View;
  ViewId: { DOCS: unknown }; DocsViewMode: { LIST: unknown }; Action: { PICKED: string; CANCEL: string };
};
type GoogleWindow = Window & {
  google?: { accounts?: { oauth2?: OAuth }; picker?: PickerNamespace };
  gapi?: { load(name: string, options: { callback(): void; onerror(): void; timeout: number; ontimeout(): void }): void };
};
const googleWindow = () => window as GoogleWindow;
export const googleDrivePickerConfig = () => readGoogleDriveConfig(import.meta.env);

let sdkPreparation: Promise<void> | undefined;
function script(src: string, ready: () => boolean) {
  if (ready()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const node = document.createElement("script");
    const timer = setTimeout(() => finish(false), 15000);
    function finish(ok: boolean) {
      clearTimeout(timer);
      node.onload = null;
      node.onerror = null;
      if (!ok) node.remove();
      ok ? resolve() : reject(new Error("Google Drive could not load. Try again or browse your files."));
    }
    node.src = src;
    node.async = true;
    node.onload = () => finish(ready());
    node.onerror = () => finish(false);
    document.head.appendChild(node);
  });
}
function preparePicker() {
  if (!sdkPreparation) {
    sdkPreparation = Promise.all([
      script("https://apis.google.com/js/api.js", () => !!googleWindow().gapi),
      script("https://accounts.google.com/gsi/client", () => !!googleWindow().google?.accounts?.oauth2),
    ]).then(() => {
      if (googleWindow().google?.picker?.PickerBuilder) return;
      return new Promise<void>((resolve, reject) => {
        const failure = () => reject(new Error("Google Drive could not load. Try again or browse your files."));
        googleWindow().gapi!.load("picker", { callback: resolve, onerror: failure, timeout: 15000, ontimeout: failure });
      });
    }).catch((error) => { sdkPreparation = undefined; throw error; });
  }
  return sdkPreparation;
}
function pickerReady() { return !!(googleWindow().google?.accounts?.oauth2 && googleWindow().google?.picker?.PickerBuilder); }

/** Must be started by an explicit button click. This keeps OAuth in a user gesture.
 * It never requests a new login for ScholarVault or a refresh token. */
function pick(config: DriveConfig, options: DriveDownloadOptions): Promise<File | null> {
  return new Promise((resolve, reject) => {
    let done = false;
    let selectionStarted = false;
    let token = "";
    let picker: Picker | undefined;
    const timer = setTimeout(() => end(null, new Error("Google Drive selection timed out. Try again.")), 5 * 60 * 1000);
    const onAbort = () => end(null);
    function end(file: File | null, error?: Error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      token = "";
      try { picker?.setVisible(false); picker?.dispose(); } catch { /* Picker closed independently. */ }
      picker = undefined;
      error ? reject(error) : resolve(file);
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) { end(null); return; }
    const ns = googleWindow().google;
    if (!ns?.accounts?.oauth2 || !ns.picker) { end(null, new Error("Google Drive is not ready. Try again.")); return; }
    const p = ns.picker;
    const types = (options.mimeTypes ?? [PDF_MIME, DOCX_MIME]).join(",");
    try {
      const client = ns.accounts.oauth2.initTokenClient({
        client_id: config.clientId,
        scope: DRIVE_SCOPE,
        include_granted_scopes: false,
        error_callback(error) {
          if (error?.type === "popup_closed") end(null);
          else end(null, new Error("Google could not open the authorization window. Allow pop-ups or browse your files."));
        },
        callback(response) {
          if (done) return;
          if (response.error === "access_denied") { end(null); return; }
          token = narrowDriveToken(response) ?? "";
          if (!token) { end(null, new Error("Google Drive authorization is unavailable. Try again or browse your files.")); return; }
          try {
            const view = new p.DocsView(p.ViewId.DOCS)
              .setMimeTypes(types).setMode(p.DocsViewMode.LIST).setSelectFolderEnabled(false);
            picker = new p.PickerBuilder().addView(view).setAppId(config.appId)
              .setDeveloperKey(config.developerKey).setOAuthToken(token)
              .setSelectableMimeTypes(types).setMaxItems(1).setOrigin(window.location.origin)
              .setCallback((event) => {
                if (done || selectionStarted) return;
                if (event.action === p.Action.CANCEL) { end(null); return; }
                if (event.action !== p.Action.PICKED) return;
                if (!Array.isArray(event.docs) || event.docs.length !== 1) {
                  end(null, new Error("Select one document.")); return;
                }
                selectionStarted = true;
                picker?.setVisible(false);
                void downloadPickedDriveFile(event.docs[0], token, options)
                  .then((file) => end(file))
                  .catch((error: unknown) => end(null, error instanceof Error && error.name !== "TypeError" ? error :
                    new Error("Google Drive download failed. Try again or upload a local copy.")));
              }).build();
            picker.setVisible(true);
          } catch { end(null, new Error("Google Drive could not open. Try again or browse your files.")); }
        },
      });
      // Keep account selection explicit: the Google user may differ from the ScholarVault user.
      client.requestAccessToken({ prompt: "select_account" });
    } catch { end(null, new Error("Google Drive authorization could not open. Try again or browse your files.")); }
  });
}
type Props = {
  onStart?(): void;
  onChoose(file: File): void;
  onError(message: string): void;
  disabled?: boolean;
  mimeTypes?: readonly string[];
  maxBytes?: number;
  className?: string;
};

/** Renders nothing in unconfigured builds or when signed out. Only loads external
 * SDKs upon the user's first explicit choice to use Google Drive. */
export function GoogleDrivePicker(props: Props) {
  const config = googleDrivePickerConfig();
  const account = useAccountScope();
  if (!config || account === "signed-out" || account === "local") return null;
  // Cancel pending Google callbacks and downloads if the ScholarVault account changes.
  return <GoogleDrivePickerSession key={account} config={config} {...props} />;
}
function GoogleDrivePickerSession({ config, onStart, onChoose, onError, disabled, mimeTypes, maxBytes, className }: Props & { config: DriveConfig }) {
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "picking">("idle");
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  useEffect(() => () => {
    generation.current++;
    active.current?.abort();
  }, []);
  function open() {
    if (disabled || active.current || phase === "loading") return; onStart?.();
    const count = ++generation.current;
    if (!pickerReady()) {
      // A popup cannot reliably open after asynchronously loading external scripts.
      // A second, clearly labeled click opens account authorization with a fresh gesture.
      setPhase("loading");
      void preparePicker().then(() => { if (count === generation.current) setPhase("ready"); })
        .catch(() => {
          if (count === generation.current) { setPhase("idle"); onError("Google Drive did not load. Try again or browse your files."); }
        });
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setPhase("picking");
    void pick(config, { signal: controller.signal, mimeTypes, maxBytes })
      .then((file) => { if (file && count === generation.current && !controller.signal.aborted) onChoose(file); })
      .catch((error: unknown) => {
        if (count === generation.current && !controller.signal.aborted)
          onError(error instanceof Error ? error.message : "Google Drive could not open.");
      })
      .finally(() => {
        if (count === generation.current) { active.current = null; setPhase("idle"); }
      });
  }
  return <Button type="button" variant="outline" className={className} disabled={disabled || phase === "loading" || phase === "picking"} onClick={open}>
    {phase === "loading" ? "Preparing Google Drive…" : phase === "ready" ? "Continue to Google Drive" :
      phase === "picking" ? "Opening Google Drive…" : "Google Drive"}
  </Button>;
}
