-- ============================================================================
-- CampusCore ERP — Migration 0008: RLS Helper Functions, Policies & Realtime
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Domain-Specific Security Helper Functions (private schema)
-- ----------------------------------------------------------------------------
create or replace function private.current_faculty_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.id
  from public.faculty f
  join public.profiles p on p.id = f.profile_id
  where f.profile_id = (select auth.uid())
    and p.is_active = true
    and f.deleted_at is null
  limit 1;
$$;

create or replace function private.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.students s
  join public.profiles p on p.id = s.profile_id
  where s.profile_id = (select auth.uid())
    and p.is_active = true
    and s.deleted_at is null
  limit 1;
$$;

create or replace function private.current_parent_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id
  from public.parents pr
  join public.profiles p on p.id = pr.profile_id
  where pr.profile_id = (select auth.uid())
    and p.is_active = true
    and p.deleted_at is null
  limit 1;
$$;

create or replace function private.linked_student_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ps.student_id
  from public.parent_students ps
  join public.parents pr on pr.id = ps.parent_id
  join public.profiles p on p.id = pr.profile_id
  where pr.profile_id = (select auth.uid())
    and ps.is_verified = true
    and p.is_active = true
    and p.deleted_at is null;
$$;

create or replace function private.hod_department_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ur.department_id
  from public.user_roles ur
  where ur.user_id = (select auth.uid())
    and ur.role = 'hod'
    and ur.department_id is not null
  union
  select d.id
  from public.departments d
  join public.faculty f on f.id = d.hod_faculty_id
  where f.profile_id = (select auth.uid())
    and d.deleted_at is null;
$$;

create or replace function private.faculty_subject_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct sa.subject_id
  from public.subject_allocations sa
  join public.faculty f on f.id = sa.faculty_id
  where f.profile_id = (select auth.uid())
    and sa.is_active = true;
$$;

create or replace function private.faculty_semester_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct sa.semester_id
  from public.subject_allocations sa
  join public.faculty f on f.id = sa.faculty_id
  where f.profile_id = (select auth.uid())
    and sa.is_active = true;
$$;

create or replace function private.is_student_in_faculty_classes(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.subject_allocations sa
      on sa.course_id = s.course_id
     and sa.semester_id = s.current_semester_id
    join public.faculty f on f.id = sa.faculty_id
    where s.id = p_student_id
      and f.profile_id = (select auth.uid())
      and sa.is_active = true
  );
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Enable RLS on ALL public tables
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.academic_years enable row level security;
alter table public.system_settings enable row level security;
alter table public.grading_scales enable row level security;
alter table public.audit_logs enable row level security;
alter table public.departments enable row level security;
alter table public.courses enable row level security;
alter table public.semesters enable row level security;
alter table public.subjects enable row level security;
alter table public.faculty enable row level security;
alter table public.subject_allocations enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
alter table public.parents enable row level security;
alter table public.parent_students enable row level security;
alter table public.admissions enable row level security;
alter table public.student_documents enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.student_attendance enable row level security;
alter table public.faculty_attendance enable row level security;
alter table public.leave_applications enable row level security;
alter table public.examinations enable row level security;
alter table public.exam_subjects enable row level security;
alter table public.exam_registrations enable row level security;
alter table public.marks enable row level security;
alter table public.results enable row level security;
alter table public.fee_structures enable row level security;
alter table public.student_fees enable row level security;
alter table public.fee_installments enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.scholarships enable row level security;
alter table public.scholarship_applications enable row level security;
alter table public.study_materials enable row level security;
alter table public.material_downloads enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_options enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.classrooms enable row level security;
alter table public.holidays enable row level security;
alter table public.timetable enable row level security;
alter table public.book_categories enable row level security;
alter table public.books enable row level security;
alter table public.book_transactions enable row level security;
alter table public.book_reservations enable row level security;
alter table public.transport_vehicles enable row level security;
alter table public.transport_routes enable row level security;
alter table public.transport_stops enable row level security;
alter table public.student_transport enable row level security;
alter table public.hostels enable row level security;
alter table public.hostel_blocks enable row level security;
alter table public.hostel_rooms enable row level security;
alter table public.hostel_allocations enable row level security;
alter table public.hostel_visitors enable row level security;
alter table public.companies enable row level security;
alter table public.placement_drives enable row level security;
alter table public.job_applications enable row level security;
alter table public.internships enable row level security;
alter table public.events enable row level security;
alter table public.event_registrations enable row level security;
alter table public.certificates enable row level security;
alter table public.notices enable row level security;
alter table public.notifications enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_comments enable row level security;

