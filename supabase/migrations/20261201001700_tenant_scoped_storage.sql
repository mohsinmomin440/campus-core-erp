-- Tenant-prefixed storage paths use university_id as the first folder segment.

create or replace function private.can_access_storage_tenant(p_university_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.universities u
    where u.id::text = p_university_id
      and u.is_active = true
      and u.deleted_at is null
      and private.can_access_university(u.id)
  );
$$;

revoke execute on function private.can_access_storage_tenant(text) from public, anon;
grant execute on function private.can_access_storage_tenant(text) to authenticated;

drop policy if exists storage_anon_admission_upload on storage.objects;
create policy storage_anon_admission_upload on storage.objects
  for insert to anon
  with check (
    bucket_id = 'admission-documents'
    and (storage.foldername(name))[2] = 'public-applicants'
    and exists (
      select 1
      from public.universities u
      where u.id::text = (storage.foldername(name))[1]
        and u.is_active = true
        and u.deleted_at is null
    )
  );

drop policy if exists storage_user_own_folder_select on storage.objects;
create policy storage_user_own_folder_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments', 'event-certificates', 'fee-receipts')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty', 'accountant']))
    )
  );

drop policy if exists storage_user_own_folder_insert on storage.objects;
create policy storage_user_own_folder_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments', 'admission-documents')
    and (
      (
        (select private.can_access_storage_tenant((storage.foldername(name))[1]))
        and (
          (storage.foldername(name))[2] = (select auth.uid())::text
          or (select private.has_role(array['super_admin', 'admin']))
        )
      )
      or (
        bucket_id = 'admission-documents'
        and (storage.foldername(name))[2] = 'public-applicants'
        and exists (
          select 1
          from public.universities u
          where u.id::text = (storage.foldername(name))[1]
            and u.is_active = true
            and u.deleted_at is null
        )
      )
    )
  );

drop policy if exists storage_user_own_folder_update on storage.objects;
create policy storage_user_own_folder_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('student-profiles', 'faculty-profiles', 'student-documents', 'resumes', 'assignment-submissions', 'complaint-attachments')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists storage_academic_read on storage.objects;
create policy storage_academic_read on storage.objects
  for select to authenticated
  using (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'vehicle-documents')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.is_active_user())
  );

drop policy if exists storage_admission_documents_staff_read on storage.objects;
create policy storage_admission_documents_staff_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'admission-documents'
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'accountant']))
  );

drop policy if exists storage_faculty_academic_write on storage.objects;
create policy storage_faculty_academic_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

drop policy if exists storage_faculty_academic_update on storage.objects;
create policy storage_faculty_academic_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  )
  with check (
    bucket_id in ('study-materials', 'assignment-files', 'notice-attachments', 'event-certificates')
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'hod', 'faculty']))
  );

drop policy if exists storage_accountant_receipts on storage.objects;
create policy storage_accountant_receipts on storage.objects
  for all to authenticated
  using (
    bucket_id = 'fee-receipts'
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'accountant']))
  )
  with check (
    bucket_id = 'fee-receipts'
    and (select private.can_access_storage_tenant((storage.foldername(name))[1]))
    and (select private.has_role(array['super_admin', 'admin', 'accountant']))
  );
