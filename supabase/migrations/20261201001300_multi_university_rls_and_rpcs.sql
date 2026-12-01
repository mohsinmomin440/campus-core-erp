-- ============================================================================
-- CampusCore ERP — Migration 0013: Multi-University Restrictive RLS & Tenant RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Universities Table RLS
-- ----------------------------------------------------------------------------
alter table public.universities enable row level security;

create policy universities_select_active_or_platform on public.universities
  for select to anon, authenticated
  using (
    (is_active = true and deleted_at is null)
    or (select private.is_platform_super_admin())
    or id = (select private.current_university_id())
  );

create policy universities_platform_manage on public.universities
  for all to authenticated
  using ((select private.is_platform_super_admin()))
  with check ((select private.is_platform_super_admin()));

create policy universities_own_admin_update on public.universities
  for update to authenticated
  using (
    id = (select private.current_university_id())
    and (select private.has_role(array['super_admin', 'admin']))
  )
  with check (
    id = (select private.current_university_id())
    and (select private.has_role(array['super_admin', 'admin']))
  );

-- ----------------------------------------------------------------------------
-- 2. Restrictive Tenant Isolation Policies & BEFORE INSERT Triggers
-- ----------------------------------------------------------------------------
-- Profiles & User Roles (Restrictive isolation: tenant users cannot see other tenants or platform super admin)
drop policy if exists profiles_tenant_restrictive on public.profiles;
create policy profiles_tenant_restrictive on public.profiles
  as restrictive
  for all to authenticated
  using (
    id = (select auth.uid())
    or (select private.can_access_university(university_id))
  )
  with check (
    id = (select auth.uid())
    or (select private.can_access_university(university_id))
  );

drop policy if exists user_roles_tenant_restrictive on public.user_roles;
create policy user_roles_tenant_restrictive on public.user_roles
  as restrictive
  for all to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.can_access_university(university_id))
  )
  with check (
    user_id = (select auth.uid())
    or (select private.can_access_university(university_id))
  );

drop policy if exists audit_logs_tenant_restrictive on public.audit_logs;
create policy audit_logs_tenant_restrictive on public.audit_logs
  as restrictive
  for all to authenticated
  using (
    (select private.is_platform_super_admin())
    or (select private.can_access_university(university_id))
  )
  with check (
    actor_profile_id = (select auth.uid())
  );

-- Update admissions_public_insert to verify target university is active
drop policy if exists admissions_public_insert on public.admissions;
create policy admissions_public_insert on public.admissions
  for insert to anon, authenticated
  with check (
    status = 'submitted'
    and documents_verified = false
    and admission_fee_status in ('unpaid', 'pending_verification')
    and converted_student_id is null
    and exists (
      select 1 from public.universities u
      where u.id = university_id
        and u.is_active = true
        and u.deleted_at is null
    )
  );

-- Apply RESTRICTIVE tenant isolation + auto_assign_university_id trigger to ALL 67 tenant tables
do $$
declare
  v_tbl text;
  v_tables text[] := array[
    'academic_years',
    'system_settings',
    'grading_scales',
    'departments',
    'courses',
    'semesters',
    'subjects',
    'faculty',
    'subject_allocations',
    'students',
    'enrollments',
    'parents',
    'parent_students',
    'admissions',
    'student_documents',
    'attendance_sessions',
    'student_attendance',
    'faculty_attendance',
    'leave_applications',
    'examinations',
    'exam_subjects',
    'exam_registrations',
    'marks',
    'results',
    'fee_structures',
    'student_fees',
    'fee_installments',
    'payments',
    'refunds',
    'scholarships',
    'scholarship_applications',
    'study_materials',
    'material_downloads',
    'assignments',
    'assignment_submissions',
    'quizzes',
    'quiz_questions',
    'quiz_options',
    'quiz_attempts',
    'quiz_answers',
    'classrooms',
    'holidays',
    'timetable',
    'book_categories',
    'books',
    'book_transactions',
    'book_reservations',
    'transport_vehicles',
    'transport_routes',
    'transport_stops',
    'student_transport',
    'hostels',
    'hostel_blocks',
    'hostel_rooms',
    'hostel_allocations',
    'hostel_visitors',
    'companies',
    'placement_drives',
    'job_applications',
    'internships',
    'events',
    'event_registrations',
    'certificates',
    'notices',
    'notifications',
    'complaints',
    'complaint_comments'
  ];
