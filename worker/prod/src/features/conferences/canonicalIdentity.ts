// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { currentUser } from "../../../shim/clerk";
import { supabaseAdmin } from "../../../shim/supabase-admin";

export type CanonicalConferenceIdentity = {
  userId: string;
  verifiedEmails: string[];
  personIds: string[];
  editionIds: string[];
};

const identityCache = new Map<string, { data: CanonicalConferenceIdentity; expiresAt: number }>();

export function clearCanonicalIdentityCache(userId?: string) {
  if (userId) {
    identityCache.delete(userId);
  } else {
    identityCache.clear();
  }
}

function normalizeEmail(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase();
}

export async function resolveCanonicalConferenceIdentity(userId: string): Promise<CanonicalConferenceIdentity> {
  const cached = identityCache.get(userId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  const clerkUser = await currentUser();
  if (!clerkUser || clerkUser.id !== userId) throw new Error("Authenticated identity could not be verified");

  const primaryEmail = normalizeEmail(clerkUser.primaryEmailAddress?.emailAddress);
  const verifiedEmails = Array.from(new Set([
    primaryEmail,
    ...clerkUser.emailAddresses
      .filter((address) => address.verification?.status === "verified" || address.id === clerkUser.primaryEmailAddressId)
      .map((address) => normalizeEmail(address.emailAddress)),
  ].filter(Boolean)));

  if (verifiedEmails.length) {
    try {
      const { error } = await supabaseAdmin.rpc("link_conference_identity_by_verified_email", {
        p_user_id: userId,
        p_verified_emails: verifiedEmails,
      });
      if (error && !/could not find the function|schema cache/i.test(error.message)) {
        console.warn("[canonicalIdentity] link_conference_identity_by_verified_email notice:", error.message);
      }
    } catch (rpcErr) {
      console.warn("[canonicalIdentity] RPC call skipped:", rpcErr);
    }

    const { data: matchedGuests, error: guestError } = await supabaseAdmin
      .from("conference_guest_authors")
      .select("id, email_verified_at, claimed_user_id")
      .in("email_normalized", verifiedEmails);
    if (guestError && !/does not exist|schema cache/i.test(guestError.message)) throw guestError;

    const eligibleGuests = (matchedGuests || []).filter(
      (guest) => !guest.claimed_user_id || guest.claimed_user_id === userId,
    );
    const guestIds = eligibleGuests.map((guest) => guest.id);

    if (guestIds.length > 0) {
      const nowIso = new Date().toISOString();
      for (const guest of eligibleGuests) {
        const { error: updateGuestErr } = await supabaseAdmin
          .from("conference_guest_authors")
          .update({
            claimed_user_id: userId,
            email_verified_at: guest.email_verified_at || nowIso,
            updated_at: nowIso,
          })
          .eq("id", guest.id)
          .or(`claimed_user_id.is.null,claimed_user_id.eq.${userId}`);
        if (updateGuestErr && !/does not exist|schema cache/i.test(updateGuestErr.message)) throw updateGuestErr;
      }

      const { error: updateSubsErr } = await supabaseAdmin
        .from("conference_submissions")
        .update({
          owner_user_id: userId,
          email_verification_status: "verified",
          updated_at: nowIso,
        })
        .in("guest_author_id", guestIds)
        .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`);
      if (updateSubsErr && !/does not exist|schema cache/i.test(updateSubsErr.message)) throw updateSubsErr;
    }

    const { error: updateAuthorsErr } = await supabaseAdmin
      .from("conference_submission_authors")
      .update({ user_id: userId })
      .in("email", verifiedEmails)
      .or(`user_id.is.null,user_id.eq.${userId}`);
    if (updateAuthorsErr && !/does not exist|schema cache/i.test(updateAuthorsErr.message)) throw updateAuthorsErr;
  }

  const { data: links, error: linksError } = await supabaseAdmin
    .from("conference_identity_links")
    .select("person_id")
    .eq("user_id", userId);
  if (linksError && !/does not exist|schema cache/i.test(linksError.message)) throw linksError;

  const linkedPersonIds = Array.from(new Set((links || []).map((row) => String(row.person_id)).filter(Boolean)));

  // A credential can be issued to a person record before that person has ever
  // signed in, so the link above does not exist yet. Match on verified email as
  // well, with the same ownership guard the linking RPC uses, so a certificate
  // issued a minute ago is visible on the next request instead of waiting for
  // the RPC to have succeeded on an earlier page load.
  const emailPeopleQuery = verifiedEmails.length
    ? supabaseAdmin
        .from("conference_people")
        .select("id,conference_edition_id")
        .in("email_normalized", verifiedEmails)
        .or(`user_id.is.null,user_id.eq.${userId}`)
    : Promise.resolve({ data: [], error: null });

  const [{ data: people, error: peopleError }, { data: emailPeople, error: emailPeopleError }] = await Promise.all([
    linkedPersonIds.length
      ? supabaseAdmin.from("conference_people").select("id,conference_edition_id").in("id", linkedPersonIds)
      : Promise.resolve({ data: [], error: null }),
    emailPeopleQuery,
  ]);
  if (peopleError) throw peopleError;
  if (emailPeopleError && !/does not exist|schema cache/i.test(emailPeopleError.message)) throw emailPeopleError;

  const personIds = Array.from(new Set([
    ...linkedPersonIds,
    ...(emailPeople || []).map((row) => String(row.id)),
  ].filter(Boolean)));
  const editionIds = Array.from(new Set(
    [...(people || []), ...(emailPeople || [])]
      .map((row) => String(row.conference_edition_id))
      .filter(Boolean),
  ));

  const identity: CanonicalConferenceIdentity = { userId, verifiedEmails, personIds, editionIds };
  identityCache.set(userId, { data: identity, expiresAt: Date.now() + 60_000 });
  return identity;
}
