-- Separate approval. Creates no public content, prices, deadlines or other appointments.
begin;
do $$
declare
 prior public.conference_editions%rowtype;
 eid uuid;
begin
 select * into strict prior from public.conference_editions where slug='icahcr-2026' and status='completed';
 if not exists(select 1 from public.conference_members where conference_edition_id=prior.id and user_id=prior.created_by and role='chair' and status='active')
 then raise exception 'Confirm the new chair before continuing'; end if;
 if exists(select 1 from public.conference_editions where slug='icahcr-2027' or (series_id=prior.series_id and year=2027))
 then raise exception 'Review the existing 2027 edition'; end if;
 insert into public.conference_editions(series_id,organization_id,name,short_name,slug,year,delivery_mode,timezone,currency,status,created_by)
 values(prior.series_id,prior.organization_id,'International Conference on AI in Healthcare & Clinical Research','ICAHCR 2027','icahcr-2027',2027,'virtual','Asia/Kolkata','INR','draft',prior.created_by) returning id into eid;
 insert into public.conference_members(conference_edition_id,user_id,role,status) values(eid,prior.created_by,'chair','active');
 insert into public.conference_tracks(conference_edition_id,name,code,sort_order,is_active) values
 (eid,'Clinical AI validation, diagnostics and medical imaging','CLINICAL',1,true),
 (eid,'Generative AI in clinical workflows and drug research','GENERATIVE',2,true),
 (eid,'Privacy, ethics, reproducibility and patient safety','ETHICS',3,true),
 (eid,'Digital health, public health and equitable healthcare','EQUITY',4,true);
end $$;
commit;
