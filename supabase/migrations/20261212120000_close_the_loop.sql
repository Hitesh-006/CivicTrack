-- Close the loop: file complaints with the authority, track them in public, and report cards per area.
--
-- CivicTrack never contacts an authority itself. Residents file with the official channel (WhatsApp, phone,
-- portal) using a prepared message, then record the complaint number here. Everyone can see that a complaint
-- was filed, with which authority, its number, and what the authority did with it; never who filed it.
-- Ward and district report cards are public pages built from approved reports only.

-- ---------------------------------------------------------------------------
-- Timeline and notification kinds
-- ---------------------------------------------------------------------------
alter table public.issue_events drop constraint issue_events_kind_check;
alter table public.issue_events add constraint issue_events_kind_check check (kind in (
  'approved', 'recurrence_of', 'recurred', 'in_progress', 'escalated',
  'resolution_claimed', 'resolution_confirmed', 'resolution_disputed', 'resolution_removed',
  'complaint_filed', 'complaint_updated'
));
-- What the authority did, for complaint_updated events.
alter table public.issue_events add column detail text
  check (detail is null or detail in ('acknowledged', 'authority_closed', 'rejected'));

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'report_approved', 'report_rejected', 'new_comment', 'comment_hidden',
  'issue_in_progress', 'issue_escalated', 'resolution_claimed', 'issue_resolved',
  'resolution_disputed', 'issue_recurred', 'complaint_answered'
));

-- ---------------------------------------------------------------------------
-- Official channels (verified by hand; each row keeps its source and the date it was checked)
-- ---------------------------------------------------------------------------
create table public.authority_channels (
  id uuid primary key default gen_random_uuid(),
  -- city: matches wards.city; district: matches districts.code; state: matches districts.state / wards.state.
  scope text not null check (scope in ('city', 'district', 'state')),
  place text not null check (char_length(place) between 2 and 80),
  authority text not null check (char_length(authority) between 2 and 100),
  authority_local text check (authority_local is null or char_length(authority_local) between 2 and 100),
  kind text not null check (kind in ('whatsapp', 'phone', 'web', 'email')),
  value text not null,
  -- null: every category.
  categories public.issue_category[],
  -- A short fixed note, translated in the app: water_sewage, escalation.
  note_key text check (note_key is null or note_key in ('water_sewage', 'escalation')),
  ordinal integer not null default 0,
  source_url text not null check (source_url ~ '^https://'),
  checked_on date not null,
  active boolean not null default true,
  constraint authority_channels_value check (
    case kind
      when 'whatsapp' then value ~ '^[1-9][0-9]{7,14}$'
      when 'phone' then value ~ '^[0-9]{3,15}$'
      when 'web' then value ~ '^https://[^\s]+$'
      when 'email' then value ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'
    end
  ),
  unique (scope, place, kind, value)
);
alter table public.authority_channels enable row level security;
revoke all on public.authority_channels from public, anon, authenticated;
grant select, insert, update, delete on public.authority_channels to service_role;

-- ---------------------------------------------------------------------------
-- Complaints residents filed with an authority
-- ---------------------------------------------------------------------------
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues (id) on delete cascade,
  -- Private: shown publicly only as a role.
  filed_by uuid not null references auth.users (id) on delete cascade,
  filer_role text not null check (filer_role in ('moderator', 'reporter', 'resident')),
  channel_id uuid references public.authority_channels (id) on delete set null,
  authority text not null check (char_length(authority) between 2 and 100),
  reference text check (reference is null or reference ~ '^[A-Za-z0-9][A-Za-z0-9/#._-]{0,39}$'),
  filed_on date not null,
  status text not null default 'filed' check (status in ('filed', 'acknowledged', 'authority_closed', 'rejected')),
  status_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (issue_id, filed_by, authority)
);
create index complaints_issue_idx on public.complaints (issue_id);
create index complaints_filer_idx on public.complaints (filed_by, created_at);
alter table public.complaints enable row level security;
revoke all on public.complaints from public, anon, authenticated;
grant select, insert, update, delete on public.complaints to service_role;

