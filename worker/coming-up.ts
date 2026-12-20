/**
 * "Coming up" picks (17 Dec 2026): upcoming conferences for one researcher, for Home.
 *   featured  pinned in home_featured (a ScholarVault edition or an index row), else ScholarVault's own open calls
 *   picks     conference_index rows in the disciplines that match their research areas, with a confirmed official page:
 *             open calls first (nearest deadline), then by start date; ones in their country or city first
 * Read only. Every card says how it is known (the index's evidence line).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Research areas, as people write them, to the index's disciplines. */
const MAP: [RegExp, string[]][] = [
  [/comput|software|data|information|cyber|network|internet|cloud|program/i, ["Computer Science and IT", "AI"]],
  [/\bai\b|artificial|machine learning|deep learning|nlp|vision|robot/i, ["AI", "Computer Science and IT"]],
  [/engineer|electric|electronic|mechanic|civil|chemical eng|aerospace|automat/i, ["Engineering"]],
  [/life|bio|genet|molecular|ecolog/i, ["Life Science"]],
  [/medic|health|clinic|nurs|pharma|dent|public health/i, ["Medical"]],
  [/material|nano|polymer|metal/i, ["Materials and Nanotechnology"]],
  [/energy|renewable|solar|power|battery/i, ["Energy and Renewables"]],
  [/environment|climate|earth|water/i, ["Environmental Sciences", "Green and Sustainability"]],
  [/education|teach|learning sciences|pedagog/i, ["Education"]],
  [/business|econom|manage|finance|account|market/i, ["Business and Economics"]],
  [/social|humanit|law|politic|psycholog|sociolog|history|philosoph/i, ["Social Sciences and Humanities"]],
  [/art|culture|language|linguist|literature|music|design/i, ["Arts Culture and Languages"]],
];

export function disciplinesFor(areas: string[]): string[] {
  const out = new Set<string>();
  for (const a of areas) for (const [re, ds] of MAP) if (re.test(a)) ds.forEach((d) => out.add(d));
  return [...out];
}

export type Pick = { editionId?:string; id: string; title: string; discipline?:string|null; country?:string|null; startsOn: string | null; endsOn: string | null; deadline: string | null; place: string | null; online: boolean; url: string | null; href: string | null; evidence: string | null; badge: string | null; note: string | null };

export async function comingUp(db: SupabaseClient, userId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const prof = await db.from("user_profiles").select("research_domains,location").eq("clerk_id", userId).maybeSingle();
  const areas = ((prof.data?.research_domains as string[] | null) ?? []).filter(Boolean);
  const place = String(prof.data?.location ?? "").toLowerCase();
  const ds = disciplinesFor(areas);

  // Featured: the team's pins, else ScholarVault's open calls.
  const pins = await db.from("home_featured").select("id,edition_slug,index_id,badge,note,disciplines,starts_at,ends_at,priority").eq("is_active", true).lte("starts_at", new Date().toISOString()).order("priority", { ascending: false }).limit(10);
  const live = ((pins.data ?? []) as { id: string; edition_slug: string | null; index_id: string | null; badge: string; note: string | null; disciplines: string[]; ends_at: string | null }[]).filter((p) => (!p.ends_at || Date.parse(p.ends_at) > Date.now()) && (!p.disciplines.length || p.disciplines.some((d) => ds.includes(d))));
  const slugs = live.map((p) => p.edition_slug).filter(Boolean) as string[];
  const editions = await (slugs.length
    ? db.from("conference_editions").select("id,website_url,slug,name,short_name,starts_at,ends_at,submission_closes_at,delivery_mode,city,country").in("slug", slugs)
    : db.from("conference_editions").select("id,website_url,slug,name,short_name,starts_at,ends_at,submission_closes_at,delivery_mode,city,country").gte("submission_closes_at", new Date().toISOString()).in("lifecycle_status", ["live", "published"]).order("submission_closes_at").limit(3));
  const featured: Pick[] = ((editions.data ?? []) as Record<string, string | null>[]).map((e) => {
    const pin = live.find((p) => p.edition_slug === e.slug);
    return {
      id: `sv-${e.slug}`, editionId:e.id??undefined,
      title: e.short_name || e.name || "",
      startsOn: e.starts_at?.slice(0, 10) ?? null,
      endsOn: e.ends_at?.slice(0, 10) ?? null,
      deadline: e.submission_closes_at?.slice(0, 10) ?? null,
      place: e.delivery_mode === "virtual" ? "Online" : [e.city, e.country].filter(Boolean).join(", ") || null,
      online: e.delivery_mode === "virtual",
      url: e.website_url,
      href: `/c/${e.slug}`,
      evidence: "Run on ScholarVault",
      badge: pin?.badge ?? "ScholarVault conference",
      note: pin?.note ?? e.name ?? null,
    };
  });

  // Picks from the index.
  let q = db.from("conference_index").select("id,title,discipline,starts_on,ends_on,submission_deadline,city,country_name,delivery_mode,official_url,evidence_status").eq("is_active", true).gte("starts_on", today).not("evidence_status", "is", null).not("title", "is", null);
  if (ds.length) q = q.in("discipline", ds);
  const idx = await q.order("starts_on").limit(200);
  const rows = (idx.data ?? []) as Record<string, string | null>[];
  const near = (r: Record<string, string | null>) => (place && ((r.city && place.includes(r.city.toLowerCase())) || (r.country_name && place.includes(r.country_name.toLowerCase()))) ? 1 : 0);
  rows.sort((a, b) => {
    const ao = a.submission_deadline && a.submission_deadline >= today ? 0 : 1;
    const bo = b.submission_deadline && b.submission_deadline >= today ? 0 : 1;
    if (ao !== bo) return ao - bo;
    if (near(a) !== near(b)) return near(b) - near(a);
    const ak = ao === 0 ? a.submission_deadline! : a.starts_on!;
    const bk = bo === 0 ? b.submission_deadline! : b.starts_on!;
    return ak.localeCompare(bk);
  });
  const picks: Pick[] = rows.slice(0, 12).map((r) => {
    const online = /virtual|online/i.test(r.delivery_mode ?? "");
    return {
      id: r.id!,
      title: r.title!,
      discipline:r.discipline, country:r.country_name,
      startsOn: r.starts_on,
      endsOn: r.ends_on,
      deadline: r.submission_deadline && r.submission_deadline >= today ? r.submission_deadline : null,
      place: online ? "Online" : [r.city, r.country_name].filter(Boolean).join(", ") || null,
      online,
      url: r.official_url,
      href: null,
      evidence: r.evidence_status,
      badge: null,
      note: null,
    };
  });
  return { areas, disciplines: ds, featured, picks };
}
