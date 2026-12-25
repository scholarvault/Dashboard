import type { SupabaseClient } from "@supabase/supabase-js";
import {roomKey as slugOf} from "./registration-access";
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
  const matches=(found??[]).filter(m=>m.title===title);
  if(matches.length>1)throw Error("This room has multiple provider records. Contact support.");
  return matches[0]?.id??null;
}

async function meetingFor(cfg: Cfg, title: string): Promise<string> {
  const hit = await findMeeting(cfg, title);
  if (hit) return hit;
  await rtk<{ id: string }>(cfg, "/meetings", { method: "POST", body: { title } });
  const confirmed=await findMeeting(cfg,title);
  if(!confirmed)throw Error("RealtimeKit has not confirmed the room yet. Please retry.");
  return confirmed;
}

type Participant = {id:string;name?:string;custom_participant_id?:string;preset_name?:string;created_at?:string};
export type Reply = {status:200|400|403|404|502|503;body:Record<string,unknown>};
export type Who={userId:string;name:string;picture?:string};
/** The caller's ability to create an RTK room is not a room role. Personal owners are authoritative. */
export type StageTokenAuthority={canOpen:boolean;ownerId?:string};
const cfgOf=(account:string,app:string,token:string):Cfg=>({base:`https://api.cloudflare.com/client/v4/accounts/${account}/realtime/kit/${app}`,token});
const roleOf=(preset:string|undefined):StageRole=>preset===PRESET.host?"host":preset===PRESET.speaker?"speaker":"audience";
const idFor=(user:string,suffix:StageRole)=>user+":"+suffix;
function belongs(p:Participant,user:string){return (["host","speaker","audience"] as const).some(role=>p.custom_participant_id===idFor(user,role));}
const createdTime=(p:Participant)=>Number.isFinite(Date.parse(p.created_at??""))?Date.parse(p.created_at!):Number.POSITIVE_INFINITY;
const orderParticipants=(a:Participant,b:Participant)=>createdTime(a)-createdTime(b)||a.id.localeCompare(b.id);
const rank:Record<StageRole,number>={audience:0,speaker:1,host:2};

/** Read all pages; a host is not determined by the first 200 people on the roster. */
async function participants(cfg:Cfg,meetingId:string):Promise<Participant[]> {
  const out=new Map<string,Participant>();
  for(let page=1;page<=100;page++){
    const rows=await rtk<Participant[]>(cfg,`/meetings/${meetingId}/participants?per_page=200${page===1?"":`&page_no=${page}`}`)??[];
    let added=0;
    for(const row of rows)if(!out.has(row.id)){out.set(row.id,row);added++;}
    if(rows.length<200)return [...out.values()];
    if(!added)throw Error("Could not read all room participants.");
  }
  throw Error("Room participant list is too large to verify safely.");
}
/** Personal owner is immutable; legacy platform/conference rooms use earliest provider host marker. */
function originalRecord(list:Participant[],ownerId?:string):Participant|undefined{
  if(ownerId){const own=list.filter(p=>belongs(p,ownerId)).sort(orderParticipants);return own.find(p=>p.custom_participant_id===idFor(ownerId,"host"))??own[0];}
  const candidates=list.filter(p=>p.custom_participant_id?.endsWith(":host")).sort(orderParticipants);
  if(new Set(candidates.map(p=>p.custom_participant_id)).size>1){
    if(candidates.some(p=>!Number.isFinite(createdTime(p)))||candidates.some(p=>p.custom_participant_id!==candidates[0].custom_participant_id&&createdTime(p)===createdTime(candidates[0])))throw Error("The original host is ambiguous. Contact support.");
  }
  return candidates[0];
}
/** A non-original :host record was legacy global access, not an earned co-host grant. */
function earnedRole(p:Participant,original:Participant|undefined):StageRole {
  if(p.id===original?.id)return p.preset_name===PRESET.host?"host":"audience";
  const key=p.custom_participant_id??"";
  if(key.endsWith(":audience"))return roleOf(p.preset_name);
  // A previously issued speaker identity remains usable, and may have been promoted by a host.
  if(key.endsWith(":speaker"))return roleOf(p.preset_name);
  return "audience";
}
function ownRecord(list:Participant[],user:string,original:Participant|undefined){
  if(original&&belongs(original,user))return original;
  const own=list.filter(p=>belongs(p,user));
  // Reuse an earned co-host from the old speaker record rather than giving them a different identity.
  return own.find(p=>p.custom_participant_id===idFor(user,"audience")&&earnedRole(p,original)==="host")??
    own.find(p=>p.custom_participant_id===idFor(user,"speaker")&&earnedRole(p,original)==="host")??
    own.find(p=>p.custom_participant_id===idFor(user,"audience"))??
    own.find(p=>p.custom_participant_id===idFor(user,"speaker"));
}
async function addParticipant(cfg:Cfg,meetingId:string,who:Who,customId:string,preset:string) {
  try {return await rtk<Participant&{token:string}>(cfg,`/meetings/${meetingId}/participants`,{method:"POST",body:{name:who.name,picture:who.picture,preset_name:preset,custom_participant_id:customId}});}
  catch(e){
    const existing=(await participants(cfg,meetingId)).find(p=>p.custom_participant_id===customId);
    if(!existing)throw e;
    return {...existing,token:""};
  }
}
/** Opaque provider preset identifiers (not tokens). Only current room moderators
 * need the dedicated child presets for a host-authorized transfer. */
