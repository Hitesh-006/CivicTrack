-- Districts: where no ward boundaries are loaded, the map colours whole districts instead of squares.
--
-- Boundaries come from a separate data migration. Every report is linked to its district by a trigger.
-- Inside cities with wards, the district is drawn only outside the wards (`outline_outside_wards`) and
-- counted only from reports outside wards, so no report is counted twice and no area is coloured twice.

create table public.districts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 1 and 40),
  lgd_code integer,
  name text not null check (char_length(name) between 1 and 120),
  name_local text check (name_local is null or char_length(name_local) between 1 and 120),
  local_lang text check (local_lang is null or local_lang ~ '^[a-z]{2}$'),
  state text not null check (char_length(state) between 2 and 80),
  boundary extensions.geography(multipolygon, 4326) not null,
  outline jsonb not null default '{}'::jsonb,
  -- The part outside loaded wards; null when the district has no wards.
  outline_outside_wards jsonb,
  bbox double precision[] not null default '{}',
  source text not null check (char_length(source) between 2 and 300),
  valid_from date,
  created_at timestamptz not null default now()
);
create index districts_boundary_idx on public.districts using gist (boundary);
alter table public.districts enable row level security;
revoke all on public.districts from public, anon, authenticated;
grant select, insert, update, delete on public.districts to service_role;

create function private.district_outline()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  g extensions.geometry := new.boundary::extensions.geometry;
begin
  -- About 100 m of tolerance: districts are drawn at state and city zoom.
  new.outline := extensions.st_asgeojson(extensions.st_simplifypreservetopology(g, 0.001), 5)::jsonb;
  new.bbox := array[extensions.st_xmin(g), extensions.st_ymin(g), extensions.st_xmax(g), extensions.st_ymax(g)];
  return new;
end;
$$;
revoke execute on function private.district_outline() from public;
create trigger districts_outline
  before insert or update of boundary on public.districts
  for each row execute function private.district_outline();

-- Recomputes each district's part outside loaded wards. Run after wards or districts change.
create function private.refresh_district_outlines()
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.districts d
  set outline_outside_wards = (
    select case when count(w.id) = 0 then null else
      extensions.st_asgeojson(
        extensions.st_simplifypreservetopology(
          extensions.st_difference(d.boundary::extensions.geometry, extensions.st_union(w.boundary::extensions.geometry)),
          0.001),
        5)::jsonb end
    from public.wards w
    where extensions.st_intersects(w.boundary, d.boundary)
  )
$$;
revoke execute on function private.refresh_district_outlines() from public;

alter table public.issues add column district_id uuid references public.districts (id) on delete set null;
create index issues_district_idx on public.issues (district_id);

create function private.district_at(p_location extensions.geography)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.id from public.districts d
  where extensions.st_covers(d.boundary, p_location)
  order by d.valid_from desc nulls last, d.code
  limit 1
$$;
revoke execute on function private.district_at(extensions.geography) from public;

create function private.issue_district()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.district_id := private.district_at(new.location);
  return new;
end;
$$;
revoke execute on function private.issue_district() from public;
create trigger issues_district
  before insert or update of location on public.issues
  for each row execute function private.issue_district();

create function private.assign_districts()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.issues i set district_id = private.district_at(i.location)
  where i.district_id is distinct from private.district_at(i.location);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function private.assign_districts() from public;

create function public.district_outlines()
returns table (
  id uuid, code text, name text, name_local text, local_lang text, state text,
  outline jsonb, outline_outside_wards jsonb, bbox double precision[]
)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.code, d.name, d.name_local, d.local_lang, d.state, d.outline, d.outline_outside_wards, d.bbox
  from public.districts d
  order by d.state, d.name
$$;

-- Per-district counts with the same rules as wards and squares. With outside_wards, reports inside
-- loaded wards are left out (they are shown in their wards).
create function public.district_stats(
  categories public.issue_category[] default null,
  min_severity smallint default null,
  outside_wards boolean default false
)
returns table (
  district_id uuid, open_count integer, overdue_count integer, fixed_count integer,
  worst_severity smallint, fixed_share integer
)
language sql stable security definer set search_path = ''
as $$
  select i.district_id,
         count(*) filter (where i.status <> 'RESOLVED')::int,
         count(*) filter (where i.status <> 'RESOLVED' and coalesce(i.reviewed_at, i.created_at) < now() - interval '30 days')::int,
         count(*) filter (where i.status = 'RESOLVED')::int,
         max(i.severity) filter (where i.status <> 'RESOLVED'),
         case when count(*) >= 3 then round(100.0 * count(*) filter (where i.status = 'RESOLVED') / count(*))::int end
  from public.issues i
  where i.district_id is not null
    and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RECURRING', 'RESOLVED')
    and (i.status <> 'RESOLVED' or i.resolved_at > now() - interval '365 days')
    and (categories is null or i.category = any (categories))
    and (min_severity is null or i.severity >= min_severity)
    and (not coalesce(outside_wards, false) or i.ward_id is null)
  group by i.district_id
$$;

-- Squares remain only for reports outside loaded districts (and, when asked, outside wards).
drop function public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint, boolean);
create function public.area_grid(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  cell_deg double precision,
  categories public.issue_category[] default null,
  min_severity smallint default null,
  outside_wards boolean default false,
  outside_districts boolean default false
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
        and (not coalesce(outside_districts, false) or i.district_id is null)
    ) c
    group by c.x, c.y
    order by c.y, c.x;
end;
$$;

revoke all on function
  public.district_outlines(), public.district_stats(public.issue_category[], smallint, boolean),
  public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function
  public.district_outlines(), public.district_stats(public.issue_category[], smallint, boolean),
  public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint, boolean, boolean)
  to anon, authenticated;