-- ----------------------------------------------------------------------------
-- 3. RLS Policies — Identity, RBAC & Settings
-- ----------------------------------------------------------------------------

-- PROFILES
create policy profiles_select_own_or_staff on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty', 'accountant', 'librarian']))
  );

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and is_active = (select p.is_active from public.profiles p where p.id = (select auth.uid()))
    and deleted_at is null
  );

create policy profiles_admin_manage on public.profiles
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- USER ROLES
create policy user_roles_select_own_or_admin on public.user_roles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  );

create policy user_roles_super_admin_manage on public.user_roles
  for all to authenticated
  using ((select private.has_role(array['super_admin'])))
  with check ((select private.has_role(array['super_admin'])));

create policy user_roles_admin_manage_non_super on public.user_roles
  for insert to authenticated
  with check (
    (select private.has_role(array['admin']))
    and role <> 'super_admin'
  );

create policy user_roles_admin_update_non_super on public.user_roles
  for update to authenticated
  using ((select private.has_role(array['admin'])) and role <> 'super_admin')
  with check ((select private.has_role(array['admin'])) and role <> 'super_admin');

-- PERMISSIONS & ROLE PERMISSIONS
create policy permissions_select_auth on public.permissions
  for select to authenticated
  using ((select private.is_active_user()));

create policy permissions_super_manage on public.permissions
  for all to authenticated
  using ((select private.has_role(array['super_admin'])))
  with check ((select private.has_role(array['super_admin'])));

create policy role_permissions_select_auth on public.role_permissions
  for select to authenticated
  using ((select private.is_active_user()));

create policy role_permissions_super_manage on public.role_permissions
  for all to authenticated
  using ((select private.has_role(array['super_admin'])))
  with check ((select private.has_role(array['super_admin'])));

-- ACADEMIC YEARS, SYSTEM SETTINGS, GRADING SCALES
create policy academic_years_select_all on public.academic_years
  for select to anon, authenticated
  using (true);

create policy academic_years_super_admin_manage on public.academic_years
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy system_settings_select_all on public.system_settings
  for select to anon, authenticated
  using (true);

create policy system_settings_super_manage on public.system_settings
  for all to authenticated
  using ((select private.has_role(array['super_admin'])))
  with check ((select private.has_role(array['super_admin'])));

create policy grading_scales_select_auth on public.grading_scales
  for select to authenticated
  using ((select private.is_active_user()));

create policy grading_scales_super_manage on public.grading_scales
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin'])))
  with check ((select private.has_role(array['super_admin', 'admin'])));

-- AUDIT LOGS (Append-only, readable by Super Admin only)
create policy audit_logs_select_super on public.audit_logs
  for select to authenticated
  using ((select private.has_role(array['super_admin'])));

create policy audit_logs_insert_auth on public.audit_logs
  for insert to authenticated
  with check (actor_profile_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. RLS Policies — Departments, Courses, Semesters, Subjects, People
-- ----------------------------------------------------------------------------
create policy departments_select_all on public.departments
  for select to anon, authenticated
  using (deleted_at is null);

create policy departments_admin_manage on public.departments
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy courses_select_all on public.courses
  for select to anon, authenticated
  using (deleted_at is null);

create policy courses_admin_manage on public.courses
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy semesters_select_auth on public.semesters
  for select to authenticated
  using ((select private.is_active_user()));

create policy semesters_admin_manage on public.semesters
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy subjects_select_auth on public.subjects
  for select to authenticated
  using ((select private.is_active_user()));

create policy subjects_admin_hod_manage on public.subjects
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  );

create policy faculty_select_scoped on public.faculty
  for select to authenticated
  using (
    deleted_at is null
    and (
      profile_id = (select auth.uid())
      or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
      or (
        (select private.has_role(array['student']))
        and id in (
          select sa.faculty_id
          from public.subject_allocations sa
          join public.students s on s.course_id = sa.course_id and s.current_semester_id = sa.semester_id
          where s.id = (select private.current_student_id())
        )
      )
    )
  );

create policy faculty_admin_manage on public.faculty
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy subject_allocations_select_auth on public.subject_allocations
  for select to authenticated
  using ((select private.is_active_user()));

