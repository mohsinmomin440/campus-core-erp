-- ============================================================================
-- CampusCore ERP — Migration 0004: Fees, Installments, Payments, Refunds, Scholarships
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fee Structures (Course-Wise & Semester-Wise)
-- ----------------------------------------------------------------------------
create table if not exists public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  admission_fee numeric(12,2) not null default 0 check (admission_fee >= 0),
  tuition_fee numeric(12,2) not null default 0 check (tuition_fee >= 0),
  examination_fee numeric(12,2) not null default 0 check (examination_fee >= 0),
  library_fee numeric(12,2) not null default 0 check (library_fee >= 0),
  transport_fee numeric(12,2) not null default 0 check (transport_fee >= 0),
  hostel_fee numeric(12,2) not null default 0 check (hostel_fee >= 0),
  misc_fee numeric(12,2) not null default 0 check (misc_fee >= 0),
  total_fee numeric(12,2) generated always as (
    admission_fee + tuition_fee + examination_fee + library_fee + transport_fee + hostel_fee + misc_fee
  ) stored,
  due_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, semester_id, academic_year_id)
);

create index if not exists fee_structures_course_idx on public.fee_structures (course_id);
create index if not exists fee_structures_semester_idx on public.fee_structures (semester_id);
create index if not exists fee_structures_year_idx on public.fee_structures (academic_year_id);

create trigger trg_fee_structures_updated_at
  before update on public.fee_structures
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Student Fee Ledgers
-- ----------------------------------------------------------------------------
create table if not exists public.student_fees (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  fee_structure_id uuid references public.fee_structures(id) on delete set null,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  gross_amount numeric(12,2) not null default 0 check (gross_amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  scholarship_amount numeric(12,2) not null default 0 check (scholarship_amount >= 0),
  late_fine_amount numeric(12,2) not null default 0 check (late_fine_amount >= 0),
  net_payable numeric(12,2) generated always as (
    greatest(0, gross_amount - discount_amount - scholarship_amount + late_fine_amount)
  ) stored,
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_date date,
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid', 'overdue')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id, academic_year_id)
);

create index if not exists student_fees_student_idx on public.student_fees (student_id);
create index if not exists student_fees_status_idx on public.student_fees (status);
create index if not exists student_fees_semester_idx on public.student_fees (semester_id);

create trigger trg_student_fees_updated_at
  before update on public.student_fees
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Fee Installments
-- ----------------------------------------------------------------------------
create table if not exists public.fee_installments (
  id uuid primary key default gen_random_uuid(),
  student_fee_id uuid not null references public.student_fees(id) on delete cascade,
  installment_no integer not null check (installment_no >= 1),
  due_date date not null,
  amount_due numeric(12,2) not null check (amount_due > 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid', 'overdue')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_fee_id, installment_no)
);

create index if not exists fee_installments_fee_idx on public.fee_installments (student_fee_id);

create trigger trg_fee_installments_updated_at
  before update on public.fee_installments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Payments (Manual verification: Cash, UPI, Bank Transfer)
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  student_fee_id uuid not null references public.student_fees(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  installment_id uuid references public.fee_installments(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  payment_mode text not null check (payment_mode in ('cash', 'upi', 'bank_transfer')),
  reference_no text,
  payment_date date not null default current_date,
  status text not null default 'pending_verification' check (
    status in ('pending_verification', 'verified', 'rejected', 'refunded')
  ),
  collected_by uuid references public.profiles(id) on delete set null,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  receipt_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_student_fee_idx on public.payments (student_fee_id);
create index if not exists payments_student_idx on public.payments (student_id);
create index if not exists payments_status_idx on public.payments (status);
create index if not exists payments_date_idx on public.payments (payment_date desc);

create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Refunds
-- ----------------------------------------------------------------------------
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  student_fee_id uuid not null references public.student_fees(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null,
  refund_mode text not null check (refund_mode in ('cash', 'upi', 'bank_transfer')),
  reference_no text,
  status text not null default 'processed' check (status in ('requested', 'approved', 'processed', 'rejected')),
  processed_by uuid references public.profiles(id) on delete set null,
  processed_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists refunds_payment_idx on public.refunds (payment_id);
create index if not exists refunds_student_idx on public.refunds (student_id);

create trigger trg_refunds_updated_at
  before update on public.refunds
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Scholarships & Applications
-- ----------------------------------------------------------------------------
create table if not exists public.scholarships (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('merit', 'need_based', 'sports', 'minority', 'government', 'institutional')),
  description text,
  amount_type text not null default 'fixed' check (amount_type in ('fixed', 'percentage')),
  amount_value numeric(12,2) not null check (amount_value > 0),
  min_percentage numeric(5,2) default 0 check (min_percentage between 0 and 100),
  max_family_income numeric(12,2),
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scholarships_year_idx on public.scholarships (academic_year_id);

create trigger trg_scholarships_updated_at
  before update on public.scholarships
  for each row execute function public.set_updated_at();

create table if not exists public.scholarship_applications (
  id uuid primary key default gen_random_uuid(),
  scholarship_id uuid not null references public.scholarships(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  statement text,
  supporting_doc_path text,
  status text not null default 'applied' check (status in ('applied', 'verified', 'approved', 'rejected')),
  awarded_amount numeric(12,2) not null default 0 check (awarded_amount >= 0),
  verified_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scholarship_id, student_id, academic_year_id)
);

create index if not exists scholarship_apps_scholarship_idx on public.scholarship_applications (scholarship_id);
create index if not exists scholarship_apps_student_idx on public.scholarship_applications (student_id);
create index if not exists scholarship_apps_status_idx on public.scholarship_applications (status);

create trigger trg_scholarship_applications_updated_at
  before update on public.scholarship_applications
  for each row execute function public.set_updated_at();
