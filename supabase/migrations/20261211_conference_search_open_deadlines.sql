-- Conference search, corrected: "upcoming" now means "you can still submit".
--
-- The first version filtered on starts_on only, so a 2027 conference whose
-- submission closed in October 2026 came back from a question about what is
-- still open. A deadline in the past is the one thing a researcher must never
-- be shown as an opportunity.
--
-- Changes, all inside the function body:
--   * p_upcoming also requires the submission deadline not to have passed;
--     a conference with no recorded deadline is kept, because unknown is not
--     the same as closed.
--   * every row now carries deadline_state (open | closed | unknown) and
--     days_left, so the answer can say "closes in 5 days" instead of guessing.
--   * open deadlines sort first, then unknown, then by start date.
--
-- Additive: same signature, same return shape plus two fields.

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

  select coalesce(jsonb_agg(to_jsonb(t) order by t.rank desc, t.open_rank asc, t.starts_on asc), '[]'::jsonb)
    into v_rows
  from (
    select ci.id, ci.title, ci.category, b.domain, ci.starts_on, ci.ends_on,
           ci.submission_deadline, ci.city, ci.state_province, ci.country_name,
           ci.delivery_mode, ci.organizer_name, ci.official_url, ci.evidence_status,
           case when ci.submission_deadline is null then 'unknown'
                when ci.submission_deadline >= current_date then 'open'
                else 'closed' end as deadline_state,
           case when ci.submission_deadline is null then null
                else (ci.submission_deadline - current_date) end as days_left,
           case when ci.submission_deadline is null then 1
                when ci.submission_deadline >= current_date then 0
                else 2 end as open_rank,
           case when v_tsq is null then 0::real
                else ts_rank(public.conference_search_vector(
                       ci.title, ci.subtopic, ci.category, ci.discipline,
                       ci.city, ci.state_province, ci.country_name, ci.organizer_name), v_tsq)
           end as rank
    from public.conference_index ci
    left join public.conference_category_bridge b on b.category = ci.category
    where ci.is_active
      and (not coalesce(p_upcoming, true)
           or (ci.starts_on >= current_date
               and (ci.submission_deadline is null or ci.submission_deadline >= current_date)))
      and (p_country  is null or ci.country_code = upper(p_country))
      and (p_category is null or ci.category = p_category)
      and (p_domain   is null or b.domain = p_domain)
      and (v_tsq is null or public.conference_search_vector(
             ci.title, ci.subtopic, ci.category, ci.discipline,
             ci.city, ci.state_province, ci.country_name, ci.organizer_name) @@ v_tsq)
    order by rank desc, open_rank asc, ci.starts_on asc
    limit v_lim
  ) t;

  -- A name the dictionary does not know ("IIT Madras", a city, an organiser)
  -- still has to find something: fall back to a substring match.
  if v_rows = '[]'::jsonb and v_q is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.open_rank asc, t.starts_on asc), '[]'::jsonb)
      into v_rows
    from (
      select ci.id, ci.title, ci.category, b.domain, ci.starts_on, ci.ends_on,
             ci.submission_deadline, ci.city, ci.state_province, ci.country_name,
             ci.delivery_mode, ci.organizer_name, ci.official_url, ci.evidence_status,
             case when ci.submission_deadline is null then 'unknown'
                  when ci.submission_deadline >= current_date then 'open'
                  else 'closed' end as deadline_state,
             case when ci.submission_deadline is null then null
                  else (ci.submission_deadline - current_date) end as days_left,
             case when ci.submission_deadline is null then 1
                  when ci.submission_deadline >= current_date then 0
                  else 2 end as open_rank,
             0::real as rank
      from public.conference_index ci
      left join public.conference_category_bridge b on b.category = ci.category
      where ci.is_active
        and (not coalesce(p_upcoming, true)
             or (ci.starts_on >= current_date
                 and (ci.submission_deadline is null or ci.submission_deadline >= current_date)))
        and (p_country  is null or ci.country_code = upper(p_country))
        and (p_category is null or ci.category = p_category)
        and (p_domain   is null or b.domain = p_domain)
        and (ci.title ilike '%' || v_q || '%'
          or ci.city ilike '%' || v_q || '%'
          or ci.organizer_name ilike '%' || v_q || '%')
      order by open_rank asc, ci.starts_on asc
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
