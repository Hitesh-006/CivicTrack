-- Phase 4: a verified-by-search home place on profiles, the issues table and spatial queries.
-- Issues cannot be created by users yet (Phase 5 adds reporting); only approved issues are public.

-- A home place the resident picked from search results. Private, like the rest of the profile.
alter table public.profiles
  add column home_place_ref text check (char_length(home_place_ref) between 1 and 200),
  add column home_lat double precision check (home_lat between -90 and 90),
  add column home_lng double precision check (home_lng between -180 and 180),
  add column home_city text check (char_length(btrim(home_city)) between 1 and 100),
  add column home_country_code text check (home_country_code ~ '^[A-Z]{2}$'),
  add constraint profiles_home_point_complete check ((home_lat is null) = (home_lng is null));

grant update (home_place_ref, home_lat, home_lng, home_city, home_country_code)
  on public.profiles to authenticated;

create type public.issue_category as enum (
  'pothole', 'damaged_road', 'garbage', 'illegal_dumping', 'blocked_drain', 'waterlogging',
  'streetlight', 'footpath', 'water_supply', 'infrastructure_damage', 'other'
);

create type public.issue_status as enum (
  'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'IN_PROGRESS',
  'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING'
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  category public.issue_category not null,
  title text not null check (char_length(title) between 5 and 120 and title = btrim(title)),
  description text check (char_length(description) <= 2000),
  location extensions.geography(point, 4326) not null,
  severity smallint check (severity between 1 and 5),
  status public.issue_status not null default 'PENDING_REVIEW',
  -- Private: never granted to the API roles. Phase 5 reads it through a function.
  reporter_id uuid references auth.users (id) on delete set null,
  locality_id uuid references public.localities (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index issues_location_idx on public.issues using gist (location);
create index issues_status_idx on public.issues (status);
create index issues_category_idx on public.issues (category);
create index issues_locality_idx on public.issues (locality_id);
create index issues_reporter_idx on public.issues (reporter_id);

create trigger issues_touch_updated_at
  before update on public.issues
  for each row execute function private.touch_updated_at();

alter table public.issues enable row level security;
revoke all on public.issues from public, anon, authenticated, service_role;

-- Everything except reporter_id.
grant select (id, category, title, description, location, severity, status, locality_id, created_at, updated_at)
  on public.issues to anon, authenticated;
grant select, insert, update, delete on public.issues to service_role;

create policy "Anyone can read approved issues"
  on public.issues for select to anon, authenticated
  using (status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING'));

-- Both functions run with the caller's rights, so the policy above still applies.
create function public.issues_in_bounds(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  categories public.issue_category[] default null,
  min_severity smallint default null,
  max_rows integer default 300
)
returns table (
  id uuid, category public.issue_category, title text, description text,
  status public.issue_status, severity smallint,
  lat double precision, lng double precision, created_at timestamptz
)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if min_lat is null or min_lng is null or max_lat is null or max_lng is null
     or min_lat < -90 or max_lat > 90 or min_lng < -180 or max_lng > 180
     or min_lat > max_lat or min_lng > max_lng then
    raise exception 'invalid bounds' using errcode = '22023';
  end if;
  -- Very large windows break geography maths and force full scans; a street-level map never needs them.
  if max_lat - min_lat > 15 or max_lng - min_lng > 15 then
    raise exception 'bounds too large' using errcode = '22023';
  end if;
  return query
    select i.id, i.category, i.title, i.description, i.status, i.severity,
           extensions.st_y(i.location::extensions.geometry),
           extensions.st_x(i.location::extensions.geometry),
           i.created_at
    from public.issues i
    where extensions.st_intersects(
            i.location,
            extensions.st_makeenvelope(min_lng, min_lat, max_lng, max_lat, 4326)::extensions.geography)
      and (categories is null or i.category = any (categories))
      and (min_severity is null or i.severity >= min_severity)
    order by i.created_at desc
    limit least(greatest(coalesce(max_rows, 300), 1), 500);
end;
$$;

create function public.issues_nearby(
  center_lat double precision,
  center_lng double precision,
  radius_m double precision default 2000,
  categories public.issue_category[] default null,
  min_severity smallint default null,
  max_rows integer default 100
)
returns table (
  id uuid, category public.issue_category, title text, description text,
  status public.issue_status, severity smallint,
  lat double precision, lng double precision, created_at timestamptz, distance_m double precision
)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  here extensions.geography;
begin
  if center_lat is null or center_lng is null or center_lat not between -90 and 90
     or center_lng not between -180 and 180 then
    raise exception 'invalid location' using errcode = '22023';
  end if;
  here := extensions.st_setsrid(extensions.st_makepoint(center_lng, center_lat), 4326)::extensions.geography;
  return query
    select i.id, i.category, i.title, i.description, i.status, i.severity,
           extensions.st_y(i.location::extensions.geometry),
           extensions.st_x(i.location::extensions.geometry),
           i.created_at,
           extensions.st_distance(i.location, here)
    from public.issues i
    where extensions.st_dwithin(i.location, here, least(greatest(coalesce(radius_m, 2000), 50), 25000))
      and (categories is null or i.category = any (categories))
      and (min_severity is null or i.severity >= min_severity)
    order by extensions.st_distance(i.location, here), i.created_at desc
    limit least(greatest(coalesce(max_rows, 100), 1), 500);
end;
$$;

revoke all on function public.issues_in_bounds(double precision, double precision, double precision, double precision, public.issue_category[], smallint, integer)
  from public, anon, authenticated;
revoke all on function public.issues_nearby(double precision, double precision, double precision, public.issue_category[], smallint, integer)
  from public, anon, authenticated;
grant execute on function public.issues_in_bounds(double precision, double precision, double precision, double precision, public.issue_category[], smallint, integer)
  to anon, authenticated;
grant execute on function public.issues_nearby(double precision, double precision, double precision, public.issue_category[], smallint, integer)
  to anon, authenticated;
