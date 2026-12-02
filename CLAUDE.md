# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## Project Overview

**CampusCore ERP** is a production-oriented, multi-university (multi-tenant) college management ERP system. It runs on **Cloudflare Pages Free + Supabase Free** with ₹0/month infrastructure cost.

**Tech Stack:** React 19 + Vite 8 + Tailwind CSS 4, Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions)

**8 User Roles:** `super_admin`, `admin`, `hod`, `faculty`, `accountant`, `librarian`, `student`, `parent`

---

## Common Commands

```bash
# Install dependencies
npm install

# Run development server (http://localhost:5173)
npm run dev

# Run production build
npm run build

# Verify database schema (static checks against migrations)
npm run test:db

# Run all tests + build
npm run test:all

# Deploy Supabase Edge Function
npx supabase functions deploy admin-user-management
```

---

## Architecture Overview

### Frontend Structure (`src/`)

```
src/
├── App.jsx                    # Main router with role-based route definitions
├── main.jsx                   # Application entry point
├── components/                # Reusable UI components
├── contexts/                  # React contexts (Auth, Settings, Notifications, Theme, Toast)
├── hooks/                     # Custom React hooks
│├── lib/                     # Utility libraries (supabaseClient, graders, etc.)
├── pages/                     # Route-level page components (dashboards, auth, modules)
│   ├── auth/                  # Login, registration, password flows
│   ├── dashboard/             # Role-based dashboards
│   ├── students/, faculty/, fees/, etc.  # Module pages
├── routes/                    # Routing guards (ProtectedRoute, RoleRoute)
├── services/                  # Data service layer (API/RPC wrappers)
├── validations/               # Zod schemas for form validation
├── utils/                     # Constants, helpers, formatters
└── styles/                    # Tailwind CSS configuration
```

### Architecture: Generic Service Pattern

**Stop writing the same CRUD code for every page.** Use these reusable patterns instead:

#### 1. Generic Base Service (`src/services/baseService.js`)
Create base CRUD for any table with `createBaseService(tableName)`:
```js
const studentsBase = createBaseService('students');   // .list(), .getById(), .save(), .remove()
const coursesBase  = createBaseService('courses');    // Same API
```

#### 2. Reusable Page Hook (`src/hooks/useCrud.js`)
Replaces all repetitive `useState/useEffect` blocks:
```js
const { data, loading, page, setPage, search, setSearch, remove } = 
  useCrud(studentsBase, { department_id: 'abc-123' }, ['student_code', 'full_name']);
```

#### 3. Performance Hooks (`src/hooks/`)
- `useDebounce(value, delay)` - debounce inputs/API calls
- `useThrottle(callback, delay)` - throttle expensive operations
- `usePrefetchRoutes(patterns)` - preload likely navigation targets

#### 4. Error Handling (`src/utils/formatters.js`)
- `sanitizeErrorMessage(error, defaultMsg)` - hides internal details in production

#### 5. Security Headers
CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy set in `index.html` and Cloudflare `_redirects`.

### Supabase Backend (`supabase/`)

```
supabase/
├── migrations/                # PostgreSQL schema migrations (apply via `supabase db push`)
├── functions/                 # Edge Functions (admin-user-management)
├── seed.sql                   # Reference data for new deployments
└── structs/                   # Supabase Struct definitions
```

### Multi-Tenant Security Model

- **RLS on all tables** - Row-Level Security policies enforce tenant isolation
- **Private schema** - SECURITY DEFINER functions use `set search_path = ''`
  - `can_access_university()` - checks tenant access for current user
  - `has_role()` - checks user roles
  - `is_active_user()` - checks profile status
  - `current_university_id()` - gets user's tenant context

### Storage Architecture

All files stored in Supabase Storage use tenant-prefixed paths:
- Format: `<university_id>/<folder>/<filename>`
- Auth policies verify tenant prefix matches user's university
- 13 private buckets: `student-profiles`, `faculty-profiles`, `admission-documents`, `student-documents`, `study-materials`, `assignment-files`, `assignment-submissions`, `resumes`, `event-certificates`, `complaint-attachments`, `fee-receipts`, `vehicle-documents`, `notice-attachments`

---

## Database Migrations

Migrations are numbered chronologically (`2026120100XX_*.sql`):

