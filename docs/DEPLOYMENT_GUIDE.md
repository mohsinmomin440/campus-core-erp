# CampusCore ERP — Free-Tier Deployment Guide (₹0 / Month)

This guide covers deploying **CampusCore ERP** on **GitHub Free + Supabase Free + Cloudflare Pages Free** with zero paid infrastructure.

---

## 1. Supabase Free Setup

1. Create a new project in [Supabase Dashboard](https://supabase.com/dashboard) (Free Plan).
2. Run all 10 migrations sequentially (`supabase/migrations/20261201000100_*.sql` through `20261201001000_*.sql`) via:
   ```bash
   npx supabase login
   npx supabase link --project-ref <PROJECT_REF>
   npx supabase db push
   ```
3. Run `supabase/seed.sql` in the SQL Editor (creates default Academic Year, System Settings, Grading Scales, Permissions, Book Categories, and Sample Departments/Courses).
4. Deploy the Edge Function:
   ```bash
   npx supabase functions deploy admin-user-management
   ```
5. In **Authentication → URL Configuration**:
   - Set **Site URL** to your Cloudflare Pages URL (e.g., `https://campuscore-erp.pages.dev`).
   - Add Redirect URLs: `https://campuscore-erp.pages.dev/reset-password` and `http://localhost:5173/reset-password`.

---

## 2. GitHub + Cloudflare Pages Free Setup

1. Push the `campuscore-erp/` repository to GitHub Free.
2. Open **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
3. Configure build settings:
   - **Framework preset**: Vite (React)
   - **Root directory**: `/` (or `campuscore-erp` if monorepo)
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Add **Environment Variables** (Production & Preview):
   - `VITE_SUPABASE_URL` = `https://<PROJECT_REF>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY>`
   - `VITE_APP_NAME` = `CampusCore ERP`
   - `VITE_APP_ENV` = `production`
5. SPA Routing Fallback:
   - `public/_redirects` contains `/* /index.html 200` and is automatically copied into `dist/_redirects` during Vite build so deep routes (`/admissions`, `/fees`, `/reset-password`) work on refresh.
6. Deploy and verify:
   - Sign in as Super Admin, verify Dashboard KPIs, test student/faculty CRUD, PDF/Excel exports, Storage signed uploads, Realtime notifications, and protected route redirects.

---

## 3. Free-Tier Quotas & Limitations (Important Operational Notes)

### Supabase Free Tier
- **Active Projects**: Maximum **2 active projects** per account/organization. Projects inactive for 7 days are automatically paused.
- **Database Size**: **500 MB** PostgreSQL storage (sufficient for tens of thousands of student/academic records, but archive old logs/sessions annually).
- **Storage**: **1 GB** file storage, **5 GB** cached/uncached egress per month. Enforce the built-in 2 MB photo and 5–10 MB document limits.
- **Authentication**: Up to **50,000 Monthly Active Users (MAU)**. Built-in SMTP is rate-limited for development/low volume (do not rely on paid SMS/email blasts).
- **Edge Functions**: **500,000 invocations/month**.
- **Backups**: **No automated PITR / daily backups** on Free Tier. Schedule weekly manual `npx supabase db dump --linked` exports.
- **Uptime**: No SLA guarantee on free tier.

### Cloudflare Pages Free Tier
- **Builds**: **500 builds/month**, 1 concurrent build.
- **Bandwidth**: Unlimited static bandwidth for normal web traffic, subject to Cloudflare Free Terms of Service (avoid serving large video files from Pages; use external links in LMS).

### Payment Gateway Notice
- Paid payment gateways (Razorpay/Stripe) are intentionally excluded. All fee collections use manually verified **Cash**, **UPI**, and **Bank Transfer** ledger records controlled strictly by Accountant/Admin/Super Admin roles.
