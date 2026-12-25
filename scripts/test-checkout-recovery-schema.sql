-- Disposable LOCAL PostgreSQL only.
-- createdb scholarvault_checkout_recovery_test
-- psql -X -v ON_ERROR_STOP=1 -d scholarvault_checkout_recovery_test -f scripts/test-checkout-recovery-schema.sql
-- Never run this against a shared/connected Supabase database.
\set ON_ERROR_STOP on
do $$
begin
  if current_database() <> 'scholarvault_checkout_recovery_test' or to_regclass('public.user_profiles') is not null then
    raise exception 'Refusing to run checkout fixtures except on a fresh, named test database';
  end if;
end; $$;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end; $$;
create table public.user_profiles(clerk_id text primary key,email text,notification_preferences jsonb);
create table public.payment_attempts(
  id uuid default gen_random_uuid() primary key,user_id text references public.user_profiles(clerk_id),
  email text,plan_clicked text not null,status text not null default 'initiated',created_at timestamptz default now()
);
create table public.conference_notifications(
  id uuid default gen_random_uuid() primary key,user_id text not null,conference_edition_id uuid,
  notification_type text not null,title text not null,body text,action_url text,read_at timestamptz,
  created_at timestamptz default now(),audience text not null default 'user',severity text not null default 'info',
  action_label text,expires_at timestamptz,dedupe_key text,created_by text
);
grant select,insert,update on public.user_profiles,public.payment_attempts,public.conference_notifications to service_role;
\ir ../supabase/migrations/pending/20261225_billing_checkout_recovery.sql

insert into public.user_profiles values ('fixture_user','buyer@example.invalid','{"email":true,"marketing":true}'),('fixture_admin','admin@example.invalid','{}');
insert into public.payment_attempts(user_id,email,plan_clicked,status) values('fixture_user','buyer@example.invalid','legacy_gold','initiated');
do $$
declare a uuid; b uuid; c uuid; d uuid; e uuid; n integer; history jsonb; state text;
begin
  a:=public.begin_billing_checkout_attempt('fixture_user','buyer@example.invalid','test_product','Gold monthly','gold',59900,'INR','live','https://app.scholarvault.in','same-key','gold_monthly');
  b:=public.begin_billing_checkout_attempt('fixture_user','buyer@example.invalid','test_product','Gold monthly','gold',59900,'INR','live','https://app.scholarvault.in','same-key','gold_monthly');
  if a<>b then raise exception 'Attempt deduplication failed'; end if;
  history:=public.list_legacy_billing_checkout_attempts();
  if history->>'count'<>'1' or history->'items'->0->>'product'<>'legacy_gold' then raise exception 'Legacy anti-join failed'; end if;
  update public.billing_checkout_attempts set checkout_session_id='fixture-session',created_at=now()-interval '61 minutes' where id=a;
  state:=public.observe_billing_checkout(a,'live','processing','fixture-payment',now());
  if state<>'processing' or public.notify_billing_checkout(a,array['fixture_admin'],true,true) then raise exception 'Processing attempt sent a notice'; end if;
  state:=public.observe_billing_checkout(a,'live','failed','fixture-payment',now());
  if not public.notify_billing_checkout(a,array['fixture_admin','fixture_admin'],true,true) then raise exception 'Confirmed failed checkout missing notices'; end if;
  if public.notify_billing_checkout(a,array['fixture_admin'],true,true) then raise exception 'Duplicate notices'; end if;
  select count(*) into n from public.conference_notifications;
  if n<>2 then raise exception 'Expected one customer and one distinct platform admin notice'; end if;
  perform public.set_billing_checkout_recovery_preference('fixture_user',false);
  if public.claim_billing_checkout_email(a) then raise exception 'Opted out customer claimed'; end if;
  perform public.set_billing_checkout_recovery_preference('fixture_user',true);
  if not public.claim_billing_checkout_email(a) then raise exception 'Expected email lease'; end if;
  if public.claim_billing_checkout_email(a) then raise exception 'Duplicate email lease'; end if;
  state:=public.observe_billing_checkout(a,'live','paid','fixture-payment',now());
  if state<>'recovered' then raise exception 'Recovered classification failed'; end if;
  if public.observe_billing_checkout(a,'live','failed','fixture-payment',now())<>'recovered' then raise exception 'Paid status regressed'; end if;
  if public.claim_billing_checkout_email(a) then raise exception 'Paid checkout email claimed'; end if;
  select count(*) into n from public.conference_notifications where expires_at is not null and read_at is not null;
  if n<>2 then raise exception 'Recovered notices did not close'; end if;
  if exists(select 1 from public.payment_attempts where id=a and status<>'completed') then raise exception 'Linked legacy status did not update'; end if;
  -- A preview user can be tracked even in live-payment mode, but the database refuses real notices.
  c:=public.begin_billing_checkout_attempt('fixture_user','buyer@example.invalid','other_product','Starter AI credits','pack:starter',9900,'INR','live','https://preview.app.scholarvault.in','preview-key','starter');
  update public.billing_checkout_attempts set checkout_session_id='preview-session',created_at=now()-interval '61 minutes' where id=c;
  perform public.observe_billing_checkout(c,'live','abandoned',null,now());
  if public.notify_billing_checkout(c,array['fixture_admin'],true,true) then raise exception 'Preview sent actual notification'; end if;
  -- Recovery via fresh authenticated checkout: close older notice but preserve the older unpaid history.
  d:=public.begin_billing_checkout_attempt('fixture_user','buyer@example.invalid','pack_research','Research AI credits','pack:research',24900,'INR','live','https://app.scholarvault.in','older-key','research');
  update public.billing_checkout_attempts set checkout_session_id='old-session',created_at=now()-interval '61 minutes' where id=d;
  perform public.observe_billing_checkout(d,'live','abandoned',null,now());
  if not public.notify_billing_checkout(d,array['fixture_admin'],true,true) then raise exception 'Old checkout reminder missing'; end if;
  e:=public.begin_billing_checkout_attempt('fixture_user','buyer@example.invalid','pack_research','Research AI credits','pack:research',24900,'INR','live','https://app.scholarvault.in','newer-key','research');
  if public.observe_billing_checkout(e,'live','paid','fresh-payment',now())<>'recovered' then raise exception 'Fresh checkout not recovered'; end if;
  if exists(select 1 from public.billing_checkout_attempts where id=d and (checkout_status<>'abandoned' or suppressed_at is null)) then raise exception 'Historical unpaid state overwritten or not suppressed'; end if;
  if public.claim_billing_checkout_email(d) then raise exception 'Email claimed after a fresh successful payment'; end if;
  if exists(select 1 from public.conference_notifications where dedupe_key in ('checkout-recovery:customer:'||d::text,'checkout-recovery:admin:'||d::text||':fixture_admin') and expires_at is null) then raise exception 'Previous checkout reminders still visible'; end if;
  if has_table_privilege('anon','public.billing_checkout_attempts','SELECT') or has_table_privilege('authenticated','public.billing_checkout_attempts','SELECT')
    or has_function_privilege('authenticated','public.list_legacy_billing_checkout_attempts()','EXECUTE') then raise exception 'Private checkout records exposed'; end if;
  raise notice 'Checkout SQL fixture passed: tracking, legacy segregation, states, consent, deduplication, recovery and preview gate';
end; $$;
