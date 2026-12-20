/**
 * The festival gift calendar (17 Dec 2026). Open ScholarVault signed in on any 7 days of a festival (not in a row;
 * a missed day resets nothing) and the 7th unwraps 20% off Gold until the festival ends. One gift per account and
 * per email each festival. Only festivals at least 7 days long have a gift (Christmas, today). Gold members don't
 * see it: they already have Gold.
 *
 * Tables (both new, Worker-only, RLS on): festival_gift_visits (one row per day) and festival_gifts (the unwrapped
 * gift). The discount itself is a Dodo discount code the team creates; its code sits in DODO_GIFT_DISCOUNT_CODE and
 * the Gold checkout adds it for people with an unwrapped, unexpired gift (worker/index.ts, /billing/dodo/gold).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const GIFT_DAYS = 7;
export const GIFT_PERCENT = 20;
export const CHRISTMAS_END = "2026-12-31";
export const christmasOfferOpen = (date = indiaToday()) => date >= "2026-12-01" && date <= CHRISTMAS_END;

const christmasKey = "christmas-2026";
type Fest = { key: string; name: string; theme: string; starts_on: string; ends_on: string; regions: string[] };

/** India time decides the day, as for the festival calendar. */
export const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;

/** The live festival for a region that is long enough for a gift, or null. */
async function giftFestival(db: SupabaseClient, region: string, preview?: string): Promise<Fest | null> {
  const cols = "key,name,theme,starts_on,ends_on,regions";
  const today = indiaToday();
  let rows: Fest[] = [];
  if (preview) {
    const r = await db.from("platform_festivals").select(cols).eq("key", preview).maybeSingle();
    rows = r.data ? [r.data as Fest] : [];
  } else {
    const set = await db.from("platform_festival_settings").select("enabled,require_confirmed").eq("id", 1).maybeSingle();
    if (set.data?.enabled === false) return null;
    let q = db.from("platform_festivals").select(cols).eq("enabled", true).lte("starts_on", today).gte("ends_on", today === CHRISTMAS_END ? "2026-12-30" : today).eq("key", christmasKey);
    if (set.data?.require_confirmed !== false) q = q.eq("confirmed", true);
    rows = ((await q).data ?? []) as Fest[];
    rows = rows.filter((f) => f.regions.includes(region) || f.regions.includes("ALL"));
  }
  const fest = rows.find(f => (preview || f.key === christmasKey) && span(f.starts_on, f.ends_on) >= GIFT_DAYS);
  if (!fest || preview) return fest ?? null;
  // The visual theme switches to New Year on Dec 31. The offer includes that day.
  return { ...fest, theme: "christmas", ends_on: fest.ends_on >= "2026-12-30" ? CHRISTMAS_END : fest.ends_on };
}

export type GiftState = {
  festival: { key: string; name: string; theme: string; ends_on: string } | null;
  days: string[];
  needed: number;
  today: string;
  /** Days left in the festival, today included: fewer than the days still needed means the gift can't be reached. */
  left: number;
  gift: { percent: number; until: string; used: boolean; ready: boolean } | null;
  gold: boolean;
  justUnwrapped?: boolean;
};

async function isGold(db: SupabaseClient, userId: string) {
  const { data } = await db.from("user_profiles").select("plan_tier,email").eq("clerk_id", userId).maybeSingle();
  return { gold: ["gold", "institution"].includes(String(data?.plan_tier ?? "").toLowerCase()), email: (data?.email as string | null) ?? null };
}

/** `codeReady`: the team's Dodo discount code is set, so checkout can apply the gift. */
export async function giftState(db: SupabaseClient | undefined, userId: string, region: string, preview?: string, codeReady = false): Promise<GiftState> {
  const today = indiaToday();
  const empty: GiftState = { festival: null, days: [], needed: GIFT_DAYS, today, left: 0, gift: null, gold: false };
  if (!db || !userId) return empty;
  const [fest, who] = await Promise.all([giftFestival(db, region, preview), isGold(db, userId)]);
  if (!fest || (!preview && (!christmasOfferOpen(today) || fest.key !== christmasKey))) return { ...empty, gold: who.gold };
  if (fest.ends_on > CHRISTMAS_END && !preview) fest.ends_on = CHRISTMAS_END;
  const [v, g] = await Promise.all([
    db.from("festival_gift_visits").select("day").eq("user_id", userId).eq("festival_key", fest.key).order("day"),
    db.from("festival_gifts").select("percent_off,valid_until,used_at").eq("user_id", userId).eq("festival_key", fest.key).maybeSingle(),
  ]);
  return {
    festival: { key: fest.key, name: fest.name, theme: fest.theme, ends_on: fest.ends_on },
    days: ((v.data ?? []) as { day: string }[]).map((r) => r.day),
    needed: GIFT_DAYS,
    today,
    left: Math.max(0, span(today, fest.ends_on)),
    gift: g.data ? { percent: g.data.percent_off as number, until: g.data.valid_until > CHRISTMAS_END ? CHRISTMAS_END : g.data.valid_until as string, used: Boolean(g.data.used_at), ready: codeReady && !preview && g.data.valid_until >= today && g.data.percent_off === GIFT_PERCENT } : null,
    gold: who.gold,
  };
}

/** Count today (once), and unwrap the gift on the 7th day. Gold members are not counted. */
export async function giftVisit(db: SupabaseClient | undefined, userId: string, region: string, preview?: string, codeReady = false): Promise<GiftState> {
  const s = await giftState(db, userId, region, preview, codeReady);
  if (preview || !db || !s.festival || s.gold || s.gift) return s;
  if (!s.days.includes(s.today)) {
    const visit = await db.from("festival_gift_visits").upsert({ user_id: userId, festival_key: s.festival.key, day: s.today }, { onConflict: "user_id,festival_key,day", ignoreDuplicates: true });
    if (visit.error) return s;
    s.days = [...s.days, s.today].sort();
  }
  if (s.days.length >= GIFT_DAYS) {
    const { email } = await isGold(db, userId);
    const ins = await db
      .from("festival_gifts")
      .insert({ user_id: userId, festival_key: s.festival.key, email: email?.toLowerCase() ?? null, percent_off: GIFT_PERCENT, valid_until: s.festival.ends_on })
      .select("percent_off,valid_until")
      .maybeSingle();
    // A second account on the same email gets no second gift (the unique index refuses it).
    if (ins.data) {
      s.gift = { percent: ins.data.percent_off as number, until: ins.data.valid_until as string, used: false, ready: codeReady };
      s.justUnwrapped = true;
    }
  }
  return s;
}

/** The gift that applies to a Gold checkout now, if any. */
export async function giftForCheckout(db: SupabaseClient, userId: string): Promise<{ key: string } | null> {
  if (!christmasOfferOpen()) return null;
  const { data } = await db.from("festival_gifts").select("festival_key,valid_until,used_at").eq("festival_key", christmasKey).eq("percent_off", GIFT_PERCENT).eq("user_id", userId).is("used_at", null).gte("valid_until", indiaToday()).limit(1).maybeSingle();
  if (!data || data.festival_key !== christmasKey) return null;
  const festival = await db.from("platform_festivals").select("theme,starts_on").eq("key", data.festival_key).eq("enabled", true).maybeSingle();
  return festival.data && festival.data.starts_on <= indiaToday() && festival.data.starts_on >= "2026-01-01" ? { key: data.festival_key as string } : null;
}