async function breakoutPresets(cfg:Cfg){
  try {
    const names={host:"sv_stage_host",attendee:"sv_stage_attendee",speaker:"sv_stage_speaker",breakoutAttendee:"sv_breakout_attendee",breakoutSpeaker:"sv_breakout_speaker"} as const;
    const rows=await rtk<{id:string;name:string}[]>(cfg,"/presets?per_page=100");
    if(!Array.isArray(rows))return null;
    const values=Object.fromEntries(Object.entries(names).map(([k,name])=>[k,rows.filter(p=>p.name===name).length===1?rows.find(p=>p.name===name)?.id:null]));
    if(Object.values(values).some(v=>typeof v!=="string")||new Set(Object.values(values)).size!==5)return null;
    return values;
  }catch{return null;} // Stage entry must not fail because breakouts are unavailable.
}
/**
 * New entrants always receive the attendee preset (SKIP_ON_ACCEPT). A persisted co-host role belongs only
 * to that room and same account's provider record; a global platform privilege is not a co-host grant.
 * Personal meetings have a DB owner. An ownerless platform room has one earliest host marker, initially
 * created with attendee permissions and no usable host token returned until the provider roster confirms it.
 */
export async function stageToken(env:StageEnv,body:{room?:string;role?:string},who:Who,authority:StageTokenAuthority):Promise<Reply>{
  const {CLOUDFLARE_ACCOUNT_ID:account,REALTIMEKIT_APP_ID:app,CLOUDFLARE_API_TOKEN:token}=env;
  if(!account||!app||!token)return {status:503,body:{error:"The server is missing its RealtimeKit settings (CLOUDFLARE_ACCOUNT_ID, REALTIMEKIT_APP_ID, CLOUDFLARE_API_TOKEN)."}};
  const room=typeof body?.room==="string"?slugOf(body.room):"",name=who.name.trim().slice(0,60);
  if(!room||!name)return {status:400,body:{error:"Give the room and your name."}};
  const cfg=cfgOf(account,app,token),personalOwner=authority.ownerId===who.userId;
  try{
    const mayOpen=authority.ownerId?personalOwner:authority.canOpen;
    const meetingId=mayOpen?await meetingFor(cfg,`next:${room}`):await findMeeting(cfg,`next:${room}`);
    if(!meetingId)return {status:404,body:{error:"This room is not open yet. The host opens it; try again once they have."}};
    let list=await participants(cfg,meetingId);
    let original=originalRecord(list,authority.ownerId);
    // The original host is never inferred from a requested role or global organizer membership.
    if(!original&&mayOpen){
      await addParticipant(cfg,meetingId,{...who,name},idFor(who.userId,"host"),PRESET.audience);
      list=await participants(cfg,meetingId);original=originalRecord(list,authority.ownerId);
      if(!original)throw Error("Could not establish the room host. Try again.");
    }
    // Previous global-host records on someone else's room are not room grants, even when an audience record exists.
    const stale=list.filter(p=>p.custom_participant_id===idFor(who.userId,"host")&&p.id!==original?.id);
    for(const legacy of stale)if(legacy.preset_name!==PRESET.audience)await rtk(cfg,`/meetings/${meetingId}/participants/${legacy.id}`,{method:"PATCH",body:{preset_name:PRESET.audience}});
    let mine=ownRecord(list,who.userId,original),createdToken="";
    if(!mine){
      const legacy=stale[0];
      const made=await addParticipant(cfg,meetingId,{...who,name:legacy?.name||name},idFor(who.userId,"audience"),PRESET.audience);
      mine=made;createdToken=made.token;
      if(!mine.id||!mine.custom_participant_id)throw Error("RealtimeKit did not return a participant.");
    }
    const isOriginal=mine.id===original?.id&&(authority.ownerId?personalOwner:true);
    const role=isOriginal?"host":earnedRole(mine,original);
    const desired=PRESET[role];
    const changes:Record<string,string>={};
    if(mine.preset_name!==desired)changes.preset_name=desired;
    if(who.picture)changes.picture=who.picture;
    if(Object.keys(changes).length){
      await rtk(cfg,`/meetings/${meetingId}/participants/${mine.id}`,{method:"PATCH",body:changes});
      createdToken="";
    }
    if(isOriginal&&!authority.ownerId){
      const elected=originalRecord(await participants(cfg,meetingId));
      if(elected?.id!==mine.id){
        await rtk(cfg,`/meetings/${meetingId}/participants/${mine.id}`,{method:"PATCH",body:{preset_name:PRESET.audience}});
        throw Error("The room host was established by another participant. Re-enter the room.");
      }
    }
    const fresh=createdToken?{token:createdToken}:await rtk<{token:string}>(cfg,`/meetings/${meetingId}/participants/${mine.id}/token`,{method:"POST"});
    if(!fresh.token)throw Error("RealtimeKit did not return a token.");
    return {status:200,body:{token:fresh.token,meetingId,role,name:mine.name||name,participant:mine.custom_participant_id,originalHost:isOriginal,originalParticipant:original?.custom_participant_id??null,breakoutPresets:role==="host"?await breakoutPresets(cfg):null}};
  }catch(e){return {status:502,body:{error:e instanceof Error?e.message:"RealtimeKit did not answer."}};}
}

