-- ============================================================================
-- CampusCore ERP — Migration 0002: Departments, Courses, People, Admissions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Departments
-- ----------------------------------------------------------------------------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  description text,
  hod_faculty_id uuid, -- FK added after faculty table creation
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_departments_updated_at
  before update on public.departments
  for each row execute function public.set_updated_at();

-- Add FK on user_roles.department_id now that departments exists
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_roles_department_id_fkey'
      and conrelid = 'public.user_roles'::regclass
  ) then
    alter table public.user_roles
      add constraint user_roles_department_id_fkey
      foreign key (department_id) references public.departments(id) on delete set null;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Courses
-- ----------------------------------------------------------------------------
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  code text not null unique,
  name text not null,
  degree_level text not null default 'undergraduate' check (
    degree_level in ('diploma', 'undergraduate', 'postgraduate', 'doctorate', 'certificate')
  ),
  duration_years integer not null default 3 check (duration_years between 1 and 8),
  total_semesters integer not null default 6 check (total_semesters between 1 and 16),
  base_fee numeric(12,2) not null default 0 check (base_fee >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists courses_department_id_idx on public.courses (department_id);

create trigger trg_courses_updated_at
  before update on public.courses
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Semesters
-- ----------------------------------------------------------------------------
create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  semester_number integer not null check (semester_number between 1 and 16),
  name text not null, -- e.g. 'Semester 1'
  start_date date,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, academic_year_id, semester_number)
);

create index if not exists semesters_course_id_idx on public.semesters (course_id);
create index if not exists semesters_academic_year_id_idx on public.semesters (academic_year_id);

create trigger trg_semesters_updated_at
  before update on public.semesters
  for each row execute function public.set_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'system_settings_active_semester_id_fkey'
      and conrelid = 'public.system_settings'::regclass
  ) then
    alter table public.system_settings
      add constraint system_settings_active_semester_id_fkey
      foreign key (active_semester_id) references public.semesters(id) on delete set null;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Subjects
