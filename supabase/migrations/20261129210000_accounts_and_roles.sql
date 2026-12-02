-- Phase 2: localities, private profiles, roles and the role audit trail.
create extension if not exists postgis with schema extensions;

-- Functions here are not reachable through the Data API.
create schema if not exists private;
revoke all on schema private from public;

-- Localities: public reference data. Left empty until verified data is loaded.
create table public.localities (
  id uuid primary key default gen_random_uuid(),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  state text,
  city text not null,
  name text not null,
  centroid extensions.geography(point, 4326),
  source text not null,
  source_ref text,
  created_at timestamptz not null default now(),
  unique nulls not distinct (country_code, state, city, name)
);
create index localities_centroid_idx on public.localities using gist (centroid);

-- Profiles: private to their owner. Email stays in auth.users.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (
    char_length(display_name) between 2 and 50
    and display_name = btrim(display_name, E' \t\r\n\f')
  ),
  home_locality_id uuid references public.localities (id) on delete set null,
  -- What the resident typed. Unverified; linked to a locality in Phase 4.
  home_locality_text text check (
    char_length(home_locality_text) between 2 and 100
    and home_locality_text = btrim(home_locality_text, E' \t\r\n\f')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_home_locality_idx on public.profiles (home_locality_id);

-- Roles live apart from profiles so users have nothing to edit.
create type public.app_role as enum ('moderator', 'admin');

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- No foreign keys: history must survive account deletion.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  target_user_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create function private.has_role(required public.app_role)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = required
  );
$$;

create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Sign-up metadata is user-controlled: only two text fields are read, and both
-- are trimmed and bounded. Roles are never taken from it.
create function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  blank constant text := E' \t\r\n\f';
  name_in text := btrim(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''), blank), 50), blank);
  place_in text := btrim(left(btrim(coalesce(new.raw_user_meta_data ->> 'home_locality_text', ''), blank), 100), blank);
begin
  insert into public.profiles (id, display_name, home_locality_text)
  values (
    new.id,
    case when char_length(name_in) >= 2 then name_in else 'Resident' end,
    case when char_length(place_in) >= 2 then place_in end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.audit_role_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    insert into public.audit_logs (actor_id, action, target_user_id, details)
    values (auth.uid(), 'role_revoked', old.user_id,
            jsonb_build_object('role', old.role, 'database_user', session_user));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    insert into public.audit_logs (actor_id, action, target_user_id, details)
    values (auth.uid(), 'role_granted', new.user_id,
            jsonb_build_object('role', new.role, 'database_user', session_user));
  end if;
  return null;
end;
$$;

create trigger user_roles_audit
  after insert or update or delete on public.user_roles
  for each row execute function private.audit_role_change();

revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.has_role(public.app_role) to authenticated;

-- Permissions: start from nothing, then grant the minimum.
alter table public.localities enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_logs enable row level security;

revoke all on public.localities, public.profiles, public.user_roles, public.audit_logs
  from public, anon, authenticated, service_role;

grant select on public.localities to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, home_locality_id, home_locality_text)
  on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.audit_logs to authenticated;

grant select, insert, update, delete
  on public.localities, public.profiles, public.user_roles to service_role;
grant select on public.audit_logs to service_role;

create policy "Anyone can read localities"
  on public.localities for select to anon, authenticated
  using (true);

create policy "Users read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users read their own roles"
  on public.user_roles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Admins read audit logs"
  on public.audit_logs for select to authenticated
  using ((select private.has_role('admin')));

-- Accounts created before this migration get a profile too.
insert into public.profiles (id, display_name)
select id, 'Resident' from auth.users
on conflict (id) do nothing;