-- Removing a complaint record also removes its timeline entries.
alter table public.issue_events add column complaint_id uuid references public.complaints (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Where an issue is, and where to file it
-- ---------------------------------------------------------------------------
create function public.issue_place(p_issue uuid)
returns table (
  ward_id uuid, ward_code text, ward_number integer, ward_name text, ward_name_local text,
  corporation text, corporation_local text, city text,
  district_id uuid, district_code text, district_name text, district_name_local text, state text, local_lang text
)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.code, w.number, w.name, w.name_local, w.corporation, w.corporation_local, w.city,
         d.id, d.code, d.name, d.name_local, coalesce(d.state, w.state), coalesce(w.local_lang, d.local_lang)
  from public.issues i
  left join public.wards w on w.id = i.ward_id
  left join public.districts d on d.id = i.district_id
  where i.id = p_issue and private.is_public_status(i.status)
$$;

-- Official channels for an issue: the city's first, then the district's, then the state's.
create function public.filing_channels(p_issue uuid)
returns table (
  id uuid, scope text, authority text, authority_local text, kind text, value text,
  note_key text, source_url text, checked_on date
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.scope, c.authority, c.authority_local, c.kind, c.value, c.note_key, c.source_url, c.checked_on
  from public.issues i
  left join public.wards w on w.id = i.ward_id
  left join public.districts d on d.id = i.district_id
  join public.authority_channels c
    on c.active
   and (c.categories is null or i.category = any (c.categories))
   and ((c.scope = 'city' and c.place = w.city)
        or (c.scope = 'district' and c.place = d.code)
        or (c.scope = 'state' and c.place = coalesce(d.state, w.state)))
  where i.id = p_issue and private.is_public_status(i.status)
  order by case c.scope when 'city' then 0 when 'district' then 1 else 2 end, c.ordinal, c.authority, c.kind
$$;

-- ---------------------------------------------------------------------------
-- Recording and updating complaints
-- ---------------------------------------------------------------------------
create function public.record_complaint(
  p_issue uuid,
  p_channel uuid default null,
  p_authority text default null,
  p_reference text default null,
  p_filed_on date default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_issue public.issues%rowtype;
  v_authority text := btrim(coalesce(p_authority, ''));
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
  v_filed_on date := coalesce(p_filed_on, (now() at time zone 'Asia/Kolkata')::date);
  v_role text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_issue from public.issues i where i.id = p_issue for update;
  if not found or not private.is_public_status(v_issue.status) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_issue.status = 'RESOLVED' then
    raise exception 'not_open' using errcode = '55000';
  end if;
  if p_channel is not null then
    -- The channel must be one offered for this issue.
    select c.authority into v_authority from public.filing_channels(p_issue) c where c.id = p_channel;
    if not found then
      raise exception 'invalid_input' using errcode = '22023';
    end if;
  end if;
  if char_length(v_authority) not between 2 and 100
     or (v_reference is not null and v_reference !~ '^[A-Za-z0-9][A-Za-z0-9/#._-]{0,39}$')
     or v_filed_on > (now() at time zone 'Asia/Kolkata')::date
     or v_filed_on < (v_issue.created_at at time zone 'Asia/Kolkata')::date - 30 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if (select count(*) from public.complaints c where c.filed_by = v_uid and c.created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limit' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.complaints c where c.issue_id = p_issue and c.filed_by = v_uid and c.authority = v_authority) then
    raise exception 'duplicate' using errcode = '23505';
  end if;

  v_role := private.actor_role(v_issue.reporter_id);
  insert into public.complaints (issue_id, filed_by, filer_role, channel_id, authority, reference, filed_on)
  values (p_issue, v_uid, v_role, p_channel, v_authority, v_reference, v_filed_on)
  returning id into v_id;
  insert into public.issue_events (issue_id, kind, actor_id, actor_role, authority, reference, complaint_id)
  values (p_issue, 'complaint_filed', v_uid, v_role, v_authority, v_reference, v_id);
  perform private.notify_followers(p_issue, 'issue_escalated', v_uid);
  return v_id;
end;
$$;

-- Only the person who filed a complaint says what the authority did with it.
create function public.update_complaint(p_complaint uuid, p_status text, p_reference text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.complaints%rowtype;
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_c from public.complaints c where c.id = p_complaint for update;
  if not found or v_c.filed_by <> v_uid then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_status is null or p_status not in ('acknowledged', 'authority_closed', 'rejected')
     or (v_reference is not null and v_reference !~ '^[A-Za-z0-9][A-Za-z0-9/#._-]{0,39}$') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_status = v_c.status and (v_reference is null or v_reference is not distinct from v_c.reference) then
    raise exception 'unchanged' using errcode = '55000';
  end if;

  update public.complaints
  set status = p_status, status_changed_at = now(), reference = coalesce(v_reference, reference)
  where id = p_complaint;
  insert into public.issue_events (issue_id, kind, actor_id, actor_role, authority, reference, detail, complaint_id)
  values (v_c.issue_id, 'complaint_updated', v_uid, v_c.filer_role, v_c.authority, coalesce(v_reference, v_c.reference),
          p_status, p_complaint);
  if p_status in ('authority_closed', 'rejected') and p_status <> v_c.status then
    perform private.notify_followers(v_c.issue_id, 'complaint_answered', v_uid);
  end if;
end;
$$;

-- The filer can take back a record made by mistake; moderators can remove abusive ones.
create function public.remove_complaint(p_complaint uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.complaints%rowtype;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_c from public.complaints c where c.id = p_complaint for update;
  if not found or (v_c.filed_by <> v_uid and not private.is_moderator()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.complaints where id = p_complaint;
  if v_c.filed_by <> v_uid then
    insert into public.audit_logs (actor_id, action, details)
    values (v_uid, 'complaint_removed',
            pg_catalog.jsonb_build_object('issue_id', v_c.issue_id, 'authority', v_c.authority, 'reference', v_c.reference));
  end if;
end;
$$;

-- Public list of complaints on an issue. The filer appears only as a role.
create function public.issue_complaints(p_issue uuid)
returns table (
  id uuid, authority text, reference text, filed_on date, status text, status_changed_at timestamptz,
  filer_role text, is_mine boolean, kind text, channel_value text
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.authority, c.reference, c.filed_on, c.status, c.status_changed_at, c.filer_role,
         c.filed_by = auth.uid() and auth.uid() is not null, ch.kind, ch.value
  from public.complaints c
  join public.issues i on i.id = c.issue_id
  left join public.authority_channels ch on ch.id = c.channel_id
  where c.issue_id = p_issue and private.is_public_status(i.status)
  order by c.filed_on, c.created_at, c.id
  limit 50
$$;

-- The issue timeline now carries what the authority did (detail).
drop function public.issue_timeline(uuid);
create function public.issue_timeline(p_issue uuid)
returns table (
  kind text, created_at timestamptz, actor_role text, note text, authority text, reference text,
  related_issue uuid, image_paths text[], detail text
)
language sql stable security definer set search_path = ''
as $$
  select t.kind, t.created_at, t.actor_role, t.note, t.authority, t.reference, t.related_issue, t.image_paths, t.detail
  from (
    select 0::bigint as ord, 'reported'::text as kind, i.created_at, 'reporter'::text as actor_role,
           null::text as note, null::text as authority, null::text as reference,
           null::uuid as related_issue, '{}'::text[] as image_paths, null::text as detail
    from public.issues i
    where i.id = p_issue and private.is_public_status(i.status)
    union all
    select e.id, e.kind, e.created_at, e.actor_role, e.note, e.authority, e.reference,
           (select r.id from public.issues r where r.id = e.related_issue and private.is_public_status(r.status)),
           coalesce((select array_agg(rp.storage_path order by rp.seq)
                     from public.resolution_photos rp
                     join public.resolution_claims c on c.id = rp.claim_id
                     where rp.claim_id = e.claim_id and e.kind = 'resolution_claimed' and c.outcome <> 'removed'), '{}'),
           e.detail
    from public.issue_events e
    join public.issues i on i.id = e.issue_id
    where e.issue_id = p_issue and private.is_public_status(i.status)
  ) t
  order by t.ord
  limit 200
$$;

-- ---------------------------------------------------------------------------
-- Report cards for wards and districts
-- ---------------------------------------------------------------------------
-- Ward and district ids are random UUIDs, so one id never names both; p_ward now means "this ward or district".
create or replace function private.area_issues(p_here extensions.geography, p_radius_m integer, p_ward uuid)
returns table (
  id uuid, title text, category public.issue_category, severity smallint, status public.issue_status,
  resolved_at timestamptz, recurrence_of uuid, pub_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.title, i.category, i.severity, i.status, i.resolved_at, i.recurrence_of, coalesce(i.reviewed_at, i.created_at)
  from public.issues i
  where private.is_public_status(i.status)
    and case when p_ward is not null then (i.ward_id = p_ward or i.district_id = p_ward)
             else extensions.st_dwithin(i.location, p_here, p_radius_m) end
$$;

create function public.district_health(p_district uuid)
returns table (
  published integer, resolved integer, open_now integer, overdue_now integer,
  median_fix_days numeric, recurrences integer,
  fix_rate_score integer, speed_score integer, backlog_score integer, recurrence_score integer,
  score integer, open_by_category jsonb, oldest_open jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.districts where id = p_district) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return query select * from private.health_of(null, null, p_district);
end;
$$;

create function public.district_trend(p_district uuid)
returns table (month date, reported integer, resolved integer)
language sql stable security definer set search_path = ''
as $$
  with area as (
    select coalesce(i.reviewed_at, i.created_at) as pub_at, i.resolved_at, i.status
    from public.issues i
    where private.is_public_status(i.status) and i.district_id = p_district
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

-- One ward or district by its code, with how complaints filed there went (last 365 days).
create function public.area_card(p_kind text, p_code text)
returns table (
  id uuid, kind text, code text, number integer, name text, name_local text, parent text, parent_local text,
  city text, state text, local_lang text, source text, valid_from date,
  complaints_filed integer, complaints_answered integer, complaints_closed integer,
  complaints_closed_still_open integer, complaints_waiting_30 integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('ward', 'district') or p_code is null or char_length(p_code) > 40 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_kind = 'ward' then
    select w.id into v_id from public.wards w where w.code = p_code;
  else
    select d.id into v_id from public.districts d where d.code = p_code;
  end if;
  if v_id is null then
    return;
  end if;
  return query
    with c as (
      select c.status, c.filed_on, i.status as issue_status
      from public.complaints c
      join public.issues i on i.id = c.issue_id
      where (i.ward_id = v_id or i.district_id = v_id) and private.is_public_status(i.status)
        and c.filed_on > (now() at time zone 'Asia/Kolkata')::date - 365
    ),
    s as (
      select count(*)::int as filed,
             count(*) filter (where c.status <> 'filed')::int as answered,
             count(*) filter (where c.status = 'authority_closed')::int as closed,
             count(*) filter (where c.status = 'authority_closed' and c.issue_status <> 'RESOLVED')::int as closed_open,
             count(*) filter (where c.status = 'filed' and c.issue_status <> 'RESOLVED'
                              and c.filed_on < (now() at time zone 'Asia/Kolkata')::date - 30)::int as waiting
      from c
    )
    select a.id, p_kind, a.code, a.number, a.name, a.name_local, a.parent, a.parent_local, a.city, a.state,
           a.local_lang, a.source, a.valid_from, s.filed, s.answered, s.closed, s.closed_open, s.waiting
    from (
      select w.id, w.code, w.number, w.name, w.name_local, w.corporation as parent, w.corporation_local as parent_local,
             w.city, w.state, w.local_lang, w.source, w.valid_from
      from public.wards w where w.id = v_id
      union all
      select d.id, d.code, null::integer, d.name, d.name_local, d.state, null::text, null::text, d.state,
             d.local_lang, d.source, d.valid_from
      from public.districts d where d.id = v_id
    ) a, s;
end;
$$;

-- Every ward and district, for the report-card index.
create function public.area_index()
returns table (
  kind text, code text, number integer, name text, name_local text, parent text, parent_local text,
  city text, state text, local_lang text
)
language sql stable security definer set search_path = ''
as $$
  select 'district', d.code, null::integer, d.name, d.name_local, d.state, null::text, null::text, d.state, d.local_lang
  from public.districts d
  union all
  select 'ward', w.code, w.number, w.name, w.name_local, w.corporation, w.corporation_local, w.city, w.state, w.local_lang
  from public.wards w
  order by 1, 9, 6, 3, 4
$$;

-- What is loaded where: cities with wards, states with districts, and the official channels for each.
create function public.coverage()
returns table (kind text, place text, state text, areas integer, source text, valid_from date, channels integer)
language sql stable security definer set search_path = ''
as $$
  select 'wards', w.city, min(w.state), count(*)::int, min(w.source), max(w.valid_from),
         (select count(*)::int from public.authority_channels c where c.active and c.scope = 'city' and c.place = w.city)
  from public.wards w group by w.city
  union all
  select 'districts', d.state, d.state, count(*)::int, min(d.source), max(d.valid_from),
         (select count(*)::int from public.authority_channels c where c.active and c.scope = 'state' and c.place = d.state)
  from public.districts d group by d.state
  order by 1 desc, 2
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.issue_place(uuid), public.filing_channels(uuid),
  public.record_complaint(uuid, uuid, text, text, date), public.update_complaint(uuid, text, text),
  public.remove_complaint(uuid), public.issue_complaints(uuid), public.issue_timeline(uuid),
  public.district_health(uuid), public.district_trend(uuid), public.area_card(text, text),
  public.area_index(), public.coverage()
  from public, anon, authenticated, service_role;
grant execute on function
  public.issue_place(uuid), public.filing_channels(uuid), public.issue_complaints(uuid), public.issue_timeline(uuid),
  public.district_health(uuid), public.district_trend(uuid), public.area_card(text, text),
  public.area_index(), public.coverage()
  to anon, authenticated;
grant execute on function
  public.record_complaint(uuid, uuid, text, text, date), public.update_complaint(uuid, text, text),
  public.remove_complaint(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Verified channels (checked 5 Dec 2026). Fix or add rows in a new migration when numbers change.
-- ---------------------------------------------------------------------------
insert into public.authority_channels
  (scope, place, authority, authority_local, kind, value, categories, note_key, ordinal, source_url, checked_on)
values
  ('city', 'Bengaluru', 'Greater Bengaluru Authority (GBA)', 'ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಪ್ರಾಧಿಕಾರ', 'whatsapp', '919480685700',
   '{pothole,damaged_road,garbage,illegal_dumping,blocked_drain,waterlogging,streetlight,footpath,infrastructure_damage,other}',
   null, 1, 'https://site.bbmp.gov.in/otherservices.html', '2026-12-05'),
  ('city', 'Bengaluru', 'Greater Bengaluru Authority (GBA)', 'ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಪ್ರಾಧಿಕಾರ', 'phone', '1533',
   '{pothole,damaged_road,garbage,illegal_dumping,blocked_drain,waterlogging,streetlight,footpath,infrastructure_damage,other}',
   null, 2, 'https://www.thenewsminute.com/article/bbmp-asks-citizens-file-complaints-through-helpline-and-not-twitter-180403', '2026-12-05'),
  ('city', 'Bengaluru', 'Bengaluru Water Supply and Sewerage Board (BWSSB)', 'ಬೆಂಗಳೂರು ಜಲಮಂಡಳಿ', 'whatsapp', '918762228888',
   '{water_supply,blocked_drain}', 'water_sewage', 3,
   'https://www.deccanherald.com/india/karnataka/bengaluru/water-adalat-on-may-25-1221437.html', '2026-12-05'),
  ('city', 'Bengaluru', 'Bengaluru Water Supply and Sewerage Board (BWSSB)', 'ಬೆಂಗಳೂರು ಜಲಮಂಡಳಿ', 'phone', '1916',
   '{water_supply,blocked_drain}', 'water_sewage', 4,
   'https://www.deccanherald.com/india/karnataka/bengaluru/need-help-during-bengaluru-rains-call-here-1140856.html', '2026-12-05'),
  ('state', 'Karnataka', 'Janaspandana, Government of Karnataka', 'ಜನಸ್ಪಂದನ, ಕರ್ನಾಟಕ ಸರ್ಕಾರ', 'web', 'https://ipgrs.karnataka.gov.in/',
   null, 'escalation', 10, 'https://negd.gov.in/isl/Directory/statedata/407', '2026-12-05'),
  ('state', 'Karnataka', 'Janaspandana, Government of Karnataka', 'ಜನಸ್ಪಂದನ, ಕರ್ನಾಟಕ ಸರ್ಕಾರ', 'phone', '1902',
   null, 'escalation', 11,
   'https://www.deccanherald.com/india/karnataka/karnataka-government-reserves-janaspandana-helpline-for-complaints-1077502.html', '2026-12-05');