-- ----------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_number integer not null check (semester_number between 1 and 16),
  code text not null unique,
  name text not null,
  credits numeric(4,2) not null default 4.00 check (credits > 0),
  subject_type text not null default 'theory' check (subject_type in ('theory', 'practical', 'elective', 'project')),
  max_internal numeric(6,2) not null default 30 check (max_internal >= 0),
  max_external numeric(6,2) not null default 70 check (max_external >= 0),
  max_practical numeric(6,2) not null default 0 check (max_practical >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subjects_department_id_idx on public.subjects (department_id);
create index if not exists subjects_course_id_idx on public.subjects (course_id);

create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Faculty
-- ----------------------------------------------------------------------------
create table if not exists public.faculty (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  employee_code text not null unique,
  department_id uuid not null references public.departments(id) on delete restrict,
  designation text not null default 'Assistant Professor',
  qualification text,
  specialization text,
  experience_years integer not null default 0 check (experience_years >= 0),
  joining_date date not null default current_date,
  weekly_workload_hours integer not null default 18 check (weekly_workload_hours >= 0),
  employment_status text not null default 'active' check (
    employment_status in ('active', 'on_leave', 'resigned', 'retired', 'inactive')
  ),
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists faculty_profile_id_idx on public.faculty (profile_id);
create index if not exists faculty_department_id_idx on public.faculty (department_id);

create trigger trg_faculty_updated_at
  before update on public.faculty
  for each row execute function public.set_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'departments_hod_faculty_id_fkey'
      and conrelid = 'public.departments'::regclass
  ) then
    alter table public.departments
      add constraint departments_hod_faculty_id_fkey
      foreign key (hod_faculty_id) references public.faculty(id) on delete set null;
  end if;
end $$;

create index if not exists departments_hod_faculty_id_idx on public.departments (hod_faculty_id);

-- ----------------------------------------------------------------------------
-- 6. Subject Allocations (Faculty <-> Subject <-> Course/Semester/Section)
-- ----------------------------------------------------------------------------
create table if not exists public.subject_allocations (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  section text not null default 'A',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (faculty_id, subject_id, semester_id, section)
);

create index if not exists subject_allocations_faculty_idx on public.subject_allocations (faculty_id);
create index if not exists subject_allocations_subject_idx on public.subject_allocations (subject_id);
create index if not exists subject_allocations_semester_idx on public.subject_allocations (semester_id);
create index if not exists subject_allocations_course_idx on public.subject_allocations (course_id);

create trigger trg_subject_allocations_updated_at
  before update on public.subject_allocations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Students
-- ----------------------------------------------------------------------------
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  student_code text not null unique,
  admission_number text not null unique,
  department_id uuid not null references public.departments(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  current_semester_id uuid references public.semesters(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  roll_number text,
  section text not null default 'A',
  batch text,
  admission_date date not null default current_date,
  guardian_name text,
  guardian_phone text,
  blood_group text,
  photo_url text,
  status text not null default 'active' check (
    status in ('active', 'promoted', 'transferred', 'graduated', 'suspended', 'inactive')
  ),
  transfer_details text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists students_profile_id_idx on public.students (profile_id);
create index if not exists students_department_id_idx on public.students (department_id);
create index if not exists students_course_id_idx on public.students (course_id);
create index if not exists students_semester_id_idx on public.students (current_semester_id);
create index if not exists students_status_idx on public.students (status) where deleted_at is null;

create trigger trg_students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Enrollments (Student <-> Course/Semester/Academic Year)
-- ----------------------------------------------------------------------------
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  section text not null default 'A',
  status text not null default 'enrolled' check (
    status in ('enrolled', 'promoted', 'completed', 'dropped', 'transferred')
  ),
  enrolled_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id, academic_year_id)
);

create index if not exists enrollments_student_id_idx on public.enrollments (student_id);
create index if not exists enrollments_semester_id_idx on public.enrollments (semester_id);
create index if not exists enrollments_course_id_idx on public.enrollments (course_id);

create trigger trg_enrollments_updated_at
  before update on public.enrollments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Parents & Parent-Student Linking
-- ----------------------------------------------------------------------------
create table if not exists public.parents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  occupation text,
  annual_income numeric(12,2),
  emergency_contact text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists parents_profile_id_idx on public.parents (profile_id);

create trigger trg_parents_updated_at
  before update on public.parents
  for each row execute function public.set_updated_at();

create table if not exists public.parent_students (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parents(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  relationship text not null default 'guardian' check (
    relationship in ('father', 'mother', 'guardian', 'other')
  ),
  is_primary_contact boolean not null default true,
  is_verified boolean not null default false,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (parent_id, student_id)
);

create index if not exists parent_students_parent_id_idx on public.parent_students (parent_id);
create index if not exists parent_students_student_id_idx on public.parent_students (student_id);

create trigger trg_parent_students_updated_at
  before update on public.parent_students
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. Admissions & Student Documents
-- ----------------------------------------------------------------------------
create table if not exists public.admissions (
  id uuid primary key default gen_random_uuid(),
  application_no text not null unique,
  full_name text not null,
  email text not null,
  phone text not null,
  date_of_birth date not null,
  gender text not null check (gender in ('male', 'female', 'other')),
  address text not null,
  previous_qualification text not null,
  previous_percentage numeric(5,2) check (previous_percentage between 0 and 100),
  guardian_name text not null,
  guardian_phone text not null,
  department_id uuid not null references public.departments(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  documents_verified boolean not null default false,
  admission_fee_amount numeric(12,2) not null default 0 check (admission_fee_amount >= 0),
  admission_fee_status text not null default 'unpaid' check (admission_fee_status in ('unpaid', 'pending_verification', 'paid', 'waived')),
  admission_fee_reference text,
  status text not null default 'submitted' check (
    status in ('submitted', 'under_review', 'approved', 'rejected', 'converted')
  ),
  review_notes text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  converted_student_id uuid references public.students(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admissions_department_id_idx on public.admissions (department_id);
create index if not exists admissions_course_id_idx on public.admissions (course_id);
create index if not exists admissions_status_idx on public.admissions (status);
create index if not exists admissions_email_idx on public.admissions (email);

create trigger trg_admissions_updated_at
  before update on public.admissions
  for each row execute function public.set_updated_at();

create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.students(id) on delete cascade,
  admission_id uuid references public.admissions(id) on delete cascade,
  document_type text not null check (
    document_type in ('photo', 'marksheet_10', 'marksheet_12', 'transfer_certificate', 'id_proof', 'migration_cert', 'other')
  ),
  document_name text not null,
  file_path text not null,
  mime_type text,
  file_size_bytes bigint,
  is_verified boolean not null default false,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (student_id is not null or admission_id is not null)
);

create index if not exists student_documents_student_id_idx on public.student_documents (student_id);
create index if not exists student_documents_admission_id_idx on public.student_documents (admission_id);

create trigger trg_student_documents_updated_at
  before update on public.student_documents
  for each row execute function public.set_updated_at();
