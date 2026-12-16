-- Conference search for the chat route, and the bridge that puts the 24
-- conference categories under the 12 Finder taxonomy domains.
--
-- Additive only: one table, two functions, one index. Nothing existing is
-- altered, so the preview app is unaffected.

-- 1. The bridge ------------------------------------------------------------

create table if not exists public.conference_category_bridge (
  category text primary key,
  domain   text not null,
  note     text,
  created_at timestamptz not null default now()
);

comment on table public.conference_category_bridge is
  'Maps conference_index.category (24 values) onto finder_taxonomy domains (12).';

insert into public.conference_category_bridge (category, domain, note) values
  ('Agriculture and Food Science',      'Physical and Life Sciences',      null),
  ('AI',                                'Engineering and Technology',      null),
  ('Architecture and Urban Planning',   'Engineering and Technology',      null),
  ('Arts Culture and Languages',        'Social Sciences and Humanities',  null),
  ('Business and Economics',            'Business and Economics',          null),
  ('Computer Science and IT',           'Engineering and Technology',      null),
  ('Earth and Climate Science',         'Physical and Life Sciences',      null),
  ('Education',                         'Education',                       null),
  ('Energy and Renewables',             'Engineering and Technology',      null),
  ('Engineering',                       'Engineering and Technology',      null),
  ('Environmental Sciences',            'Physical and Life Sciences',      null),
  ('Green and Sustainability',          'Interdisciplinary',               null),
  ('Interdisciplinary',                 'Interdisciplinary',               null),
  ('Law',                               'Law',                             null),
  ('Life Science',                      'Physical and Life Sciences',      null),
  ('Materials and Nanotechnology',      'Engineering and Technology',      null),
  ('Mathematics and Statistics',        'Mathematics and Statistics',      null),
  ('Medical',                           'Health and Medicine',             null),
  ('Pharmacy',                          'Health and Medicine',             null),
  ('Physical Sciences',                 'Physical and Life Sciences',      null),
  ('Psychology and Neuroscience',       'Social Sciences and Humanities',  'Could also sit under Health and Medicine'),
  ('Social Sciences and Humanities',    'Social Sciences and Humanities',  null),
  ('Space and Astronomy',               'Physical and Life Sciences',      null),
  ('Sports Science',                    'Sports Science',                  null)
on conflict (category) do update
  set domain = excluded.domain,
      note   = excluded.note;

-- 2. One immutable vector, so the index and the query can never drift apart --

create or replace function public.conference_search_vector(
  p_title text, p_subtopic text, p_category text, p_discipline text,
  p_city text, p_state text, p_country text, p_organizer text
) returns tsvector
language sql immutable parallel safe as $$
  select to_tsvector('english',
    coalesce(p_title, '')      || ' ' || coalesce(p_subtopic, '')  || ' ' ||
    coalesce(p_category, '')   || ' ' || coalesce(p_discipline, '')|| ' ' ||
    coalesce(p_city, '')       || ' ' || coalesce(p_state, '')     || ' ' ||
    coalesce(p_country, '')    || ' ' || coalesce(p_organizer, ''));
$$;

create index if not exists conference_index_fts_idx
  on public.conference_index
  using gin (public.conference_search_vector(
    title, subtopic, category, discipline, city, state_province, country_name, organizer_name
  ));

-- 3. The search the chat calls --------------------------------------------

create or replace function public.search_conferences(
  p_query    text    default null,
  p_country  text    default null,
  p_category text    default null,
  p_domain   text    default null,
  p_upcoming boolean default true,
  p_limit    integer default 10
) returns jsonb
language plpgsql stable as $$
declare
  v_q    text    := nullif(trim(coalesce(p_query, '')), '');
  v_tsq  tsquery;
  v_rows jsonb;
  v_lim  integer := greatest(1, least(50, coalesce(p_limit, 10)));
begin
  if v_q is not null then
    v_tsq := websearch_to_tsquery('english', v_q);
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.rank desc, t.starts_on asc), '[]'::jsonb)
    into v_rows
  from (
    select ci.id, ci.title, ci.category, b.domain, ci.starts_on, ci.ends_on,
           ci.submission_deadline, ci.city, ci.state_province, ci.country_name,
           ci.delivery_mode, ci.organizer_name, ci.official_url, ci.evidence_status,
           case when v_tsq is null then 0::real
                else ts_rank(public.conference_search_vector(
                       ci.title, ci.subtopic, ci.category, ci.discipline,
                       ci.city, ci.state_province, ci.country_name, ci.organizer_name), v_tsq)
           end as rank
    from public.conference_index ci
    left join public.conference_category_bridge b on b.category = ci.category
    where ci.is_active
      and (not coalesce(p_upcoming, true) or ci.starts_on >= current_date)
      and (p_country  is null or ci.country_code = upper(p_country))
      and (p_category is null or ci.category = p_category)
      and (p_domain   is null or b.domain = p_domain)
      and (v_tsq is null or public.conference_search_vector(
             ci.title, ci.subtopic, ci.category, ci.discipline,
             ci.city, ci.state_province, ci.country_name, ci.organizer_name) @@ v_tsq)
    order by rank desc, ci.starts_on asc
    limit v_lim
  ) t;

  -- A name the dictionary does not know ("IIT Madras", a city, an organiser)
  -- still has to find something: fall back to a substring match.
  if v_rows = '[]'::jsonb and v_q is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.starts_on asc), '[]'::jsonb)
      into v_rows
    from (
      select ci.id, ci.title, ci.category, b.domain, ci.starts_on, ci.ends_on,
             ci.submission_deadline, ci.city, ci.state_province, ci.country_name,
             ci.delivery_mode, ci.organizer_name, ci.official_url, ci.evidence_status,
             0::real as rank
      from public.conference_index ci
      left join public.conference_category_bridge b on b.category = ci.category
      where ci.is_active
        and (not coalesce(p_upcoming, true) or ci.starts_on >= current_date)
        and (p_country  is null or ci.country_code = upper(p_country))
        and (p_category is null or ci.category = p_category)
        and (p_domain   is null or b.domain = p_domain)
        and (ci.title ilike '%' || v_q || '%'
          or ci.city ilike '%' || v_q || '%'
          or ci.organizer_name ilike '%' || v_q || '%')
      order by ci.starts_on asc
      limit v_lim
    ) t;
  end if;

  return jsonb_build_object(
    'query', v_q,
    'count', jsonb_array_length(v_rows),
    'conferences', v_rows
  );
end $$;

grant execute on function public.search_conferences(text, text, text, text, boolean, integer) to anon, authenticated, service_role;
