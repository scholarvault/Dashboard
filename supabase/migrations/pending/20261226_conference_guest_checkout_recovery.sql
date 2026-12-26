-- Additive, service-role only; rollout flags must remain off until production
-- provider reconciliation and the company-only pilot pass. No historical backfill.
begin;
create table if not exists public.conference_guest_checkout_recovery (
 registration_id uuid primary key references public.conference_registrations(id) on delete cascade,
 origin text not null check(origin='https://app.scholarvault.in'),
 email text not null,
 created_at timestamptz not null default now(),
 next_check_at timestamptz not null default now()+interval '1 hour',
 consented_at timestamptz,
 verified_submission_session_id uuid,
 revoked_at timestamptz,
 attempt_id uuid,
 notified_at timestamptz,
 email_state text not null default 'none' check(email_state in ('none','pending','sending','sent','failed','skipped')),
 finished boolean not null default false
);
alter table public.conference_guest_checkout_recovery enable row level security;
revoke all on public.conference_guest_checkout_recovery from public,anon,authenticated;
grant select,insert,update on public.conference_guest_checkout_recovery to service_role;
create index if not exists conference_guest_recovery_due on public.conference_guest_checkout_recovery(next_check_at) where not finished;

-- A linked, verified abstract with its exact currently authorized guest session
-- is proof of the registered email. A registration cookie alone is not.
create or replace function public.sv_guest_recovery_consent_verified(p_registration uuid,p_submission_session uuid)
returns boolean language sql security invoker set search_path='' as $$
 select exists(
  select 1 from public.conference_registrations r
  join public.conference_submissions s on s.id=r.submission_id and s.conference_edition_id=r.conference_edition_id
  join public.conference_guest_authors a on a.id=s.guest_author_id
  join public.conference_guest_sessions v on v.submission_id=s.id and v.id=p_submission_session
  where r.id=p_registration and s.email_verification_status='verified'
    and s.decision_status='accepted' and a.email_verified_at is not null
    and v.revoked_at is null and v.expires_at>now()
    and lower(a.email)=lower(r.attendee_snapshot->>'email')
    and lower(s.custom_answers->>'author_email')=lower(r.attendee_snapshot->>'email')
    and not exists(select 1 from public.user_profiles p where p.clerk_id=a.claimed_user_id and
       (p.notification_preferences->'email'='false'::jsonb or p.notification_preferences->'marketing'='false'::jsonb
        or p.notification_preferences->'checkout_recovery'='false'::jsonb))
 );
$$;

