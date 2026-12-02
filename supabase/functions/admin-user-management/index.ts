// CampusCore ERP — Edge Function: admin-user-management (Multi-University Tenant-Aware)
// Supports:
//  - Public action: register_university (creates isolated University + default settings/year/scales + Admin user)
//  - Platform Super Admin action: create_university
//  - Tenant-scoped Admin actions: create_user, toggle_user_status, convert_admission

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-rate-limit-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Credentials': 'true',
};

// Simple in-memory rate limiter for public registration
// NOTE: This is per-instance. In production, use Redis or a DB-backed store.
// For the free-tier Cloudflare/Supabase setup, a per-instance limiter is a
// reasonable first line of defense. A distributed store can be added later.
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute
const MAX_PUBLIC_REQUESTS_PER_IP = 5; // Max 5 registrations per IP per minute

function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const key = clientIp.replace(/\./g, '_');
  const entry = rateLimitStore.get(key);

  if (!entry) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  // Reset if window expired
  if (now > entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  // Check if under limit
  if (entry.count < MAX_PUBLIC_REQUESTS_PER_IP) {
    entry.count++;
    return true;
  }

  return false;
}

function sanitizeString(val: string): string {
  if (!val) return '';
  // Remove potential XSS vectors - escape all dangerous characters
  return val
    .trim()
    .replace(/[<>]/g, '')  // Remove angle brackets (prevent HTML injection)
    .replace(/javascript:/gi, '')  // Remove javascript: URI
    .replace(/on\w+\s*=/gi, '')  // Remove event handlers (onerror, onload, etc.)
    .replace(/data:text\/html/gi, '')  // Remove data:text/html payloads
    .replace(/&#\d+;/g, '');  // Remove HTML entity encodings
}

const VALID_ROLES = new Set([
  'super_admin',
  'admin',
  'hod',
  'faculty',
  'accountant',
  'librarian',
  'student',
  'parent',
]);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function slugify(val: string) {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Get payload FIRST
    const payload = await req.json();
    const { action } = payload ?? {};

    // 2. Initialize Clients
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server environment missing.' }, 500);
    }
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 3. Rate limiting (using a simple check - note: not distributed, but better than none)
    const clientIp = req.headers.get('cf-connecting-ip') || 'unknown';
    if (action === 'register_university') {
      if (!checkRateLimit(clientIp)) {
        return jsonResponse({ error: 'Too many attempts.' }, 429);
      }
    }

    // ------------------------------------------------------------------------
    // PUBLIC ACTION: Register a New University Portal + Initial University Admin
    // ------------------------------------------------------------------------
    if (action === 'register_university') {
      const {
        university_name,
        university_code,
        university_type = 'university',
        university_email,
        university_phone = '',
        university_address = '',
        admin_name,
        admin_email,
        admin_password,
      } = payload;

      // Sanitize string inputs
      const cleanName = sanitizeString(university_name);
      const cleanCode = sanitizeString(university_code);
      const cleanAdminName = sanitizeString(admin_name);

      if (!cleanName || !cleanCode || !university_email || !cleanAdminName || !admin_email || !admin_password) {
        return jsonResponse({ error: 'All university and primary administrator fields are required.' }, 400);
      }
      if (String(admin_password).length < 8) {
        return jsonResponse({ error: 'Administrator password must be at least 8 characters.' }, 400);
      }

      const codeUpper = cleanCode.trim().toUpperCase();
      const slug = slugify(codeUpper);

      const { data: uniRow, error: uniErr } = await adminClient
        .from('universities')
        .insert({
          code: codeUpper,
          name: String(university_name).trim(),
          slug,
          university_type,
          email: String(university_email).trim().toLowerCase(),
          phone: university_phone || null,
          address: university_address || null,
          is_active: true,
        })
        .select()
        .single();

      if (uniErr || !uniRow) {
        return jsonResponse({ error: uniErr?.message || 'Unable to register university (code may already exist).' }, 400);
      }

      const { error: initErr } = await adminClient.rpc('initialize_university_defaults', {
        p_university_id: uniRow.id,
      });
      if (initErr) {
        await adminClient.from('universities').delete().eq('id', uniRow.id);
        return jsonResponse({ error: initErr.message }, 400);
      }

      const { data: authRes, error: authErr } = await adminClient.auth.admin.createUser({
        email: String(admin_email).trim().toLowerCase(),
        password: admin_password,
        email_confirm: false,
        user_metadata: { full_name: admin_name, phone: university_phone || null },
        app_metadata: { role: 'admin', university_id: uniRow.id },
      });

      if (authErr || !authRes.user) {
        await adminClient.from('universities').delete().eq('id', uniRow.id);
        return jsonResponse({ error: authErr?.message || 'Unable to create university administrator account.' }, 400);
      }

      const adminId = authRes.user.id;
      const { error: profileErr } = await adminClient.from('profiles').upsert({
        id: adminId,
        full_name: cleanAdminName,
        email: String(admin_email).trim().toLowerCase(),
        phone: sanitizeString(university_phone) || null,
        university_id: uniRow.id,
        is_active: false,
      });
      if (profileErr) {
        console.error('Profile upsert failed for registered university admin:', profileErr.message);
        await adminClient.auth.admin.deleteUser(adminId).catch(() => {});
        await adminClient.from('universities').delete().eq('id', uniRow.id).catch(() => {});
        return jsonResponse({ error: 'Unable to create administrator profile.' }, 400);
      }

      const { error: roleErr } = await adminClient.from('user_roles').upsert(
        { user_id: adminId, role: 'admin', university_id: uniRow.id, is_primary: true },
        { onConflict: 'user_id,role' }
      );
      if (roleErr) {
        await adminClient.auth.admin.deleteUser(adminId);
        await adminClient.from('universities').delete().eq('id', uniRow.id);
        return jsonResponse({ error: roleErr.message }, 400);
      }

      return jsonResponse({ university: uniRow, admin_user_id: adminId }, 201);
    }

    // ------------------------------------------------------------------------
    // AUTHENTICATED ADMIN OPERATIONS
    // ------------------------------------------------------------------------
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user: caller },
      error: callerErr,
    } = await userClient.auth.getUser();

    if (callerErr || !caller) {
      return jsonResponse({ error: 'Invalid or expired authentication token.' }, 401);
    }

    const [{ data: callerProfile }, { data: callerRolesData, error: roleErr }] = await Promise.all([
      adminClient.from('profiles').select('id, university_id, is_active').eq('id', caller.id).single(),
      adminClient.from('user_roles').select('role, university_id').eq('user_id', caller.id),
    ]);

    if (roleErr || !callerProfile?.is_active) {
      return jsonResponse({ error: 'Account is inactive or missing roles.' }, 403);
    }

    const callerRoles = (callerRolesData ?? []).map((r) => r.role);
    const isPlatformSuperAdmin = callerRoles.includes('super_admin') && !callerProfile.university_id;
    const isSuperAdmin = callerRoles.includes('super_admin');
    const isAdmin = isSuperAdmin || callerRoles.includes('admin');

    if (!isAdmin) {
      return jsonResponse({ error: 'Forbidden: requires Admin or Super Admin role.' }, 403);
    }

    // ------------------------------------------------------------------------
    // 1. Platform Super Admin: Create New University + Optional Admin
    // ------------------------------------------------------------------------
    if (action === 'create_university') {
      if (!isPlatformSuperAdmin) {
        return jsonResponse({ error: 'Only Platform Super Admin can provision universities.' }, 403);
      }

      const {
        name,
        code,
        university_type = 'university',
        email,
        phone = null,
        address = null,
        website = null,
        admin_name = null,
        admin_email = null,
        admin_password = null,
      } = payload;

      if (!name || !code || !email) {
        return jsonResponse({ error: 'University name, code, and email are required.' }, 400);
      }

      const codeUpper = String(code).trim().toUpperCase();
      const { data: uniRow, error: uniErr } = await adminClient
        .from('universities')
        .insert({
          code: codeUpper,
          name: String(name).trim(),
          slug: slugify(codeUpper),
          university_type,
          email: String(email).trim().toLowerCase(),
          phone,
          address,
          website,
          created_by: caller.id,
          is_active: true,
        })
        .select()
        .single();

      if (uniErr || !uniRow) {
        return jsonResponse({ error: uniErr?.message || 'Unable to create university.' }, 400);
      }

      await adminClient.rpc('initialize_university_defaults', { p_university_id: uniRow.id });

      if (admin_email && admin_password && admin_name) {
        const { data: createdAdmin, error: aErr } = await adminClient.auth.admin.createUser({
          email: String(admin_email).trim().toLowerCase(),
          password: admin_password,
          email_confirm: true,
          user_metadata: { full_name: admin_name, phone },
          app_metadata: { role: 'admin', university_id: uniRow.id },
        });
        if (aErr || !createdAdmin.user) {
          return jsonResponse({ university: uniRow, warning: aErr?.message || 'Admin user creation failed' }, 201);
        }
        await adminClient.from('profiles').upsert({
          id: createdAdmin.user.id,
          full_name: admin_name,
          email: String(admin_email).trim().toLowerCase(),
          phone,
          university_id: uniRow.id,
          is_active: true,
        });
        await adminClient.from('user_roles').upsert(
          { user_id: createdAdmin.user.id, role: 'admin', university_id: uniRow.id, is_primary: true, assigned_by: caller.id },
          { onConflict: 'user_id,role' }
        );
      }

      return jsonResponse({ university: uniRow }, 201);
    }

    // ------------------------------------------------------------------------
    // 2. Create User (Tenant-Isolated)
    // ------------------------------------------------------------------------
    if (action === 'create_user') {
      const { email, password, full_name, phone, role, department_id, university_id: requestedUniId, extra = {} } = payload;

      if (!email || !password || !full_name || !VALID_ROLES.has(role)) {
        return jsonResponse({ error: 'Valid email, password, full_name, and role are required.' }, 400);
      }

      if (role === 'super_admin' && !isPlatformSuperAdmin) {
        return jsonResponse({ error: 'Only Platform Super Admin can provision a Super Admin.' }, 403);
      }

      const targetUniversityId = isPlatformSuperAdmin
        ? (requestedUniId || (role === 'super_admin' ? null : callerProfile.university_id))
        : callerProfile.university_id;

      if (!isPlatformSuperAdmin && requestedUniId && requestedUniId !== callerProfile.university_id) {
        return jsonResponse({ error: 'Forbidden: cross-university user creation is not permitted.' }, 403);
      }

      if (role !== 'super_admin' && !targetUniversityId) {
        return jsonResponse({ error: 'Select a target University for this user.' }, 400);
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password,
        email_confirm: true,
        user_metadata: { full_name, phone: phone || null },
        app_metadata: { role, university_id: targetUniversityId },
      });

      if (createErr || !created.user) {
        return jsonResponse({ error: createErr?.message || 'Failed to create auth user.' }, 400);
      }

      const userId = created.user.id;

      const { error: profileErr } = await adminClient.from('profiles').upsert({
        id: userId,
        full_name,
        email: String(email).trim().toLowerCase(),
        phone: phone || null,
        university_id: targetUniversityId,
        is_active: true,
      });
      if (profileErr) {
        await adminClient.auth.admin.deleteUser(userId);
        return jsonResponse({ error: profileErr.message }, 400);
      }

      const { error: roleErr } = await adminClient.from('user_roles').upsert(
        {
          user_id: userId,
          role,
          university_id: targetUniversityId,
          department_id: department_id || null,
          is_primary: true,
          assigned_by: caller.id,
        },
        { onConflict: 'user_id,role' }
      );
      if (roleErr) {
        await adminClient.auth.admin.deleteUser(userId);
        return jsonResponse({ error: roleErr.message }, 400);
      }

      if ((role === 'faculty' || role === 'hod') && department_id && targetUniversityId) {
        const empCode = extra.employee_code || `FAC-${Date.now().toString().slice(-6)}`;
        const { error: facultyErr } = await adminClient.from('faculty').insert({
          university_id: targetUniversityId,
          profile_id: userId,
          employee_code: empCode,
          department_id,
          designation: extra.designation || (role === 'hod' ? 'Head of Department' : 'Assistant Professor'),
          qualification: extra.qualification || null,
        });
        if (facultyErr) {
          await adminClient.auth.admin.deleteUser(userId);
          return jsonResponse({ error: facultyErr.message }, 400);
        }
      } else if (role === 'student' && extra.department_id && extra.course_id && targetUniversityId) {
        const { error: studentErr } = await adminClient.from('students').insert({
          university_id: targetUniversityId,
          profile_id: userId,
          student_code: extra.student_code || `STU-${Date.now().toString().slice(-6)}`,
          admission_number: extra.admission_number || `ADM-${Date.now().toString().slice(-6)}`,
          department_id: extra.department_id,
          course_id: extra.course_id,
          current_semester_id: extra.semester_id || null,
          academic_year_id: extra.academic_year_id || null,
          roll_number: extra.roll_number || null,
          section: extra.section || 'A',
          batch: extra.batch || null,
        });
        if (studentErr) {
          await adminClient.auth.admin.deleteUser(userId);
          return jsonResponse({ error: studentErr.message }, 400);
        }
      } else if (role === 'parent' && targetUniversityId) {
        const { error: parentErr } = await adminClient.from('parents').insert({
          university_id: targetUniversityId,
          profile_id: userId,
          occupation: extra.occupation || null,
          emergency_contact: phone || null,
        });
        if (parentErr) {
          await adminClient.auth.admin.deleteUser(userId);
          return jsonResponse({ error: parentErr.message }, 400);
        }
      }

      await adminClient.from('audit_logs').insert({
        university_id: targetUniversityId,
        actor_profile_id: caller.id,
        actor_role: callerRoles.join(','),
        action: 'CREATE_USER',
        table_name: 'profiles',
        record_id: userId,
        new_data: { email, role, university_id: targetUniversityId, department_id },
      });

      return jsonResponse({ user_id: userId, email, role, university_id: targetUniversityId }, 201);
    }

    // ------------------------------------------------------------------------
    // 3. Toggle User Status (Tenant-Isolated)
    // ------------------------------------------------------------------------
    if (action === 'toggle_user_status') {
      const { user_id, is_active } = payload;
      if (!user_id || typeof is_active !== 'boolean') {
        return jsonResponse({ error: 'user_id and boolean is_active are required.' }, 400);
      }

      if (user_id === caller.id && !is_active) {
        return jsonResponse({ error: 'You cannot deactivate your own active account.' }, 400);
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('university_id')
        .eq('id', user_id)
        .single();

      if (!isPlatformSuperAdmin && targetProfile?.university_id !== callerProfile.university_id) {
        return jsonResponse({ error: 'Forbidden: cannot modify users outside your university.' }, 403);
      }

      const { data: targetRoles } = await adminClient.from('user_roles').select('role').eq('user_id', user_id);
      if ((targetRoles ?? []).some((r) => r.role === 'super_admin') && !isPlatformSuperAdmin) {
        return jsonResponse({ error: 'Only Platform Super Admin can change status of a Super Admin.' }, 403);
      }

      await adminClient.auth.admin.updateUserById(user_id, {
        ban_duration: is_active ? 'none' : '876000h',
      });

      const { error: profErr } = await adminClient.from('profiles').update({ is_active }).eq('id', user_id);
      if (profErr) return jsonResponse({ error: profErr.message }, 400);

      await adminClient.from('audit_logs').insert({
        university_id: targetProfile?.university_id ?? null,
        actor_profile_id: caller.id,
        actor_role: callerRoles.join(','),
        action: is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
        table_name: 'profiles',
        record_id: user_id,
        new_data: { is_active },
      });

      return jsonResponse({ user_id, is_active });
    }

    // ------------------------------------------------------------------------
    // 4. Convert Approved Admission to Student (Tenant-Isolated)
    // ------------------------------------------------------------------------
    if (action === 'convert_admission') {
      const { admission_id, password, semester_id, section = 'A', roll_number = null, batch = null } = payload;
      if (!admission_id || !password) {
        return jsonResponse({ error: 'admission_id and initial password are required.' }, 400);
      }

      const { data: adm, error: admErr } = await adminClient
        .from('admissions')
        .select('*')
        .eq('id', admission_id)
        .single();

      if (admErr || !adm) return jsonResponse({ error: 'Admission application not found.' }, 404);
      if (!isPlatformSuperAdmin && adm.university_id !== callerProfile.university_id) {
        return jsonResponse({ error: 'Forbidden: admission belongs to another university.' }, 403);
      }
      if (adm.status !== 'approved') {
        return jsonResponse({ error: 'Only approved admissions can be converted.' }, 400);
      }
      if (adm.converted_student_id) {
        return jsonResponse({ error: 'Admission has already been converted.' }, 400);
      }

      const { data: authRes, error: authErr } = await adminClient.auth.admin.createUser({
        email: adm.email.trim().toLowerCase(),
        password,
        email_confirm: true,
        user_metadata: { full_name: adm.full_name, phone: adm.phone },
        app_metadata: { role: 'student', university_id: adm.university_id },
      });

      if (authErr || !authRes.user) {
        return jsonResponse({ error: authErr?.message || 'Unable to provision student auth account.' }, 400);
      }

      const userId = authRes.user.id;
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const studentCode = `CC-${new Date().getFullYear()}-${suffix}`;

      await adminClient.from('profiles').upsert({
        id: userId,
        full_name: adm.full_name,
        email: adm.email.trim().toLowerCase(),
        phone: adm.phone,
        gender: adm.gender,
        date_of_birth: adm.date_of_birth,
        address: adm.address,
        university_id: adm.university_id,
        is_active: true,
      });

      await adminClient.from('user_roles').upsert(
        {
          user_id: userId,
          role: 'student',
          university_id: adm.university_id,
          department_id: adm.department_id,
          is_primary: true,
          assigned_by: caller.id,
        },
        { onConflict: 'user_id,role' }
      );

      const { data: studentRow, error: stuErr } = await adminClient
        .from('students')
        .insert({
          university_id: adm.university_id,
          profile_id: userId,
          student_code: studentCode,
          admission_number: adm.application_no,
          department_id: adm.department_id,
          course_id: adm.course_id,
          current_semester_id: semester_id || null,
          academic_year_id: adm.academic_year_id,
          roll_number,
          section,
          batch: batch || `${new Date().getFullYear()}`,
          guardian_name: adm.guardian_name,
          guardian_phone: adm.guardian_phone,
          status: 'active',
        })
        .select()
        .single();

      if (stuErr || !studentRow) {
        return jsonResponse({ error: stuErr?.message || 'Failed to create student record.' }, 400);
      }

      if (semester_id) {
        await adminClient.from('enrollments').insert({
          university_id: adm.university_id,
          student_id: studentRow.id,
          course_id: adm.course_id,
          semester_id,
          academic_year_id: adm.academic_year_id,
          section,
          status: 'enrolled',
        });

        const { data: feeStruct } = await adminClient
          .from('fee_structures')
          .select('*')
          .eq('university_id', adm.university_id)
          .eq('course_id', adm.course_id)
          .eq('semester_id', semester_id)
          .eq('academic_year_id', adm.academic_year_id)
          .maybeSingle();

        if (feeStruct) {
          await adminClient.from('student_fees').insert({
            university_id: adm.university_id,
            student_id: studentRow.id,
            fee_structure_id: feeStruct.id,
            academic_year_id: adm.academic_year_id,
            semester_id,
            gross_amount: feeStruct.total_fee,
            due_date: feeStruct.due_date,
            status: 'unpaid',
          });
        }
      }

      await adminClient.from('student_documents').update({ student_id: studentRow.id }).eq('admission_id', adm.id);

      await adminClient
        .from('admissions')
        .update({
          status: 'converted',
          converted_student_id: studentRow.id,
          reviewed_by: caller.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', adm.id);

      return jsonResponse({ student: studentRow, student_code: studentCode }, 201);
    }

    return jsonResponse({ error: 'Unknown action requested.' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal server error' }, 500);
  }
});
