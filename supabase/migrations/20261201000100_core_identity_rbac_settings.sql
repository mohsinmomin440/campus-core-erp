-- ============================================================================
-- CampusCore ERP — Migration 0001: Core Identity, RBAC, Settings, Audit Logs
-- ============================================================================

create extension if not exists pgcrypto;

-- Private schema (never exposed via PostgREST) for secure RLS helpers
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Generic updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text,
  gender text check (gender in ('male', 'female', 'other')),
  date_of_birth date,
  address text,
  avatar_url text,
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists profiles_email_idx on public.profiles (email);
create index if not exists profiles_is_active_idx on public.profiles (is_active) where deleted_at is null;

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. User Roles (Authoritative RBAC assignment)
-- ----------------------------------------------------------------------------
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (
    role in (
      'super_admin',
      'admin',
      'hod',
      'faculty',
      'accountant',
      'librarian',
      'student',
      'parent'
    )
  ),
  department_id uuid, -- FK added after departments table creation in 000200
  is_primary boolean not null default true,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, role)
);

create index if not exists user_roles_user_id_idx on public.user_roles (user_id);
create index if not exists user_roles_role_idx on public.user_roles (role);
create index if not exists user_roles_dept_idx on public.user_roles (department_id);

create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Permissions & Role Permissions
-- ----------------------------------------------------------------------------
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  permission_key text not null unique,
  module text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_permissions_updated_at
  before update on public.permissions
  for each row execute function public.set_updated_at();

create table if not exists public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role text not null check (
    role in (
      'super_admin',
      'admin',
      'hod',
      'faculty',
      'accountant',
      'librarian',
      'student',
      'parent'
    )
  ),
  permission_id uuid not null references public.permissions(id) on delete cascade,
  allowed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (role, permission_id)
);

create index if not exists role_permissions_role_idx on public.role_permissions (role);
create index if not exists role_permissions_perm_idx on public.role_permissions (permission_id);

create trigger trg_role_permissions_updated_at
  before update on public.role_permissions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Academic Years
-- ----------------------------------------------------------------------------
create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, -- e.g. '2026-2027'
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date > start_date)
);

create unique index if not exists academic_years_single_current_idx
  on public.academic_years (is_current) where is_current = true;

create trigger trg_academic_years_updated_at
  before update on public.academic_years
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. System Settings & Configurable Grading Scales
-- ----------------------------------------------------------------------------
create table if not exists public.system_settings (
  id uuid primary key default gen_random_uuid(),
  college_name text not null default 'CampusCore Institute of Technology',
  college_short_name text not null default 'CCIT',
  college_logo_url text,
  college_address text not null default 'CampusCore Academic Enclave, Education City',
  college_email text not null default 'admin@campuscore.edu',
  college_phone text not null default '+91-0000-000000',
  college_website text,
  active_academic_year_id uuid references public.academic_years(id) on delete set null,
  active_semester_id uuid, -- FK added in 000200
  min_attendance_percentage numeric(5,2) not null default 75.00 check (min_attendance_percentage between 0 and 100),
  grading_config jsonb not null default '{
    "sgpa_formula": "credit_weighted",
    "rounding_mode": "standard",
    "max_atkt_backlogs": 2,
    "default_passing_percentage": 40,
    "percentage_to_gpa_divisor": 10
  }'::jsonb,
  fee_config jsonb not null default '{
    "currency": "INR",
    "late_fine_per_day": 50,
    "grace_period_days": 5,
    "receipt_prefix": "CC-REC"
  }'::jsonb,
  notification_config jsonb not null default '{
    "low_attendance_alert": true,
    "fee_due_reminder": true,
    "exam_publish_alert": true,
    "assignment_deadline_alert": true
  }'::jsonb,
  theme_default text not null default 'light' check (theme_default in ('light', 'dark')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_system_settings_updated_at
  before update on public.system_settings
  for each row execute function public.set_updated_at();

create table if not exists public.grading_scales (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid references public.academic_years(id) on delete cascade,
  grade_letter text not null,
  min_percentage numeric(5,2) not null check (min_percentage between 0 and 100),
  max_percentage numeric(5,2) not null check (max_percentage between 0 and 100),
  grade_point numeric(4,2) not null check (grade_point >= 0),
  is_pass boolean not null default true,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_percentage >= min_percentage)
);

create index if not exists grading_scales_year_idx on public.grading_scales (academic_year_id);

create trigger trg_grading_scales_updated_at
  before update on public.grading_scales
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Audit Logs (Immutable security & compliance log)
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  table_name text not null,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  ip_address text,
  user_agent text,
  status text not null default 'success' check (status in ('success', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists audit_logs_actor_idx on public.audit_logs (actor_profile_id);
create index if not exists audit_logs_table_idx on public.audit_logs (table_name);
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 7. Core Security Helper Functions in private schema
-- ----------------------------------------------------------------------------
create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
      and p.deleted_at is null
  );
$$;

create or replace function private.current_user_roles()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    array_agg(ur.role),
    array[]::text[]
  )
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = (select auth.uid())
    and p.is_active = true
    and p.deleted_at is null;
$$;

create or replace function private.has_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and p.is_active = true
      and p.deleted_at is null
      and ur.role = any(p_roles)
  );
$$;

create or replace function private.is_admin_or_super()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(array['super_admin', 'admin']);
$$;

revoke execute on function private.is_active_user() from public, anon;
revoke execute on function private.current_user_roles() from public, anon;
revoke execute on function private.has_role(text[]) from public, anon;
revoke execute on function private.is_admin_or_super() from public, anon;

grant execute on function private.is_active_user() to authenticated;
grant execute on function private.current_user_roles() to authenticated;
grant execute on function private.has_role(text[]) to authenticated;
grant execute on function private.is_admin_or_super() to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Auth Signup Trigger (Creates profile safely; never trusts user_metadata for role)
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_app_role text;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, full_name, email, phone, is_active)
  values (
    new.id,
    v_full_name,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'phone',
    true
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name);

  -- Only assign role from server-controlled app_metadata (never user_metadata)
  v_app_role := new.raw_app_meta_data ->> 'role';
  if v_app_role in ('super_admin', 'admin', 'hod', 'faculty', 'accountant', 'librarian', 'student', 'parent') then
    insert into public.user_roles (user_id, role, is_primary)
    values (new.id, v_app_role, true)
    on conflict (user_id, role) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