-- Never accept a client-declared origin or email. The Worker passes its own
-- exact host and the hash of the existing registration session cookie.
create or replace function public.sv_guest_recovery_track(
 p_edition uuid,p_registration uuid,p_session_hash text,p_intent text,p_submission_session uuid,p_origin text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.conference_registrations%rowtype; e text;
begin
 if p_origin is distinct from 'https://app.scholarvault.in' or p_intent not in ('track','opt_in','opt_out') then return false; end if;
 select * into r from public.conference_registrations where id=p_registration and conference_edition_id=p_edition for update;
 if not found or r.user_id is distinct from 'guest_'||r.registration_number or r.custom_answers->>'source' is distinct from 'native_guest'
  or r.currency<>'USD' or not exists(select 1 from public.conference_native_guest_requests q
    where q.edition_id=p_edition and q.flow='registration' and q.record_id=r.id and q.reference=r.registration_number
      and q.state='ready' and q.email_session_hash=p_session_hash and q.email_session_expires_at>now())
 then return false; end if;
 e:=lower(trim(coalesce(r.attendee_snapshot->>'email','')));
 if e='' or length(e)>254 then return false; end if;
 if p_intent='opt_out' then
  update public.conference_guest_checkout_recovery set revoked_at=now(),email_state=case when email_state='pending' then 'skipped' else email_state end
    where registration_id=r.id and email=e;
  return true;
 end if;
 if r.payment_status<>'awaiting_payment' or r.registration_status<>'pending' or r.amount_due<=0
  or coalesce(r.custom_answers->>'transfer_status','')<>'' then return false; end if;
 if p_intent='opt_in' and not public.sv_guest_recovery_consent_verified(r.id,p_submission_session) then return false; end if;
 insert into public.conference_guest_checkout_recovery(registration_id,origin,email,consented_at,verified_submission_session_id)
  values(r.id,p_origin,e,case when p_intent='opt_in' then now() end,
    case when p_intent='opt_in' then p_submission_session end)
  on conflict(registration_id) do nothing;
 if p_intent='opt_in' then
  update public.conference_guest_checkout_recovery set consented_at=now(),verified_submission_session_id=p_submission_session,revoked_at=null
   where registration_id=r.id and email=e and notified_at is null and not finished;
  return found;
 end if;
 return exists(select 1 from public.conference_guest_checkout_recovery where registration_id=r.id and email=e);
end $$;

-- The caller first retrieves the exact Dodo session using a live provider key.
-- This transactional check rejects changes to ownership, pricing, state, payment,
-- active attempt or conference lifecycle since that observation. No fulfillment writes.
create or replace function public.sv_guest_recovery_eligible(p_registration uuid,p_attempt uuid,p_session text)
returns boolean language sql security invoker set search_path='' as $$
 select exists(select 1 from public.conference_registrations r
 join public.conference_guest_checkout_recovery g on g.registration_id=r.id
 join public.conference_native_checkout_attempts a on a.registration_id=r.id and a.id=p_attempt
 join public.conference_editions e on e.id=r.conference_edition_id
 join public.conference_registration_categories c on c.id=r.category_id and c.conference_edition_id=e.id
 where r.id=p_registration and g.origin='https://app.scholarvault.in' and not g.finished
  and g.email=lower(trim(r.attendee_snapshot->>'email'))
  and r.user_id='guest_'||r.registration_number and r.custom_answers->>'source'='native_guest'
  and r.payment_status='awaiting_payment' and r.registration_status='pending' and r.amount_due>0 and r.currency='USD'
  and coalesce(r.custom_answers->>'transfer_status','')=''
  and a.environment='live_mode' and a.state='open' and a.provider_checkout_id=p_session and p_session ~ '^cks_[A-Za-z0-9]{10,100}$'
  and a.amount=r.amount_due and a.currency=r.currency and a.updated_at<=now()-interval '1 hour'
  and a.created_at>=now()-interval '7 days'
  and e.status::text in ('published','submission_open','registration_open','live')
  and (e.registration_opens_at is null or e.registration_opens_at<=now())
  and (e.registration_closes_at is null or e.registration_closes_at>now())
  and c.is_active and (c.opens_at is null or c.opens_at<=now()) and (c.closes_at is null or c.closes_at>now())
  and exists(select 1 from public.conference_native_guest_requests q where q.edition_id=e.id and q.flow='registration'
      and q.record_id=r.id and q.reference=r.registration_number and q.state='ready' and q.email_session_expires_at>now())
  and not exists(select 1 from public.conference_payments p where p.registration_id=r.id)
  and not exists(select 1 from public.conference_participants p where p.registration_id=r.id));
$$;

create or replace function public.sv_guest_recovery_notify(
 p_registration uuid,p_attempt uuid,p_session text,p_admins text[],p_email_allowed boolean
) returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.conference_registrations%rowtype; g public.conference_guest_checkout_recovery%rowtype; admin text; allow_email boolean;
begin
 -- Same lock order as native checkout reservation, then recovery row. No
 -- provider call may allocate a replacement inside this notification transaction.
 select * into r from public.conference_registrations where id=p_registration for update;
 if not found then return false; end if;
 perform 1 from public.conference_native_checkout_attempts where id=p_attempt and registration_id=r.id for update;
 if not found then return false; end if;
 select * into g from public.conference_guest_checkout_recovery where registration_id=r.id for update;
 if not found or g.notified_at is not null or not public.sv_guest_recovery_eligible(r.id,p_attempt,p_session)
    or not exists(select 1 from unnest(coalesce(p_admins,array[]::text[])) x where x<>'') then return false; end if;
 -- One reminder per guest email and conference per day even if they register twice.
 perform pg_advisory_xact_lock(hashtextextended('sv_guest_recovery:'||r.conference_edition_id::text||':'||g.email,0));
 if exists(select 1 from public.conference_guest_checkout_recovery h join public.conference_registrations n on n.id=h.registration_id
    where h.registration_id<>r.id and n.conference_edition_id=r.conference_edition_id and h.email=g.email and
      (h.notified_at>now()-interval '1 day' or n.payment_status in ('paid','waived','refund_pending','refunded') or h.created_at>g.created_at)) then
  update public.conference_guest_checkout_recovery set finished=true,email_state='skipped' where registration_id=r.id;
  return false;
 end if;
 allow_email:=p_email_allowed and g.consented_at is not null and g.revoked_at is null and
   public.sv_guest_recovery_consent_verified(r.id,g.verified_submission_session_id);
 for admin in select distinct x from unnest(coalesce(p_admins,array[]::text[])) x where x<>'' loop
  insert into public.conference_notifications(user_id,conference_edition_id,notification_type,title,body,action_label,audience,severity,dedupe_key,created_by,expires_at)
   values(admin,r.conference_edition_id,'organizer_billing_checkout','Conference checkout not completed',
     'Registration '||r.registration_number||' • previous checkout expired without a payment','View registrations','user','info',
     'conference-guest-recovery:'||r.id::text||':'||admin,'billing',now()+interval '24 hours')
   on conflict(user_id,dedupe_key) do nothing;
 end loop;
 update public.conference_guest_checkout_recovery set attempt_id=p_attempt,notified_at=now(),
  email_state=case when allow_email then 'pending' else 'skipped' end,finished=not allow_email
 where registration_id=r.id;
 return true;
end $$;

create or replace function public.sv_guest_recovery_claim_email(p_registration uuid,p_attempt uuid,p_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.conference_registrations%rowtype; g public.conference_guest_checkout_recovery%rowtype; slug text;
begin
 select * into r from public.conference_registrations where id=p_registration for update;
 if not found then return null; end if;
 perform 1 from public.conference_native_checkout_attempts where id=p_attempt and registration_id=r.id for update;
 if not found then return null; end if;
 select * into g from public.conference_guest_checkout_recovery where registration_id=r.id for update;
 if not found or g.email_state<>'pending' or g.attempt_id is distinct from p_attempt or g.notified_at<now()-interval '20 hours'
  then return null; end if;
 if g.consented_at is null or g.revoked_at is not null or not public.sv_guest_recovery_consent_verified(r.id,g.verified_submission_session_id)
    or not public.sv_guest_recovery_eligible(r.id,p_attempt,p_session) then
  update public.conference_guest_checkout_recovery set finished=true,email_state='skipped' where registration_id=r.id;
  return null;
 end if;
 select e.slug into slug from public.conference_editions e where e.id=r.conference_edition_id;
 if slug is null then return null; end if;
 -- At-most-once: the job claims before sending. A crash does not result in
 -- sending an additional message, even beyond the provider dedupe window.
 update public.conference_guest_checkout_recovery set finished=true,email_state='sending' where registration_id=r.id;
 return jsonb_build_object('email',g.email,'slug',slug,'reference',r.registration_number);
end $$;
revoke all on function public.sv_guest_recovery_consent_verified(uuid,uuid),public.sv_guest_recovery_track(uuid,uuid,text,text,uuid,text),
 public.sv_guest_recovery_eligible(uuid,uuid,text),public.sv_guest_recovery_notify(uuid,uuid,text,text[],boolean),public.sv_guest_recovery_claim_email(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.sv_guest_recovery_consent_verified(uuid,uuid),public.sv_guest_recovery_track(uuid,uuid,text,text,uuid,text),
 public.sv_guest_recovery_eligible(uuid,uuid,text),public.sv_guest_recovery_notify(uuid,uuid,text,text[],boolean),public.sv_guest_recovery_claim_email(uuid,uuid,text) to service_role;
commit;
