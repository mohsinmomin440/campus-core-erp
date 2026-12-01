-- ============================================================================
-- CampusCore ERP — Migration 0006: Timetable, Library, Transport, Hostel
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Classrooms, Holidays & Timetable
-- ----------------------------------------------------------------------------
create table if not exists public.classrooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  building text not null,
  floor text,
  capacity integer not null default 60 check (capacity > 0),
  room_type text not null default 'lecture' check (room_type in ('lecture', 'lab', 'seminar', 'auditorium')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_classrooms_updated_at
  before update on public.classrooms
  for each row execute function public.set_updated_at();

create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  title text not null,
  holiday_date date not null,
  holiday_type text not null default 'academic' check (holiday_type in ('national', 'academic', 'exam', 'festival')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (academic_year_id, holiday_date, title)
);

create index if not exists holidays_year_idx on public.holidays (academic_year_id);

create trigger trg_holidays_updated_at
  before update on public.holidays
  for each row execute function public.set_updated_at();

create table if not exists public.timetable (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  section text not null default 'A',
  subject_id uuid not null references public.subjects(id) on delete cascade,
  faculty_id uuid not null references public.faculty(id) on delete cascade,
  classroom_id uuid not null references public.classrooms(id) on delete restrict,
  day_of_week integer not null check (day_of_week between 1 and 6),
  start_time time not null,
  end_time time not null,
  slot_type text not null default 'lecture' check (slot_type in ('lecture', 'lab', 'tutorial')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists timetable_semester_idx on public.timetable (semester_id);
create index if not exists timetable_faculty_idx on public.timetable (faculty_id);
create index if not exists timetable_classroom_idx on public.timetable (classroom_id);
create index if not exists timetable_day_idx on public.timetable (day_of_week);

create trigger trg_timetable_updated_at
  before update on public.timetable
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Library Management
-- ----------------------------------------------------------------------------
create table if not exists public.book_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_book_categories_updated_at
  before update on public.book_categories
  for each row execute function public.set_updated_at();

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.book_categories(id) on delete restrict,
  isbn text unique,
  title text not null,
  author text not null,
  publisher text,
  edition text,
  publication_year integer,
  total_copies integer not null default 1 check (total_copies >= 0),
  available_copies integer not null default 1 check (available_copies >= 0 and available_copies <= total_copies),
  shelf_location text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists books_category_idx on public.books (category_id);
create index if not exists books_title_idx on public.books (title);

create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

create table if not exists public.book_transactions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete restrict,
  borrower_profile_id uuid not null references public.profiles(id) on delete restrict,
  issued_by uuid references public.profiles(id) on delete set null,
  returned_to uuid references public.profiles(id) on delete set null,
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  returned_at timestamptz,
  fine_amount numeric(10,2) not null default 0 check (fine_amount >= 0),
  fine_paid boolean not null default false,
  status text not null default 'issued' check (status in ('issued', 'returned', 'overdue', 'lost')),
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_tx_book_idx on public.book_transactions (book_id);
create index if not exists book_tx_borrower_idx on public.book_transactions (borrower_profile_id);
create index if not exists book_tx_status_idx on public.book_transactions (status);

create trigger trg_book_transactions_updated_at
  before update on public.book_transactions
  for each row execute function public.set_updated_at();

create table if not exists public.book_reservations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  requester_profile_id uuid not null references public.profiles(id) on delete cascade,
  reserved_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  status text not null default 'active' check (status in ('active', 'fulfilled', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_res_book_idx on public.book_reservations (book_id);
create index if not exists book_res_requester_idx on public.book_reservations (requester_profile_id);

create trigger trg_book_reservations_updated_at
  before update on public.book_reservations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Transport Management
-- ----------------------------------------------------------------------------
create table if not exists public.transport_vehicles (
  id uuid primary key default gen_random_uuid(),
  vehicle_number text not null unique,
  vehicle_type text not null default 'bus' check (vehicle_type in ('bus', 'minibus', 'van')),
  model text,
  capacity integer not null default 40 check (capacity > 0),
  driver_name text not null,
  driver_phone text not null,
  driver_license_no text not null,
  insurance_expiry date,
  fitness_expiry date,
  document_path text,
  status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_transport_vehicles_updated_at
  before update on public.transport_vehicles
  for each row execute function public.set_updated_at();

create table if not exists public.transport_routes (
  id uuid primary key default gen_random_uuid(),
  route_code text not null unique,
  route_name text not null,
  vehicle_id uuid references public.transport_vehicles(id) on delete set null,
  semester_fee numeric(10,2) not null default 0 check (semester_fee >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transport_routes_vehicle_idx on public.transport_routes (vehicle_id);

create trigger trg_transport_routes_updated_at
  before update on public.transport_routes
  for each row execute function public.set_updated_at();

create table if not exists public.transport_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.transport_routes(id) on delete cascade,
  stop_name text not null,
  pickup_time time,
  drop_time time,
  stop_order integer not null default 1 check (stop_order >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route_id, stop_order)
);

create index if not exists transport_stops_route_idx on public.transport_stops (route_id);

create trigger trg_transport_stops_updated_at
  before update on public.transport_stops
  for each row execute function public.set_updated_at();

create table if not exists public.student_transport (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  route_id uuid not null references public.transport_routes(id) on delete restrict,
  stop_id uuid references public.transport_stops(id) on delete set null,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  fee_amount numeric(10,2) not null default 0 check (fee_amount >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid')),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  allocated_at date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, academic_year_id)
);

create index if not exists student_transport_student_idx on public.student_transport (student_id);
create index if not exists student_transport_route_idx on public.student_transport (route_id);

create trigger trg_student_transport_updated_at
  before update on public.student_transport
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Hostel Management
-- ----------------------------------------------------------------------------
create table if not exists public.hostels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  hostel_type text not null check (hostel_type in ('boys', 'girls', 'coed')),
  warden_name text not null,
  warden_phone text not null,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_hostels_updated_at
  before update on public.hostels
  for each row execute function public.set_updated_at();

create table if not exists public.hostel_blocks (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  block_name text not null,
  floors integer not null default 3 check (floors >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hostel_id, block_name)
);

create index if not exists hostel_blocks_hostel_idx on public.hostel_blocks (hostel_id);

create trigger trg_hostel_blocks_updated_at
  before update on public.hostel_blocks
  for each row execute function public.set_updated_at();

create table if not exists public.hostel_rooms (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  block_id uuid references public.hostel_blocks(id) on delete set null,
  room_number text not null,
  floor_number integer not null default 1 check (floor_number >= 0),
  room_type text not null default 'shared' check (room_type in ('single', 'shared', 'dormitory')),
  capacity integer not null default 2 check (capacity >= 1),
  occupied_count integer not null default 0 check (occupied_count >= 0 and occupied_count <= capacity),
  semester_fee numeric(10,2) not null default 0 check (semester_fee >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hostel_id, room_number)
);

create index if not exists hostel_rooms_hostel_idx on public.hostel_rooms (hostel_id);
create index if not exists hostel_rooms_block_idx on public.hostel_rooms (block_id);

create trigger trg_hostel_rooms_updated_at
  before update on public.hostel_rooms
  for each row execute function public.set_updated_at();

create table if not exists public.hostel_allocations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  hostel_id uuid not null references public.hostels(id) on delete restrict,
  room_id uuid not null references public.hostel_rooms(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  fee_amount numeric(10,2) not null default 0 check (fee_amount >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid')),
  check_in_date date not null default current_date,
  check_out_date date,
  status text not null default 'active' check (status in ('active', 'vacated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hostel_alloc_student_idx on public.hostel_allocations (student_id);
create index if not exists hostel_alloc_room_idx on public.hostel_allocations (room_id);
create index if not exists hostel_alloc_hostel_idx on public.hostel_allocations (hostel_id);

create trigger trg_hostel_allocations_updated_at
  before update on public.hostel_allocations
  for each row execute function public.set_updated_at();

create table if not exists public.hostel_visitors (
  id uuid primary key default gen_random_uuid(),
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  visitor_name text not null,
  relation text not null,
  visitor_phone text not null,
  id_proof_no text,
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hostel_visitors_hostel_idx on public.hostel_visitors (hostel_id);
create index if not exists hostel_visitors_student_idx on public.hostel_visitors (student_id);

create trigger trg_hostel_visitors_updated_at
  before update on public.hostel_visitors
  for each row execute function public.set_updated_at();