export type RoomAccess={cfg:Cfg;meetingId:string;list:Participant[];original:Participant|undefined};
async function roomAccess(env:StageEnv,roomRaw:string|undefined,ownerId?:string):Promise<RoomAccess|Reply>{
  const {CLOUDFLARE_ACCOUNT_ID:account,REALTIMEKIT_APP_ID:app,CLOUDFLARE_API_TOKEN:token}=env;
  if(!account||!app||!token)return {status:503,body:{error:"The server is missing its RealtimeKit settings."}};
  const room=typeof roomRaw==="string"?slugOf(roomRaw):"";
  if(!room)return {status:400,body:{error:"Give the room."}};
  const cfg=cfgOf(account,app,token),meetingId=await findMeeting(cfg,`next:${room}`);
  if(!meetingId)return {status:404,body:{error:"No such room."}};
  const list=await participants(cfg,meetingId);
  return {cfg,meetingId,list,original:originalRecord(list,ownerId)};
}
function isRoomHost(access:RoomAccess,userId:string){
  return access.list.some(p=>belongs(p,userId)&&earnedRole(p,access.original)==="host");
}
/** Authorization comes only from current persisted role of an exact room-specific account record. */
export async function roomHost(env:StageEnv,roomRaw:string|undefined,userId:string,ownerId?:string):Promise<RoomAccess|Reply>{
  const access=await roomAccess(env,roomRaw,ownerId);
  if("status" in access)return access;
  if(!isRoomHost(access,userId))return {status:403,body:{error:"Only this room's hosts can do that."}};
  return access;
}
/** A current moderator may resolve only exact requested parent roster identities.
 * The connected-meeting SDK roster may omit preset identity; never infer role from suffix. */
