// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { auth } from "../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";
import {scope} from "../../../../../../shim/context";
import {myPaperRows} from "../../../../../../../paper-access";
import { getEditionBySlug } from "../../../../../features/conferences/server";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );
  const {env,request}=scope();
  const {data,error}=await myPaperRows(supabaseAdmin,userId,env,new URL(request.url).origin,
    "*, versions:conference_submission_versions(*), authors:conference_submission_authors(*)",{editionId:edition.id},"updated_at");
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  // Linked record keeps only its own files and an explicitly public canonical
  // reference. Do not return organizer audit metadata, original canonical title,
  // or other canonical identity details from the private link marker.
  const submissions=(data||[]).map(row=>{
    const link=row.custom_answers?.duplicate_link;
    if(!link)return row;
    const {duplicate_link:_,...own}=row.custom_answers;
    return {...row,custom_answers:own,linked_reference:link.canonical_reference};
  });
  return NextResponse.json(
    { submissions },

    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST() {
  return NextResponse.json(
    {
      error:
        "This write endpoint has been retired. Submit through the authenticated abstract journey.",
      canonicalEndpoint: "/api/conferences/[slug]/abstracts",
    },
    { status: 410 },
  );
}
