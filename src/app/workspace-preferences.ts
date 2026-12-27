/** Account-scoped navigation preference, never a saved URL or resource identifier. */
export const WORKSPACE_SPACES=["research","review","organize"] as const;
export type WorkspaceSpace=typeof WORKSPACE_SPACES[number];
export type StartupWorkspace=WorkspaceSpace|"last";
export type WorkspacePreferences={
  startup:StartupWorkspace;
  last:WorkspaceSpace;
  resume:Partial<Record<WorkspaceSpace,boolean>>;
  pages:Partial<Record<WorkspaceSpace,string>>;
};
export const WORKSPACE_NAMES:Record<WorkspaceSpace,string>={research:"Research",review:"Review",organize:"Organizer"};
const SAFE_PAGES:Record<WorkspaceSpace,readonly string[]>={
  research:["home","inbox","conferences","papers","certificates","numbers","showcase","vault"],
  review:["overview","assignments","invitations","guidelines","recognition"],
  organize:["overview","inbox","series","editions"],
};
const BASELINE=():WorkspacePreferences=>({startup:"last",last:"research",resume:{},pages:{}});
export const spaceIs=(value:unknown):value is WorkspaceSpace=>typeof value==="string"&&WORKSPACE_SPACES.includes(value as WorkspaceSpace);
const safePage=(space:WorkspaceSpace,page:unknown):page is string=>typeof page==="string"&&SAFE_PAGES[space].includes(page);
export function workspaceKey(userId:string|null|undefined){
  return userId&&userId!=="signed-out"&&userId!=="local"?`sv:workspace-preferences:v1:${encodeURIComponent(userId)}`:null;
}
/** Only actual server-proven grants (never sample/demo) enable privileged preferences. */
export function authorizedSpaces(grants?:{reviewer?:boolean;organizer?:boolean}|null):WorkspaceSpace[]{
  return ["research",...(grants?.reviewer===true?["review" as const]:[]),...(grants?.organizer===true?["organize" as const]:[])];
}
export function preferenceSubject(me:{live:boolean;error:unknown;data?:{userId:string}}|undefined,scope:string,clerkOn:boolean){
  if(!me?.live||me.error||!me.data?.userId)return null;
  return clerkOn ? scope===me.data.userId?scope:null : me.data.userId;
}
export function normalizePreferences(raw:unknown,allowed:readonly WorkspaceSpace[]):WorkspacePreferences{
  const v=(raw&&typeof raw==="object"?raw:{}) as Partial<WorkspacePreferences>;
  const result=BASELINE();
  const permitted=(x:unknown):x is WorkspaceSpace=>spaceIs(x)&&allowed.includes(x);
  result.startup=v.startup==="last"?"last":permitted(v.startup)?v.startup:spaceIs(v.startup)?"research":"last";
  result.last=permitted(v.last)?v.last:"research";
  for(const space of WORKSPACE_SPACES){
    if(!allowed.includes(space)||v.resume?.[space]!==true)continue;
    result.resume[space]=true;
    const page=v.pages?.[space];
    if(safePage(space,page))result.pages[space]=page;
  }
  return result;
}
export function readWorkspacePreferences(userId:string|null,allowed:readonly WorkspaceSpace[],storage?:Pick<Storage,"getItem">):WorkspacePreferences{
  try{
    const key=workspaceKey(userId);if(!key)return BASELINE();
    return normalizePreferences(JSON.parse((storage??localStorage).getItem(key)??"null"),allowed);
  }catch{return BASELINE();}
}
export function writeWorkspacePreferences(userId:string|null,allowed:readonly WorkspaceSpace[],value:WorkspacePreferences,storage?:Pick<Storage,"setItem">){
  const key=workspaceKey(userId);if(!key)return false;
  try{(storage??localStorage).setItem(key,JSON.stringify(normalizePreferences(value,allowed)));if(!storage)window.dispatchEvent(new CustomEvent("sv:workspace-preferences",{detail:{key}}));return true;}catch{return false;}
}
export function preferredWorkspace(p:WorkspacePreferences,allowed:readonly WorkspaceSpace[]):WorkspaceSpace{
  const space=p.startup==="last"?p.last:p.startup;
  return allowed.includes(space)?space:"research";
}
export function entryPath(p:WorkspacePreferences,allowed:readonly WorkspaceSpace[],requested?:WorkspaceSpace):string{
  const chosen=requested??preferredWorkspace(p,allowed);
  const space=allowed.includes(chosen)?chosen:"research";
  const page=p.resume[space]&&safePage(space,p.pages[space])?p.pages[space]:null;
  return page?`/${space}/${page}`:`/${space}`;
}
/** Preserve exact validated one-time auth destinations, never from this preference store. */
export function safeAuthDestination(raw:unknown):string|null{
  if(typeof raw!=="string"||raw.length>2048||!raw.startsWith("/")||raw.startsWith("//")||/[\\\u0000-\u001f\u007f]/.test(raw))return null;
  let u:URL;
  try{u=new URL(raw,"https://workspace.invalid");}catch{return null;}
  if(u.origin!=="https://workspace.invalid")return null;
  // Reject URL normalization tricks and encoded separators in path components.
  const rawPath=raw.split(/[?#]/,1)[0];
  if(u.pathname!==rawPath||/%(?:2f|5c|25|2e)/i.test(rawPath))return null;
  const segments=u.pathname.split("/").filter(Boolean);
  if(u.pathname==="/")return "/"; // neutral startup
  if(!segments.every(part=>/^[a-z0-9_-]+$/i.test(part)))return null;
  const [a,b,c,d]=segments;
  let known=false;
  if(spaceIs(a))known=segments.length<=3&&b!=="sign-in";
  else if(a==="c")known=segments.length===2||segments.length===3&&["submit","register","access"].includes(c)||segments.length===4&&c==="apply"&&!!d;
  else if(a==="p")known=segments.length===2||segments.length===3&&c==="register";
  else if(a==="conference")known=segments.length===3&&(c==="access"||c==="live")||segments.length===4&&c==="submission";
  else if(a==="conferences")known=segments.length===4&&c==="apply";
  else if(a==="claim")known=segments.length===2||segments.length===3&&b==="conference";
  else if(a==="verify")known=segments.length===3&&b==="certificate";
  else if(["meet","i","v","credentials","cv","s","q"].includes(a))known=segments.length===2;
  else if(a==="team")known=segments.length===1;
  return known?u.pathname+u.search+u.hash:null;
}
/** A safe resume page has no item id, query, hash, modal, meeting or editor URL. */
export function observeWorkspace(p:WorkspacePreferences,allowed:readonly WorkspaceSpace[],space:WorkspaceSpace,pathname:string,search="",hash=""):WorkspacePreferences{
  const next=normalizePreferences(p,allowed);
  if(!allowed.includes(space))return next;
  next.last=space;
  if(!next.resume[space]||search||hash)return next;
  const part=pathname.split("/").filter(Boolean);
  if(part[0]!==space||part.length>2)return next;
  if(part.length===1){delete next.pages[space];return next;}
  const page=part[1];
  if(safePage(space,page))next.pages[space]=page;
  return next;
}
