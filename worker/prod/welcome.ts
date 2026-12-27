// Adapted from scholarvault-v2 3d309c4. Called only after raw-body signature verification.
import { resend } from "./src/lib/resend";
import { supabaseAdmin } from "./shim/supabase-admin";

function welcomeHtml(firstName: string) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://app.scholarvault.in";
  return `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:Arial,sans-serif;color:#101828">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:36px 16px">
  <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border:1px solid #e5e8ee;border-radius:22px;overflow:hidden">
    <tr><td style="padding:36px 40px 18px"><div style="font-size:25px;font-weight:800">Scholar<span style="color:#bd7e12">Vault</span></div></td></tr>
    <tr><td style="padding:10px 40px 30px"><h1 style="font-size:30px;line-height:1.15;margin:0 0 12px">Welcome, ${firstName}.</h1><p style="font-size:15px;line-height:1.7;color:#5f6b7d;margin:0">Your ScholarVault workspace is ready to help you discover conferences, assess evidence, submit work, track registration and receive verifiable credentials.</p></td></tr>
    <tr><td style="padding:0 40px 30px"><table width="100%" cellpadding="0" cellspacing="0" style="background:#fbf7ef;border:1px solid #efdcb7;border-radius:16px">
      <tr><td style="padding:22px"><b style="font-size:13px;color:#a86d08">YOUR FIRST JOURNEY</b>
      <p style="margin:14px 0 8px;font-size:14px"><b>1. Discover</b> — search ScholarVault records or confirm a public-web candidate.</p>
      <p style="margin:8px 0;font-size:14px"><b>2. Assess</b> — SCVS presents evidence and a risk assessment; automated results are not expert verification.</p>
      <p style="margin:8px 0;font-size:14px"><b>3. Participate</b> — submit, register and track the conference lifecycle when an organizer enables it.</p>
      <p style="margin:8px 0 0;font-size:14px"><b>4. Keep proof</b> — issued certificates appear in your private dashboard.</p></td></tr>
    </table></td></tr>
    <tr><td style="padding:0 40px 18px"><a href="${appUrl}/dashboard/discover" style="display:block;text-align:center;background:#bd7e12;color:#fff;text-decoration:none;padding:15px;border-radius:10px;font-size:14px;font-weight:800">Discover conferences →</a></td></tr>
    <tr><td style="padding:0 40px 34px"><p style="font-size:12px;line-height:1.65;color:#778297;margin:0"><b>Your data:</b> identity and sign-in security are managed by Clerk. Profile and conference records are stored in ScholarVault's Supabase project. Search text is used to return results and is stored only when you explicitly submit a conference request. You can manage profile and notification preferences in Settings.</p></td></tr>
    <tr><td style="padding:20px 40px;background:#fafafa;border-top:1px solid #eceff3;text-align:center;font-size:11px;color:#8a94a5">Need help? <a href="mailto:hello@scholarvault.in" style="color:#bd7e12">hello@scholarvault.in</a><br/>© 2026 ScholarVault · Built in India for a global research ecosystem.</td></tr>
  </table></td></tr></table></body></html>`;
}

export async function sendWelcomeEmailOnce(input: { clerkId: string; email: string; firstName: string }) {
  const { clerkId, email, firstName } = input;
  const { data: profile } = await supabaseAdmin
    .from("user_profiles")
    .select("notification_preferences")
    .eq("clerk_id", clerkId)
    .maybeSingle();
  const preferences = (profile?.notification_preferences && typeof profile.notification_preferences === "object")
    ? profile.notification_preferences as Record<string, unknown> : {};
  if (preferences.welcome_email_sent_at) return { sent: false, alreadySent: true };

  const { data, error } = await resend.emails.send({
    from: "ScholarVault <notifications@scholarvault.in>",
    replyTo: "hello@scholarvault.in",
    to: [email],
    subject: `Welcome to ScholarVault, ${firstName} — your research workspace is ready`,
    html: welcomeHtml(firstName),
  },{idempotencyKey:"welcome/"+clerkId});
  if (error) throw new Error(error.message);

  const { error: markerError } = await supabaseAdmin
    .from("user_profiles")
    .update({ notification_preferences: { ...preferences, welcome_email_sent_at: new Date().toISOString() } })
    .eq("clerk_id", clerkId);
  if (markerError) console.error("[welcome-email] marker update failed", markerError.message);
  return { sent: true, alreadySent: false, id: data?.id };
}
