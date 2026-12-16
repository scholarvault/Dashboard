/**
 * Request scope for the ported production routes (12 Dec 2026). Production's code reads `auth()`,
 * `supabaseAdmin` and `process.env` as globals; here each request runs inside `runInRequest`, so those
 * resolve to this request's user, Supabase client and Worker env, even when requests interleave.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ProdScope = { userId: string | null; env: Record<string, unknown>; db: SupabaseClient; request: Request; cookies: Map<string, string>; background: Promise<unknown>[] };
const als = new AsyncLocalStorage<ProdScope>();

export function runInRequest<T>(scope: ProdScope, fn: () => Promise<T>): Promise<T> {
  return als.run(scope, fn);
}
export function scope(): ProdScope {
  const s = als.getStore();
  if (!s) throw new Error("Ported route called outside a request");
  return s;
}

/**
 * Work production starts and doesn't wait for (sending an email after the answer). On Workers it must be handed to
 * waitUntil, or it is cut off when the response goes out; the mount does that with everything collected here.
 */
export function keepAlive<T>(p: Promise<T>): Promise<T> {
  const s = als.getStore();
  if (s) s.background.push(p.catch(() => undefined));
  return p;
}
