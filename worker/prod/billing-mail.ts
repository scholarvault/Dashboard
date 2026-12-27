// Adapted from scholarvault-v2 3d309c4. Called only after raw-body signature verification.

import { resend } from './src/lib/resend';

export async function sendGoldConfirmationEmail(email: string, firstName: string, plan: string, amount: number) {
  const isYearly = plan === 'gold_yearly';
  const planDisplay = isYearly ? "ScholarVault Gold (Annual)" : "ScholarVault Gold (Monthly)";
  const cycleText = isYearly ? "Next billing date: 1 year from today." : "Next billing date: 1 month from today.";

  const html = `
    <div style="font-family: serif; color: #1a1a1a; padding: 40px; max-width: 600px; margin: auto; border: 1px solid #e5e7eb; border-radius: 24px; background-color: #ffffff;">
        <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="font-style: italic; font-weight: 900; font-size: 28px; margin: 0;">Scholar<span style="color: #bf8f3a;">Vault</span></h1>
            <div style="font-family: sans-serif; font-size: 10px; font-weight: bold; letter-spacing: 2px; color: #666; text-transform: uppercase; margin-top: 5px;">Academic Security Grid</div>
        </div>
        
        <div style="background-color: #fcf9f2; border: 1px solid #bf8f3a33; border-radius: 20px; padding: 30px; text-align: center; margin-bottom: 30px;">
            <div style="display: inline-block; width: 60px; height: 60px; background-color: #bf8f3a; border-radius: 50%; margin-bottom: 20px;">
                <div style="color: white; font-size: 30px; line-height: 60px; text-align: center;">✓</div>
            </div>
            <h2 style="font-family: sans-serif; font-size: 22px; font-weight: bold; margin: 0 0 10px 0;">Purchase Confirmed</h2>
            <p style="font-family: sans-serif; font-size: 16px; color: #666; margin: 0;">Welcome to the <strong>Gold Tier</strong>, ${firstName || 'Researcher'}.</p>
        </div>

        <div style="font-family: sans-serif; padding: 0 10px;">
            <h3 style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: #999; margin-bottom: 15px;">Order Details</h3>
            <table style="width: 100%; border-collapse: collapse;">
                <tr>
                    <td style="padding: 10px 0; border-bottom: 1px solid #eee; color: #666; font-size: 14px;">Plan Selected</td>
                    <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: bold; font-size: 14px;">${planDisplay}</td>
                </tr>
                <tr>
                    <td style="padding: 10px 0; border-bottom: 1px solid #eee; color: #666; font-size: 14px;">Total Amount Paid</td>
                    <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: bold; font-size: 14px;">₹${amount}</td>
                </tr>
                <tr>
                    <td style="padding: 10px 0; color: #666; font-size: 14px;">Status</td>
                    <td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 14px; color: #1a7a4a;">ACTIVE</td>
                </tr>
            </table>
        </div>

        <div style="margin-top: 30px; padding: 20px; background-color: #f9f9f9; border-radius: 12px; font-family: sans-serif; font-size: 13px; color: #666;">
            <strong>Next Steps:</strong>
            <ul style="margin: 10px 0; padding-left: 20px;">
                <li>Unlimited Forensic Audits activated.</li>
                <li>Unlimited Research Vault saves enabled.</li>
                <li>High-Fidelity PDF Exporting unlocked.</li>
            </ul>
            <p style="font-size: 11px; font-style: italic; margin-top: 15px;">${cycleText}</p>
        </div>

        <hr style="border: 0; border-top: 1px solid #eee; margin: 40px 0;" />
        <p style="font-family: sans-serif; font-size: 11px; color: #aaa; text-align: center; line-height: 1.6;">
            ScholarVault | Advanced Forensic Scholarly Analysis<br/>
            You are receiving this because you upgraded your account. 
        </p>
    </div>
  `;

  return resend.emails.send({
    from: 'ScholarVault <notifications@scholarvault.in>',
    replyTo: 'hello@scholarvault.in',
    to: [email],
    subject: `ScholarVault Gold | Purchase Confirmed!`,
    html: html,
  });
}

