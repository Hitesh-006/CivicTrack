-- Phase 6: moderation. Moderators and admins review pending reports through security-definer
-- functions. Nobody gets direct UPDATE rights on issues; every decision is written to audit_logs.

alter table public.issues
  -- Shown to the reporter (required when rejecting). Not part of the public column grant.
  add column moderation_note text
    check (moderation_note is null or (char_length(moderation_note) between 3 and 500 and moderation_note = btrim(moderation_note))),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users (id) on delete set null,
  add column duplicate_of uuid references public.issues (id) on delete set null,
  add constraint issues_not_own_duplicate check (duplicate_of is distinct from id);

create index issues_pending_idx on public.issues (created_at) where status = 'PENDING_REVIEW';
create index issues_reviewed_idx on public.issues (reviewed_at desc) where reviewed_at is not null;

create function private.is_moderator()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role in ('moderator', 'admin')
  );
$$;
revoke execute on function private.is_moderator() from public;
-- Needed by the storage policy below, which runs as the caller.
grant execute on function private.is_moderator() to authenticated;

-- Moderators must see the photos of the report they are judging.
create policy "Moderators read photos of reports"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'issue-images'
    and private.is_moderator()
    and private.is_attached_image(name)
  );

-- ---------------------------------------------------------------------------
-- Review queue: oldest first, but anything rated 4–5 (risk to people) comes first.
-- ---------------------------------------------------------------------------
create function public.moderation_queue(p_limit integer default 50)
returns table (
  id uuid, category public.issue_category, title text, description text, severity smallint,
  place_label text, lat double precision, lng double precision, created_at timestamptz,
  image_paths text[], reporter_name text, reporter_approved integer, reporter_rejected integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select i.id, i.category, i.title, i.description, i.severity, i.place_label,
         extensions.st_y(i.location::extensions.geometry),
         extensions.st_x(i.location::extensions.geometry),
         i.created_at,
         coalesce((select array_agg(im.storage_path order by im.created_at, im.id)
                   from public.issue_images im where im.issue_id = i.id), '{}'),
         p.display_name,
         (select count(*)::int from public.issues o
           where o.reporter_id = i.reporter_id and o.status not in ('PENDING_REVIEW', 'REJECTED')),
         (select count(*)::int from public.issues o
           where o.reporter_id = i.reporter_id and o.status = 'REJECTED')
  from public.issues i
  left join public.profiles p on p.id = i.reporter_id
  where i.status = 'PENDING_REVIEW'
  order by (coalesce(i.severity, 0) >= 4) desc, i.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

-- Recent decisions, so moderators can see what colleagues did.
create function public.moderation_history(p_limit integer default 30)
returns table (
  id uuid, category public.issue_category, title text, status public.issue_status, severity smallint,
  moderation_note text, duplicate_of uuid, reviewed_at timestamptz, reviewer_name text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select i.id, i.category, i.title, i.status, i.severity, i.moderation_note, i.duplicate_of,
         i.reviewed_at, p.display_name
  from public.issues i
  left join public.profiles p on p.id = i.reviewed_by
  where i.reviewed_at is not null
  order by i.reviewed_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

-- Public issues near a pending report: likely duplicates, same category first.
create function public.duplicate_candidates(p_issue uuid)
returns table (
  id uuid, category public.issue_category, title text, status public.issue_status,
  severity smallint, distance_m double precision, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_loc extensions.geography;
  v_cat public.issue_category;
begin
  if not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select i.location, i.category into v_loc, v_cat from public.issues i where i.id = p_issue;
  if v_loc is null then
    return;
  end if;
  return query
  select o.id, o.category, o.title, o.status, o.severity,
         extensions.st_distance(o.location, v_loc), o.created_at
  from public.issues o
  where o.id <> p_issue
    and o.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING')
    and extensions.st_dwithin(o.location, v_loc, 150)
  order by (o.category = v_cat) desc, extensions.st_distance(o.location, v_loc)
  limit 10;
end;
$$;

-- ---------------------------------------------------------------------------
-- The only way a report leaves PENDING_REVIEW.
--   approve: optional category and severity correction, optional note
--   reject:  note required (the reporter sees it); optionally mark as a duplicate
-- ---------------------------------------------------------------------------
create function public.moderate_issue(
  p_issue uuid,
  p_decision text,
  p_note text default null,
  p_category public.issue_category default null,
  p_severity smallint default null,
  p_duplicate_of uuid default null
)
returns public.issue_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_issue public.issues%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status public.issue_status;
  v_original public.issues%rowtype;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) not between 3 and 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_severity is not null and p_severity not between 1 and 5 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- Locked so two moderators cannot decide the same report at once.
  select * into v_issue from public.issues where id = p_issue for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_issue.status <> 'PENDING_REVIEW' then
    raise exception 'not_pending' using errcode = '55000';
  end if;
  if v_issue.reporter_id = v_uid then
    raise exception 'own_report' using errcode = '42501';
  end if;

  if p_decision = 'approve' then
    if p_duplicate_of is not null then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    v_status := 'APPROVED';
  else
    if v_note is null then
      raise exception 'reason_required' using errcode = '22023';
    end if;
    if p_category is not null or p_severity is not null then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
    if p_duplicate_of is not null then
      select * into v_original from public.issues where id = p_duplicate_of;
      if not found
         or v_original.id = v_issue.id
         or v_original.status not in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING')
         or not extensions.st_dwithin(v_original.location, v_issue.location, 500) then
        raise exception 'invalid_duplicate' using errcode = '22023';
      end if;
    end if;
    v_status := 'REJECTED';
  end if;

  update public.issues
  set status = v_status,
      category = coalesce(p_category, category),
      severity = coalesce(p_severity, severity),
      moderation_note = v_note,
      duplicate_of = p_duplicate_of,
      reviewed_at = now(),
      reviewed_by = v_uid
  where id = p_issue;

  insert into public.audit_logs (actor_id, action, target_user_id, details)
  values (
    v_uid,
    case v_status when 'APPROVED' then 'issue_approved' else 'issue_rejected' end,
    v_issue.reporter_id,
    pg_catalog.jsonb_build_object(
      'issue_id', p_issue,
      'note', v_note,
      'duplicate_of', p_duplicate_of,
      'category', pg_catalog.jsonb_build_object('from', v_issue.category, 'to', coalesce(p_category, v_issue.category)),
      'severity', pg_catalog.jsonb_build_object('from', v_issue.severity, 'to', coalesce(p_severity, v_issue.severity))
    )
  );

  return v_status;
end;
$$;

-- Reporters now also see the moderator's note and the report theirs duplicated.
drop function public.my_issues();
create function public.my_issues()
returns table (
  id uuid, category public.issue_category, title text, description text, severity smallint,
  status public.issue_status, place_label text, lat double precision, lng double precision,
  created_at timestamptz, image_paths text[], moderation_note text, duplicate_of uuid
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
                   from public.issue_images im where im.issue_id = i.id), '{}'),
         i.moderation_note,
         i.duplicate_of
  from public.issues i
  where i.reporter_id = auth.uid()
  order by i.created_at desc
  limit 200
$$;

revoke all on function
  public.moderation_queue(integer),
  public.moderation_history(integer),
  public.duplicate_candidates(uuid),
  public.moderate_issue(uuid, text, text, public.issue_category, smallint, uuid),
  public.my_issues()
  from public, anon, authenticated, service_role;
grant execute on function
  public.moderation_queue(integer),
  public.moderation_history(integer),
  public.duplicate_candidates(uuid),
  public.moderate_issue(uuid, text, text, public.issue_category, smallint, uuid),
  public.my_issues()
  to authenticated;
