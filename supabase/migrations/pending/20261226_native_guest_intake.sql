-- Native guest intake, additive only. Review against production schema before applying.
-- Unauthenticated clients never get direct table/RPC access; all functions are service_role only.
create table if not exists public.conference_native_guest_requests (
 edition_id uuid not null,
 flow text not null check(flow in ('abstract','registration')),
 attempt_id uuid not null,
 payload_hash text not null,
 email_hash text not null,
 abuse_hash text not null,
 lease_id uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 state text not null default 'reserved' check(state in ('reserved','ready','failed')),
 reference text,
 record_id uuid,
 email_session_hash text,
 email_session_expires_at timestamptz,
 checkout_url text,
 checkout_started_at timestamptz,
 primary key(edition_id,flow,attempt_id)
);
alter table public.conference_native_guest_requests enable row level security;
revoke all on public.conference_native_guest_requests from public,anon,authenticated;
grant all on public.conference_native_guest_requests to service_role;
create index if not exists conference_native_guest_abuse on public.conference_native_guest_requests(edition_id,flow,abuse_hash,created_at);
create index if not exists conference_native_guest_email on public.conference_native_guest_requests(edition_id,flow,email_hash,created_at);
create unique index if not exists conference_native_guest_reference on public.conference_native_guest_requests(edition_id,flow,reference) where reference is not null;

