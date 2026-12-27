-- Add metadata to the existing payment records; no financial rows are backfilled or deleted.
ALTER TABLE public.quickpay_links
  ADD COLUMN IF NOT EXISTS invoice_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS email_delivery jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.quickpay_transactions
  ADD COLUMN IF NOT EXISTS billing_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS bank_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS checkout_expires_at timestamptz;
ALTER TABLE public.conference_invoices
  ADD COLUMN IF NOT EXISTS quickpay_transaction_id uuid REFERENCES public.quickpay_transactions(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS conference_invoices_quickpay_transaction_unique
  ON public.conference_invoices(quickpay_transaction_id) WHERE quickpay_transaction_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.quickpay_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.quickpay_transactions(id) ON DELETE RESTRICT,
  invoice_id uuid UNIQUE REFERENCES public.conference_invoices(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('payment_receipt','tax_invoice')),
  receipt_number text NOT NULL UNIQUE,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object'),
  download_token text NOT NULL UNIQUE CHECK (download_token ~ '^[0-9a-f]{64}$'),
  token_expires_at timestamptz NOT NULL,
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','sending','sent','failed','delivered','bounced')),
  provider_message_id text UNIQUE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
ALTER TABLE public.quickpay_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.quickpay_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.quickpay_documents TO service_role;
CREATE INDEX IF NOT EXISTS quickpay_documents_delivery_retry_idx ON public.quickpay_documents(delivery_status,created_at)
  WHERE delivery_status IN ('pending','sending','failed');
CREATE UNIQUE INDEX IF NOT EXISTS quickpay_links_email_provider_unique ON public.quickpay_links((email_delivery->>'provider_message_id'))
  WHERE NULLIF(email_delivery->>'provider_message_id','') IS NOT NULL;
-- Both checkout and organizer use worker-side service-role access. An unrestricted public SELECT
-- previously exposed every saved link including recipient details; public code lookup remains separate.
DROP POLICY IF EXISTS "Enable public read on quickpay_links" ON public.quickpay_links;
REVOKE ALL ON TABLE public.quickpay_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.quickpay_transactions FROM PUBLIC, anon, authenticated;
