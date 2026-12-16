/**
 * Virtual Stage tokens: Cloudflare RealtimeKit, ported from production's
 * /api/conferences/[slug]/live/rtk-token route.
 *
 *   POST /api/stage/token    { room }                         →  { token, meetingId, role, name }
 *   POST /api/stage/role     { room, participant, role }      →  { ok, role }
 *   POST /api/stage/rename   { room, participant, name }      →  { ok, name }
 *   POST /api/stage/attendance { room }                       →  { sessions }
 *
 * RealtimeKit has no "join by room name": a meeting must exist before anyone
 * is added to it, so the meeting is found by an exact title match and created
 * only when it is missing. Titles carry a "next:" prefix so this app never
 * joins or changes production's own stage rooms, which share the same
 * RealtimeKit app.
 *
 * Roles map to the account's sv_stage_* presets: the host moderates
 * (admits, mutes, removes, records, promotes co-hosts), a speaker presents,
 * the audience watches and can ask to come on stage.
 *
 * The API answers { success, data, errors }, not Cloudflare's usual
 * { result } envelope.
 */
export type StageEnv = {
  CLOUDFLARE_ACCOUNT_ID?: string;
  REALTIMEKIT_APP_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
};

export type StageRole = "host" | "speaker" | "audience";
// The account's own stage presets (read 8 Dec 2026). Production uses webinar_presenter for every
// speaker, which also gives speakers the host's powers (remove, mute others); these keep them apart.
// All three allow 3 screen shares at once. Attendees wait until a host or speaker has joined.
const PRESET: Record<StageRole, string> = { host: "sv_stage_host", speaker: "sv_stage_speaker", audience: "sv_stage_attendee" };

type Envelope<T> = { success?: boolean; data?: T; errors?: { message?: string }[]; error?: { message?: string } };
type Cfg = { base: string; token: string };

async function rtk<T>(cfg: Cfg, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${cfg.base}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Envelope<T>;
  // Errors come as errors[] on most routes and as error{} on newer ones (sessions).
  if (!res.ok || json.success === false) throw new Error(json.errors?.[0]?.message || json.error?.message || `RealtimeKit answered ${res.status}`);
  return json.data as T;
}

async function findMeeting(cfg: Cfg, title: string): Promise<string | null> {
  const found = await rtk<{ id: string; title?: string }[]>(cfg, `/meetings?search=${encodeURIComponent(title)}&per_page=50`);
  return (found ?? []).find((m) => m.title === title)?.id ?? null;
}

async function meetingFor(cfg: Cfg, title: string): Promise<string> {
  const hit = await findMeeting(cfg, title);
  if (hit) return hit;
  const made = await rtk<{ id: string }>(cfg, "/meetings", { method: "POST", body: { title } });
  return made.id;
}

type Participant = { id: string; name?: string; custom_participant_id?: string; preset_name?: string };
const RANK: Record<string, number> = { sv_stage_attendee: 0, sv_stage_speaker: 1, sv_stage_host: 2 };

/**
 * One participant record per person per meeting: refresh it rather than adding a duplicate.
 * The name is set when the record is made, from the person's account; after that only a
 * host changes it (stageRename), so a rename holds when they rejoin. The picture follows
 * their account. keepPromotion: someone a host promoted in this meeting (co-host, speaker)
 * keeps that preset when they rejoin; only a host demotes them again (stageRole).
 */
async function tokenFor(cfg: Cfg, meetingId: string, who: { id: string; name: string; picture?: string; preset: string; keepPromotion: boolean }): Promise<{ token: string; name: string }> {
  const list = await rtk<Participant[]>(cfg, `/meetings/${meetingId}/participants?per_page=200`);
  const mine = (list ?? []).find((p) => p.custom_participant_id === who.id);
  if (!mine) {
    const made = await rtk<{ token: string }>(cfg, `/meetings/${meetingId}/participants`, { method: "POST", body: { name: who.name, picture: who.picture, preset_name: who.preset, custom_participant_id: who.id } });
    return { token: made.token, name: who.name };
  }
  const promoted = who.keepPromotion && (RANK[mine.preset_name ?? ""] ?? -1) > (RANK[who.preset] ?? -1);
  await rtk(cfg, `/meetings/${meetingId}/participants/${mine.id}`, { method: "PATCH", body: { preset_name: promoted ? mine.preset_name : who.preset, ...(who.picture ? { picture: who.picture } : {}) } });
  const fresh = await rtk<{ token: string }>(cfg, `/meetings/${meetingId}/participants/${mine.id}/token`, { method: "POST" });
  return { token: fresh.token, name: mine.name || who.name };
}

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 48);

/**
 * Mints a token. `who.userId` is the Clerk user, or "local-dev" when the app runs
 * in dev on localhost with sign-in off. Name and picture come from the person's
 * Clerk account (read by the Worker, not sent by the page). `organizer` says
 * whether that user hosts; everyone else, e.g. with a shared link, joins as
 * audience and waits in the waiting room until a host lets them in.
 */
type Reply = { status: 200 | 400 | 403 | 404 | 502 | 503; body: Record<string, unknown> };

