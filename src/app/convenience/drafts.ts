/** Only verified accounts get persistent draft keys. Anonymous forms use this tab, not shared localStorage.
 * Never adopt old unowned keys: their author cannot safely be established. */
export type AbstractDraft={title:string;abstract:string;keywords:string[];track:string;type:string;method?:"paste"|"upload"};
const ROOT="sv:abstract-draft:v2:";
const accountPrefix=(user:string)=>ROOT+"account:"+encodeURIComponent(user)+":";
const SLUG=/^[a-z0-9][a-z0-9-]{0,127}$/i;
export type DraftScope={user:string|null;sample?:boolean};
const store=(scope:DraftScope)=>scope.user&&!scope.sample?localStorage:sessionStorage;
const key=(scope:DraftScope,slug:string)=>scope.user&&!scope.sample?accountPrefix(scope.user)+encodeURIComponent(slug):ROOT+(scope.sample?"sample:":"guest:")+encodeURIComponent(slug);
export function readAbstractDraft(scope:DraftScope,slug:string):Partial<AbstractDraft>{
 try{const value=JSON.parse(store(scope).getItem(key(scope,slug))||"{}") as Partial<AbstractDraft>;return value&&typeof value==="object"?value:{}}catch{return {}}
}
export function saveAbstractDraft(scope:DraftScope,slug:string,draft:AbstractDraft){
 try{if(draft.title.trim()||draft.abstract.trim())store(scope).setItem(key(scope,slug),JSON.stringify(draft));else clearAbstractDraft(scope,slug)}catch{/* storage unavailable; form remains editable */}
}
export function clearAbstractDraft(scope:DraftScope,slug:string){try{store(scope).removeItem(key(scope,slug))}catch{/* storage unavailable */}}
/** Pointer-only enumeration: no private title, abstract or review text is read by Home. */
export function listAbstractDrafts(user:string):string[]{
 const prefix=accountPrefix(user),out:string[]=[];
 try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(prefix))continue;const slug=decodeURIComponent(k.slice(prefix.length));if(SLUG.test(slug))out.push(slug)}}catch{return []}
 return [...new Set(out)].sort()
}
export function reviewDraftKey(user:string,id:string){return "sv:review:v2:"+encodeURIComponent(user)+":"+encodeURIComponent(id)}
/** Review edits are only resumed against the same saved server revision. A changed server draft is never overwritten
 * just by opening the review; the earlier on-device edits stay intact. */
export function chooseReviewDraft<T>(saved:unknown,server:T,revision:string|null|undefined):{draft:T;conflict:boolean}{
 if(!saved||typeof saved!=="object")return {draft:server,conflict:false};
 const record=saved as {draft?:T;revision?:string|null};
 return revision!==undefined&&"revision" in record&&record.revision===revision&&record.draft&&typeof record.draft==="object"
   ?{draft:record.draft,conflict:false}:{draft:server,conflict:true}
}
