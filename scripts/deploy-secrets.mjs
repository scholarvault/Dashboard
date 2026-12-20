/**
 * Writes .env.deploy-secrets.json: only the settings the Worker reads, taken from .env.local, for
 *
 *   npx wrangler deploy --secrets-file .env.deploy-secrets.json
 *
 * .env.local also holds payment, email, AI and other keys this app never uses; they stay out.
 * The new file is git-ignored (.env*) and never printed. Prints only which names were found.
 * STAGE_HOSTS (optional) comes from the command line: node scripts/deploy-secrets.mjs user_abc,user_def
 */
import { readFileSync, writeFileSync } from "node:fs";

const NEEDED = [
  "CLERK_SECRET_KEY",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CLOUDFLARE_ACCOUNT_ID",
  "REALTIMEKIT_APP_ID",
  "CLOUDFLARE_API_TOKEN",
];

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
}

const out = {};
const missing = [];
for (const k of NEEDED) (env[k] ? (out[k] = env[k]) : missing.push(k));
// Optional: who runs the platform (Money, WhatsApp engine, AI usage). Without them nobody is admin.
// Ask AI and the conference audit (16 Dec 2026), payments, and email are added too when present.
for (const k of ["PLATFORM_ADMIN_EMAILS", "PLATFORM_ADMIN_IDS", "CONNECTOR_KEY", "SARVAM_API_KEY", "FIRECRAWL_API_KEY", "FEDERAL_OMNIWARE_API_KEY", "FEDERAL_OMNIWARE_SALT", "FEDERAL_OMNIWARE_MERCHANT_ID", "FEDERAL_OMNIWARE_ENVIRONMENT", "FEDERAL_OMNIWARE_PAYMENT_URL", "FEDERAL_OMNIWARE_STATUS_URL", "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_ENVIRONMENT", "DODO_WEBHOOK_KEY", "DODO_GOLD_MONTHLY_PRODUCT_ID", "DODO_GOLD_YEARLY_PRODUCT_ID", "DODO_GOLD_MONTHLY_USD_PRODUCT_ID", "DODO_GOLD_YEARLY_USD_PRODUCT_ID", "RESEND_API_KEY", "CONFERENCE_EMAIL_FROM", "CONFERENCE_EMAIL_REPLY_TO", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) if (env[k]) out[k] = env[k]; // VAPID: push alerts (worker/push.ts)
// Explicit Worker settings only. Never infer live mode or opt in from a legacy key.
for (const name of [
  "DODO_API_KEY", "DODO_MODE", "DODO_GIFT_DISCOUNT_CODE", "DODO_AI_PACKS_ENABLED", "DODO_GOLD_MONTHLY_ENABLED",
  "DODO_AI_150_INR", "DODO_AI_500_INR", "DODO_AI_1500_INR",
  "DODO_AI_150_USD", "DODO_AI_500_USD", "DODO_AI_1500_USD",
]) if (env[name]) out[name] = env[name];
const hosts = process.argv[2];
if (hosts) out.STAGE_HOSTS = hosts;

// JSON, so a "$" in a value is never read as a variable.
writeFileSync(".env.deploy-secrets.json", JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote .env.deploy-secrets.json with: ${Object.keys(out).join(", ")}`);
if (missing.length) {
  console.log(`Missing from .env.local: ${missing.join(", ")}`);
  process.exitCode = 1;
}