// ─── Guest Gold Purchase Email ────────────────────────────────────────────────
// Sent when someone buys Gold from a conference page WITHOUT a ScholarVault
// account. Delivers their Member Code so they can apply the 15% discount.
export async function sendGuestGoldEmail(
  email: string,
  name: string,
  memberCode: string,
  amount: number,
  source: string
) {
  const sourceLabel =
    source === 'conference_icahcr' ? 'ICAHCR 2026 Conference' :
    source === 'conference_icaes'  ? 'ICAES 2026 Conference'  :
    'ScholarVault';

  const html = `
    <div style="font-family: serif; color: #1a1a1a; padding: 40px; max-width: 600px; margin: auto; border: 1px solid #e5e7eb; border-radius: 24px; background-color: #ffffff;">

      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="font-style: italic; font-weight: 900; font-size: 28px; margin: 0;">
          Scholar<span style="color: #bf8f3a;">Vault</span>
        </h1>
        <div style="font-family: sans-serif; font-size: 10px; font-weight: bold; letter-spacing: 2px; color: #666; text-transform: uppercase; margin-top: 5px;">
          Academic Security Grid
        </div>
      </div>

      <div style="background-color: #fcf9f2; border: 1px solid #bf8f3a33; border-radius: 20px; padding: 30px; text-align: center; margin-bottom: 30px;">
        <div style="display: inline-block; width: 60px; height: 60px; background-color: #bf8f3a; border-radius: 50%; margin-bottom: 20px;">
          <div style="color: white; font-size: 30px; line-height: 60px; text-align: center;">✓</div>
        </div>
        <h2 style="font-family: sans-serif; font-size: 22px; font-weight: bold; margin: 0 0 10px 0;">
          Gold Membership Confirmed
        </h2>
        <p style="font-family: sans-serif; font-size: 15px; color: #666; margin: 0;">
          Welcome, ${name || 'Researcher'}. Your Gold membership is now active.
        </p>
      </div>

      <div style="background-color: #0d0d0d; border: 2px solid #bf8f3a; border-radius: 16px; padding: 28px; text-align: center; margin-bottom: 30px;">
        <p style="font-family: sans-serif; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #bf8f3a; margin: 0 0 12px 0;">
          Your Gold Member ID
        </p>
        <div style="font-family: 'Courier New', monospace; font-size: 26px; font-weight: bold; color: #ffffff; letter-spacing: 4px;">
          ${memberCode}
        </div>
        <p style="font-family: sans-serif; font-size: 12px; color: #888; margin: 14px 0 0 0;">
          Use this ID on the ${sourceLabel} registration page<br/>to unlock your 15% delegate discount instantly.
        </p>
      </div>

      <div style="font-family: sans-serif; padding: 0 10px; margin-bottom: 24px;">
        <h3 style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: #999; margin-bottom: 15px;">Order Details</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 10px 0; border-bottom: 1px solid #eee; color: #666; font-size: 14px;">Plan</td>
            <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: bold; font-size: 14px;">ScholarVault Gold (Monthly)</td>
          </tr>
          <tr>
            <td style="padding: 10px 0; border-bottom: 1px solid #eee; color: #666; font-size: 14px;">Amount Paid</td>
            <td style="padding: 10px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: bold; font-size: 14px;">₹${amount}</td>
          </tr>
          <tr>
            <td style="padding: 10px 0; color: #666; font-size: 14px;">Status</td>
            <td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 14px; color: #1a7a4a;">ACTIVE</td>
          </tr>
        </table>
      </div>

      <div style="margin-bottom: 24px; padding: 20px; background-color: #f9f9f9; border-radius: 12px; font-family: sans-serif; font-size: 13px; color: #555;">
        <strong>How to use your Member ID:</strong>
        <ol style="margin: 10px 0; padding-left: 20px; line-height: 1.8;">
          <li>Go back to the conference registration page.</li>
          <li>Scroll to the <strong>ScholarVault Gold Member?</strong> section.</li>
          <li>Enter your Member ID: <strong>${memberCode}</strong></li>
          <li>Click <strong>Verify &amp; Apply</strong> — your 15% discount applies instantly.</li>
        </ol>
        <p style="margin-top: 14px; font-size: 12px; color: #888;">
          Want full Gold benefits? Create your free ScholarVault account at
          <a href="https://app.scholarvault.in" style="color: #bf8f3a;">app.scholarvault.in</a>
          using this same email address — your membership will be linked automatically.
        </p>
      </div>

      <hr style="border: 0; border-top: 1px solid #eee; margin: 30px 0;" />
      <p style="font-family: sans-serif; font-size: 11px; color: #aaa; text-align: center; line-height: 1.6;">
        ScholarVault | Academic Security Grid<br/>
        Questions? Reply to this email or write to
        <a href="mailto:hello@scholarvault.in" style="color: #bf8f3a;">hello@scholarvault.in</a>
      </p>

    </div>
  `;

  return resend.emails.send({
    from: 'ScholarVault <notifications@scholarvault.in>',
    replyTo: 'hello@scholarvault.in',
    to: [email],
    subject: `Your ScholarVault Gold Member ID: ${memberCode}`,
    html: html,
  });
}
