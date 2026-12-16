// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { auth, currentUser } from "../../../../../../shim/clerk";
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { getEditionBySlug } from "../../../../../features/conferences/server";
import { recordConferenceFunnelEvent } from "../../../../../features/conferences/funnelTracking";

const CLIENT_EVENTS = new Set([
  "registration_started",
  "registration_submit_attempt",
  "abstract_started",
  "abstract_submit_attempt",
]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Sign in is required" }, { status: 401 });
  const [{ slug }, user, body] = await Promise.all([
    params,
    currentUser(),
    request.json().catch(() => null),
  ]);
  if (!body || typeof body !== "object")
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  const attemptId = String(body.attempt_id || "");
  const flowType = String(body.flow_type || "");
  const eventType = String(body.event_type || "");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      attemptId,
    ) ||
    !["registration", "abstract"].includes(flowType) ||
    !CLIENT_EVENTS.has(eventType) ||
    !eventType.startsWith(flowType)
  )
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });

  const { data: edition, error } = await getEditionBySlug(slug);
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );

  const trackingError = await recordConferenceFunnelEvent({
    conferenceEditionId: edition.id,
    attemptId,
    flowType: flowType as "registration" | "abstract",
    eventType: eventType as
      | "registration_started"
      | "registration_submit_attempt"
      | "abstract_started"
      | "abstract_submit_attempt",
    userId,
    fullName: user?.fullName,
    email: user?.primaryEmailAddress?.emailAddress,
    categoryId:
      flowType === "registration" && body.category_id
        ? String(body.category_id)
        : null,
  });
  if (trackingError?.code === "42P01")
    return NextResponse.json({ tracked: false, setupRequired: true });
  if (trackingError)
    return NextResponse.json(
      { error: "Event could not be recorded" },
      { status: 500 },
    );
  return NextResponse.json({ tracked: true });
}
