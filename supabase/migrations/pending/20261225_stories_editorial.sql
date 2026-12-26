-- Pending review only. Apply to an isolated Supabase environment before enabling STORIES_AUTOMATION_ENABLED.
-- Existing static Stories edition remains a fallback; no existing records are changed.
begin;
create table public.story_editorial_items (
  id text primary key check (id ~ '^[a-z0-9-]{1,72}$'),
  canonical_url text not null unique check (length(canonical_url) between 9 and 2048),
  source_key text not null default 'manual' check (length(source_key) between 1 and 80),
  original_title text not null check (length(original_title) between 1 and 500),
  source text not null check (length(source) between 1 and 160),
  url text not null check (length(url) between 9 and 2048 and url like 'https://%'),
  source_published_at timestamptz,
  title text not null check (length(title) between 1 and 500),
  category text not null check (length(category) between 1 and 80),
  region text not null check (region in ('Global','India','United States','Asia','Indonesia')),
  topics text[] not null default '{}' check (cardinality(topics) <= 20),
  cover text not null check (length(cover) between 1 and 80),
  intro text not null default '' check (length(intro) <= 1200),
  points text[] not null default '{}' check (cardinality(points) <= 8),
  action text not null default '' check (length(action) <= 160),
  page text,
  date text check (date is null or length(date) <= 80),
  editor_notes text not null default '' check (length(editor_notes) <= 3000),
  status text not null default 'pending' check (status in ('draft','pending','approved','scheduled','published','archived')),
  approved_by text,
  approved_at timestamptz,
  scheduled_for timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  check (status not in ('approved','scheduled','published') or (approved_by is not null and approved_at is not null and length(btrim(intro)) > 0 and cardinality(points) > 0 and length(btrim(action)) > 0)),
  check (status <> 'scheduled' or (scheduled_for is not null and scheduled_for >= approved_at)),
  check (status <> 'published' or (published_at is not null and published_at >= approved_at))
);
create index story_editorial_published_idx on public.story_editorial_items(published_at desc, id) where status='published';
create index story_editorial_scheduled_idx on public.story_editorial_items(scheduled_for) where status='scheduled';
create index story_editorial_updated_idx on public.story_editorial_items(updated_at desc, id);
create function public.story_editorial_touch() returns trigger language plpgsql security invoker set search_path = pg_catalog as $$
begin new.updated_at=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond'); return new; end; $$;
create trigger story_editorial_touch before update on public.story_editorial_items for each row execute function public.story_editorial_touch();

create table public.story_source_health (
  source_key text primary key,
  status text not null check (status in ('ok','error','skipped','never')),
  checked_at timestamptz,
  last_success_at timestamptz,
  error text,
  candidate_count integer not null default 0 check (candidate_count>=0)
);