create policy subject_allocations_manage on public.subject_allocations
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
  );

-- STUDENTS
create policy students_select_scoped on public.students
  for select to authenticated
  using (
    deleted_at is null
    and (
      profile_id = (select auth.uid())
      or (select private.is_admin_or_super())
      or (select private.has_role(array['accountant']))
      or (
        (select private.has_role(array['hod']))
        and department_id in (select private.hod_department_ids())
      )
      or (
        (select private.has_role(array['faculty']))
        and (select private.is_student_in_faculty_classes(id))
      )
      or (
        (select private.has_role(array['parent']))
        and id in (select private.linked_student_ids())
      )
    )
  );

create policy students_admin_manage on public.students
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- ENROLLMENTS
create policy enrollments_select_scoped on public.enrollments
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or (select private.has_role(array['accountant']))
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['faculty']))
      and semester_id in (select private.faculty_semester_ids())
    )
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
    )
  );

create policy enrollments_admin_manage on public.enrollments
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- PARENTS & PARENT_STUDENTS
create policy parents_select_scoped on public.parents
  for select to authenticated
  using (
    profile_id = (select auth.uid())
    or (select private.is_admin_or_super())
  );

create policy parents_own_insert on public.parents
  for insert to authenticated
  with check (profile_id = (select auth.uid()) or (select private.is_admin_or_super()));

create policy parents_own_update on public.parents
  for update to authenticated
  using (profile_id = (select auth.uid()) or (select private.is_admin_or_super()))
  with check (profile_id = (select auth.uid()) or (select private.is_admin_or_super()));

create policy parent_students_select_scoped on public.parent_students
  for select to authenticated
  using (
    parent_id = (select private.current_parent_id())
    or student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
  );

create policy parent_students_admin_manage on public.parent_students
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- ADMISSIONS (Online Admission Form allowed for anon + authenticated insert as submitted)
create policy admissions_public_insert on public.admissions
  for insert to anon, authenticated
  with check (
    status = 'submitted'
    and documents_verified = false
    and admission_fee_status in ('unpaid', 'pending_verification')
    and converted_student_id is null
  );

create policy admissions_select_scoped on public.admissions
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (select private.has_role(array['accountant']))
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  );

create policy admissions_admin_manage on public.admissions
  for update to authenticated
  using ((select private.is_admin_or_super()) or (select private.has_role(array['accountant'])))
  with check ((select private.is_admin_or_super()) or (select private.has_role(array['accountant'])));

create policy admissions_admin_delete on public.admissions
  for delete to authenticated
  using ((select private.is_admin_or_super()));

-- STUDENT DOCUMENTS
create policy student_docs_select_scoped on public.student_documents
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
    )
  );

create policy student_docs_insert_public_or_admin on public.student_documents
  for insert to anon, authenticated
  with check (
    (admission_id is not null and student_id is null and is_verified = false)
    or (select private.is_admin_or_super())
    or (student_id = (select private.current_student_id()) and is_verified = false)
  );

create policy student_docs_admin_update_delete on public.student_documents
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- ----------------------------------------------------------------------------
-- 5. RLS Policies — Attendance, Leaves, Exams, Marks, Results
-- ----------------------------------------------------------------------------
create policy attendance_sessions_select on public.attendance_sessions
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['student']))
      and exists (
        select 1 from public.students s
        where s.id = (select private.current_student_id())
          and s.course_id = course_id and s.current_semester_id = semester_id
      )
    )
  );

create policy attendance_sessions_faculty_manage on public.attendance_sessions
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  )
  with check (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  );

create policy student_attendance_select on public.student_attendance
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
    )
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['faculty']))
      and (
        faculty_id = (select private.current_faculty_id())
        or subject_id in (select private.faculty_subject_ids())
      )
    )
  );

create policy student_attendance_faculty_insert on public.student_attendance
  for insert to authenticated
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['faculty', 'hod']))
      and (
        faculty_id = (select private.current_faculty_id())
        or subject_id in (select private.faculty_subject_ids())
      )
    )
  );

create policy student_attendance_authorized_update on public.student_attendance
  for update to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['faculty']))
      and faculty_id = (select private.current_faculty_id())
      and attendance_date >= current_date - interval '7 days'
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['faculty']))
      and faculty_id = (select private.current_faculty_id())
    )
  );

