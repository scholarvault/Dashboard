-- Pending review. Do not apply to shared production until migration and isolated tests are approved.
begin;
-- Keep legacy payment_attempts and its existing receiver unchanged. The old webhook broadly marks
-- all "initiated" rows for a user completed, so these new rows have the distinct status "tracked_v2".
create table if not exists public.billing_checkout_attempts (
  id uuid primary key references public.payment_attempts(id) on delete cascade,
  user_id text not null,
  email text not null,
  product_id text not null,
  product text not null,
  checkout_group text not null,
  amount_minor integer not null check(amount_minor >= 0),
  currency text not null check(currency in ('INR','USD')),
  environment text not null check(environment in ('test','live')),
  origin text not null,
  idempotency_key text not null,
  checkout_session_id text,
  provider_payment_id text,
  checkout_status text not null default 'initiated' check(checkout_status in ('initiated','checkout_open','processing','abandoned','failed','paid','recovered')),
  creation_failed boolean not null default false,
  notified_at timestamptz,
  suppressed_at timestamptz,
  email_state text not null default 'pending' check(email_state in ('pending','sending','sent','skipped','failed')),
  email_attempts integer not null default 0,
  email_lease_at timestamptz,
  email_provider_id text,
  next_check_at timestamptz not null default now() + interval '1 hour',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  unique(environment,idempotency_key),
  unique(environment,checkout_session_id),
  unique(environment,provider_payment_id)
);
alter table public.billing_checkout_attempts enable row level security;
revoke all on public.billing_checkout_attempts from public, anon, authenticated;
grant select,insert,update on public.billing_checkout_attempts to service_role;
create index if not exists billing_checkout_due_idx on public.billing_checkout_attempts(environment,next_check_at)
  where checkout_status not in ('paid','recovered') and checkout_session_id is not null;
create index if not exists billing_checkout_group_idx on public.billing_checkout_attempts(user_id,checkout_group,created_at desc);
create or replace function public.begin_billing_checkout_attempt(
  p_user text,p_email text,p_product_id text,p_product text,p_group text,p_amount integer,p_currency text,p_environment text,p_origin text,p_key text,p_plan text
) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_environment || ':' || p_key,0));
  select id into v_id from public.billing_checkout_attempts where environment=p_environment and idempotency_key=p_key;
  if v_id is not null then return v_id; end if;
  insert into public.payment_attempts(user_id,email,plan_clicked,status) values(p_user,p_email,p_plan,'tracked_v2') returning id into v_id;
  insert into public.billing_checkout_attempts(id,user_id,email,product_id,product,checkout_group,amount_minor,currency,environment,origin,idempotency_key)
    values(v_id,p_user,p_email,p_product_id,p_product,p_group,p_amount,p_currency,p_environment,p_origin,p_key);
  return v_id;
end; $$;

