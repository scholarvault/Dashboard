import { roomHost, type StageEnv, type RoomAccess, type Reply } from "./stage";

type Recording = { id?: unknown; meeting_id?: unknown; session_id?: unknown; status?: unknown; download_url?: unknown; download_url_expiry?: unknown; file_size?: unknown; invoked_time?: unknown; started_time?: unknown; stopped_time?: unknown };
const unavailable = (): Reply => ({status:502,body:{error:"Could not check recordings with the recording provider. Try again shortly."}});
const statuses = new Set(["INVOKED","RECORDING","UPLOADING","UPLOADED","ERRORED","PAUSED"]);
const textDate = (value:unknown) => typeof value==="string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const safeId = (value:unknown):value is string => typeof value==="string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
async function data<T>(access:RoomAccess,path:string):Promise<T>{
  const res=await fetch(access.cfg.base+path,{headers:{Authorization:"Bearer "+access.cfg.token},redirect:"manual"});
  const json=await res.json() as {success?:boolean;data?:T};
  if(!res.ok||json.success===false||json.data==null)throw Error("Provider unavailable");
  return json.data;
}
async function scopedRecordings(access:RoomAccess) {
  const ids=new Set<string>();
  const query=encodeURIComponent(access.meetingId);
  for(let page=1;page<=100;page++){
    const found=await data<{sessions?:{id?:string}[]}>(access,`/sessions?associated_id=${query}&per_page=100${page===1?"":`&page_no=${page}`}`);
    if(!Array.isArray(found.sessions))throw Error("Could not verify sessions");
    for(const s of found.sessions)if(safeId(s.id))ids.add(s.id);
    if(found.sessions.length<100)break;
    if(page===100)throw Error("Could not verify sessions");
  }
  const rows=await data<Recording[]>(access,`/recordings?meeting_id=${query}&per_page=50&sort_by=invokedTime&sort_order=DESC`);
  if(!Array.isArray(rows))throw Error("Could not verify recordings");
  return rows.filter(r=>r && safeId(r.id) && safeId(r.session_id) && ids.has(r.session_id) && (r.meeting_id==null||r.meeting_id===access.meetingId));
}
export function recordingMediaUrl(row:Recording,now=Date.now()):URL|null {
  if(row.status!=="UPLOADED"||typeof row.download_url!=="string"||!textDate(row.download_url_expiry)||Date.parse(row.download_url_expiry as string)<=now)return null;
  try{
    const url=new URL(row.download_url);
    if(url.protocol!=="https:"||url.username||url.password||url.port||!url.hostname.endsWith(".r2.cloudflarestorage.com")||!url.searchParams.get("X-Amz-Signature"))return null;
    return url;
  }catch{return null;}
}
export async function stageRecordings(env:StageEnv,body:{room?:string},actor:string,owner?:string):Promise<Reply>{
  try{
    const access=await roomHost(env,body.room,actor,owner);
    if("status"in access)return access;
    const rows=await scopedRecordings(access);
    return {status:200,body:{recordings:rows.map(r=>({
      id:r.id,status:typeof r.status==="string"&&statuses.has(r.status)?r.status:"UNKNOWN",
      startedAt:textDate(r.started_time)??textDate(r.invoked_time),stoppedAt:textDate(r.stopped_time),
      expiresAt:textDate(r.download_url_expiry),
      size:typeof r.file_size==="number"&&Number.isSafeInteger(r.file_size)&&r.file_size>0?r.file_size:null,
      downloadable:!!recordingMediaUrl(r)
    }))}};
  }catch{return unavailable();}
}
const errResponse=(reply:Reply)=>Response.json(reply.body,{status:reply.status,headers:{"Cache-Control":"private, no-store"}});
export async function stageRecordingDownload(env:StageEnv,body:{room?:string;recording?:unknown},actor:string,owner?:string):Promise<Response>{
  try{
    if(!safeId(body.recording))return errResponse({status:400,body:{error:"Choose a recording."}});
    const access=await roomHost(env,body.room,actor,owner);
    if("status"in access)return errResponse(access);
    const row=(await scopedRecordings(access)).find(r=>r.id===body.recording);
    if(!row)return errResponse({status:404,body:{error:"Recording not found in this room."}});
    const url=recordingMediaUrl(row);
    if(!url)return errResponse({status:404,body:{error:"This recording is not ready, has expired, or is not available for private download."}});
    const res=await fetch(url,{redirect:"manual"});
    if(!res.ok||!res.body||res.status!==200)return errResponse(unavailable());
    const headers=new Headers({"Content-Type":"application/octet-stream","Content-Disposition":`attachment; filename="scholarvault-recording-${body.recording}.mp4"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
    const length=res.headers.get("Content-Length");
    if(length&&/^\d+$/.test(length))headers.set("Content-Length",length);
    return new Response(res.body,{headers});
  }catch{return errResponse(unavailable());}
}
