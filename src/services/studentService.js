import { getActiveTenantScope, supabase } from '@/lib/supabaseClient';
import { createBaseService } from '@/services/baseService';

// Base CRUD for students table
const studentBase = createBaseService('students');

export async function invokeAdminFunction(body) {
  const scope = getActiveTenantScope();
  const payload =
    body?.action === 'create_user' && !body?.university_id && scope.activeUniversityId
      ? { ...body, university_id: scope.activeUniversityId }
      : body;

  const { data, error } = await supabase.functions.invoke('admin-user-management', {
    body: payload,
  });
  if (error) throw new Error(error.message || 'Server function failed.');
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function listStudents({
  from = 0,
  to = 14,
  search = '',
  departmentId = '',
  courseId = '',
  semesterId = '',
  status = '',
} = {}) {
  let q = supabase
    .from('students')
    .select(
      '*, profile:profiles(id, full_name, email, phone, is_active, avatar_url), department:departments(id, code, name), course:courses(id, code, name), semester:semesters(id, name, semester_number)',
      { count: 'exact' }
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (departmentId) q = q.eq('department_id', departmentId);
  if (courseId) q = q.eq('course_id', courseId);
  if (semesterId) q = q.eq('current_semester_id', semesterId);
  if (status) q = q.eq('status', status);
  if (search) {
    q = q.or(
      `student_code.ilike.%${search}%,admission_number.ilike.%${search}%,roll_number.ilike.%${search}%,batch.ilike.%${search}%`
    );
  }

  const { data, count, error } = await q;
  if (error) throw new Error(error.message);
  return { data: data || [], count: count || 0 };
}

export async function createStudentAccount(values) {
  return invokeAdminFunction({
    action: 'create_user',
    email: values.email,
    password: values.password,
    full_name: values.full_name,
    phone: values.phone,
    role: 'student',
    department_id: values.department_id,
    extra: {
      department_id: values.department_id,
      course_id: values.course_id,
      semester_id: values.current_semester_id || null,
      academic_year_id: values.academic_year_id || null,
      student_code: values.student_code,
      admission_number: values.admission_number,
      roll_number: values.roll_number || null,
      section: values.section || 'A',
      batch: values.batch || null,
    },
  });
}

export async function updateStudent(studentId, profileId, studentUpdates, profileUpdates) {
  if (profileId && profileUpdates) {
    const { error: pErr } = await supabase.from('profiles').update(profileUpdates).eq('id', profileId);
    if (pErr) throw new Error('Unable to update profile. Please try again.');
  }
  const { data, error } = await supabase
    .from('students')
    .update(studentUpdates)
    .eq('id', studentId)
    .select()
    .single();
  if (error) throw new Error('Unable to update student record. Please try again.');
  return data;
}

export async function promoteStudent(studentId, nextSemesterId, academicYearId, courseId) {
  const { error } = await supabase
    .from('students')
    .update({
      current_semester_id: nextSemesterId,
      academic_year_id: academicYearId,
      status: 'active',
    })
    .eq('id', studentId);
  if (error) throw new Error('Unable to promote student. Please try again.');

  const { error: enrErr } = await supabase.from('enrollments').upsert(
    {
      student_id: studentId,
      course_id: courseId,
      semester_id: nextSemesterId,
      academic_year_id: academicYearId,
      status: 'enrolled',
    },
    { onConflict: 'student_id,semester_id,academic_year_id' }
  );
  if (enrErr) throw new Error('Unable to create enrollment. Please try again.');
}

export async function deactivateOrDeleteStudent(studentId, profileId, hardSoftDelete = true) {
  await invokeAdminFunction({
    action: 'toggle_user_status',
    user_id: profileId,
    is_active: false,
  });
  if (hardSoftDelete) {
    const { error } = await supabase
      .from('students')
      .update({ deleted_at: new Date().toISOString(), status: 'inactive' })
      .eq('id', studentId);
    if (error) throw new Error(error.message);
  }
}

export async function listStudentDocuments(studentId) {
  const { data, error } = await supabase
    .from('student_documents')
    .select('*')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function saveStudentDocumentRecord(payload) {
  const { data, error } = await supabase.from('student_documents').insert(payload).select().single();
  if (error) throw new Error(error.message);
  return data;
}
