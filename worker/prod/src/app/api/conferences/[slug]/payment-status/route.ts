// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { appendCors, getEditionBySlug } from "../../../../../features/conferences/server";
import { checkOmniwarePaymentStatus } from "../../../../../lib/billing/federalOmniware";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const origin = request.headers.get("origin");
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  const orderId = request.nextUrl.searchParams.get("order_id");

  if (!orderId) {
    return appendCors(
      NextResponse.json({ error: "order_id is required" }, { status: 400 }),
      origin,
      edition?.allowed_embed_origins || ["*"]
    );
  }

  // 1. Check database first for already finalized payment
  const { data: payment } = await supabaseAdmin
    .from("conference_payments")
    .select("*, registration:conference_registrations(*)")
    .eq("provider_checkout_id", orderId)
    .maybeSingle();

  if (payment?.status === "paid") {
    return appendCors(
      NextResponse.json({
        status: "paid",
        registration_number: payment.registration?.registration_number,
        transaction_id: payment.provider_payment_id || orderId,
      }),
      origin,
      edition?.allowed_embed_origins || ["*"]
    );
  }

  // 2. Query Federal Bank / Omniware status API directly in real-time
  const statusRes = await checkOmniwarePaymentStatus({ order_id: orderId });
  if (statusRes.success && Array.isArray(statusRes.data) && statusRes.data.length > 0) {
    const tx = statusRes.data[0];
    const isSuccess = tx.response_code === 0 || String(tx.response_code) === "0" || tx.response_message === "SUCCESS";
    const isCancelled = String(tx.response_code) === "1043";

    if (isSuccess) {
      const now = new Date().toISOString();
      if (payment) {
        await supabaseAdmin
          .from("conference_payments")
          .update({
            status: "paid",
            provider_payment_id: tx.transaction_id,
            paid_at: now,
            updated_at: now,
          })
          .eq("id", payment.id);

        if (payment.registration) {
          await supabaseAdmin
            .from("conference_registrations")
            .update({
              payment_status: "paid",
              registration_status: "confirmed",
              confirmed_at: now,
              updated_at: now,
            })
            .eq("id", payment.registration.id);

          await supabaseAdmin
            .from("conference_participants")
            .upsert(
              {
                conference_edition_id: payment.registration.conference_edition_id,
                registration_id: payment.registration.id,
                user_id: payment.registration.user_id || null,
                participation_status: "registered",
                updated_at: now,
              },
              { onConflict: "registration_id" }
            );
        }
      }

      return appendCors(
        NextResponse.json({
          status: "paid",
          registration_number: payment?.registration?.registration_number,
          transaction_id: tx.transaction_id,
        }),
        origin,
        edition?.allowed_embed_origins || ["*"]
      );
    }

    if (isCancelled) {
      return appendCors(
        NextResponse.json({ status: "cancelled" }),
        origin,
        edition?.allowed_embed_origins || ["*"]
      );
    }
  }

  return appendCors(
    NextResponse.json({ status: "pending" }),
    origin,
    edition?.allowed_embed_origins || ["*"]
  );
}

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return appendCors(
    new NextResponse(null, { status: 204 }),
    request.headers.get("origin"),
    edition?.allowed_embed_origins || ["*"]
  );
}
