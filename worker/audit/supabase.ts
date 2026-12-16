/**
 * The engine's database handle (16 Dec 2026). Production imported a module-level client; on the Worker the client
 * is made per request, so the route sets it here before running an audit. ES module bindings are live, so the
 * engine's `supabase` follows the latest set.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export let supabase: SupabaseClient = null as unknown as SupabaseClient;

export function setAuditDb(db: SupabaseClient) {
  supabase = db;
}
