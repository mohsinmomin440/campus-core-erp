import { useEffect, useMemo, useState, memo } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  Megaphone,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { formatCurrency, formatDate, formatTime } from '@/utils/formatters';

// Memoized QuickLinks for performance
const QuickLinkItem = memo(function QuickLinkItem({ l }) {
  return (
    <Link
      to={l.to}
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-blue-500 hover:bg-blue-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
        <l.icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{l.label}</p>
        <p className="truncate text-[11px] text-slate-500">{l.sub}</p>
      </div>
    </Link>
  );
});

function QuickLinks({ links }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {links.map((l) => (
        <QuickLinkItem key={l.to} l={l} />
      ))}
    </div>
  );
}

// Memoize stat card configurations
const useDashboardConfigs = () => {
  return useMemo(() => ({
    hod: {
      statCards: (stats) => [
        { title: 'Department Students', value: stats.students, icon: GraduationCap, tone: 'blue' },
        { title: 'Department Faculty', value: stats.faculty, icon: Users, tone: 'indigo' },
        { title: 'Subjects Offered', value: stats.subjects, icon: BookOpen, tone: 'cyan' },
        { title: 'Pending Leaves', value: stats.pendingLeaves, icon: ClipboardCheck, tone: 'amber' },
      ],
      quickLinks: (deptId) => deptId
        ? [
            { to: '/courses', label: 'Subject Allocations', sub: 'Assign faculty & classes', icon: BookOpen },
            { to: '/faculty-attendance', label: 'Leave Approvals', sub: 'Review faculty requests', icon: ClipboardCheck },
            { to: '/timetable', label: 'Dept Timetable', sub: 'Schedule & conflict check', icon: CalendarClock },
            { to: '/results', label: 'Review Results', sub: 'Department performance', icon: Award },
          ]
        : [],
    },
    faculty: {
      statCards: (allocations, todayClasses, pendingSubs, faculty) => [
        { title: 'Assigned Subjects', value: allocations.length, icon: BookOpen, tone: 'blue' },
        { title: 'Classes Today', value: todayClasses.length, icon: CalendarClock, tone: 'cyan' },
        { title: 'Pending Evaluations', value: pendingSubs, icon: FileText, tone: 'amber' },
        {
          title: 'Weekly Workload',
          value: `${faculty?.weekly_workload_hours || 18} hrs`,
          icon: ClipboardCheck,
          tone: 'emerald',
        },
      ],
    },
  }), []);
};

export function HodDashboard() {
  const { departmentIds, roleEntities } = useAuth();
  const deptId = departmentIds[0] || roleEntities.faculty?.department_id;
  const [stats, setStats] = useState({ students: 0, faculty: 0, subjects: 0, pendingLeaves: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!deptId) {
        setLoading(false);
        return;
      }
      try {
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

        if (cancelled) return;
        setStats({
          students: stu.count || 0,
          faculty: fac.count || 0,
          subjects: sub.count || 0,
          pendingLeaves: leaves.count || 0,
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [deptId]);

  if (loading) return <LoadingSpinner label="Loading HOD workspace..." />;

  const config = useDashboardConfigs().hod;
  const statCards = useMemo(() => config.statCards(stats), [config, stats]);
  const quickLinks = useMemo(() => config.quickLinks(deptId), [config, deptId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Department HOD Dashboard"
        description={`${roleEntities.faculty?.department?.name || 'Department'} • Academic supervision & resource management`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card, i) => (
          <StatCard key={i} {...card} />
        ))}
      </div>
      <QuickLinks links={quickLinks} />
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

export function StudentDashboard() {
  const { profile, roleEntities } = useAuth();
  const student = roleEntities.student;
  const [stats, setStats] = useState({ attendancePct: 0, pendingFee: 0, latestGpa: '—' });
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      if (!student?.id) {
        setLoading(false);
        return;
      }
      const [attRes, feeRes, resRes, noticeRes] = await Promise.all([
        supabase.from('student_attendance').select('status').eq('student_id', student.id),
        supabase.from('student_fees').select('net_payable, paid_amount').eq('student_id', student.id),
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Attendance" value={`${stats.attendancePct}%`} icon={ClipboardCheck} tone="emerald" />
        <StatCard title="Fee Due" value={formatCurrency(stats.pendingFee)} icon={CreditCard} tone="amber" />
        <StatCard title="Academic Standing" value={stats.latestGpa} icon={Award} tone="indigo" />
      </div>
      <QuickLinks
        links={[
          { to: '/attendance', label: 'My Attendance & QR Scan', sub: 'Scan class QR or view history', icon: ClipboardCheck },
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

