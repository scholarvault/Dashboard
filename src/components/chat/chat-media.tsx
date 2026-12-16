"use client";

import { CircleAlert, Download, FileText, Loader2 } from "lucide-react";
import type { ReactElement } from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ChatMediaProps = {
  jid: string;
  messageId: string;
  fromMe: boolean;
  kind: "image" | "video" | "audio" | "document" | "sticker";
  mimetype: string;
  fileName?: string;
  caption?: string;
  /** A local object URL for a message this browser just sent, so it shows before the engine has it. */
  localSrc?: string;
  className?: string;
};

const LABEL: Record<ChatMediaProps["kind"], string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice message",
  document: "Document",
  sticker: "Sticker",
};

/**
 * The engine takes about six seconds to fail an expired link, and a browser
 * opens six connections per host. Three at a time keeps a long thread usable
 * instead of leaving twenty bubbles on "Loading photo".
 */
const MAX_MEDIA_FETCHES = 3;
let runningFetches = 0;
const waitingFetches: Array<() => void> = [];

async function withMediaSlot<T>(work: () => Promise<T>): Promise<T> {
  if (runningFetches >= MAX_MEDIA_FETCHES) {
    await new Promise<void>((resolve) => waitingFetches.push(resolve));
  }
  runningFetches += 1;
  try {
    return await work();
  } finally {
    runningFetches -= 1;
    waitingFetches.shift()?.();
  }
}

/**
 * One media bubble. The bytes are fetched only when the bubble is near the
 * viewport, because a thread can hold dozens of photos.
 */
export function ChatMedia({
  jid,
  messageId,
  fromMe,
  kind,
  mimetype,
  fileName,
  caption,
  localSrc,
  className,
}: ChatMediaProps): ReactElement {
  const hostRef = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [remoteSrc, setRemoteSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const src = localSrc ?? remoteSrc;

  useEffect(() => {
    const el = hostRef.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    let observer: IntersectionObserver | null = null;
    // Wait for the thread's layout to settle. On the very first frame every
    // bubble sits at the top of the list, so all of them look visible and a
    // long thread fires two dozen media requests at once.
    const timer = window.setTimeout(() => {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
        },
        { rootMargin: "240px" },
      );
      observer.observe(el);
    }, 250);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || localSrc) return;
    let alive = true;
    setRemoteSrc(null);
    setError(null);
    const url = `/api/organizer/whatsapp/media?jid=${encodeURIComponent(jid)}&messageId=${encodeURIComponent(messageId)}&fromMe=${fromMe}`;
    void (async () => {
      try {
        const data = await withMediaSlot(async () => {
          const res = await fetch(url);
          return (await res.json()) as { ok?: boolean; base64?: string; mimetype?: string; detail?: string };
        });
        if (!alive) return;
        if (data.ok && data.base64) {
          setRemoteSrc(`data:${data.mimetype || mimetype};base64,${data.base64}`);
        } else {
          setError(data.detail ?? "Could not load this media.");
        }
      } catch {
        if (alive) setError("Could not reach the Worker.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [visible, jid, messageId, fromMe, mimetype, localSrc]);

  const shell = (children: ReactElement) => (
    <span
      ref={hostRef}
      data-slot="chat-media"
      data-message-id={messageId}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      {children}
    </span>
  );

  if (error) {
    return shell(
      <span className="flex items-center gap-2 rounded-lg border border-line/70 px-2.5 py-2 text-[11.5px] text-ink-3">
        <CircleAlert className="size-3.5 shrink-0" />
        <span className="min-w-0">
          <span className="block font-medium text-ink-2">{LABEL[kind]}</span>
          <span className="block truncate">{error}</span>
        </span>
      </span>,
    );
  }

  if (!src) {
    return shell(
      <span
        className={cn(
          "flex items-center gap-2 rounded-lg bg-ink/5 px-2.5 py-2 text-[11.5px] text-ink-3",
          kind === "image" || kind === "sticker" ? "h-40 w-56 justify-center" : "",
        )}
      >
        {visible ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> Loading {LABEL[kind].toLowerCase()}
          </>
        ) : (
          <span>{LABEL[kind]}</span>
        )}
      </span>,
    );
  }

  if (kind === "image" || kind === "sticker") {
    return shell(
      <>
        <img
          src={src}
          alt={caption || LABEL[kind]}
          className={cn("max-h-72 w-auto max-w-full rounded-lg object-contain", kind === "sticker" && "max-h-40")}
        />
        {caption && <span className="text-[12.5px] leading-snug text-ink">{caption}</span>}
      </>,
    );
  }

  if (kind === "video") {
    return shell(
      <>
        <video src={src} controls className="max-h-72 w-full max-w-sm rounded-lg" />
        {caption && <span className="text-[12.5px] leading-snug text-ink">{caption}</span>}
      </>,
    );
  }

  if (kind === "audio") {
    return shell(<audio src={src} controls className="h-9 w-56 max-w-full" />);
  }

  return shell(
    <a
      href={src}
      download={fileName ?? "document"}
      className="flex items-center gap-2.5 rounded-lg border border-line/70 px-2.5 py-2 text-ink transition-colors hover:bg-ink/5"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand/12 text-brand-ink">
        <FileText className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium">{fileName ?? "Document"}</span>
        <span className="block text-[10.5px] text-ink-3">{mimetype}</span>
      </span>
      <Download className="size-3.5 shrink-0 text-ink-3" />
    </a>,
  );
}
