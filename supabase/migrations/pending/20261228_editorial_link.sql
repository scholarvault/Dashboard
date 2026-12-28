do $patch$
declare a text; b text; old_gate text:=$gate$cg.email_verified_at is null or dg.email_verified_at is null or c.email_verification_status<>'verified' or d.email_verification_status<>'verified'$gate$;
begin
 select pg_get_functiondef('public.sv_guest_complete_abstract(uuid,uuid,uuid,text,uuid,jsonb,jsonb,text,text)'::regprocedure) into a;
 select pg_get_functiondef('public.sv_link_duplicate_paper(uuid,uuid,uuid,text,boolean,boolean,text[])'::regprocedure) into b;
 if md5(a)<>'3a64d5b44c302e82364b59679b5aa6cf' or md5(b)<>'6a47914a26836eabcee1d8b73b250186' or strpos(b,old_gate)=0 or strpos(a,$ttl$'email_confirmation',p_token_hash,now()+interval '24 hours'$ttl$)=0 then raise exception 'Routine changed'; end if;
 execute replace(a,$ttl$'email_confirmation',p_token_hash,now()+interval '24 hours'$ttl$,$ttl$'email_confirmation',p_token_hash,now()+interval '7 days'$ttl$);
 b:=replace(b,old_gate,$new$coalesce(c.email_verification_status::text,'') not in ('verified','pending') or coalesce(d.email_verification_status::text,'') not in ('verified','pending') or nullif(trim(ca.email),'') is null or nullif(trim(da.email),'') is null or cg.email_normalized is null or dg.email_normalized is null or array_position(p_confirmed_emails,null) is not null$new$);
 execute replace(b,'Co-author added from verified matching submission.','Organizer confirmed authorship and roles for matching submissions. Email verification remains separate.');
end $patch$;
