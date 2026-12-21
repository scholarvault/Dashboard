/** A request may resolve after leaving the room or switching apps. */
export function keepStageAwake() {
  if (!navigator.wakeLock) return;
  let active = true;
  let pending = false;
  let lock: WakeLockSentinel | undefined;
  const visible = () => active && document.visibilityState === "visible";
  const sync = async () => {
    if (!visible()) {
      const old = lock;
      lock = undefined;
      await old?.release().catch(() => {});
      return;
    }
    if (pending || (lock && !lock.released)) return;
    pending = true;
    try {
      const next = await navigator.wakeLock.request("screen");
      if (visible()) lock = next;
      else void next.release().catch(() => {});
    } catch {
      // Power saving or browser policy can deny a lock. Stage still works.
    } finally {
      pending = false;
    }
  };
  document.addEventListener("visibilitychange", sync);
  void sync();
  return () => {
    active = false;
    document.removeEventListener("visibilitychange", sync);
    void sync();
  };
}
