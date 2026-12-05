-- Phase 11: feedback and system status.
--
-- Feedback is private between the sender and moderators. Status figures are public counts only.
-- Background jobs (the nightly photo cleanup) record each run so the status page can show when it last worked.

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'wrong_channel', 'wrong_place', 'city_request', 'other')),
  body text not null check (char_length(body) between 10 and 2000),
  -- The page it was sent from, e.g. /issues/… (a path on this site only; never //, which browsers read as another site).
  page text check (page is null or (char_length(page) <= 200 and page ~ '^/([A-Za-z0-9_.%-][A-Za-z0-9/_.%-]*)?$')),
  channel_id uuid references public.authority_channels (id) on delete set null,
  issue_id uuid references public.issues (id) on delete set null,
  status text not null default 'new' check (status in ('new', 'planned', 'done', 'declined')),
  reply text check (reply is null or char_length(reply) between 3 and 1000),
  replied_by uuid references auth.users (id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index feedback_user_idx on public.feedback (user_id, created_at desc);
create index feedback_status_idx on public.feedback (status, created_at);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant select, insert, update, delete on public.feedback to service_role;

alter table public.notifications add column feedback_id uuid references public.feedback (id) on delete cascade;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'report_approved', 'report_rejected', 'new_comment', 'comment_hidden',
  'issue_in_progress', 'issue_escalated', 'resolution_claimed', 'issue_resolved',
  'resolution_disputed', 'issue_recurred', 'complaint_answered', 'feedback_answered'
));

create function public.submit_feedback(
  p_kind text,
  p_body text,
  p_page text default null,
  p_channel uuid default null,
  p_issue uuid default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_page text := nullif(btrim(coalesce(p_page, '')), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('bug', 'idea', 'wrong_channel', 'wrong_place', 'city_request', 'other')
     or char_length(v_body) not between 10 and 2000
     or (v_page is not null and (char_length(v_page) > 200 or v_page !~ '^/([A-Za-z0-9_.%-][A-Za-z0-9/_.%-]*)?$'))
     or (p_channel is not null and not exists (select 1 from public.authority_channels c where c.id = p_channel))
     or (p_issue is not null and not exists (
           select 1 from public.issues i where i.id = p_issue and private.is_public_status(i.status))) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if (select count(*) from public.feedback f where f.user_id = v_uid and f.created_at > now() - interval '1 day') >= 5 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;
  insert into public.feedback (user_id, kind, body, page, channel_id, issue_id)
  values (v_uid, p_kind, v_body, v_page, p_channel, p_issue)
  returning id into v_id;
  return v_id;
end;
$$;

-- The sender's own feedback with the moderators' answers.
create function public.my_feedback()
returns table (
  id uuid, kind text, body text, page text, status text, reply text, replied_at timestamptz, created_at timestamptz,
  channel_authority text
)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.kind, f.body, f.page, f.status, f.reply, f.replied_at, f.created_at, c.authority
  from public.feedback f
  left join public.authority_channels c on c.id = f.channel_id
  where f.user_id = auth.uid()
  order by f.created_at desc
  limit 100
$$;

-- Moderators' inbox. Senders appear by display name only.
create function public.feedback_queue(p_status text default 'new')
returns table (
  id uuid, kind text, body text, page text, status text, reply text, created_at timestamptz, sender_name text,
  issue_id uuid, channel_authority text, channel_kind text, channel_value text, channel_source text, channel_checked date
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('new', 'planned', 'done', 'declined') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select f.id, f.kind, f.body, f.page, f.status, f.reply, f.created_at, p.display_name,
           f.issue_id, c.authority, c.kind, c.value, c.source_url, c.checked_on
    from public.feedback f
    left join public.profiles p on p.id = f.user_id
    left join public.authority_channels c on c.id = f.channel_id
    where f.status = p_status
    order by f.created_at
    limit 200;
end;
$$;

create function public.answer_feedback(p_feedback uuid, p_status text, p_reply text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
  v_user uuid;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('planned', 'done', 'declined')
     or (v_reply is not null and char_length(v_reply) not between 3 and 1000) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update public.feedback
  set status = p_status, reply = coalesce(v_reply, reply), replied_by = v_uid, replied_at = now()
  where id = p_feedback
  returning user_id into v_user;
  if v_user is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_user <> v_uid then
    insert into public.notifications (user_id, kind, feedback_id) values (v_user, 'feedback_answered', p_feedback);
  end if;
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'feedback_answered', pg_catalog.jsonb_build_object('feedback_id', p_feedback, 'status', p_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- Background job runs
-- ---------------------------------------------------------------------------
create table public.job_runs (
  id bigint generated always as identity primary key,
  job text not null check (job in ('photo_cleanup')),
  ok boolean not null,
  detail text check (detail is null or char_length(detail) <= 300),
  ran_at timestamptz not null default now()
);
create index job_runs_job_idx on public.job_runs (job, ran_at desc);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from public, anon, authenticated;
grant select, insert, delete on public.job_runs to service_role;

-- Called by the job itself with the server key; keeps 90 days of history.
create function public.record_job_run(p_job text, p_ok boolean, p_detail text default null)
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from public.job_runs where job = p_job and ran_at < now() - interval '90 days';
  insert into public.job_runs (job, ok, detail) values (p_job, p_ok, left(p_detail, 300));
$$;

-- ---------------------------------------------------------------------------
-- Public status figures (counts only)
-- ---------------------------------------------------------------------------
create function public.system_status()
returns table (
  server_time timestamptz,
  published_total integer, published_7d integer, resolved_30d integer,
  pending_now integer, oldest_pending_hours numeric, median_review_hours_30d numeric,
  cleanup_last_run timestamptz, cleanup_last_ok boolean, cleanup_last_success timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select
    now(),
    (select count(*)::int from public.issues i where private.is_public_status(i.status)),
    (select count(*)::int from public.issues i
      where private.is_public_status(i.status) and coalesce(i.reviewed_at, i.created_at) > now() - interval '7 days'),
    (select count(*)::int from public.issues i where i.status = 'RESOLVED' and i.resolved_at > now() - interval '30 days'),
    (select count(*)::int from public.issues i where i.status = 'PENDING_REVIEW'),
    (select round((extract(epoch from now() - min(i.created_at)) / 3600)::numeric, 1)
       from public.issues i where i.status = 'PENDING_REVIEW'),
    (select round((percentile_cont(0.5) within group (order by extract(epoch from i.reviewed_at - i.created_at) / 3600))::numeric, 1)
       from public.issues i where i.reviewed_at is not null and i.reviewed_at > now() - interval '30 days'),
    (select max(r.ran_at) from public.job_runs r where r.job = 'photo_cleanup'),
    (select r.ok from public.job_runs r where r.job = 'photo_cleanup' order by r.ran_at desc, r.id desc limit 1),
    (select max(r.ran_at) from public.job_runs r where r.job = 'photo_cleanup' and r.ok)
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.submit_feedback(text, text, text, uuid, uuid), public.my_feedback(), public.feedback_queue(text),
  public.answer_feedback(uuid, text, text), public.record_job_run(text, boolean, text), public.system_status()
  from public, anon, authenticated, service_role;
grant execute on function
  public.submit_feedback(text, text, text, uuid, uuid), public.my_feedback(), public.feedback_queue(text),
  public.answer_feedback(uuid, text, text)
  to authenticated;
grant execute on function public.system_status() to anon, authenticated;
grant execute on function public.record_job_run(text, boolean, text) to service_role;
