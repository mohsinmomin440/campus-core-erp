-- ============================================================================
-- CampusCore ERP — Migration 0007: Placements, Events, Notices, Complaints
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Placements & Internships
-- ----------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  industry text not null,
  website text,
  hr_name text not null,
  hr_email text not null,
  hr_phone text,
  city text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_companies_updated_at
  before update on public.companies
  for each row execute function public.set_updated_at();

create table if not exists public.placement_drives (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  job_title text not null,
  job_type text not null default 'full_time' check (job_type in ('full_time', 'internship', 'ppo')),
  package_ctc text,
  location text,
  description text,
  min_cgpa numeric(4,2) not null default 0 check (min_cgpa >= 0),
  max_backlogs integer not null default 0 check (max_backlogs >= 0),
  eligible_course_ids uuid[] default array[]::uuid[],
  drive_date date not null,
  application_deadline timestamptz not null,
  status text not null default 'open' check (status in ('upcoming', 'open', 'closed', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists placement_drives_company_idx on public.placement_drives (company_id);
create index if not exists placement_drives_year_idx on public.placement_drives (academic_year_id);
create index if not exists placement_drives_status_idx on public.placement_drives (status);

create trigger trg_placement_drives_updated_at
  before update on public.placement_drives
  for each row execute function public.set_updated_at();

create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  drive_id uuid not null references public.placement_drives(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  resume_path text not null,
  cover_note text,
  status text not null default 'applied' check (
    status in ('applied', 'shortlisted', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')
  ),
  interview_at timestamptz,
  interview_mode text,
  interview_notes text,
  applied_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (drive_id, student_id)
);

create index if not exists job_apps_drive_idx on public.job_applications (drive_id);
create index if not exists job_apps_student_idx on public.job_applications (student_id);
create index if not exists job_apps_status_idx on public.job_applications (status);

create trigger trg_job_applications_updated_at
  before update on public.job_applications
  for each row execute function public.set_updated_at();

create table if not exists public.internships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  company_name text not null,
  role_title text not null,
  start_date date not null,
  end_date date,
  stipend_monthly numeric(10,2) default 0 check (stipend_monthly >= 0),
  certificate_path text,
  status text not null default 'ongoing' check (status in ('ongoing', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists internships_student_idx on public.internships (student_id);
create index if not exists internships_company_idx on public.internships (company_id);

create trigger trg_internships_updated_at
  before update on public.internships
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Events & Certificates
-- ----------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null check (category in ('academic', 'cultural', 'sports', 'technical', 'workshop', 'seminar')),
  description text not null,
  venue text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  max_participants integer check (max_participants > 0),
  organizer_profile_id uuid references public.profiles(id) on delete set null,
  status text not null default 'upcoming' check (status in ('upcoming', 'ongoing', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at >= start_at)
);

create index if not exists events_start_idx on public.events (start_at desc);

create trigger trg_events_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  participant_profile_id uuid not null references public.profiles(id) on delete cascade,
  participant_role text not null,
  attended boolean not null default false,
  result_position text,
  registered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, participant_profile_id)
);

create index if not exists event_regs_event_idx on public.event_registrations (event_id);
create index if not exists event_regs_participant_idx on public.event_registrations (participant_profile_id);

create trigger trg_event_registrations_updated_at
  before update on public.event_registrations
  for each row execute function public.set_updated_at();

create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  recipient_profile_id uuid not null references public.profiles(id) on delete cascade,
  certificate_no text not null unique,
  title text not null,
  file_path text,
  issued_at timestamptz not null default now(),
  issued_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, recipient_profile_id)
);

create index if not exists certificates_event_idx on public.certificates (event_id);
create index if not exists certificates_recipient_idx on public.certificates (recipient_profile_id);

create trigger trg_certificates_updated_at
  before update on public.certificates
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Notice Board & Realtime Notifications
-- ----------------------------------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  category text not null default 'general' check (
    category in ('general', 'academic', 'examination', 'holiday', 'fee', 'placement', 'event', 'urgent')
  ),
  target_roles text[] not null default array['student', 'faculty', 'parent']::text[],
  target_department_id uuid references public.departments(id) on delete set null,
  attachment_path text,
  publish_at timestamptz not null default now(),
  expires_at timestamptz,
  is_pinned boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notices_publish_idx on public.notices (publish_at desc);
create index if not exists notices_dept_idx on public.notices (target_department_id);
create index if not exists notices_target_roles_gin on public.notices using gin (target_roles);

create trigger trg_notices_updated_at
  before update on public.notices
  for each row execute function public.set_updated_at();

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_profile_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  notification_type text not null default 'general' check (
    notification_type in ('general', 'fee_due', 'attendance_alert', 'exam', 'assignment', 'notice', 'complaint', 'library')
  ),
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notifications_recipient_unread_idx
  on public.notifications (recipient_profile_id, is_read, created_at desc);

create trigger trg_notifications_updated_at
  before update on public.notifications
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Complaints & Resolution Comments
-- ----------------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  complainant_profile_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (
    category in ('academic', 'facility', 'hostel', 'transport', 'library', 'fee', 'harassment', 'it_support', 'other')
  ),
  subject text not null,
  description text not null,
  attachment_path text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  hostel_id uuid references public.hostels(id) on delete set null,
  resolution_notes text,
  resolved_at timestamptz,
  rating integer check (rating between 1 and 5),
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists complaints_complainant_idx on public.complaints (complainant_profile_id);
create index if not exists complaints_assigned_idx on public.complaints (assigned_to);
create index if not exists complaints_status_idx on public.complaints (status);
create index if not exists complaints_hostel_idx on public.complaints (hostel_id);

create trigger trg_complaints_updated_at
  before update on public.complaints
  for each row execute function public.set_updated_at();

create table if not exists public.complaint_comments (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author_profile_id uuid not null references public.profiles(id) on delete cascade,
  comment_text text not null,
  is_internal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists complaint_comments_complaint_idx on public.complaint_comments (complaint_id);

create trigger trg_complaint_comments_updated_at
  before update on public.complaint_comments
  for each row execute function public.set_updated_at();
