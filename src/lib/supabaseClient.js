import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase')
);

// Validate URL format if configured
const isValidUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const rawClient = createClient(
  isSupabaseConfigured && isValidUrl(supabaseUrl) ? supabaseUrl : 'https://placeholder.supabase.co',
  isSupabaseConfigured && supabaseAnonKey && !supabaseAnonKey.includes('placeholder') ? supabaseAnonKey : 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'campuscore-erp-auth',
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);

export const rawSupabase = rawClient;

const TENANT_TABLES = new Set([
  'academic_years',
  'system_settings',
  'grading_scales',
  'departments',
  'courses',
  'semesters',
  'subjects',
  'faculty',
  'subject_allocations',
  'students',
  'enrollments',
  'parents',
  'parent_students',
  'admissions',
  'student_documents',
  'attendance_sessions',
  'student_attendance',
  'faculty_attendance',
  'leave_applications',
  'examinations',
  'exam_subjects',
  'exam_registrations',
  'marks',
  'results',
  'fee_structures',
  'student_fees',
  'fee_installments',
  'payments',
  'refunds',
  'scholarships',
  'scholarship_applications',
  'study_materials',
  'material_downloads',
  'assignments',
  'assignment_submissions',
  'quizzes',
  'quiz_questions',
  'quiz_options',
  'quiz_attempts',
  'quiz_answers',
  'classrooms',
  'holidays',
  'timetable',
  'book_categories',
  'books',
  'book_transactions',
  'book_reservations',
  'transport_vehicles',
  'transport_routes',
  'transport_stops',
  'student_transport',
  'hostels',
  'hostel_blocks',
  'hostel_rooms',
  'hostel_allocations',
  'hostel_visitors',
  'companies',
  'placement_drives',
  'job_applications',
  'internships',
  'events',
  'event_registrations',
  'certificates',
  'notices',
  'notifications',
  'complaints',
  'complaint_comments',
]);

let activeTenantScope = {
  isPlatformSuperAdmin: false,
  activeUniversityId: null,
};

export function setActiveTenantScope(next) {
  activeTenantScope = {
    isPlatformSuperAdmin: Boolean(next?.isPlatformSuperAdmin),
    activeUniversityId: next?.activeUniversityId || null,
  };
}

export function getActiveTenantScope() {
  return activeTenantScope;
}

function injectUniversity(values, uniId) {
  if (Array.isArray(values)) {
    return values.map((row) =>
      row && typeof row === 'object' ? { ...row, university_id: uniId } : row
    );
  }
  if (values && typeof values === 'object') {
    return { ...values, university_id: uniId };
  }
  return values;
}

/**
 * Tenant-scoped Supabase wrapper:
 * - For university-scoped users, forwards natively (Postgres RESTRICTIVE RLS + triggers enforce isolation).
 * - For Platform Super Admin switching university workspaces, scopes all tenant table reads,
 *   writes, updates, and deletes cleanly to activeTenantScope.activeUniversityId.
 */
export const supabase = new Proxy(rawClient, {
  get(target, prop) {
    if (prop !== 'from') {
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    }

    return (table) => {
      const qb = target.from(table);
      const { isPlatformSuperAdmin, activeUniversityId } = activeTenantScope;
      if (!isPlatformSuperAdmin || !activeUniversityId || !TENANT_TABLES.has(table)) {
        return qb;
      }

      return new Proxy(qb, {
        get(qbTarget, qbProp) {
          const orig = Reflect.get(qbTarget, qbProp, qbTarget);
          if (typeof orig !== 'function') return orig;
          if (qbProp === 'select' || qbProp === 'update' || qbProp === 'delete') {
            return (...args) => orig.apply(qbTarget, args).eq('university_id', activeUniversityId);
          }
          if (qbProp === 'insert' || qbProp === 'upsert') {
            return (values, opts) =>
              orig.call(qbTarget, injectUniversity(values, activeUniversityId), opts);
          }
          return orig.bind(qbTarget);
        },
      });
    };
  },
});

export function assertSupabaseConfigured() {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured. Copy .env.example to .env and provide your Supabase project credentials.'
    );
  }
}