export type Who = { userId: string; name: string; picture?: string };

/**
 * `organizer` here means "runs this platform's stage": the platform admin (or STAGE_HOSTS). Only they open new
 * rooms on the platform's Cloudflare account and host; anyone else can join a room that is already open, as
 * audience. Before 11 Dec 2026 any signed-in person could create a meeting by visiting /meet/<anything>.
 */
export async function stageToken(env: StageEnv, body: { room?: string; role?: string }, who: Who, organizer: boolean): Promise<Reply> {
  const { CLOUDFLARE_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, CLOUDFLARE_API_TOKEN: token } = env;
  if (!account || !app || !token) return { status: 503, body: { error: "The server is missing its RealtimeKit settings (CLOUDFLARE_ACCOUNT_ID, REALTIMEKIT_APP_ID, CLOUDFLARE_API_TOKEN)." } };

  const room = slugOf(body.room ?? "");
  const name = who.name.trim().slice(0, 60);
  if (!room || !name) return { status: 400, body: { error: "Give the room and your name." } };
  // Organizers host (they may ask to join as a speaker or audience instead); anyone else is audience.
  const role: StageRole = !organizer ? "audience" : body.role === "speaker" || body.role === "audience" ? body.role : "host";

  const cfg = cfgOf(account, app, token);
  try {
    const meetingId = organizer ? await meetingFor(cfg, `next:${room}`) : await findMeeting(cfg, `next:${room}`);
    if (!meetingId) return { status: 404, body: { error: "This room is not open yet. The host opens it; try again once they have." } };
    // Each role is its own participant record (<user>:<role>), so a promotion kept here only ever
    // lifts the record a host promoted; a host demotes it again with stageRole.
    const made = await tokenFor(cfg, meetingId, { id: `${who.userId}:${role}`, name, picture: who.picture, preset: PRESET[role], keepPromotion: true });
    return { status: 200, body: { token: made.token, meetingId, role, name: made.name } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "RealtimeKit did not answer." } };
  }
}

const cfgOf = (account: string, app: string, token: string): Cfg => ({ base: `https://api.cloudflare.com/client/v4/accounts/${account}/realtime/kit/${app}`, token });

/** Checks the caller hosts this room: an organizer who joined as host, or a co-host a host promoted (any of their records on the host preset). */
async function roomHost(env: StageEnv, roomRaw: string | undefined, userId: string): Promise<{ cfg: Cfg; meetingId: string; list: Participant[] } | Reply> {
  const { CLOUDFLARE_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, CLOUDFLARE_API_TOKEN: token } = env;
  if (!account || !app || !token) return { status: 503, body: { error: "The server is missing its RealtimeKit settings." } };
  const room = slugOf(roomRaw ?? "");
  if (!room) return { status: 400, body: { error: "Give the room." } };
  const cfg = cfgOf(account, app, token);
  const meetingId = await findMeeting(cfg, `next:${room}`);
  if (!meetingId) return { status: 404, body: { error: "No such room." } };
  const list = (await rtk<Participant[]>(cfg, `/meetings/${meetingId}/participants?per_page=200`)) ?? [];
  const hosts = list.some((p) => p.custom_participant_id?.startsWith(`${userId}:`) && p.preset_name === PRESET.host);
  if (!hosts) return { status: 403, body: { error: "Only this room's hosts can do that." } };
  return { cfg, meetingId, list };
}

/**
 * For a host's action on someone else in a room: the caller must host it (roomHost), and
 * finds the other person's record. Organizers' own host records can't be changed by anyone else.
 */
async function hostAction(env: StageEnv, body: { room?: string; participant?: string }, userId: string): Promise<{ cfg: Cfg; meetingId: string; target: Participant } | Reply> {
  const participant = String(body.participant ?? "");
  if (!participant) return { status: 400, body: { error: "Give the participant." } };
  const host = await roomHost(env, body.room, userId);
  if ("status" in host) return host;
  const target = host.list.find((p) => p.custom_participant_id === participant);
  if (!target) return { status: 404, body: { error: "That person is not in this room." } };
  if (participant.endsWith(":host") && !participant.startsWith(`${userId}:`)) return { status: 403, body: { error: "An organizer stays host." } };
  return { cfg: host.cfg, meetingId: host.meetingId, target };
}

/**
 * Changes someone's role in a room: make co-host (host preset), speaker, or
 * back to audience.
 *
 * `participant` is our custom participant id ("<userId>:<role>"), the one
 * the SDK reports as customParticipantId. RealtimeKit's in-call
 * updatePermissions did not reach the other person when tried on 8 Dec 2026
 * (no event, no error), so the role changes on the participant record and the
 * person's page reconnects to pick it up (the page does that on a
 * "sv-role" broadcast). Only the room's hosts may call this.
 */
export async function stageRole(env: StageEnv, body: { room?: string; participant?: string; role?: string }, userId: string): Promise<Reply> {
  try {
    const found = await hostAction(env, body, userId);
    if ("status" in found) return found;
    const role: StageRole = body.role === "host" || body.role === "speaker" ? body.role : "audience";
    await rtk(found.cfg, `/meetings/${found.meetingId}/participants/${found.target.id}`, { method: "PATCH", body: { preset_name: PRESET[role] } });
    return { status: 200, body: { ok: true, role } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "RealtimeKit did not answer." } };
  }
}

