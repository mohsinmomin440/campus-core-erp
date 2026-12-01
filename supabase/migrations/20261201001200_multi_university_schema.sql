-- ============================================================================
-- CampusCore ERP — Migration 0012: Multi-University (Multi-Tenant) Architecture
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Universities Master Tenant Table
-- ----------------------------------------------------------------------------
create table if not exists public.universities (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  slug text not null unique,
  university_type text not null default 'university' check (
    university_type in ('university', 'autonomous_college', 'institute', 'polytechnic')
  ),
  email text not null,
  phone text,
  address text,
  website text,
  logo_url text,
  subscription_tier text not null default 'free' check (subscription_tier in ('free', 'standard', 'enterprise')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists universities_slug_idx on public.universities (slug) where deleted_at is null;
create index if not exists universities_active_idx on public.universities (is_active) where deleted_at is null;

drop trigger if exists trg_universities_updated_at on public.universities;
create trigger trg_universities_updated_at
  before update on public.universities
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Seed Initial Default University from existing system_settings
-- ----------------------------------------------------------------------------
do $$
declare
  v_name text;
  v_short text;
  v_email text;
  v_phone text;
  v_addr text;
begin
  select college_name, college_short_name, college_email, college_phone, college_address
  into v_name, v_short, v_email, v_phone, v_addr
  from public.system_settings
  limit 1;

  insert into public.universities (code, name, slug, university_type, email, phone, address, is_active)
  values (
    coalesce(nullif(v_short, ''), 'CCITS'),
    coalesce(nullif(v_name, ''), 'CampusCore Institute of Technology & Sciences'),
    lower(regexp_replace(coalesce(nullif(v_short, ''), 'ccits'), '[^a-zA-Z0-9]+', '-', 'g')),
    'university',
    coalesce(nullif(v_email, ''), 'registrar@campuscore.edu'),
    coalesce(v_phone, '+91-79-26500100'),
    coalesce(v_addr, 'Education City Campus'),
    true
  )
  on conflict (code) do nothing;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Add university_id to profiles, user_roles, audit_logs & ALL tenant tables
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists university_id uuid references public.universities(id) on delete set null;
alter table public.user_roles add column if not exists university_id uuid references public.universities(id) on delete cascade;
alter table public.audit_logs add column if not exists university_id uuid references public.universities(id) on delete set null;

create index if not exists profiles_university_id_idx on public.profiles (university_id);
create index if not exists user_roles_university_id_idx on public.user_roles (university_id);
create index if not exists audit_logs_university_id_idx on public.audit_logs (university_id);

do $$
declare
  v_default_uni_id uuid;
  v_tbl text;
  v_tables text[] := array[
    'academic_years',
    'system_settings',
    'grading_scales',
    'departments',
    'courses',
    'semesters',
    'subjects',
    'faculty',
    'subject_allocations',
    'students',
    'enrollments',
    'parents',
    'parent_students',
    'admissions',
    'student_documents',
    'attendance_sessions',
    'student_attendance',
    'faculty_attendance',
    'leave_applications',
    'examinations',
    'exam_subjects',
    'exam_registrations',
    'marks',
    'results',
    'fee_structures',
    'student_fees',
    'fee_installments',
    'payments',
    'refunds',
    'scholarships',
    'scholarship_applications',
    'study_materials',
    'material_downloads',
    'assignments',
    'assignment_submissions',
    'quizzes',
    'quiz_questions',
    'quiz_options',
    'quiz_attempts',
    'quiz_answers',
    'classrooms',
    'holidays',
    'timetable',
    'book_categories',
    'books',
    'book_transactions',
    'book_reservations',
    'transport_vehicles',
    'transport_routes',
    'transport_stops',
    'student_transport',
    'hostels',
    'hostel_blocks',
    'hostel_rooms',
    'hostel_allocations',
    'hostel_visitors',
    'companies',
    'placement_drives',
    'job_applications',
    'internships',
    'events',
    'event_registrations',
    'certificates',
    'notices',
    'notifications',
    'complaints',
    'complaint_comments'
  ];
begin
  select id into v_default_uni_id from public.universities order by created_at asc limit 1;

  -- Assign existing non-platform users to default university (keep superadmin@campuscore.edu as platform owner with NULL university_id)
  update public.profiles
  set university_id = v_default_uni_id
  where university_id is null
    and email <> 'superadmin@campuscore.edu';

  update public.user_roles ur
  set university_id = p.university_id
  from public.profiles p
  where p.id = ur.user_id
    and ur.university_id is null
    and p.university_id is not null;

  foreach v_tbl in array v_tables loop
    execute format('alter table public.%I add column if not exists university_id uuid references public.universities(id) on delete cascade;', v_tbl);
    if v_default_uni_id is not null then
      execute format('update public.%I set university_id = %L where university_id is null;', v_tbl, v_default_uni_id);
    end if;
    execute format('alter table public.%I alter column university_id set not null;', v_tbl);
    execute format('create index if not exists %I on public.%I (university_id);', v_tbl || '_university_id_idx', v_tbl);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Convert Global Unique Constraints to Composite Per-University Unique Indexes
-- ----------------------------------------------------------------------------
alter table public.academic_years drop constraint if exists academic_years_name_key;
drop index if exists public.academic_years_single_current_idx;
create unique index if not exists academic_years_uni_name_uidx on public.academic_years (university_id, name);
create unique index if not exists academic_years_uni_current_uidx on public.academic_years (university_id) where is_current = true;

create unique index if not exists system_settings_uni_uidx on public.system_settings (university_id);

alter table public.departments drop constraint if exists departments_code_key;
alter table public.departments drop constraint if exists departments_name_key;
create unique index if not exists departments_uni_code_uidx on public.departments (university_id, code) where deleted_at is null;
create unique index if not exists departments_uni_name_uidx on public.departments (university_id, name) where deleted_at is null;

alter table public.courses drop constraint if exists courses_code_key;
create unique index if not exists courses_uni_code_uidx on public.courses (university_id, code) where deleted_at is null;

alter table public.subjects drop constraint if exists subjects_code_key;
create unique index if not exists subjects_uni_code_uidx on public.subjects (university_id, code);

alter table public.faculty drop constraint if exists faculty_employee_code_key;
create unique index if not exists faculty_uni_emp_code_uidx on public.faculty (university_id, employee_code) where deleted_at is null;

alter table public.students drop constraint if exists students_student_code_key;
alter table public.students drop constraint if exists students_admission_number_key;
create unique index if not exists students_uni_code_uidx on public.students (university_id, student_code) where deleted_at is null;
create unique index if not exists students_uni_adm_uidx on public.students (university_id, admission_number) where deleted_at is null;

alter table public.admissions drop constraint if exists admissions_application_no_key;
create unique index if not exists admissions_uni_appno_uidx on public.admissions (university_id, application_no);

alter table public.payments drop constraint if exists payments_receipt_no_key;
create unique index if not exists payments_uni_receipt_uidx on public.payments (university_id, receipt_no);

alter table public.classrooms drop constraint if exists classrooms_room_code_key;
create unique index if not exists classrooms_uni_room_uidx on public.classrooms (university_id, room_code);

alter table public.book_categories drop constraint if exists book_categories_name_key;
alter table public.book_categories drop constraint if exists book_categories_code_key;
create unique index if not exists book_categories_uni_name_uidx on public.book_categories (university_id, name);
create unique index if not exists book_categories_uni_code_uidx on public.book_categories (university_id, code);

alter table public.books drop constraint if exists books_isbn_key;
create unique index if not exists books_uni_isbn_uidx on public.books (university_id, isbn) where isbn is not null and deleted_at is null;

alter table public.transport_vehicles drop constraint if exists transport_vehicles_vehicle_number_key;
create unique index if not exists transport_vehicles_uni_num_uidx on public.transport_vehicles (university_id, vehicle_number);

alter table public.transport_routes drop constraint if exists transport_routes_route_code_key;
create unique index if not exists transport_routes_uni_code_uidx on public.transport_routes (university_id, route_code);

alter table public.hostels drop constraint if exists hostels_name_key;
create unique index if not exists hostels_uni_name_uidx on public.hostels (university_id, name);

alter table public.companies drop constraint if exists companies_name_key;
create unique index if not exists companies_uni_name_uidx on public.companies (university_id, name);

alter table public.certificates drop constraint if exists certificates_certificate_no_key;
create unique index if not exists certificates_uni_no_uidx on public.certificates (university_id, certificate_no);

-- ----------------------------------------------------------------------------
-- 5. Multi-Tenant Helper Functions & Automatic Tenant Stamp Trigger
-- ----------------------------------------------------------------------------
create or replace function private.is_platform_super_admin()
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
      and ur.role = 'super_admin'
      and p.university_id is null
      and p.is_active = true
      and p.deleted_at is null
  );
$$;

create or replace function private.current_university_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.university_id
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active = true
    and p.deleted_at is null
  limit 1;
$$;

create or replace function private.can_access_university(p_university_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_super_admin()
    or (
      p_university_id is not null
      and p_university_id = private.current_university_id()
      and exists (
        select 1 from public.universities u
        where u.id = p_university_id
          and u.is_active = true
          and u.deleted_at is null
      )
    );
$$;

create or replace function private.auto_assign_university_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_uni uuid := private.current_university_id();
  v_is_platform boolean := private.is_platform_super_admin();
begin
  if not v_is_platform and v_user_uni is not null then
    if new.university_id is null then
      new.university_id := v_user_uni;
    elsif new.university_id <> v_user_uni then
      raise exception 'Cross-university tenant violation';
    end if;
  end if;
  return new;
end;
$$;

-- Helper to initialize default academic year, settings, grading scale & book categories for a new university
create or replace function public.initialize_university_defaults(p_university_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uni public.universities%rowtype;
  v_year_id uuid;
begin
  select * into v_uni from public.universities where id = p_university_id;
  if not found then
    raise exception 'University not found';
  end if;

  insert into public.academic_years (university_id, name, start_date, end_date, is_current)
  values (p_university_id, '2026-2027', '2026-07-01', '2027-05-31', true)
  on conflict (university_id, name) do nothing;

  select id into v_year_id
  from public.academic_years
  where university_id = p_university_id and is_current = true
  limit 1;

  insert into public.system_settings (
    university_id, college_name, college_short_name, college_address,
    college_email, college_phone, active_academic_year_id
  )
  values (
    p_university_id,
    v_uni.name,
    v_uni.code,
    coalesce(v_uni.address, 'Main University Campus'),
    v_uni.email,
    coalesce(v_uni.phone, '+91-0000-000000'),
    v_year_id
  )
  on conflict (university_id) do nothing;

  if v_year_id is not null and not exists (
    select 1 from public.grading_scales where university_id = p_university_id and academic_year_id = v_year_id
  ) then
    insert into public.grading_scales (university_id, academic_year_id, grade_letter, min_percentage, max_percentage, grade_point, is_pass, description)
    values
      (p_university_id, v_year_id, 'O',  90.00, 100.00, 10.00, true,  'Outstanding'),
      (p_university_id, v_year_id, 'A+', 80.00,  89.99,  9.00, true,  'Excellent'),
      (p_university_id, v_year_id, 'A',  70.00,  79.99,  8.00, true,  'Very Good'),
      (p_university_id, v_year_id, 'B+', 60.00,  69.99,  7.00, true,  'Good'),
      (p_university_id, v_year_id, 'B',  50.00,  59.99,  6.00, true,  'Above Average'),
      (p_university_id, v_year_id, 'C',  40.00,  49.99,  5.00, true,  'Pass'),
      (p_university_id, v_year_id, 'F',   0.00,  39.99,  0.00, false, 'Fail / Backlog');
  end if;

  insert into public.book_categories (university_id, name, code, description)
  values
    (p_university_id, 'Computer Science & IT', 'CS-IT', 'Programming, databases, networks, AI'),
    (p_university_id, 'Mathematics & Sciences', 'SCI', 'Mathematics, statistics and sciences'),
    (p_university_id, 'Management & Commerce', 'MGMT', 'Management, finance and commerce')
  on conflict (university_id, code) do nothing;
end;
$$;

revoke execute on function private.is_platform_super_admin() from public, anon;
revoke execute on function private.current_university_id() from public, anon;
revoke execute on function private.can_access_university(uuid) from public, anon;
revoke execute on function private.auto_assign_university_id() from public, anon, authenticated;
revoke execute on function public.initialize_university_defaults(uuid) from public, anon, authenticated;

grant execute on function private.is_platform_super_admin() to authenticated;
grant execute on function private.current_university_id() to authenticated;
grant execute on function private.can_access_university(uuid) to authenticated;
