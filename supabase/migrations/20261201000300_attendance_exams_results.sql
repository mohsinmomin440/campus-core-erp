-- ============================================================================
-- CampusCore ERP — Migration 0003: Attendance, Leaves, Exams, Marks, Results
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Attendance Sessions (for QR & Class-Wise / Subject-Wise Sessions)
-- ----------------------------------------------------------------------------
create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  subject_allocation_id uuid not null references public.subject_allocations(id) on delete cascade,
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  section text not null default 'A',
  session_date date not null default current_date,
  mode text not null default 'manual' check (mode in ('manual', 'qr')),
  qr_token text unique,
  qr_expires_at timestamptz,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists attendance_sessions_alloc_idx on public.attendance_sessions (subject_allocation_id);
create index if not exists attendance_sessions_faculty_idx on public.attendance_sessions (faculty_id);
create index if not exists attendance_sessions_date_idx on public.attendance_sessions (session_date desc);

create trigger trg_attendance_sessions_updated_at
  before update on public.attendance_sessions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Student Attendance
-- ----------------------------------------------------------------------------
create table if not exists public.student_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.attendance_sessions(id) on delete set null,
  student_id uuid not null references public.students(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  faculty_id uuid references public.faculty(id) on delete set null,
  attendance_date date not null default current_date,
  status text not null check (status in ('present', 'absent', 'late')),
  marked_via text not null default 'manual' check (marked_via in ('manual', 'qr')),
  marked_by uuid references public.profiles(id) on delete set null,
  modified_by uuid references public.profiles(id) on delete set null,
  modification_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, subject_id, attendance_date, session_id)
);

create index if not exists student_attendance_student_idx on public.student_attendance (student_id);
create index if not exists student_attendance_subject_idx on public.student_attendance (subject_id);
create index if not exists student_attendance_date_idx on public.student_attendance (attendance_date desc);
create index if not exists student_attendance_faculty_idx on public.student_attendance (faculty_id);
create index if not exists student_attendance_session_idx on public.student_attendance (session_id);

create trigger trg_student_attendance_updated_at
  before update on public.student_attendance
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Faculty Attendance
-- ----------------------------------------------------------------------------
create table if not exists public.faculty_attendance (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  attendance_date date not null default current_date,
  status text not null check (status in ('present', 'absent', 'leave', 'half_day')),
  check_in_time time,
  check_out_time time,
  marked_by uuid references public.profiles(id) on delete set null,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (faculty_id, attendance_date)
);

create index if not exists faculty_attendance_faculty_idx on public.faculty_attendance (faculty_id);
create index if not exists faculty_attendance_date_idx on public.faculty_attendance (attendance_date desc);

create trigger trg_faculty_attendance_updated_at
  before update on public.faculty_attendance
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Leave Applications (Faculty & Staff)
-- ----------------------------------------------------------------------------
create table if not exists public.leave_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_profile_id uuid not null references public.profiles(id) on delete cascade,
  faculty_id uuid references public.faculty(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  leave_type text not null check (leave_type in ('casual', 'sick', 'earned', 'academic', 'maternity', 'unpaid')),
  from_date date not null,
  to_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date)
);

create index if not exists leave_applications_applicant_idx on public.leave_applications (applicant_profile_id);
create index if not exists leave_applications_faculty_idx on public.leave_applications (faculty_id);
create index if not exists leave_applications_dept_idx on public.leave_applications (department_id);
create index if not exists leave_applications_status_idx on public.leave_applications (status);

create trigger trg_leave_applications_updated_at
  before update on public.leave_applications
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Examinations & Subject Exam Setup
-- ----------------------------------------------------------------------------
create table if not exists public.examinations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  exam_type text not null check (exam_type in ('internal', 'external', 'practical', 'supplementary')),
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists examinations_academic_year_idx on public.examinations (academic_year_id);
create index if not exists examinations_course_idx on public.examinations (course_id);
create index if not exists examinations_semester_idx on public.examinations (semester_id);

create trigger trg_examinations_updated_at
  before update on public.examinations
  for each row execute function public.set_updated_at();

create table if not exists public.exam_subjects (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references public.examinations(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  exam_date date not null,
  start_time time not null,
  end_time time not null,
  room_code text,
  max_internal numeric(6,2) not null default 30 check (max_internal >= 0),
  max_external numeric(6,2) not null default 70 check (max_external >= 0),
  max_practical numeric(6,2) not null default 0 check (max_practical >= 0),
  max_assignment numeric(6,2) not null default 0 check (max_assignment >= 0),
  max_marks numeric(6,2) generated always as (max_internal + max_external + max_practical + max_assignment) stored,
  passing_marks numeric(6,2) not null default 40 check (passing_marks >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (examination_id, subject_id),
  check (end_time > start_time)
);

create index if not exists exam_subjects_exam_idx on public.exam_subjects (examination_id);
create index if not exists exam_subjects_subject_idx on public.exam_subjects (subject_id);

create trigger trg_exam_subjects_updated_at
  before update on public.exam_subjects
  for each row execute function public.set_updated_at();

create table if not exists public.exam_registrations (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references public.examinations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'registered' check (status in ('registered', 'hall_ticket_issued', 'barred', 'cancelled')),
  hall_ticket_no text unique,
  registered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (examination_id, student_id)
);

create index if not exists exam_registrations_exam_idx on public.exam_registrations (examination_id);
create index if not exists exam_registrations_student_idx on public.exam_registrations (student_id);

create trigger trg_exam_registrations_updated_at
  before update on public.exam_registrations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Marks & Consolidated Results
-- ----------------------------------------------------------------------------
create table if not exists public.marks (
  id uuid primary key default gen_random_uuid(),
  exam_subject_id uuid not null references public.exam_subjects(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  internal_marks numeric(6,2) not null default 0 check (internal_marks >= 0),
  external_marks numeric(6,2) not null default 0 check (external_marks >= 0),
  practical_marks numeric(6,2) not null default 0 check (practical_marks >= 0),
  assignment_marks numeric(6,2) not null default 0 check (assignment_marks >= 0),
  total_marks numeric(6,2) generated always as (internal_marks + external_marks + practical_marks + assignment_marks) stored,
  is_absent boolean not null default false,
  entered_by uuid references public.profiles(id) on delete set null,
  verified_by uuid references public.profiles(id) on delete set null,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_subject_id, student_id)
);

create index if not exists marks_exam_subject_idx on public.marks (exam_subject_id);
create index if not exists marks_student_idx on public.marks (student_id);

create trigger trg_marks_updated_at
  before update on public.marks
  for each row execute function public.set_updated_at();

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references public.examinations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  total_obtained numeric(8,2) not null default 0,
  total_max numeric(8,2) not null default 0,
  percentage numeric(5,2) not null default 0,
  sgpa numeric(4,2) not null default 0,
  cgpa numeric(4,2) not null default 0,
  grade text not null default 'F',
  backlog_count integer not null default 0 check (backlog_count >= 0),
  status text not null default 'withheld' check (status in ('pass', 'fail', 'atkt', 'withheld')),
  is_published boolean not null default false,
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (examination_id, student_id)
);

create index if not exists results_exam_idx on public.results (examination_id);
create index if not exists results_student_idx on public.results (student_id);
create index if not exists results_semester_idx on public.results (semester_id);

create trigger trg_results_updated_at
  before update on public.results
  for each row execute function public.set_updated_at();
