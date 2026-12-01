import { z } from 'zod';

export const departmentSchema = z.object({
  code: z.string().trim().min(2, 'Code is required').max(16),
  name: z.string().trim().min(3, 'Department name is required'),
  description: z.string().optional(),
  hod_faculty_id: z.string().uuid().optional().or(z.literal('')),
});

export const courseSchema = z.object({
  department_id: z.string().uuid('Select a department'),
  code: z.string().trim().min(2, 'Course code is required').max(20),
  name: z.string().trim().min(3, 'Course name is required'),
  degree_level: z.enum(['diploma', 'undergraduate', 'postgraduate', 'doctorate', 'certificate']),
  duration_years: z.coerce.number().int().min(1).max(8),
  total_semesters: z.coerce.number().int().min(1).max(16),
  base_fee: z.coerce.number().min(0),
});

export const academicYearSchema = z.object({
  name: z.string().trim().min(4, 'Enter academic year e.g. 2026-2027'),
  start_date: z.string().min(1, 'Start date required'),
  end_date: z.string().min(1, 'End date required'),
  is_current: z.boolean().default(false),
});

export const semesterSchema = z.object({
  course_id: z.string().uuid('Select course'),
  academic_year_id: z.string().uuid('Select academic year'),
  semester_number: z.coerce.number().int().min(1).max(16),
  name: z.string().trim().min(2, 'Semester name required'),
  start_date: z.string().optional().or(z.literal('')),
  end_date: z.string().optional().or(z.literal('')),
});

export const subjectSchema = z.object({
  department_id: z.string().uuid('Select department'),
  course_id: z.string().uuid('Select course'),
  semester_number: z.coerce.number().int().min(1).max(16),
  code: z.string().trim().min(2, 'Subject code required'),
  name: z.string().trim().min(2, 'Subject name required'),
  credits: z.coerce.number().positive('Credits must be > 0'),
  subject_type: z.enum(['theory', 'practical', 'elective', 'project']),
  max_internal: z.coerce.number().min(0),
  max_external: z.coerce.number().min(0),
  max_practical: z.coerce.number().min(0),
});

export const studentCreateSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name required'),
  email: z.string().trim().email('Valid email required'),
  phone: z.string().trim().min(7, 'Phone required').max(20),
  password: z.string().min(8, 'Initial password must be at least 8 characters'),
  department_id: z.string().uuid('Select department'),
  course_id: z.string().uuid('Select course'),
  current_semester_id: z.string().uuid('Select semester').optional().or(z.literal('')),
  academic_year_id: z.string().uuid('Select academic year').optional().or(z.literal('')),
  student_code: z.string().trim().min(3, 'Student code required'),
  admission_number: z.string().trim().min(3, 'Admission number required'),
  roll_number: z.string().optional(),
  section: z.string().trim().min(1).default('A'),
  batch: z.string().optional(),
  guardian_name: z.string().optional(),
  guardian_phone: z.string().optional(),
  blood_group: z.string().optional(),
});

export const facultyCreateSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name required'),
  email: z.string().trim().email('Valid email required'),
  phone: z.string().trim().min(7, 'Phone required'),
  password: z.string().min(8, 'Initial password must be at least 8 characters'),
  employee_code: z.string().trim().min(3, 'Employee code required'),
  department_id: z.string().uuid('Select department'),
  designation: z.string().trim().min(2, 'Designation required'),
  qualification: z.string().optional(),
  specialization: z.string().optional(),
  experience_years: z.coerce.number().int().min(0).default(0),
  weekly_workload_hours: z.coerce.number().int().min(1).max(60).default(18),
  is_hod: z.boolean().default(false),
});

export const admissionPublicSchema = z.object({
  university_id: z.string().uuid('Select a university / institution'),
  full_name: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().min(7, 'Phone number is required'),
  date_of_birth: z.string().min(1, 'Date of birth is required'),
  gender: z.enum(['male', 'female', 'other']),
  address: z.string().trim().min(5, 'Full address is required'),
  previous_qualification: z.string().trim().min(2, 'Previous qualification is required'),
  previous_percentage: z.coerce.number().min(0).max(100),
  guardian_name: z.string().trim().min(2, 'Guardian name is required'),
  guardian_phone: z.string().trim().min(7, 'Guardian phone is required'),
  department_id: z.string().uuid('Select a department'),
  course_id: z.string().uuid('Select a course'),
  academic_year_id: z.string().uuid('Select academic year'),
});
