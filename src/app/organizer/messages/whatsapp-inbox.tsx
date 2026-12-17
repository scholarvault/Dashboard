/**
 * WhatsApp inbox for organizers, built on the coss chat family
 * (src/components/chat/*) in Cream & Ink.
 *
 * Three panes on a wide screen: threads, the conversation, and who you are
 * talking to. One pane on a phone, with a back button.
 *
 * Everything is real: threads and history come from the Evolution API through
 * the Worker adapter, and sending goes back through the same adapter. Nothing
 * is stored in this browser except the chosen thread.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  BarChart3,
  Camera,
  CheckCheck,
  CircleAlert,
  Copy,
  CornerDownLeft,
  Download,
  FileText,
  Forward,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Store,
  Tag,
  Trash2,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { ChatConversation } from "@/components/chat/chat-conversation";
import { ChatCollapsibleMessage } from "@/components/chat/chat-collapsible-message";
import { ChatDatePill } from "@/components/chat/chat-date-pill";
import { ChatDeliveryIndicator } from "@/components/chat/chat-delivery-indicator";
import { ChatEmptyState, ChatLoadingState, ChatStatusBar } from "@/components/chat/chat-states";
import { ChatUnreadDivider } from "@/components/chat/chat-unread-divider";
import { ChatMessage } from "@/components/chat/chat-message";
import { ChatMessageActionToolbar } from "@/components/chat/chat-message-actions";
import { ChatMedia } from "@/components/chat/chat-media";
import { ChatPoll } from "@/components/chat/chat-poll";
import { ChatReactionChip } from "@/components/chat/chat-reaction-chip";
import { ChatReactionPicker } from "@/components/chat/chat-reaction-picker";
import { ChatReplyReference } from "@/components/chat/chat-reply-reference";
import { useChatScroll } from "@/components/chat/hooks/use-chat-scroll";
import {
  Composer,
  ComposerActionGroup,
  ComposerActions,
  ComposerInput,
  ComposerSubmit,
  getComposerText,
  type ComposerValue,
} from "@/components/ui/composer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "@/components/ui/preview-card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetClose, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { PhoneInput } from "@/components/hairline/phone-input";
import { AttachmentChip } from "@/components/hairline/attachment-chip";
import { toast } from "@/components/hairline/toast-stack";
import { InfoTip } from "@/components/hint";
import { SwipeToReply } from "@/components/fx/swipe-to-reply";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export type WaChat = {
  id: string;
  remoteJid: string;
  phoneJid?: string;
  name: string;
  unreadCount: number;
  lastMessageAt?: number;
  lastMessagePreview?: string;
  lastMessageFromMe?: boolean;
  /** A group chat, not a person. */
  isGroup?: boolean;
  /** Labels WhatsApp has on this chat. */
  labels?: { id: string; name: string; color?: string }[];
};

export type WaMessage = {
  id: string;
  remoteJid: string;
  fromMe: boolean;
  text: string;
  type: string;
  timestamp: number;
  status?: "sending" | "sent" | "delivered" | "read" | "failed";
  pushName?: string;
  /** True when the engine says the message was revoked for everyone. */
  deleted?: boolean;
  /** The message this one quotes, when it is a reply. */
  quoted?: { author: string; preview: string };
  /** A poll, with the vote counts the engine has stored. */
  poll?: { name: string; options: { name: string; votes: number }[]; selectableCount: number };
  /** Media metadata, so the bubble can ask for the bytes lazily. */
  media?: { kind: "image" | "video" | "audio" | "document" | "sticker"; mimetype: string; fileName?: string; caption?: string };
  /** A local object URL for a photo this browser just sent, shown until the engine has it. */
  localSrc?: string;
  /** Reactions on this message, from both sides. */
  reactions?: { emoji: string; count: number; mine: boolean }[];
};

/** A file picked but not sent yet: it waits in the composer with a preview and a caption. */
type PendingAttachment = {
  file: File;
  kind: "image" | "video" | "audio" | "document" | "sticker";
  /** Object URL for an image, video or audio preview. */
  previewUrl?: string;
  name: string;
  size: number;
  type: string;
};

/** The six reactions WhatsApp offers on a long press, plus a few more. */
const REACTIONS = [
  { emoji: "👍", label: "Thumbs up" },
  { emoji: "❤️", label: "Heart" },
  { emoji: "😂", label: "Laugh" },
  { emoji: "😮", label: "Surprised" },
  { emoji: "😢", label: "Sad" },
  { emoji: "🙏", label: "Thank you" },
] as const;

/** WhatsApp lets you revoke your own message for about two days. */
const REVOKE_WINDOW_MS = 2 * 86_400_000;

/* ── helpers ─────────────────────────────────────────────── */

/**
 * The thread refreshes every 20 s. Most of the time nothing changed, and a new
 * array would re-render every bubble, so compare first and keep the old one.
 */
function sameMessages(a: WaMessage[], b: WaMessage[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.id !== y.id || x.status !== y.status || x.text !== y.text || x.deleted !== y.deleted) return false;
  }
  return true;
}

/** Same for the thread list, which refreshes every 60 s. */
function sameChats(a: WaChat[], b: WaChat[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.remoteJid !== y.remoteJid ||
      x.name !== y.name ||
      x.unreadCount !== y.unreadCount ||
      x.lastMessageAt !== y.lastMessageAt ||
      x.lastMessagePreview !== y.lastMessagePreview ||
      x.lastMessageFromMe !== y.lastMessageFromMe ||
      (x.labels?.length ?? 0) !== (y.labels?.length ?? 0)
    ) {
      return false;
    }
  }
  return true;
}

const DAY = 86_400_000;

/**
 * Initials from letters only. Names can hold emoji ("K🌙mal"); slicing by UTF-16 units cut an emoji in half
 * and drew "K�", so read whole letters with \p{L}.
 */
function initials(name: string) {
  const parts = name.trim().split(/\s+/).map((p) => p.match(/\p{L}/gu) ?? []).filter((l) => l.length);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).join("").toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** "918148141286" → "+91 81481 41286"; other countries "+971 528184716". Not a phone number: left as it is. */
export function prettyPhone(raw: string) {
  const d = raw.replace(/[^\d]/g, "");
  if (!/^\+?\d{10,15}$/.test(raw.replace(/\s/g, "")) || d.length < 10) return raw;
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  const cc = d.length > 10 ? d.slice(0, d.length - 9 > 3 ? 3 : d.length - 9) : "";
  return cc ? `+${cc} ${d.slice(cc.length)}` : d;
}

/** The name to show: a bare number reads as a formatted phone number. */
const shownName = (name: string) => (/^\+?\d[\d\s]{9,}$/.test(name.trim()) ? prettyPhone(name.trim()) : name);

/** A phone-number thread has no name to shorten, so it gets a phone glyph instead. */
function ChatAvatar({ name, picture, className }: { name: string; picture?: string; className?: string }) {
  const isPhone = name.trim().startsWith("+");
  return (
    <Avatar className={cn("shrink-0 text-[11px]", className)}>
      {picture ? <AvatarImage src={picture} alt="" /> : null}
      <AvatarFallback>{isPhone ? <Phone className="size-3.5" /> : initials(name)}</AvatarFallback>
    </Avatar>
  );
}