export async function stageBreakoutRoles(env:StageEnv,body:{room?:string;participantIds?:unknown},userId:string,ownerId?:string):Promise<Reply>{
  if(!Array.isArray(body.participantIds)||body.participantIds.length<1||body.participantIds.length>200||
    body.participantIds.some(id=>typeof id!=="string"||!id.trim()||id.length>200))
    return {status:400,body:{error:"Choose exact room participants."}};
  try{
    const access=await roomHost(env,body.room,userId,ownerId);
    if("status" in access)return access;
    const roles:Record<string,StageRole>=Object.create(null);
    for(const id of new Set(body.participantIds as string[])){
      const matches=access.list.filter(p=>p.custom_participant_id===id);
      if(matches.length!==1||!Object.values(PRESET).includes(matches[0].preset_name??""))
        return {status:403,body:{error:"Could not verify a participant's original room role."}};
      roles[id]=earnedRole(matches[0],access.original);
    }
    return {status:200,body:{roles}};
  }catch{return {status:502,body:{error:"Could not verify parent room roles."}};}
}
function targetRecord(access:RoomAccess,participant:unknown){
  return typeof participant==="string"&&participant.trim()?access.list.find(p=>p.custom_participant_id===participant):undefined;
}
/** Only provider records with an actual join time and no leave time count as admitted. */
async function activeParticipant(access:RoomAccess,target:Participant):Promise<SessionPerson[]>{
  const found=await rtk<{sessions?:Session[]}>(access.cfg,`/sessions?associated_id=${access.meetingId}&per_page=3`);
  const active:SessionPerson[]=[];
  for(const session of found.sessions??[]){
    if(session.status!=="LIVE")continue;
    for(let page=1;page<=100;page++){
      const got=await rtk<{participants?:SessionPerson[]}>(access.cfg,`/sessions/${session.id}/participants?per_page=200&include_peer_events=false${page===1?"":`&page_no=${page}`}`);
      const rows=got.participants??[];
      active.push(...rows.filter(p=>p.custom_participant_id===target.custom_participant_id&&!!p.joined_at&&!p.left_at));
      if(rows.length<200)break;
      if(page===100)throw Error("Could not verify the room's active participants.");
    }
  }
  return active;
}
/** Disconnect stale connections after a persisted rank decrease, not after a rename or ordinary no-op.
 * The provider's kick endpoint supports exact custom participant IDs and never ends other people's sessions.
 */
