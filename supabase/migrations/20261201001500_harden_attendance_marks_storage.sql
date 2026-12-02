-- ============================================================================
-- CampusCore ERP — Migration 0015: Harden attendance, marks, and storage scope
-- ============================================================================

create or replace function private.is_student_in_faculty_allocation(
  p_student_id uuid,
  p_subject_id uuid,
  p_course_id uuid,
  p_semester_id uuid,
  p_section text,
  p_university_id uuid
)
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
     and sa.section = s.section
     and sa.subject_id = p_subject_id
     and sa.course_id = p_course_id
     and sa.semester_id = p_semester_id
     and sa.section = p_section
     and sa.is_active = true
    join public.faculty f on f.id = sa.faculty_id
    where s.id = p_student_id
      and s.deleted_at is null
      and s.status = 'active'
      and s.university_id = p_university_id
      and f.profile_id = (select auth.uid())
      and f.university_id = p_university_id
  );
$$;

create or replace function private.is_student_in_exam_subject(
  p_student_id uuid,
  p_exam_subject_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.marks m
    join public.exam_subjects es on es.id = m.exam_subject_id
    join public.examinations e on e.id = es.examination_id
    join public.students s on s.id = m.student_id
    join public.subject_allocations sa
      on sa.course_id = e.course_id
     and sa.semester_id = e.semester_id
     and sa.subject_id = es.subject_id
     and sa.section = s.section
     and sa.is_active = true
    join public.faculty f on f.id = sa.faculty_id
    where m.student_id = p_student_id
      and m.exam_subject_id = p_exam_subject_id
      and s.deleted_at is null
      and s.status = 'active'
      and f.profile_id = (select auth.uid())
      and s.university_id = e.university_id
      and sa.university_id = e.university_id
  );
$$;

revoke execute on function private.is_student_in_faculty_allocation(uuid, uuid, uuid, uuid, text, uuid) from public, anon;
revoke execute on function private.is_student_in_exam_subject(uuid, uuid) from public, anon;
grant execute on function private.is_student_in_faculty_allocation(uuid, uuid, uuid, uuid, text, uuid) to authenticated;
grant execute on function private.is_student_in_exam_subject(uuid, uuid) to authenticated;

drop policy if exists student_attendance_faculty_insert on public.student_attendance;
create policy student_attendance_faculty_insert on public.student_attendance
  for insert to authenticated
  with check (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['faculty', 'hod']))
      and exists (
        select 1
        from public.attendance_sessions ses
        where ses.id = session_id
          and ses.university_id = student_attendance.university_id
          and ses.subject_id = student_attendance.subject_id
          and ses.course_id = student_attendance.course_id
          and ses.semester_id = student_attendance.semester_id
          and ses.section = (
            select s.section
            from public.students s
            where s.id = student_id
          )
          and private.is_student_in_faculty_allocation(
            student_attendance.student_id,
            student_attendance.subject_id,
            student_attendance.course_id,
            student_attendance.semester_id,
            ses.section,
            university_id
          )
      )
    )
  );

drop policy if exists marks_faculty_admin_manage on public.marks;
create policy marks_faculty_admin_manage on public.marks
  for all to authenticated
  using (
    (select private.is_admin_or_super())
    or (
      (select private.has_role(array['faculty', 'hod']))
      and exists (
        select 1
        from public.exam_subjects es
        join public.examinations e on e.id = es.examination_id
        join public.students s on s.id = student_id
        join public.subject_allocations sa
          on sa.course_id = e.course_id
         and sa.semester_id = e.semester_id
         and sa.subject_id = es.subject_id
         and sa.section = s.section
         and sa.is_active = true
        join public.faculty f on f.id = sa.faculty_id
        where es.id = exam_subject_id
          and s.deleted_at is null
          and s.status = 'active'
          and f.profile_id = (select auth.uid())
          and s.university_id = marks.university_id
          and sa.university_id = marks.university_id
          and e.university_id = marks.university_id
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
        join public.examinations e on e.id = es.examination_id
        join public.students s on s.id = student_id
        join public.subject_allocations sa
          on sa.course_id = e.course_id
         and sa.semester_id = e.semester_id
         and sa.subject_id = es.subject_id
         and sa.section = s.section
         and sa.is_active = true
        join public.faculty f on f.id = sa.faculty_id
        where es.id = exam_subject_id
          and s.deleted_at is null
          and s.status = 'active'
          and f.profile_id = (select auth.uid())
          and s.university_id = marks.university_id
          and sa.university_id = marks.university_id
          and e.university_id = marks.university_id
      )
    )
  );

drop policy if exists storage_academic_read on storage.objects;
create policy storage_academic_read on storage.objects
  for select to authenticated
  using (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'vehicle-documents')
    and (select private.is_active_user())
  );

drop policy if exists storage_admission_documents_staff_read on storage.objects;
create policy storage_admission_documents_staff_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'admission-documents'
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'accountant']))
  );
