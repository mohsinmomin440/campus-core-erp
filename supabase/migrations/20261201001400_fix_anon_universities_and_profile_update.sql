-- ============================================================================
-- CampusCore ERP — Migration 0014: Fix anon policy function error & profile RLS recursion
-- ============================================================================

-- 1. Split universities SELECT policy so anon never evaluates private.* functions
drop policy if exists universities_select_active_or_platform on public.universities;
drop policy if exists universities_select_anon on public.universities;
drop policy if exists universities_select_authenticated on public.universities;

create policy universities_select_anon on public.universities
  for select to anon
  using (is_active = true and deleted_at is null);

create policy universities_select_authenticated on public.universities
  for select to authenticated
  using (
    (is_active = true and deleted_at is null)
    or (select private.is_platform_super_admin())
    or id = (select private.current_university_id())
  );

-- 2. Split student_documents INSERT policy so anon applicants never evaluate private.* functions
drop policy if exists student_docs_insert_public_or_admin on public.student_documents;
drop policy if exists student_docs_insert_anon on public.student_documents;
drop policy if exists student_docs_insert_authenticated on public.student_documents;

create policy student_docs_insert_anon on public.student_documents
  for insert to anon
  with check (
    admission_id is not null
    and student_id is null
    and is_verified = false
    and exists (
      select 1 from public.universities u
      where u.id = university_id
        and u.is_active = true
        and u.deleted_at is null
    )
  );

create policy student_docs_insert_authenticated on public.student_documents
  for insert to authenticated
  with check (
    (admission_id is not null and student_id is null and is_verified = false)
    or (select private.is_admin_or_super())
    or (student_id = (select private.current_student_id()) and is_verified = false)
  );

-- 3. Fix infinite RLS recursion (42P17) on profiles_update_own by using SECURITY DEFINER helpers
create or replace function private.own_profile_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p.is_active
  from public.profiles p
  where p.id = (select auth.uid());
$$;

create or replace function private.own_profile_university_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.university_id
  from public.profiles p
  where p.id = (select auth.uid());
$$;

revoke execute on function private.own_profile_is_active() from public, anon;
revoke execute on function private.own_profile_university_id() from public, anon;
grant execute on function private.own_profile_is_active() to authenticated;
grant execute on function private.own_profile_university_id() to authenticated;

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and is_active = (select private.own_profile_is_active())
    and university_id is not distinct from (select private.own_profile_university_id())
    and deleted_at is null
  );