async function ejectDemoted(access:RoomAccess,target:Participant):Promise<void>{
  if(!target.custom_participant_id)throw Error("The participant identity could not be verified.");
  try{
    const result=await rtk<{action?:string}>(access.cfg,`/meetings/${access.meetingId}/active-session/kick`,{method:"POST",body:{custom_participant_ids:[target.custom_participant_id]}});
    if(result?.action==="kick")return;
  }catch{/* They may have left independently; a retry must not report a false failure or kick anyone else. */}
  if((await activeParticipant(access,target)).length)throw Error("The role was saved but the old connection could not be disconnected. Retry the role change; the participant should leave and rejoin.");
}
export async function stageRole(env:StageEnv,body:{room?:string;participant?:string;role?:string},userId:string,ownerId?:string):Promise<Reply>{
  const role=body?.role;
  if(role!=="host"&&role!=="speaker"&&role!=="audience")return {status:400,body:{error:"Choose host, speaker or audience."}};
  try{
    const access=await roomHost(env,body?.room,userId,ownerId);
    if("status" in access)return access;
    const target=targetRecord(access,body.participant);
    if(!target)return {status:404,body:{error:"That person is not in this room."}};
    if(target.id===access.original?.id&&role!=="host")return {status:403,body:{error:"The original host stays host."}};
    if(target.id!==access.original?.id&&target.custom_participant_id?.endsWith(":host")&&role!=="audience")return {status:403,body:{error:"That legacy participant must re-enter as an audience member before promotion."}};
    const current=earnedRole(target,access.original),actual=roleOf(target.preset_name);
    // For a retry, the provider participant record may already be downgraded while the live session still has its old preset.
    const active=target.id===access.original?.id?[]:await activeParticipant(access,target);
    if(role!==current&&role!=="audience"&&rank[role]>rank[current]&&!active.length)return {status:403,body:{error:"Admit this person to the meeting before promoting them."}};
    const staleHigher=active.some(p=>!!p.preset_name&&rank[roleOf(p.preset_name)]>rank[role]);
    const demoted=rank[actual]>rank[role]||staleHigher;
    if(target.preset_name!==PRESET[role])await rtk(access.cfg,`/meetings/${access.meetingId}/participants/${target.id}`,{method:"PATCH",body:{preset_name:PRESET[role]}});
    if(demoted&&active.length){
      try{await ejectDemoted(access,target);}
      catch(e){return {status:502,body:{error:e instanceof Error?e.message:"The role was saved, but disconnection could not be confirmed.",role,rejoinRequired:true,roleSaved:true}};}
      return {status:200,body:{ok:true,role,rejoinRequired:true}};
    }
    return {status:200,body:{ok:true,role,rejoinRequired:false}};
  }catch(e){return {status:502,body:{error:e instanceof Error?e.message:"RealtimeKit did not answer."}};}
}
/** A participant may rename their own meeting record; only a persisted host can rename someone else. */
export async function stageRename(env:StageEnv,body:{room?:string;participant?:string;name?:string},userId:string,ownerId?:string):Promise<Reply>{
  const name=typeof body?.name==="string"?body.name.replace(/\s+/g," ").trim().slice(0,60):"";
  if(!name)return {status:400,body:{error:"Give the new name."}};
  try{
    const access=await roomAccess(env,body.room,ownerId);
    if("status" in access)return access;
    const target=body.participant===undefined?ownRecord(access.list,userId,access.original):targetRecord(access,body.participant);
    if(!target)return {status:404,body:{error:"That person is not in this room."}};
    if(!belongs(target,userId)&&!isRoomHost(access,userId))return {status:403,body:{error:"You can only rename yourself unless you host this room."}};
    await rtk(access.cfg,`/meetings/${access.meetingId}/participants/${target.id}`,{method:"PATCH",body:{name}});
    return {status:200,body:{ok:true,name,participant:target.custom_participant_id}};
  }catch(e){return {status:502,body:{error:e instanceof Error?e.message:"RealtimeKit did not answer."}};}
}

/** Kicked clients may check only their own room record, without creating a room, refreshing a token or accessing anyone else's identity. */
export async function stageSelfRole(env:StageEnv,body:{room?:string;participant?:string},userId:string,ownerId?:string):Promise<Reply>{
  try{
    const access=await roomAccess(env,body?.room,ownerId);
    if("status" in access)return access;
    const record=targetRecord(access,body.participant);
    if(!record||!belongs(record,userId))return {status:403,body:{error:"Cannot verify your room role."}};
    const sessions=await rtk<{sessions?:Session[]}>(access.cfg,`/sessions?associated_id=${access.meetingId}&per_page=3`);
    if(!sessions.sessions?.some(s=>s.status==="LIVE"))return {status:403,body:{error:"This room is not active."}};
    return {status:200,body:{role:earnedRole(record,access.original),name:record.name??""}};
  }catch(e){return {status:502,body:{error:e instanceof Error?e.message:"Could not verify your room role."}};}
}

/** Personal meeting lifecycle. Conference session rows and schedules are intentionally not changed. */
const MEETING_COLS = "id,owner_user_id,name,room_key,status,created_at,ended_at,metadata";
type PersonalMeeting = { id: string; owner_user_id: string; room_key: string; status: string; ended_at: string | null };
export const personalClosed = (row: PersonalMeeting | null) => !!row && !["scheduled", "live"].includes(row.status);

