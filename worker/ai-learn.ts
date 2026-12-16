/**
 * Learning from the research chat (13 Dec 2026). Tables in supabase/migrations/20261213_ai_chat_learning.sql.
 *
 *   saveTurn(db, userId, turn)      one row in ai_chat_turns, unless the user turned it off. Called by /chat and /chat/about.
 *   GET  /chat/privacy              { aiTraining }  (user_profiles.notification_preferences.ai_training, default true)
 *   POST /chat/privacy              { aiTraining: boolean } merges that one key into notification_preferences
 *   POST /chat/feedback             { turnId?, rating: "up"|"down", reason? }  → ai_feedback
 *   POST /chat/missing              { turnId?, query, kind?, note? }           → ai_missing_requests
 *   GET  /chat/threads              your conversations for History (ai_chat_threads, not hidden), newest first
 *   GET  /chat/threads/:id          one conversation's turns, to draw it again (your own only)
 *   DELETE /chat/threads/:id        hides it from History (hidden = true; nothing is deleted)
 *   POST /chat/threads/:id/restore  Undo of the above
 *
 * The local dev identity already covers /api/chat*. Service role only; RLS is on with no policies.
 */
import type { Context, Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True unless the user switched "Save chats to improve answers" off. A missing profile counts as on (the default). */
export async function trainingOn(db: SupabaseClient, userId: string): Promise<boolean> {
  const r = await db.from("user_profiles").select("notification_preferences").eq("clerk_id", userId).maybeSingle();
  const prefs = (r.data?.notification_preferences ?? {}) as Record<string, unknown>;
  return prefs.ai_training !== false;
}

export type TurnRecord = {
  id: string;
  threadId?: string | null;
  mode: string;
  prompt: string;
  answer: string;
  tools: { name: string; result: string }[];
  cards: string[];
  /** The cards as drawn, so History can draw the turn again. */
  cardData?: unknown[];
  missingKind?: string | null;
  model?: string | null;
  credits: number;
  latencyMs: number;
};

/** Saves one turn when the user allows it. Returns whether it was saved; never throws. */
export async function saveTurn(db: SupabaseClient, userId: string, t: TurnRecord): Promise<boolean> {
  try {
    if (!(await trainingOn(db, userId))) return false;
    // The conversation: created by its first turn, titled by its first question. A thread id that belongs to
    // someone else is not joined.
    let threadId: string | null = t.threadId ? String(t.threadId).slice(0, 80) : null;
    if (threadId) {
      const th = await db.from("ai_chat_threads").select("user_id").eq("id", threadId).maybeSingle();
      if (th.data && th.data.user_id !== userId) threadId = null;
      else if (th.data) await db.from("ai_chat_threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
      else {
        const ins = await db.from("ai_chat_threads").insert({ id: threadId, user_id: userId, title: t.prompt.replace(/\s+/g, " ").trim().slice(0, 120), mode: t.mode.slice(0, 40) });
        if (ins.error) threadId = null;
      }
    }
    // Card data is capped so one turn stays small.
    let cardData = JSON.stringify(t.cardData ?? []);
    if (cardData.length > 60_000) cardData = "[]";
    const r = await db.from("ai_chat_turns").insert({
      id: t.id,
      user_id: userId,
      thread_id: threadId,
      card_data: JSON.parse(cardData),
      missing_kind: t.missingKind ?? null,
      mode: t.mode.slice(0, 40),
      prompt: t.prompt.slice(0, 4000),
      answer: t.answer.slice(0, 8000),
      tools: t.tools.slice(0, 12).map((x) => ({ name: x.name.slice(0, 60), result: x.result.slice(0, 160) })),
      cards: t.cards.slice(0, 12),
      model: t.model ?? null,
      credits: t.credits,
      latency_ms: Math.max(0, Math.round(t.latencyMs)),
    });
    return !r.error;
  } catch {
    return false;
  }
}

/** A turn id from the browser counts only if it is the caller's own saved turn. */
async function ownTurn(db: SupabaseClient, userId: string, id: unknown): Promise<string | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const r = await db.from("ai_chat_turns").select("id").eq("id", id).eq("user_id", userId).maybeSingle();
  return r.data ? id : null;
}

const KINDS = new Set(["conference", "paper", "venue", "other"]);

export function mountAiLearn(app: Hono<any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  app.get("/chat/threads", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ threads: [], saving: false });
    const [list, saving] = await Promise.all([
      db.from("ai_chat_threads").select("id,title,mode,created_at,updated_at").eq("user_id", userId).eq("hidden", false).order("updated_at", { ascending: false }).limit(60),
      trainingOn(db, userId),
    ]);
    return c.json({ threads: (list.data ?? []).map((t) => ({ id: t.id, title: t.title, mode: t.mode, createdAt: t.created_at, updatedAt: t.updated_at })), saving });
  });

  app.get("/chat/threads/:id", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const id = String(c.req.param("id") ?? "").slice(0, 80);
    const th = await db.from("ai_chat_threads").select("id,title,mode,hidden,updated_at").eq("id", id).eq("user_id", userId).maybeSingle();
    if (!th.data || th.data.hidden) return c.json({ error: "Not found." }, 404);
    const turns = await db.from("ai_chat_turns").select("id,mode,prompt,answer,tools,card_data,missing_kind,credits,created_at").eq("thread_id", id).eq("user_id", userId).order("created_at", { ascending: true }).limit(100);
    return c.json({
      thread: { id: th.data.id, title: th.data.title, mode: th.data.mode, updatedAt: th.data.updated_at },
      turns: (turns.data ?? []).map((t) => ({ id: t.id, mode: t.mode, prompt: t.prompt, answer: t.answer ?? "", tools: t.tools ?? [], cards: t.card_data ?? [], missing: t.missing_kind, credits: t.credits, at: t.created_at })),
    });
  });

  const hide = (hidden: boolean) => async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const r = await db.from("ai_chat_threads").update({ hidden }).eq("id", String(c.req.param("id") ?? "").slice(0, 80)).eq("user_id", userId).select("id");
    if (r.error) return c.json({ error: r.error.message }, 500);
    return c.json({ ok: true, found: (r.data ?? []).length > 0 });
  };
  app.delete("/chat/threads/:id", hide(true));
  app.post("/chat/threads/:id/restore", hide(false));

  app.get("/chat/privacy", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ aiTraining: true, saved: false });
    return c.json({ aiTraining: await trainingOn(db, userId), saved: true });
  });

  app.post("/chat/privacy", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const b = (await c.req.json().catch(() => ({}))) as { aiTraining?: unknown };
    if (typeof b.aiTraining !== "boolean") return c.json({ error: "aiTraining must be true or false." }, 400);
    const cur = await db.from("user_profiles").select("notification_preferences").eq("clerk_id", userId).maybeSingle();
    if (!cur.data) return c.json({ error: "Set up your profile first; the switch is kept with it." }, 409);
    const prefs = { ...(cur.data.notification_preferences as Record<string, unknown> | null), ai_training: b.aiTraining };
    const u = await db.from("user_profiles").update({ notification_preferences: prefs }).eq("clerk_id", userId);
    if (u.error) return c.json({ error: u.error.message }, 500);
    return c.json({ aiTraining: b.aiTraining });
  });

  app.post("/chat/feedback", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const b = (await c.req.json().catch(() => ({}))) as { turnId?: unknown; rating?: unknown; reason?: unknown };
    if (b.rating !== "up" && b.rating !== "down") return c.json({ error: "rating must be up or down." }, 400);
    const reason = typeof b.reason === "string" && b.reason.trim() ? b.reason.trim().slice(0, 300) : null;
    const r = await db.from("ai_feedback").insert({ turn_id: await ownTurn(db, userId, b.turnId), user_id: userId, rating: b.rating, reason }).select("id").single();
    if (r.error) return c.json({ error: r.error.message }, 500);
    return c.json({ ok: true, id: r.data.id });
  });

  app.post("/chat/missing", async (c: C) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const b = (await c.req.json().catch(() => ({}))) as { turnId?: unknown; query?: unknown; kind?: unknown; note?: unknown };
    const query = typeof b.query === "string" ? b.query.trim().slice(0, 1000) : "";
    if (!query) return c.json({ error: "What were you looking for?" }, 400);
    const kind = typeof b.kind === "string" && KINDS.has(b.kind) ? b.kind : "other";
    const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
    // One request per question per day is enough; a second tap says it is already filed.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const dup = await db.from("ai_missing_requests").select("id").eq("user_id", userId).eq("query", query).gte("created_at", since).limit(1);
    if (dup.data?.length) return c.json({ ok: true, id: dup.data[0].id, already: true });
    const r = await db.from("ai_missing_requests").insert({ user_id: userId, turn_id: await ownTurn(db, userId, b.turnId), query, kind, note }).select("id").single();
    if (r.error) return c.json({ error: r.error.message }, 500);
    return c.json({ ok: true, id: r.data.id });
  });
}
