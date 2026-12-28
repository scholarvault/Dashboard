-- Append one requested guest revision; no new paper, identity or grants.
-- Current version and exact live guest session are checked again inside the transaction.
create or replace function public.sv_guest_submit_revision(
  p_edition uuid,p_submission uuid,p_session uuid,p_expected_version integer,
  p_revision uuid,p_file jsonb,p_response text
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 sub public.conference_submissions%rowtype;
 prior public.conference_submission_versions%rowtype;
 e public.conference_editions%rowtype;
 author public.conference_submission_authors%rowtype;
 current_version integer;
 screening_asked boolean;
 review_asked boolean;
 next_screening text;
 next_review text;
 next_decision text;
begin
 select * into sub from public.conference_submissions where id=p_submission and conference_edition_id=p_edition for update;
 if not found or sub.guest_author_id is null or sub.owner_user_id is not null or sub.email_verification_status<>'verified' then
  return jsonb_build_object('status','forbidden');
 end if;
 if not exists(select 1 from public.conference_guest_sessions where id=p_session and submission_id=sub.id and expires_at>now() and revoked_at is null) then
  return jsonb_build_object('status','forbidden');
 end if;
 select * into e from public.conference_editions where id=p_edition;
 if not found then return jsonb_build_object('status','forbidden'); end if;
 select a.* into author from public.conference_submission_authors a join public.conference_guest_authors g on g.id=sub.guest_author_id
 where a.submission_id=sub.id and a.is_corresponding and lower(trim(a.email))=g.email_normalized and g.email_verified_at is not null and g.claimed_user_id is null limit 1;
 if not found then return jsonb_build_object('status','forbidden'); end if;
 if p_expected_version is null or p_expected_version<1 or p_revision is null or length(trim(coalesce(p_response,''))) not between 20 and 10000
    or coalesce(p_file->>'mime','')<>'application/pdf' or coalesce(p_file->>'checksum','') !~ '^[0-9a-f]{64}$'
    or p_file->>'path' not like p_edition::text||'/guest/'||p_submission::text||'/revisions/'||p_revision::text||'-%'
    or coalesce(p_file->>'size','') !~ '^[0-9]+$' or (p_file->>'size')::bigint not between 5 and 20971520
    or coalesce(length(p_file->>'name'),0) not between 1 and 255 then
  return jsonb_build_object('status','invalid');
 end if;
 -- A retry of the exact same version, file bytes and note returns that existing
 -- revision even if the original transaction succeeded but its response was lost.
 select * into prior from public.conference_submission_versions where submission_id=sub.id and version_number=p_expected_version+1;
 if found then
  if prior.version_type='revision' and prior.checksum=p_file->>'checksum' and prior.response_note=trim(p_response)
     and prior.uploaded_by_guest_id=sub.guest_author_id then
   return jsonb_build_object('status','existing','version',prior.version_number,'id',prior.id,'path',prior.storage_path);
  end if;
  return jsonb_build_object('status','stale');
 end if;
 if sub.submission_status<>'submitted' or e.status::text not in ('published','submission_open','registration_open','live')
   or (sub.revision_due_at is not null and sub.revision_due_at<now()) then
  return jsonb_build_object('status','closed');
 end if;
 screening_asked:=sub.screening_status='revision_required';
 review_asked:=sub.decision_status in ('minor_revision','major_revision');
 if not screening_asked and not review_asked then return jsonb_build_object('status','closed'); end if;
 select coalesce(max(version_number),0) into current_version from public.conference_submission_versions where submission_id=sub.id;
 if current_version<>p_expected_version then return jsonb_build_object('status','stale'); end if;
 next_screening:=case when screening_asked then 'pending' else sub.screening_status end;
 next_decision:=case when review_asked then 'pending' else sub.decision_status end;
 next_review:=case when review_asked then case when exists(select 1 from public.conference_review_assignments where submission_id=sub.id) then 'assigned' else 'unassigned' end else sub.review_status end;
 insert into public.conference_submission_versions(id,submission_id,version_number,version_type,storage_bucket,storage_path,original_filename,mime_type,file_size,checksum,response_note,uploaded_by_guest_id)
 values(p_revision,sub.id,current_version+1,'revision','conference-submissions',p_file->>'path',p_file->>'name','application/pdf',(p_file->>'size')::bigint,p_file->>'checksum',trim(p_response),sub.guest_author_id);
 update public.conference_submissions set screening_status=next_screening,review_status=next_review,decision_status=next_decision,revision_due_at=null,updated_at=now() where id=sub.id;
 insert into public.conference_submission_events(submission_id,event_type,previous_state,new_state,reason,actor_guest_id,visible_to_author)
 values(sub.id,'revision_submitted',jsonb_build_object('screening_status',sub.screening_status,'review_status',sub.review_status,'decision_status',sub.decision_status),
 jsonb_build_object('version',current_version+1,'screening_status',next_screening,'review_status',next_review,'decision_status',next_decision),trim(p_response),sub.guest_author_id,true);
 insert into public.conference_email_outbox(conference_edition_id,event_key,idempotency_key,recipient_email,template_key,template_data)
 values(p_edition,'revision_received','revision_received:'||sub.id::text||':'||p_revision::text,author.email,'revision_received',
 jsonb_build_object('conferenceName',e.name,'conferenceTag',e.short_name,'submissionNumber',sub.submission_number,
 'paperTitle',sub.title,'recipientName',author.name,'version',current_version+1,'actionUrl','/c/'||e.slug||'/guest/submission/'||sub.submission_number));
 return jsonb_build_object('status','created','version',current_version+1,'id',p_revision,'path',p_file->>'path','back_to',case when screening_asked then 'screening' else 'review' end);
end $$;
revoke all on function public.sv_guest_submit_revision(uuid,uuid,uuid,integer,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.sv_guest_submit_revision(uuid,uuid,uuid,integer,uuid,jsonb,text) to service_role;
