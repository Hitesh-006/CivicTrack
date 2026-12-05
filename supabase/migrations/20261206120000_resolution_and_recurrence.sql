-- Phase 8: verified resolution, recurrence detection and the issue timeline.
--
-- * Anyone signed in can say an open issue is fixed, with at least one "after" photo. The issue then
--   waits for neighbours to confirm. Three confirmations resolve it (one when the claim came from the
--   reporter or a moderator); the original reporter's answer decides on its own; three "still there"
--   answers send it back. Moderators can settle or remove a claim, with a reason.
-- * Moderators record "work started" and escalations to an authority (CivicTrack does not contact
--   anyone itself; an escalation records a complaint a moderator filed elsewhere).
-- * A new report approved within 50 m of a same-category issue resolved in the last year becomes
--   RECURRING and is linked to the old one.
-- * Every step is an event on the issue's public timeline. Who acted is shown only as a role.
-- As before, the tables are closed to the API roles; all access is through functions.

alter table public.issues
  add column resolved_at timestamptz,
  add column recurrence_of uuid references public.issues (id) on delete set null,
  add constraint issues_not_own_recurrence check (recurrence_of is distinct from id);
create index issues_resolved_idx on public.issues using gist (location) where status = 'RESOLVED';

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'report_approved', 'report_rejected', 'new_comment', 'comment_hidden',
  'issue_in_progress', 'issue_escalated', 'resolution_claimed', 'issue_resolved',
  'resolution_disputed', 'issue_recurred'
));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.resolution_claims (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  claimant_id uuid references auth.users (id) on delete set null,
  claimant_role text not null check (claimant_role in ('resident', 'reporter', 'moderator')),
  note text check (note is null or (char_length(note) between 3 and 500 and note = btrim(note))),
  -- The status to return to if the claim is disputed.
  prior_status public.issue_status not null check (prior_status in ('APPROVED', 'IN_PROGRESS', 'RECURRING')),
  outcome text not null default 'pending' check (outcome in ('pending', 'confirmed', 'disputed', 'removed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index resolution_claims_one_open on public.resolution_claims (issue_id) where outcome = 'pending';
create index resolution_claims_claimant_idx on public.resolution_claims (claimant_id, created_at);

create table public.resolution_photos (
  storage_path text primary key check (char_length(storage_path) <= 200),
  claim_id uuid not null references public.resolution_claims (id) on delete cascade,
  created_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create index resolution_photos_claim_idx on public.resolution_photos (claim_id);

create table public.resolution_votes (
  claim_id uuid not null references public.resolution_claims (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  fixed boolean not null,
  created_at timestamptz not null default now(),
  primary key (claim_id, user_id)
);
create index resolution_votes_user_idx on public.resolution_votes (user_id, created_at);

create table public.issue_events (
  id bigint generated always as identity primary key,
  issue_id uuid not null references public.issues (id) on delete cascade,
  kind text not null check (kind in (
    'approved', 'recurrence_of', 'recurred', 'in_progress', 'escalated',
    'resolution_claimed', 'resolution_confirmed', 'resolution_disputed', 'resolution_removed'
  )),
  -- Private: the timeline shows only actor_role.
  actor_id uuid references auth.users (id) on delete set null,
  actor_role text not null check (actor_role in ('system', 'moderator', 'reporter', 'resident')),
  note text check (note is null or char_length(note) between 3 and 500),
  authority text check (authority is null or char_length(authority) between 2 and 100),
  reference text check (reference is null or char_length(reference) between 1 and 60),
  claim_id uuid references public.resolution_claims (id) on delete set null,
  related_issue uuid references public.issues (id) on delete set null,
  created_at timestamptz not null default now()
);
create index issue_events_issue_idx on public.issue_events (issue_id, id);

alter table public.resolution_claims enable row level security;
alter table public.resolution_photos enable row level security;
alter table public.resolution_votes enable row level security;
alter table public.issue_events enable row level security;
revoke all on public.resolution_claims, public.resolution_photos, public.resolution_votes, public.issue_events
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.resolution_claims, public.resolution_photos, public.resolution_votes, public.issue_events to service_role;

-- Existing public issues start their timeline with the moderator's approval.
insert into public.issue_events (issue_id, kind, actor_id, actor_role, created_at)
select id, 'approved', reviewed_by, 'moderator', coalesce(reviewed_at, created_at)
from public.issues
where private.is_public_status(status)
order by coalesce(reviewed_at, created_at);

-- ---------------------------------------------------------------------------
-- Photos: "after" photos live in the same private bucket. They become readable once attached
-- to a claim on a public issue, and stop being readable if a moderator removes the claim.
-- ---------------------------------------------------------------------------
create or replace function private.is_attached_image(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.issue_images where storage_path = p_name)
      or exists (select 1 from public.resolution_photos where storage_path = p_name)
$$;

create or replace function private.is_public_issue_image(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.issue_images im
    join public.issues i on i.id = im.issue_id
    where im.storage_path = p_name
      and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING')
  ) or exists (
    select 1
    from public.resolution_photos rp
    join public.resolution_claims c on c.id = rp.claim_id
    join public.issues i on i.id = c.issue_id
    where rp.storage_path = p_name
      and c.outcome <> 'removed'
      and i.status in ('APPROVED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING')
  )
$$;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function private.is_open_status(s public.issue_status)
returns boolean language sql immutable set search_path = ''
as $$ select s in ('APPROVED', 'IN_PROGRESS', 'RECURRING') $$;

-- How the caller appears on an issue's timeline.
create function private.actor_role(p_reporter uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when private.is_moderator() then 'moderator'
    when p_reporter = auth.uid() then 'reporter'
    else 'resident'
  end
$$;

-- The reporter and everyone who supported the issue, except the person who acted.
create function private.notify_followers(p_issue uuid, p_kind text, p_except uuid)
returns void language sql volatile security definer set search_path = ''
as $$
  insert into public.notifications (user_id, kind, issue_id)
  select u, p_kind, p_issue
  from (
    select reporter_id as u from public.issues where id = p_issue
    union
    select user_id from public.issue_supports where issue_id = p_issue
  ) f
  where u is not null and u is distinct from p_except
$$;

revoke execute on function
  private.is_open_status(public.issue_status), private.actor_role(uuid), private.notify_followers(uuid, text, uuid)
  from public;

-- ---------------------------------------------------------------------------
-- Approval: recurrence detection and the first timeline events
-- ---------------------------------------------------------------------------
create function private.detect_recurrence()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_original public.issues%rowtype;
begin
  if old.status = 'PENDING_REVIEW' and new.status = 'APPROVED' then
    select * into v_original
    from public.issues r
    where r.status = 'RESOLVED'
      and r.id <> new.id
      and r.category = new.category
      and r.resolved_at > now() - interval '365 days'
      and extensions.st_dwithin(r.location, new.location, 50)
    order by extensions.st_distance(r.location, new.location), r.resolved_at desc
    limit 1;
    if found then
      new.status := 'RECURRING';
      new.recurrence_of := v_original.id;
    end if;
  end if;
  -- A problem that came back must stay visible: it is approved as a recurrence, never hidden as a duplicate.
  if old.status = 'PENDING_REVIEW' and new.status = 'REJECTED' and new.duplicate_of is not null
     and exists (select 1 from public.issues where id = new.duplicate_of and status = 'RESOLVED') then
    raise exception 'invalid_duplicate' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function private.detect_recurrence() from public;
create trigger issues_detect_recurrence
  before update of status on public.issues
  for each row execute function private.detect_recurrence();

create function private.issue_approval_events()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'PENDING_REVIEW' and new.status in ('APPROVED', 'RECURRING') then
    insert into public.issue_events (issue_id, kind, actor_id, actor_role)
    values (new.id, 'approved', new.reviewed_by, 'moderator');
    if new.recurrence_of is not null then
      insert into public.issue_events (issue_id, kind, actor_role, related_issue)
      values (new.id, 'recurrence_of', 'system', new.recurrence_of),
             (new.recurrence_of, 'recurred', 'system', new.id);
      perform private.notify_followers(new.recurrence_of, 'issue_recurred', new.reporter_id);
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.issue_approval_events() from public;
create trigger issues_approval_events
  after update of status on public.issues
  for each row execute function private.issue_approval_events();

-- The reporter is still told their report was approved when it is approved as a recurrence.
create or replace function private.notify_decision()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'PENDING_REVIEW' and new.status in ('APPROVED', 'RECURRING', 'REJECTED') and new.reporter_id is not null then
    insert into public.notifications (user_id, kind, issue_id)
    values (new.reporter_id,
            case new.status when 'REJECTED' then 'report_rejected' else 'report_approved' end,
            new.id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settling a claim
-- ---------------------------------------------------------------------------
create function private.close_claim(p_claim uuid, p_outcome text, p_actor uuid, p_actor_role text, p_note text)
returns public.issue_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_claim public.resolution_claims%rowtype;
  v_status public.issue_status;
begin
  update public.resolution_claims set outcome = p_outcome, closed_at = now()
  where id = p_claim and outcome = 'pending'
  returning * into v_claim;
  if not found then
    raise exception 'not_pending' using errcode = '55000';
  end if;

  if p_outcome = 'confirmed' then
    v_status := 'RESOLVED';
    update public.issues set status = v_status, resolved_at = now() where id = v_claim.issue_id;
    insert into public.issue_events (issue_id, kind, actor_id, actor_role, note, claim_id)
    values (v_claim.issue_id, 'resolution_confirmed', p_actor, p_actor_role, p_note, p_claim);
    perform private.notify_followers(v_claim.issue_id, 'issue_resolved', p_actor);
    if v_claim.claimant_id is not null and v_claim.claimant_id is distinct from p_actor
       and not exists (select 1 from public.notifications
                       where user_id = v_claim.claimant_id and kind = 'issue_resolved'
                         and issue_id = v_claim.issue_id and read_at is null) then
      insert into public.notifications (user_id, kind, issue_id) values (v_claim.claimant_id, 'issue_resolved', v_claim.issue_id);
    end if;
  else
    v_status := v_claim.prior_status;
    update public.issues set status = v_status where id = v_claim.issue_id;
    insert into public.issue_events (issue_id, kind, actor_id, actor_role, note, claim_id)
    values (v_claim.issue_id,
            case p_outcome when 'removed' then 'resolution_removed' else 'resolution_disputed' end,
            p_actor, p_actor_role, p_note, p_claim);
    if v_claim.claimant_id is not null and v_claim.claimant_id is distinct from p_actor then
      insert into public.notifications (user_id, kind, issue_id)
      values (v_claim.claimant_id, 'resolution_disputed', v_claim.issue_id);
    end if;
  end if;
  return v_status;
end;
$$;

-- Applies the confirmation rules after each answer.
create function private.settle_claim(p_claim uuid)
returns public.issue_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_claim public.resolution_claims%rowtype;
  v_reporter uuid;
  v_reporter_vote boolean;
  v_fixed integer;
  v_not_fixed integer;
  v_needed integer;
begin
  select * into v_claim from public.resolution_claims where id = p_claim;
  select reporter_id into v_reporter from public.issues where id = v_claim.issue_id;
  select fixed into v_reporter_vote from public.resolution_votes where claim_id = p_claim and user_id = v_reporter;
  select count(*) filter (where fixed), count(*) filter (where not fixed)
    into v_fixed, v_not_fixed
  from public.resolution_votes where claim_id = p_claim;
  v_needed := case when v_claim.claimant_role in ('reporter', 'moderator') then 1 else 3 end;

  if v_reporter_vote is not null then
    return private.close_claim(p_claim, case when v_reporter_vote then 'confirmed' else 'disputed' end, v_reporter, 'reporter', null);
  elsif v_fixed >= v_needed and v_fixed >= 2 * v_not_fixed then
    return private.close_claim(p_claim, 'confirmed', null, 'system', null);
  elsif v_not_fixed >= 3 and v_not_fixed > v_fixed then
    return private.close_claim(p_claim, 'disputed', null, 'system', null);
  end if;
  return 'RESOLUTION_PENDING_VERIFICATION';
end;
$$;

revoke execute on function
  private.close_claim(uuid, text, uuid, text, text), private.settle_claim(uuid)
  from public;

-- ---------------------------------------------------------------------------
-- Residents: claim a fix and answer "is it fixed?"
-- ---------------------------------------------------------------------------
create function public.claim_resolution(p_issue uuid, p_note text, p_image_paths text[])
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\r\n\f'), '');
  v_paths text[] := coalesce(p_image_paths, '{}');
  v_path text;
  v_issue public.issues%rowtype;
  v_role text;
  v_id uuid;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_note is not null and char_length(v_note) not between 3 and 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  select * into v_issue from public.issues where id = p_issue for update;
  if not found or not private.is_public_status(v_issue.status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_issue.status = 'RESOLUTION_PENDING_VERIFICATION' then
    raise exception 'already_claimed' using errcode = '55000';
  end if;
  if not private.is_open_status(v_issue.status) then
    raise exception 'not_open' using errcode = '55000';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 9));
  if (select count(*) from public.resolution_claims
      where claimant_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;
  -- After neighbours or a moderator turned down your claim, wait a week before claiming this issue again.
  if exists (select 1 from public.resolution_claims
             where claimant_id = v_uid and issue_id = p_issue and outcome in ('disputed', 'removed')
               and closed_at > now() - interval '7 days') then
    raise exception 'cooldown' using errcode = 'P0001';
  end if;

  if coalesce(array_length(v_paths, 1), 0) not between 1 and 4
     or (select count(distinct x) from unnest(v_paths) x) <> array_length(v_paths, 1) then
    raise exception 'invalid_image' using errcode = '22023';
  end if;
  foreach v_path in array v_paths loop
    if v_path is null
       or v_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|png)$'
       or not exists (select 1 from storage.objects
                      where bucket_id = 'issue-images' and name = v_path and owner_id = v_uid::text for share)
       or private.is_attached_image(v_path) then
      raise exception 'invalid_image' using errcode = '22023';
    end if;
  end loop;

  v_role := private.actor_role(v_issue.reporter_id);
  insert into public.resolution_claims (issue_id, claimant_id, claimant_role, note, prior_status)
  values (p_issue, v_uid, v_role, v_note, v_issue.status)
  returning id into v_id;
  insert into public.resolution_photos (claim_id, storage_path)
  select v_id, x from unnest(v_paths) with ordinality as t(x, n) order by n;

  update public.issues set status = 'RESOLUTION_PENDING_VERIFICATION' where id = p_issue;
  insert into public.issue_events (issue_id, kind, actor_id, actor_role, note, claim_id)
  values (p_issue, 'resolution_claimed', v_uid, v_role, v_note, v_id);
  perform private.notify_followers(p_issue, 'resolution_claimed', v_uid);
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'resolution_claimed', pg_catalog.jsonb_build_object('issue_id', p_issue, 'claim_id', v_id));
  return v_id;
end;
$$;

create function public.vote_resolution(p_issue uuid, p_fixed boolean)
returns table (status public.issue_status, fixed_votes integer, not_fixed_votes integer)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_issue public.issues%rowtype;
  v_claim public.resolution_claims%rowtype;
begin
  if not private.is_real_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_fixed is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select * into v_issue from public.issues i where i.id = p_issue for update;
  if not found or not private.is_public_status(v_issue.status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_claim from public.resolution_claims c where c.issue_id = p_issue and c.outcome = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = '55000';
  end if;
  if v_claim.claimant_id = v_uid then
    raise exception 'own_claim' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 10));
  if (select count(*) from public.resolution_votes v
      where v.user_id = v_uid and v.created_at > now() - interval '24 hours') >= 100 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;

  insert into public.resolution_votes (claim_id, user_id, fixed) values (v_claim.id, v_uid, p_fixed)
  on conflict (claim_id, user_id) do update set fixed = excluded.fixed;

  status := private.settle_claim(v_claim.id);
  select count(*) filter (where v.fixed)::int, count(*) filter (where not v.fixed)::int
    into fixed_votes, not_fixed_votes
  from public.resolution_votes v where v.claim_id = v_claim.id;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderators: work started, escalations, settling claims, follow-up list
-- ---------------------------------------------------------------------------
create function public.mark_in_progress(p_issue uuid, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status public.issue_status;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_note is not null and char_length(v_note) not between 3 and 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select i.status into v_status from public.issues i where i.id = p_issue for update;
  if not found or not private.is_public_status(v_status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('APPROVED', 'RECURRING') then
    raise exception 'not_open' using errcode = '55000';
  end if;

  update public.issues set status = 'IN_PROGRESS' where id = p_issue;
  insert into public.issue_events (issue_id, kind, actor_id, actor_role, note)
  values (p_issue, 'in_progress', v_uid, 'moderator', v_note);
  perform private.notify_followers(p_issue, 'issue_in_progress', v_uid);
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'issue_in_progress', pg_catalog.jsonb_build_object('issue_id', p_issue, 'note', v_note));
end;
$$;

create function public.record_escalation(p_issue uuid, p_authority text, p_reference text default null, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_authority text := btrim(coalesce(p_authority, ''));
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status public.issue_status;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_authority) not between 2 and 100
     or (v_reference is not null and char_length(v_reference) > 60)
     or (v_note is not null and char_length(v_note) not between 3 and 500) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select i.status into v_status from public.issues i where i.id = p_issue for update;
  if not found or not private.is_public_status(v_status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_status = 'RESOLVED' then
    raise exception 'not_open' using errcode = '55000';
  end if;

  insert into public.issue_events (issue_id, kind, actor_id, actor_role, authority, reference, note)
  values (p_issue, 'escalated', v_uid, 'moderator', v_authority, v_reference, v_note);
  perform private.notify_followers(p_issue, 'issue_escalated', v_uid);
  insert into public.audit_logs (actor_id, action, details)
  values (v_uid, 'issue_escalated',
          pg_catalog.jsonb_build_object('issue_id', p_issue, 'authority', v_authority, 'reference', v_reference));
end;
$$;

-- confirm: the fix is real. dispute: it is not fixed. remove: the claim is abusive or unrelated;
-- its photos stop being public.
create function public.decide_resolution(p_issue uuid, p_decision text, p_note text)
returns public.issue_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_status public.issue_status;
  v_claim public.resolution_claims%rowtype;
  v_result public.issue_status;
begin
  if v_uid is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('confirm', 'dispute', 'remove') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if char_length(v_note) not between 3 and 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select i.status into v_status from public.issues i where i.id = p_issue for update;
  if not found or not private.is_public_status(v_status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_claim from public.resolution_claims c where c.issue_id = p_issue and c.outcome = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = '55000';
  end if;
  if v_claim.claimant_id = v_uid then
    raise exception 'own_claim' using errcode = '42501';
  end if;

  v_result := private.close_claim(
    v_claim.id,
    case p_decision when 'confirm' then 'confirmed' when 'dispute' then 'disputed' else 'removed' end,
    v_uid, 'moderator', v_note);
  insert into public.audit_logs (actor_id, action, target_user_id, details)
  values (v_uid, 'resolution_' || p_decision, v_claim.claimant_id,
          pg_catalog.jsonb_build_object('issue_id', p_issue, 'claim_id', v_claim.id, 'note', v_note));
  return v_result;
end;
$$;

-- Unresolved issues, longest without any recorded action first.
create function public.followup_queue(p_limit integer default 50)
returns table (
  id uuid, title text, category public.issue_category, severity smallint, status public.issue_status,
  open_since timestamptz, last_action_at timestamptz, support_count integer, escalation_count integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_moderator() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select i.id, i.title, i.category, i.severity, i.status,
           coalesce(i.reviewed_at, i.created_at),
           greatest(coalesce(i.reviewed_at, i.created_at),
                    (select max(e.created_at) from public.issue_events e where e.issue_id = i.id)),
           (select count(*)::int from public.issue_supports s where s.issue_id = i.id),
           (select count(*)::int from public.issue_events e where e.issue_id = i.id and e.kind = 'escalated')
    from public.issues i
    where i.status in ('APPROVED', 'IN_PROGRESS', 'RECURRING', 'RESOLUTION_PENDING_VERIFICATION')
    order by 7 asc, 8 desc, i.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public reads
-- ---------------------------------------------------------------------------
-- The issue's history, oldest first. "reported" comes from the issue itself.
create function public.issue_timeline(p_issue uuid)
returns table (
  kind text, created_at timestamptz, actor_role text, note text, authority text, reference text,
  related_issue uuid, image_paths text[]
)
language sql stable security definer set search_path = ''
as $$
  select t.kind, t.created_at, t.actor_role, t.note, t.authority, t.reference, t.related_issue, t.image_paths
  from (
    select 0::bigint as ord, 'reported'::text as kind, i.created_at, 'reporter'::text as actor_role,
           null::text as note, null::text as authority, null::text as reference,
           null::uuid as related_issue, '{}'::text[] as image_paths
    from public.issues i
    where i.id = p_issue and private.is_public_status(i.status)
    union all
    select e.id, e.kind, e.created_at, e.actor_role, e.note, e.authority, e.reference,
           (select r.id from public.issues r where r.id = e.related_issue and private.is_public_status(r.status)),
           coalesce((select array_agg(rp.storage_path order by rp.seq)
                     from public.resolution_photos rp
                     join public.resolution_claims c on c.id = rp.claim_id
                     where rp.claim_id = e.claim_id and e.kind = 'resolution_claimed' and c.outcome <> 'removed'), '{}')
    from public.issue_events e
    join public.issues i on i.id = e.issue_id
    where e.issue_id = p_issue and private.is_public_status(i.status)
  ) t
  order by t.ord
  limit 200
$$;

-- The open "is it fixed?" question on an issue, if there is one.
create function public.resolution_state(p_issue uuid)
returns table (
  claim_id uuid, created_at timestamptz, claimant_role text, note text, image_paths text[],
  fixed_votes integer, not_fixed_votes integer, needed integer, my_vote boolean, is_my_claim boolean
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.created_at, c.claimant_role, c.note,
         coalesce((select array_agg(rp.storage_path order by rp.seq) from public.resolution_photos rp where rp.claim_id = c.id), '{}'),
         (select count(*)::int from public.resolution_votes v where v.claim_id = c.id and v.fixed),
         (select count(*)::int from public.resolution_votes v where v.claim_id = c.id and not v.fixed),
         case when c.claimant_role in ('reporter', 'moderator') then 1 else 3 end,
         (select v.fixed from public.resolution_votes v where v.claim_id = c.id and v.user_id = auth.uid()),
         c.claimant_id = auth.uid() and auth.uid() is not null
  from public.resolution_claims c
  join public.issues i on i.id = c.issue_id
  where c.issue_id = p_issue and c.outcome = 'pending' and private.is_public_status(i.status)
$$;

-- Contributions now also count confirmed fixes and answers that matched the outcome.
drop function public.my_contributions();
create function public.my_contributions()
returns table (
  approved_reports integer, supports_received integer, comments_written integer, supports_given integer,
  fixes_confirmed integer, verifications integer
)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*)::int from public.issues where reporter_id = auth.uid() and private.is_public_status(status)),
    (select count(*)::int from public.issue_supports s join public.issues i on i.id = s.issue_id
      where i.reporter_id = auth.uid() and private.is_public_status(i.status)),
    (select count(*)::int from public.issue_comments where author_id = auth.uid() and hidden_at is null),
    (select count(*)::int from public.issue_supports where user_id = auth.uid()),
    (select count(*)::int from public.resolution_claims where claimant_id = auth.uid() and outcome = 'confirmed'),
    (select count(*)::int from public.resolution_votes v join public.resolution_claims c on c.id = v.claim_id
      where v.user_id = auth.uid()
        and ((c.outcome = 'confirmed' and v.fixed) or (c.outcome = 'disputed' and not v.fixed)))
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.claim_resolution(uuid, text, text[]), public.vote_resolution(uuid, boolean),
  public.mark_in_progress(uuid, text), public.record_escalation(uuid, text, text, text),
  public.decide_resolution(uuid, text, text), public.followup_queue(integer),
  public.issue_timeline(uuid), public.resolution_state(uuid), public.my_contributions()
  from public, anon, authenticated, service_role;
grant execute on function public.issue_timeline(uuid), public.resolution_state(uuid) to anon, authenticated;
grant execute on function
  public.claim_resolution(uuid, text, text[]), public.vote_resolution(uuid, boolean),
  public.mark_in_progress(uuid, text), public.record_escalation(uuid, text, text, text),
  public.decide_resolution(uuid, text, text), public.followup_queue(integer), public.my_contributions()
  to authenticated;
