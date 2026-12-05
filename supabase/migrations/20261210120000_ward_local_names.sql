-- Ward names in the local language (Kannada for Bengaluru), shown when the app is in that language.
alter table public.wards
  add column name_local text check (name_local is null or char_length(name_local) between 1 and 120),
  add column corporation_local text check (corporation_local is null or char_length(corporation_local) between 1 and 120),
  add column local_lang text check (local_lang is null or local_lang ~ '^[a-z]{2}$');

drop function public.ward_outlines();
create function public.ward_outlines()
returns table (
  id uuid, code text, number integer, name text, corporation text, city text,
  name_local text, corporation_local text, local_lang text, outline jsonb, bbox double precision[]
)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.code, w.number, w.name, w.corporation, w.city, w.name_local, w.corporation_local, w.local_lang, w.outline, w.bbox
  from public.wards w
  order by w.city, w.corporation, w.number, w.code
$$;

drop function public.ward_for_point(double precision, double precision);
create function public.ward_for_point(p_lat double precision, p_lng double precision)
returns table (
  id uuid, code text, number integer, name text, corporation text, city text,
  name_local text, corporation_local text, local_lang text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or p_lat = 'NaN' or p_lng = 'NaN' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select w.id, w.code, w.number, w.name, w.corporation, w.city, w.name_local, w.corporation_local, w.local_lang
    from public.wards w
    where w.id = private.ward_at(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography);
end;
$$;

revoke all on function public.ward_outlines(), public.ward_for_point(double precision, double precision)
  from public, anon, authenticated, service_role;
grant execute on function public.ward_outlines(), public.ward_for_point(double precision, double precision) to anon, authenticated;
