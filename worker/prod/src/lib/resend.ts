// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { Resend } from '../../shim/resend';

export const resend = new Resend(process.env.RESEND_API_KEY);
