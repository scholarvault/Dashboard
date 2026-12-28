-- Only service-role organizer API may link two independently verified guest submissions.
-- Preserve the duplicate's files, reference, author and decisions; no account reassignment.
create or replace function public.sv_link_duplicate_paper(p_edition uuid,p_canonical uuid,p_duplicate uuid,p_actor text,p_unlink boolean,p_use_duplicate_title boolean,p_confirmed_emails text[])
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare c conference_submissions%rowtype; d conference_submissions%rowtype;
 ca conference_submission_authors%rowtype; da conference_submission_authors%rowtype;
 cg conference_guest_authors%rowtype; dg conference_guest_authors%rowtype;
 link jsonb; added uuid; linked_at timestamptz; new_title text;
begin
 if p_canonical=p_duplicate or nullif(trim(p_actor),'') is null then return jsonb_build_object('status','invalid');end if;
 perform 1 from conference_submissions where id in (p_canonical,p_duplicate) and conference_edition_id=p_edition order by id for update;
 select * into c from conference_submissions where id=p_canonical and conference_edition_id=p_edition;
 select * into d from conference_submissions where id=p_duplicate and conference_edition_id=p_edition;
 if c.id is null or d.id is null then return jsonb_build_object('status','not_found');end if;
 link:=d.custom_answers->'duplicate_link';
 if not p_unlink and link->>'canonical_id'=c.id::text then return jsonb_build_object('status','existing');end if;
 if c.decision_status<>'accepted' or c.withdrawn_at is not null or c.owner_user_id is not null or d.owner_user_id is not null then return jsonb_build_object('status','protected');end if;
 if exists(select 1 from conference_registrations where submission_id in(c.id,d.id)) then return jsonb_build_object('status','registration_exists');end if;
 if p_unlink then
   if link->>'canonical_id' is distinct from c.id::text then return jsonb_build_object('status','not_linked');end if;
   linked_at:=(link->>'linked_at')::timestamptz;
   added:=(link->>'added_author_id')::uuid;
   if exists(select 1 from conference_submission_events where submission_id in(c.id,d.id) and created_at>=linked_at and event_type in('acceptance_letter_downloaded','decision.recorded'))
      or exists(select 1 from conference_email_outbox where conference_edition_id=p_edition and created_at>=linked_at and template_data->>'submissionNumber' in(c.submission_number,d.submission_number) and template_key='submission_accepted')
      then return jsonb_build_object('status','letter_or_decision_exists');end if;
   if c.title is distinct from link->>'linked_title' or c.custom_answers->'duplicate_group'->>'duplicate_id' is distinct from d.id::text then return jsonb_build_object('status','changed');end if;
   delete from conference_submission_authors where id=added and submission_id=c.id and user_id is null;
   if not found then return jsonb_build_object('status','changed');end if;
   update conference_submissions set title=link->>'original_title',custom_answers=custom_answers-'duplicate_group',updated_at=now() where id=c.id;
   update conference_submission_authors set is_presenting=coalesce((link->>'original_presenting')::boolean,false) where id=(link->>'canonical_author_id')::uuid and submission_id=c.id;
   update conference_submissions set withdrawn_at=null,custom_answers=custom_answers-'duplicate_link',updated_at=now() where id=d.id;
   insert into conference_submission_events(submission_id,event_type,actor_user_id,visible_to_author,reason,previous_state) values(d.id,'duplicate_unlinked',p_actor,true,'Duplicate link reversed; original submission restored.',link);
   return jsonb_build_object('status','unlinked');
 end if;
 if c.custom_answers?'duplicate_group' or link is not null or d.withdrawn_at is not null or d.decision_status<>'pending' or d.screening_status<>'pending' or d.review_status<>'unassigned' or d.submission_status<>'submitted' then return jsonb_build_object('status','protected');end if;
 if exists(select 1 from conference_review_assignments where submission_id=d.id) or exists(select 1 from conference_reviewer_invitations where submission_id=d.id) or exists(select 1 from conference_decisions where submission_id=d.id) then return jsonb_build_object('status','review_exists');end if;
 if c.track_id is distinct from d.track_id or nullif(trim(c.abstract),'') is null or regexp_replace(trim(c.abstract),'\s+',' ','g')<>regexp_replace(trim(coalesce(d.abstract,'')),'\s+',' ','g') then return jsonb_build_object('status','different_paper');end if;
 if (select count(*) from conference_submission_authors where submission_id=c.id)<>1 or (select count(*) from conference_submission_authors where submission_id=d.id)<>1 then return jsonb_build_object('status','complex_authors');end if;
 select * into ca from conference_submission_authors where submission_id=c.id and is_corresponding;
 select * into da from conference_submission_authors where submission_id=d.id and is_corresponding;
 select * into cg from conference_guest_authors where id=c.guest_author_id for update;
 select * into dg from conference_guest_authors where id=d.guest_author_id for update;
 if ca.id is null or da.id is null or ca.user_id is not null or da.user_id is not null or cg.id is null or dg.id is null or cg.id=dg.id or cg.claimed_user_id is not null or dg.claimed_user_id is not null or cg.email_verified_at is null or dg.email_verified_at is null or c.email_verification_status<>'verified' or d.email_verification_status<>'verified' or cg.email_normalized<>lower(trim(ca.email)) or dg.email_normalized<>lower(trim(da.email)) or coalesce(cardinality(p_confirmed_emails),0)<>2 or not (cg.email_normalized=any(p_confirmed_emails)) or not (dg.email_normalized=any(p_confirmed_emails)) then return jsonb_build_object('status','identity_unverified');end if;
 new_title:=case when p_use_duplicate_title then d.title else c.title end;
 if length(trim(new_title))<3 or length(new_title)>500 then return jsonb_build_object('status','title_invalid');end if;
 added:=gen_random_uuid();
 linked_at:=clock_timestamp();
 link:=jsonb_build_object('canonical_id',c.id,'canonical_reference',c.submission_number,'canonical_author_id',ca.id,'added_author_id',added,'original_presenting',ca.is_presenting,'original_title',c.title,'linked_title',new_title,'linked_at',linked_at,'coauthor_email',dg.email_normalized);
 insert into conference_submission_authors(id,submission_id,name,email,institution,country,orcid_id,author_order,is_corresponding,is_presenting) values(added,c.id,da.name,da.email,da.institution,da.country,da.orcid_id,2,false,false);
 update conference_submission_authors set is_presenting=true where id=ca.id;
 update conference_submissions set title=new_title,custom_answers=custom_answers||jsonb_build_object('duplicate_group',jsonb_build_object('duplicate_id',d.id,'coauthor_id',added,'linked_at',linked_at)),updated_at=now() where id=c.id;
 update conference_submissions set custom_answers=custom_answers||jsonb_build_object('duplicate_link',link),withdrawn_at=linked_at,updated_at=now() where id=d.id;
 insert into conference_submission_events(submission_id,event_type,actor_user_id,visible_to_author,reason,new_state) values(d.id,'duplicate_linked',p_actor,true,'Linked as co-author to the accepted paper; original submission retained.',link),(c.id,'duplicate_linked',p_actor,false,'Co-author added from verified matching submission.',link);
 return jsonb_build_object('status','linked','reference',c.submission_number);
