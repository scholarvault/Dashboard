/**
 * Settings → App (16 Dec 2026): install ScholarVault on this device, the permissions it uses, and how it tells you
 * things (notification sound, haptics). Each row says what's true now and offers the one thing to do.
 * Pieces: coss Button and Switch, own rows (same look as the other Settings groups).
 */
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Bell, BellRing, Camera, Check, Download, Mic, Smartphone, Vibrate, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/hairline/toast-stack";
import { useDisplay, setDisplay } from "@/app/display";
import { haptic, hapticSupport } from "@/lib/haptics";
import { cue } from "@/app/flow/sound";
import { openInstall } from "./InstallSheet";
import { useInstall } from "./pwa";
import { askDevice, askNotifications, notifySoundOn, pushState, setNotifySound, subscribePush, testPush, usePermissions, type PermState, type PushState } from "./permissions";
import { useTokenGetter } from "@/app/api";

function Group({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface">
      <h3 className="border-b border-line px-4 py-2.5 text-[12px] font-medium text-ink-3">{title}</h3>
      <div className="divide-y divide-line">{children}</div>
      {foot && <p className="border-t border-line px-4 py-2.5 text-[11.5px] text-ink-3">{foot}</p>}
    </section>
  );
}

function Row({ icon, title, line, children }: { icon: ReactNode; title: string; line: string; children: ReactNode }) {
  return (
    // Phones: the button goes under the words, so neither is squeezed.
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-4">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-ink">{title}</span>
        <span className="block text-[12px] text-ink-3">{line}</span>
      </span>
      <span className="col-start-2 justify-self-start empty:hidden sm:col-start-3 sm:justify-self-end">{children}</span>
    </div>
  );
}

const STATE: Record<PermState, string> = { granted: "Allowed", denied: "Blocked in your browser's settings", prompt: "Not asked yet", unsupported: "Not available here" };

const DEVICE: Record<string, string> = { ios: "iPhone or iPad", android: "Android", windows: "Windows", mac: "Mac", linux: "Linux", other: "this device" };

export function AppSettings() {
  const s = useInstall();
  const p = usePermissions();
  const getToken = useTokenGetter();
  const [push, setPush] = useState<PushState>("unsupported");
  const refreshPush = () => void pushState().then(setPush);
  useEffect(() => {
    refreshPush();
    window.addEventListener("sv:push-changed", refreshPush);
    return () => window.removeEventListener("sv:push-changed", refreshPush);
  }, [p.notifications]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sound, setSound] = useState(notifySoundOn);
  const buzz = !useDisplay().noHaptics;
  const support = hapticSupport();
  const where = DEVICE[s.os] ?? "this device";
  return (
    <>
      <Group title="Install" foot="Installed, ScholarVault opens from its own icon, full screen, and copes with a weak connection. Updates arrive by themselves.">
        <Row
          icon={<Smartphone />}
          title={s.installed ? "Installed on this device" : `Install on your ${where}`}
          line={
            s.installed
              ? "You're using the app."
              : s.method === "prompt"
                ? "One tap, from this browser."
                : s.method === "ios-share"
                  ? "Share → Add to Home Screen. We'll show you."
                  : s.method === "mac-dock"
                    ? "Safari: File → Add to Dock."
                    : s.method === "desktop-menu"
                      ? "The install icon in the address bar, or the browser menu."
                      : s.method === "android-menu"
                      ? "From the browser's menu: Install app."
                      : "Open ScholarVault in Chrome or Edge to install."
          }
        >
          {s.installed ? (
            <span className="flex items-center gap-1 text-[12px] font-medium text-ok">
              <Check className="size-3.5" /> Done
            </span>
          ) : (
            <Button size="sm" onClick={openInstall}>
              <Download /> Install
            </Button>
          )}
        </Row>
      </Group>

      <Group title="Permissions" foot="Asked only when you press. To undo a block, use the site settings in your browser (the icon beside the address).">
        <Row icon={<Bell />} title="Alerts" line={`${STATE[p.notifications]}. A decision, a review or a payment that needs you.`}>
          {p.notifications === "prompt" && (
            <Button size="sm" variant="outline" onClick={async () => (await askNotifications(await getToken()), p.refresh(), refreshPush())}>
              Allow
            </Button>
          )}
        </Row>
        {p.notifications === "granted" && push !== "unsupported" && (
          <Row
            icon={<BellRing />}
            title="With the app closed"
            line={
              push === "on"
                ? "On for this device. Alerts arrive even when ScholarVault isn't open."
                : push === "needs-install"
                  ? "On iPhone and iPad, alerts with the app closed need it on your Home Screen first."
                  : "Off for this device. Turn it on to get alerts with ScholarVault closed."
            }
          >
            {push === "on" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const r = await testPush(await getToken());
                  (r.ok ? toast.success : toast.error)(r.ok ? "Test alert sent" : "The test didn't send", { description: r.message });
                }}
              >
                Send a test
              </Button>
            ) : push === "off" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const ok = await subscribePush(await getToken());
                  if (!ok) toast.error("Couldn't turn it on here", { description: "Alerts with the app closed work in the installed app or the published site." });
                  refreshPush();
                }}
              >
                Turn on
              </Button>
            ) : null}
          </Row>
        )}
        <Row icon={<Mic />} title="Microphone" line={`${STATE[p.microphone]}. For asking by voice and speaking on the Virtual Stage.`}>
          {p.microphone === "prompt" && (
            <Button size="sm" variant="outline" onClick={async () => (await askDevice("microphone"), p.refresh())}>
              Allow
            </Button>
          )}
        </Row>
        <Row icon={<Camera />} title="Camera" line={`${STATE[p.camera]}. For presenting on the Virtual Stage.`}>
          {p.camera === "prompt" && (
            <Button size="sm" variant="outline" onClick={async () => (await askDevice("camera"), p.refresh())}>
              Allow
            </Button>
          )}
        </Row>
      </Group>

      <Group title="How it tells you">
        <Row icon={<Volume2 />} title="Sound for new notifications" line="A soft chime when something new arrives.">
          <Switch
            checked={sound}
            onCheckedChange={(v) => {
              setSound(v);
              setNotifySound(v);
              if (v) cue("chime", true);
            }}
            aria-label="Sound for new notifications"
          />
        </Row>
        <Row
          icon={<Vibrate />}
          title="Haptics"
          line={support === "unavailable"
            ? "Vibration is unavailable here. Visual feedback stays on."
            : support === "switch"
              ? "Some taps may feel different depending on iPhone settings. Visual feedback stays on."
              : "Light taps when supported by your phone. Visual feedback stays on."}
        >
          {support === "unavailable" ? <span className="text-xs font-medium text-ink-2">Visual only</span> : (
            <Switch
              checked={buzz}
              onCheckedChange={(v) => {
                setDisplay({ noHaptics: !v });
                if (v) haptic("success");
                toast.success(v ? "Haptics enabled" : "Haptics off");
              }}
              aria-label="Haptics"
            />
          )}
        </Row>
      </Group>
    </>
  );
}
