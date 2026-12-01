# CampusCore ERP — Security Checklist

## 1. Authentication & Session Hygiene
- [x] Supabase Auth manages password hashing, JWT issuance, token rotation, and password recovery emails.
- [x] `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only in frontend `.env`. `SUPABASE_SERVICE_ROLE_KEY` is used strictly inside `supabase/functions/admin-user-management/index.ts`.
- [x] `profiles.is_active` is checked in both `private.*` RLS helper functions and `AuthContext`. Deactivated accounts are banned in Auth and rejected by RLS.
- [x] `user_metadata` is NEVER used for authorization. Authoritative roles live in `public.user_roles` and server-controlled `raw_app_meta_data`.

## 2. PostgreSQL Row-Level Security (RLS)
- [x] RLS is enabled on **every exposed `public` table** (`20261201000800_rls_policies_and_indexes.sql`).
- [x] Zero deprecated `auth.role()` predicates — every policy specifies `TO authenticated` or `TO anon`.
- [x] All `UPDATE` policies pair with a `SELECT` policy and enforce both `USING` and `WITH CHECK` (e.g., `profiles_update_own` prevents users from self-reactivating `is_active` or setting `deleted_at`).
- [x] `private` schema hosts `SECURITY DEFINER` role/entity helpers (`set search_path = ''`, explicit `(select auth.uid())` binding, no arbitrary `user_id` probe parameters).
- [x] **Role Isolation Rules**:
  - **Students**: Strictly restricted to own `student_id` / `profile_id`; cannot read `quiz_options.is_correct` (quizzes fetch sanitized options via `get_quiz_questions_for_student` RPC and grade via `submit_quiz_attempt` RPC).
  - **Parents**: Strictly restricted to verified links in `parent_students` (`is_verified = true`).
  - **Faculty**: Scoped to `subject_allocations` for attendance, marks, LMS, assignments, and quizzes; blocked from financial ledgers (`payments`, `refunds`, `student_fees`).
  - **Accountant**: Accesses financial tables and student billing metadata; blocked from marks, results, attendance mutations, and LMS/quizzes.
  - **Librarian**: Accesses catalog, transactions, reservations, and borrower directory; blocked from financial payments, marks, and admissions.
  - **Public (`anon`)**: Can read public institution branding/departments/courses and submit `admissions` with `status = 'submitted'` only.

## 3. Atomic Transactions & Audit Trail
- [x] Fee payments (`record_manual_fee_payment`), verification (`verify_or_reject_payment`), refunds (`process_fee_refund`), scholarship adjustments (`approve_scholarship_application`), and library issue/return (`issue_library_book`, `return_library_book`) execute atomically with `FOR UPDATE` row locks inside PostgreSQL functions.
- [x] `audit_logs` is append-only (no `UPDATE` or `DELETE` RLS policies) with triggers attached to `user_roles`, `role_permissions`, `payments`, `refunds`, `system_settings`, and `results`.

## 4. Storage Access Control
- [x] All 13 Storage buckets (`student-profiles`, `faculty-profiles`, `admission-documents`, `student-documents`, `study-materials`, `assignment-files`, `assignment-submissions`, `resumes`, `event-certificates`, `complaint-attachments`, `fee-receipts`, `vehicle-documents`, `notice-attachments`) are **private (`public = false`)**.
- [x] Client uploads validate MIME types and byte limits before upload; buckets also enforce `allowed_mime_types` and `file_size_limit` server-side.
- [x] Files are accessed exclusively via short-lived Signed URLs.