create policy faculty_attendance_select on public.faculty_attendance
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.faculty f
        where f.id = faculty_id and f.department_id in (select private.hod_department_ids())
      )
    )
  );

create policy faculty_attendance_manage on public.faculty_attendance
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.faculty f
        where f.id = faculty_id and f.department_id in (select private.hod_department_ids())
      )
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.faculty f
        where f.id = faculty_id and f.department_id in (select private.hod_department_ids())
      )
    )
  );

create policy leave_applications_select on public.leave_applications
  for select to authenticated
  using (
    applicant_profile_id = (select auth.uid())
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  );

create policy leave_applications_insert_own on public.leave_applications
  for insert to authenticated
  with check (
    applicant_profile_id = (select auth.uid())
    and status = 'pending'
  );

create policy leave_applications_update_scoped on public.leave_applications
  for update to authenticated
  using (
    (applicant_profile_id = (select auth.uid()) and status = 'pending')
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  )
  with check (
    (applicant_profile_id = (select auth.uid()) and status in ('pending', 'cancelled'))
    or (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and department_id in (select private.hod_department_ids())
    )
  );

-- EXAMINATIONS, EXAM SUBJECTS, REGISTRATIONS, MARKS, RESULTS
create policy examinations_select_auth on public.examinations
  for select to authenticated
  using ((select private.is_active_user()));

create policy examinations_admin_manage on public.examinations
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy exam_subjects_select_auth on public.exam_subjects
  for select to authenticated
  using ((select private.is_active_user()));

create policy exam_subjects_admin_manage on public.exam_subjects
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy exam_regs_select on public.exam_registrations
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or (select private.has_role(array['hod', 'faculty']))
    or (student_id in (select private.linked_student_ids()))
  );

create policy exam_regs_insert_student_or_admin on public.exam_registrations
  for insert to authenticated
  with check (
    (select private.is_admin_or_super())
    or student_id = (select private.current_student_id())
  );

create policy exam_regs_admin_update on public.exam_registrations
  for update to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy marks_select_scoped on public.marks
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      student_id = (select private.current_student_id())
      and exists (
        select 1
        from public.exam_subjects es
        join public.examinations ex on ex.id = es.examination_id
        where es.id = exam_subject_id and ex.is_published = true
      )
    )
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
      and exists (
        select 1
        from public.exam_subjects es
        join public.examinations ex on ex.id = es.examination_id
        where es.id = exam_subject_id and ex.is_published = true
      )
    )
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1
        from public.exam_subjects es
        join public.subjects sub on sub.id = es.subject_id
        where es.id = exam_subject_id
          and sub.department_id in (select private.hod_department_ids())
      )
    )
    or (
      (select private.has_role(array['faculty']))
      and exists (
        select 1
        from public.exam_subjects es
        where es.id = exam_subject_id
          and es.subject_id in (select private.faculty_subject_ids())
      )
    )
  );

create policy marks_faculty_admin_manage on public.marks
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['faculty', 'hod']))
      and exists (
        select 1
        from public.exam_subjects es
        where es.id = exam_subject_id
          and es.subject_id in (select private.faculty_subject_ids())
      )
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['faculty', 'hod']))
      and exists (
        select 1
        from public.exam_subjects es
        where es.id = exam_subject_id
          and es.subject_id in (select private.faculty_subject_ids())
      )
    )
  );

create policy results_select_scoped on public.results
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.students s
        where s.id = student_id and s.department_id in (select private.hod_department_ids())
      )
    )
    or (student_id = (select private.current_student_id()) and is_published = true)
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
      and is_published = true
    )
  );

create policy results_admin_manage on public.results
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- ----------------------------------------------------------------------------
-- 6. RLS Policies — Fees & Scholarships
-- ----------------------------------------------------------------------------
create policy fee_structures_select on public.fee_structures
  for select to authenticated
  using ((select private.is_active_user()));

create policy fee_structures_manage on public.fee_structures
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy student_fees_select on public.student_fees
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
    )
  );

create policy student_fees_manage on public.student_fees
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy fee_installments_select on public.fee_installments
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or exists (
      select 1 from public.student_fees sf
      where sf.id = student_fee_id
        and (
          sf.student_id = (select private.current_student_id())
          or sf.student_id in (select private.linked_student_ids())
        )
    )
  );