-- Provider status advances only, never lets a late unsuccessful event overwrite paid/recovered.
-- The record is telemetry only: Gold/AI entitlement receivers retain sole ownership of fulfillment.
create or replace function public.observe_billing_checkout(
  p_id uuid,p_environment text,p_state text,p_payment text,p_next timestamptz
) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_checkout_attempts%rowtype; v_state text;
begin
  select * into a from public.billing_checkout_attempts where id=p_id and environment=p_environment;
  if not found then return null; end if;
  -- Same group lock as notice creation, before row locks, so sibling attempts settle atomically.
  perform pg_advisory_xact_lock(hashtextextended(a.user_id || ':' || a.environment || ':' || a.checkout_group,0));
  select * into a from public.billing_checkout_attempts where id=p_id and environment=p_environment for update;
  if not found then return null; end if;
  if p_state not in ('checkout_open','processing','abandoned','failed','paid') then raise exception 'Unsupported checkout observation'; end if;
  if a.checkout_status in ('paid','recovered') then return a.checkout_status; end if;
  if p_payment is not null and a.provider_payment_id is not null and p_payment<>a.provider_payment_id then
    -- A hosted checkout might retry an earlier failed payment. A successful provider observation
    -- can supersede that failed reference, but not an already-confirmed successful payment.
    if p_state<>'paid' and a.checkout_status not in ('failed','abandoned') then return a.checkout_status; end if;
  end if;
  v_state := case when p_state='paid' and (a.checkout_status in ('failed','abandoned') or a.notified_at is not null
    or exists(select 1 from public.billing_checkout_attempts b where b.user_id=a.user_id and b.environment=a.environment and b.checkout_group=a.checkout_group
      and b.id<>a.id and b.created_at<=a.created_at and b.notified_at>now()-interval '1 day')) then 'recovered' else p_state end;
  update public.billing_checkout_attempts set checkout_status=v_state,provider_payment_id=coalesce(p_payment,provider_payment_id),
    next_check_at=p_next,updated_at=now(),paid_at=case when p_state='paid' then now() else paid_at end,
    email_state=case when p_state='paid' and email_state<>'sent' then 'skipped' else email_state end
  where id=p_id;
  if p_state='paid' then
    update public.payment_attempts set status='completed' where id=p_id and status='tracked_v2';
    -- A customer returning through the authenticated app may pay in a *new* hosted checkout.
    -- Suppress earlier sibling attempts, while preserving their actual unpaid states and payment history.
    update public.billing_checkout_attempts b set suppressed_at=coalesce(b.suppressed_at,now()),
      email_state=case when b.email_state='sent' then 'sent' else 'skipped' end
    where b.user_id=a.user_id and b.environment=a.environment and b.checkout_group=a.checkout_group
      and b.id<>a.id and b.created_at<=a.created_at and b.checkout_status not in ('paid','recovered');
    update public.conference_notifications n set read_at=coalesce(n.read_at,now()), expires_at=now()
      where exists(select 1 from public.billing_checkout_attempts b
        where b.user_id=a.user_id and b.environment=a.environment and b.checkout_group=a.checkout_group
          and (b.id=a.id or (b.created_at<=a.created_at and b.suppressed_at is not null))
          and n.dedupe_key in ('checkout-recovery:customer:' || b.id::text,'checkout-recovery:admin:' || b.id::text || ':' || n.user_id));
  end if;
  return v_state;
end; $$;

-- Atomically issue the in-app notices once, to the customer and only configured, verified platform admins.
-- A newer attempt or an already-reminded attempt in the same product group within one day suppresses repeats.
create or replace function public.notify_billing_checkout(
  p_id uuid,p_admins text[],p_customer_allowed boolean,p_email_allowed boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.billing_checkout_attempts%rowtype; v_admin text; v_customer_title text; v_customer_body text;
begin
  select * into a from public.billing_checkout_attempts where id=p_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(a.user_id || ':' || a.environment || ':' || a.checkout_group,0));
  select * into a from public.billing_checkout_attempts where id=p_id for update;
  if a.environment<>'live' or a.origin<>'https://app.scholarvault.in' or a.checkout_status not in ('failed','abandoned') or a.checkout_session_id is null or a.creation_failed
    or a.suppressed_at is not null or a.created_at > now()-interval '1 hour' or a.notified_at is not null then return false; end if;
  if exists(select 1 from public.billing_checkout_attempts b where b.environment=a.environment and b.user_id=a.user_id and b.checkout_group=a.checkout_group
    and b.id<>a.id and ((b.created_at>a.created_at and b.checkout_session_id is not null) or b.notified_at>now()-interval '1 day' or b.paid_at>a.created_at)) then
    update public.billing_checkout_attempts set suppressed_at=now(),email_state='skipped' where id=a.id;
    return false;
  end if;
  v_customer_title := 'Complete your ' || a.product || ' checkout';
  v_customer_body := case when a.checkout_status='failed' then 'Your payment was not completed. You can review your plan and try again whenever you are ready.'
    else 'You started checkout but did not complete it. You can continue whenever you are ready.' end;
  if p_customer_allowed then
    insert into public.conference_notifications(user_id,notification_type,title,body,action_url,action_label,audience,severity,dedupe_key,created_by)
      values(a.user_id,'billing_checkout_recovery',v_customer_title,v_customer_body,'/research/plan','Continue checkout','user','info','checkout-recovery:customer:'||a.id::text,'billing');
  end if;
  for v_admin in select distinct x from unnest(coalesce(p_admins,array[]::text[])) x where x<>'' loop
    insert into public.conference_notifications(user_id,notification_type,title,body,action_url,action_label,audience,severity,dedupe_key,created_by)
      values(v_admin,'organizer_billing_checkout','Checkout not completed',a.email || ' • ' || a.product || ' • ' || a.currency || ' ' || (a.amount_minor::numeric/100)::text,
        '/organize/money?tab=checkouts&attempt='||a.id::text,'View payment attempt','user','info','checkout-recovery:admin:'||a.id::text||':'||v_admin,'billing');
  end loop;
  update public.billing_checkout_attempts set notified_at=now(), email_state=case when p_customer_allowed and p_email_allowed then 'pending' else 'skipped' end where id=a.id;
  return true;
