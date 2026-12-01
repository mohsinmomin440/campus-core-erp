import assert from 'node:assert/strict';
import {
  admissionPublicSchema,
  courseSchema,
  departmentSchema,
  facultyCreateSchema,
  studentCreateSchema,
} from '../src/validations/academicSchemas.js';
import { formatCurrency, formatPercentage, sanitizeFilename } from '../src/utils/formatters.js';

// Schema positive checks
assert.equal(
  departmentSchema.safeParse({ code: 'CS', name: 'Computer Science' }).success,
  true
);
assert.equal(
  courseSchema.safeParse({
    department_id: '550e8400-e29b-41d4-a716-446655440000',
    code: 'BCA',
    name: 'Bachelor of Computer Applications',
    degree_level: 'undergraduate',
    duration_years: 3,
    total_semesters: 6,
    base_fee: 35000,
  }).success,
  true
);
// Invalid email rejected
assert.equal(
  studentCreateSchema.safeParse({
    full_name: 'Test',
    email: 'invalid-email',
    phone: '9876543210',
    password: 'Password123!',
    department_id: '550e8400-e29b-41d4-a716-446655440000',
    course_id: '550e8400-e29b-41d4-a716-446655440000',
    student_code: 'CC-1',
    admission_number: 'ADM-1',
  }).success,
  false
);
assert.equal(
  facultyCreateSchema.safeParse({
    full_name: 'Prof',
    email: 'prof@college.edu',
    phone: '9876543210',
    password: 'short',
    employee_code: 'FAC-1',
    department_id: '550e8400-e29b-41d4-a716-446655440000',
    designation: 'Professor',
  }).success,
  false
);
assert.equal(
  admissionPublicSchema.safeParse({
    university_id: '550e8400-e29b-41d4-a716-446655440000',
    full_name: 'Applicant',
    email: 'app@example.com',
    phone: '9876543210',
    date_of_birth: '2007-05-01',
    gender: 'female',
    address: 'Education City, Sector 1',
    previous_qualification: '12th',
    previous_percentage: 88.5,
    guardian_name: 'Parent Name',
    guardian_phone: '9876543211',
    department_id: '550e8400-e29b-41d4-a716-446655440000',
    course_id: '550e8400-e29b-41d4-a716-446655440000',
    academic_year_id: '550e8400-e29b-41d4-a716-446655440000',
  }).success,
  true
);

// Formatters checks
assert.ok(formatCurrency(2500).includes('2,500.00'));
assert.equal(formatPercentage(84.567), '84.57%');
assert.equal(sanitizeFilename('my report (2026).pdf'), 'my_report_2026_.pdf');

console.log('ALL VALIDATION SCHEMA & FORMATTER TESTS PASSED!');
