-- Signature on the invoice: an uploaded signature image and the name printed
-- under the line. Additive only.
--
-- Applied to project ldoirjupetkmldibhygk on 2026-12-10 from the
-- scholarvault-next (Dashboard) workstream. Kept here for history.

alter table public.conference_invoice_settings
  add column if not exists signature_data_url text,
  add column if not exists signatory_name text;

alter table public.conference_invoices
  add column if not exists signature_snapshot text,
  add column if not exists signatory_name text;
