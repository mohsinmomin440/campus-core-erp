# CampusCore ERP

**CampusCore ERP** is a production-oriented, **multi-university (multi-tenant)** and multi-role College/University Management Enterprise Resource Planning system built with **React + Vite + Tailwind CSS** and **Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions)** targeting **₹0/month infrastructure cost** on **Cloudflare Pages Free + Supabase Free + GitHub Free**.

---

## Key Highlights

- **Multi-University Tenancy**: Strict PostgreSQL `AS RESTRICTIVE` tenant RLS + `university_id` isolation across 67 tenant tables, Platform Super Admin workspace switcher (`/universities`), public university self-onboarding (`/register-university`), and university-specific admission links (`/apply?u=<slug>`).
- **8 Authoritative User Roles**: `super_admin`, `admin`, `hod`, `faculty`, `accountant`, `librarian`, `student`, `parent`.
- **Database-Enforced Security**: Row-Level Security (`RLS`) enabled on all `public` tables, `private` schema `SECURITY DEFINER` helpers bound to `auth.uid()`, zero reliance on `user_metadata` for authorization, and zero `service_role` keys in React.
- **28 Complete ERP Modules**:
  1. Role-Based Dashboards (incl. Module 01 Admin Executive Dashboard)
  2. Student Management (ID cards PDF, photo/document vault, bulk Excel import/export, promotion, transfer)
  3. Faculty Management (onboarding, workload, class/subject assignments, timetable preview)
  4. Department Management (HOD assignment, department stats & reports)
  5. Course, Semester, Subject & Academic Year Management
  6. Admission Management (Public Online Admission Form `/apply`, document verification, atomic conversion to Student)
  7. Student Attendance (Manual daily/subject/class + Live QR Code generation/scanning + low attendance alerts)
  8. Faculty Attendance & Leave Approvals
  9. Examination Management (Internal/External/Practical/Supplementary scheduling, exam registrations)
  10. Results & Configurable Marksheet Engine (`grading_scales` + `system_settings.grading_config`, SGPA/CGPA, ATKT/Backlogs, Marksheet PDF)
  11. Fees Management (Structures, installments, manually verified Cash/UPI/Bank-Transfer RPCs, refunds, Receipt PDFs)
  12. Scholarship Management (Categories, applications, verification, automatic fee adjustments)
  13. Learning Management System (PDF/PPT/video links, progress & download history)
  14. Assignment Management (Creation, attachments, student submissions, late tracking, evaluation & feedback)
  15. Online Quiz Management (Question bank MCQ/T&F, timer, attempt limits, secure server-side auto-grading)
  16. Timetable Management (Conflict-checked class/faculty/room slots, holiday calendar, PDF export)
  17. Library Management (Catalog, ISBN, categories, atomic issue/return RPCs, reservations, overdue fines)
  18. Transport Management (Vehicles, drivers, documents, routes, stops, capacity-checked allocations)
  19. Hostel Management (Hostels, blocks, rooms, occupancy tracking, visitor register)
  20. Placement Management (Companies, eligibility drives, resume uploads, interviews, internships, analytics)
  21. Event Management (Events, registrations, attendance, Certificate PDF generation)
  22. Notice Board (Role/department targeted notices, expiry, pinning, attachments)
  23. Notification Center (In-app + Supabase Realtime delivery)
  24. Complaint Management (Categories, attachments, assignment, comments, resolution, feedback & ratings)
  25. Parent Portal (Multi-ward switcher strictly restricted by `parent_students` RLS)
  26. Reports & Analytics Center (11 report modules, custom date filters, Recharts, PDF & Excel exports)
  27. System Settings (Institution profile, grading formulas, attendance & fee rules, light/dark themes)
  28. Audit Logs & Security (Immutable login/mutation diffs, backup guidance)

---

## Local Setup Instructions

### 1. Prerequisites
- Node.js `>= 20` and npm `>= 10`
- Git
- A free [Supabase](https://supabase.com) account

### 2. Install Dependencies
```bash
cd campuscore-erp
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and populate your Supabase project values:
```bash
cp .env.example .env
```
Set:
- `VITE_SUPABASE_URL` — your Supabase Project URL
- `VITE_SUPABASE_ANON_KEY` — your Supabase Publishable / Anon Key (never use `service_role`!)

### 4. Run Local Development Server
```bash
npm run dev
```

### 5. Run Verification & Production Build
```bash
npm run test:db
npm run build
```

---

## Supabase Setup Instructions

1. Create a new free Supabase project (note: Supabase Free allows **2 active projects** per account).
2. Link and push all SQL migrations in `supabase/migrations/`:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
3. Load reference seed data (`supabase/seed.sql`) via Supabase SQL Editor or CLI.
4. Deploy the privileged Edge Function (`supabase/functions/admin-user-management`):
   ```bash
   npx supabase functions deploy admin-user-management
   ```
5. Provision your first **Super Admin** user via Supabase Dashboard → Authentication → Users:
   - Create user with email & password (`Auto Confirm User = true`).
   - Insert into `public.user_roles (user_id, role, is_primary)` with `role = 'super_admin'`.
   - From inside CampusCore ERP (`/users`), provision the remaining role accounts (`admin`, `hod`, `faculty`, `accountant`, `librarian`, `student`, `parent`).

---

## Cloudflare Pages Deployment & Documentation

See:
- [docs/DEPLOYMENT_GUIDE.md](./docs/DEPLOYMENT_GUIDE.md) — Cloudflare Pages Free setup, GitHub integration, SPA fallback (`public/_redirects`), and Free-Tier Limitations.
- [docs/SECURITY_CHECKLIST.md](./docs/SECURITY_CHECKLIST.md) — Complete RLS, Storage, Auth, and RBAC security checklist.