function clockOf(t: number) {
  return new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

function dayKey(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(t: number) {
  const now = new Date();
  const d = new Date(t);
  const today = dayKey(now.getTime());
  const yesterday = dayKey(now.getTime() - DAY);
  const key = dayKey(t);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function shortWhen(t?: number) {
  if (!t) return "";
  const now = Date.now();
  if (dayKey(t) === dayKey(now)) return clockOf(t);
  if (dayKey(t) === dayKey(now - DAY)) return "Yesterday";
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** The number to show for a thread, whether it is addressed by phone or by linked ID. */
function jidNumber(c: { phoneJid?: string; remoteJid: string }) {
  return (c.phoneJid ?? c.remoteJid).replace(/@s\.whatsapp\.net$/, "").replace(/@lid$/, "");
}

/** The number as people read it. A private "@lid" id is not a phone number, so it is not formatted. */
function shownNumber(c: { phoneJid?: string; remoteJid: string }) {
  const raw = jidNumber(c);
  return c.phoneJid || c.remoteJid.endsWith("@s.whatsapp.net") ? prettyPhone(raw) : raw;
}

const SLASH = [
  {
    cmd: "/quickpay",
    label: "Send a QuickPay link",
    icon: Wallet,
    text: "Hello {{first_name}}, here is your secure payment link for {{conference}}: {{link}}",
  },
  {
    cmd: "/reminder",
    label: "Payment reminder",
    icon: Send,
    text: "Hello {{first_name}}, a gentle reminder that your registration fee for {{conference}} is still pending. Reply here if you need help.",
  },
  {
    cmd: "/acceptance",
    label: "Acceptance note",
    icon: Sparkles,
    text: "Good news, {{first_name}}: your paper {{paper_id}} has been accepted for {{conference}}. Your acceptance letter is in your dashboard.",
  },
  {
    cmd: "/tracker",
    label: "Paper status",
    icon: Link2,
    text: "Hello {{first_name}}, your paper {{paper_id}} is currently at the {{stage}} stage. You can follow it in your dashboard.",
  },
];

/* ── the inbox ───────────────────────────────────────────── */

export function WhatsAppInbox() {
  const [chats, setChats] = useState<WaChat[]>([]);
  const [profiles, setProfiles] = useState<Record<string, { picture?: string; status?: string }>>({});
  const profileAsked = useRef<Set<string>>(new Set());
  /** Business details, group members and labels for the open chat. */
  const [business, setBusiness] = useState<{ description?: string; category?: string; email?: string; website?: string; address?: string; catalogue: { name: string; price?: string }[] } | null>(null);
  const [group, setGroup] = useState<{ subject?: string; description?: string; size?: number; participants: { id: string; name?: string; admin?: string }[] } | null>(null);
  const [labels, setLabels] = useState<{ id: string; name: string; color?: string }[]>([]);
  const [labelBusy, setLabelBusy] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  /** "typing…" from the webhook, best effort. */
  const [peerPresence, setPeerPresence] = useState("available");
  const [loadingChats, setLoadingChats] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ComposerValue>([]);
  const [sending, setSending] = useState(false);
  const [pane, setPane] = useState<"list" | "thread">("list");
  const [showSlash, setShowSlash] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newName, setNewName] = useState("");
  const [checking, setChecking] = useState(false);
  const [numberCheck, setNumberCheck] = useState<{ ok: boolean; exists: boolean; detail?: string } | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const presenceAt = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const readSent = useRef("");

  /* message actions */
  const [replyTo, setReplyTo] = useState<WaMessage | null>(null);
  const [reactions, setReactions] = useState<Record<string, Record<string, number>>>({});
  const [deletedForAll, setDeletedForAll] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [infoFor, setInfoFor] = useState<WaMessage | null>(null);
  const [forwardFor, setForwardFor] = useState<WaMessage | null>(null);
  const [forwardTo, setForwardTo] = useState("");
  const [forwarding, setForwarding] = useState(false);

  /* composer extras */
  const [attachOpen, setAttachOpen] = useState(false);
  const [pendingKind, setPendingKind] = useState<"image" | "document" | "audio" | "sticker" | null>(null);
  const [pending, setPending] = useState<PendingAttachment | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [extrasBusy, setExtrasBusy] = useState(false);

  /* chat row menu */
  const [hiddenChats, setHiddenChats] = useState<Set<string>>(new Set());
  const [chatMenu, setChatMenu] = useState<{ jid: string; rect: DOMRect } | null>(null);
  const [blockTarget, setBlockTarget] = useState<WaChat | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);

  function focusComposer() {
    composerRef.current?.querySelector("textarea")?.focus();
  }

  /** Best effort: WhatsApp shows "typing…" to the customer, at most once every four seconds. */
  function tellTyping() {
    if (!chat) return;
    const now = Date.now();
    if (now - presenceAt.current < 4000) return;
    presenceAt.current = now;
    void fetch("/api/organizer/whatsapp/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: chat.phoneJid ?? chat.remoteJid, presence: "composing" }),
    }).catch(() => {});
  }

  function stopTyping() {
    if (!chat) return;
    presenceAt.current = 0;
    void fetch("/api/organizer/whatsapp/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: chat.phoneJid ?? chat.remoteJid, presence: "paused" }),
    }).catch(() => {});
  }

  const chat = useMemo(() => chats.find((c) => c.remoteJid === selected) ?? null, [chats, selected]);
  const scroll = useChatScroll({ itemCount: messages.length, layoutKey: selected ?? "none" });

  const loadChats = useCallback(async (silent = false) => {
    if (!silent) setLoadingChats(true);
    setChatError(null);
    try {
      const res = await fetch("/api/organizer/whatsapp/chats?limit=80");
      const data = (await res.json()) as { ok?: boolean; chats?: WaChat[]; detail?: string };
      if (!data.ok) {
        setChatError(data.detail ?? "The WhatsApp engine did not answer.");
      } else {
        setChats((prev) => {
          const next = data.chats ?? [];
          return sameChats(prev, next) ? prev : next;
        });
        setChatError(null);
      }
    } catch {
      setChatError("Could not reach the Worker. Is the dev server running?");
    } finally {
      if (!silent) setLoadingChats(false);
    }
  }, []);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  const loadMessages = useCallback(async (jid: string, silent = false) => {
    if (!silent) setLoadingMessages(true);
    setMessageError(null);
    try {
      const res = await fetch(`/api/organizer/whatsapp/messages?jid=${encodeURIComponent(jid)}&limit=200`);
      const data = (await res.json()) as { ok?: boolean; messages?: WaMessage[]; detail?: string };
      if (!data.ok) {
        setMessageError(data.detail ?? "History did not load.");
        setMessages([]);
      } else {
        const server = data.messages ?? [];
        setMessages((prev) => {
          const seen = new Set(server.map((m) => m.id));
          // A photo this browser just sent stays on screen until the engine lists it.
          const mine = prev.filter((m) => m.localSrc && !seen.has(m.id));
          const next = mine.length ? [...server, ...mine].sort((a, b) => a.timestamp - b.timestamp) : server;
          return sameMessages(prev, next) ? prev : next;
        });
      }
    } catch {
      setMessageError("Could not reach the Worker.");
      setMessages([]);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  /**
   * Keep the inbox live without a click: the open thread every 20 s, the thread
   * list every 60 s, and both the moment the tab comes back into view. Silent,
   * so no spinner and no scroll jump. One Worker request per tick.
   */
  useEffect(() => {
    if (!selected) return;
    const tickThread = () => {
      if (document.visibilityState !== "visible") return;
      void loadMessages(selected, true);
    };
    const threadTimer = window.setInterval(tickThread, 20_000);
    const listTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadChats(true);
    }, 60_000);
    const onWake = () => {
      if (document.visibilityState !== "visible") return;
      tickThread();
      void loadChats(true);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      window.clearInterval(threadTimer);
      window.clearInterval(listTimer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [selected, loadMessages, loadChats]);

  /** Real WhatsApp photos and "about" lines, one request at a time, cached for the session. */
  useEffect(() => {
    const missing = chats.filter((c) => !profileAsked.current.has(c.remoteJid)).slice(0, 40);
    if (!missing.length) return;
    let cancelled = false;
    void (async () => {
      for (const c of missing) {
        if (cancelled) return;
        profileAsked.current.add(c.remoteJid);
        try {
          const res = await fetch(`/api/organizer/whatsapp/profile?jid=${encodeURIComponent(c.phoneJid ?? c.remoteJid)}`);
          const data = (await res.json()) as { ok?: boolean; picture?: string; status?: string };
          if (!cancelled && data.ok) {
            setProfiles((p) => ({ ...p, [c.remoteJid]: { picture: data.picture, status: data.status } }));
          }
        } catch {
          /* a contact with no photo is not an error worth showing */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chats]);

  /** Business details, group members and the label list for the open chat. */
  useEffect(() => {
    if (!chat) return;
    let cancelled = false;
    setBusiness(null);
    setGroup(null);
    const jid = chat.phoneJid ?? chat.remoteJid;
    void (async () => {
      try {
        const res = await fetch(`/api/organizer/whatsapp/business?jid=${encodeURIComponent(jid)}`);
        const data = (await res.json()) as { ok?: boolean; business?: { description?: string; category?: string; email?: string; website?: string; address?: string; catalogue: { name: string; price?: string }[] } };
        const b = data.business;
        if (!cancelled && data.ok && b && (b.description || b.category || b.address || b.website || b.catalogue?.length)) setBusiness(b);
      } catch {
        /* not a business account, or the engine has no business route */
      }
    })();
    if (chat.isGroup) {
      void (async () => {
        try {
          const res = await fetch(`/api/organizer/whatsapp/group?jid=${encodeURIComponent(chat.remoteJid)}`);
          const data = (await res.json()) as { ok?: boolean; group?: { subject?: string; description?: string; size?: number; participants: { id: string; name?: string; admin?: string }[] } };
          if (!cancelled && data.ok) setGroup(data.group ?? null);
        } catch {
          /* no group info */
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [chat]);

  /** The account's labels, read once. */
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/organizer/whatsapp/labels");
        const data = (await res.json()) as { ok?: boolean; labels?: { id: string; name: string; color?: string }[] };
        if (data.ok && data.labels) setLabels(data.labels);
      } catch {
        /* an engine without labels */
      }
    })();
  }, []);

  /** "typing…" for the open chat, polled while it is open. */
  useEffect(() => {
    if (!chat) return;
    let cancelled = false;
    const jid = chat.phoneJid ?? chat.remoteJid;
    const tick = async () => {
      try {
        const res = await fetch(`/api/organizer/whatsapp/presence?jid=${encodeURIComponent(jid)}`);
        const data = (await res.json()) as { ok?: boolean; state?: string };
        if (!cancelled) setPeerPresence(data.ok ? (data.state ?? "available") : "available");
      } catch {
        if (!cancelled) setPeerPresence("available");
      }
    };
    void tick();
    const t = window.setInterval(tick, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [chat]);

  /** Add or remove one label on the open chat. */
  async function toggleLabel(labelId: string, on: boolean) {
    if (!chat) return;
    setLabelBusy(labelId);
    haptic("select");
    try {
      const res = await fetch("/api/organizer/whatsapp/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid: chat.phoneJid ?? chat.remoteJid, labelId, action: on ? "add" : "remove" }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (!data.ok) throw new Error(data.detail || "The engine refused the label.");
      const label = labels.find((l) => l.id === labelId);
      setChats((list) =>
        list.map((c) =>
          c.remoteJid === chat.remoteJid
            ? {
                ...c,
                labels: on
                  ? [...(c.labels ?? []).filter((l) => l.id !== labelId), ...(label ? [label] : [])]
                  : (c.labels ?? []).filter((l) => l.id !== labelId),
              }
            : c,
        ),
      );
      haptic("success");
    } catch (e) {
      haptic("error");
      toast("Label not saved", { type: "error", description: e instanceof Error ? e.message : "Try again." });
    } finally {
      setLabelBusy(null);
    }
  }

  function openChat(c: WaChat) {
    haptic("select");
    setSelected(c.remoteJid);
    setPane("thread");
    setDraft([]);
    setShowSlash(false);
    setMessages([]);
    setReplyTo(null);
    scroll.resetScroll(true);
    void loadMessages(c.remoteJid);
  }

  /** Opening a thread with unread messages tells WhatsApp they were read. */
  useEffect(() => {
    if (!chat || chat.unreadCount <= 0 || messages.length === 0) return;
    const key = `${chat.remoteJid}:${messages.length}`;
    if (readSent.current === key) return;
    readSent.current = key;
    const ids = messages
      .filter((m) => !m.fromMe)
      .slice(-chat.unreadCount)
      .map((m) => m.id);
    if (!ids.length) return;
    void fetch("/api/organizer/whatsapp/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jid: chat.remoteJid, messageIds: ids }),
    }).catch(() => {});
  }, [chat, messages]);

  /** Ask WhatsApp whether the number is reachable before we open a thread on it. */
  async function checkNewNumber() {
    const digits = newPhone.replace(/[^\d]/g, "");
    if (digits.length < 8) {
      setNumberCheck({ ok: false, exists: false, detail: "Enter the full number, including the country code." });
      return;
    }
    setChecking(true);
    setNumberCheck(null);
    try {
      const res = await fetch("/api/organizer/whatsapp/check-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: digits }),
      });
      const data = (await res.json()) as { ok?: boolean; exists?: boolean; detail?: string };
      setNumberCheck({
        ok: Boolean(data.ok),
        exists: Boolean(data.exists),
        detail: data.detail,
      });
    } catch {
      setNumberCheck({ ok: false, exists: false, detail: "Could not reach the Worker." });
    } finally {
      setChecking(false);
    }
  }

  /** Open a thread on a number, reusing the existing one when it is already in the list. */
  function startNewChat() {
    const digits = newPhone.replace(/[^\d]/g, "");
    if (!digits) return;
    const jid = `${digits}@s.whatsapp.net`;
    const existing = chats.find((c) => c.remoteJid === jid || c.phoneJid === jid);
    setNewOpen(false);
    setNewPhone("");
    setNewName("");
    setNumberCheck(null);
    if (existing) {
      openChat(existing);
      return;
    }
    const fresh: WaChat = {
      id: jid,
      remoteJid: jid,
      name: newName.trim() || `+${digits}`,
      unreadCount: 0,
      lastMessageAt: Date.now(),
    };
    setChats((list) => [fresh, ...list]);
    openChat(fresh);
  }

  async function send(text: string) {
    const body = text.trim();
    if (!body || !chat || sending) return;
    setSending(true);
    const tempId = `tmp-${Date.now()}`;
    const quoted = replyTo
      ? { author: replyTo.fromMe ? "You" : chat.name, preview: replyTo.text || "Attachment" }
      : undefined;
    const optimistic: WaMessage = {
      id: tempId,
      remoteJid: chat.remoteJid,
      fromMe: true,
      text: body,
      type: "conversation",
      timestamp: Date.now(),
      status: "sending",
      quoted,
    };
    setMessages((m) => [...m, optimistic]);
    scroll.atBottomRef.current = true;
    setDraft([]);
    setReplyTo(null);
    try {
      const res = await fetch("/api/organizer/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: chat.phoneJid ?? chat.remoteJid,
          text: body,
          quotedMessageId: replyTo?.id,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; messageId?: string; detail?: string };
      setMessages((m) =>
        m.map((x) => (x.id === tempId ? { ...x, id: data.messageId ?? tempId, status: data.ok ? "sent" : "failed" } : x)),
      );
      if (data.ok) {
        haptic("success");
        stopTyping();
        setChats((list) =>
          list.map((c) =>
            c.remoteJid === chat.remoteJid
              ? { ...c, lastMessagePreview: body, lastMessageAt: Date.now(), lastMessageFromMe: true }
              : c,
          ),
        );
      } else {
        haptic("error");
        toast("Message not sent", { type: "error", description: data.detail ?? "The WhatsApp engine refused it." });
      }
    } catch {
      setMessages((m) => m.map((x) => (x.id === tempId ? { ...x, status: "failed" } : x)));
      haptic("error");
      toast("Message not sent", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setSending(false);
    }
  }

  /** A failed message keeps its text, so the retry is a fresh send of the same words. */
  async function retry(m: WaMessage) {
    if (!chat || !m.text.trim()) return;
    haptic("tap");
    setMessages((list) => list.filter((x) => x.id !== m.id));
    await send(m.text);
  }

  /* ── message actions ───────────────────────────────────── */

  function reply(m: WaMessage) {
    haptic("tap");
    setReplyTo(m);
    focusComposer();
  }

  async function react(m: WaMessage, emoji: string) {
    haptic("tap");
    const base = reactions[m.id] ?? Object.fromEntries((m.reactions ?? []).map((r) => [r.emoji, r.count]));
    const before = base;
    setReactions((all) => {
      const next = { ...(all[m.id] ?? base) };
      if ((next[emoji] ?? 0) > 0) {
        if (next[emoji] <= 1) delete next[emoji];
        else next[emoji] -= 1;
      } else {
        next[emoji] = (next[emoji] ?? 0) + 1;
      }
      return { ...all, [m.id]: next };
    });
    try {
      const res = await fetch("/api/organizer/whatsapp/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid: m.remoteJid, messageId: m.id, fromMe: m.fromMe, emoji }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (!data.ok) {
        setReactions((all) => ({ ...all, [m.id]: before }));
        toast("Reaction not sent", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      setReactions((all) => ({ ...all, [m.id]: before }));
      toast("Reaction not sent", { type: "error", description: "Could not reach the Worker." });
    }
  }

  async function deleteForEveryone(m: WaMessage) {
    haptic("tap");
    try {
      const res = await fetch("/api/organizer/whatsapp/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid: m.remoteJid, messageId: m.id, fromMe: m.fromMe }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) {
        setDeletedForAll((s) => new Set(s).add(m.id));
        toast("Deleted for everyone");
      } else {
        toast("Could not delete for everyone", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      toast("Could not delete for everyone", { type: "error", description: "Could not reach the Worker." });
    }
  }

  function deleteForMe(m: WaMessage) {
    haptic("tap");
    setHidden((s) => new Set(s).add(m.id));
    toast("Deleted for you");
  }

  async function copyMessage(m: WaMessage) {
    try {
      await navigator.clipboard.writeText(m.text);
      toast("Copied");
    } catch {
      toast("Could not copy", { type: "error", description: "The browser blocked clipboard access." });
    }
  }

  function saveAs(m: WaMessage) {
    const blob = new Blob([m.text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `whatsapp-${m.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function doForward() {
    if (!forwardFor || !forwardTo.trim()) return;
    setForwarding(true);
    try {
      const res = await fetch("/api/organizer/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: forwardTo.trim(), text: forwardFor.text }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) {
        toast("Forwarded");
        setForwardFor(null);
        setForwardTo("");
      } else {
        toast("Could not forward", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      toast("Could not forward", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setForwarding(false);
    }
  }

  /* ── composer extras ───────────────────────────────────── */

  /** Photos & videos takes both; the file's own type decides the bubble. */
  function pickFile(kind: "image" | "document" | "audio" | "sticker") {
    setPendingKind(kind);
    setAttachOpen(false);
    const input = fileRef.current;
    if (!input) return;
    input.accept =
      kind === "image"
        ? "image/*,video/*"
        : kind === "audio"
          ? "audio/*"
          : kind === "sticker"
            ? "image/webp,image/png"
            : "*/*";
    input.capture = "";
    input.value = "";
    input.click();
  }

  /** Hold the file in the composer: preview, optional caption, then send. */
  function attachFile(file: File) {
    if (!chat) return;
    if (file.size > 12 * 1024 * 1024) {
      toast("File too large", { type: "error", description: "Keep it under 12 MB." });
      return;
    }
    const hint = pendingKind;
    const kind: PendingAttachment["kind"] =
      hint === "sticker"
        ? "sticker"
        : hint === "document"
          ? "document"
          : file.type.startsWith("image/")
            ? "image"
            : file.type.startsWith("video/")
              ? "video"
              : file.type.startsWith("audio/")
                ? "audio"
                : "document";
    const previewUrl =
      kind === "image" || kind === "video" || kind === "audio" ? URL.createObjectURL(file) : undefined;
    setPending((old) => {
      if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
      return {
        file,
        kind,
        previewUrl,
        name: file.name || `${kind}.${kind === "image" ? "jpg" : "bin"}`,
        size: file.size,
        type: file.type || "application/octet-stream",
      };
    });
    setPendingKind(null);
    haptic("select");
    focusComposer();
  }

  /** A real camera, not the file picker: live preview, then a shutter. */
  function openCamera() {
    setAttachOpen(false);
    setPendingKind("image");
    setCameraError(null);
    setCameraOpen(true);
  }

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera api");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) setCameraError("No camera here. Allow the camera in the browser, or use Photos & videos.");
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [cameraOpen, facing]);

  function shoot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCameraOpen(false);
        attachFile(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  }

  function clearPending() {
    setPending((old) => {
      if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
      return null;
    });
  }

  function readAsDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }

  /** Send the waiting photo or file, with the composer text as its caption. */
  async function sendMedia() {
    if (!chat || !pending || sending) return;
    const attachment = pending;
    const caption = getComposerText(draft).trim();
    const tempId = `tmp-${Date.now()}`;
    const optimistic: WaMessage = {
      id: tempId,
      remoteJid: chat.remoteJid,
      fromMe: true,
      text: caption,
      type: `${attachment.kind}Message`,
      timestamp: Date.now(),
      status: "sending",
      media: {
        kind: attachment.kind,
        mimetype: attachment.type,
        fileName: attachment.name,
        caption: caption || undefined,
      },
      localSrc: attachment.previewUrl,
    };
    setMessages((m) => [...m, optimistic]);
    scroll.atBottomRef.current = true;
    setPending(null);
    setDraft([]);
    setSending(true);
    try {
      const dataUrl = await readAsDataUrl(attachment.file);
      const res = await fetch("/api/organizer/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: chat.phoneJid ?? chat.remoteJid,
          media: dataUrl,
          mediaType: attachment.kind === "sticker" ? "image" : attachment.kind,
          fileName: attachment.name,
          text: caption,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; messageId?: string; detail?: string };
      setMessages((m) =>
        m.map((x) => (x.id === tempId ? { ...x, id: data.messageId ?? tempId, status: data.ok ? "sent" : "failed" } : x)),
      );
      if (data.ok) {
        haptic("success");
        stopTyping();
        const label =
          caption ||
          (attachment.kind === "image"
            ? "Photo"
            : attachment.kind === "video"
              ? "Video"
              : attachment.kind === "audio"
                ? "Voice message"
                : attachment.kind === "sticker"
                  ? "Sticker"
                  : "Document");
        setChats((list) =>
          list.map((c) =>
            c.remoteJid === chat.remoteJid
              ? { ...c, lastMessagePreview: label, lastMessageAt: Date.now(), lastMessageFromMe: true }
              : c,
          ),
        );
      } else {
        haptic("error");
        toast("Not sent", { type: "error", description: data.detail ?? "The WhatsApp engine refused it." });
      }
    } catch {
      setMessages((m) => m.map((x) => (x.id === tempId ? { ...x, status: "failed" } : x)));
      haptic("error");
      toast("Not sent", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setSending(false);
    }
  }

  async function sendPoll() {
    if (!chat) return;
    const values = pollOptions.map((v) => v.trim()).filter(Boolean);
    if (!pollQuestion.trim() || values.length < 2) {
      toast("A poll needs a question and two options", { type: "error" });
      return;
    }
    setExtrasBusy(true);
    try {
      const res = await fetch("/api/organizer/whatsapp/send-poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: chat.phoneJid ?? chat.remoteJid, name: pollQuestion.trim(), values }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) {
        toast("Poll sent");
        setPollOpen(false);
        setPollQuestion("");
        setPollOptions(["", ""]);
        void loadMessages(chat.remoteJid);
      } else {
        toast("Poll not sent", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      toast("Poll not sent", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setExtrasBusy(false);
    }
  }

  async function sendContact() {
    if (!chat) return;
    if (!contactName.trim() || !contactPhone.trim()) {
      toast("A contact needs a name and a phone", { type: "error" });
      return;
    }
    setExtrasBusy(true);
    try {
      const res = await fetch("/api/organizer/whatsapp/send-contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: chat.phoneJid ?? chat.remoteJid, fullName: contactName.trim(), phone: contactPhone.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) {
        toast("Contact sent");
        setContactOpen(false);
        setContactName("");
        setContactPhone("");
        void loadMessages(chat.remoteJid);
      } else {
        toast("Contact not sent", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      toast("Contact not sent", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setExtrasBusy(false);
    }
  }

  const visibleChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chats.filter((c) => !hiddenChats.has(c.remoteJid));
    if (!q) return list;
    return list.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.lastMessagePreview ?? "").toLowerCase().includes(q),
    );
  }, [chats, query, hiddenChats]);

  /* ── contact details: business, group, labels ───────────── */

  function contactDetails() {
    if (!chat) return null;
    const on = new Set((chat.labels ?? []).map((l) => l.id));
    const available = labels.filter((l) => !on.has(l.id));
    return (
      <>
        {business && (
          <div className="rounded-xl border border-line bg-paper p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-3">
              <Store className="size-3" /> Business
            </p>
            {business.category && (
              <span className="mt-1.5 inline-flex rounded-full bg-brand-wash px-2 py-0.5 text-[10.5px] font-medium text-brand-ink">
                {business.category}
              </span>
            )}
            {business.description && <p className="mt-1.5 text-[11.5px] leading-snug text-ink-2">{business.description}</p>}
            <dl className="mt-2 flex flex-col gap-1 text-[11.5px]">
              {business.address && (
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-ink-3">Address</dt>
                  <dd className="min-w-0 text-ink">{business.address}</dd>
                </div>
              )}
              {business.website && (
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-ink-3">Website</dt>
                  <dd className="min-w-0 truncate text-ink">{business.website}</dd>
                </div>
              )}
              {business.email && (
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-ink-3">Email</dt>
                  <dd className="min-w-0 truncate text-ink">{business.email}</dd>
                </div>
              )}
            </dl>
            {business.catalogue.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2 text-[11.5px]">
                {business.catalogue.map((p, i) => (
                  <li key={`${p.name}-${i}`} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate text-ink-2">{p.name}</span>
                    {p.price && <span className="num shrink-0 text-ink">{p.price}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {group && (
          <div className="rounded-xl border border-line bg-paper p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-3">
              <Users className="size-3" /> Group · {group.size ?? group.participants.length} members
            </p>
            {group.description && <p className="mt-1.5 text-[11.5px] leading-snug text-ink-2">{group.description}</p>}
            <ul className="mt-2 flex flex-col gap-1.5">
              {group.participants.slice(0, 8).map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-[11.5px]">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-sunken text-[9px] font-semibold text-ink-2">
                    {initials(p.name || p.id)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">{p.name || `+${p.id.replace(/@.*/, "")}`}</span>
                  {p.admin && p.admin !== "false" && (
                    <span className="shrink-0 rounded-full bg-brand-wash px-1.5 py-0.5 text-[9px] font-medium text-brand-ink">
                      {p.admin === "superadmin" ? "Owner" : "Admin"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {group.participants.length > 8 && (
              <p className="mt-1.5 text-[10.5px] text-ink-3">and {group.participants.length - 8} more</p>
            )}
          </div>
        )}

        <div className="rounded-xl border border-line bg-paper p-3">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-3">
            <Tag className="size-3" /> Labels
            <InfoTip label="What are labels?">WhatsApp labels you made on your phone. They are saved on the phone, not here.</InfoTip>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(chat.labels ?? []).length === 0 && <span className="text-[11px] text-ink-3">No labels on this chat.</span>}
            {(chat.labels ?? []).map((l) => (
              <span
                key={l.id}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10.5px] text-ink-2"
              >
                <span className="size-1.5 rounded-full" style={{ background: l.color || "var(--brand)" }} />
                {l.name}
                <button
                  type="button"
                  aria-label={`Remove label ${l.name}`}
                  disabled={labelBusy === l.id}
                  onClick={() => void toggleLabel(l.id, false)}
                  className="tap relative -mr-0.5 grid size-4 place-items-center rounded-full text-ink-3 hover:bg-sunken"
                >
                  {labelBusy === l.id ? <Loader2 className="size-2.5 animate-spin" /> : <X className="size-2.5" />}
                </button>
              </span>
            ))}
          </div>
          {available.length > 0 && (
            <Menu>
              <MenuTrigger
                render={
                  <Button size="xs" variant="outline" className="mt-2">
                    <Plus /> Add label
                  </Button>
                }
              />
              <MenuPopup align="start">
                {available.map((l) => (
                  <MenuItem key={l.id} disabled={labelBusy === l.id} onClick={() => void toggleLabel(l.id, true)}>
                    <span className="size-2 rounded-full" style={{ background: l.color || "var(--brand)" }} />
                    {l.name}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          )}
        </div>
      </>
    );
  }

  /* ── chat row menu ─────────────────────────────────────── */

  function openChatMenu(c: WaChat, rect: DOMRect) {
    haptic("tap");
    setChatMenu({ jid: c.remoteJid, rect });
  }

  async function chatAction(path: "archive" | "unread", c: WaChat, body: Record<string, unknown>, done: string) {
    try {
      const res = await fetch(`/api/organizer/whatsapp/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jid: c.remoteJid, ...body }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) {
        toast(done);
        void loadChats();
      } else {
        toast("Not done", { type: "error", description: data.detail ?? "The engine refused it." });
      }
    } catch {
      toast("Not done", { type: "error", description: "Could not reach the Worker." });
    }
  }

  async function doBlock() {
    if (!blockTarget) return;
    const number = blockTarget.phoneJid ?? blockTarget.remoteJid;
    try {
      const res = await fetch("/api/organizer/whatsapp/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number, status: "block" }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string };
      if (data.ok) toast("Blocked");
      else toast("Not blocked", { type: "error", description: data.detail ?? "The engine refused it." });
    } catch {
      toast("Not blocked", { type: "error", description: "Could not reach the Worker." });
    } finally {
      setBlockTarget(null);
    }
  }

  const draftText = getComposerText(draft);
  const menuChat = chatMenu ? (chats.find((c) => c.remoteJid === chatMenu.jid) ?? null) : null;
  /** Messages deleted for me are hidden from this browser only. */
  const visibleMessages = useMemo(() => messages.filter((m) => !hidden.has(m.id)), [messages, hidden]);
  /** Where the unread run starts, so the divider sits above the first unread message. */
  const unreadStart =
    chat && chat.unreadCount > 0 && visibleMessages.length > 0
      ? Math.max(0, visibleMessages.length - chat.unreadCount)
      : -1;
  const slashMatches =
    draftText.startsWith("/") && !draftText.includes(" ")
      ? SLASH.filter((s) => s.cmd.startsWith(draftText.toLowerCase()))
      : [];

  function applySlash(cmd: (typeof SLASH)[number]) {
    haptic("tap");
    setDraft([{ type: "text", text: cmd.text }]);
    setShowSlash(false);
    focusComposer();
  }

  return (
    <div className="flex min-h-0 flex-col gap-3 pb-24 lg:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-ink-3">
          Live from your WhatsApp. Chats, history and read ticks arrive as they happen; nothing is kept in this browser.
        </p>
        <Button size="xs" variant="outline" className="ml-auto" onClick={() => void loadChats()} disabled={loadingChats}>
          {loadingChats ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh
        </Button>
      </div>

      {chatError && chats.length > 0 && (
        <ChatStatusBar
          title="Reconnecting"
          description="The WhatsApp engine did not answer. These are the last threads it sent."
          action={
            <Button size="xs" variant="outline" onClick={() => void loadChats()} disabled={loadingChats}>
              {loadingChats ? <Loader2 className="animate-spin" /> : <RefreshCw />} Retry
            </Button>
          }
        />
      )}

      <div className="grid h-[calc(100dvh-250px)] min-h-[400px] min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card lg:h-[calc(100dvh-260px)] lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_280px]">
        {/* Threads */}
        <div className={cn("flex min-h-0 min-w-0 flex-col border-line lg:border-r", pane === "thread" && "hidden lg:flex")}>
          <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats"
                aria-label="Search chats"
                className="h-8 pl-8 text-[13px]"
              />
            </div>
            <Button size="icon-sm" variant="ghost" aria-label="New chat" onClick={() => setNewOpen(true)}>
              <Plus />
            </Button>
            <span className="num rounded-full bg-sunken px-2 py-0.5 text-[11px] text-ink-2">{visibleChats.length}</span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {loadingChats && chats.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-6 text-xs text-ink-3">
                <Loader2 className="size-3.5 animate-spin" /> Reading threads from WhatsApp...
              </div>
            ) : chatError ? (
              <div className="grid place-items-center p-4">
                <ChatEmptyState
                  icon={<CircleAlert className="size-5" />}
                  title="Disconnected"
                  description={chatError}
                >
                  <Button size="xs" variant="outline" onClick={() => void loadChats()} disabled={loadingChats}>
                    {loadingChats ? <Loader2 className="animate-spin" /> : <RefreshCw />} Try again
                  </Button>
                </ChatEmptyState>
              </div>
            ) : visibleChats.length === 0 ? (
              <p className="px-3 py-6 text-xs text-ink-3">No chats match "{query}".</p>
            ) : (
              <ul className="flex flex-col">
                {visibleChats.map((c) => {
                  const on = c.remoteJid === selected;
                  return (
                    <li key={c.remoteJid}>
                      <button
                        type="button"
                        onClick={() => {
                          if (suppressClick.current) {
                            suppressClick.current = false;
                            return;
                          }
                          openChat(c);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openChatMenu(c, e.currentTarget.getBoundingClientRect());
                        }}
                        onPointerDown={(e) => {
                          if (e.pointerType !== "touch") return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          longPress.current = setTimeout(() => {
                            suppressClick.current = true;
                            openChatMenu(c, rect);
                          }, 500);
                        }}
                        onPointerUp={() => {
                          if (longPress.current) clearTimeout(longPress.current);
                        }}
                        onPointerLeave={() => {
                          if (longPress.current) clearTimeout(longPress.current);
                        }}
                        aria-current={on ? "true" : undefined}
                        className={cn(
                          "flex w-full items-start gap-2.5 border-b border-line/70 px-3 py-2.5 text-left transition-colors",
                          on ? "bg-brand-wash/60" : "hover:bg-paper",
                        )}
                      >
                        <ChatAvatar name={c.name} picture={profiles[c.remoteJid]?.picture} className="mt-0.5 size-8" />
                        {c.isGroup && (
                          <span className="sr-only">Group chat</span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                              {c.isGroup && <Users className="mr-1 inline size-3 text-ink-3" aria-hidden />}
                              {shownName(c.name)}
                            </span>
                            <span className="num shrink-0 text-[10.5px] text-ink-3">{shortWhen(c.lastMessageAt)}</span>
                          </span>
                          <span className="mt-0.5 flex items-center gap-1">
                            {c.lastMessageFromMe && <CheckCheck className="size-3 shrink-0 text-ink-3" />}
                            <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
                              {c.lastMessagePreview || "No messages yet"}
                            </span>
                            {c.unreadCount > 0 && (
                              <span className="num grid size-4 shrink-0 place-items-center rounded-full bg-brand text-[9.5px] font-semibold text-white">
                                {c.unreadCount}
                              </span>
                            )}
                          </span>
                          {c.labels && c.labels.length > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {c.labels.slice(0, 3).map((l) => (
                                <span
                                  key={l.id}
                                  className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-1.5 py-0.5 text-[9.5px] text-ink-2"
                                >
                                  <span className="size-1.5 rounded-full" style={{ background: l.color || "var(--brand)" }} />
                                  {l.name}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Conversation */}
        <div className={cn("flex min-h-0 min-w-0 flex-col", pane === "list" && "hidden lg:flex")}>
          {!chat ? (
            <div className="grid flex-1 place-items-center p-6">
              <ChatEmptyState
                icon={<MessageSquare className="size-5" />}
                title="Pick a conversation"
                description="Your WhatsApp chats, live. Choose one on the left, or start a new one with any number."
              >
                <Button size="sm" onClick={() => setNewOpen(true)}>
                  <Plus /> New chat
                </Button>
              </ChatEmptyState>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setPane("list")}
                  aria-label="Back to chats"
                  className="tap relative grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken lg:hidden"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <PreviewCard>
                  <PreviewCardTrigger
                    delay={350}
                    render={
                      <button
                        type="button"
                        aria-label={`Contact details for ${chat.name}`}
                        className="tap relative shrink-0 rounded-full"
                      />
                    }
                  >
                    <ChatAvatar name={chat.name} picture={profiles[chat.remoteJid]?.picture} className="size-8" />
                  </PreviewCardTrigger>
                  <PreviewCardPopup align="start" sideOffset={8} className="w-64 flex-col p-3">
                    <div className="flex items-center gap-2.5">
                      <ChatAvatar name={chat.name} picture={profiles[chat.remoteJid]?.picture} className="size-10 text-sm" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-ink">{shownName(chat.name)}</p>
                        <p className="truncate font-mono text-[10.5px] text-ink-3">{shownNumber(chat)}</p>
                      </div>
                    </div>
                    {profiles[chat.remoteJid]?.status ? (
                      <p className="mt-2 line-clamp-3 text-[11.5px] leading-snug text-ink-2">{profiles[chat.remoteJid]?.status}</p>
                    ) : null}
                    <dl className="mt-2.5 flex flex-col gap-1 border-t border-line pt-2 text-[11.5px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-3">Messages</dt>
                        <dd className="num text-ink">{messages.length}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-3">Last activity</dt>
                        <dd className="text-ink">{shortWhen(chat.lastMessageAt) || "-"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-3">Unread</dt>
                        <dd className="num text-ink">{chat.unreadCount}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-[10px] text-ink-3">Hold on a phone, hover on a computer.</p>
                  </PreviewCardPopup>
                </PreviewCard>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink">{shownName(chat.name)}</p>
                  <p className={cn("truncate text-[10.5px]", peerPresence === "composing" || peerPresence === "recording" ? "text-brand-ink" : "font-mono text-ink-3")}>
                    {peerPresence === "composing" ? "typing…" : peerPresence === "recording" ? "recording audio…" : shownNumber(chat)}
                  </p>
                </div>
                <Button size="xs" variant="ghost" className="xl:hidden" aria-label="Contact details" onClick={() => setDetailsOpen(true)}>
                  <Info />
                </Button>
                <Button size="xs" variant="ghost" onClick={() => void loadMessages(chat.remoteJid)} disabled={loadingMessages}>
                  {loadingMessages ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                </Button>
              </div>

              <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
                <SheetPopup side="right">
                  <SheetHeader>
                    <SheetTitle>{shownName(chat.name)}</SheetTitle>
                    <SheetDescription>Business details, group members and labels.</SheetDescription>
                  </SheetHeader>
                  <SheetPanel className="flex flex-col gap-3">{contactDetails()}</SheetPanel>
                </SheetPopup>
              </Sheet>

              {messageError && (
                <ChatStatusBar
                  title="History did not load"
                  description={messageError}
                  action={
                    <Button size="xs" variant="outline" onClick={() => void loadMessages(chat.remoteJid)} disabled={loadingMessages}>
                      {loadingMessages ? <Loader2 className="animate-spin" /> : <RefreshCw />} Retry
                    </Button>
                  }
                />
              )}

              <ChatConversation
                scroll={scroll}
                label={`Conversation with ${chat.name}`}
                jumpLabel="Jump to latest"
                className="bg-paper"
              >
                {loadingMessages && messages.length === 0 ? (
                  <ChatLoadingState label="Loading history" />
                ) : messageError ? (
                  <div className="grid place-items-center py-10">
                    <ChatEmptyState
                      icon={<CircleAlert className="size-5" />}
                      title="History did not load"
                      description={messageError}
                    >
                      <Button size="xs" variant="outline" onClick={() => void loadMessages(chat.remoteJid)} disabled={loadingMessages}>
                        {loadingMessages ? <Loader2 className="animate-spin" /> : <RefreshCw />} Try again
                      </Button>
                    </ChatEmptyState>
                  </div>
                ) : visibleMessages.length === 0 ? (
                  <div className="grid place-items-center py-10">
                    <ChatEmptyState
                      icon={<MessageSquare className="size-5" />}
                      title="No messages yet"
                      description="Say hello, or send a QuickPay link with /quickpay."
                    />
                  </div>
                ) : (
                  <div className="pt-4">
                    {visibleMessages.map((m, i) => {
                      const prev = visibleMessages[i - 1];
                      const newDay = !prev || dayKey(prev.timestamp) !== dayKey(m.timestamp);
                      const grouped = !newDay && prev.fromMe === m.fromMe && m.timestamp - prev.timestamp < 5 * 60_000;
                      const isDeleted = m.deleted || deletedForAll.has(m.id);
                      const engineChips = Object.fromEntries((m.reactions ?? []).map((r) => [r.emoji, r.count]));
                      const chips = reactions[m.id] ?? engineChips;
                      const canRevoke = m.fromMe && !isDeleted && Date.now() - m.timestamp < REVOKE_WINDOW_MS;
                      return (
                        <div key={m.id}>
                          {i === unreadStart && (
                            <ChatUnreadDivider className="my-4 text-[11px] text-ink-3">Unread messages</ChatUnreadDivider>
                          )}
                          {newDay && <ChatDatePill className="mb-3">{dayLabel(m.timestamp)}</ChatDatePill>}
                          <SwipeToReply className={cn(grouped ? "pt-1" : "pt-3")} disabled={isDeleted} onReply={() => reply(m)}>
                            <ChatMessage
                              side={m.fromMe ? "outgoing" : "incoming"}
                              avatar={<ChatAvatar name={chat.name} picture={profiles[chat.remoteJid]?.picture} className="size-7" />}
                              grouped={grouped}
                              animateEntrance={m.status === "sending"}
                              actions={
                                <ChatMessageActionToolbar
                                  side={m.fromMe ? "outgoing" : "incoming"}
                                  toolbarLabel="Message actions"
                                  reactionPicker={() => (
                                    <ChatReactionPicker
                                      inToolbar
                                      options={REACTIONS}
                                      selectedEmojis={Object.keys(chips)}
                                      triggerLabel="React"
                                      triggerTooltip="React"
                                      popupLabel="Pick a reaction"
                                      onSelect={(emoji) => void react(m, emoji)}
                                    />
                                  )}
                                  onReply={() => reply(m)}
                                  replyLabel="Reply"
                                  replyTooltip="Reply"
                                  moreLabel="More actions"
                                  moreTooltip="More actions"
                                  menuChildren={
                                    <>
                                      <MenuItem onClick={() => reply(m)}>
                                        <CornerDownLeft /> Reply
                                      </MenuItem>
                                      <MenuItem onClick={() => void copyMessage(m)}>
                                        <Copy /> Copy
                                      </MenuItem>
                                      <MenuItem
                                        onClick={() => {
                                          setForwardFor(m);
                                          setForwardTo("");
                                        }}
                                      >
                                        <Forward /> Forward
                                      </MenuItem>
                                      <MenuItem onClick={() => setInfoFor(m)}>
                                        <Info /> Message info
                                      </MenuItem>
                                      <MenuItem onClick={() => saveAs(m)}>
                                        <Download /> Save as
                                      </MenuItem>
                                      <MenuSeparator />
                                      <MenuItem onClick={() => deleteForMe(m)}>
                                        <Trash2 /> Delete for me
                                      </MenuItem>
                                      {canRevoke && (
                                        <MenuItem variant="destructive" onClick={() => void deleteForEveryone(m)}>
                                          <Trash2 /> Delete for everyone
                                        </MenuItem>
                                      )}
                                    </>
                                  }
                                />
                              }
                              reactions={
                                Object.keys(chips).length > 0 ? (
                                  <>
                                    {Object.entries(chips).map(([emoji, count]) => (
                                      <ChatReactionChip
                                        key={emoji}
                                        emoji={emoji}
                                        count={count}
                                        selected
                                        label={`${emoji} ${count}`}
                                        onClick={() => void react(m, emoji)}
                                      />
                                    ))}
                                  </>
                                ) : undefined
                              }
                              footer={
                                <span className="flex items-center gap-1 text-[10px] text-ink-3">
                                  <span className="num">{clockOf(m.timestamp)}</span>
                                  {m.fromMe && m.status && (
                                    <ChatDeliveryIndicator
                                      status={
                                        m.status === "sending"
                                          ? "sending"
                                          : m.status === "failed"
                                            ? "failed"
                                            : m.status === "read"
                                              ? "read"
                                              : m.status === "delivered"
                                                ? "delivered"
                                                : "sent"
                                      }
                                      label={
                                        m.status === "sending"
                                          ? "Sending"
                                          : m.status === "failed"
                                            ? "Not sent"
                                            : m.status === "read"
                                              ? "Read"
                                              : m.status === "delivered"
                                                ? "Delivered"
                                                : "Sent"
                                      }
                                    />
                                  )}
                                  {m.status === "failed" && (
                                    <button
                                      type="button"
                                      onClick={() => void retry(m)}
                                      className="ml-1 font-medium text-bad underline-offset-2 hover:underline"
                                    >
                                      Retry
                                    </button>
                                  )}
                                </span>
                              }
                            >
                              {isDeleted ? (
                                <span className="italic text-ink-3">This message was deleted</span>
                              ) : (
                                <>
                                  {m.quoted && (
                                    <ChatReplyReference
                                      author={
                                        m.quoted.author.replace(/[^\d]/g, "") === jidNumber(chat)
                                          ? chat.name
                                          : "You"
                                      }
                                      preview={m.quoted.preview}
                                      className="mb-1 border-s-2 border-brand/50 ps-2 text-ink-2"
                                    />
                                  )}
                                  {m.text === "This message was deleted" ? (
                                    <span className="italic text-ink-3">This message was deleted</span>
                                  ) : m.poll ? (
                                    <ChatPoll
                                      name={m.poll.name}
                                      options={m.poll.options}
                                      selectableCount={m.poll.selectableCount}
                                    />
                                  ) : m.media ? (
                                    <ChatMedia
                                      jid={m.remoteJid}
                                      messageId={m.id}
                                      fromMe={m.fromMe}
                                      kind={m.media.kind}
                                      mimetype={m.media.mimetype}
                                      fileName={m.media.fileName}
                                      caption={m.media.caption}
                                      localSrc={m.localSrc}
                                    />
                                  ) : m.text ? (
                                    m.text.length > 420 ? (
                                      <ChatCollapsibleMessage
                                        text={m.text}
                                        side={m.fromMe ? "outgoing" : "incoming"}
                                        showMoreLabel="Show more"
                                        showLessLabel="Show less"
                                        maxPreviewLength={420}
                                      />
                                    ) : (
                                      m.text
                                    )
                                  ) : (
                                    "Attachment"
                                  )}
                                </>
                              )}
                            </ChatMessage>
                          </SwipeToReply>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ChatConversation>

              <div
                ref={composerRef}
                className={cn(
                  "relative shrink-0 border-t border-line bg-surface p-3 transition-colors",
                  dragOver && "bg-brand-wash/40",
                )}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes("Files")) return;
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setDragOver(false);
                }}
                onDrop={(e) => {
                  if (!e.dataTransfer.files?.length) return;
                  e.preventDefault();
                  setDragOver(false);
                  attachFile(e.dataTransfer.files[0]);
                }}
                onPaste={(e) => {
                  const file = Array.from(e.clipboardData.files)[0];
                  if (!file) return;
                  e.preventDefault();
                  attachFile(file);
                }}
              >
                {dragOver && (
                  <div className="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-xl border border-dashed border-brand bg-surface/90 text-[12.5px] font-medium text-brand-ink">
                    Drop a photo or file to attach it
                  </div>
                )}
                <AnimatePresence>
                  {showSlash && slashMatches.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      className="absolute bottom-full left-3 right-3 mb-1 overflow-hidden rounded-xl border border-line bg-surface shadow-float"
                    >
                      <p className="border-b border-line px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-3">
                        Quick replies
                      </p>
                      <ul>
                        {slashMatches.map((s) => (
                          <li key={s.cmd}>
                            <button
                              type="button"
                              onClick={() => applySlash(s)}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-ink hover:bg-paper"
                            >
                              <s.icon className="size-3.5 text-ink-3" />
                              <span className="font-mono text-[11px] text-brand-ink">{s.cmd}</span>
                              <span className="min-w-0 flex-1 truncate text-ink-2">{s.label}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>

                {replyTo && (
                  <div className="mb-2 flex items-start gap-2 rounded-lg border-s-2 border-brand bg-paper px-2.5 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] font-semibold text-brand-ink">
                        Replying to {replyTo.fromMe ? "yourself" : chat.name}
                      </p>
                      <p className="truncate text-[11.5px] text-ink-2">{replyTo.text || "Attachment"}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => setReplyTo(null)}
                      className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )}

                <AnimatePresence>
                  {pending && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      className="mb-2 flex flex-wrap items-end gap-2"
                    >
                      <AttachmentChip
                        name={pending.name}
                        size={pending.size}
                        type={pending.type}
                        previewUrl={pending.previewUrl}
                        status="ready"
                        onRemove={clearPending}
                      />
                      <p className="pb-1 text-[11.5px] text-ink-3">
                        {pending.kind === "image" || pending.kind === "video"
                          ? "Add a caption below, then send"
                          : "Ready to send"}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) attachFile(file);
                  }}
                />

                <Composer
                  submitOnEnter="desktop"
                  value={draft}
                  onValueChange={(v) => {
                    setDraft(v);
                    setShowSlash(getComposerText(v).startsWith("/"));
                    if (getComposerText(v).trim()) tellTyping();
                  }}
                  onSubmit={(v) => {
                    const text = getComposerText(v).trim();
                    if (pending) {
                      void sendMedia();
                      return;
                    }
                    if (!text) return;
                    void send(text);
                  }}
                >
                  <ComposerInput
                    aria-label={`Message ${chat.name}`}
                    placeholder="Write a message, or type / for quick replies"
                    render={<textarea />}
                  />
                  <ComposerActions>
                    <ComposerActionGroup align="start">
                      <Menu open={attachOpen} onOpenChange={setAttachOpen}>
                        <MenuTrigger
                          render={
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Attach"
                              disabled={extrasBusy}
                            />
                          }
                        >
                          {extrasBusy ? <Loader2 className="animate-spin" /> : <Plus />}
                        </MenuTrigger>
                        <MenuPopup align="start" side="top" className="w-56">
                          <MenuItem onClick={() => pickFile("image")}>
                            <ImageIcon /> Photos &amp; videos
                          </MenuItem>
                          <MenuItem onClick={openCamera}>
                            <Camera /> Camera
                          </MenuItem>
                          <MenuItem onClick={() => pickFile("document")}>
                            <FileText /> Document
                          </MenuItem>
                          <MenuItem onClick={() => pickFile("audio")}>
                            <Mic /> Audio
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem
                            onClick={() => {
                              setAttachOpen(false);
                              setPollOpen(true);
                            }}
                          >
                            <BarChart3 /> Poll
                          </MenuItem>
                          <MenuItem
                            onClick={() => {
                              setAttachOpen(false);
                              setContactOpen(true);
                            }}
                          >
                            <User /> Contact
                          </MenuItem>
                        </MenuPopup>
                      </Menu>
                    </ComposerActionGroup>
                    <ComposerActionGroup align="end">
                      {pending ? (
                        <Button
                          aria-label="Send message"
                          size="icon"
                          onClick={() => void sendMedia()}
                          disabled={sending}
                        >
                          {sending ? <Loader2 className="animate-spin" /> : <Send />}
                        </Button>
                      ) : (
                        <ComposerSubmit
                          render={
                            <Button aria-label="Send message" size="icon" disabled={sending || !draftText.trim()}>
                              {sending ? <Loader2 className="animate-spin" /> : <Send />}
                            </Button>
                          }
                        />
                      )}
                    </ComposerActionGroup>
                  </ComposerActions>
                </Composer>
              </div>
            </>
          )}
        </div>

        {/* Who you are talking to */}
        <div className="hidden min-h-0 flex-col border-l border-line xl:flex">
          {chat ? (
            <ScrollArea className="min-h-0 flex-1" scrollFade scrollbarGutter>
              <div className="flex flex-col gap-4 p-4">
              <div className="flex flex-col items-center gap-2 text-center">
                <ChatAvatar name={chat.name} picture={profiles[chat.remoteJid]?.picture} className="size-14 text-lg" />
                <p className="text-[13px] font-semibold text-ink">{shownName(chat.name)}</p>
                <p className="font-mono text-[11px] text-ink-3">
                  {shownNumber(chat)}
                </p>
                {profiles[chat.remoteJid]?.status ? (
                  <p className="max-w-[220px] text-[11.5px] leading-snug text-ink-2">
                    {profiles[chat.remoteJid]?.status}
                  </p>
                ) : null}
              </div>

              <div className="rounded-xl border border-line bg-paper p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">This thread</p>
                <dl className="mt-2 flex flex-col gap-1.5 text-[12px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3">Messages</dt>
                    <dd className="num text-ink">{messages.length}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3">Last activity</dt>
                    <dd className="text-ink">{shortWhen(chat.lastMessageAt) || "-"}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3">Unread</dt>
                    <dd className="num text-ink">{chat.unreadCount}</dd>
                  </div>
                </dl>
              </div>

              {contactDetails()}

              <div className="flex flex-col gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    haptic("tap");
                    setDraft([{ type: "text", text: SLASH[0].text }]);
                    focusComposer();
                  }}
                >
                  <Wallet /> Send a QuickPay link
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    haptic("tap");
                    setDraft([{ type: "text", text: SLASH[1].text }]);
                    focusComposer();
                  }}
                >
                  <Send /> Payment reminder
                </Button>
              </div>

              <p className="text-[11px] leading-relaxed text-ink-3">
                Placeholders like <span className="font-mono">{"{{first_name}}"}</span> are filled from the paper or
                registration you link this number to.
              </p>
              </div>
            </ScrollArea>
          ) : (
            <div className="p-4 text-xs text-ink-3">Pick a thread to see who you are talking to.</div>
          )}
        </div>
      </div>

      <Sheet open={newOpen} onOpenChange={setNewOpen}>
        <SheetPopup showCloseButton={false} className="max-w-[440px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-ink">New chat</p>
              <p className="mt-0.5 text-[11px] text-ink-3">
                Any number on WhatsApp, even one you have never written to.
              </p>
            </div>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>

          <div className="flex flex-col gap-3 p-4">
            <PhoneInput
              label="WhatsApp number"
              defaultCountry="IN"
              validateOnBlur={false}
              value={newPhone}
              onChange={(v) => {
                setNewPhone(v.e164 || v.digits || "");
                setNumberCheck(null);
              }}
            />

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-ink-2">Name (optional)</span>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contact name"
                className="h-9 text-[13px]"
              />
            </label>

            {numberCheck && (
              <p
                className={cn(
                  "flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-[11.5px]",
                  numberCheck.exists ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn",
                )}
              >
                {numberCheck.exists ? <CheckCheck className="mt-0.5 size-3.5 shrink-0" /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0" />}
                {numberCheck.exists
                  ? "This number is on WhatsApp."
                  : numberCheck.detail || "This number is not on WhatsApp."}
              </p>
            )}

            <div className="mt-1 flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => void checkNewNumber()} disabled={checking || !newPhone}>
                {checking ? <Loader2 className="animate-spin" /> : <Phone />} Check number
              </Button>
              <Button size="sm" onClick={startNewChat} disabled={!newPhone}>
                <Plus /> Start chat
              </Button>
            </div>
          </div>
        </SheetPopup>
      </Sheet>

      {/* Message info */}
      <Sheet open={Boolean(infoFor)} onOpenChange={(o) => !o && setInfoFor(null)}>
        <SheetPopup showCloseButton={false} className="max-w-[420px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-ink">Message info</p>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          {infoFor && (
            <div className="flex flex-col gap-3 p-4">
              <p className="rounded-xl bg-paper px-3 py-2 text-[12.5px] text-ink">
                {infoFor.text || "Attachment"}
              </p>
              <dl className="flex flex-col gap-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-3">Direction</dt>
                  <dd className="text-ink">{infoFor.fromMe ? "Sent by you" : "Received"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-3">Sent</dt>
                  <dd className="text-ink">
                    {new Date(infoFor.timestamp).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-3">Status</dt>
                  <dd className="text-ink">{infoFor.status ?? "sent"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-3">Type</dt>
                  <dd className="text-ink">{infoFor.type}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-3">Message ID</dt>
                  <dd className="max-w-[60%] truncate font-mono text-[10.5px] text-ink-2">{infoFor.id}</dd>
                </div>
              </dl>
            </div>
          )}
        </SheetPopup>
      </Sheet>

      {/* Forward */}
      <Sheet open={Boolean(forwardFor)} onOpenChange={(o) => !o && setForwardFor(null)}>
        <SheetPopup showCloseButton={false} className="max-w-[440px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <p className="text-[13px] font-semibold text-ink">Forward message</p>
              <p className="mt-0.5 text-[11px] text-ink-3">
                WhatsApp has no forward call, so this re-sends the text to the number you pick.
              </p>
            </div>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-3 p-4">
            {forwardFor && (
              <p className="rounded-xl bg-paper px-3 py-2 text-[12.5px] text-ink-2">{forwardFor.text || "Attachment"}</p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-ink-2">Send to</span>
              <Input
                value={forwardTo}
                onChange={(e) => setForwardTo(e.target.value)}
                placeholder="Phone number, e.g. 919344900624"
                className="h-9 text-[13px]"
              />
            </label>
            {chats.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {chats.slice(0, 6).map((c) => (
                  <button
                    key={c.remoteJid}
                    type="button"
                    onClick={() => setForwardTo(c.phoneJid ?? c.remoteJid)}
                    className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-2 hover:bg-paper"
                  >
                    {shownName(c.name)}
                  </button>
                ))}
              </div>
            )}
            <Button size="sm" onClick={() => void doForward()} disabled={forwarding || !forwardTo.trim()}>
              {forwarding ? <Loader2 className="animate-spin" /> : <Forward />} Forward
            </Button>
          </div>
        </SheetPopup>
      </Sheet>

      {/* Poll */}
      <Sheet open={pollOpen} onOpenChange={setPollOpen}>
        <SheetPopup showCloseButton={false} className="max-w-[440px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-ink">New poll</p>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-3 p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-ink-2">Question</span>
              <Input
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Which session do you want?"
                className="h-9 text-[13px]"
              />
            </label>
            {pollOptions.map((opt, i) => (
              <label key={i} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-ink-2">Option {i + 1}</span>
                <Input
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((list) => list.map((v, j) => (j === i ? e.target.value : v)))
                  }
                  placeholder={i === 0 ? "Morning" : "Afternoon"}
                  className="h-9 text-[13px]"
                />
              </label>
            ))}
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="outline"
                onClick={() => setPollOptions((list) => [...list, ""])}
                disabled={pollOptions.length >= 12}
              >
                <Plus /> Add option
              </Button>
              <Button size="sm" className="ml-auto" onClick={() => void sendPoll()} disabled={extrasBusy}>
                {extrasBusy ? <Loader2 className="animate-spin" /> : <BarChart3 />} Send poll
              </Button>
            </div>
          </div>
        </SheetPopup>
      </Sheet>

      {/* Contact card */}
      <Sheet open={contactOpen} onOpenChange={setContactOpen}>
        <SheetPopup showCloseButton={false} className="max-w-[440px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-ink">Share a contact</p>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-3 p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-ink-2">Full name</span>
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Kiran Diva"
                className="h-9 text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-ink-2">Phone</span>
              <Input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="90030 24754"
                className="h-9 text-[13px]"
              />
            </label>
            <Button size="sm" onClick={() => void sendContact()} disabled={extrasBusy}>
              {extrasBusy ? <Loader2 className="animate-spin" /> : <User />} Send contact
            </Button>
          </div>
        </SheetPopup>
      </Sheet>

      {/* Camera: a live preview and a shutter, not the file picker */}
      <Sheet open={cameraOpen} onOpenChange={setCameraOpen}>
        <SheetPopup showCloseButton={false} className="max-w-[520px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-ink">Camera</p>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-3 p-4">
            {cameraError ? (
              <p className="rounded-xl bg-paper px-4 py-10 text-center text-[12.5px] text-ink-2">{cameraError}</p>
            ) : (
              <div className="overflow-hidden rounded-xl bg-black">
                <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
                disabled={Boolean(cameraError)}
              >
                <RefreshCw /> Flip
              </Button>
              <Button size="sm" onClick={shoot} disabled={Boolean(cameraError)}>
                <Camera /> Take photo
              </Button>
            </div>
          </div>
        </SheetPopup>
      </Sheet>

      {/* Chat row menu, from right-click or a long press */}
      <Menu
        open={Boolean(chatMenu)}
        onOpenChange={(open) => {
          if (!open) setChatMenu(null);
        }}
      >
        <MenuPopup
          anchor={chatMenu ? { getBoundingClientRect: () => chatMenu.rect } : undefined}
          align="start"
          side="bottom"
          className="w-56"
        >
          <MenuItem
            onClick={() => {
              if (menuChat) openChat(menuChat);
              setChatMenu(null);
            }}
          >
            <MessageSquare /> Open chat
          </MenuItem>
          <MenuItem
            onClick={() => {
              if (menuChat) void chatAction("unread", menuChat, {}, "Marked unread");
              setChatMenu(null);
            }}
          >
            <CircleAlert /> Mark as unread
          </MenuItem>
          <MenuItem
            onClick={() => {
              if (menuChat) void chatAction("archive", menuChat, { archive: true }, "Archived");
              setChatMenu(null);
            }}
          >
            <Download /> Archive chat
          </MenuItem>
          <MenuItem
            onClick={() => {
              if (menuChat) {
                void navigator.clipboard.writeText(jidNumber(menuChat));
                toast("Number copied");
              }
              setChatMenu(null);
            }}
          >
            <Copy /> Copy number
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            onClick={() => {
              if (menuChat) setBlockTarget(menuChat);
              setChatMenu(null);
            }}
            variant="destructive"
          >
            <CircleAlert /> Block number
          </MenuItem>
          <MenuItem
            onClick={() => {
              if (menuChat) {
                setHiddenChats((s) => new Set(s).add(menuChat.remoteJid));
                toast("Hidden from this inbox");
              }
              setChatMenu(null);
            }}
          >
            <Trash2 /> Hide from inbox
          </MenuItem>
        </MenuPopup>
      </Menu>

      {/* Block confirmation */}
      <Sheet open={Boolean(blockTarget)} onOpenChange={(o) => !o && setBlockTarget(null)}>
        <SheetPopup showCloseButton={false} className="max-w-[420px] bg-surface">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-ink">Block this number?</p>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-sunken"
                >
                  <X className="size-4" />
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-3 p-4">
            <p className="text-[12.5px] leading-relaxed text-ink-2">
              {blockTarget?.name} will not be able to message this WhatsApp number, and you will not see their messages.
              You can unblock them from WhatsApp.
            </p>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setBlockTarget(null)}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" onClick={() => void doBlock()}>
                Block
              </Button>
            </div>
          </div>
        </SheetPopup>
      </Sheet>
    </div>
  );
}

/* ── delivery log ────────────────────────────────────────── */

export function WhatsAppDeliveryLog() {
  const [chats, setChats] = useState<WaChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/organizer/whatsapp/chats?limit=80");
      const data = (await res.json()) as { ok?: boolean; chats?: WaChat[]; detail?: string };
      if (!data.ok) {
        setError(data.detail ?? "The WhatsApp engine did not answer.");
        setChats([]);
      } else {
        setChats(data.chats ?? []);
      }
    } catch {
      setError("Could not reach the Worker.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sent = chats.filter((c) => c.lastMessageFromMe);
  const waiting = chats.filter((c) => !c.lastMessageFromMe && c.lastMessagePreview);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-ink-3">
          The last message in each WhatsApp thread, so you can see who is waiting on you.
        </p>
        <Button size="xs" variant="outline" className="ml-auto" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <Stat icon={MessageSquare} label="Threads" value={String(chats.length)} sub="with history" />
        <Stat icon={CheckCheck} label="You replied last" value={String(sent.length)} sub="waiting on them" />
        <Stat icon={Phone} label="They replied last" value={String(waiting.length)} sub="waiting on you" />
      </div>

      {error ? (
        <div className="rounded-xl border border-warn/30 bg-warn-wash/50 p-3 text-xs text-warn">{error}</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line bg-paper text-left text-[11px] font-medium text-ink-3">
                <th className="px-4 py-2.5">Thread</th>
                <th className="hidden px-4 py-2.5 md:table-cell">Last message</th>
                <th className="px-4 py-2.5">Who spoke last</th>
                <th className="px-4 py-2.5 text-right">When</th>
              </tr>
            </thead>
            <tbody>
              {loading && chats.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-xs text-ink-3">
                    <Loader2 className="mr-1.5 inline size-3.5 animate-spin" /> Reading threads...
                  </td>
                </tr>
              ) : chats.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-xs text-ink-3">
                    No WhatsApp threads yet.
                  </td>
                </tr>
              ) : (
                chats.map((c) => (
                  <tr key={c.remoteJid} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <ChatAvatar name={c.name} className="size-7" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{shownName(c.name)}</span>
                          <span className="block truncate font-mono text-[10.5px] text-ink-3">
                            {shownNumber(c)}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="hidden max-w-[320px] px-4 py-2.5 md:table-cell">
                      <span className="block truncate text-ink-2">{c.lastMessagePreview || "-"}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium",
                          c.lastMessageFromMe ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn",
                        )}
                      >
                        {c.lastMessageFromMe ? "You" : "Them"}
                      </span>
                    </td>
                    <td className="num px-4 py-2.5 text-right text-xs text-ink-3">{shortWhen(c.lastMessageAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ icon: I, label, value, sub }: { icon: typeof MessageSquare; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        <I className="size-3.5" /> {label}
      </span>
      <span className="num mt-1 block text-2xl font-semibold leading-none tracking-tight text-ink">{value}</span>
      <span className="mt-1 block truncate text-[11px] text-ink-3">{sub}</span>
    </div>
  );
}
