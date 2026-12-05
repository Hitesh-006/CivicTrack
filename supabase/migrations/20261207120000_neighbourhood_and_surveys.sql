-- Phase 9: neighbourhood health and surveys.
--
-- * area_health() computes the Civic Health Index for a circle around a point, from public issues only.
--   The formula is fixed here and shown on the page; with fewer than 5 issues published in the last
--   180 days there is no score. area_trend() gives six months of reported and resolved counts.
-- * Moderators create short surveys (up to 5 questions) for an area. Residents whose home place is in
--   that area answer once. Answers are stored without the person's id; who answered is kept separately,
--   only to stop double answers. Results are shown as totals, and only once 5 people have answered.
-- As before, tables are closed to the API roles and all access is through functions.

-- ---------------------------------------------------------------------------
-- Civic Health Index
-- ---------------------------------------------------------------------------
create function private.check_area(p_lat double precision, p_lng double precision, p_radius_m integer)
returns extensions.geography
language plpgsql immutable set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or p_lat = 'NaN' or p_lng = 'NaN' or p_radius_m is null or p_radius_m not in (500, 1000, 2000, 5000) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
end;
$$;
revoke execute on function private.check_area(double precision, double precision, integer) from public;

create function public.area_health(p_lat double precision, p_lng double precision, p_radius_m integer default 2000)
returns table (
  published integer, resolved integer, open_now integer, overdue_now integer,
  median_fix_days numeric, recurrences integer,
  fix_rate_score integer, speed_score integer, backlog_score integer, recurrence_score integer,
  score integer, open_by_category jsonb, oldest_open jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  here extensions.geography := private.check_area(p_lat, p_lng, p_radius_m);
  since timestamptz := now() - interval '180 days';
  v_weight numeric := 0;
  v_sum numeric := 0;
begin
  select
    count(*) filter (where a.pub_at > since)::int,
    count(*) filter (where a.pub_at > since and a.status = 'RESOLVED')::int,
    count(*) filter (where a.status <> 'RESOLVED')::int,
    count(*) filter (where a.status <> 'RESOLVED' and a.pub_at < now() - interval '30 days')::int,
    round((percentile_cont(0.5) within group (order by extract(epoch from a.resolved_at - a.pub_at) / 86400.0)
           filter (where a.pub_at > since and a.status = 'RESOLVED' and a.resolved_at is not null))::numeric, 1),
    count(*) filter (where a.pub_at > since and a.recurrence_of is not null)::int
  into published, resolved, open_now, overdue_now, median_fix_days, recurrences
  from (
    select i.status, i.resolved_at, i.recurrence_of, coalesce(i.reviewed_at, i.created_at) as pub_at
    from public.issues i
    where private.is_public_status(i.status) and extensions.st_dwithin(i.location, here, p_radius_m)
  ) a;

  -- Fix rate (40 %): share of issues published in the window that are now resolved.
  fix_rate_score := case when published > 0 then round(100.0 * resolved / published) end;
  -- Fix speed (20 %): median days from publication to confirmed fix; 7 days or less scores 100, 90 or more scores 0.
  speed_score := case when median_fix_days is not null
                      then round(greatest(0, least(100, 100.0 * (90 - median_fix_days) / 83))) end;
  -- Backlog (25 %): share of open issues that are not overdue (open more than 30 days).
  backlog_score := case when open_now = 0 then 100 else round(100.0 * (open_now - overdue_now) / open_now) end;
  -- Recurrence (15 %): share of issues published in the window that are not a problem coming back.
  recurrence_score := case when published > 0 then round(100.0 * (published - recurrences) / published) end;

  -- Parts with no data are left out and the remaining weights are scaled up.
  if published >= 5 then
    if fix_rate_score is not null then v_sum := v_sum + 40 * fix_rate_score; v_weight := v_weight + 40; end if;
    if speed_score is not null then v_sum := v_sum + 20 * speed_score; v_weight := v_weight + 20; end if;
    v_sum := v_sum + 25 * backlog_score; v_weight := v_weight + 25;
    if recurrence_score is not null then v_sum := v_sum + 15 * recurrence_score; v_weight := v_weight + 15; end if;
    score := round(v_sum / v_weight);
  end if;

  select coalesce(jsonb_object_agg(c.category, c.n), '{}'::jsonb) into open_by_category
  from (
    select i.category, count(*)::int as n
    from public.issues i
    where private.is_public_status(i.status) and i.status <> 'RESOLVED'
      and extensions.st_dwithin(i.location, here, p_radius_m)
    group by i.category
  ) c;

  select coalesce(jsonb_agg(o order by o.published_at, o.id), '[]'::jsonb) into oldest_open
  from (
    select i.id, i.title, i.category, i.severity, i.status, coalesce(i.reviewed_at, i.created_at) as published_at
    from public.issues i
    where private.is_public_status(i.status) and i.status <> 'RESOLVED'
      and extensions.st_dwithin(i.location, here, p_radius_m)
    order by coalesce(i.reviewed_at, i.created_at), i.id
    limit 5
  ) o;
  return next;
end;
$$;

-- Issues published and fixes confirmed per calendar month (UTC), for the last six months including this one.
create function public.area_trend(p_lat double precision, p_lng double precision, p_radius_m integer default 2000)
returns table (month date, reported integer, resolved integer)
language sql stable security definer set search_path = ''
as $$
  with here as (select private.check_area(p_lat, p_lng, p_radius_m) as g),
  area as (
    select coalesce(i.reviewed_at, i.created_at) as pub_at, i.resolved_at, i.status
    from public.issues i, here
    where private.is_public_status(i.status) and extensions.st_dwithin(i.location, here.g, p_radius_m)
  ),
  months as (
    select generate_series(date_trunc('month', now() at time zone 'UTC') - interval '5 months',
                           date_trunc('month', now() at time zone 'UTC'), interval '1 month')::date as m
  )
  select m.m,
         (select count(*)::int from area a where date_trunc('month', a.pub_at at time zone 'UTC')::date = m.m),
         (select count(*)::int from area a where a.status = 'RESOLVED'
            and date_trunc('month', a.resolved_at at time zone 'UTC')::date = m.m)
  from months m
  order by m.m
$$;

-- ---------------------------------------------------------------------------
-- Surveys
-- ---------------------------------------------------------------------------
create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 5 and 120 and title = btrim(title)),
  description text check (description is null or (char_length(description) between 1 and 500 and description = btrim(description))),
  area_label text not null check (char_length(area_label) between 2 and 100 and area_label = btrim(area_label)),
  center extensions.geography(point, 4326) not null,
  radius_m integer not null check (radius_m between 500 and 20000),
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint surveys_window check (closes_at >= opens_at and closes_at <= opens_at + interval '60 days')
);
create index surveys_center_idx on public.surveys using gist (center);

