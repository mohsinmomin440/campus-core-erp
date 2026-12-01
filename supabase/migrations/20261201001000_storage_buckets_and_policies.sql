-- ============================================================================
-- CampusCore ERP — Migration 0010: Storage Buckets & Strict RLS Policies
-- ============================================================================

-- Create private/scoped buckets with strict file size & MIME limits
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('student-profiles', 'student-profiles', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('faculty-profiles', 'faculty-profiles', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('admission-documents', 'admission-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']),
  ('student-documents', 'student-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']),
  ('study-materials', 'study-materials', false, 10485760, array['application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('assignment-files', 'assignment-files', false, 10485760, array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png']),
  ('assignment-submissions', 'assignment-submissions', false, 10485760, array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png']),
  ('resumes', 'resumes', false, 5242880, array['application/pdf']),
  ('event-certificates', 'event-certificates', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg']),
  ('complaint-attachments', 'complaint-attachments', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('fee-receipts', 'fee-receipts', false, 5242880, array['application/pdf']),
  ('vehicle-documents', 'vehicle-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']),
  ('notice-attachments', 'notice-attachments', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Helper RLS policies on storage.objects (SELECT + INSERT + UPDATE + DELETE)

-- 1. Staff & Admin broad access to operational buckets (not unrestricted to students)
create policy storage_admin_all on storage.objects
  for all to authenticated
  using ((select private.is_admin_or_super()))
  with check ((select private.is_admin_or_super()));

-- 2. Public Online Admission uploads (insert into admission-documents only)
create policy storage_anon_admission_upload on storage.objects
  for insert to anon
  with check (bucket_id = 'admission-documents');

-- 3. Authenticated user profile photo & complaint attachment & resume uploads (folder = auth.uid())
create policy storage_user_own_folder_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments', 'event-certificates', 'fee-receipts')
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty', 'accountant']))
    )
  );

create policy storage_user_own_folder_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments', 'admission-documents')
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.has_role(array['super_admin', 'admin']))
    )
  );

create policy storage_user_own_folder_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 4. Study Materials, Assignment Files & Notice Attachments (Faculty/HOD write, Active users read)
create policy storage_academic_read on storage.objects
  for select to authenticated
  using (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'vehicle-documents', 'admission-documents')
    and (select private.is_active_user())
  );

create policy storage_faculty_academic_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

create policy storage_faculty_academic_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  )
  with check (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

-- 5. Accountant fee receipts storage write
create policy storage_accountant_receipts on storage.objects
  for all to authenticated
  using (
    bucket_id = 'fee-receipts'
    and (select private.has_role(array['super_admin', 'admin', 'accountant']))
  )
  with check (
    bucket_id = 'fee-receipts'
    and (select private.has_role(array['super_admin', 'admin', 'accountant']))
  );
