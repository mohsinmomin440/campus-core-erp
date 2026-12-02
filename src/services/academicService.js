import { supabase } from '@/lib/supabaseClient';
import { createBaseService } from '@/services/baseService';
import { sanitizeErrorMessage } from '@/utils/formatters';

// Generic base services for standard CRUD tables
const departmentsBase = createBaseService('departments');
const coursesBase = createBaseService('courses');
const academicYearsBase = createBaseService('academic_years');
const semestersBase = createBaseService('semesters');
const subjectsBase = createBaseService('subjects');
const subjectAllocationsBase = createBaseService('subject_allocations');

/**
 * Departments (custom joins keep complex queries here)
 */
export async function listDepartments({ search = '', includeInactive = false, universityId = '' } = {}) {
  let q = supabase
    .from('departments')
    .select('*, hod:faculty!departments_hod_faculty_id_fkey(id, employee_code, profile:profiles(full_name))')
    .is('deleted_at', null)
    .order('name');

  if (universityId) q = q.eq('university_id', universityId);
  if (!includeInactive) q = q.eq('is_active', true);
  if (search) q = q.or(`name.ilike.%${search}%,code.ilike.%${search}%`);

  const { data, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load departments.'));
  return data || [];
}

export async function saveDepartment(payload, id = null) {
  const clean = {
    code: payload.code.toUpperCase(),
    name: payload.name,
    description: payload.description || null,
    hod_faculty_id: payload.hod_faculty_id || null,
  };

  if (id) {
    const { data, error } = await supabase
      .from('departments')
      .update(clean)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to save department.'));
    return data;
  }

  const { data, error } = await supabase.from('departments').insert(clean).select().single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to create department.'));
  return data;
}

export async function softDeleteDepartment(id) {
  const { error } = await supabase
    .from('departments')
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq('id', id);
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to archive department.'));
}

/**
 * Courses (custom joins keep complex queries here)
 */
export async function listCourses({ departmentId = '', search = '', universityId = '' } = {}) {
  let q = supabase
    .from('courses')
    .select('*, department:departments(id, code, name)')
    .is('deleted_at', null)
    .order('code');

  if (universityId) q = q.eq('university_id', universityId);
  if (departmentId) q = q.eq('department_id', departmentId);
  if (search) q = q.or(`name.ilike.%${search}%,code.ilike.%${search}%`);

  const { data, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load courses.'));
  return data || [];
}

export async function saveCourse(payload, id = null) {
  const clean = { ...payload, code: payload.code.toUpperCase() };
  if (id) {
    const { data, error } = await supabase.from('courses').update(clean).eq('id', id).select().single();
    if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to save course.'));
    return data;
  }
  const { data, error } = await supabase.from('courses').insert(clean).select().single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to create course.'));
  return data;
}

/**
 * Academic Years (base service handles CRUD)
 */
export async function listAcademicYears({ universityId = '' } = {}) {
  return academicYearsBase.list({
    filters: universityId ? { university_id: universityId } : {},
  }).then(r => r.data);
}

export async function createAcademicYear(payload) {
  if (payload.is_current) {
    await supabase.from('academic_years').update({ is_current: false }).eq('is_current', true);
  }
  const { data, error } = await supabase.from('academic_years').insert(payload).select().single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to create academic year.'));
  return data;
}

export async function setCurrentAcademicYear(id) {
  await supabase.from('academic_years').update({ is_current: false }).eq('is_current', true);
  const { error } = await supabase.from('academic_years').update({ is_current: true }).eq('id', id);
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to set current academic year.'));
}

/**
 * Semesters (base service handles CRUD)
 */
export async function listSemesters({ courseId = '', academicYearId = '' } = {}) {
  let q = supabase
    .from('semesters')
    .select('*, course:courses(id, code, name), academic_year:academic_years(id, name)')
    .order('semester_number');

  if (courseId) q = q.eq('course_id', courseId);
  if (academicYearId) q = q.eq('academic_year_id', academicYearId);

  const { data, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load semesters.'));
  return data || [];
}

export async function createSemester(payload) {
  const clean = {
    ...payload,
    start_date: payload.start_date || null,
    end_date: payload.end_date || null,
  };
  const { data, error } = await supabase.from('semesters').insert(clean).select().single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to create semester.'));
  return data;
}

/**
 * Subjects (base service handles CRUD)
 */
export async function listSubjects({ courseId = '', departmentId = '' } = {}) {
  let q = supabase
    .from('subjects')
    .select('*, department:departments(id, code, name), course:courses(id, code, name)')
    .order('semester_number')
    .order('code');
  if (courseId) q = q.eq('course_id', courseId);
  if (departmentId) q = q.eq('department_id', departmentId);
  const { data, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load subjects.'));
  return data || [];
}

export async function createSubject(payload) {
  const { data, error } = await supabase
    .from('subjects')
    .insert({ ...payload, code: payload.code.toUpperCase() })
    .select()
    .single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to create subject.'));
  return data;
}

/**
 * Subject Allocations (base service handles CRUD)
 */
export async function listSubjectAllocations({ facultyId = '', semesterId = '' } = {}) {
  let q = supabase
    .from('subject_allocations')
    .select(
      '*, faculty:faculty(id, employee_code, profile:profiles(full_name)), subject:subjects(id, code, name), course:courses(id, code, name), semester:semesters(id, name)'
    )
    .order('created_at', { ascending: false });
  if (facultyId) q = q.eq('faculty_id', facultyId);
  if (semesterId) q = q.eq('semester_id', semesterId);
  const { data, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load subject allocations.'));
  return data || [];
}

export async function createSubjectAllocation(payload) {
  return subjectAllocationsBase.save(payload);
}

export async function deleteSubjectAllocation(id) {
  return subjectAllocationsBase.remove(id);
}
