import assert from 'node:assert/strict';
import { computeSemesterResult, resolveGradeFromScales } from '../src/utils/grading.js';

const scales = [
  { grade_letter: 'O', min_percentage: 90, max_percentage: 100, grade_point: 10, is_pass: true },
  { grade_letter: 'A+', min_percentage: 80, max_percentage: 89.99, grade_point: 9, is_pass: true },
  { grade_letter: 'A', min_percentage: 70, max_percentage: 79.99, grade_point: 8, is_pass: true },
  { grade_letter: 'B+', min_percentage: 60, max_percentage: 69.99, grade_point: 7, is_pass: true },
  { grade_letter: 'B', min_percentage: 50, max_percentage: 59.99, grade_point: 6, is_pass: true },
  { grade_letter: 'C', min_percentage: 40, max_percentage: 49.99, grade_point: 5, is_pass: true },
  { grade_letter: 'F', min_percentage: 0, max_percentage: 39.99, grade_point: 0, is_pass: false },
];

// 1. Standard credit-weighted passing scenario
const passRes = computeSemesterResult({
  scales,
  gradingConfig: { sgpa_formula: 'credit_weighted', rounding_mode: 'standard', max_atkt_backlogs: 2, default_passing_percentage: 40 },
  subjectEntries: [
    { credits: 4, max_marks: 100, passing_marks: 40, total_marks: 85, is_absent: false }, // A+ -> 9
    { credits: 2, max_marks: 100, passing_marks: 40, total_marks: 75, is_absent: false }, // A  -> 8
  ],
});
assert.equal(passRes.status, 'pass');
assert.equal(passRes.backlogCount, 0);
assert.equal(passRes.sgpa, 8.67); // (4*9 + 2*8) / 6 = 52 / 6 = 8.67
assert.equal(passRes.grade, 'A+');

// 2. ATKT backlog scenario (1 backlog <= max_atkt_backlogs=2)
const atktRes = computeSemesterResult({
  scales,
  gradingConfig: { sgpa_formula: 'credit_weighted', rounding_mode: 'standard', max_atkt_backlogs: 2, default_passing_percentage: 40 },
  subjectEntries: [
    { credits: 4, max_marks: 100, passing_marks: 40, total_marks: 92, is_absent: false },
    { credits: 4, max_marks: 100, passing_marks: 40, total_marks: 32, is_absent: false },
  ],
});
assert.equal(atktRes.status, 'atkt');
assert.equal(atktRes.backlogCount, 1);
assert.equal(atktRes.grade, 'ATKT');

// 3. Configurable percentage-divisor formula test (different university rule)
const divRes = computeSemesterResult({
  scales,
  gradingConfig: { sgpa_formula: 'percentage_divisor', percentage_to_gpa_divisor: 9.5, max_atkt_backlogs: 1 },
  subjectEntries: [
    { credits: 4, max_marks: 100, passing_marks: 40, total_marks: 95, is_absent: false },
  ],
});
assert.equal(divRes.sgpa, 10);

// 4. Absent fails regardless of raw marks
const abRes = computeSemesterResult({
  scales,
  gradingConfig: { sgpa_formula: 'credit_weighted', max_atkt_backlogs: 0 },
  subjectEntries: [{ credits: 4, max_marks: 100, passing_marks: 40, total_marks: 80, is_absent: true }],
});
assert.equal(abRes.status, 'fail');
assert.equal(abRes.backlogCount, 1);

// 5. Ceiling rounding edge test
const ceilGrade = resolveGradeFromScales(79.2, scales, { rounding_mode: 'ceil' });
assert.equal(ceilGrade.gradeLetter, 'A+');

console.log('ALL GRADING & SGPA/CGPA CONFIGURABLE TESTS PASSED!');