create policy fee_installments_manage on public.fee_installments
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy payments_select on public.payments
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or (
      (select private.has_role(array['parent']))
      and student_id in (select private.linked_student_ids())
    )
  );

-- Only authorized finance staff can insert/update payments directly or via RPC
create policy payments_staff_manage on public.payments
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy refunds_select on public.refunds
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or student_id in (select private.linked_student_ids())
  );

create policy refunds_staff_manage on public.refunds
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy scholarships_select on public.scholarships
  for select to authenticated
  using ((select private.is_active_user()));

create policy scholarships_manage on public.scholarships
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

create policy scholarship_apps_select on public.scholarship_applications
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or student_id in (select private.linked_student_ids())
  );

create policy scholarship_apps_insert_student on public.scholarship_applications
  for insert to authenticated
  with check (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or (
      student_id = (select private.current_student_id())
      and status = 'applied'
      and awarded_amount = 0
    )
  );

create policy scholarship_apps_staff_update on public.scholarship_applications
  for update to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'accountant'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'accountant'])));

-- ----------------------------------------------------------------------------
-- 7. RLS Policies — LMS, Assignments & Quizzes
-- ----------------------------------------------------------------------------
create policy study_materials_select on public.study_materials
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
    or (
      is_published = true
      and (
        (select private.has_role(array['faculty']))
        or exists (
          select 1 from public.students s
          where s.id = (select private.current_student_id())
            and s.course_id = course_id
            and s.current_semester_id = semester_id
        )
      )
    )
  );

create policy study_materials_manage on public.study_materials
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  )
  with check (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  );

create policy material_downloads_select on public.material_downloads
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

create policy material_downloads_insert_own on public.material_downloads
  for insert to authenticated
  with check (student_id = (select private.current_student_id()));

create policy assignments_select on public.assignments
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
    or (select private.has_role(array['hod']))
    or exists (
      select 1 from public.students s
      where s.id = (select private.current_student_id())
        and s.course_id = course_id and s.current_semester_id = semester_id
    )
  );

create policy assignments_manage on public.assignments
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  )
  with check (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  );

create policy assignment_subs_select on public.assignment_submissions
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.faculty_id = (select private.current_faculty_id())
    )
  );

create policy assignment_subs_student_insert on public.assignment_submissions
  for insert to authenticated
  with check (
    student_id = (select private.current_student_id())
    and marks_obtained is null
    and status = 'submitted'
  );

create policy assignment_subs_manage_update on public.assignment_submissions
  for update to authenticated
  using (
    (student_id = (select private.current_student_id()) and status <> 'evaluated')
    or (select private.is_admin_or_super())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.faculty_id = (select private.current_faculty_id())
    )
  )
  with check (
    (student_id = (select private.current_student_id()) and marks_obtained is null)
    or (select private.is_admin_or_super())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quizzes_select on public.quizzes
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
    or (select private.has_role(array['hod']))
    or (
      is_published = true
      and exists (
        select 1 from public.students s
        where s.id = (select private.current_student_id())
          and s.course_id = course_id and s.current_semester_id = semester_id
      )
    )
  );

create policy quizzes_manage on public.quizzes
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  )
  with check (
    (select private.is_admin_or_super())
    or faculty_id = (select private.current_faculty_id())
  );

