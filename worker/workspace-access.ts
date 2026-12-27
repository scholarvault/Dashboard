import type { SupabaseClient } from "@supabase/supabase-js";

export const ORGANIZER_ROLES = ["chair", "organizer", "certificate_manager"];
const CREATE_ROLES = ["chair", "organizer"];
export const ORGANIZATION_CREATE_ROLES = ["owner", "admin", "organizer"];
type Edition = {status?: string | null; lifecycle_status?: string | null; ends_at?: string | null};
type Member = {role: string; edition?: Edition | Edition[] | null};
type Application = {requested_role: string; status: string; reviewed_at?: string | null; reviewed_by?: string | null};
type Invitation = {id?: string; status: string; expires_at?: string | null; edition?: Edition | Edition[] | null};
const CLOSED = new Set(["completed", "closed", "cancelled", "canceled", "archived"]);
export function activeReviewEdition(value?: Edition | Edition[] | null, now = Date.now()) {
  const ed = Array.isArray(value) ? value[0] : value;
  if (!ed || CLOSED.has(String(ed.status)) || CLOSED.has(String(ed.lifecycle_status))) return false;
  return !ed.ends_at || !Number.isFinite(Date.parse(ed.ends_at)) || Date.parse(ed.ends_at) > now;
}
export function deriveWorkspaceAccess(members: Member[], organizations: {role: string}[], requests: Application[], invitations: Invitation[], admin: boolean, now = Date.now()) {
  // Only the latest reviewed grant for each role counts. Pending/withdrawn applications never confer privilege.
  const approved = (role: string) => {
    const request = requests.find(r => r.requested_role === role);
    return Boolean(request?.status === "approved" && request.reviewed_at && request.reviewed_by);
  };
  const orgRole = organizations.some(m => ORGANIZATION_CREATE_ROLES.includes(m.role));
  const mayCreate = admin || orgRole || approved("organizer") || members.some(m => CREATE_ROLES.includes(m.role));
  const organizer = mayCreate || members.some(m => ORGANIZER_ROLES.includes(m.role));
  // An invitation only opens the review workspace for acceptance. Assignment APIs retain their own ownership checks.
  const reviewer = approved("reviewer") || members.some(m => m.role === "reviewer" && activeReviewEdition(m.edition, now)) ||
    invitations.some(i => i.status === "invited" && (!i.expires_at || Date.parse(i.expires_at) > now) && activeReviewEdition(i.edition, now));
  return {workspaces: {researcher: true, reviewer, organizer}, canCreateConference: mayCreate};
}
export async function resolveWorkspaceAccess(db: SupabaseClient, userId: string, admin: boolean, verifiedEmails: string[] = []) {
  const cols = "id,status,expires_at,edition:conference_editions(status,lifecycle_status,ends_at)";
  const [assignments, members, organizations, requests, invitationsByUser, invitationsByEmail] = await Promise.all([
    db.from("conference_review_assignments").select("status").eq("reviewer_user_id", userId),
    db.from("conference_members").select("role,edition:conference_editions(status,lifecycle_status,ends_at)").eq("user_id", userId).eq("status", "active"),
    db.from("conference_organization_members").select("role").eq("user_id", userId).eq("status", "active"),
    db.from("portal_access_requests").select("requested_role,status,reviewed_at,reviewed_by").eq("user_id", userId).order("created_at", {ascending: false}),
    db.from("conference_reviewer_invitations").select(cols).eq("user_id", userId).eq("status", "invited"),
    // Emails come from Clerk's verified addresses, never client input or an editable profile.
    verifiedEmails.length ? db.from("conference_reviewer_invitations").select(cols).in("email", verifiedEmails).eq("status", "invited") : Promise.resolve({data: [], error: null}),
  ]);
  for (const lookup of [assignments, members, organizations, requests, invitationsByUser, invitationsByEmail]) {
    if (lookup.error) throw new Error("Workspace permissions could not be verified.");
  }
  const rights=deriveWorkspaceAccess((members.data ?? []) as unknown as Member[], (organizations.data ?? []) as {role: string}[], (requests.data ?? []) as Application[],
    [...(invitationsByUser.data ?? []), ...(invitationsByEmail.data ?? [])] as unknown as Invitation[], admin);
  // A historical membership alone never grants access. Actual assignments remain
  // discoverable by their owner. Individual paper endpoints still authorize reads.
  if (assignments.data?.some(a=>["assigned","in_progress","completed","expired"].includes(a.status))) rights.workspaces.reviewer = true;
  return rights;
}
