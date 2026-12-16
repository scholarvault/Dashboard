-- Invoices raised by an organizer against a payer (institution or author).
-- Additive only: no existing table is touched.
--
-- Applied to project ldoirjupetkmldibhygk on 2026-12-10 from the
-- scholarvault-next (Dashboard) workstream. Kept here for history.

create table if not exists public.conference_invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  conference_slug text,
  payer_name text not null,
  payer_email text,
  payer_address text,
  payer_gstin text,
  currency text not null default 'INR',
  line_items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  tax_rate numeric not null default 0,
  tax_amount numeric not null default 0,
  total numeric not null default 0,
  notes text,
  due_at timestamptz,
  status text not null default 'draft',
  issued_at timestamptz not null default now(),
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists conference_invoices_number_idx on public.conference_invoices (number);
create index if not exists conference_invoices_created_idx on public.conference_invoices (created_at desc);