begin
  foreach v_tbl in array v_tables loop
    execute format('drop policy if exists %I on public.%I;', v_tbl || '_tenant_restrictive', v_tbl);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using ((select private.can_access_university(university_id))) with check ((select private.can_access_university(university_id)));',
      v_tbl || '_tenant_restrictive',
      v_tbl
    );

    execute format('drop trigger if exists %I on public.%I;', 'trg_' || v_tbl || '_auto_uni', v_tbl);
    execute format(
      'create trigger %I before insert on public.%I for each row execute function private.auto_assign_university_id();',
      'trg_' || v_tbl || '_auto_uni',
      v_tbl
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3. Update Auth Signup Trigger & Atomic RPCs for university_id Propagation
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_app_role text;
  v_uni_id uuid;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  begin
    v_uni_id := nullif(new.raw_app_meta_data ->> 'university_id', '')::uuid;
  exception when others then
    v_uni_id := null;
  end;

  insert into public.profiles (id, full_name, email, phone, university_id, is_active)
  values (
    new.id,
    v_full_name,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'phone',
    v_uni_id,
    true
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
        university_id = coalesce(public.profiles.university_id, excluded.university_id);

  v_app_role := new.raw_app_meta_data ->> 'role';
  if v_app_role in ('super_admin', 'admin', 'hod', 'faculty', 'accountant', 'librarian', 'student', 'parent') then
    insert into public.user_roles (user_id, role, university_id, is_primary)
    values (new.id, v_app_role, v_uni_id, true)
    on conflict (user_id, role) do nothing;
  end if;

  return new;
end;
$$;

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;

create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_record_id uuid;
  v_uni_id uuid;
begin
  select string_agg(role, ',') into v_role from public.user_roles where user_id = v_uid;

  if tg_op = 'DELETE' then
    v_record_id := old.id;
    v_uni_id := coalesce((to_jsonb(old)->>'university_id')::uuid, private.current_university_id());
    insert into public.audit_logs (university_id, actor_profile_id, actor_role, action, table_name, record_id, old_data)
    values (v_uni_id, v_uid, coalesce(v_role, 'system'), 'DELETE', tg_table_name, v_record_id, to_jsonb(old));
    return old;
  elsif tg_op = 'UPDATE' then
    v_record_id := new.id;
    v_uni_id := coalesce((to_jsonb(new)->>'university_id')::uuid, private.current_university_id());
    insert into public.audit_logs (university_id, actor_profile_id, actor_role, action, table_name, record_id, old_data, new_data)
    values (v_uni_id, v_uid, coalesce(v_role, 'system'), 'UPDATE', tg_table_name, v_record_id, to_jsonb(old), to_jsonb(new));
    return new;
  else
    v_record_id := new.id;
    v_uni_id := coalesce((to_jsonb(new)->>'university_id')::uuid, private.current_university_id());
    insert into public.audit_logs (university_id, actor_profile_id, actor_role, action, table_name, record_id, new_data)
    values (v_uni_id, v_uid, coalesce(v_role, 'system'), 'INSERT', tg_table_name, v_record_id, to_jsonb(new));
    return new;
  end if;
end;
$$;

create or replace function public.record_audit_event(
  p_action text,
  p_table_name text,
  p_record_id uuid default null,
  p_old_data jsonb default null,
  p_new_data jsonb default null,
  p_status text default 'success'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_uni_id uuid := private.current_university_id();
  v_roles text[];
  v_log_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select array_agg(role) into v_roles from public.user_roles where user_id = v_uid;

  insert into public.audit_logs (
    university_id, actor_profile_id, actor_role, action, table_name, record_id, old_data, new_data, status
  ) values (
    v_uni_id, v_uid, coalesce(array_to_string(v_roles, ','), 'authenticated'),
    p_action, p_table_name, p_record_id, p_old_data, p_new_data, p_status
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

create or replace function public.record_manual_fee_payment(
  p_student_fee_id uuid,
  p_amount numeric,
  p_payment_mode text,
  p_reference_no text default null,
  p_installment_id uuid default null,
  p_notes text default null,
  p_auto_verify boolean default true
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_fee public.student_fees%rowtype;
  v_payment public.payments%rowtype;
  v_receipt_no text;
  v_new_paid numeric(12,2);
  v_new_status text;
  v_student_profile_id uuid;
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized: only authorized finance staff can record payments';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  if p_payment_mode not in ('cash', 'upi', 'bank_transfer') then
    raise exception 'Unsupported manual payment mode';
  end if;

  select * into v_fee from public.student_fees where id = p_student_fee_id for update;
  if not found or not private.can_access_university(v_fee.university_id) then
    raise exception 'Student fee record not found or inaccessible';
  end if;

  if v_fee.paid_amount + p_amount > v_fee.net_payable then
    raise exception 'Payment amount exceeds remaining fee balance (%)', (v_fee.net_payable - v_fee.paid_amount);
  end if;

  v_receipt_no := 'CC-REC-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.payments (
    university_id, receipt_no, student_fee_id, student_id, installment_id, amount,
    payment_mode, reference_no, payment_date, status, collected_by,
    verified_by, verified_at, notes
  ) values (
    v_fee.university_id,
    v_receipt_no,
    p_student_fee_id,
    v_fee.student_id,
    p_installment_id,
    p_amount,
    p_payment_mode,
    nullif(trim(coalesce(p_reference_no, '')), ''),
    current_date,
    case when p_auto_verify then 'verified' else 'pending_verification' end,
    v_uid,
    case when p_auto_verify then v_uid else null end,
    case when p_auto_verify then now() else null end,
    p_notes
  )
  returning * into v_payment;

  if p_auto_verify then
    v_new_paid := v_fee.paid_amount + p_amount;
    v_new_status := case
      when v_new_paid >= v_fee.net_payable then 'paid'
      when v_new_paid > 0 then 'partial'
      else 'unpaid'
    end;

    update public.student_fees set paid_amount = v_new_paid, status = v_new_status where id = p_student_fee_id;

    if p_installment_id is not null then
      update public.fee_installments
      set amount_paid = amount_paid + p_amount,
          status = case when amount_paid + p_amount >= amount_due then 'paid' else 'partial' end
      where id = p_installment_id and student_fee_id = p_student_fee_id;
    end if;

    select profile_id into v_student_profile_id from public.students where id = v_fee.student_id;
    if v_student_profile_id is not null then
      insert into public.notifications (university_id, recipient_profile_id, title, message, notification_type, entity_type, entity_id)
      values (
        v_fee.university_id,
        v_student_profile_id,
        'Fee Payment Verified',
        format('Payment of INR %s verified. Receipt No: %s', to_char(p_amount, 'FM999999990.00'), v_receipt_no),
        'fee_due',
        'payments',
        v_payment.id
      );
    end if;
  end if;

  return v_payment;
end;
$$;

create or replace function public.verify_or_reject_payment(
  p_payment_id uuid,
  p_action text,
  p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_payment public.payments%rowtype;
  v_fee public.student_fees%rowtype;
  v_new_paid numeric(12,2);
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
  end if;

  if p_action not in ('verified', 'rejected') then
    raise exception 'Invalid payment action';
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found or not private.can_access_university(v_payment.university_id) then
    raise exception 'Payment not found or inaccessible';
  end if;

  if v_payment.status <> 'pending_verification' then
    raise exception 'Only pending_verification payments can be updated';
  end if;

  select * into v_fee from public.student_fees where id = v_payment.student_fee_id for update;

  if p_action = 'verified' then
    if v_fee.paid_amount + v_payment.amount > v_fee.net_payable then
      raise exception 'Payment exceeds remaining fee balance';
    end if;
    v_new_paid := v_fee.paid_amount + v_payment.amount;
    update public.student_fees
    set paid_amount = v_new_paid,
        status = case when v_new_paid >= v_fee.net_payable then 'paid' else 'partial' end
    where id = v_fee.id;

    if v_payment.installment_id is not null then
      update public.fee_installments
      set amount_paid = amount_paid + v_payment.amount,
          status = case when amount_paid + v_payment.amount >= amount_due then 'paid' else 'partial' end
      where id = v_payment.installment_id;
    end if;
  end if;

  update public.payments
  set status = p_action, verified_by = v_uid, verified_at = now(), notes = coalesce(p_notes, notes)
  where id = p_payment_id
  returning * into v_payment;

  return v_payment;
end;
$$;

create or replace function public.process_fee_refund(
  p_payment_id uuid,
  p_amount numeric,
  p_refund_mode text,
  p_reference_no text,
  p_reason text
)
returns public.refunds
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_payment public.payments%rowtype;
  v_fee public.student_fees%rowtype;
  v_refund public.refunds%rowtype;
  v_new_paid numeric(12,2);
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found or not private.can_access_university(v_payment.university_id) or v_payment.status <> 'verified' then
    raise exception 'Verified payment not found or inaccessible';
  end if;

  if p_amount <= 0 or p_amount > v_payment.amount then
    raise exception 'Invalid refund amount';
  end if;

  select * into v_fee from public.student_fees where id = v_payment.student_fee_id for update;
  v_new_paid := greatest(0, v_fee.paid_amount - p_amount);

  update public.student_fees
  set paid_amount = v_new_paid,
      status = case when v_new_paid >= net_payable then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end
  where id = v_fee.id;

  if p_amount = v_payment.amount then
    update public.payments set status = 'refunded' where id = v_payment.id;
  end if;

  insert into public.refunds (
    university_id, payment_id, student_fee_id, student_id, amount, reason, refund_mode, reference_no, status, processed_by
  ) values (
    v_payment.university_id, v_payment.id, v_fee.id, v_payment.student_id, p_amount, p_reason, p_refund_mode, p_reference_no, 'processed', v_uid
  ) returning * into v_refund;

  return v_refund;
end;
$$;

create or replace function public.approve_scholarship_application(
  p_application_id uuid,
  p_awarded_amount numeric,
  p_notes text default null
)
returns public.scholarship_applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_app public.scholarship_applications%rowtype;
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
  end if;

  select * into v_app from public.scholarship_applications where id = p_application_id for update;
  if not found or not private.can_access_university(v_app.university_id) then
    raise exception 'Scholarship application not found or inaccessible';
  end if;

  update public.scholarship_applications
  set status = 'approved', awarded_amount = p_awarded_amount, reviewed_by = v_uid, reviewed_at = now(), review_notes = p_notes
  where id = p_application_id
  returning * into v_app;

  update public.student_fees
  set scholarship_amount = scholarship_amount + p_awarded_amount
  where id = (
    select id from public.student_fees
    where student_id = v_app.student_id and academic_year_id = v_app.academic_year_id
    order by created_at desc limit 1
  );

  return v_app;
end;
$$;

create or replace function public.issue_library_book(
  p_book_id uuid,
  p_borrower_profile_id uuid,
  p_due_days integer default 14,
  p_remarks text default null
)
returns public.book_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_book public.books%rowtype;
  v_tx public.book_transactions%rowtype;
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'librarian']) then
    raise exception 'Unauthorized';
  end if;

  select * into v_book from public.books where id = p_book_id and deleted_at is null for update;
  if not found or not private.can_access_university(v_book.university_id) then
    raise exception 'Book not found or inaccessible';
  end if;

  if v_book.available_copies <= 0 then
    raise exception 'No copies currently available for issue';
  end if;

  update public.books set available_copies = available_copies - 1 where id = p_book_id;

  insert into public.book_transactions (
    university_id, book_id, borrower_profile_id, issued_by, due_at, status, remarks
  ) values (
    v_book.university_id, p_book_id, p_borrower_profile_id, v_uid, now() + make_interval(days => greatest(1, p_due_days)), 'issued', p_remarks
  )
  returning * into v_tx;

  update public.book_reservations
  set status = 'fulfilled'
  where book_id = p_book_id and requester_profile_id = p_borrower_profile_id and status = 'active';

  return v_tx;
end;
$$;

create or replace function public.return_library_book(
  p_transaction_id uuid,
  p_fine_per_day numeric default 5,
  p_mark_fine_paid boolean default false
)
returns public.book_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx public.book_transactions%rowtype;
  v_overdue_days integer;
  v_fine numeric(10,2);
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'librarian']) then
    raise exception 'Unauthorized';
  end if;

  select * into v_tx from public.book_transactions where id = p_transaction_id for update;
  if not found or not private.can_access_university(v_tx.university_id) or v_tx.status = 'returned' then
    raise exception 'Active issued book transaction not found or inaccessible';
  end if;

  v_overdue_days := greatest(0, extract(day from (now() - v_tx.due_at))::integer);
  v_fine := round((v_overdue_days * greatest(0, p_fine_per_day))::numeric, 2);

  update public.book_transactions
  set returned_at = now(), returned_to = v_uid, fine_amount = v_fine,
      fine_paid = case when v_fine = 0 then true else p_mark_fine_paid end,
      status = 'returned'
  where id = p_transaction_id
  returning * into v_tx;

  update public.books set available_copies = least(total_copies, available_copies + 1) where id = v_tx.book_id;
  return v_tx;
end;
$$;

create or replace function public.scan_qr_attendance(p_qr_token text)
returns public.student_attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := private.current_student_id();
  v_student public.students%rowtype;
  v_session public.attendance_sessions%rowtype;
  v_record public.student_attendance%rowtype;
begin
  if v_student_id is null then
    raise exception 'Only active students can scan QR attendance';
  end if;

  select * into v_student from public.students where id = v_student_id;

  select * into v_session
  from public.attendance_sessions
  where qr_token = p_qr_token
    and university_id = v_student.university_id
    and is_closed = false
    and (qr_expires_at is null or qr_expires_at >= now());

  if not found then
    raise exception 'Invalid or expired attendance QR session';
  end if;

  if v_session.course_id <> v_student.course_id or v_session.semester_id <> v_student.current_semester_id then
    raise exception 'This attendance session does not belong to your enrolled course or semester';
  end if;

  insert into public.student_attendance (
    university_id, session_id, student_id, subject_id, course_id, semester_id, faculty_id,
    attendance_date, status, marked_via, marked_by
  ) values (
    v_student.university_id, v_session.id, v_student.id, v_session.subject_id, v_session.course_id,
    v_session.semester_id, v_session.faculty_id, v_session.session_date, 'present', 'qr', (select auth.uid())
  )
  on conflict (student_id, subject_id, attendance_date, session_id)
  do update set status = 'present', marked_via = 'qr'
  returning * into v_record;

  return v_record;
end;
$$;

create or replace function public.get_quiz_questions_for_student(p_quiz_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := private.current_student_id();
  v_quiz public.quizzes%rowtype;
  v_payload jsonb;
begin
  if v_student_id is null and not private.has_role(array['super_admin', 'admin', 'hod', 'faculty']) then
    raise exception 'Unauthorized';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found or not private.can_access_university(v_quiz.university_id) then
    raise exception 'Quiz not found or inaccessible';
  end if;

  if v_student_id is not null and not v_quiz.is_published then
    raise exception 'Quiz is not published';
  end if;

  select coalesce(jsonb_agg(q_obj order by q_obj->>'sort_order'), '[]'::jsonb)
  into v_payload
  from (
    select jsonb_build_object(
      'id', qq.id,
      'question_text', qq.question_text,
      'question_type', qq.question_type,
      'marks', qq.marks,
      'sort_order', qq.sort_order,
      'options', (
        select coalesce(jsonb_agg(
          jsonb_build_object('id', qo.id, 'option_text', qo.option_text, 'sort_order', qo.sort_order)
          order by qo.sort_order
        ), '[]'::jsonb)
        from public.quiz_options qo where qo.question_id = qq.id
      )
    ) as q_obj
    from public.quiz_questions qq where qq.quiz_id = p_quiz_id
  ) sub;

  return v_payload;
end;
$$;

create or replace function public.submit_quiz_attempt(
  p_attempt_id uuid,
  p_answers jsonb
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := private.current_student_id();
  v_attempt public.quiz_attempts%rowtype;
  v_quiz public.quizzes%rowtype;
  v_item jsonb;
  v_q record;
  v_is_correct boolean;
  v_total_score numeric(6,2) := 0;
  v_max_score numeric(6,2) := 0;
  v_awarded numeric(5,2);
begin
  if v_student_id is null then
    raise exception 'Only students can submit quiz attempts';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id and student_id = v_student_id for update;
  if not found or not private.can_access_university(v_attempt.university_id) then
    raise exception 'Quiz attempt not found or inaccessible';
  end if;

  if v_attempt.status <> 'in_progress' then
    return v_attempt;
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;
  select coalesce(sum(marks), 0) into v_max_score from public.quiz_questions where quiz_id = v_quiz.id;

  for v_q in select id, marks from public.quiz_questions where quiz_id = v_quiz.id loop
    v_is_correct := false;
    v_awarded := 0;

    select elem into v_item
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id limit 1;

    if v_item is not null and (v_item->>'selected_option_id') is not null then
      select coalesce(qo.is_correct, false) into v_is_correct
      from public.quiz_options qo
      where qo.id = (v_item->>'selected_option_id')::uuid and qo.question_id = v_q.id;

      if v_is_correct then
        v_awarded := v_q.marks;
        v_total_score := v_total_score + v_awarded;
      end if;

      insert into public.quiz_answers (university_id, attempt_id, question_id, selected_option_id, is_correct, marks_awarded)
      values (v_attempt.university_id, v_attempt.id, v_q.id, (v_item->>'selected_option_id')::uuid, v_is_correct, v_awarded)
      on conflict (attempt_id, question_id) do update
        set selected_option_id = excluded.selected_option_id, is_correct = excluded.is_correct, marks_awarded = excluded.marks_awarded;
    else
      insert into public.quiz_answers (university_id, attempt_id, question_id, selected_option_id, is_correct, marks_awarded)
      values (v_attempt.university_id, v_attempt.id, v_q.id, null, false, 0)
      on conflict (attempt_id, question_id) do nothing;
    end if;
  end loop;

  update public.quiz_attempts
  set submitted_at = now(), score = v_total_score, max_score = v_max_score, status = 'submitted'
  where id = v_attempt.id
  returning * into v_attempt;

  return v_attempt;
end;
$$;

create or replace function public.check_timetable_conflict(
  p_academic_year_id uuid,
  p_semester_id uuid,
  p_section text,
  p_faculty_id uuid,
  p_classroom_id uuid,
  p_day_of_week integer,
  p_start_time time,
  p_end_time time,
  p_exclude_id uuid default null
)
returns table (conflict_type text, conflict_detail text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when t.classroom_id = p_classroom_id then 'classroom'
      when t.faculty_id = p_faculty_id then 'faculty'
      else 'class_section'
    end as conflict_type,
    format('Overlaps with existing %s - %s slot', t.start_time::text, t.end_time::text) as conflict_detail
  from public.timetable t
  where t.academic_year_id = p_academic_year_id
    and private.can_access_university(t.university_id)
    and t.day_of_week = p_day_of_week
    and t.is_active = true
    and (p_exclude_id is null or t.id <> p_exclude_id)
    and (t.start_time < p_end_time and t.end_time > p_start_time)
    and (
      t.classroom_id = p_classroom_id
      or t.faculty_id = p_faculty_id
      or (t.semester_id = p_semester_id and t.section = p_section)
    );
$$;
