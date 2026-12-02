export const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  HOD: 'hod',
  FACULTY: 'faculty',
  ACCOUNTANT: 'accountant',
  LIBRARIAN: 'librarian',
  STUDENT: 'student',
  PARENT: 'parent',
});

export const ROLE_LABELS = Object.freeze({
  super_admin: 'Super Admin',
  admin: 'Admin',
  hod: 'Head of Department (HOD)',
  faculty: 'Faculty',
  accountant: 'Accountant',
  librarian: 'Librarian',
  student: 'Student',
  parent: 'Parent',
});

export const ROLE_BADGE_COLORS = Object.freeze({
  super_admin: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  admin: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  hod: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
  faculty: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  accountant: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  librarian: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  student: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  parent: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
});

export const ALL_ROLES = Object.values(ROLES);

export const DEFAULT_PAGE_SIZE = 15;

export const FILE_LIMITS = Object.freeze({
  IMAGE_MAX_BYTES: 2 * 1024 * 1024, // 2 MB
  DOCUMENT_MAX_BYTES: 10 * 1024 * 1024, // 10 MB
  // Safe image types only
  IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  // Safe document types - excludes potentially dangerous Office formats with macros
  // For document creation/upload in forms, consider restricting to PDF/images only
  DOCUMENT_TYPES: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
  ],
  // Legacy Office types - kept for backward compatibility but should be restricted
  // Office types with macro execution capability:
  // - application/vnd.ms-powerpoint
  // - application/vnd.openxmlformats-officedocument.presentationml.presentation (PPTX)
  // - application/msword (DOC)
  // - application/vnd.openxmlformats-officedocument.wordprocessingml.document (DOCX)
  LEGACY_DOCUMENT_TYPES: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  RESUME_TYPES: ['application/pdf'],
});

export const STORAGE_BUCKETS = Object.freeze({
  STUDENT_PROFILES: 'student-profiles',
  FACULTY_PROFILES: 'faculty-profiles',
  ADMISSION_DOCUMENTS: 'admission-documents',
  STUDENT_DOCUMENTS: 'student-documents',
  STUDY_MATERIALS: 'study-materials',
  ASSIGNMENT_FILES: 'assignment-files',
  ASSIGNMENT_SUBMISSIONS: 'assignment-submissions',
  RESUMES: 'resumes',
  EVENT_CERTIFICATES: 'event-certificates',
  COMPLAINT_ATTACHMENTS: 'complaint-attachments',
  FEE_RECEIPTS: 'fee-receipts',
  VEHICLE_DOCUMENTS: 'vehicle-documents',
  NOTICE_ATTACHMENTS: 'notice-attachments',
});

export const PAYMENT_MODES = Object.freeze([
  { value: 'cash', label: 'Cash (Counter)' },
  { value: 'upi', label: 'UPI Transfer (Manual Verify)' },
  { value: 'bank_transfer', label: 'Bank Transfer / NEFT / IMPS' },
]);

export const DAYS_OF_WEEK = Object.freeze([
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
]);
