-- ============================================================================
-- CampusCore ERP — Migration 0016: Financial, scholarship, identity, admission hardening
-- ============================================================================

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
  v_refunded numeric(12,2);
  v_new_paid numeric(12,2);
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
  end if;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found or not private.can_access_university(v_payment.university_id) or v_payment.status <> 'verified' then
    raise exception 'Verified payment not found or inaccessible';
  end if;
  select coalesce(sum(r.amount), 0) into v_refunded
  from public.refunds r
  where r.payment_id = v_payment.id and r.status <> 'rejected';
  if p_amount <= 0 or p_amount + v_refunded > v_payment.amount then
    raise exception 'Invalid refund amount';
  end if;
  select * into v_fee from public.student_fees where id = v_payment.student_fee_id for update;
  v_new_paid := greatest(0, v_fee.paid_amount - p_amount);
  update public.student_fees
  set paid_amount = v_new_paid,
      status = case when v_new_paid >= net_payable then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end
  where id = v_fee.id;
  if p_amount + v_refunded = v_payment.amount then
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
  v_delta numeric(12,2);
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
  end if;
  if p_awarded_amount is null or p_awarded_amount < 0 then
    raise exception 'Invalid awarded amount';
  end if;
  select * into v_app from public.scholarship_applications where id = p_application_id for update;
  if not found or not private.can_access_university(v_app.university_id) then
    raise exception 'Scholarship application not found or inaccessible';
  end if;
  if v_app.status in ('approved', 'rejected') then
    raise exception 'Scholarship application has already been finalized';
  end if;
  v_delta := p_awarded_amount - coalesce(v_app.awarded_amount, 0);
  update public.scholarship_applications
  set status = 'approved', awarded_amount = p_awarded_amount, reviewed_by = v_uid, reviewed_at = now(), review_notes = p_notes
  where id = p_application_id
  returning * into v_app;
  update public.student_fees
  set scholarship_amount = scholarship_amount + v_delta,
      net_payable = greatest(0, gross_amount - (scholarship_amount + v_delta) - concession_amount)
  where id = (
    select id from public.student_fees
    where student_id = v_app.student_id
      and academic_year_id = v_app.academic_year_id
      and university_id = v_app.university_id
    order by created_at desc limit 1
  );
  return v_app;
end;
$$;

-- Public admissions must reference only catalog rows from the submitted tenant.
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
      where u.id = university_id and u.is_active = true and u.deleted_at is null
    )
    and exists (
      select 1 from public.departments d
      where d.id = department_id and d.university_id = university_id and d.deleted_at is null
    )
    and exists (
      select 1 from public.courses c
      where c.id = course_id and c.department_id = department_id and c.university_id = university_id and c.deleted_at is null
    )
    and exists (
      select 1 from public.academic_years y
      where y.id = academic_year_id and y.university_id = university_id
    )
  );

-- Audit entries may only be inserted by their own RPC or for the caller's tenant.
drop policy if exists audit_logs_insert_auth on public.audit_logs;
create policy audit_logs_insert_auth on public.audit_logs
  for insert to authenticated
  with check (
    actor_profile_id = (select auth.uid())
    and (
      (select private.is_platform_super_admin())
      or university_id = (select private.current_university_id())
    )
  );

create or replace function public.get_dashboard_finance_attendance()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'total_revenue', coalesce((
      select sum(p.amount)
      from public.payments p
      where p.status = 'verified'
        and private.can_access_university(p.university_id)
    ), 0),
    'present_count', coalesce((
      select count(*)
      from public.student_attendance a
      where a.status in ('present', 'late')
        and private.can_access_university(a.university_id)
    ), 0),
    'total_attendance', coalesce((
      select count(*)
      from public.student_attendance a
      where private.can_access_university(a.university_id)
    ), 0)
  );
$$;

grant execute on function public.get_dashboard_finance_attendance() to authenticated;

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
  v_pending numeric(12,2);
  v_new_paid numeric(12,2);
  v_new_status text;
begin
  if v_uid is null or not private.has_role(array['super_admin', 'admin', 'accountant']) then
    raise exception 'Unauthorized';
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

  select coalesce(sum(amount), 0) into v_pending
  from public.payments
  where student_fee_id = p_student_fee_id
    and status = 'pending_verification';

  if v_fee.paid_amount + v_pending + p_amount > v_fee.net_payable then
    raise exception 'Payment amount exceeds remaining fee balance';
  end if;

  v_receipt_no := 'CC-REC-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.payments (
    university_id, receipt_no, student_fee_id, student_id, installment_id, amount,
    payment_mode, reference_no, payment_date, status, collected_by, verified_by, verified_at, notes
  ) values (
    v_fee.university_id, v_receipt_no, p_student_fee_id, v_fee.student_id, p_installment_id, p_amount,
    p_payment_mode, nullif(trim(coalesce(p_reference_no, '')), ''),
    current_date, case when p_auto_verify then 'verified' else 'pending_verification' end,
    v_uid, case when p_auto_verify then v_uid else null end,
    case when p_auto_verify then now() else null end, p_notes
  ) returning * into v_payment;

  if p_auto_verify then
    v_new_paid := v_fee.paid_amount + p_amount;
    v_new_status := case when v_new_paid >= v_fee.net_payable then 'paid' when v_new_paid > 0 then 'partial' else 'unpaid' end;
    update public.student_fees set paid_amount = v_new_paid, status = v_new_status where id = p_student_fee_id;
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
        status = case when v_new_paid >= net_payable then 'paid' else 'partial' end
    where id = v_fee.id;
  end if;

  update public.payments
  set status = p_action, verified_by = v_uid, verified_at = now(),
      notes = coalesce(p_notes, notes)
  where id = p_payment_id
  returning * into v_payment;
  return v_payment;
end;
$$;
