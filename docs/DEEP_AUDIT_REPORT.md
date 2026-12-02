# CampusCore ERP — Deep Audit Report

## Baseline

- Repository root: `campuscore-erp`
- Stack: React 19, Vite 8, Supabase, PostgreSQL RLS, Edge Functions
- Baseline `npm run test:all`: passed (database static checks, grading, validations, and production build)
- Top-level `D:\BCA\SEM-6\ERP\src\App.jsx` is a separate legacy/standalone file; it is not imported by the CampusCore Vite package.

## Security and Deep-Audit Findings

| # | Severity | File | Lines | Vulnerability | Confidence | Status |
|---|----------|------|-------|---------------|------------|--------|
| 1 | 🟠 HIGH | `supabase/migrations/20261201001700_tenant_scoped_storage.sql` | — | Role-based Storage access did not enforce tenant scope | 10/10 | Fixed for tenant-prefixed uploads |
| 2 | 🟠 HIGH | `supabase/functions/admin-user-management/index.ts` | 62-115 | Public university registration confirmed caller-supplied admin email | 10/10 | Fixed |
| 3 | 🟠 HIGH | `supabase/migrations/20261201001300_multi_university_rls_and_rpcs.sql` | 499-519 | Refunds did not account for prior refunds | 10/10 | Fixed |
| 4 | 🟠 HIGH | `supabase/migrations/20261201001500_harden_attendance_marks_storage.sql` | 134-162 | Marks RLS used ambiguous tenant columns | 9/10 | Fixed |
| 5 | 🟠 HIGH | `supabase/migrations/20261201001300_multi_university_rls_and_rpcs.sql` | 544-560 | Scholarship approval was repeatable and non-idempotent | 10/10 | Fixed |
| 6 | 🟡 MEDIUM | `supabase/functions/admin-user-management/index.ts` | 299-350 | Provisioning ignored profile/domain insert errors | 9/10 | Fixed |
| 7 | 🟡 MEDIUM | `supabase/migrations/20261201001300_multi_university_rls_and_rpcs.sql` | 78-90 | Public admissions could mix tenant catalog IDs | 9/10 | Fixed |
| 8 | 🟡 MEDIUM | `supabase/migrations/20261201001300_multi_university_rls_and_rpcs.sql` | 349-452 | Pending and verified payments could exceed fee balances | 9/10 | Fixed |
| 9 | 🟡 MEDIUM | `supabase/migrations/20261201000800_rls_policies_and_indexes.sql` | 327-329 | Direct clients could insert cross-tenant audit rows | 9/10 | Fixed |
| 10 | 🟡 MEDIUM | `src/services/studentService.js` | 90-104 | Promotion changed semester but retained stale status/year | 9/10 | Fixed |
| 11 | 🟡 MEDIUM | `src/pages/dashboard/AdminDashboard.jsx` | 92-125 | Dashboard aggregates depended on capped result sets | 9/10 | Fixed |
| 12 | 🟡 MEDIUM | `src/pages/attendance/StudentAttendancePage.jsx` | 249-277 | QR scanner lacked unmount/timer cleanup | 9/10 | Fixed |

## Additional Hardening

- Platform super-admin insert operations now force the active university tenant.
- Auth context stale async loads are protected by a sequence counter.
- Public admission option loads are cancelled when the university selection changes.
- Attendance session and marks policies validate enrollment, allocation, section, subject, course, semester, and tenant relationships.
- Publicly registered university administrators now require email verification and start inactive.
- Storage uploads use `<university_id>/<folder>/<filename>` paths; Storage RLS checks that tenant prefix for authenticated reads and writes. Public admission uploads are limited to active university prefixes.
- Existing Storage objects with unprefixed paths are not readable under the new tenant-scoped policies and need a tenant-aware path migration before deployment if they must remain accessible.
- `verify_or_reject_payment` now closes its verification branch with `END IF;`. The `process_fee_refund` function already had the correct `END;` terminator in this checkout.

## Verification

Run:

- `npm run test:all`
- `npx supabase db push --dry-run` or apply migrations on a disposable Supabase database before production deployment

The schema verification script uses static checks and does not parse or execute PL/pgSQL. Validate migrations against a disposable PostgreSQL/Supabase database before production deployment.
