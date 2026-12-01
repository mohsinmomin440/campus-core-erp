/**
 * CampusCore ERP — Multi-University Demo Provisioning & Live Cross-Tenant RLS Verification
 * Usage:
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/provision-demo-accounts.mjs
 * Never imports or exposes service_role in frontend src/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadDotEnv() {
  const envPath = path.resolve(import.meta.dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  const map = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    map[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  return map;
}

const dotEnv = loadDotEnv();
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || dotEnv.VITE_SUPABASE_URL;
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || dotEnv.VITE_SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error('Missing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'CampusCore@2026!';

const CCITS_USERS = [
  { email: 'admin@campuscore.edu', full_name: 'Ananya Deshmukh', role: 'admin', phone: '+91-9800000002' },
  { email: 'hod.cs@campuscore.edu', full_name: 'Prof. Rajesh Kulkarni', role: 'hod', deptCode: 'CS', empCode: 'FAC-HOD-001', designation: 'Professor & HOD', phone: '+91-9800000003' },
  { email: 'faculty@campuscore.edu', full_name: 'Prof. Sneha Joshi', role: 'faculty', deptCode: 'CS', empCode: 'FAC-CS-101', designation: 'Assistant Professor', phone: '+91-9800000004' },
  { email: 'accountant@campuscore.edu', full_name: 'Rohan Patel', role: 'accountant', phone: '+91-9800000005' },
  { email: 'librarian@campuscore.edu', full_name: 'Meera Nair', role: 'librarian', phone: '+91-9800000006' },
  { email: 'student@campuscore.edu', full_name: 'Aarav Sharma', role: 'student', deptCode: 'CS', courseCode: 'BCA', studentCode: 'CC-2026-001', admissionNo: 'ADM-2026-001', rollNo: 'BCA101', phone: '+91-9800000007' },
  { email: 'student2@campuscore.edu', full_name: 'Priya Verma', role: 'student', deptCode: 'CS', courseCode: 'BCA', studentCode: 'CC-2026-002', admissionNo: 'ADM-2026-002', rollNo: 'BCA102', phone: '+91-9800000009' },
  { email: 'parent@campuscore.edu', full_name: 'Suresh Sharma', role: 'parent', phone: '+91-9800000008' },
];

const NUV_USERS = [
  { email: 'admin@nuv.edu', full_name: 'Dr. Kavita Rao', role: 'admin', phone: '+91-9800000101' },
  { email: 'faculty@nuv.edu', full_name: 'Prof. Devansh Trivedi', role: 'faculty', deptCode: 'AI', empCode: 'NUV-FAC-101', designation: 'Associate Professor', phone: '+91-9800000102' },
  { email: 'student@nuv.edu', full_name: 'Rohan Mehta', role: 'student', deptCode: 'AI', courseCode: 'BTECH-AI', studentCode: 'NUV-2026-001', admissionNo: 'NUV-ADM-2026-001', rollNo: 'AI101', phone: '+91-9800000103' },
];

async function ensureAuthUser(u, universityId = null) {
  const { data: existingList } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existing = existingList?.users?.find((x) => x.email?.toLowerCase() === u.email.toLowerCase());
  const appMeta = universityId ? { role: u.role, university_id: universityId } : { role: u.role };
  if (existing) {
    await admin.auth.admin.updateUserById(existing.id, {
      password: DEMO_PASSWORD,
      email_confirm: true,
      app_metadata: appMeta,
      user_metadata: { full_name: u.full_name, phone: u.phone },
    });
    return existing.id;
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    app_metadata: appMeta,
    user_metadata: { full_name: u.full_name, phone: u.phone },
  });
  if (error) throw new Error(`createUser ${u.email}: ${error.message}`);
  return data.user.id;
}

async function ensureUniversity({ code, name, slug, university_type, email, phone, address }) {
  const { data: existing } = await admin
    .from('universities')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  if (existing) return existing;

  const { data, error } = await admin
    .from('universities')
    .insert({ code, name, slug, university_type, email, phone, address, is_active: true })
    .select()
    .single();
  if (error) throw new Error(`ensureUniversity ${code}: ${error.message}`);
  return data;
}

async function provisionUsersForUniversity(uniId, users, refData) {
  const { depts, courses, sems, currentYear } = refData;
  const userIds = {};

  for (const u of users) {
    const uid = await ensureAuthUser(u, uniId);
    userIds[u.email] = uid;

    const deptObj = u.deptCode ? depts?.find((d) => d.code === u.deptCode) || depts?.[0] : null;
    const deptId = deptObj?.id || null;

    await admin.from('profiles').upsert({
      id: uid,
      university_id: uniId,
      full_name: u.full_name,
      email: u.email,
      phone: u.phone,
      is_active: true,
    });

    await admin.from('user_roles').upsert(
      {
        user_id: uid,
        university_id: uniId,
        role: u.role,
        department_id: deptId,
        is_primary: true,
      },
      { onConflict: 'user_id,role' }
    );

    if (u.role === 'faculty' || u.role === 'hod') {
      const { data: fac } = await admin
        .from('faculty')
        .upsert(
          {
            university_id: uniId,
            profile_id: uid,
            employee_code: u.empCode,
            department_id: deptId,
            designation: u.designation,
            qualification: 'Ph.D.',
            weekly_workload_hours: 18,
            employment_status: 'active',
          },
          { onConflict: 'profile_id' }
        )
        .select()
        .single();

      if (u.role === 'hod' && fac && deptId) {
        await admin.from('departments').update({ hod_faculty_id: fac.id }).eq('id', deptId);
      }
    }

    if (u.role === 'student') {
      const courseObj = courses?.find((c) => c.code === u.courseCode) || courses?.[0];
      const semObj = sems?.find((s) => s.course_id === courseObj?.id && s.semester_number === 1) || sems?.[0];

      const { data: stu } = await admin
        .from('students')
        .upsert(
          {
            university_id: uniId,
            profile_id: uid,
            student_code: u.studentCode,
            admission_number: u.admissionNo,
            department_id: deptId || depts?.[0]?.id,
            course_id: courseObj?.id,
            current_semester_id: semObj?.id,
            academic_year_id: currentYear?.id,
            roll_number: u.rollNo,
            section: 'A',
            batch: '2026-2029',
            guardian_name: 'Guardian Contact',
            guardian_phone: u.phone,
            status: 'active',
          },
          { onConflict: 'profile_id' }
        )
        .select()
        .single();

      if (stu && semObj && currentYear && courseObj) {
        await admin.from('enrollments').upsert(
          {
            university_id: uniId,
            student_id: stu.id,
            course_id: courseObj.id,
            semester_id: semObj.id,
            academic_year_id: currentYear.id,
            section: 'A',
            status: 'enrolled',
          },
          { onConflict: 'student_id,semester_id,academic_year_id' }
        );
      }
    }

    if (u.role === 'parent') {
      await admin.from('parents').upsert(
        {
          university_id: uniId,
          profile_id: uid,
          occupation: 'Senior Architect',
          emergency_contact: u.phone,
        },
        { onConflict: 'profile_id' }
      );
    }
  }

  return userIds;
}

async function main() {
  console.log('1. Loading universities & platform super admin...');
  const { data: allUnis, error: uniErr } = await admin
    .from('universities')
    .select('*')
    .order('created_at', { ascending: true });
  if (uniErr) throw uniErr;

  const ccitsUni =
    allUnis?.[0] ||
    (await ensureUniversity({
      code: 'CCITS',
      name: 'CampusCore Institute of Technology & Sciences',
      slug: 'ccits',
      university_type: 'university',
      email: 'registrar@campuscore.edu',
      phone: '+91-79-26500100',
      address: 'Education City Campus',
    }));

  const platformAdminDef = {
    email: 'superadmin@campuscore.edu',
    full_name: 'Dr. Vikram Mehta',
    role: 'super_admin',
    phone: '+91-9800000001',
  };
  const platformAdminId = await ensureAuthUser(platformAdminDef, null);
  await admin.from('profiles').upsert({
    id: platformAdminId,
    university_id: null,
    full_name: platformAdminDef.full_name,
    email: platformAdminDef.email,
    phone: platformAdminDef.phone,
    is_active: true,
  });
  await admin.from('user_roles').upsert(
    {
      user_id: platformAdminId,
      university_id: null,
      role: 'super_admin',
      is_primary: true,
    },
    { onConflict: 'user_id,role' }
  );

  console.log(`2. Provisioning Tenant A (${ccitsUni.code})...`);
  const [{ data: ccDepts }, { data: ccCourses }, { data: ccSems }, { data: ccYears }] = await Promise.all([
    admin.from('departments').select('*').eq('university_id', ccitsUni.id),
    admin.from('courses').select('*').eq('university_id', ccitsUni.id),
    admin.from('semesters').select('*').eq('university_id', ccitsUni.id),
    admin.from('academic_years').select('*').eq('university_id', ccitsUni.id),
  ]);

  const ccYear = ccYears?.find((y) => y.is_current) || ccYears?.[0];
  const csDept = ccDepts?.find((d) => d.code === 'CS') || ccDepts?.[0];
  const bcaCourse = ccCourses?.find((c) => c.code === 'BCA') || ccCourses?.[0];
  const ccSem1 = ccSems?.find((s) => s.course_id === bcaCourse?.id && s.semester_number === 1) || ccSems?.[0];

  const ccUserIds = await provisionUsersForUniversity(ccitsUni.id, CCITS_USERS, {
    depts: ccDepts,
    courses: ccCourses,
    sems: ccSems,
    currentYear: ccYear,
  });

  // Link parent -> ONLY CCITS student 1
  const { data: parentRow } = await admin
    .from('parents')
    .select('id')
    .eq('profile_id', ccUserIds['parent@campuscore.edu'])
    .single();
  const { data: stu1Row } = await admin
    .from('students')
    .select('id')
    .eq('profile_id', ccUserIds['student@campuscore.edu'])
    .single();
  const { data: stu2Row } = await admin
    .from('students')
    .select('id')
    .eq('profile_id', ccUserIds['student2@campuscore.edu'])
    .single();

  if (parentRow && stu1Row) {
    await admin.from('parent_students').delete().eq('parent_id', parentRow.id).neq('student_id', stu1Row.id);
    await admin.from('parent_students').upsert(
      {
        university_id: ccitsUni.id,
        parent_id: parentRow.id,
        student_id: stu1Row.id,
        relationship: 'father',
        is_primary_contact: true,
        is_verified: true,
        verified_by: platformAdminId,
        verified_at: new Date().toISOString(),
      },
      { onConflict: 'parent_id,student_id' }
    );
  }

  if (csDept && bcaCourse && ccSem1 && ccYear) {
    const { data: subj } = await admin
      .from('subjects')
      .upsert(
        {
          university_id: ccitsUni.id,
          department_id: csDept.id,
          course_id: bcaCourse.id,
          semester_number: 1,
          code: 'BCA101',
          name: 'Programming Fundamentals & C',
          credits: 4,
          subject_type: 'theory',
        },
        { onConflict: 'university_id,code' }
      )
      .select()
      .single();

    const { data: facRow } = await admin
      .from('faculty')
      .select('id')
      .eq('profile_id', ccUserIds['faculty@campuscore.edu'])
      .single();

    if (subj && facRow) {
      await admin.from('subject_allocations').upsert(
        {
          university_id: ccitsUni.id,
          faculty_id: facRow.id,
          subject_id: subj.id,
          course_id: bcaCourse.id,
          semester_id: ccSem1.id,
          academic_year_id: ccYear.id,
          section: 'A',
          is_active: true,
        },
        { onConflict: 'faculty_id,subject_id,semester_id,section' }
      );
    }

    const { data: fsRow } = await admin
      .from('fee_structures')
      .upsert(
        {
          university_id: ccitsUni.id,
          course_id: bcaCourse.id,
          semester_id: ccSem1.id,
          academic_year_id: ccYear.id,
          admission_fee: 2000,
          tuition_fee: 18000,
          examination_fee: 1500,
          library_fee: 1000,
          misc_fee: 500,
          due_date: '2026-12-31',
        },
        { onConflict: 'course_id,semester_id,academic_year_id' }
      )
      .select()
      .single();

    if (fsRow && stu1Row && stu2Row) {
      for (const sRow of [stu1Row, stu2Row]) {
        await admin.from('student_fees').upsert(
          {
            university_id: ccitsUni.id,
            student_id: sRow.id,
            fee_structure_id: fsRow.id,
            academic_year_id: ccYear.id,
            semester_id: ccSem1.id,
            gross_amount: fsRow.total_fee,
            due_date: fsRow.due_date,
            status: 'unpaid',
          },
          { onConflict: 'student_id,semester_id,academic_year_id' }
        );
      }
    }
  }

  const { data: csBookCat } = await admin
    .from('book_categories')
    .select('id')
    .eq('university_id', ccitsUni.id)
    .eq('code', 'CS-IT')
    .maybeSingle();

  if (csBookCat) {
    const { data: existingBook } = await admin
      .from('books')
      .select('id')
      .eq('university_id', ccitsUni.id)
      .eq('isbn', '978-0131103627')
      .is('deleted_at', null)
      .maybeSingle();

    if (!existingBook) {
      await admin.from('books').insert({
        university_id: ccitsUni.id,
        category_id: csBookCat.id,
        isbn: '978-0131103627',
        title: 'The C Programming Language',
        author: 'Brian W. Kernighan & Dennis M. Ritchie',
        publisher: 'Prentice Hall',
        total_copies: 10,
        available_copies: 10,
        shelf_location: 'CS-R1',
      });
    }
  }

  console.log('3. Provisioning Tenant B (NUV — Nexora Global University)...');
  const nuvUni = await ensureUniversity({
    code: 'NUV',
    name: 'Nexora Global University',
    slug: 'nuv',
    university_type: 'university',
    email: 'registrar@nuv.edu',
    phone: '+91-265-2320100',
    address: 'Vadodara Knowledge Park',
  });

  await admin.rpc('initialize_university_defaults', { p_university_id: nuvUni.id });

  const { data: nuvYear } = await admin
    .from('academic_years')
    .select('*')
    .eq('university_id', nuvUni.id)
    .eq('is_current', true)
    .maybeSingle();

  let { data: nuvDept } = await admin
    .from('departments')
    .select('*')
    .eq('university_id', nuvUni.id)
    .eq('code', 'AI')
    .is('deleted_at', null)
    .maybeSingle();
  if (!nuvDept) {
    const { data } = await admin
      .from('departments')
      .insert({
        university_id: nuvUni.id,
        code: 'AI',
        name: 'School of Artificial Intelligence & Data Science',
        description: 'Multi-university Tenant B AI department',
      })
      .select()
      .single();
    nuvDept = data;
  }

  let { data: nuvCourse } = await admin
    .from('courses')
    .select('*')
    .eq('university_id', nuvUni.id)
    .eq('code', 'BTECH-AI')
    .is('deleted_at', null)
    .maybeSingle();
  if (!nuvCourse && nuvDept) {
    const { data } = await admin
      .from('courses')
      .insert({
        university_id: nuvUni.id,
        department_id: nuvDept.id,
        code: 'BTECH-AI',
        name: 'B.Tech Artificial Intelligence',
        degree_level: 'undergraduate',
        duration_years: 4,
        total_semesters: 8,
        base_fee: 75000,
      })
      .select()
      .single();
    nuvCourse = data;
  }

  let { data: nuvSem1 } = await admin
    .from('semesters')
    .select('*')
    .eq('university_id', nuvUni.id)
    .eq('course_id', nuvCourse?.id)
    .eq('semester_number', 1)
    .maybeSingle();
  if (!nuvSem1 && nuvCourse && nuvYear) {
    const { data } = await admin
      .from('semesters')
      .insert({
        university_id: nuvUni.id,
        course_id: nuvCourse.id,
        academic_year_id: nuvYear.id,
        semester_number: 1,
        name: 'Semester 1',
      })
      .select()
      .single();
    nuvSem1 = data;
  }

  await provisionUsersForUniversity(nuvUni.id, NUV_USERS, {
    depts: nuvDept ? [nuvDept] : [],
    courses: nuvCourse ? [nuvCourse] : [],
    sems: nuvSem1 ? [nuvSem1] : [],
    currentYear: nuvYear,
  });

  console.log('4. Running LIVE Multi-Role + Cross-University RLS Security Verification...');
  async function signInAs(email) {
    const client = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
    if (error) throw new Error(`Auth signIn failed for ${email}: ${error.message}`);
    return client;
  }

  // CCITS Student isolation
  const ccStuClient = await signInAs('student@campuscore.edu');
  const { data: ccStuVisible } = await ccStuClient.from('students').select('id, student_code');
  if (ccStuVisible?.length !== 1 || ccStuVisible[0].student_code !== 'CC-2026-001') {
    throw new Error(`RLS FAIL: CCITS Student saw ${ccStuVisible?.length} rows instead of strictly CC-2026-001.`);
  }
  console.log('RLS PASS: CCITS Student sees strictly own student record (1 row).');

  // Quiz anti-cheat
  const { data: stuQuizOpts } = await ccStuClient.from('quiz_options').select('*');
  if ((stuQuizOpts || []).length > 0) {
    throw new Error('RLS FAIL: Student could read quiz_options directly.');
  }
  console.log('RLS PASS: Student blocked from quiz_options (anti-cheat).');

  // Parent isolation
  const parentClient = await signInAs('parent@campuscore.edu');
  const { data: parentStudents } = await parentClient.from('students').select('id, student_code');
  if (parentStudents?.length !== 1 || parentStudents[0].student_code !== 'CC-2026-001') {
    throw new Error(`RLS FAIL: Parent saw ${parentStudents?.length} rows instead of strictly linked ward.`);
  }
  console.log('RLS PASS: Parent sees only verified linked ward.');

  // Cross-role isolation
  const ccFacClient = await signInAs('faculty@campuscore.edu');
  if (((await ccFacClient.from('student_fees').select('*')).data || []).length > 0) {
    throw new Error('RLS FAIL: Faculty could read student_fees.');
  }
  const ccAccClient = await signInAs('accountant@campuscore.edu');
  if (((await ccAccClient.from('marks').select('*')).data || []).length > 0) {
    throw new Error('RLS FAIL: Accountant could read marks.');
  }
  const ccLibClient = await signInAs('librarian@campuscore.edu');
  if (((await ccLibClient.from('student_fees').select('*')).data || []).length > 0) {
    throw new Error('RLS FAIL: Librarian could read student_fees.');
  }
  console.log('RLS PASS: Faculty/Accountant/Librarian module isolation enforced.');

  // Cross-University Tenant Isolation (CCITS Admin vs NUV Admin)
  const ccAdminClient = await signInAs('admin@campuscore.edu');
  const { data: ccAdminStus } = await ccAdminClient.from('students').select('student_code, university_id');
  if (ccAdminStus?.some((s) => s.university_id !== ccitsUni.id)) {
    throw new Error('TENANT RLS FAIL: CCITS Admin saw another university student!');
  }
  const { data: ccAdminNuvDepts } = await ccAdminClient.from('departments').select('*').eq('university_id', nuvUni.id);
  if ((ccAdminNuvDepts || []).length > 0) {
    throw new Error('TENANT RLS FAIL: CCITS Admin could read NUV departments!');
  }
  console.log(`TENANT RLS PASS: CCITS Admin sees only CCITS students (${ccAdminStus?.length || 0}) & zero NUV data.`);

  const nuvAdminClient = await signInAs('admin@nuv.edu');
  const { data: nuvAdminStus } = await nuvAdminClient.from('students').select('student_code, university_id');
  if (nuvAdminStus?.length !== 1 || nuvAdminStus[0].student_code !== 'NUV-2026-001') {
    throw new Error(`TENANT RLS FAIL: NUV Admin saw unexpected students: ${JSON.stringify(nuvAdminStus)}`);
  }
  const { data: nuvAdminCcDepts } = await nuvAdminClient.from('departments').select('*').eq('university_id', ccitsUni.id);
  if ((nuvAdminCcDepts || []).length > 0) {
    throw new Error('TENANT RLS FAIL: NUV Admin could read CCITS departments!');
  }

  // Cross-University Write Block Test
  const { error: crossWriteErr } = await nuvAdminClient.from('departments').insert({
    university_id: ccitsUni.id,
    code: 'HACK',
    name: 'Unauthorized Cross-Tenant Dept',
  });
  if (!crossWriteErr) {
    throw new Error('TENANT RLS FAIL: NUV Admin was allowed to insert into CCITS!');
  }
  console.log('TENANT RLS PASS: NUV Admin isolated to NUV (1 student) and blocked from cross-tenant write.');

  // Platform Super Admin Cross-University Access
  const superClient = await signInAs('superadmin@campuscore.edu');
  const { count: allUniCount } = await superClient.from('universities').select('id', { count: 'exact', head: true });
  const { count: allStuCount } = await superClient.from('students').select('id', { count: 'exact', head: true });
  if ((allUniCount || 0) < 2 || (allStuCount || 0) < 3) {
    throw new Error(`RLS FAIL: Platform Super Admin saw ${allUniCount} unis / ${allStuCount} students.`);
  }
  console.log(`PLATFORM RLS PASS: Platform Super Admin sees ${allUniCount} universities & ${allStuCount} total students.`);

  console.log('\nALL MULTI-UNIVERSITY PROVISIONING & TENANT RLS VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('ERROR:', err.message || err);
  process.exit(1);
});