export async function stageMeetingRow(db: SupabaseClient, roomRaw: unknown): Promise<PersonalMeeting | null> {
  const room = typeof roomRaw === "string" ? slugOf(roomRaw) : "";
  if (!room) return null;
  // Older dashboard room keys could be longer than the token issuer's 48-character limit.
  // Resolve a legacy prefix only when unique; never select an arbitrary room on collision.
  let query = db.from("stage_meetings").select(MEETING_COLS);
  query = room.length === 48 ? query.like("room_key", room + "%") : query.eq("room_key", room);
  const result = await query.limit(2);
  if (result.error) throw Error("Could not check the meeting record.");
  const rows = (result.data ?? []).filter((r) => slugOf(r.room_key) === room) as PersonalMeeting[];
  if (rows.length > 1) throw Error("This meeting link is ambiguous. Please contact support.");
  return rows[0] ?? null;
}

export async function conferenceCollision(db: SupabaseClient, room: string): Promise<boolean> {
  // Older conference/meeting room keys may normalize to the same provider title.
  for (const [table, column] of [["conference_editions", "slug"], ["conference_live_sessions", "livekit_room_name"]] as const) {
    for (let offset = 0; ; offset += 500) {
      const result = await db.from(table).select("id," + column).order("id").range(offset, offset + 499);
      if (result.error) throw Error("Could not distinguish this meeting from a conference room.");
      const rows = (result.data ?? []) as unknown as Record<string, unknown>[];
      if (rows.some((r) => typeof r[column] === "string" && slugOf(r[column] as string) === room)) return true;
      if (rows.length < 500) break;
    }
  }
  return false;
}

/** Confirm the exact provider parent session and its associated breakout sessions.
 * The documented parent kick-all operation also ends all connected breakout participants.
 * Never infer closure from a parent-only session list or an acknowledgement alone. */