| Migration | Purpose |
|-----------|---------|
| `000100` | Core identity, RBAC, settings schema |
| `000200` | Academics: people, admissions |
| `000300` | Attendance, exams, results |
| `000400` | Fees, scholarships |
| `000500` | LMS, assignments, quizzes |
| `000600` | Timetable, library, transport, hostel |
| `000700` | Placements, events, notices, complaints |
| `000800` | RLS policies and indexes (core security) |
| `000900` | RPC transactions and audit triggers |
| `001000` | Storage buckets and policies |
| `001100` | Revoke trigger RPC execute |
| `001200` | Multi-university schema extension |
| `001300` | Multi-university RLS and RPCs |
| `001400` | Fix anonymous universities access |
| `001500` | Harden attendance/marks storage |
| `001600` | Financial, identity, admission hardening |
| `001700` | Tenant-scoped storage policies |

---

## Key Configuration Files

| File | Purpose |
|------|---------|
| `src/contexts/AuthContext.jsx` | Authentication state, session handling, role/tenant context |
| `src/utils/constants.js` | Roles, storage buckets, file limits, payment modes |
| `src/services/supabaseClient.js` | Supabase client singleton with `isSupabaseConfigured()` check |
| `supabase/functions/admin-user-management/index.ts` | Public registration + tenant-scoped admin operations |
| `.env.example` | Environment variable template |

---

## Environment Variables

```bash
VITE_SUPABASE_URL=<supabase-project-url>
VITE_SUPABASE_ANON_KEY=<supabase-publishable-key>
VITE_APP_NAME=CampusCore ERP (optional, defaults to "CampusCore ERP")
VITE_APP_ENV=development|production (optional)
```

**Never** use `SUPABASE_SERVICE_ROLE_KEY` in frontend code.

---

## Security Checklist

### Core Database Security
- ✅ RLS enabled on ALL `public` tables (multi-tenant isolation)
- ✅ `private` schema hosts SECURITY DEFINER functions with `set search_path = ''`
- ✅ `user_metadata` NEVER used for authorization
- ✅ Profile `is_active` checked in RLS and AuthContext

### Storage Security
- ✅ Storage buckets are **private** (`public = false`)
- ✅ All file uploads use tenant-scoped paths (`<university_id>/<folder>/<filename>`)
- ✅ Storage RLS policies enforce tenant prefix matching
- ✅ Safe document types preferred (PDF, JPEG, PNG, WebP)

### Authentication Security
- ✅ Email confirmation required for new university admins
- ✅ Admin accounts start inactive until email verified
- ✅ Rate limiting on public registration endpoint (5/min per IP)

### Security Headers (Cloudflare Pages)
- ✅ Content-Security-Policy meta tag in `index.html`
- ✅ X-Content-Type-Options: nosniff
- ✅ X-Frame-Options: DENY
- ✅ Referrer-Policy: strict-origin-when-cross-origin
- ✅ Permissions-Policy restrictions

### Error Handling
- ✅ Error messages sanitized in production (no internal details exposed)
- ✅ Generic error messages returned to frontend

---

## Performance Optimizations

### Build Optimizations (`vite.config.js`)
- ✅ Code splitting with manualChunks for vendor bundles
- ✅ CSS code splitting enabled
- ✅ Treeshaking enabled
- ✅ Pre-bundled heavy dependencies (Supabase, React Router, Recharts)
- ✅ Aggressive minification with esbuild

### React Performance Patterns
- ✅ Memoization with `useMemo` and `useCallback` for stats and config
- ✅ Memoized components with `React.memo`
- ✅ Cleanup functions to prevent memory leaks (QR scanner timers)
- ✅ Abort controllers for API requests on unmount

### Custom Hooks
- ✅ `useQuery.js` - React Query-like caching with TTL
- ✅ `useDebounce.js` - Debounce inputs and API calls
- ✅ `useThrottle.js` - Throttle expensive operations
- ✅ `usePrefetchRoutes.js` - Prefetch likely destinations

### Dashboard Optimizations (RoleDashboards.jsx)
- ✅ Stats calculations memoized
- ✅ Quick links rendered from config objects
- ✅ Cleanup on component unmount

---

## Documentation

- `docs/DEPLOYMENT_GUIDE.md` - Cloudflare Pages + Supabase setup
- `docs/SECURITY_CHECKLIST.md` - Complete RLS, Storage, Auth security verification
- `docs/DEEP_AUDIT_REPORT.md` - Security audit findings (all resolved)
- `README.md` - Project overview + setup instructions