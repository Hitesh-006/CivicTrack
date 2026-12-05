-- Wards, role management, editing and withdrawing reports, and orphan-photo cleanup support.
--
-- Wards: official boundaries are loaded by a separate data migration. Every report is linked to the
-- ward containing its pin (a trigger keeps this up to date), so ward figures count each report once.
-- The map draws ward outlines from `wards.outline` (simplified) and colours them from `ward_stats`.
-- Areas outside loaded wards keep the square grid.

-- ---------------------------------------------------------------------------
-- Wards
-- ---------------------------------------------------------------------------
create table public.wards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 1 and 40),
  number integer check (number > 0),
  name text not null check (char_length(name) between 1 and 120),
  corporation text check (corporation is null or char_length(corporation) between 2 and 120),
  city text not null check (char_length(city) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  boundary extensions.geography(multipolygon, 4326) not null,
  -- Simplified GeoJSON geometry for drawing, filled in by a trigger.
  outline jsonb not null default '{}'::jsonb,
  -- [min_lng, min_lat, max_lng, max_lat]
  bbox double precision[] not null default '{}',
  source text not null check (char_length(source) between 2 and 300),
  valid_from date,
  created_at timestamptz not null default now()
);
create index wards_boundary_idx on public.wards using gist (boundary);
alter table public.wards enable row level security;
revoke all on public.wards from public, anon, authenticated;
grant select, insert, update, delete on public.wards to service_role;

create function private.ward_outline()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  g extensions.geometry := new.boundary::extensions.geometry;
begin
  -- About 10 m of tolerance: invisible at city zoom, and keeps the map download small.
  new.outline := extensions.st_asgeojson(extensions.st_simplifypreservetopology(g, 0.0001), 6)::jsonb;
  new.bbox := array[extensions.st_xmin(g), extensions.st_ymin(g), extensions.st_xmax(g), extensions.st_ymax(g)];
  return new;
end;
$$;
revoke execute on function private.ward_outline() from public;
create trigger wards_outline
  before insert or update of boundary on public.wards
  for each row execute function private.ward_outline();

alter table public.issues add column ward_id uuid references public.wards (id) on delete set null;
create index issues_ward_idx on public.issues (ward_id);

create function private.ward_at(p_location extensions.geography)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select w.id from public.wards w
  where extensions.st_covers(w.boundary, p_location)
  order by w.valid_from desc nulls last, w.code
  limit 1
$$;
revoke execute on function private.ward_at(extensions.geography) from public;

create function private.issue_ward()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.ward_id := private.ward_at(new.location);
  return new;
end;
$$;
revoke execute on function private.issue_ward() from public;
create trigger issues_ward
  before insert or update of location on public.issues
  for each row execute function private.issue_ward();

-- Called after ward data is loaded or changed, to link existing reports.
create function private.assign_wards()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.issues i set ward_id = private.ward_at(i.location)
  where i.ward_id is distinct from private.ward_at(i.location);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function private.assign_wards() from public;

-- Ward shapes for the map. They change only when boundaries are reloaded, so the app caches them.
create function public.ward_outlines()
returns table (id uuid, code text, number integer, name text, corporation text, city text, outline jsonb, bbox double precision[])
language sql stable security definer set search_path = ''
as $$
  select w.id, w.code, w.number, w.name, w.corporation, w.city, w.outline, w.bbox
  from public.wards w
  order by w.city, w.corporation, w.number, w.code
$$;

-- Per-ward counts, with the same rules as the square grid (open, fixed in the last year, share from 3).
create function public.ward_stats(
  categories public.issue_category[] default null,
  min_severity smallint default null
)
returns table (
  ward_id uuid, open_count integer, overdue_count integer, fixed_count integer,
  worst_severity smallint, fixed_share integer
)
language sql stable security definer set search_path = ''
as $$
  select i.ward_id,
         count(*) filter (where i.status <> 'RESOLVED')::int,
         count(*) filter (where i.status <> 'RESOLVED' and coalesce(i.reviewed_at, i.created_at) < now() - interval '30 days')::int,
         count(*) filter (where i.status = 'RESOLVED')::int,
         max(i.severity) filter (where i.status <> 'RESOLVED'),
         case when count(*) >= 3 then round(100.0 * count(*) filter (where i.status = 'RESOLVED') / count(*))::int end
  from public.issues i
  where i.ward_id is not null
    and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RECURRING', 'RESOLVED')
    and (i.status <> 'RESOLVED' or i.resolved_at > now() - interval '365 days')
    and (categories is null or i.category = any (categories))
    and (min_severity is null or i.severity >= min_severity)
  group by i.ward_id
