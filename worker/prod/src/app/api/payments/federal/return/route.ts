// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { getOmniwareConfig, verifyOmniwareResponseHash } from "../../../../../lib/billing/federalOmniware";
import { scheduleConferenceEmail } from "../../../../../features/conferences/emailDelivery";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";
import { resend } from "../../../../../lib/resend";
import { generateQuickPayReceiptPdf } from "../../../../../lib/quickpayReceiptPdf";
import { nativeGuestOrigin, nativeSignedFederalReturn, nativeFederalReturnWithStatus } from "../../../../../../../conference-native-checkout";
import { scope } from "../../../../../../shim/context";
import { SAVED_QUICKPAY_MARKER, reconcileSavedQuickPay, legacyLinkedReturnAllowed } from "../../../../../../../quickpay-saved";
import { ensureQuickPayDocument } from "../../../../../../../quickpay-documents";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getSafeRedirectUrl(rawUrl?: string | null, isQuickPay?: boolean): string {
  const defaultBase = isQuickPay
    ? "https://pay.scholarvault.in"
    : (process.env.CONFERENCE_PUBLIC_URL ||
       (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://researchintegrity2026.scholarvault.in"));

  if (!rawUrl || typeof rawUrl !== "string") {
    return defaultBase;
  }

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isScholarVault = host === "scholarvault.in" || host.endsWith(".scholarvault.in");
    const isVercel = host.endsWith(".vercel.app");
    const isLocalhost =
      process.env.NODE_ENV !== "production" &&
      (host === "localhost" || host === "127.0.0.1");

    if (isScholarVault || isVercel || isLocalhost) {
      return parsed.toString().replace(/\/+$/, "");
    }
  } catch {
    // Malformed URL, fall through
  }

  return defaultBase;
}

function getTargetOrigin(urlStr?: string): string {
  if (!urlStr) return "*";
  try {
    const origin = new URL(urlStr).origin;
    if (origin && origin !== "null") return origin;
  } catch {
    // Fallback
  }
  return "*";
}

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const payload: Record<string, string> = {};
  formData.forEach((val, key) => {
    payload[key] = String(val);
  });

  const config = getOmniwareConfig();
  const isValidHash = verifyOmniwareResponseHash(payload, config.salt);
  const orderId = payload.order_id || "";
  const transactionId = payload.transaction_id || "";
  const responseCode = String(payload.response_code ?? "");
  const isSuccess = responseCode === "0" || responseCode === "SUCCESS";
  const responseMessage = payload.response_message || (isSuccess ? "Payment Successful" : "Payment Failed");

  // Determine channel & validate conference redirect URL against trusted ScholarVault domains
  const isSavedQuickPay = payload.udf2 === SAVED_QUICKPAY_MARKER;
  const isQuickPay = isSavedQuickPay || payload.udf2 === "quickpay" || payload.udf1?.includes("pay.scholarvault.in");
  const conferenceHost = getSafeRedirectUrl(payload.udf1, isQuickPay);
  const targetOrigin = getTargetOrigin(conferenceHost);
  const now = new Date().toISOString();

  if (!isValidHash) {
    console.error("[Omniware Return] Hash verification failed");
    const errorRedirect = isQuickPay
      ? `${conferenceHost}/?status=error&message=${encodeURIComponent("Security signature mismatch. Transaction flagged for verification.")}`
      : `${conferenceHost}/register.html?status=error&message=${encodeURIComponent("Security signature mismatch. Transaction flagged for verification.")}`;
    return NextResponse.redirect(errorRedirect, 303);
  }

  if (isSavedQuickPay) {
    // Saved links execute only on the production bank return; previews must never reconcile live orders.
    if (new URL(request.url).hostname !== "app.scholarvault.in") return NextResponse.json({error:"Payment return unavailable"},403);
    const result = await reconcileSavedQuickPay(supabaseAdmin, payload);
    if(result.state==="confirmed" || result.state==="already") {
      const {db,env,background}=scope();
      background.push(ensureQuickPayDocument(db,orderId,{RESEND_API_KEY:typeof env.RESEND_API_KEY==="string"?env.RESEND_API_KEY:undefined}).catch(()=>false));
    }
    // The saved-link document engine is the only receipt sender for these orders.
    return NextResponse.redirect(result.redirect,303);
  } else if (isQuickPay && payload.udf1?.includes("lid=")) {
    // Never let an old direct-pay form claim an unrelated saved link. Failed returns
    // do not overwrite an exact confirmed order or reset the link.
    if (!isSuccess || !await legacyLinkedReturnAllowed(supabaseAdmin,payload)) return NextResponse.redirect("https://pay.scholarvault.in/",303);
  }

  // Find payment attempt
  const { data: payment } = await supabaseAdmin
    .from("conference_payments")
    .select("*, registration:conference_registrations(*, edition:conference_editions(*))")
    .eq("provider", "federal_omniware")
    .eq("provider_checkout_id", orderId)
    .maybeSingle();

  // The native guest return path was generated by our authenticated guest checkout,
  // not supplied by the provider/browser. Only reconcile the exact tracked INR amount.
  const guestReg = payment?.registration;
  const guestPath = guestReg?.user_id?.startsWith("guest_") && guestReg?.edition?.slug && guestReg?.registration_number
    ? `/c/${encodeURIComponent(guestReg.edition.slug)}/guest/registration/${encodeURIComponent(guestReg.registration_number)}`
    : null;
  const nativeGuest = !isQuickPay && guestPath && payment?.metadata?.guest_return_path === guestPath;
  const configuredGuestOrigin=nativeGuestOrigin(scope().env.GUEST_NATIVE_PUBLIC_ORIGIN);
  const guestReturn = nativeGuest && configuredGuestOrigin && new URL(request.url).origin===configuredGuestOrigin ? `${configuredGuestOrigin}${guestPath}` : null;
  if(nativeGuest&&!guestReturn)return NextResponse.json({error:"Native guest return origin unavailable"},503);
  const signedReturn=nativeSignedFederalReturn(new URL(request.url).origin,payment,payload.udf1,isQuickPay);
  if (!isQuickPay && payment?.metadata?.native_return_path != null && !signedReturn)
    return NextResponse.json({error:"Native registration return origin unavailable"},503);
  const nativeReturn=guestReturn??signedReturn;
  if (nativeReturn && ["paid","waived"].includes(guestReg.payment_status) && guestReg.registration_status==="confirmed")
    return NextResponse.redirect(signedReturn?nativeFederalReturnWithStatus(signedReturn,"success"):nativeReturn, 303);
  if (nativeReturn && isSuccess) {
    const paidAmount = Number(payload.amount);
    const due = Number(guestReg.amount_due);
    if (!transactionId || !payload.amount || !Number.isFinite(paidAmount) || !Number.isFinite(due) ||
      Math.round(paidAmount * 100) !== Math.round(due * 100) || Math.round(Number(payment.amount) * 100) !== Math.round(due * 100) ||
      payment.currency !== "INR" || guestReg.currency !== "INR" || (payload.currency && payload.currency !== "INR"))
      return NextResponse.redirect(signedReturn?nativeFederalReturnWithStatus(signedReturn,"verification"):nativeReturn, 303);
  }

  if (isSuccess) {
    if (isQuickPay) {
      const recipientEmail = payload.email || payload.udf3 || "";
      const rawPayerName = payload.name || payload.udf4 || "Scholar / Contributor";
      const rawPaymentPurpose = payload.description || payload.udf5 || "ScholarVault Direct Payment";
      const payerName = escapeHtml(rawPayerName);
      const paymentPurpose = escapeHtml(rawPaymentPurpose);
      const safeOrderId = escapeHtml(orderId);
      const safeTxId = escapeHtml(transactionId);
      const numAmount = parseFloat(payload.amount || "0");
      const paidAmount = numAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 });

      // 1. Saved-link callbacks were already reconciled from the exact signed attempt.
      // Keep the existing direct payment path for standalone payments and earlier legitimate orders.
      if (!isSavedQuickPay) try {
        await supabaseAdmin.from("quickpay_transactions").upsert({
          order_id: orderId,
          amount: numAmount,
          payer_name: rawPayerName,
          payer_email: recipientEmail,
          payer_phone: payload.phone || "",
          purpose: rawPaymentPurpose,
          channel: payload.payment_mode ? `${payload.payment_mode} (Federal Bank Omniware)` : "Federal Bank Omniware",
          status: "confirmed",
          gateway_reference: transactionId,
          utr: transactionId,
          updated_at: new Date().toISOString(),
        });

        if (payload.udf1 && payload.udf1.includes("lid=")) {
          const match = payload.udf1.match(/lid=([^&]+)/);
          if (match) {
            const linkId = decodeURIComponent(match[1]);
            await supabaseAdmin.from("quickpay_links").update({
              status: "paid",
              paid_at: new Date().toISOString(),
              order_id: orderId,
              utr: transactionId,
            }).eq("id", linkId);
          }
        }
      } catch (dbErr) {
        console.warn("[Omniware QuickPay] Supabase confirmed record notice:", dbErr);
      }

      // 2. Generate PDF tax receipt attachment
      let pdfBuffer: Buffer | null = null;
      try {
        pdfBuffer = generateQuickPayReceiptPdf({
          orderId,
          transactionId,
          amount: numAmount,
          payerName: rawPayerName,
          payerEmail: recipientEmail,
          payerPhone: payload.phone || "",
          purpose: rawPaymentPurpose,
          date: new Date(),
        });
      } catch (pdfErr) {
        console.warn("[Omniware QuickPay] PDF receipt generation notice:", pdfErr);
      }

      // 3. Dispatch official email with true PDF attachment
      if (recipientEmail && process.env.RESEND_API_KEY) {
        try {
          const attachments = pdfBuffer
            ? [{ filename: `ScholarVault-Tax-Receipt-${orderId}.pdf`, content: pdfBuffer }]
            : [];

          await resend.emails.send({
            from: process.env.CONFERENCE_EMAIL_FROM || "ScholarVault <notifications@scholarvault.in>",
            to: recipientEmail,
            subject: `Payment Successful: ₹${paidAmount} - ScholarVault Research and Innovation (Ref: ${orderId})`,
            attachments,
            html: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 32px 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;">
                <div style="text-align: center; margin-bottom: 24px;">
                  <div style="font-size: 24px; font-weight: 900; letter-spacing: -0.5px; color: #0D0D0D; margin-bottom: 12px;">
                    Scholar<span style="color: #BF8F3A;">Vault</span>
                  </div>
                  <div style="display: inline-block; width: 56px; height: 56px; line-height: 56px; border-radius: 50%; background: #ecfdf5; color: #059669; font-size: 28px;">✓</div>
                  <h2 style="color: #0f172a; margin: 12px 0 4px; font-size: 22px; font-weight: 800;">Payment Successful!</h2>
                  <p style="color: #64748b; font-size: 13px; margin: 0;">ScholarVault Research and Innovation &bull; Federal Bank Settlement</p>
                </div>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin-bottom: 24px;">
                  <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 13.5px;">
                    <span style="color: #64748b;">Amount Paid:</span>
                    <strong style="color: #059669; font-size: 16px;">₹${paidAmount} INR</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 13.5px;">
                    <span style="color: #64748b;">Transaction Reference:</span>
                    <strong style="font-family: monospace; color: #0f172a;">${safeOrderId}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 13.5px;">
                    <span style="color: #64748b;">Bank Authorization ID:</span>
                    <strong style="font-family: monospace; color: #0f172a;">${safeTxId}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 13.5px;">
                    <span style="color: #64748b;">Payer Name:</span>
                    <span style="color: #0f172a; font-weight: 600;">${payerName}</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 0; font-size: 13.5px;">
                    <span style="color: #64748b;">Purpose:</span>
                    <span style="color: #0f172a;">${paymentPurpose}</span>
                  </div>
                </div>
                <p style="color: #64748b; font-size: 12.5px; line-height: 1.6; margin-bottom: 24px;">
                  Attached to this email is your official <strong>Tax Payment Receipt (.pdf)</strong> for your accounting and institutional records.
                </p>
                <div style="text-align: center;">
                  <a href="https://app.scholarvault.in/api/quickpay/receipt?order_id=${encodeURIComponent(orderId)}" style="background: #BF8F3A; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 800; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(191,143,58,0.35);">Download PDF Receipt</a>
                </div>
              </div>
            `,
          });
        } catch (mailErr) {
          console.warn("[Omniware QuickPay] Resend email dispatch notice:", mailErr);
        }
      }

      const baseRedirect = conferenceHost.replace(/\/+$/, "");
      const sep = baseRedirect.includes("?") ? "&" : "/?";
      return NextResponse.redirect(
        `${baseRedirect}${sep}status=success&order_id=${encodeURIComponent(orderId)}&tx=${encodeURIComponent(transactionId)}&amount=${encodeURIComponent(payload.amount || "")}&name=${encodeURIComponent(rawPayerName)}&email=${encodeURIComponent(recipientEmail)}&purpose=${encodeURIComponent(rawPaymentPurpose)}`,
        303
      );
    }

    if (payment) {
      // 1. Mark payment as paid
      await supabaseAdmin
        .from("conference_payments")
        .update({
          status: "paid",
          provider_payment_id: transactionId,
          paid_at: now,
          updated_at: now,
          metadata: {
            ...(payment.metadata || {}),
            ...payload,
            reconciled_via: "browser_return",
          },
        })
        .eq("id", payment.id);

      // 2. Mark registration as confirmed
      const registration = payment.registration;
      if (registration) {
        const attendeeEmail = registration.attendee_snapshot?.email || registration.attendee_email;

        await supabaseAdmin
          .from("conference_registrations")
          .update({
            payment_status: "paid",
            registration_status: "confirmed",
            confirmed_at: now,
            updated_at: now,
          })
          .eq("id", registration.id);

        // 3. Upsert participant
        await supabaseAdmin
          .from("conference_participants")
          .upsert(
            {
              conference_edition_id: registration.conference_edition_id,
              registration_id: registration.id,
              user_id: registration.user_id || null,
              participation_status: "registered",
              updated_at: now,
            },
            { onConflict: "registration_id" }
          );

        // 3b. Mark grant waiver redeemed if applied
        const waiverApplied = registration.custom_answers?.waiver_applied;
        if (waiverApplied?.submission_id) {
          const { data: sub } = await supabaseAdmin
            .from("conference_submissions")
            .select("id, custom_answers")
            .eq("id", waiverApplied.submission_id)
            .maybeSingle();

          if (sub) {
            const existingAnswers = sub.custom_answers || {};
            const updatedWaiver = {
              ...existingAnswers.waiver,
              is_redeemed: true,
              redeemed_at: now,
              redeemed_by_email: attendeeEmail,
              redeemed_registration_id: registration.id,
              redeemed_registration_number: registration.registration_number,
            };
            await supabaseAdmin
              .from("conference_submissions")
              .update({
                custom_answers: { ...existingAnswers, waiver: updatedWaiver },
                updated_at: now,
              })
              .eq("id", sub.id);
          }
        }

        // 4. Enqueue automated confirmation email
        if (attendeeEmail) {
          await supabaseAdmin
            .from("conference_email_outbox")
            .upsert(
              {
                conference_edition_id: registration.conference_edition_id,
                event_key: "payment_confirmed",
                idempotency_key: `payment_confirmed:${registration.id}`,
                recipient_email: attendeeEmail,
                recipient_user_id: registration.user_id || null,
                template_key: "payment_confirmed",
                template_data: {
                  conferenceName: registration.edition?.name || "your conference",
                  registrationNumber: registration.registration_number,
                  amount: `₹${Number(payload.amount || payment.amount).toLocaleString("en-IN")}`,
                  transactionId,
                },
              },
              { onConflict: "idempotency_key" }
            );

          try {
            await scheduleConferenceEmail(`payment_confirmed:${registration.id}`);
          } catch (dispatchErr) {
            console.warn("[Omniware Return] Email dispatch notice:", dispatchErr);
          }
        }
      }
    }

    const regNumber = payment?.registration?.registration_number || "";
    const returnPath = "/register.html";
    const isDashboard = conferenceHost.includes("/dashboard");
    const successUrl = isDashboard
      ? `${conferenceHost}${conferenceHost.includes("?") ? "&" : "?"}status=success&order_id=${encodeURIComponent(orderId)}&reg=${encodeURIComponent(regNumber)}&tx=${encodeURIComponent(transactionId)}`
      : `${conferenceHost.replace(/\/+$/, "")}${returnPath}?status=success&order_id=${encodeURIComponent(orderId)}&reg=${encodeURIComponent(regNumber)}&tx=${encodeURIComponent(transactionId)}`;

    if (signedReturn) return NextResponse.redirect(nativeFederalReturnWithStatus(signedReturn,"success"),303);
    if (guestReturn) return NextResponse.redirect(guestReturn, 303);
    return respondWithClientBridge({
      type: "FEDERAL_PAYMENT_SUCCESS",
      status: "success",
      orderId,
      regNumber,
      transactionId,
      fallbackUrl: successUrl,
      targetOrigin,
    });
  }

  // Handle Appendix 4 specific error codes: 1043 (Cancelled), 1088 (In Process), and General Failures
  const isCancelled = responseCode === "1043" || responseMessage.toLowerCase().includes("cancel");
  const isInProcess = responseCode === "1088" || responseMessage.toLowerCase().includes("process");

  const returnPath = "/register.html";

  if (isQuickPay) {
    const statusParam = isCancelled ? "cancelled" : (isInProcess ? "processing" : "failed");
    try {
      await supabaseAdmin.from("quickpay_transactions").upsert({
        order_id: orderId,
        amount: parseFloat(payload.amount || "0"),
        payer_name: payload.name || payload.udf4 || "Scholar / Contributor",
        payer_email: payload.email || payload.udf3 || "",
        status: statusParam === "processing" ? "pending" : (statusParam === "cancelled" ? "cancelled" : "failed"),
        failure_reason: responseMessage,
        gateway_reference: transactionId,
        updated_at: new Date().toISOString(),
      });
    } catch (dbErr) {
      console.warn("[Omniware QuickPay] Failure recording notice:", dbErr);
    }
    const baseRedirect = conferenceHost.replace(/\/+$/, "");
    const sep = baseRedirect.includes("?") ? "&" : "/?";
    return NextResponse.redirect(
      `${baseRedirect}${sep}status=${statusParam}&order_id=${encodeURIComponent(orderId)}&reason=${encodeURIComponent(responseMessage)}`,
      303
    );
  }

  if (payment) {
    const paymentStatus = isCancelled ? "cancelled" : (isInProcess ? "processing" : "failed");
    await supabaseAdmin
      .from("conference_payments")
      .update({
        status: paymentStatus,
        updated_at: now,
        metadata: {
          ...(payment.metadata || {}),
          ...payload,
          response_code: responseCode,
          error_reason: responseMessage,
        },
      })
      .eq("id", payment.id);

    // Enqueue & Dispatch Payment Incomplete / Failed Notification
    const attendeeEmail = (payment.registration as any)?.attendee_snapshot?.email || (payment.metadata as any)?.attendee_email;
    if (attendeeEmail && !isInProcess) {
      await supabaseAdmin
        .from("conference_email_outbox")
        .upsert(
          {
            conference_edition_id: payment.registration?.conference_edition_id,
            event_key: "payment_failed",
            idempotency_key: `payment_failed:${payment.id}`,
            recipient_email: attendeeEmail,
            recipient_user_id: payment.registration?.user_id || null,
            template_key: "payment_failed",
            template_data: {
              conferenceName: payment.registration?.edition?.name || "your conference",
              registrationNumber: payment.registration?.registration_number || orderId,
              amount: `₹${Number(payment.amount).toLocaleString("en-IN")}`,
              actionUrl: signedReturn ?? guestReturn ?? `${conferenceHost}${returnPath}?category=${payment.registration?.category_id || ""}`,
            },
          },
          { onConflict: "idempotency_key" }
        );

      try {
        await scheduleConferenceEmail(`payment_failed:${payment.id}`);
      } catch (dispatchErr) {
        console.warn("[Omniware Return] Failed payment email dispatch notice:", dispatchErr);
      }
    }
  }

  if (signedReturn) return NextResponse.redirect(nativeFederalReturnWithStatus(signedReturn,isCancelled?"cancelled":isInProcess?"processing":"failed"),303);
  if (guestReturn) return NextResponse.redirect(guestReturn, 303);
  const isDashboardFail = conferenceHost.includes("/dashboard");
  const failBase = isDashboardFail ? conferenceHost : `${conferenceHost.replace(/\/+$/, "")}${returnPath}`;
  const sep = failBase.includes("?") ? "&" : "?";

  if (isCancelled) {
    const cancelUrl = `${failBase}${sep}status=cancelled&order_id=${encodeURIComponent(orderId)}`;
    return respondWithClientBridge({
      type: "FEDERAL_PAYMENT_CANCELLED",
      status: "cancelled",
      orderId,
      fallbackUrl: cancelUrl,
      targetOrigin,
    });
  }

  if (isInProcess) {
    const procUrl = `${failBase}${sep}status=processing&order_id=${encodeURIComponent(orderId)}`;
    return respondWithClientBridge({
      type: "FEDERAL_PAYMENT_PROCESSING",
      status: "processing",
      orderId,
      fallbackUrl: procUrl,
      targetOrigin,
    });
  }

  const failUrl = `${failBase}${sep}status=failed&order_id=${encodeURIComponent(orderId)}&code=${encodeURIComponent(responseCode)}&error=${encodeURIComponent(responseMessage)}`;
  return respondWithClientBridge({
    type: "FEDERAL_PAYMENT_FAILED",
    status: "failed",
    orderId,
    errorMessage: responseMessage,
    fallbackUrl: failUrl,
    targetOrigin,
  });
}

function respondWithClientBridge(data: {
  type: string;
  status: string;
  orderId: string;
  regNumber?: string;
  transactionId?: string;
  errorMessage?: string;
  fallbackUrl: string;
  targetOrigin?: string;
}) {
  const title = data.status === "success"
    ? "Payment Confirmed"
    : (data.status === "cancelled" ? "Payment Cancelled" : "Payment Incomplete");
  const color = data.status === "success"
    ? "#34d399"
    : (data.status === "cancelled" ? "#fbbf24" : "#f87171");

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>ScholarVault Payment Verification</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f19; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
    .card { background: #161e2e; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px 24px; max-width: 380px; width: 90%; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    h3 { margin: 0 0 8px; font-size: 18px; color: ${color}; }
    p { margin: 0; font-size: 13px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="card">
    <h3>${title}</h3>
    <p>Syncing status with conference portal...</p>
  </div>
  <script>
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({
          type: ${JSON.stringify(data.type)},
          status: ${JSON.stringify(data.status)},
          order_id: ${JSON.stringify(data.orderId)},
          reg: ${JSON.stringify(data.regNumber || "")},
          tx: ${JSON.stringify(data.transactionId || "")},
          error: ${JSON.stringify(data.errorMessage || "")}
        }, ${JSON.stringify(data.targetOrigin || "*")});
        setTimeout(function() { window.close(); }, 350);
      } else {
        window.location.href = ${JSON.stringify(data.fallbackUrl)};
      }
    } catch(e) {
      window.location.href = ${JSON.stringify(data.fallbackUrl)};
    }
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

// Support GET for testing or accidental navigations
export async function GET(request: NextRequest) {
  const isQuickPay = request.nextUrl.searchParams.get("channel") === "quickpay";
  const rawRedirect = request.nextUrl.searchParams.get("redirect");
  const conferenceHost = getSafeRedirectUrl(rawRedirect, isQuickPay);
  const orderId = request.nextUrl.searchParams.get("order_id") || "";
  const status = request.nextUrl.searchParams.get("status") || "pending";
  return NextResponse.redirect(`${conferenceHost}/register.html?status=${status}&order_id=${encodeURIComponent(orderId)}`, 303);
}