create table public.story_reader_preferences (
  user_id text primary key check (length(user_id) between 1 and 200),
  preferences jsonb not null default '{"region":"Profile","interests":[],"read":[],"saved":[],"hidden":[],"followed":[],"briefing":{"day":"","ids":[]}}'::jsonb check (jsonb_typeof(preferences)='object'),
  initialized boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Service role only. Clerk identity and administrator checks are enforced by the authenticated Worker.
alter table public.story_editorial_items enable row level security;
alter table public.story_source_health enable row level security;
alter table public.story_reader_preferences enable row level security;
revoke all on public.story_editorial_items,public.story_source_health,public.story_reader_preferences from public,anon,authenticated;
grant select,insert,update,delete on public.story_editorial_items,public.story_source_health,public.story_reader_preferences to service_role;
revoke all on function public.story_editorial_touch() from public,anon,authenticated;
grant execute on function public.story_editorial_touch() to service_role;

-- Serialize one user's mutations with a row lock. Each operation changes only its own field;
-- a second browser cannot overwrite an unrelated preference or resurrect a removal via initialization.
create function public.story_patch_preferences(p_user_id text,p_initialize jsonb default null,p_operations jsonb default '[]'::jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare r public.story_reader_preferences%rowtype; v jsonb; o jsonb; f text; op text; item text; day_key text; arr jsonb; cap int;
begin
  if p_user_id is null or length(p_user_id) not between 1 and 200 or jsonb_typeof(p_operations) is distinct from 'array' or jsonb_array_length(p_operations)>100 then raise exception 'Invalid preference patch' using errcode='22023'; end if;
  insert into public.story_reader_preferences(user_id) values(p_user_id) on conflict(user_id) do nothing;
  select * into r from public.story_reader_preferences where user_id=p_user_id for update;
  v=r.preferences;
  if not r.initialized and p_initialize is not null then
    if jsonb_typeof(p_initialize) is distinct from 'object' then raise exception 'Invalid preferences' using errcode='22023'; end if;
    if p_initialize ? 'region' then v=jsonb_set(v,'{region}',p_initialize->'region'); end if;
    foreach f in array array['interests','read','saved','hidden','followed'] loop
      if p_initialize ? f then
        arr=p_initialize->f;cap=case when f in ('interests','followed') then 200 else 2000 end;
        if jsonb_typeof(arr) is distinct from 'array' or jsonb_array_length(arr)>cap or exists(select 1 from jsonb_array_elements(arr) as j(x) where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 120) then raise exception 'Invalid preference list' using errcode='22023'; end if;
        v=jsonb_set(v,array[f],arr);
      end if;
    end loop;
    if p_initialize ? 'briefing' then
      day_key=p_initialize->'briefing'->>'day';arr=p_initialize->'briefing'->'ids';
      if day_key is null or (day_key<>'' and day_key!~'^\d{4}-\d{2}-\d{2}$') or jsonb_typeof(arr) is distinct from 'array' or jsonb_array_length(arr)>3 or exists(select 1 from jsonb_array_elements(arr) as j(x) where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 120) then raise exception 'Invalid briefing' using errcode='22023'; end if;
      v=jsonb_set(v,'{briefing}',jsonb_build_object('day',day_key,'ids',arr));
    end if;
  end if;
  if jsonb_typeof(v->'region') is distinct from 'string' or length(v->>'region') not between 1 and 80 then raise exception 'Invalid region' using errcode='22023'; end if;
  for o in select value from jsonb_array_elements(p_operations) loop
    f=o->>'field';op=o->>'op';item=o->>'value';
    if jsonb_typeof(o->'value') is distinct from 'string' or length(item) not between 1 and 120 then raise exception 'Invalid operation' using errcode='22023';end if;
    if f='region' and op='set' and length(item)<=80 then v=jsonb_set(v,'{region}',to_jsonb(item));
    elsif f='briefing' and op='add' then
      day_key=o->>'day';if day_key is null or day_key!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid day' using errcode='22023';end if;
      if day_key>=coalesce(v->'briefing'->>'day','') then
        arr=case when day_key=v->'briefing'->>'day' then v->'briefing'->'ids' else '[]'::jsonb end;
        if not (arr ? item) and jsonb_array_length(arr)<3 then arr=arr||jsonb_build_array(item);end if;
        v=jsonb_set(v,'{briefing}',jsonb_build_object('day',day_key,'ids',arr));
      end if;
    elsif f in ('interests','read','saved','hidden','followed') and op in ('add','remove') then
      arr=v->f;cap=case when f in ('interests','followed') then 200 else 2000 end;
      if op='remove' then arr=arr-item;
      elsif not(arr ? item) then if jsonb_array_length(arr)>=cap then raise exception 'Preference list full' using errcode='22023';end if;arr=arr||jsonb_build_array(item);end if;
      v=jsonb_set(v,array[f],arr);
    else raise exception 'Invalid operation' using errcode='22023';end if;
  end loop;
  update public.story_reader_preferences set preferences=v,initialized=true,updated_at=clock_timestamp() where user_id=p_user_id;
  return jsonb_build_object('preferences',v,'initialized',true);
end; $$;
revoke all on function public.story_patch_preferences(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.story_patch_preferences(text,jsonb,jsonb) to service_role;

-- Health updates preserve last success even when discoveries overlap; older checks cannot reset current state.
create function public.story_record_source_health(p_rows jsonb) returns void language sql security invoker set search_path=pg_catalog as $$
  insert into public.story_source_health(source_key,status,checked_at,last_success_at,error,candidate_count)
  select source_key,status,checked_at,case when status='ok' then checked_at end,error,candidate_count
  from jsonb_to_recordset(p_rows) as x(source_key text,status text,checked_at timestamptz,error text,candidate_count integer)
  on conflict(source_key) do update set
    status=case when excluded.checked_at>=story_source_health.checked_at then excluded.status else story_source_health.status end,
    checked_at=greatest(excluded.checked_at,story_source_health.checked_at),
    last_success_at=greatest(excluded.last_success_at,story_source_health.last_success_at),
    error=case when excluded.checked_at>=story_source_health.checked_at then excluded.error else story_source_health.error end,
    candidate_count=case when excluded.checked_at>=story_source_health.checked_at then excluded.candidate_count else story_source_health.candidate_count end;
$$;
revoke all on function public.story_record_source_health(jsonb) from public,anon,authenticated;
grant execute on function public.story_record_source_health(jsonb) to service_role;
-- Source suggestions are a private, rate-limited inbox. A submission never starts a network request.
create table public.story_source_suggestions (
 id uuid primary key default gen_random_uuid(),
 user_id text not null check (length(user_id) between 1 and 200),
 url text not null check (length(url) between 9 and 2048 and url like 'https://%'),
 reason text not null check (length(reason) between 1 and 500),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by text,
 unique(user_id,url)
);
create index story_source_suggestions_pending_idx on public.story_source_suggestions(created_at desc) where status='pending';
create table public.story_source_controls (
 source_key text primary key check(length(source_key) between 1 and 80),
 enabled boolean not null, changed_by text not null, changed_at timestamptz not null default now()
);
alter table public.story_source_suggestions enable row level security;
alter table public.story_source_controls enable row level security;
revoke all on public.story_source_suggestions,public.story_source_controls from public,anon,authenticated;
grant select,insert,update on public.story_source_suggestions,public.story_source_controls to service_role;
create function public.story_suggest_source(p_user_id text,p_url text,p_reason text) returns uuid
language plpgsql security invoker set search_path=pg_catalog as $$
declare existing uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id, 19475));
 select id into existing from public.story_source_suggestions where user_id=p_user_id and url=p_url;
 if existing is not null then return existing; end if;
 if (select count(*) from public.story_source_suggestions where user_id=p_user_id and created_at>now()-interval '1 day')>=10 then
   raise exception 'Daily suggestion limit reached' using errcode='22023';
 end if;
 insert into public.story_source_suggestions(user_id,url,reason) values(p_user_id,p_url,p_reason) returning id into existing;
 return existing;
end; $$;
revoke all on function public.story_suggest_source(text,text,text) from public,anon,authenticated;
grant execute on function public.story_suggest_source(text,text,text) to service_role;

commit;