create table public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys (id) on delete cascade,
  ordinal smallint not null check (ordinal between 1 and 5),
  prompt text not null check (char_length(prompt) between 5 and 200 and prompt = btrim(prompt)),
  kind text not null check (kind in ('rating', 'choice')),
  options text[] check ((kind = 'rating' and options is null) or (kind = 'choice' and cardinality(options) between 2 and 6)),
  unique (survey_id, ordinal)
);

-- Who has answered: used only to allow one answer per person.
create table public.survey_responses (
  survey_id uuid not null references public.surveys (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (survey_id, user_id)
);

-- What was answered: no user id and no time, so answers cannot be joined back to a person.
create table public.survey_answers (
  survey_id uuid not null references public.surveys (id) on delete cascade,
  question_id uuid not null references public.survey_questions (id) on delete cascade,
  value smallint not null check (value between 0 and 5)
);
create index survey_answers_question_idx on public.survey_answers (question_id);

alter table public.surveys enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_responses enable row level security;
alter table public.survey_answers enable row level security;
revoke all on public.surveys, public.survey_questions, public.survey_responses, public.survey_answers
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.surveys, public.survey_questions, public.survey_responses, public.survey_answers to service_role;

-- The caller's home place, if set.
create function private.my_home()
returns extensions.geography
language sql stable security definer set search_path = ''
as $$
  select extensions.st_setsrid(extensions.st_makepoint(p.home_lng, p.home_lat), 4326)::extensions.geography
  from public.profiles p
  where p.id = auth.uid() and p.home_lat is not null
$$;

create function private.survey_in_my_area(p_survey uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.surveys s
    where s.id = p_survey and extensions.st_dwithin(s.center, private.my_home(), s.radius_m)
  )
$$;
revoke execute on function private.my_home(), private.survey_in_my_area(uuid) from public;

create function public.create_survey(
  p_title text, p_description text, p_area_label text,
  p_lat double precision, p_lng double precision, p_radius_m integer, p_days integer, p_questions jsonb
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_q jsonb;
  v_pos smallint := 0;
  v_kind text;
  v_prompt text;
  v_options text[];
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or p_radius_m is null or p_radius_m not between 500 and 20000
     or p_days is null or p_days not between 1 and 60
     or p_questions is null or jsonb_typeof(p_questions) <> 'array'
     or jsonb_array_length(p_questions) not between 1 and 5 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 11));
  if (select count(*) from public.surveys where created_by = v_uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;

  begin
    insert into public.surveys (title, description, area_label, center, radius_m, closes_at, created_by)
    values (btrim(coalesce(p_title, '')), nullif(btrim(coalesce(p_description, '')), ''), btrim(coalesce(p_area_label, '')),
            extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
            p_radius_m, now() + make_interval(days => p_days), v_uid)
    returning id into v_id;

    for v_q in select value from jsonb_array_elements(p_questions) loop
      v_pos := v_pos + 1;
      v_kind := v_q ->> 'kind';
      v_prompt := btrim(coalesce(v_q ->> 'prompt', ''));
      v_options := null;
      if v_kind = 'choice' then
        if jsonb_typeof(v_q -> 'options') <> 'array' then
          raise exception 'invalid_input' using errcode = '22023';
        end if;
        select array_agg(btrim(o) order by n) into v_options
        from jsonb_array_elements_text(v_q -> 'options') with ordinality as t(o, n);
        if exists (select 1 from unnest(v_options) o where char_length(o) not between 1 and 60)
           or (select count(distinct lower(o)) from unnest(v_options) o) <> cardinality(v_options) then
          raise exception 'invalid_input' using errcode = '22023';
        end if;
      end if;
      insert into public.survey_questions (survey_id, ordinal, prompt, kind, options)
      values (v_id, v_pos, v_prompt, v_kind, v_options);
    end loop;
  exception when check_violation or not_null_violation then
    raise exception 'invalid_input' using errcode = '22023';
  end;

  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'survey_created', pg_catalog.jsonb_build_object('survey_id', v_id, 'title', btrim(p_title)));
  return v_id;
