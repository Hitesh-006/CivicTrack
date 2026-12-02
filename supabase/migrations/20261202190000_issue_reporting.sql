-- Phase 5: issue reporting. Reports are created only through public.submit_issue,
-- always as PENDING_REVIEW, and photos live in a private storage bucket.

alter table public.issues
  add column place_label text
  check (place_label is null or (char_length(place_label) between 2 and 200 and place_label = btrim(place_label)));
-- place_label is deliberately NOT in the public column grant; Phase 6 decides what moderators and the public see.

create table public.issue_images (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) <= 200),
  created_at timestamptz not null default now()
);
create index issue_images_issue_idx on public.issue_images (issue_id);

alter table public.issue_images enable row level security;
revoke all on public.issue_images from public, anon, authenticated, service_role;
grant select on public.issue_images to anon, authenticated;
grant select, insert, update, delete on public.issue_images to service_role;

-- RLS on issues already limits the subquery to publicly visible statuses.
create policy "Anyone can read images of public issues"
  on public.issue_images for select to anon, authenticated
  using (exists (select 1 from public.issues i where i.id = issue_id));

-- ---------------------------------------------------------------------------
-- Private bucket for report photos: 2 MB, JPEG/PNG/WebP only, never public.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('issue-images', 'issue-images', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Photo paths are opaque (<random uuid>/<random uuid>.<ext>) and never contain the user id, because
-- approved photos are public and the path would otherwise link all of one person's reports.
-- Ownership is the owner_id column, which the Storage service sets from the caller's token.

-- Helpers used by storage policies. They read tables the caller cannot, so they are
-- security definer, live in the private schema and answer only yes/no or a count.
create function private.is_attached_image(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.issue_images where storage_path = p_name) $$;

create function private.is_public_issue_image(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.issue_images im
    join public.issues i on i.id = im.issue_id
    where im.storage_path = p_name
      and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING')
  )
$$;

-- Uploads by the caller in the last 24 hours: bounds storage abuse and orphaned files.
-- Volatile on purpose: the per-user lock makes parallel uploads count one after another.
create function private.user_upload_count()
returns integer language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text, 6));
  return (select count(*)::integer from storage.objects
          where bucket_id = 'issue-images'
            and owner_id = auth.uid()::text
            and created_at > now() - interval '24 hours');
end;
$$;

revoke all on function private.is_attached_image(text), private.is_public_issue_image(text), private.user_upload_count()
  from public, anon, authenticated, service_role;
grant usage on schema private to anon;
grant execute on function private.is_public_issue_image(text) to anon, authenticated;
grant execute on function private.is_attached_image(text), private.user_upload_count() to authenticated;

create policy "Users upload photos into their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'issue-images'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|png)$'
    and owner_id = auth.uid()::text
    and private.user_upload_count() < 30
  );

create policy "Users read their own photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'issue-images' and owner_id = auth.uid()::text);

create policy "Anyone reads photos of public issues"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'issue-images' and private.is_public_issue_image(name));

-- A photo already attached to a report cannot be deleted by its uploader.
create policy "Users delete their own unattached photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'issue-images'
    and owner_id = auth.uid()::text
    and not private.is_attached_image(name)
  );

-- ---------------------------------------------------------------------------
-- Submitting a report
-- ---------------------------------------------------------------------------
create function public.submit_issue(
  p_category public.issue_category,
  p_title text,
  p_description text,
  p_lat double precision,
  p_lng double precision,
  p_severity smallint default null,
  p_place_label text default null,
  p_image_paths text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(p_title, E' \t\r\n\f');
  v_desc text := nullif(btrim(p_description, E' \t\r\n\f'), '');
  v_place text := nullif(btrim(p_place_label, E' \t\r\n\f'), '');
  v_paths text[] := coalesce(p_image_paths, '{}');
  v_path text;
  v_id uuid;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if v_title is null or char_length(v_title) not between 5 and 120
     or (v_desc is not null and char_length(v_desc) > 2000)
     or (v_place is not null and char_length(v_place) not between 2 and 200)
     or p_lat is null or p_lng is null
     or p_lat in ('NaN', 'Infinity', '-Infinity') or p_lng in ('NaN', 'Infinity', '-Infinity')
     or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or (p_severity is not null and p_severity not between 1 and 5) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- Serialise one user's submissions so the limits below cannot be raced.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 5));

  if (select count(*) from public.issues
      where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;
  if (select count(*) from public.issues
      where reporter_id = v_uid and status = 'PENDING_REVIEW') >= 10 then
    raise exception 'too_many_pending' using errcode = 'P0001';
  end if;

  if coalesce(array_length(v_paths, 1), 0) > 4
     or (select count(distinct x) from unnest(v_paths) x) <> coalesce(array_length(v_paths, 1), 0) then
    raise exception 'invalid_image' using errcode = '22023';
  end if;
  foreach v_path in array v_paths loop
    if v_path is null
       or v_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|png)$'
       or not exists (select 1 from storage.objects
                      where bucket_id = 'issue-images' and name = v_path and owner_id = v_uid::text for share)
       or exists (select 1 from public.issue_images where storage_path = v_path) then
      raise exception 'invalid_image' using errcode = '22023';
    end if;
  end loop;

  insert into public.issues (category, title, description, location, severity, status, reporter_id, place_label)
  values (
    p_category, v_title, v_desc,
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
    p_severity, 'PENDING_REVIEW', v_uid, v_place
  )
  returning id into v_id;

  if array_length(v_paths, 1) > 0 then
    insert into public.issue_images (issue_id, storage_path)
    select v_id, x from unnest(v_paths) x;
  end if;

  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'issue_submitted', pg_catalog.jsonb_build_object('issue_id', v_id));

  return v_id;
end;
$$;

-- The reporter's own reports, including ones nobody else can see yet.
create function public.my_issues()
returns table (
  id uuid, category public.issue_category, title text, description text, severity smallint,
  status public.issue_status, place_label text, lat double precision, lng double precision,
  created_at timestamptz, image_paths text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.category, i.title, i.description, i.severity, i.status, i.place_label,
         extensions.st_y(i.location::extensions.geometry),
         extensions.st_x(i.location::extensions.geometry),
         i.created_at,
         coalesce((select array_agg(im.storage_path order by im.created_at, im.id)
                   from public.issue_images im where im.issue_id = i.id), '{}')
  from public.issues i
  where i.reporter_id = auth.uid()
  order by i.created_at desc
  limit 200
$$;

revoke all on function
  public.submit_issue(public.issue_category, text, text, double precision, double precision, smallint, text, text[]),
  public.my_issues()
  from public, anon, authenticated, service_role;
grant execute on function
  public.submit_issue(public.issue_category, text, text, double precision, double precision, smallint, text, text[]),
  public.my_issues()
  to authenticated;
