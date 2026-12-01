-- ============================================================================
-- CampusCore ERP — Reference Seed Data (Safe, Idempotent)
-- ============================================================================

-- 1. Academic Year
insert into public.academic_years (name, start_date, end_date, is_current)
values ('2026-2027', '2026-07-01', '2027-05-31', true)
on conflict (name) do nothing;

-- 2. Default System Settings (singleton row if empty)
insert into public.system_settings (
  college_name,
  college_short_name,
  college_address,
  college_email,
  college_phone,
  active_academic_year_id
)
select
  'CampusCore Institute of Technology & Sciences',
  'CCITS',
  'Sector 14, Knowledge Park, Education City - 380001',
  'registrar@campuscore.edu',
  '+91-79-26500100',
  (select id from public.academic_years where is_current = true limit 1)
where not exists (select 1 from public.system_settings);

-- 3. Default Configurable Grading Scale (linked to 2026-2027)
do $$
declare
  v_year_id uuid;
begin
  select id into v_year_id from public.academic_years where is_current = true limit 1;
  if v_year_id is not null and not exists (select 1 from public.grading_scales where academic_year_id = v_year_id) then
    insert into public.grading_scales (academic_year_id, grade_letter, min_percentage, max_percentage, grade_point, is_pass, description)
    values
      (v_year_id, 'O',  90.00, 100.00, 10.00, true,  'Outstanding'),
      (v_year_id, 'A+', 80.00,  89.99,  9.00, true,  'Excellent'),
      (v_year_id, 'A',  70.00,  79.99,  8.00, true,  'Very Good'),
      (v_year_id, 'B+', 60.00,  69.99,  7.00, true,  'Good'),
      (v_year_id, 'B',  50.00,  59.99,  6.00, true,  'Above Average'),
      (v_year_id, 'C',  40.00,  49.99,  5.00, true,  'Pass'),
      (v_year_id, 'F',   0.00,  39.99,  0.00, false, 'Fail / Backlog');
  end if;
end $$;

-- 4. Permissions Catalog
insert into public.permissions (permission_key, module, description)
values
  ('dashboard.admin', 'dashboard', 'View institutional admin dashboard and KPIs'),
  ('students.manage', 'students', 'Create, edit, promote, transfer and export students'),
  ('faculty.manage', 'faculty', 'Manage faculty profiles, workload and allocations'),
  ('departments.manage', 'departments', 'Create and manage academic departments and HODs'),
  ('courses.manage', 'courses', 'Manage courses, semesters, subjects and enrollments'),
  ('admissions.manage', 'admissions', 'Review, approve, reject and convert admissions'),
  ('attendance.mark', 'attendance', 'Mark and manage student attendance and QR sessions'),
  ('attendance.faculty', 'attendance', 'Manage faculty attendance and leave approvals'),
  ('exams.manage', 'examinations', 'Create and schedule examinations and subjects'),
  ('results.manage', 'results', 'Enter marks, calculate SGPA/CGPA and publish results'),
  ('fees.manage', 'fees', 'Manage fee structures, manual payments, refunds and receipts'),
  ('scholarships.manage', 'scholarships', 'Manage scholarship categories and approvals'),
  ('lms.manage', 'lms', 'Upload and manage study materials, assignments and quizzes'),
  ('timetable.manage', 'timetable', 'Manage class, lab, faculty and holiday schedules'),
  ('library.manage', 'library', 'Manage book catalog, issues, returns and fines'),
  ('transport.manage', 'transport', 'Manage vehicles, routes, stops and allocations'),
  ('hostel.manage', 'hostel', 'Manage hostels, rooms, allocations and visitors'),
  ('placements.manage', 'placements', 'Manage companies, drives, applications and internships'),
  ('events.manage', 'events', 'Manage campus events and issue certificates'),
  ('notices.manage', 'notices', 'Publish targeted institution and department notices'),
  ('complaints.manage', 'complaints', 'Assign and resolve student and faculty complaints'),
  ('reports.export', 'reports', 'Generate and export PDF and Excel institutional reports'),
  ('settings.manage', 'settings', 'Modify institution settings, grading rules and roles'),
  ('audit.view', 'audit', 'Inspect security audit logs and user session history')
on conflict (permission_key) do nothing;

-- 5. Default Book Categories
insert into public.book_categories (name, code, description)
values
  ('Computer Science & IT', 'CS-IT', 'Programming, databases, networks, AI and software engineering'),
  ('Mathematics & Statistics', 'MATH', 'Calculus, discrete math, linear algebra and probability'),
  ('Management & Commerce', 'MGMT', 'Accounting, finance, marketing and organizational behavior'),
  ('Reference & Periodicals', 'REF', 'Dictionaries, encyclopedias, journals and exam guides')
on conflict (code) do nothing;

-- 6. Default Academic Departments
insert into public.departments (code, name, description)
values
  ('CS', 'Computer Science & Applications', 'BCA, B.Sc IT, MCA and Software Engineering programs'),
  ('MGMT', 'Management & Commerce', 'BBA, B.Com and MBA programs'),
  ('SCI', 'Applied Sciences', 'Mathematics, Physics and Statistics programs')
on conflict (code) do nothing;

-- 7. Sample Courses & Semesters for initial onboarding
do $$
declare
  v_cs_id uuid;
  v_mgmt_id uuid;
  v_year_id uuid;
  v_bca_id uuid;
  v_bba_id uuid;
begin
  select id into v_cs_id from public.departments where code = 'CS';
  select id into v_mgmt_id from public.departments where code = 'MGMT';
  select id into v_year_id from public.academic_years where is_current = true limit 1;

  if v_cs_id is not null then
    insert into public.courses (department_id, code, name, degree_level, duration_years, total_semesters, base_fee)
    values (v_cs_id, 'BCA', 'Bachelor of Computer Applications', 'undergraduate', 3, 6, 35000)
    on conflict (code) do nothing;
  end if;

  if v_mgmt_id is not null then
    insert into public.courses (department_id, code, name, degree_level, duration_years, total_semesters, base_fee)
    values (v_mgmt_id, 'BBA', 'Bachelor of Business Administration', 'undergraduate', 3, 6, 30000)
    on conflict (code) do nothing;
  end if;

  select id into v_bca_id from public.courses where code = 'BCA';
  select id into v_bba_id from public.courses where code = 'BBA';

  if v_bca_id is not null and v_year_id is not null then
    insert into public.semesters (course_id, academic_year_id, semester_number, name, is_active)
    values
      (v_bca_id, v_year_id, 1, 'Semester 1', true),
      (v_bca_id, v_year_id, 2, 'Semester 2', true)
    on conflict (course_id, academic_year_id, semester_number) do nothing;
  end if;

  if v_bba_id is not null and v_year_id is not null then
    insert into public.semesters (course_id, academic_year_id, semester_number, name, is_active)
    values
      (v_bba_id, v_year_id, 1, 'Semester 1', true)
    on conflict (course_id, academic_year_id, semester_number) do nothing;
  end if;
end $$;
