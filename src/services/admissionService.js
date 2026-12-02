import { supabase } from '@/lib/supabaseClient';
import { invokeAdminFunction } from '@/services/studentService';
import { sanitizeErrorMessage } from '@/utils/formatters';

export async function submitPublicAdmission(payload, uploadedDocPaths = []) {
  const applicationNo = `ADM-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;

  const { data, error } = await supabase
    .from('admissions')
    .insert({
      university_id: payload.university_id,
      application_no: applicationNo,
      full_name: payload.full_name,
      email: payload.email.trim().toLowerCase(),
      phone: payload.phone,
      date_of_birth: payload.date_of_birth,
      gender: payload.gender,
      address: payload.address,
      previous_qualification: payload.previous_qualification,
      previous_percentage: payload.previous_percentage,
      guardian_name: payload.guardian_name,
      guardian_phone: payload.guardian_phone,
      department_id: payload.department_id,
      course_id: payload.course_id,
      academic_year_id: payload.academic_year_id,
      status: 'submitted',
    })
    .select()
    .single();

  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to submit admission. Please try again.'));

  if (uploadedDocPaths.length > 0) {
    await supabase.from('student_documents').insert(
      uploadedDocPaths.map((d) => ({
        university_id: payload.university_id,
        admission_id: data.id,
        document_type: d.document_type || 'other',
        document_name: d.document_name,
        file_path: d.file_path,
        mime_type: d.mime_type,
        file_size_bytes: d.file_size_bytes,
      }))
    );
  }

  return data;
}

export async function listAdmissions({ from = 0, to = 14, status = '', search = '', departmentId = '' } = {}) {
  let q = supabase
    .from('admissions')
    .select('*, department:departments(id, code, name), course:courses(id, code, name), academic_year:academic_years(id, name)', {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (status) q = q.eq('status', status);
  if (departmentId) q = q.eq('department_id', departmentId);
  if (search) {
    q = q.or(`application_no.ilike.%${search}%,full_name.ilike.%${search}%,email.ilike.%${search}%`);
  }

  const { data, count, error } = await q;
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to load admissions.'));
  return { data: data || [], count: count || 0 };
}

export async function updateAdmissionReview(id, updates) {
  const { data, error } = await supabase
    .from('admissions')
    .update({ ...updates, reviewed_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw new Error(sanitizeErrorMessage(error, 'Unable to update admission review.'));
  return data;
}

export async function convertAdmissionToStudent({ admissionId, password, semesterId, section, rollNumber, batch }) {
  return invokeAdminFunction({
    action: 'convert_admission',
    admission_id: admissionId,
    password,
    semester_id: semesterId,
    section,
    roll_number: rollNumber,
    batch,
  });
}