-- Note: quiz_questions & quiz_options direct SELECT restricted to staff/creators
-- so students cannot read quiz_options.is_correct directly; students fetch sanitized quiz via RPC!
create policy quiz_questions_staff_select on public.quiz_questions
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (select private.has_role(array['hod']))
    or exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quiz_questions_manage on public.quiz_questions
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.faculty_id = (select private.current_faculty_id())
    )
  )
  with check (
    (select private.is_admin_or_super())
    or exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quiz_options_staff_select on public.quiz_options
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (select private.has_role(array['hod']))
    or exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quiz_options_manage on public.quiz_options
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id and q.faculty_id = (select private.current_faculty_id())
    )
  )
  with check (
    (select private.is_admin_or_super())
    or exists (
      select 1
      from public.quiz_questions qq
      join public.quizzes q on q.id = qq.quiz_id
      where qq.id = question_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quiz_attempts_select on public.quiz_attempts
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    or (select private.is_admin_or_super())
    or (select private.has_role(array['hod']))
    or exists (
      select 1 from public.quizzes q
      where q.id = quiz_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

create policy quiz_attempts_student_insert on public.quiz_attempts
  for insert to authenticated
  with check (
    student_id = (select private.current_student_id())
    and score = 0
    and status = 'in_progress'
  );

create policy quiz_answers_select on public.quiz_answers
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or exists (
      select 1 from public.quiz_attempts qa
      where qa.id = attempt_id and qa.student_id = (select private.current_student_id())
        and qa.status <> 'in_progress'
    )
    or exists (
      select 1 from public.quiz_attempts qa
      join public.quizzes q on q.id = qa.quiz_id
      where qa.id = attempt_id and q.faculty_id = (select private.current_faculty_id())
    )
  );

-- ----------------------------------------------------------------------------
-- 8. RLS Policies — Timetable, Library, Transport, Hostel
-- ----------------------------------------------------------------------------
create policy classrooms_select on public.classrooms
  for select to authenticated
  using ((select private.is_active_user()));

create policy classrooms_manage on public.classrooms
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy holidays_select on public.holidays
  for select to authenticated
  using ((select private.is_active_user()));

create policy holidays_manage on public.holidays
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy timetable_select on public.timetable
  for select to authenticated
  using ((select private.is_active_user()));

create policy timetable_manage on public.timetable
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
  )
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['hod']))
      and exists (
        select 1 from public.courses c
        where c.id = course_id and c.department_id in (select private.hod_department_ids())
      )
    )
  );

-- LIBRARY
create policy book_categories_select on public.book_categories
  for select to authenticated
  using ((select private.is_active_user()));

create policy book_categories_manage on public.book_categories
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'librarian'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'librarian'])));

create policy books_select on public.books
  for select to authenticated
  using (deleted_at is null and (select private.is_active_user()));

create policy books_manage on public.books
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'librarian'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'librarian'])));

create policy book_transactions_select on public.book_transactions
  for select to authenticated
  using (
    borrower_profile_id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'librarian']))
  );

create policy book_transactions_manage on public.book_transactions
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'librarian'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'librarian'])));

create policy book_reservations_select on public.book_reservations
  for select to authenticated
  using (
    requester_profile_id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'librarian']))
  );

create policy book_reservations_insert_own on public.book_reservations
  for insert to authenticated
  with check (
    requester_profile_id = (select auth.uid())
    and status = 'active'
  );

create policy book_reservations_update on public.book_reservations
  for update to authenticated
  using (
    requester_profile_id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'librarian']))
  )
  with check (
    (requester_profile_id = (select auth.uid()) and status in ('active', 'cancelled'))
    or (select private.has_role(array['super_admin', 'admin', 'librarian']))
  );

-- TRANSPORT
create policy transport_vehicles_select on public.transport_vehicles
  for select to authenticated
  using ((select private.is_active_user()));

create policy transport_vehicles_manage on public.transport_vehicles
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy transport_routes_select on public.transport_routes
  for select to authenticated
  using ((select private.is_active_user()));

create policy transport_routes_manage on public.transport_routes
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy transport_stops_select on public.transport_stops
  for select to authenticated
  using ((select private.is_active_user()));

create policy transport_stops_manage on public.transport_stops
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy student_transport_select on public.student_transport
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or student_id in (select private.linked_student_ids())
  );

create policy student_transport_manage on public.student_transport
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- HOSTEL
create policy hostels_select on public.hostels
  for select to authenticated
  using ((select private.is_active_user()));

create policy hostels_manage on public.hostels
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy hostel_blocks_select on public.hostel_blocks
  for select to authenticated
  using ((select private.is_active_user()));

create policy hostel_blocks_manage on public.hostel_blocks
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy hostel_rooms_select on public.hostel_rooms
  for select to authenticated
  using ((select private.is_active_user()));

create policy hostel_rooms_manage on public.hostel_rooms
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy hostel_allocations_select on public.hostel_allocations
  for select to authenticated
  using (
    (select private.has_role(array['super_admin', 'admin', 'accountant']))
    or student_id = (select private.current_student_id())
    or student_id in (select private.linked_student_ids())
  );

create policy hostel_allocations_manage on public.hostel_allocations
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy hostel_visitors_select on public.hostel_visitors
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or student_id = (select private.current_student_id())
  );

