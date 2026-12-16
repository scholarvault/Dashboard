-- Invoice compliance: supplier identity, place of supply, tax split, terms,
-- bank details and a separate proforma series. Additive only.
--
-- Applied to project ldoirjupetkmldibhygk on 2026-12-10 from the
-- scholarvault-next (Dashboard) workstream. Kept here for history.

create table if not exists public.conference_invoice_settings (
  id uuid primary key default gen_random_uuid(),
  conference_slug text unique,
  supplier_name text not null default 'ScholarVault',
  supplier_address text,
  supplier_gstin text,
  supplier_state text,
  supplier_state_code text,
  supplier_pan text,
  supplier_cin text,
  supplier_email text,
  supplier_phone text,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  bank_ifsc text,
  bank_upi text,
  default_sac text default '998596',
  default_tax_rate numeric default 18,
  terms text,
  refund_policy text,
  jurisdiction text,
  invoice_prefix text default 'INV',
  proforma_prefix text default 'PI',
  is_export boolean not null default false,
  lut_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conference_invoices
  add column if not exists place_of_supply text,
  add column if not exists place_of_supply_code text,
  add column if not exists sac_code text,
  add column if not exists reverse_charge boolean not null default false,
  add column if not exists tax_mode text not null default 'none',
  add column if not exists cgst_amount numeric not null default 0,
  add column if not exists sgst_amount numeric not null default 0,
  add column if not exists igst_amount numeric not null default 0,
  add column if not exists supplier_snapshot jsonb,
  add column if not exists bank_snapshot jsonb,
  add column if not exists terms text,
  add column if not exists refund_policy text,
  add column if not exists jurisdiction text,
  add column if not exists is_export boolean not null default false,
  add column if not exists lut_number text;