end;$$;
revoke all on function public.sv_link_duplicate_paper(uuid,uuid,uuid,text,boolean,boolean,text[]) from public,anon,authenticated;
grant execute on function public.sv_link_duplicate_paper(uuid,uuid,uuid,text,boolean,boolean,text[]) to service_role;
-- Duplicate registration is never allowed, even through an older direct insertion path.
create or replace function public.sv_protect_duplicate_registration() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare p conference_submissions%rowtype;
begin
 if new.submission_id is null then return new;end if;
 select * into p from conference_submissions where id=new.submission_id for update;
 if p.custom_answers?'duplicate_link' then raise exception 'Linked duplicate cannot register as a separate paper';end if;
 return new;
end;$$;
drop trigger if exists protect_duplicate_registration on public.conference_registrations;
create trigger protect_duplicate_registration before insert or update of submission_id on public.conference_registrations for each row execute function public.sv_protect_duplicate_registration();
-- Lock the same canonical row as unlink and persist an issuance event before
-- delivering a linked paper letter. A concurrent reversal cannot orphan a PDF.
create or replace function public.sv_record_duplicate_letter_issue(p_edition uuid,p_canonical uuid,p_duplicate uuid,p_author uuid,p_actor_user text,p_actor_guest uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare c conference_submissions%rowtype; d conference_submissions%rowtype;
begin
 perform 1 from conference_submissions where id in(p_canonical,p_duplicate) and conference_edition_id=p_edition order by id for update;
 select * into c from conference_submissions where id=p_canonical and conference_edition_id=p_edition;
 select * into d from conference_submissions where id=p_duplicate and conference_edition_id=p_edition;
 if c.decision_status is distinct from 'accepted' or c.withdrawn_at is not null or c.custom_answers->'duplicate_group'->>'duplicate_id' is distinct from d.id::text or d.custom_answers->'duplicate_link'->>'canonical_id' is distinct from c.id::text then return false;end if;
 if not exists(select 1 from conference_submission_authors where submission_id=c.id and id=p_author) then return false;end if;
 insert into conference_submission_events(submission_id,event_type,actor_user_id,actor_guest_id,visible_to_author,reason,new_state) values(c.id,'acceptance_letter_downloaded',p_actor_user,p_actor_guest,true,'Individual acceptance letter issued for linked paper.',jsonb_build_object('author_id',p_author));
 return true;
end;$$;
revoke all on function public.sv_record_duplicate_letter_issue(uuid,uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.sv_record_duplicate_letter_issue(uuid,uuid,uuid,uuid,text,uuid) to service_role;
