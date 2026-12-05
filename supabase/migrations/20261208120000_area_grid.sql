-- Area grid for the zoomed-out map.
--
-- The map window is divided into square cells; the cell size halves with each zoom level (1° at zoom 6),
-- so a cell is about 46 px on screen at every zoom. For each cell
-- with public reports, it returns how many are open and how many were fixed in the last year. The map
-- colours a cell by the share fixed, using the same bands as the Civic Health Index; cells with fewer
-- than 3 reports get no share, because a handful of reports says little about an area.
-- Counting happens here, over every report, so the zoomed-out map is never cut off at a row limit.

create function public.area_grid(
  min_lng double precision,
  min_lat double precision,
  max_lng double precision,
  max_lat double precision,
  cell_deg double precision,
  categories public.issue_category[] default null,
  min_severity smallint default null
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
     -- At most about 10 000 cells per request.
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
        -- Fixes older than a year no longer describe the area.
        and (i.status <> 'RESOLVED' or i.resolved_at > now() - interval '365 days')
        and (categories is null or i.category = any (categories))
        and (min_severity is null or i.severity >= min_severity)
    ) c
    group by c.x, c.y
    order by c.y, c.x;
end;
$$;

revoke all on function public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint)
  from public, anon, authenticated, service_role;
grant execute on function public.area_grid(double precision, double precision, double precision, double precision, double precision, public.issue_category[], smallint)
  to anon, authenticated;