end;
$$;

create function public.close_survey(p_survey uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.surveys set closes_at = now()
  where id = p_survey and closes_at > now();
  if not found then
    raise exception 'not_open' using errcode = '55000';
  end if;
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'survey_closed', pg_catalog.jsonb_build_object('survey_id', p_survey));
end;
$$;

-- Residents see surveys covering their home place (open, or closed in the last 90 days).
-- Moderators see every survey from the last 180 days.
create function public.surveys_for_me()
returns table (
  id uuid, title text, description text, area_label text, opens_at timestamptz, closes_at timestamptz,
  is_open boolean, in_my_area boolean, answered boolean, response_count integer, questions jsonb
)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.title, s.description, s.area_label, s.opens_at, s.closes_at,
         s.closes_at > now(),
         coalesce(extensions.st_dwithin(s.center, private.my_home(), s.radius_m), false),
         exists (select 1 from public.survey_responses r where r.survey_id = s.id and r.user_id = auth.uid()),
         (select count(*)::int from public.survey_responses r where r.survey_id = s.id),
         (select jsonb_agg(jsonb_build_object('id', q.id, 'ordinal', q.ordinal, 'prompt', q.prompt,
                                              'kind', q.kind, 'options', q.options) order by q.ordinal)
            from public.survey_questions q where q.survey_id = s.id)
  from public.surveys s
  where auth.uid() is not null
    and ((private.is_moderator() and s.created_at > now() - interval '180 days')
         or (extensions.st_dwithin(s.center, private.my_home(), s.radius_m)
             and s.closes_at > now() - interval '90 days'))
  order by (s.closes_at > now()) desc, s.closes_at desc, s.id
  limit 50
