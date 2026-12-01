import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  Library,
  Megaphone,
  Users,
  UsersRound,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { formatCurrency, formatDate, formatTime } from '@/utils/formatters';

function QuickLinks({ links }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {links.map((l) => {
        const Icon = l.icon;
        return (
          <Link
            key={l.to}
            to={l.to}
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-blue-500 hover:bg-blue-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{l.label}</p>
              <p className="truncate text-[11px] text-slate-500">{l.sub}</p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function HodDashboard() {
  const { departmentIds, roleEntities } = useAuth();
  const deptId = departmentIds[0] || roleEntities.faculty?.department_id;
  const [stats, setStats] = useState({ students: 0, faculty: 0, subjects: 0, pendingLeaves: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!deptId) {
        setLoading(false);
        return;
      }
      const [stu, fac, sub, leaves] = await Promise.all([
        supabase.from('students').select('id', { count: 'exact', head: true }).eq('department_id', deptId),
        supabase.from('faculty').select('id', { count: 'exact', head: true }).eq('department_id', deptId),
        supabase.from('subjects').select('id', { count: 'exact', head: true }).eq('department_id', deptId),
        supabase
          .from('leave_applications')
          .select('id', { count: 'exact', head: true })
          .eq('department_id', deptId)
          .eq('status', 'pending'),
      ]);
      setStats({
        students: stu.count || 0,
        faculty: fac.count || 0,
        subjects: sub.count || 0,
        pendingLeaves: leaves.count || 0,
      });
      setLoading(false);
    }
    load();
  }, [deptId]);

  if (loading) return <LoadingSpinner label="Loading HOD workspace..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Department HOD Dashboard"
        description={`${roleEntities.faculty?.department?.name || 'Department'} • Academic supervision & resource management`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Department Students" value={stats.students} icon={GraduationCap} tone="blue" />
        <StatCard title="Department Faculty" value={stats.faculty} icon={Users} tone="indigo" />
        <StatCard title="Subjects Offered" value={stats.subjects} icon={BookOpen} tone="cyan" />
        <StatCard title="Pending Leaves" value={stats.pendingLeaves} icon={ClipboardCheck} tone="amber" />
      </div>
      <QuickLinks
        links={[
          { to: '/courses', label: 'Subject Allocations', sub: 'Assign faculty & classes', icon: BookOpen },
          { to: '/faculty-attendance', label: 'Leave Approvals', sub: 'Review faculty requests', icon: ClipboardCheck },
          { to: '/timetable', label: 'Dept Timetable', sub: 'Schedule & conflict check', icon: CalendarClock },
          { to: '/results', label: 'Review Results', sub: 'Department performance', icon: Award },
        ]}
      />
    </div>
  );
}

export function FacultyDashboard() {
  const { roleEntities } = useAuth();
  const facultyId = roleEntities.faculty?.id;
  const [allocations, setAllocations] = useState([]);
  const [todayClasses, setTodayClasses] = useState([]);
  const [pendingSubs, setPendingSubs] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!facultyId) {
        setLoading(false);
        return;
      }
      const todayDow = new Date().getDay() || 7;
      const [allocRes, ttRes, subRes] = await Promise.all([
        supabase
          .from('subject_allocations')
          .select('id, section, subject:subjects(code, name), course:courses(code), semester:semesters(name)')
          .eq('faculty_id', facultyId)
          .eq('is_active', true),
        supabase
          .from('timetable')
          .select('id, start_time, end_time, section, subject:subjects(name), classroom:classrooms(room_code)')
          .eq('faculty_id', facultyId)
          .eq('day_of_week', todayDow)
          .order('start_time'),
        supabase
          .from('assignment_submissions')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'submitted'),
      ]);
      setAllocations(allocRes.data || []);
      setTodayClasses(ttRes.data || []);
      setPendingSubs(subRes.count || 0);
      setLoading(false);
    }
    load();
  }, [facultyId]);

  if (loading) return <LoadingSpinner label="Loading faculty workspace..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Teaching Workspace"
        description={`${roleEntities.faculty?.designation || 'Faculty'} • Classes, attendance, marks, LMS & assessments`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Assigned Subjects" value={allocations.length} icon={BookOpen} tone="blue" />
        <StatCard title="Classes Today" value={todayClasses.length} icon={CalendarClock} tone="cyan" />
        <StatCard title="Pending Evaluations" value={pendingSubs} icon={FileText} tone="amber" />
        <StatCard
          title="Weekly Workload"
          value={`${roleEntities.faculty?.weekly_workload_hours || 18} hrs`}
          icon={ClipboardCheck}
          tone="emerald"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold">Today&apos;s Teaching Schedule</h2>
          {todayClasses.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No classes scheduled for today.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {todayClasses.map((slot) => (
                <div key={slot.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{slot.subject?.name}</p>
                    <p className="text-slate-500">
                      Room {slot.classroom?.room_code} • Section {slot.section}
                    </p>
                  </div>
                  <span className="font-medium text-blue-700 dark:text-blue-400">
                    {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold">Assigned Subjects & Classes</h2>
          {allocations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No subjects allocated yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {allocations.map((a) => (
                <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {a.subject?.code} — {a.subject?.name}
                    </p>
                    <p className="text-slate-500">
                      {a.course?.code} • {a.semester?.name} • Sec {a.section}
                    </p>
                  </div>
                  <Link to="/attendance" className="font-medium text-blue-700 hover:underline dark:text-blue-400">
                    Mark Attendance
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AccountantDashboard() {
  const [summary, setSummary] = useState({ verified: 0, pending: 0, pendingVerifyCount: 0, refunds: 0 });
  const [recentPayments, setRecentPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [feesRes, payRes, refRes] = await Promise.all([
        supabase.from('student_fees').select('net_payable, paid_amount'),
        supabase
          .from('payments')
          .select('id, receipt_no, amount, payment_mode, status, payment_date, student:students(student_code)')
          .order('created_at', { ascending: false })
          .limit(8),
        supabase.from('refunds').select('amount'),
      ]);

      const pending = (feesRes.data || []).reduce(
        (acc, f) => acc + Math.max(0, Number(f.net_payable || 0) - Number(f.paid_amount || 0)),
        0
      );
      const verified = (feesRes.data || []).reduce((acc, f) => acc + Number(f.paid_amount || 0), 0);
      const pendingVerifyCount = (payRes.data || []).filter((p) => p.status === 'pending_verification').length;
      const refunds = (refRes.data || []).reduce((acc, r) => acc + Number(r.amount || 0), 0);

      setSummary({ verified, pending, pendingVerifyCount, refunds });
      setRecentPayments(payRes.data || []);
      setLoading(false);
    }
    load();
  }, []);

  if (loading) return <LoadingSpinner label="Loading accounts & finance overview..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts & Finance Dashboard"
        description="Manual payment verification (Cash, UPI, Bank Transfer), fee ledgers, receipts & refunds"
        actions={
          <Link
            to="/fees"
            className="rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            Open Fee Collection
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Collected Fees" value={formatCurrency(summary.verified)} icon={CreditCard} tone="emerald" />
        <StatCard title="Pending Receivables" value={formatCurrency(summary.pending)} icon={CreditCard} tone="amber" />
        <StatCard title="Awaiting Verification" value={summary.pendingVerifyCount} icon={ClipboardCheck} tone="blue" />
        <StatCard title="Total Refunds" value={formatCurrency(summary.refunds)} icon={CreditCard} tone="rose" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold">Recent Payment Transactions</h2>
        {recentPayments.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No payments recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentPayments.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {p.receipt_no} • {p.student?.student_code}
                  </p>
                  <p className="text-slate-500">
                    {String(p.payment_mode).toUpperCase()} • {formatDate(p.payment_date)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{formatCurrency(p.amount)}</span>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function LibrarianDashboard() {
  const [stats, setStats] = useState({ titles: 0, issued: 0, overdue: 0, reservations: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [books, issued, overdue, resv] = await Promise.all([
        supabase.from('books').select('id', { count: 'exact', head: true }).is('deleted_at', null),
        supabase.from('book_transactions').select('id', { count: 'exact', head: true }).eq('status', 'issued'),
        supabase
          .from('book_transactions')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'issued')
          .lt('due_at', new Date().toISOString()),
        supabase.from('book_reservations').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      ]);
      setStats({
        titles: books.count || 0,
        issued: issued.count || 0,
        overdue: overdue.count || 0,
        reservations: resv.count || 0,
      });
      setLoading(false);
    }
    load();
  }, []);

  if (loading) return <LoadingSpinner label="Loading library dashboard..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Librarian Operations Dashboard"
        description="Book catalog, circulation issue/return, reservations & overdue fine ledger"
        actions={
          <Link
            to="/library"
            className="rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            Manage Library
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Book Titles" value={stats.titles} icon={Library} tone="blue" />
        <StatCard title="Currently Issued" value={stats.issued} icon={BookOpen} tone="indigo" />
        <StatCard title="Overdue Books" value={stats.overdue} icon={ClipboardCheck} tone="rose" />
        <StatCard title="Active Reservations" value={stats.reservations} icon={CalendarClock} tone="amber" />
      </div>
    </div>
  );
}

export function StudentDashboard() {
  const { profile, roleEntities } = useAuth();
  const student = roleEntities.student;
  const [stats, setStats] = useState({ attendancePct: 0, pendingFee: 0, assignmentsDue: 0, latestGpa: '—' });
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!student?.id) {
        setLoading(false);
        return;
      }
      const [attRes, feeRes, assignRes, resRes, noticeRes] = await Promise.all([
        supabase.from('student_attendance').select('status').eq('student_id', student.id),
        supabase.from('student_fees').select('net_payable, paid_amount').eq('student_id', student.id),
        supabase
          .from('assignments')
          .select('id', { count: 'exact', head: true })
          .eq('semester_id', student.current_semester_id)
          .gte('due_at', new Date().toISOString()),
        supabase
          .from('results')
          .select('cgpa, sgpa')
          .eq('student_id', student.id)
          .eq('is_published', true)
          .order('published_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('notices').select('id, title, category, publish_at').order('publish_at', { ascending: false }).limit(5),
      ]);

      const attRows = attRes.data || [];
      const present = attRows.filter((a) => a.status === 'present' || a.status === 'late').length;
      const attendancePct = attRows.length ? Math.round((present / attRows.length) * 100) : 0;
      const pendingFee = (feeRes.data || []).reduce(
        (acc, f) => acc + Math.max(0, Number(f.net_payable || 0) - Number(f.paid_amount || 0)),
        0
      );

      setStats({
        attendancePct,
        pendingFee,
        assignmentsDue: assignRes.count || 0,
        latestGpa: resRes.data ? `${resRes.data.cgpa} CGPA` : '—',
      });
      setNotices(noticeRes.data || []);
      setLoading(false);
    }
    load();
  }, [student?.id, student?.current_semester_id]);

  if (loading) return <LoadingSpinner label="Loading student portal..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${profile?.full_name || 'Student'}`}
        description={
          student
            ? `${student.student_code} • ${student.course?.name || ''} • ${student.semester?.name || ''}`
            : 'Student academic & campus portal'
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Attendance" value={`${stats.attendancePct}%`} icon={ClipboardCheck} tone="emerald" />
        <StatCard title="Fee Due" value={formatCurrency(stats.pendingFee)} icon={CreditCard} tone="amber" />
        <StatCard title="Upcoming Assignments" value={stats.assignmentsDue} icon={FileText} tone="blue" />
        <StatCard title="Academic Standing" value={stats.latestGpa} icon={Award} tone="indigo" />
      </div>
      <QuickLinks
        links={[
          { to: '/attendance', label: 'My Attendance & QR Scan', sub: 'Scan class QR or view history', icon: ClipboardCheck },
          { to: '/lms', label: 'Study Materials', sub: 'PDFs, PPTs & video links', icon: BookOpen },
          { to: '/assignments', label: 'Assignments & Quizzes', sub: 'Submit work & attempt tests', icon: FileText },
          { to: '/fees', label: 'Fees & Receipts', sub: 'View ledger & download PDFs', icon: CreditCard },
        ]}
      />
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Latest College Notices</h2>
          <Megaphone className="h-4 w-4 text-slate-400" />
        </div>
        {notices.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">No active notices right now.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notices.map((n) => (
              <div key={n.id} className="flex items-center justify-between py-2.5 text-xs">
                <span className="font-medium">{n.title}</span>
                <span className="text-slate-400">{formatDate(n.publish_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ParentDashboard() {
  const { roleEntities } = useAuth();
  const parentId = roleEntities.parent?.id;
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!parentId) {
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from('parent_students')
        .select(
          'id, relationship, is_verified, student:students(id, student_code, roll_number, status, profile:profiles(full_name), course:courses(name, code), semester:semesters(name))'
        )
        .eq('parent_id', parentId)
        .eq('is_verified', true);
      setChildren(data || []);
      setLoading(false);
    }
    load();
  }, [parentId]);

  if (loading) return <LoadingSpinner label="Loading linked student records..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parent Portal Overview"
        description="Verified academic progress, attendance, examination results & fee visibility for your linked students"
        actions={
          <Link
            to="/parent-portal"
            className="rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            Open Detailed Parent View
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Verified Linked Students" value={children.length} icon={UsersRound} tone="blue" />
        <StatCard title="Access Mode" value="Read-Only" subtitle="Row-level isolated to linked wards" icon={Award} tone="emerald" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {children.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            No verified linked students found. Contact the College Admin Office to verify parent-student linkage.
          </div>
        ) : (
          children.map((link) => (
            <div
              key={link.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {link.student?.profile?.full_name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {link.student?.student_code} • {link.student?.course?.code} ({link.student?.semester?.name})
                  </p>
                </div>
                <StatusBadge status={link.student?.status} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <Link to="/parent-portal" className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium hover:bg-slate-200 dark:bg-slate-800">
                  Attendance & Results
                </Link>
                <Link to="/fees" className="rounded-lg bg-slate-100 px-3 py-1.5 font-medium hover:bg-slate-200 dark:bg-slate-800">
                  Fee Status
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
