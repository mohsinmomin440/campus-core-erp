import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const SRC_DIR = path.join(ROOT, 'src');

const REQUIRED_TABLES = [
  'universities', 'profiles', 'user_roles', 'role_permissions', 'departments', 'courses', 'semesters',
  'subjects', 'students', 'faculty', 'parents', 'parent_students', 'admissions',
  'student_documents', 'academic_years', 'enrollments', 'student_attendance',
  'faculty_attendance', 'leave_applications', 'examinations', 'exam_subjects',
  'marks', 'results', 'fee_structures', 'student_fees', 'payments', 'refunds',
  'scholarships', 'scholarship_applications', 'study_materials', 'assignments',
  'assignment_submissions', 'quizzes', 'quiz_questions', 'quiz_options',
  'quiz_attempts', 'quiz_answers', 'classrooms', 'timetable', 'books',
  'book_categories', 'book_transactions', 'book_reservations', 'transport_vehicles',
  'transport_routes', 'transport_stops', 'student_transport', 'hostels',
  'hostel_rooms', 'hostel_allocations', 'companies', 'placement_drives',
  'job_applications', 'internships', 'events', 'event_registrations',
  'certificates', 'notices', 'notifications', 'complaints', 'complaint_comments',
  'audit_logs', 'system_settings',
];

const migrationFiles = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const allSql = migrationFiles
  .map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'))
  .join('\n');

let failures = 0;

function check(condition, msg) {
  if (!condition) {
    console.error(`FAIL: ${msg}`);
    failures += 1;
  } else {
    console.log(`PASS: ${msg}`);
  }
}

// 1. Check all 62 required tables exist in migrations
const missingTables = REQUIRED_TABLES.filter(
  (t) => !new RegExp(`create table if not exists public\\.${t}\\b`, 'i').test(allSql)
);
check(missingTables.length === 0, `All ${REQUIRED_TABLES.length} required tables defined (missing: ${missingTables.join(', ') || 'none'})`);

// 2. Check RLS enabled on all 62 required tables
const missingRls = REQUIRED_TABLES.filter(
  (t) => !new RegExp(`alter table public\\.${t} enable row level security`, 'i').test(allSql)
);
check(missingRls.length === 0, `RLS enabled on all ${REQUIRED_TABLES.length} required tables (missing: ${missingRls.join(', ') || 'none'})`);

// 3. Check security anti-patterns in SQL
check(!/auth\.role\s*\(/i.test(allSql), 'No deprecated auth.role() calls in SQL');
check(!/raw_user_meta_data.*role/i.test(allSql), 'No authorization decisions using user_metadata in SQL');

// 4. Check no service_role key references in frontend src/
function walkJs(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results = results.concat(walkJs(full));
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) results.push(full);
  }
  return results;
}

const srcFiles = walkJs(SRC_DIR);
const leakedServiceKey = srcFiles.filter((f) => /service_role/i.test(fs.readFileSync(f, 'utf8')));
check(leakedServiceKey.length === 0, 'Zero service_role key references in frontend src/');

// 5. Check core routes exist and removed modules are no longer routed
const appJsx = fs.readFileSync(path.join(SRC_DIR, 'App.jsx'), 'utf8');
const requiredRoutes = [
  '/universities', '/register-university', '/dashboard', '/students', '/faculty', '/departments', '/courses', '/admissions',
  '/apply', '/attendance', '/faculty-attendance', '/examinations', '/results',
  '/fees', '/scholarships', '/timetable', '/notices', '/notifications', '/reports', '/settings',
  '/audit-logs', '/users',
];
const missingRoutes = requiredRoutes.filter((r) => !appJsx.includes(`path="${r}"`));
check(missingRoutes.length === 0, `All ${requiredRoutes.length} core routes wired in App.jsx (missing: ${missingRoutes.join(', ') || 'none'})`);
const removedRoutes = [
  '/placements', '/events', '/hostel', '/transport', '/library',
  '/lms', '/assignments', '/quizzes', '/parent-portal', '/complaints',
];
const activeRemovedRoutes = removedRoutes.filter((r) => appJsx.includes(`path="${r}"`));
check(activeRemovedRoutes.length === 0, `Removed module routes are unavailable (found: ${activeRemovedRoutes.join(', ') || 'none'})`);

// 6. Check Cloudflare SPA fallback file exists
check(fs.existsSync(path.join(ROOT, 'public', '_redirects')), 'Cloudflare Pages SPA fallback public/_redirects exists');

if (failures > 0) {
  console.error(`\nVerification completed with ${failures} failure(s).`);
  process.exit(1);
}
console.log('\nAll static schema, RLS, security & module route checks passed!');