$$;

create function public.ward_for_point(p_lat double precision, p_lng double precision)
returns table (id uuid, code text, number integer, name text, corporation text, city text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or p_lat = 'NaN' or p_lng = 'NaN' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select w.id, w.code, w.number, w.name, w.corporation, w.city
    from public.wards w
    where w.id = private.ward_at(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography);
end;
$$;

-- The square grid can leave out reports already shown in a ward, so nothing is counted twice.
drop function public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint);
create function public.area_grid(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  cell_deg double precision,
  categories public.issue_category[] default null,
  min_severity smallint default null,
  outside_wards boolean default false
)
returns table (
  cell_x integer, cell_y integer, open_count integer, overdue_count integer, fixed_count integer,
  worst_severity smallint, fixed_share integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if min_lat is null or min_lng is null or max_lat is null or max_lng is null
     or min_lat < -90 or max_lat > 90 or min_lng < -180 or max_lng > 180
     or min_lat > max_lat or min_lng > max_lng
     or cell_deg is null or cell_deg not in (1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.015625)
     or max_lat - min_lat > 40 or max_lng - min_lng > 60
     or ((max_lat - min_lat) / cell_deg) * ((max_lng - min_lng) / cell_deg) > 10000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  return query
    select c.x, c.y,
           count(*) filter (where c.status <> 'RESOLVED')::int,
           count(*) filter (where c.status <> 'RESOLVED' and c.pub_at < now() - interval '30 days')::int,
           count(*) filter (where c.status = 'RESOLVED')::int,
           max(c.severity) filter (where c.status <> 'RESOLVED'),
           case when count(*) >= 3
                then round(100.0 * count(*) filter (where c.status = 'RESOLVED') / count(*))::int end
    from (
      select floor(extensions.st_x(i.location::extensions.geometry) / cell_deg)::int as x,
             floor(extensions.st_y(i.location::extensions.geometry) / cell_deg)::int as y,
             i.status, i.severity, coalesce(i.reviewed_at, i.created_at) as pub_at
      from public.issues i
      where extensions.st_intersects(
              i.location::extensions.geometry,
              extensions.st_makeenvelope(min_lng, min_lat, max_lng, max_lat, 4326))
        and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RECURRING', 'RESOLVED')
        and (i.status <> 'RESOLVED' or i.resolved_at > now() - interval '365 days')
        and (categories is null or i.category = any (categories))
        and (min_severity is null or i.severity >= min_severity)
        and (not coalesce(outside_wards, false) or i.ward_id is null)
    ) c
    group by c.x, c.y
    order by c.y, c.x;
end;
$$;

-- The public issues in a circle or in a ward.
create function private.area_issues(p_here extensions.geography, p_radius_m integer, p_ward uuid)
returns table (
  id uuid, title text, category public.issue_category, severity smallint, status public.issue_status,
  resolved_at timestamptz, recurrence_of uuid, pub_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.title, i.category, i.severity, i.status, i.resolved_at, i.recurrence_of, coalesce(i.reviewed_at, i.created_at)
  from public.issues i
  where private.is_public_status(i.status)
    and case when p_ward is not null then i.ward_id = p_ward
             else extensions.st_dwithin(i.location, p_here, p_radius_m) end
$$;
revoke execute on function private.area_issues(extensions.geography, integer, uuid) from public;

-- Civic Health Index for a circle or for a ward: one implementation, so both always agree.
create function private.health_of(p_here extensions.geography, p_radius_m integer, p_ward uuid)
returns table (
  published integer, resolved integer, open_now integer, overdue_now integer,
  median_fix_days numeric, recurrences integer,
  fix_rate_score integer, speed_score integer, backlog_score integer, recurrence_score integer,
  score integer, open_by_category jsonb, oldest_open jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
declare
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
  from private.area_issues(p_here, p_radius_m, p_ward) a;

  fix_rate_score := case when published > 0 then round(100.0 * resolved / published) end;
  speed_score := case when median_fix_days is not null
                      then round(greatest(0, least(100, 100.0 * (90 - median_fix_days) / 83))) end;
  backlog_score := case when open_now = 0 then 100 else round(100.0 * (open_now - overdue_now) / open_now) end;
  recurrence_score := case when published > 0 then round(100.0 * (published - recurrences) / published) end;

  if published >= 5 then
    if fix_rate_score is not null then v_sum := v_sum + 40 * fix_rate_score; v_weight := v_weight + 40; end if;
    if speed_score is not null then v_sum := v_sum + 20 * speed_score; v_weight := v_weight + 20; end if;
    v_sum := v_sum + 25 * backlog_score; v_weight := v_weight + 25;
    if recurrence_score is not null then v_sum := v_sum + 15 * recurrence_score; v_weight := v_weight + 15; end if;
    score := round(v_sum / v_weight);
  end if;

  select coalesce(jsonb_object_agg(c.category, c.n), '{}'::jsonb) into open_by_category
  from (select a.category, count(*)::int as n from private.area_issues(p_here, p_radius_m, p_ward) a where a.status <> 'RESOLVED' group by a.category) c;

  select coalesce(jsonb_agg(o order by o.published_at, o.id), '[]'::jsonb) into oldest_open
  from (
    select a.id, a.title, a.category, a.severity, a.status, a.pub_at as published_at
    from private.area_issues(p_here, p_radius_m, p_ward) a
    where a.status <> 'RESOLVED'
    order by a.pub_at, a.id
    limit 5
  ) o;
  return next;
end;
$$;
revoke execute on function private.health_of(extensions.geography, integer, uuid) from public;

create or replace function public.area_health(p_lat double precision, p_lng double precision, p_radius_m integer default 2000)
returns table (
  published integer, resolved integer, open_now integer, overdue_now integer,
  median_fix_days numeric, recurrences integer,
  fix_rate_score integer, speed_score integer, backlog_score integer, recurrence_score integer,
  score integer, open_by_category jsonb, oldest_open jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  return query select * from private.health_of(private.check_area(p_lat, p_lng, p_radius_m), p_radius_m, null);
end;
$$;

create function public.ward_health(p_ward uuid)
returns table (
  published integer, resolved integer, open_now integer, overdue_now integer,
  median_fix_days numeric, recurrences integer,
  fix_rate_score integer, speed_score integer, backlog_score integer, recurrence_score integer,
  score integer, open_by_category jsonb, oldest_open jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.wards where id = p_ward) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return query select * from private.health_of(null, null, p_ward);
end;
$$;

create function public.ward_trend(p_ward uuid)
returns table (month date, reported integer, resolved integer)
language sql stable security definer set search_path = ''
as $$
  with area as (
    select coalesce(i.reviewed_at, i.created_at) as pub_at, i.resolved_at, i.status
    from public.issues i
    where private.is_public_status(i.status) and i.ward_id = p_ward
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
-- Role management (admins)
-- ---------------------------------------------------------------------------
create function public.staff_list()
returns table (user_id uuid, display_name text, email text, roles public.app_role[], since timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_role('admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select r.user_id, p.display_name, u.email::text, array_agg(r.role order by r.role), min(r.granted_at)
    from public.user_roles r
    join auth.users u on u.id = r.user_id
    left join public.profiles p on p.id = r.user_id
    group by r.user_id, p.display_name, u.email
    order by min(r.granted_at), r.user_id;
end;
$$;

create function public.grant_role(p_email text, p_role public.app_role)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid;
begin
  if auth.uid() is null or not private.has_role('admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_email is null or p_role is null or char_length(btrim(p_email)) not between 3 and 320 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email));
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.user_roles (user_id, role) values (v_user, p_role) on conflict do nothing;
  if not found then
    raise exception 'already_has_role' using errcode = '55000';
  end if;
  return v_user;
end;
$$;

create function public.revoke_role(p_user uuid, p_role public.app_role)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_role('admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- An admin cannot remove their own admin role, so the project is never left without one by accident.
  if p_user = auth.uid() and p_role = 'admin' then
    raise exception 'own_admin' using errcode = '42501';
  end if;
  delete from public.user_roles where user_id = p_user and role = p_role;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Editing, resubmitting and withdrawing your own report
-- ---------------------------------------------------------------------------
alter table public.issues add column resubmissions smallint not null default 0 check (resubmissions between 0 and 2);

-- A pending report can be corrected. A rejected one can be corrected and sent back for review,
-- at most twice, unless it was rejected as a duplicate.
create function public.edit_my_report(
  p_issue uuid,
  p_category public.issue_category,
  p_title text,
  p_description text,
  p_severity smallint default null
)
returns public.issue_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''), E' \t\r\n\f');
  v_desc text := nullif(btrim(coalesce(p_description, ''), E' \t\r\n\f'), '');
  v_issue public.issues%rowtype;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_category is null or char_length(v_title) not between 5 and 120
     or (v_desc is not null and char_length(v_desc) > 2000)
     or (p_severity is not null and p_severity not between 1 and 5) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select * into v_issue from public.issues where id = p_issue for update;
  if not found or v_issue.reporter_id is distinct from v_uid then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_issue.status = 'PENDING_REVIEW' then
    update public.issues
    set category = p_category, title = v_title, description = v_desc, severity = p_severity
    where id = p_issue;
    insert into public.audit_logs (actor_id, action, details)
    values (v_uid, 'issue_edited', pg_catalog.jsonb_build_object('issue_id', p_issue));
    return 'PENDING_REVIEW';
  elsif v_issue.status = 'REJECTED' then
    if v_issue.duplicate_of is not null then
      raise exception 'is_duplicate' using errcode = '55000';
    end if;
    if v_issue.resubmissions >= 2 then
      raise exception 'resubmit_limit' using errcode = 'P0001';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 5));
    if (select count(*) from public.issues where reporter_id = v_uid and status = 'PENDING_REVIEW') >= 10 then
      raise exception 'too_many_pending' using errcode = 'P0001';
    end if;
    update public.issues
    set category = p_category, title = v_title, description = v_desc, severity = p_severity,
        status = 'PENDING_REVIEW', moderation_note = null, reviewed_at = null, reviewed_by = null,
        resubmissions = resubmissions + 1
    where id = p_issue;
    insert into public.audit_logs (actor_id, action, details)
    values (v_uid, 'issue_resubmitted',
            pg_catalog.jsonb_build_object('issue_id', p_issue, 'previous_note', v_issue.moderation_note));
    return 'PENDING_REVIEW';
  end if;
  raise exception 'not_editable' using errcode = '55000';
end;
$$;

-- Deletes your own report while it is pending or rejected. Returns its photo paths so the app can
-- remove the files, which the owner may do once they are no longer attached.
create function public.withdraw_my_report(p_issue uuid)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_issue public.issues%rowtype;
  v_paths text[];
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_issue from public.issues where id = p_issue for update;
  if not found or v_issue.reporter_id is distinct from v_uid then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_issue.status not in ('PENDING_REVIEW', 'REJECTED') then
    raise exception 'not_editable' using errcode = '55000';
  end if;
  select coalesce(array_agg(storage_path order by created_at, storage_path), '{}') into v_paths
  from public.issue_images where issue_id = p_issue;
  delete from public.issues where id = p_issue;
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'issue_withdrawn', pg_catalog.jsonb_build_object('issue_id', p_issue, 'status', v_issue.status));
  return v_paths;
end;
$$;

-- ---------------------------------------------------------------------------
-- Orphan photos: uploads never attached to a report or claim. The nightly cleanup job (server key
-- only) lists them here and deletes the files through the Storage API.
-- ---------------------------------------------------------------------------
create function public.orphan_photos(p_limit integer default 500)
returns table (name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.name, o.created_at
  from storage.objects o
  where o.bucket_id = 'issue-images'
    and o.created_at < now() - interval '24 hours'
    and not private.is_attached_image(o.name)
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 500), 1), 1000)
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.ward_outlines(), public.ward_stats(public.issue_category[], smallint), public.ward_for_point(double precision, double precision),
  public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint, boolean),
  public.ward_health(uuid), public.ward_trend(uuid),
  public.staff_list(), public.grant_role(text, public.app_role), public.revoke_role(uuid, public.app_role),
  public.edit_my_report(uuid, public.issue_category, text, text, smallint), public.withdraw_my_report(uuid),
  public.orphan_photos(integer)
  from public, anon, authenticated, service_role;
grant execute on function
  public.ward_outlines(), public.ward_stats(public.issue_category[], smallint), public.ward_for_point(double precision, double precision),
  public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint, boolean),
  public.ward_health(uuid), public.ward_trend(uuid)
  to anon, authenticated;
grant execute on function
  public.staff_list(), public.grant_role(text, public.app_role), public.revoke_role(uuid, public.app_role),
  public.edit_my_report(uuid, public.issue_category, text, text, smallint), public.withdraw_my_report(uuid)
  to authenticated;
grant execute on function public.orphan_photos(integer) to service_role;
