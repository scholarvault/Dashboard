import { useAppIcon } from "./seasonal-icon";
/**
 * The official ScholarVault mark (the gold keyhole book), from the beta's
 * public/icons. Use this everywhere the brand appears; never redraw it.
 */
import { cn } from "@/lib/utils";

export function LogoMark({ className, size = 32 }: { className?: string; size?: number }) {
  return <img src={useAppIcon(size > 48 ? 192 : 180)} alt="" width={size} height={size} draggable={false} className={cn("shrink-0 rounded-[22%] object-cover", className)} style={{ width: size, height: size }} />;
}

/** `label="wide"` shows the word only from 420 px up, so headers fit on phones. */
export function Logo({ className, size = 32, label = true }: { className?: string; size?: number; label?: boolean | "wide" }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark size={size} />
      {label && <span aria-hidden className={cn("text-[15px] font-semibold tracking-tight", label === "wide" && "hidden min-[420px]:inline")}>ScholarVault</span>}
      <span className="sr-only">ScholarVault</span>
    </span>
  );
}
