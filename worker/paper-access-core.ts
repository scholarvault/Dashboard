/** Never promote an unverified account address or infer ownership from a
 * profile/form email. Direct owners remain authorized by their account ID;
 * guest read access is derived, not a database claim. */
export const normalizePaperEmail=(v:unknown)=>typeof v==="string"?v.trim().toLowerCase():"";
type Account={id:string;emailAddresses:{emailAddress:string;verification?:{status:string}|null}[]};
export function verifiedPaperEmails(user:string,account:Account|null|undefined){
 if(!account||account.id!==user||!Array.isArray(account.emailAddresses))return [];
 return [...new Set(account.emailAddresses.filter(e=>e.verification?.status==="verified").map(e=>normalizePaperEmail(e.emailAddress)).filter(e=>e.length<=254&&/^[^\s,"()\\]+@[^\s,"()\\]+$/.test(e)))];
}
type GuestProof={id?:unknown;email_normalized?:unknown;email_verified_at?:unknown;claimed_user_id?:unknown};
export type PaperAccessRow={
 paper_access_owner?:unknown;paper_access_guest_id?:unknown;paper_access_status?:unknown;paper_access_email?:unknown;
 paper_access_guest?:GuestProof|null;
};
export function verifiedGuestPaper(row:PaperAccessRow,userId:string,emails:readonly string[]){
 const g=row.paper_access_guest,e=normalizePaperEmail(row.paper_access_email);
 return !!userId&&row.paper_access_owner===null&&row.paper_access_status==="verified"&&
   !!g&&typeof row.paper_access_guest_id==="string"&&g.id===row.paper_access_guest_id&&
   typeof g.email_verified_at==="string"&&Number.isFinite(Date.parse(g.email_verified_at))&&
   (g.claimed_user_id===null||g.claimed_user_id===userId)&&!!e&&normalizePaperEmail(g.email_normalized)===e&&emails.includes(e);
}
