-- Proforma vs Tax Invoice, plus the institutional fields a university asks for.
-- Additive only: no existing column is changed or dropped.
--
-- Applied to project ldoirjupetkmldibhygk on 2026-12-10 from the
-- scholarvault-next (Dashboard) workstream. Kept here for history.

alter table public.conference_invoices
  add column if not exists document_type text not null default 'tax_invoice',
  add column if not exists valid_until timestamptz,
  add column if not exists contact_person text,
  add column if not exists payer_phone text;
