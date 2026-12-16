import type { SupabaseClient } from "@supabase/supabase-js";
import { scope } from "./context";

/** Production's service-role client, as this request's client. */
export const supabaseAdmin = new Proxy({} as SupabaseClient, {
  get(_t, key) {
    const db = scope().db as unknown as Record<string | symbol, unknown>;
    const v = db[key];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(db) : v;
  },
});
