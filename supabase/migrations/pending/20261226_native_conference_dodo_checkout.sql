-- Review-only until an explicit deployment+database migration approval.
-- Native Dodo hosted-session attempts are separate from canonical paid rows.
-- Legacy e4a74365 webhook no longer races a pending row's unique checkout ID.
begin;
create table if not exists public.conference_native_checkout_attempts (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.conference_registrations(id) on delete cascade,
  product_id text not null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency = 'USD'),
  billing_currency text not null check (billing_currency in ('USD','MYR')),
  environment text not null check (environment in ('live_mode','test_mode')),
  idempotency_key text not null unique,
  provider_checkout_id text unique,
  checkout_url text,
  state text not null default 'reserved' check (state in ('reserved','open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (state='closed' or (state='reserved' and provider_checkout_id is null and checkout_url is null) or (state='open' and provider_checkout_id is not null and checkout_url is not null))
);
create unique index if not exists conference_native_checkout_one_active
  on public.conference_native_checkout_attempts(registration_id,environment) where state in ('reserved','open');
alter table public.conference_native_checkout_attempts enable row level security;
revoke all on public.conference_native_checkout_attempts from public, anon, authenticated;
grant select,insert,update on public.conference_native_checkout_attempts to service_role;

create or replace function public.reserve_native_conference_checkout(
  p_registration uuid,p_owner text,p_product text,p_amount numeric,p_billing_currency text,p_environment text,p_replace uuid default null
) returns jsonb
language plpgsql security invoker set search_path=''
as $$
declare
  r public.conference_registrations%rowtype;
  a public.conference_native_checkout_attempts%rowtype;
  next_id uuid;
begin
  if p_owner is null or p_owner='' or p_product is null or p_product='' or p_amount is null or p_amount<=0
    or p_billing_currency is null or p_billing_currency not in ('USD','MYR') or p_environment is null or p_environment not in ('live_mode','test_mode') then
    raise exception 'Invalid checkout details';
  end if;
  -- Serializes the initial and replacement reservations for one registration.
  select * into r from public.conference_registrations where id=p_registration for update;
  if not found or r.user_id is distinct from p_owner or r.currency is distinct from 'USD'
    or r.amount_due is distinct from p_amount or r.registration_status='cancelled'
    or r.payment_status in ('paid','waived','refunded','refund_pending')
    or (case when r.custom_answers->>'billing_currency'='MYR' then 'MYR' else 'USD' end) is distinct from p_billing_currency then
    raise exception 'Registration is not eligible for this checkout';
  end if;
  select * into a from public.conference_native_checkout_attempts
    where registration_id=p_registration and environment=p_environment and state in ('reserved','open')
    for update;
  if found then
    if p_replace is not null and a.id=p_replace and a.state='open' and a.provider_checkout_id is not null then
      -- Only the server calls this after provider GET proves the old session is terminal.
      update public.conference_native_checkout_attempts set state='closed',updated_at=now() where id=a.id;
    else
      -- A concurrent request may already have replaced the old attempt. Reuse it,
      -- never allocate another provider operation.
      if a.product_id is distinct from p_product or a.amount is distinct from p_amount
        or a.billing_currency is distinct from p_billing_currency then
        raise exception 'An existing checkout has different pricing';
      end if;
      return to_jsonb(a);
    end if;
  elsif p_replace is not null then
    raise exception 'Checkout replacement no longer matches';
  end if;
  next_id=gen_random_uuid();
  insert into public.conference_native_checkout_attempts
    (id,registration_id,product_id,amount,currency,billing_currency,environment,idempotency_key)
    values (next_id,p_registration,p_product,p_amount,'USD',p_billing_currency,p_environment,'sv-conf-native:'||next_id::text)
    returning * into a;
  return to_jsonb(a);
end;
$$;
revoke all on function public.reserve_native_conference_checkout(uuid,text,text,numeric,text,text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_native_conference_checkout(uuid,text,text,numeric,text,text,uuid) to service_role;

create or replace function public.finish_native_conference_checkout(
  p_attempt uuid,p_owner text,p_session text,p_url text
) returns jsonb
language plpgsql security invoker set search_path=''
as $$
declare
  a public.conference_native_checkout_attempts%rowtype;
  r public.conference_registrations%rowtype;
begin
  if p_session is null or p_session !~ '^cks_[A-Za-z0-9]{10,100}$'
    or p_url is null or p_url !~ '^https://(test\.)?checkout\.dodopayments\.com/' then
    raise exception 'Invalid checkout session';
  end if;
  -- Acquire registration lock first (same ordering as reserve).
  select * into a from public.conference_native_checkout_attempts where id=p_attempt;
  if not found then raise exception 'Checkout reservation not found'; end if;
  select * into r from public.conference_registrations where id=a.registration_id for update;
  if not found or r.user_id is distinct from p_owner then raise exception 'Checkout owner mismatch'; end if;
  select * into a from public.conference_native_checkout_attempts where id=p_attempt for update;
  if not found or a.state='closed' then raise exception 'Checkout reservation closed'; end if;
  if (a.environment='live_mode' and p_url !~ '^https://checkout\.dodopayments\.com/session/') or (a.environment='test_mode' and p_url !~ '^https://test\.checkout\.dodopayments\.com/session/') then raise exception 'Checkout environment mismatch'; end if;
  if a.state='open' then
    if a.provider_checkout_id is distinct from p_session or a.checkout_url is distinct from p_url then raise exception 'Checkout session mismatch'; end if;
    return to_jsonb(a);
  end if;
  if r.registration_status='cancelled' or r.payment_status in ('paid','waived','refunded','refund_pending') then raise exception 'Registration no longer payable'; end if;
  update public.conference_native_checkout_attempts
    set provider_checkout_id=p_session,checkout_url=p_url,state='open',updated_at=now()
    where id=a.id returning * into a;
  update public.conference_registrations set payment_status='awaiting_payment',updated_at=now()
    where id=r.id and payment_status is distinct from 'awaiting_payment';
  return to_jsonb(a);
end;
$$;
revoke all on function public.finish_native_conference_checkout(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_native_conference_checkout(uuid,text,text,text) to service_role;
commit;
