-- Phase 7: community participation. Supports (one per account), comments with flagging,
-- in-app notifications and contribution counts. As before, no API role writes to these tables
-- directly: every change goes through a security-definer function that checks the rules.

create function private.is_real_user()
returns boolean
language sql stable set search_path = ''
as $$
  select auth.uid() is not null and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;
revoke execute on function private.is_real_user() from public;

create function private.is_public_status(s public.issue_status)
returns boolean
language sql immutable set search_path = ''
as $$
  select s in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING');
$$;
revoke execute on function private.is_public_status(public.issue_status) from public;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.issue_supports (
  issue_id uuid not null references public.issues (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (issue_id, user_id)
);
create index issue_supports_user_idx on public.issue_supports (user_id, created_at);

create table public.issue_comments (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 2 and 1000 and body = btrim(body)),
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  hidden_by uuid references auth.users (id) on delete set null,
  -- Tie-breaker: comments written in the same clock tick keep the order they were posted in.
  seq bigint generated always as identity
);
create index issue_comments_issue_idx on public.issue_comments (issue_id, created_at, seq);
create index issue_comments_author_idx on public.issue_comments (author_id, created_at);

create table public.comment_flags (
  comment_id uuid not null references public.issue_comments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('abusive', 'personal_info', 'spam', 'off_topic')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('report_approved', 'report_rejected', 'new_comment', 'comment_hidden')),
  issue_id uuid references public.issues (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.issue_supports enable row level security;
alter table public.issue_comments enable row level security;
alter table public.comment_flags enable row level security;
alter table public.notifications enable row level security;
revoke all on public.issue_supports, public.issue_comments, public.comment_flags, public.notifications
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.issue_supports, public.issue_comments, public.comment_flags, public.notifications to service_role;

-- ---------------------------------------------------------------------------
-- Notifications are written by triggers, so no caller can forge one.
-- ---------------------------------------------------------------------------
create function private.notify_decision()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'PENDING_REVIEW' and new.status in ('APPROVED', 'REJECTED') and new.reporter_id is not null then
    insert into public.notifications (user_id, kind, issue_id)
    values (new.reporter_id,
            case new.status when 'APPROVED' then 'report_approved' else 'report_rejected' end,
            new.id);
  end if;
  return new;
end;
$$;
revoke execute on function private.notify_decision() from public;
create trigger issues_notify_decision
  after update of status on public.issues
  for each row execute function private.notify_decision();

create function private.notify_comment()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_reporter uuid;
begin
  select reporter_id into v_reporter from public.issues where id = new.issue_id;
  -- One unread "new comment" notice per report is enough; no notice for your own comment.
  if v_reporter is not null and v_reporter is distinct from new.author_id
     and not exists (select 1 from public.notifications
                     where user_id = v_reporter and kind = 'new_comment'
                       and issue_id = new.issue_id and read_at is null) then
    insert into public.notifications (user_id, kind, issue_id) values (v_reporter, 'new_comment', new.issue_id);
  end if;
  return new;
end;
$$;
revoke execute on function private.notify_comment() from public;
create trigger issue_comments_notify
  after insert on public.issue_comments
  for each row execute function private.notify_comment();

-- ---------------------------------------------------------------------------
-- Public reads
-- ---------------------------------------------------------------------------
-- One public issue with its photos and community counts. The reporter is never revealed.
create function public.issue_detail(p_issue uuid)
returns table (
  id uuid, category public.issue_category, title text, description text, status public.issue_status,
  severity smallint, lat double precision, lng double precision, created_at timestamptz,
  image_paths text[], support_count integer, comment_count integer,
  supported_by_me boolean, is_mine boolean
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.category, i.title, i.description, i.status, i.severity,
         extensions.st_y(i.location::extensions.geometry),
         extensions.st_x(i.location::extensions.geometry),
         i.created_at,
         coalesce((select array_agg(im.storage_path order by im.created_at, im.id)
                   from public.issue_images im where im.issue_id = i.id), '{}'),
         (select count(*)::int from public.issue_supports s where s.issue_id = i.id),
         (select count(*)::int from public.issue_comments c where c.issue_id = i.id and c.hidden_at is null),
         exists (select 1 from public.issue_supports s where s.issue_id = i.id and s.user_id = auth.uid()),
         i.reporter_id = auth.uid() and auth.uid() is not null
  from public.issues i
  where i.id = p_issue and private.is_public_status(i.status)
$$;

-- Visible comments on a public issue, oldest first. Authors are shown by display name only.
create function public.comments_for_issue(p_issue uuid)
returns table (id uuid, body text, author_name text, created_at timestamptz, is_mine boolean, is_reporter boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.body, coalesce(p.display_name, ''), c.created_at,
         c.author_id = auth.uid() and auth.uid() is not null,
         c.author_id = i.reporter_id
  from public.issue_comments c
  join public.issues i on i.id = c.issue_id
  left join public.profiles p on p.id = c.author_id
  where c.issue_id = p_issue and c.hidden_at is null and private.is_public_status(i.status)
  order by c.created_at, c.seq
  limit 300
$$;

-- ---------------------------------------------------------------------------
-- Participation
-- ---------------------------------------------------------------------------
create function public.toggle_support(p_issue uuid)
returns table (supported boolean, support_count integer)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reporter uuid;
  v_status public.issue_status;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select i.reporter_id, i.status into v_reporter, v_status from public.issues i where i.id = p_issue;
  if not found or not private.is_public_status(v_status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_reporter = v_uid then
    raise exception 'own_report' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 7));
  if exists (select 1 from public.issue_supports where issue_id = p_issue and user_id = v_uid) then
    delete from public.issue_supports where issue_id = p_issue and user_id = v_uid;
    supported := false;
  else
    if (select count(*) from public.issue_supports
        where user_id = v_uid and created_at > now() - interval '24 hours') >= 100 then
      raise exception 'rate_limit' using errcode = 'P0001';
    end if;
    insert into public.issue_supports (issue_id, user_id) values (p_issue, v_uid);
    supported := true;
  end if;
  support_count := (select count(*)::int from public.issue_supports where issue_id = p_issue);
  return next;
end;
$$;

create function public.add_comment(p_issue uuid, p_body text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n\f');
  v_status public.issue_status;
  v_id uuid;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if char_length(v_body) not between 2 and 1000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select i.status into v_status from public.issues i where i.id = p_issue;
  if not found or not private.is_public_status(v_status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 8));
  if (select count(*) from public.issue_comments
      where author_id = v_uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;

  insert into public.issue_comments (issue_id, author_id, body) values (p_issue, v_uid, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- Authors remove their own comments completely.
create function public.delete_comment(p_comment uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from public.issue_comments where id = p_comment and author_id = auth.uid();
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.flag_comment(p_comment uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_reason is null or p_reason not in ('abusive', 'personal_info', 'spam', 'off_topic') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select c.author_id into v_author
  from public.issue_comments c join public.issues i on i.id = c.issue_id
  where c.id = p_comment and c.hidden_at is null and private.is_public_status(i.status);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_author = v_uid then
    raise exception 'own_comment' using errcode = '42501';
  end if;
  insert into public.comment_flags (comment_id, user_id, reason) values (p_comment, v_uid, p_reason)
  on conflict (comment_id, user_id) do update set reason = excluded.reason;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderation of comments
-- ---------------------------------------------------------------------------
create function public.flagged_comments()
returns table (
  id uuid, body text, author_name text, created_at timestamptz, issue_id uuid, issue_title text,
  flag_count integer, reasons text[]
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select c.id, c.body, coalesce(p.display_name, ''), c.created_at, c.issue_id, i.title,
         count(f.*)::int, array_agg(distinct f.reason order by f.reason)
  from public.issue_comments c
  join public.comment_flags f on f.comment_id = c.id
  join public.issues i on i.id = c.issue_id
  left join public.profiles p on p.id = c.author_id
  where c.hidden_at is null
  group by c.id, p.display_name, i.title
  order by count(f.*) desc, min(f.created_at)
  limit 100;
end;
$$;

-- hide: removes the comment from public view and tells its author. keep: clears the flags.
create function public.moderate_comment(p_comment uuid, p_decision text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_comment public.issue_comments%rowtype;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('hide', 'keep') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select * into v_comment from public.issue_comments where id = p_comment for update;
  if not found or v_comment.hidden_at is not null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_comment.author_id = v_uid then
    raise exception 'own_comment' using errcode = '42501';
  end if;

  if p_decision = 'hide' then
    update public.issue_comments set hidden_at = now(), hidden_by = v_uid where id = p_comment;
    if v_comment.author_id is not null then
      insert into public.notifications (user_id, kind, issue_id)
      values (v_comment.author_id, 'comment_hidden', v_comment.issue_id);
    end if;
  else
    delete from public.comment_flags where comment_id = p_comment;
  end if;

  insert into public.audit_logs (actor_id, action, target_user_id, details)
  values (v_uid, case p_decision when 'hide' then 'comment_hidden' else 'comment_kept' end,
          v_comment.author_id,
          pg_catalog.jsonb_build_object('comment_id', p_comment, 'issue_id', v_comment.issue_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Notifications and contributions for the signed-in user
-- ---------------------------------------------------------------------------
create function public.my_notifications()
returns table (id bigint, kind text, issue_id uuid, issue_title text, created_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select n.id, n.kind, n.issue_id, i.title, n.created_at, n.read_at
  from public.notifications n
  left join public.issues i on i.id = n.issue_id
  where n.user_id = auth.uid()
  order by n.created_at desc, n.id desc
  limit 50
$$;

create function public.unread_notification_count()
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.notifications where user_id = auth.uid() and read_at is null
$$;

create function public.mark_notifications_read()
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null
$$;

-- Counts behind the contribution badges. Only verified work counts: reports a moderator approved,
-- supports those reports received from others, and comments that were not hidden.
create function public.my_contributions()
returns table (approved_reports integer, supports_received integer, comments_written integer, supports_given integer)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*)::int from public.issues where reporter_id = auth.uid() and private.is_public_status(status)),
    (select count(*)::int from public.issue_supports s join public.issues i on i.id = s.issue_id
      where i.reporter_id = auth.uid() and private.is_public_status(i.status)),
    (select count(*)::int from public.issue_comments where author_id = auth.uid() and hidden_at is null),
    (select count(*)::int from public.issue_supports where user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.issue_detail(uuid), public.comments_for_issue(uuid), public.toggle_support(uuid),
  public.add_comment(uuid, text), public.delete_comment(uuid), public.flag_comment(uuid, text),
  public.flagged_comments(), public.moderate_comment(uuid, text), public.my_notifications(),
  public.unread_notification_count(), public.mark_notifications_read(), public.my_contributions()
  from public, anon, authenticated, service_role;
grant execute on function public.issue_detail(uuid), public.comments_for_issue(uuid) to anon, authenticated;
grant execute on function
  public.toggle_support(uuid), public.add_comment(uuid, text), public.delete_comment(uuid),
  public.flag_comment(uuid, text), public.flagged_comments(), public.moderate_comment(uuid, text),
  public.my_notifications(), public.unread_notification_count(), public.mark_notifications_read(),
  public.my_contributions()
  to authenticated;