create policy hostel_visitors_manage on public.hostel_visitors
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- ----------------------------------------------------------------------------
-- 9. RLS Policies — Placements, Events, Notices, Notifications, Complaints
-- ----------------------------------------------------------------------------
create policy companies_select on public.companies
  for select to authenticated
  using ((select private.is_active_user()));

create policy companies_manage on public.companies
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy placement_drives_select on public.placement_drives
  for select to authenticated
  using ((select private.is_active_user()));

create policy placement_drives_manage on public.placement_drives
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

create policy job_applications_select on public.job_applications
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or student_id = (select private.current_student_id())
    or (select private.has_role(array['hod']))
  );

create policy job_applications_student_insert on public.job_applications
  for insert to authenticated
  with check (
    student_id = (select private.current_student_id())
    and status = 'applied'
  );

create policy job_applications_update on public.job_applications
  for update to authenticated
  using (
    (select private.is_admin_or_super())
    or student_id = (select private.current_student_id())
  )
  with check (
    (select private.is_admin_or_super())
    or (student_id = (select private.current_student_id()) and status in ('applied', 'withdrawn'))
  );

create policy internships_select on public.internships
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or student_id = (select private.current_student_id())
    or (select private.has_role(array['hod']))
  );

create policy internships_manage on public.internships
  for all to authenticated
  using ((select private.is_admin_or_super()) or student_id = (select private.current_student_id()))
  with check ((select private.is_admin_or_super()) or student_id = (select private.current_student_id()));

create policy events_select on public.events
  for select to authenticated
  using ((select private.is_active_user()));

create policy events_manage on public.events
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'hod', 'faculty'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'hod', 'faculty'])));

create policy event_regs_select on public.event_registrations
  for select to authenticated
  using (
    participant_profile_id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

create policy event_regs_insert_own on public.event_registrations
  for insert to authenticated
  with check (
    participant_profile_id = (select auth.uid())
    and attended = false
  );

create policy event_regs_staff_update on public.event_registrations
  for update to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'hod', 'faculty'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'hod', 'faculty'])));

create policy certificates_select on public.certificates
  for select to authenticated
  using (
    recipient_profile_id = (select auth.uid())
    or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

create policy certificates_manage on public.certificates
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'hod'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'hod'])));

create policy notices_select on public.notices
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (expires_at is null or expires_at > now())
      and target_roles && (select private.current_user_roles())
    )
  );

create policy notices_manage on public.notices
  for all to authenticated
  using ((select private.has_role(array['super_admin', 'admin', 'hod'])))
  with check ((select private.has_role(array['super_admin', 'admin', 'hod'])));

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (recipient_profile_id = (select auth.uid()));

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (recipient_profile_id = (select auth.uid()))
  with check (recipient_profile_id = (select auth.uid()));

create policy notifications_staff_insert on public.notifications
  for insert to authenticated
  with check (
    (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty', 'accountant', 'librarian']))
  );

create policy complaints_select on public.complaints
  for select to authenticated
  using (
    complainant_profile_id = (select auth.uid())
    or assigned_to = (select auth.uid())
    or (select private.is_admin_or_super())
    or (select private.has_role(array['hod']))
  );

create policy complaints_insert_own on public.complaints
  for insert to authenticated
  with check (
    complainant_profile_id = (select auth.uid())
    and status = 'open'
  );

create policy complaints_update on public.complaints
  for update to authenticated
  using (
    complainant_profile_id = (select auth.uid())
    or assigned_to = (select auth.uid())
    or (select private.is_admin_or_super())
  )
  with check (
    complainant_profile_id = (select auth.uid())
    or assigned_to = (select auth.uid())
    or (select private.is_admin_or_super())
  );

create policy complaint_comments_select on public.complaint_comments
  for select to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      is_internal = false
      and exists (
        select 1 from public.complaints c
        where c.id = complaint_id
          and (c.complainant_profile_id = (select auth.uid()) or c.assigned_to = (select auth.uid()))
      )
    )
  );

create policy complaint_comments_insert on public.complaint_comments
  for insert to authenticated
  with check (
    author_profile_id = (select auth.uid())
    and (
      (select private.is_admin_or_super())
      or (
        is_internal = false
        and exists (
          select 1 from public.complaints c
          where c.id = complaint_id
            and (c.complainant_profile_id = (select auth.uid()) or c.assigned_to = (select auth.uid()))
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 10. Enable Supabase Realtime for notifications & live QR sessions
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.attendance_sessions;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