end; $$;

-- A row-level lease plus a stable Resend idempotency key covers concurrent/retried deliveries.
create or replace function public.claim_billing_checkout_email(p_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.billing_checkout_attempts a set email_state='sending',email_lease_at=now(),email_attempts=email_attempts+1
  where id=p_id and checkout_status in ('failed','abandoned') and notified_at is not null and notified_at>now()-interval '20 hours'
    and suppressed_at is null and email_attempts<5 and
    (email_state='pending' or (email_state in ('sending','failed') and email_lease_at<now()-interval '20 minutes'))
    and a.environment='live' and a.origin='https://app.scholarvault.in'
    and not exists(select 1 from public.billing_checkout_attempts b where b.user_id=a.user_id and b.environment=a.environment and b.checkout_group=a.checkout_group
      and b.id<>a.id and ((b.created_at>a.created_at and b.checkout_session_id is not null) or b.paid_at>a.created_at))
    and exists(select 1 from public.user_profiles p where p.clerk_id=a.user_id and lower(p.email)=lower(a.email)
      and p.notification_preferences->'email'='true'::jsonb
      and coalesce(p.notification_preferences->'marketing','null'::jsonb)<>'false'::jsonb
      and coalesce(p.notification_preferences->'checkout_recovery','null'::jsonb)<>'false'::jsonb
      and (p.notification_preferences->'checkout_recovery'='true'::jsonb or p.notification_preferences->'marketing'='true'::jsonb));
  return found;
end; $$;

revoke execute on function public.begin_billing_checkout_attempt(text,text,text,text,text,integer,text,text,text,text,text) from public,anon,authenticated;
revoke execute on function public.observe_billing_checkout(uuid,text,text,text,timestamptz) from public,anon,authenticated;
revoke execute on function public.notify_billing_checkout(uuid,text[],boolean,boolean) from public,anon,authenticated;
revoke execute on function public.claim_billing_checkout_email(uuid) from public,anon,authenticated;
grant execute on function public.begin_billing_checkout_attempt(text,text,text,text,text,integer,text,text,text,text,text) to service_role;
grant execute on function public.observe_billing_checkout(uuid,text,text,text,timestamptz) to service_role;
grant execute on function public.notify_billing_checkout(uuid,text[],boolean,boolean) to service_role;
grant execute on function public.claim_billing_checkout_email(uuid) to service_role;
-- Preference updates are explicitly authenticated by the API and merge only the one key.
create or replace function public.set_billing_checkout_recovery_preference(p_user text,p_enabled boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.user_profiles set notification_preferences=coalesce(notification_preferences,'{}'::jsonb)||jsonb_build_object('checkout_recovery',p_enabled) where clerk_id=p_user;
  return found;
end; $$;
revoke execute on function public.set_billing_checkout_recovery_preference(text,boolean) from public,anon,authenticated;
grant execute on function public.set_billing_checkout_recovery_preference(text,boolean) to service_role;
-- Historical attempt rows remain distinct. No guesses about amount, currency, abandonment or fulfillment.
-- A database anti-join includes all history, not just rows missing from the current first-page list.
create or replace function public.list_legacy_billing_checkout_attempts()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'count',(select count(*) from public.payment_attempts p where not exists(select 1 from public.billing_checkout_attempts b where b.id=p.id)),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'email',p.email,'product',p.plan_clicked,'status',p.status,'createdAt',p.created_at)
      order by p.created_at desc nulls last,p.id) from (
        select a.id,a.email,a.plan_clicked,a.status,a.created_at from public.payment_attempts a
        where not exists(select 1 from public.billing_checkout_attempts b where b.id=a.id)
        order by a.created_at desc nulls last,a.id limit 100
      ) p),'[]'::jsonb)
  );
$$;
revoke execute on function public.list_legacy_billing_checkout_attempts() from public,anon,authenticated;
grant execute on function public.list_legacy_billing_checkout_attempts() to service_role;
commit;