$$;

create function public.answer_survey(p_survey uuid, p_answers jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_survey public.surveys%rowtype;
  v_q public.survey_questions%rowtype;
  v_value integer;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_survey from public.surveys where id = p_survey for share;
  if not found or not private.survey_in_my_area(p_survey) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_survey.closes_at <= now() then
    raise exception 'closed' using errcode = '55000';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- Every question must be answered, and nothing else may be sent.
  if exists (select 1 from jsonb_object_keys(p_answers) k
             where not exists (select 1 from public.survey_questions q where q.survey_id = p_survey and q.id::text = k)) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  insert into public.survey_responses (survey_id, user_id) values (p_survey, v_uid)
  on conflict do nothing;
  if not found then
    raise exception 'already_answered' using errcode = '55000';
  end if;

  for v_q in select * from public.survey_questions where survey_id = p_survey order by ordinal loop
    if jsonb_typeof(p_answers -> v_q.id::text) is distinct from 'number' then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    begin
      v_value := (p_answers ->> v_q.id::text)::integer;
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
    if (v_q.kind = 'rating' and v_value not between 1 and 5)
       or (v_q.kind = 'choice' and v_value not between 0 and cardinality(v_q.options) - 1)
       or (p_answers ->> v_q.id::text)::numeric <> v_value then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    insert into public.survey_answers (survey_id, question_id, value) values (p_survey, v_q.id, v_value);
  end loop;
end;
$$;

-- Totals per question. Shown once at least 5 people answered, to people in the area who answered or
-- after the survey closed, and to moderators.
create function public.survey_results(p_survey uuid)
returns table (question_id uuid, ordinal smallint, prompt text, kind text, options text[], counts integer[], average numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_survey public.surveys%rowtype;
  v_mod boolean := private.is_moderator();
  v_responses integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_survey from public.surveys s where s.id = p_survey;
  if not found or not (v_mod or private.survey_in_my_area(p_survey)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not v_mod and v_survey.closes_at > now()
     and not exists (select 1 from public.survey_responses r where r.survey_id = p_survey and r.user_id = auth.uid()) then
    raise exception 'answer_first' using errcode = '42501';
  end if;
  select count(*) into v_responses from public.survey_responses r where r.survey_id = p_survey;
  if v_responses < 5 then
    raise exception 'too_few' using errcode = '55000';
  end if;

  return query
    select q.id, q.ordinal, q.prompt, q.kind, q.options,
           (select array_agg((select count(*)::int from public.survey_answers a where a.question_id = q.id and a.value = v) order by v)
              from generate_series(case q.kind when 'rating' then 1 else 0 end,
                                   case q.kind when 'rating' then 5 else cardinality(q.options) - 1 end) v),
           case when q.kind = 'rating'
                then (select round(avg(a.value), 1) from public.survey_answers a where a.question_id = q.id) end
    from public.survey_questions q
    where q.survey_id = p_survey
    order by q.ordinal;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.area_health(double precision, double precision, integer), public.area_trend(double precision, double precision, integer),
  public.create_survey(text, text, text, double precision, double precision, integer, integer, jsonb),
  public.close_survey(uuid), public.surveys_for_me(), public.answer_survey(uuid, jsonb), public.survey_results(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.area_health(double precision, double precision, integer), public.area_trend(double precision, double precision, integer)
  to anon, authenticated;
grant execute on function
  public.create_survey(text, text, text, double precision, double precision, integer, integer, jsonb),
  public.close_survey(uuid), public.surveys_for_me(), public.answer_survey(uuid, jsonb), public.survey_results(uuid)
  to authenticated;
