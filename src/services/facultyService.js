import { supabase } from '@/lib/supabaseClient';
import { invokeAdminFunction } from '@/services/studentService';
import { sanitizeErrorMessage } from '@/utils/formatters';
import { createBaseService } from '@/services/baseService';

// Base service for standard faculty table CRUD
const facultyBase = createBaseService('faculty');

/**
 * Departments keep custom joins in service functions
 */
export async function listFaculty({ from = 0, to = 14, search = '', departmentId = '', status = '' } = {}) {
  let q = supabase
    .from('faculty')
    .select(
      '*, profile:profiles(id, full_name, email, phone, is_active), department:departments!faculty_department_id_fkey(id, code, name)',
      { count: 'exact' }
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (departmentId) q = q.eq('department_id', departmentId);
  if (status) q = q.eq('employment_status', status);
  if (search) {
    q = q.or(`employee_code.ilike.%${search}%,designation.ilike.%${search}%,specialization.ilike.%${search}%`);
  }

  const { data, count, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load faculty.'));
  return { data: data || [], count: count || 0 };
}

export async function listAllFacultyCompact() {
  return facultyBase.list({
    filters: { employment_status: 'active' },
    orderBy: 'employee_code',
    ascending: true,
  }).then(r => r.data);
}

export async function createFacultyAccount(values) {
  return invokeAdminFunction({
    action: 'create_user',
    email: values.email,
    password: values.password,
    full_name: values.full_name,
    phone: values.phone,
    role: values.is_hod ? 'hod' : 'faculty',
    department_id: values.department_id,
    extra: {
      employee_code: values.employee_code,
      designation: values.designation,
      qualification: values.qualification,
      specialization: values.specialization,
      experience_years: values.experience_years,
      weekly_workload_hours: values.weekly_workload_hours,
    },
  });
}

export async function updateFaculty(facultyId, profileId, facultyUpdates, profileUpdates) {
  if (profileId && profileUpdates) {
    const { error: pErr } = await supabase.from('profiles').update(profileUpdates).eq('id', profileId);
    if (pErr) throw new Error(sanitizeErrorMessage(pErr, 'Unable to update profile.'));
  }
  const { data, error } = await supabase
    .from('faculty')
    .update(facultyUpdates)
    .eq('id', facultyId)
    .select()
    .single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to save faculty record.'));
  return data;
}

/**
 * Standard CRUD wrappers using base service
 */
export const getFacultyById = async (id) => facultyBase.getById(id);
export const saveFaculty = async (payload, id = null) => facultyBase.save(payload, id);
export const removeFaculty = async (id) => facultyBase.remove(id);