/**
 * A host renames someone in the room. The name is on the participant record, which a
 * live call reads only when joining, so the person's page reconnects ("sv-rename").
 */
export async function stageRename(env: StageEnv, body: { room?: string; participant?: string; name?: string }, userId: string): Promise<Reply> {
  const name = String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return { status: 400, body: { error: "Give the new name." } };
  try {
    const found = await hostAction(env, body, userId);
    if ("status" in found) return found;
    await rtk(found.cfg, `/meetings/${found.meetingId}/participants/${found.target.id}`, { method: "PATCH", body: { name } });
    return { status: 200, body: { ok: true, name } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "RealtimeKit did not answer." } };
  }
}

type Session = { id: string; started_at: string; ended_at?: string | null; status?: string };
type SessionPerson = { custom_participant_id?: string; display_name?: string; joined_at?: string; left_at?: string | null; duration?: number; preset_name?: string };

/**
 * Who came, per session of the room (newest first, at most 10): name, role, first joined,
 * last left and minutes in the room. RealtimeKit keeps one record per person per session.
 * For the room's hosts only; nothing is stored by us.
 *
 *   POST /api/stage/attendance   { room }  →  { sessions: [{ id, startedAt, endedAt, people: [...] }] }
 */
export async function stageAttendance(env: StageEnv, body: { room?: string }, userId: string): Promise<Reply> {
  try {
    const host = await roomHost(env, body.room, userId);
    if ("status" in host) return host;
    const found = await rtk<{ sessions?: Session[] }>(host.cfg, `/sessions?associated_id=${host.meetingId}&per_page=10`);
    const sessions = await Promise.all(
      (found?.sessions ?? []).map(async (s) => {
        const got = await rtk<{ participants?: SessionPerson[] }>(host.cfg, `/sessions/${s.id}/participants?per_page=200&include_peer_events=false`);
        const role = (preset?: string) => (preset === PRESET.host ? "Host" : preset === PRESET.speaker ? "Speaker" : "Audience");
        const people = (got?.participants ?? [])
          .map((p) => ({ name: p.display_name ?? "Someone", role: role(p.preset_name), joinedAt: p.joined_at ?? null, leftAt: p.left_at ?? null, minutes: Math.round((p.duration ?? 0) * 10) / 10, here: !p.left_at }))
          .sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)));
        return { id: s.id, startedAt: s.started_at, endedAt: s.ended_at ?? null, live: s.status === "LIVE", people };
      }),
    );
    sessions.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
    return { status: 200, body: { sessions } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "RealtimeKit did not answer." } };
  }
}

type LivePerson = { display_name?: string; preset_name?: string; left_at?: string | null; custom_participant_id?: string };

/**
 * Who is in the room right now, for the waiting room: has it started, is a host or speaker
 * there, and how many people are in. Read only, from the room's live session; it never
 * creates a meeting. Hosts are shown by first name (and picture where they have one), so the
 * person waiting knows who will let them in; attendees are only counted.
 *
 *   POST /api/stage/presence   { room }  →  { live, hosts: [{ name }], here }
 */
export async function stagePresence(env: StageEnv, body: { room?: string }): Promise<Reply> {
  const { CLOUDFLARE_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, CLOUDFLARE_API_TOKEN: token } = env;
  if (!account || !app || !token) return { status: 503, body: { error: "The server is missing its RealtimeKit settings." } };
  const room = slugOf(body.room ?? "");
  if (!room) return { status: 400, body: { error: "Give the room." } };
  const cfg = cfgOf(account, app, token);
  try {
    const meetingId = await findMeeting(cfg, `next:${room}`);
    if (!meetingId) return { status: 200, body: { live: false, hosts: [], here: 0 } };
    const found = await rtk<{ sessions?: Session[] }>(cfg, `/sessions?associated_id=${meetingId}&per_page=3`);
    const session = (found?.sessions ?? []).find((s) => s.status === "LIVE");
    if (!session) return { status: 200, body: { live: false, hosts: [], here: 0 } };
    const got = await rtk<{ participants?: LivePerson[] }>(cfg, `/sessions/${session.id}/participants?per_page=200&include_peer_events=false`);
    const here = (got?.participants ?? []).filter((p) => !p.left_at);
    // One entry per person (a reconnect can leave two records), hosts and speakers first-named.
    const seen = new Set<string>();
    const hosts = here
      .filter((p) => p.preset_name === PRESET.host || p.preset_name === PRESET.speaker)
      .filter((p) => {
        const k = p.custom_participant_id ?? p.display_name ?? "";
        return seen.has(k) ? false : (seen.add(k), true);
      })
      .slice(0, 4)
      .map((p) => ({ name: (p.display_name ?? "Host").split(/\s+/)[0].slice(0, 24) }));
    return { status: 200, body: { live: true, hosts, here: new Set(here.map((p) => p.custom_participant_id ?? p.display_name)).size } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "RealtimeKit did not answer." } };
  }
}
