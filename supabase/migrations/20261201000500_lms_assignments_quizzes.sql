-- ============================================================================
-- CampusCore ERP — Migration 0005: LMS, Assignments & Online Quizzes
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Study Materials & Download History
-- ----------------------------------------------------------------------------
create table if not exists public.study_materials (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  title text not null,
  description text,
  material_type text not null check (material_type in ('pdf', 'ppt', 'video_link', 'document')),
  file_path text,
  external_url text,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists study_materials_subject_idx on public.study_materials (subject_id);
create index if not exists study_materials_course_idx on public.study_materials (course_id);
create index if not exists study_materials_semester_idx on public.study_materials (semester_id);
create index if not exists study_materials_faculty_idx on public.study_materials (faculty_id);

create trigger trg_study_materials_updated_at
  before update on public.study_materials
  for each row execute function public.set_updated_at();

create table if not exists public.material_downloads (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.study_materials(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  progress_percentage integer not null default 100 check (progress_percentage between 0 and 100),
  downloaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists material_downloads_material_idx on public.material_downloads (material_id);
create index if not exists material_downloads_student_idx on public.material_downloads (student_id);

create trigger trg_material_downloads_updated_at
  before update on public.material_downloads
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Assignments & Submissions
-- ----------------------------------------------------------------------------
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  subject_allocation_id uuid references public.subject_allocations(id) on delete set null,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  title text not null,
  instructions text not null,
  attachment_path text,
  max_marks numeric(6,2) not null default 20 check (max_marks > 0),
  due_at timestamptz not null,
  allow_late_submission boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists assignments_alloc_idx on public.assignments (subject_allocation_id);
create index if not exists assignments_subject_idx on public.assignments (subject_id);
create index if not exists assignments_semester_idx on public.assignments (semester_id);
create index if not exists assignments_faculty_idx on public.assignments (faculty_id);

create trigger trg_assignments_updated_at
  before update on public.assignments
  for each row execute function public.set_updated_at();

create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  submission_text text,
  file_path text,
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  marks_obtained numeric(6,2) check (marks_obtained >= 0),
  feedback text,
  evaluated_by uuid references public.profiles(id) on delete set null,
  evaluated_at timestamptz,
  status text not null default 'submitted' check (status in ('submitted', 'evaluated', 'resubmit_requested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create index if not exists assignment_subs_assignment_idx on public.assignment_submissions (assignment_id);
create index if not exists assignment_subs_student_idx on public.assignment_submissions (student_id);

create trigger trg_assignment_submissions_updated_at
  before update on public.assignment_submissions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Online Quizzes, Question Bank, Attempts & Answers
-- ----------------------------------------------------------------------------
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  subject_allocation_id uuid references public.subject_allocations(id) on delete set null,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  title text not null,
  description text,
  duration_minutes integer not null default 30 check (duration_minutes between 1 and 300),
  max_attempts integer not null default 1 check (max_attempts between 1 and 10),
  total_marks numeric(6,2) not null default 0 check (total_marks >= 0),
  start_at timestamptz not null,
  end_at timestamptz not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);

create index if not exists quizzes_subject_idx on public.quizzes (subject_id);
create index if not exists quizzes_semester_idx on public.quizzes (semester_id);
create index if not exists quizzes_faculty_idx on public.quizzes (faculty_id);

create trigger trg_quizzes_updated_at
  before update on public.quizzes
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_text text not null,
  question_type text not null default 'mcq' check (question_type in ('mcq', 'true_false')),
  marks numeric(5,2) not null default 1 check (marks > 0),
  sort_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quiz_questions_quiz_idx on public.quiz_questions (quiz_id);

create trigger trg_quiz_questions_updated_at
  before update on public.quiz_questions
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  option_text text not null,
  is_correct boolean not null default false,
  sort_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quiz_options_question_idx on public.quiz_options (question_id);

create trigger trg_quiz_options_updated_at
  before update on public.quiz_options
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  attempt_number integer not null default 1 check (attempt_number >= 1),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric(6,2) not null default 0,
  max_score numeric(6,2) not null default 0,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'auto_submitted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quiz_id, student_id, attempt_number)
);

create index if not exists quiz_attempts_quiz_idx on public.quiz_attempts (quiz_id);
create index if not exists quiz_attempts_student_idx on public.quiz_attempts (student_id);

create trigger trg_quiz_attempts_updated_at
  before update on public.quiz_attempts
  for each row execute function public.set_updated_at();

create table if not exists public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  selected_option_id uuid references public.quiz_options(id) on delete set null,
  is_correct boolean not null default false,
  marks_awarded numeric(5,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index if not exists quiz_answers_attempt_idx on public.quiz_answers (attempt_id);
create index if not exists quiz_answers_question_idx on public.quiz_answers (question_id);

create trigger trg_quiz_answers_updated_at
  before update on public.quiz_answers
  for each row execute function public.set_updated_at();