create or replace function public.sv_guest_reserve(p_edition uuid,p_flow text,p_attempt uuid,p_payload text,p_email text,p_abuse text,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.conference_native_guest_requests%rowtype;
begin
 if p_flow not in ('abstract','registration') then raise exception 'invalid flow'; end if;
 -- Serialize both independent throttles + attempt (same order everywhere).
 perform pg_advisory_xact_lock(hashtextextended('sv_guest_ip:'||p_edition::text||p_flow||p_abuse,0));
 perform pg_advisory_xact_lock(hashtextextended('sv_guest_email:'||p_edition::text||p_flow||p_email,0));
 perform pg_advisory_xact_lock(hashtextextended('sv_guest_attempt:'||p_edition::text||p_flow||p_attempt::text,0));
 select * into r from public.conference_native_guest_requests where edition_id=p_edition and flow=p_flow and attempt_id=p_attempt for update;
 if found then
  if r.payload_hash<>p_payload or r.email_hash<>p_email then return jsonb_build_object('status','conflict'); end if;
  if r.state='ready' then return jsonb_build_object('status','ready','reference',r.reference,'record_id',r.record_id); end if;
  if r.state='reserved' and r.updated_at>now()-interval '10 minutes' then return jsonb_build_object('status','busy'); end if;
  update public.conference_native_guest_requests set lease_id=p_lease,state='reserved',updated_at=now() where edition_id=p_edition and flow=p_flow and attempt_id=p_attempt;
  return jsonb_build_object('status','reserved');
 end if;
 if (select count(*) from public.conference_native_guest_requests where edition_id=p_edition and flow=p_flow and abuse_hash=p_abuse and created_at>now()-interval '1 hour')>=10 or
    (select count(*) from public.conference_native_guest_requests where edition_id=p_edition and flow=p_flow and email_hash=p_email and created_at>now()-interval '1 hour')>=4
 then return jsonb_build_object('status','limited'); end if;
 insert into public.conference_native_guest_requests(edition_id,flow,attempt_id,payload_hash,email_hash,abuse_hash,lease_id)
 values(p_edition,p_flow,p_attempt,p_payload,p_email,p_abuse,p_lease);
 return jsonb_build_object('status','reserved');
end $$;
revoke all on function public.sv_guest_reserve(uuid,text,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.sv_guest_reserve(uuid,text,uuid,text,text,text,uuid) to service_role;

-- Storage is uploaded before this transaction, then orphan cleanup on any failed commit.
-- Existing verified author identity is never updated from an unverified submission form.
create or replace function public.sv_guest_complete_abstract(p_edition uuid,p_attempt uuid,p_lease uuid,p_reference text,p_record uuid,p_data jsonb,p_file jsonb,p_token_hash text,p_action_url text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare req public.conference_native_guest_requests%rowtype; e public.conference_editions%rowtype; aid uuid;
begin
 select * into req from public.conference_native_guest_requests where edition_id=p_edition and flow='abstract' and attempt_id=p_attempt for update;
 if not found or req.lease_id<>p_lease or req.state<>'reserved' then raise exception 'invalid guest lease'; end if;
 select * into e from public.conference_editions where id=p_edition for share;
 if not found or e.settings->>'guest_intake_enabled'='false' or e.status::text not in ('published','submission_open','live') or (e.submission_opens_at is not null and e.submission_opens_at>now()) or (e.submission_closes_at is not null and e.submission_closes_at<now()) then raise exception 'submission closed'; end if;
 if not exists(select 1 from public.conference_tracks where id=(p_data->>'track')::uuid and conference_edition_id=p_edition) then raise exception 'invalid track'; end if;
 insert into public.conference_guest_authors(email,full_name,institution,country)
 values(p_data->>'email',p_data->>'name',nullif(p_data->>'institution',''),nullif(p_data->>'country',''))
 on conflict(email_normalized) do nothing;
 select id into aid from public.conference_guest_authors where email_normalized=p_data->>'email';
 if aid is null then raise exception 'guest identity unavailable'; end if;
 insert into public.conference_submissions(id,conference_edition_id,track_id,guest_author_id,submission_number,submission_type,title,abstract,keywords,custom_answers,submission_status,screening_status,review_status,decision_status,email_verification_status,submitted_at)
 values(p_record,p_edition,(p_data->>'track')::uuid,aid,p_reference,'abstract',p_data->>'title',p_data->>'abstract',array(select jsonb_array_elements_text(p_data->'keywords')),
 jsonb_build_object('author_name',p_data->>'name','author_email',p_data->>'email','author_institution',p_data->>'institution','author_country',p_data->>'country','coauthors',p_data->>'coauthors','student_grant',case when (p_data->>'studentGrant')::boolean then 'Yes (100% Fee Waiver)' else 'No' end,'grant_applicant',(p_data->>'studentGrant'),'ethics_confirmed',true,'source','native_guest'),
 'submitted','pending','unassigned','pending','pending',now());
 insert into public.conference_submission_authors(submission_id,user_id,name,email,institution,country,author_order,is_corresponding,is_presenting)
 values(p_record,null,p_data->>'name',p_data->>'email',nullif(p_data->>'institution',''),nullif(p_data->>'country',''),1,true,true);
 insert into public.conference_submission_versions(submission_id,version_number,version_type,storage_bucket,storage_path,original_filename,mime_type,file_size,checksum,uploaded_by_guest_id)
 values(p_record,1,'original','conference-submissions',p_file->>'path',p_file->>'name',p_file->>'mime',(p_file->>'size')::bigint,p_file->>'checksum',aid);
 insert into public.conference_submission_events(submission_id,event_type,new_state,actor_guest_id,visible_to_author)
 values(p_record,'guest_submission_received','{"submission_status":"submitted","email_verification_status":"pending"}',aid,true);
 insert into public.conference_guest_access_tokens(submission_id,purpose,token_hash,expires_at)
 values(p_record,'email_confirmation',p_token_hash,now()+interval '24 hours');
 insert into public.conference_email_outbox(conference_edition_id,event_key,idempotency_key,recipient_email,template_key,template_data)
 values(p_edition,'guest_submission_confirmation','guest_submission_confirmation:'||p_record::text,p_data->>'email','guest_submission_confirmation',
 jsonb_build_object('conferenceName',e.name,'conferenceTag',e.short_name,'submissionNumber',p_reference,'paperTitle',p_data->>'title','recipientName',p_data->>'name','authorInstitution',p_data->>'institution','actionUrl',p_action_url));
 update public.conference_native_guest_requests set state='ready',reference=p_reference,record_id=p_record,updated_at=now() where edition_id=p_edition and flow='abstract' and attempt_id=p_attempt;
 return jsonb_build_object('reference',p_reference,'record_id',p_record);
end $$;
revoke all on function public.sv_guest_complete_abstract(uuid,uuid,uuid,text,uuid,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.sv_guest_complete_abstract(uuid,uuid,uuid,text,uuid,jsonb,jsonb,text,text) to service_role;

-- Consume the exact edition-scoped, unused and unexpired token atomically with session/author state.
create or replace function public.sv_guest_confirm(p_edition uuid,p_token_hash text,p_session_hash text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare tok public.conference_guest_access_tokens%rowtype; sub public.conference_submissions%rowtype;
begin
 select t.* into tok from public.conference_guest_access_tokens t join public.conference_submissions s on s.id=t.submission_id
 where t.token_hash=p_token_hash and t.purpose::text in ('email_confirmation','tracker_access') and t.revoked_at is null and t.consumed_at is null and t.expires_at>now() and s.conference_edition_id=p_edition for update of t;
 if not found then return null; end if;
 select * into sub from public.conference_submissions where id=tok.submission_id for update;
 if not found then return null; end if;
 update public.conference_guest_access_tokens set consumed_at=now() where id=tok.id;
 insert into public.conference_guest_sessions(submission_id,session_hash,expires_at) values(sub.id,p_session_hash,now()+interval '24 hours');
 update public.conference_submissions set email_verification_status='verified' where id=sub.id;
 if sub.guest_author_id is not null then update public.conference_guest_authors set email_verified_at=coalesce(email_verified_at,now()) where id=sub.guest_author_id; end if;
 insert into public.conference_submission_events(submission_id,event_type,new_state,actor_guest_id,visible_to_author)
 values(sub.id,'guest_email_verified','{"email_verification_status":"verified"}',sub.guest_author_id,true);
 return jsonb_build_object('reference',sub.submission_number,'id',sub.id);
end $$;
revoke all on function public.sv_guest_confirm(uuid,text,text) from public,anon,authenticated;
grant execute on function public.sv_guest_confirm(uuid,text,text) to service_role;

-- A native guest registration is bound to an opaque guest session; its email does not grant ownership.
-- Provider calls occur after this transaction. 100% grants and bank transfer records are committed atomically.
create or replace function public.sv_guest_complete_registration(p_edition uuid,p_attempt uuid,p_lease uuid,p_reference text,p_record uuid,p_category uuid,p_currency text,p_amount numeric,p_data jsonb,p_session_hash text,p_waiver_submission uuid default null,p_waiver_code text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare req public.conference_native_guest_requests%rowtype; e public.conference_editions%rowtype; cat public.conference_registration_categories%rowtype; sub public.conference_submissions%rowtype; waiver jsonb; final_amount numeric:=p_amount; free boolean; guest_id text:='guest_'||p_reference; transfer boolean:=coalesce(p_data->>'provider','')='bank_transfer';
begin
 select * into req from public.conference_native_guest_requests where edition_id=p_edition and flow='registration' and attempt_id=p_attempt for update;
 if not found or req.lease_id<>p_lease or req.state<>'reserved' then raise exception 'invalid guest lease'; end if;
 select * into e from public.conference_editions where id=p_edition for share;
 if not found or e.status::text not in ('published','submission_open','registration_open','live') or (e.registration_opens_at is not null and e.registration_opens_at>now()) or (e.registration_closes_at is not null and e.registration_closes_at<now()) then raise exception 'registration closed'; end if;
 select * into cat from public.conference_registration_categories where id=p_category and conference_edition_id=p_edition and is_active for share;
 if not found or upper(cat.currency::text)<>p_currency or p_currency not in ('INR','USD') or p_amount<0 or (cat.opens_at is not null and cat.opens_at>now()) or (cat.closes_at is not null and cat.closes_at<now()) then raise exception 'invalid registration category'; end if;
 if p_waiver_submission is not null then
  select * into sub from public.conference_submissions where id=p_waiver_submission and conference_edition_id=p_edition for update;
  if not found or sub.email_verification_status::text<>'verified' or sub.decision_status::text<>'accepted' or lower(coalesce(sub.custom_answers->>'author_email',''))<>lower(p_data->>'email') then raise exception 'invalid guest submission'; end if;
  if p_waiver_code is not null then
   waiver:=sub.custom_answers->'waiver';
   if coalesce(waiver->>'concession_code','')<>p_waiver_code or coalesce((waiver->>'is_redeemed')::boolean,false) or waiver->>'reserved_registration_id' is not null then raise exception 'invalid or redeemed grant'; end if;
   if waiver->>'status'='full_waiver' then final_amount:=0;
   elsif waiver->>'status'='concession_50' and p_currency='INR' then final_amount:=round(p_amount*0.5);
   else raise exception 'grant needs official registration'; end if;
  end if;
 elsif cat.participant_type::text='presenter' then
  raise exception 'accepted guest submission required';
 end if;
 free:=final_amount<=0;
 insert into public.conference_registrations(id,conference_edition_id,registration_number,category_id,user_id,participant_type,participation_mode,attendee_snapshot,amount_due,currency,payment_status,registration_status,custom_answers,submission_id,created_at,updated_at)
 values(p_record,p_edition,p_reference,p_category,guest_id,cat.participant_type,
 case when cat.participation_mode::text='physical' then 'physical' else 'virtual' end,
 jsonb_build_object('name',p_data->>'name','email',p_data->>'email','phone',p_data->>'phone','country',p_data->>'country','city',p_data->>'city','institution',p_data->>'institution'),
 final_amount,p_currency,case when free then 'waived' else 'awaiting_payment' end,case when free then 'confirmed' else 'pending' end,
 jsonb_build_object('source','native_guest','pricing',jsonb_build_object('tier',coalesce(p_data->>'priceTier','standard'),'waiver',case when waiver is not null then jsonb_build_object('type',waiver->>'status','code',p_waiver_code) else null end),'billing_currency',p_data->>'billingCurrency','utr_number',p_data->>'utr','bank_name',p_data->>'bank','transfer_status',case when transfer then 'awaiting_verification' else null end,'coupon_code',p_waiver_code,'waiver_applied',case when waiver is not null then jsonb_build_object('type',waiver->>'status','submission_id',p_waiver_submission,'code',p_waiver_code) else null end),
 p_waiver_submission,now(),now());
 if waiver is not null and not free then
  update public.conference_submissions set custom_answers=jsonb_set(custom_answers,'{waiver}',waiver||jsonb_build_object('reserved_registration_id',p_record,'reserved_at',now())) where id=sub.id;
 end if;
 if free then
  update public.conference_registrations set confirmed_at=now() where id=p_record;
  insert into public.conference_participants(conference_edition_id,registration_id,user_id,participation_status) values(p_edition,p_record,guest_id,'registered');
  insert into public.conference_email_outbox(conference_edition_id,event_key,idempotency_key,recipient_email,template_key,template_data)
  values(p_edition,'registration_confirmed','guest_waiver_confirmed:'||p_record::text,p_data->>'email','registration_confirmed',jsonb_build_object('conferenceName',e.name,'registrationNumber',p_reference,'amount',0,'currency',p_currency,'recipientName',p_data->>'name'));
  if waiver is not null then
   update public.conference_submissions set custom_answers=jsonb_set(custom_answers,'{waiver}',waiver||jsonb_build_object('is_redeemed',true,'redeemed_at',now(),'redeemed_registration_id',p_record,'redeemed_registration_number',p_reference,'redeemed_by_email',p_data->>'email')) where id=sub.id;
  end if;
 elsif transfer then
  if length(coalesce(p_data->>'utr',''))<6 or p_currency<>'INR' then raise exception 'invalid bank transfer'; end if;
  insert into public.conference_payments(registration_id,provider,provider_checkout_id,amount,currency,status,metadata)
  values(p_record,'bank_transfer','SVBANK_'||p_record::text,final_amount,p_currency,'pending',jsonb_build_object('utr_number',p_data->>'utr','bank_name',p_data->>'bank','transfer_status','awaiting_verification','attendee_email',p_data->>'email','attendee_name',p_data->>'name'));
  insert into public.conference_email_outbox(conference_edition_id,event_key,idempotency_key,recipient_email,template_key,template_data)
  values(p_edition,'payment_verification_pending','bank_transfer_submitted:'||p_record::text,p_data->>'email','payment_required',jsonb_build_object('conferenceName',e.name,'registrationNumber',p_reference,'amount',final_amount,'currency',p_currency,'utrNumber',p_data->>'utr'));
 end if;
 update public.conference_native_guest_requests set state='ready',reference=p_reference,record_id=p_record,email_session_hash=p_session_hash,email_session_expires_at=now()+interval '7 days',updated_at=now() where edition_id=p_edition and flow='registration' and attempt_id=p_attempt;
 return jsonb_build_object('reference',p_reference,'record_id',p_record,'amount',final_amount,'free',free,'transfer',transfer);
end $$;
revoke all on function public.sv_guest_complete_registration(uuid,uuid,uuid,text,uuid,uuid,text,numeric,jsonb,text,uuid,text) from public,anon,authenticated;
grant execute on function public.sv_guest_complete_registration(uuid,uuid,uuid,text,uuid,uuid,text,numeric,jsonb,text,uuid,text) to service_role;

-- Acquire a checkout lease before making any provider request. A provider success URL is
-- cached for duplicate attempts; a crash with ambiguous payment result is fail-closed.
create or replace function public.sv_guest_claim_checkout(p_edition uuid,p_record uuid,p_session_hash text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare req public.conference_native_guest_requests%rowtype;
begin
 select * into req from public.conference_native_guest_requests where edition_id=p_edition and flow='registration' and record_id=p_record and email_session_hash=p_session_hash and email_session_expires_at>now() and state='ready' for update;
 if not found then return jsonb_build_object('status','forbidden'); end if;
 if req.checkout_url is not null then return jsonb_build_object('status','ready','url',req.checkout_url); end if;
 if req.checkout_started_at is not null then return jsonb_build_object('status','busy'); end if;
 update public.conference_native_guest_requests set checkout_started_at=now() where edition_id=p_edition and flow='registration' and record_id=p_record;
 return jsonb_build_object('status','claimed');
end $$;
revoke all on function public.sv_guest_claim_checkout(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.sv_guest_claim_checkout(uuid,uuid,text) to service_role;

-- Only guest records created through this native intake are eligible for this retry job.
create or replace function public.sv_guest_due_email_keys()
returns setof text language sql security invoker set search_path=public,pg_temp as $$
 select o.idempotency_key
 from public.conference_email_outbox o
 join public.conference_native_guest_requests r on r.record_id is not null and r.state='ready' and
  o.idempotency_key in ('guest_submission_confirmation:'||r.record_id::text,'guest_waiver_confirmed:'||r.record_id::text,'bank_transfer_submitted:'||r.record_id::text)
 where o.attempts<5 and ((o.status in ('pending','failed') and (o.next_attempt_at is null or o.next_attempt_at<=now())) or (o.status='processing' and ((o.next_attempt_at is null and o.created_at<now()-interval '30 minutes') or o.next_attempt_at<=now())))
 order by o.created_at limit 25
$$;
revoke all on function public.sv_guest_due_email_keys() from public,anon,authenticated;
grant execute on function public.sv_guest_due_email_keys() to service_role;