async function liveStageFamily(cfg: Cfg, meetingId: string): Promise<boolean> {
  const got = await rtk<{sessions?:Session[]}>(cfg, `/sessions?associated_id=${meetingId}&per_page=3`);
  if(!Array.isArray(got?.sessions))throw Error("Could not verify the meeting's active sessions.");
  for(const session of got.sessions){
    if(!session.id)throw Error("Could not verify the meeting session identity.");
    const detail=await rtk<Session&{associated_id?:string;breakout_rooms?: Session[]}>(cfg,`/sessions/${session.id}?include_breakout_rooms=true`);
    if(detail?.id!==session.id||detail.associated_id!==meetingId||!Array.isArray(detail.breakout_rooms))
      throw Error("Could not verify the meeting's connected breakout sessions.");
    const active=(item:Session&{breakout_rooms?:Session[]}):boolean=>item.status==="LIVE"||(item.breakout_rooms??[]).some(active);
    if(active(detail))return true;
  }
  return false;
}
/** End an active provider parent and its breakout family, confirming none remain live. */
async function endProviderSession(cfg: Cfg, meetingId: string, permanent: boolean): Promise<void> {
  if (await liveStageFamily(cfg,meetingId)) {
    try {
      await rtk(cfg, `/meetings/${meetingId}/active-session/kick-all`, { method: "POST" });
    } catch (e) {
      if (await liveStageFamily(cfg,meetingId)) throw e;
    }
    // The provider's final session status can arrive shortly after the kick acknowledgement.
    let active=true;
    for(let attempt=0;attempt<8;attempt++){
      active=await liveStageFamily(cfg,meetingId);
      if(!active)break;
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    if(active)throw Error("The provider has not confirmed the meeting and its breakout sessions ended. Retry End for everyone.");
  }
  // Personal meetings cannot be reopened with previously issued tokens.
  if (permanent) await rtk(cfg, `/meetings/${meetingId}`, { method: "PATCH", body: { status: "INACTIVE" } });
}

/** Explicit End for everyone only. An ordinary roomLeft never calls this. */
export async function stageEnd(env: StageEnv, db: SupabaseClient, body: { room?: string }, userId: string, expectedId?: string): Promise<Reply> {
  const room = typeof body?.room === "string" ? slugOf(body.room) : "";
  if (!room) return { status: 400, body: { error: "Give the room." } };
  try {
    const row = await stageMeetingRow(db, room);
    if (expectedId && (!row || row.id !== expectedId || row.owner_user_id !== userId)) return { status: 404, body: { error: "Not your meeting." } };
    if (row && await conferenceCollision(db, room)) return { status: 400, body: { error: "This meeting link overlaps a conference room. Contact support." } };
    if (row && ["cancelled", "hidden"].includes(row.status)) return { status: 404, body: { error: "This meeting is closed." } };
    const { CLOUDFLARE_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, CLOUDFLARE_API_TOKEN: token } = env;
    if (!account || !app || !token) return { status: 503, body: { error: "The server is missing its RealtimeKit settings." } };
    let cfg = cfgOf(account, app, token);
    let meetingId: string | null;
    if (row?.owner_user_id === userId) {
      meetingId = await findMeeting(cfg, `next:${room}`);
    } else {
      const host = await roomHost(env, room, userId,row?.owner_user_id);
      if ("status" in host) return host;
      cfg = host.cfg;
      meetingId = host.meetingId;
    }
    if (meetingId) await endProviderSession(cfg, meetingId, !!row);
    if (!row) return { status: 200, body: { ok: true, status: "ended" } };
    const changed = await db.from("stage_meetings")
      .update({ status: "ended", ended_at: new Date().toISOString() })
      .eq("id", row.id).eq("room_key", row.room_key)
      .in("status", ["scheduled", "live"])
      .select(MEETING_COLS).maybeSingle();
    if (changed.error) return { status: 502, body: { error: "The room ended but its record could not be saved. Retry End for everyone." } };
    const ended = changed.data ?? await stageMeetingRow(db, room);
    if (!ended || ended.id !== row.id || ended.status !== "ended") return { status: 502, body: { error: "The meeting changed while ending. Refresh your meetings." } };
    // If a room was created concurrently with an end before its provider meeting existed,
    // deactivate it now. All later token requests are rejected by the ended DB state.
    if (!meetingId) {
      const late = await findMeeting(cfg, `next:${room}`);
      if (late) await endProviderSession(cfg, late, true);
    }
    const { owner_user_id: _owner, ...meeting } = ended;
    return { status: 200, body: { ok: true, status: "ended", meeting } };
  } catch (e) {
    return { status: 502, body: { error: e instanceof Error ? e.message : "Could not end the meeting." } };
  }
}

/** Token racing a successful end must never be returned to the browser. */
export async function deactivateEndedRoom(env: StageEnv, db: SupabaseClient, room: string, meetingId: string): Promise<void> {
  if (await conferenceCollision(db, slugOf(room))) return;
  const { CLOUDFLARE_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, CLOUDFLARE_API_TOKEN: token } = env;
  if (!account || !app || !token) throw Error("The server is missing its RealtimeKit settings.");
  await rtk(cfgOf(account, app, token), `/meetings/${meetingId}`, { method: "PATCH", body: { status: "INACTIVE" } });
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
export async function stageAttendance(env: StageEnv, body: { room?: string }, userId: string,ownerId?:string): Promise<Reply> {
  try {
    const host = await roomHost(env, body.room, userId,ownerId);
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
export async function stagePresence(env: StageEnv, body: { room?: string },ownerId?:string): Promise<Reply> {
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
    // Only room-authorized hosts can admit; a speaker is not a moderator.
    const roster=here.some(p=>p.preset_name===PRESET.host)?await participants(cfg,meetingId):[];
    const original=originalRecord(roster,ownerId);
    const seen = new Set<string>();
    const hosts = here
      .filter(p=>p.preset_name===PRESET.host&&roster.some(record=>record.custom_participant_id===p.custom_participant_id&&earnedRole(record,original)==="host"))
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
