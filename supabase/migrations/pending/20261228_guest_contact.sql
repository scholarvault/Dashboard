-- Update only the existing routine, preserving its owner and grants.
do $patch$
declare old_def text;
begin
 select pg_get_functiondef('public.sv_guest_complete_abstract(uuid,uuid,uuid,text,uuid,jsonb,jsonb,text,text)'::regprocedure) into old_def;
 if md5(old_def)<>'0607a49c16ae8af1ad82417087edd58b' then raise exception 'Guest routine changed. Review before applying.'; end if;
 execute replace(old_def,$before$'source','native_guest'),$before$,$after$'source','native_guest')
 || jsonb_strip_nulls(jsonb_build_object(
 'contact_method',p_data#>>'{alternate,contact_method}',
 'contact_value',p_data#>>'{alternate,contact_value}',
 'phone',p_data#>>'{alternate,phone}',
 'author_whatsapp',p_data#>>'{alternate,author_whatsapp}',
 'studio_answers',case when jsonb_typeof(p_data->'studio_answers')='object' then p_data->'studio_answers' end
 )),$after$);
end $patch$;
