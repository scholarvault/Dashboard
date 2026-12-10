/** Small pieces the redesigned organizer pages share. */
import { useState, type ReactNode } from "react";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { cn } from "@/lib/utils";

/** Hairline StatusButton that runs an async job: idle → pending → success, then back to idle. */
export function AsyncButton({ run, labels, icon, variant, size = "sm", className, disabled }: { run: () => Promise<void> | void; labels: Partial<Record<ActionStatus, string>>; icon?: ReactNode; variant?: "primary" | "outline" | "ghost"; size?: "default" | "sm"; className?: string; disabled?: boolean }) {
  const [status, setStatus] = useState<ActionStatus>("idle");
  return (
    <StatusButton
      status={status}
      labels={labels}
      icon={icon}
      variant={variant}
      size={size}
      className={cn("disabled:opacity-45", className)}
      disabled={disabled}
      resetAfter={1800}
      onReset={() => setStatus("idle")}
      onClick={async () => {
        if (status !== "idle") return;
        setStatus("pending");
        try {
          await run();
          setStatus("success");
        } catch {
          setStatus("error");
        }
      }}
    />
  );
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
