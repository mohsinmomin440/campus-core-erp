import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  Users,
  GraduationCap,
  Building2,
  BookOpen,
  FilePlus2,
  IndianRupee,
  AlertCircle,
  ClipboardCheck,
  Award,
  Activity,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useSettings } from '@/contexts/SettingsContext';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/common/PageHeader';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { formatCurrency, formatDate } from '@/utils/formatters';

const CHART_COLORS = ['#1e3a8a', '#0284c7', '#10b981', '#f59e0b', '#6366f1', '#ec4899'];

export function AdminDashboard({ isSuperAdmin = false }) {
  const { currentAcademicYear } = useSettings();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState({
    students: 0,
    faculty: 0,
    departments: 0,
    courses: 0,
    admissions: 0,
    totalRevenue: 0,
    pendingFees: 0,
    attendanceRate: 0,
    examCount: 0,
    publishedResults: 0,
  });
  const [recentAdmissions, setRecentAdmissions] = useState([]);
  const [recentActivities, setRecentActivities] = useState([]);
  const [departmentChart, setDepartmentChart] = useState([]);
  const [financeChart, setFinanceChart] = useState([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [
        stuCount,
        facCount,
        deptRes,
        courseCount,
        admCount,
        admRecent,
        feesRes,
        paymentsRes,
        attRes,
        aggregateRes,
        examRes,
        resultsCount,
        noticesRes,
        auditRes,
      ] = await Promise.all([
        supabase.from('students').select('id, department_id', { count: 'exact' }).is('deleted_at', null),
        supabase.from('faculty').select('id, department_id', { count: 'exact' }).is('deleted_at', null),
        supabase.from('departments').select('id, code, name').is('deleted_at', null),
        supabase.from('courses').select('id', { count: 'exact', head: true }).is('deleted_at', null),
        supabase.from('admissions').select('id', { count: 'exact', head: true }),
        supabase
          .from('admissions')
          .select('id, application_no, full_name, status, created_at, course:courses(code, name)')
          .order('created_at', { ascending: false })
          .limit(6),
        supabase.from('student_fees').select('net_payable, paid_amount, status'),
        supabase
          .from('payments')
          .select('amount, payment_mode, payment_date, status')
          .eq('status', 'verified')
          .order('payment_date', { ascending: false })
          .limit(1000),
        supabase
          .from('student_attendance')
          .select('status')
          .order('attendance_date', { ascending: false })
          .limit(1000),
        supabase.rpc('get_dashboard_finance_attendance'),
        supabase.from('examinations').select('id, is_published', { count: 'exact' }),
        supabase.from('results').select('id', { count: 'exact', head: true }).eq('is_published', true),
        supabase
          .from('notices')
          .select('id, title, category, created_at')
          .order('created_at', { ascending: false })
          .limit(5),
        isSuperAdmin
          ? supabase
              .from('audit_logs')
              .select('id, action, table_name, actor_role, created_at')
              .order('created_at', { ascending: false })
              .limit(6)
          : Promise.resolve({ data: [] }),
      ]);

      const feeRows = feesRes.data || [];
      const aggregate = aggregateRes.data || {};
      const totalRevenue = Number(aggregate.total_revenue || (paymentsRes.data || []).reduce((acc, p) => acc + Number(p.amount || 0), 0));
      const pendingFees = feeRows.reduce(
        (acc, f) => acc + Math.max(0, Number(f.net_payable || 0) - Number(f.paid_amount || 0)),
        0
      );

      const attRows = attRes.data || [];
      const presentCount = aggregate.present_count == null
        ? attRows.filter((a) => a.status === 'present' || a.status === 'late').length
        : Number(aggregate.present_count);
      const totalAttendance = aggregate.total_attendance == null ? attRows.length : Number(aggregate.total_attendance);
      const attendanceRate = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 0;

      setMetrics({
        students: stuCount.count || 0,
        faculty: facCount.count || 0,
        departments: (deptRes.data || []).length,
        courses: courseCount.count || 0,
        admissions: admCount.count || 0,
        totalRevenue,
        pendingFees,
        attendanceRate,
        examCount: examRes.count || 0,
        publishedResults: resultsCount.count || 0,
      });

      setRecentAdmissions(admRecent.data || []);

      // Department-wise Analytics
      const stuData = stuCount.data || [];
      const facData = facCount.data || [];
      setDepartmentChart(
        (deptRes.data || []).map((dept) => ({
          name: dept.code,
          students: stuData.filter((s) => s.department_id === dept.id).length,
          faculty: facData.filter((f) => f.department_id === dept.id).length,
        }))
      );

      // Finance Breakdown by Payment Mode
      const byMode = { cash: 0, upi: 0, bank_transfer: 0 };
      (paymentsRes.data || []).forEach((p) => {
        byMode[p.payment_mode] = (byMode[p.payment_mode] || 0) + Number(p.amount || 0);
      });
      setFinanceChart([
        { name: 'Cash', value: byMode.cash },
        { name: 'UPI', value: byMode.upi },
        { name: 'Bank Transfer', value: byMode.bank_transfer },
      ].filter((i) => i.value > 0));

      // Recent Activities
      const activityItems =
        isSuperAdmin && auditRes.data?.length
          ? auditRes.data.map((a) => ({
              id: a.id,
              title: `${a.action} on ${a.table_name}`,
              subtitle: `Role: ${a.actor_role || 'system'}`,
              time: a.created_at,
            }))
          : (noticesRes.data || []).map((n) => ({
              id: n.id,
              title: n.title,
              subtitle: `Notice • ${n.category}`,
              time: n.created_at,
            }));
      setRecentActivities(activityItems);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) return <LoadingSpinner label="Loading institutional telemetry..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isSuperAdmin ? 'Super Admin Executive Console' : 'Institution Admin Dashboard'}
        description={`Academic Year ${currentAcademicYear?.name || 'Current'} • Real-time campus KPIs, finance & academic overview`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admissions"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Review Admissions
            </Link>
            <Link
              to="/reports"
              className="rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
            >
              Reports & Analytics
            </Link>
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Students"
          value={metrics.students}
          subtitle={`${metrics.courses} active courses`}
          icon={GraduationCap}
          tone="blue"
        />
        <StatCard
          title="Total Faculty"
          value={metrics.faculty}
          subtitle={`Across ${metrics.departments} departments`}
          icon={Users}
          tone="indigo"
        />
        <StatCard
          title="Verified Revenue"
          value={formatCurrency(metrics.totalRevenue)}
          subtitle="Cash, UPI & bank verified"
          icon={IndianRupee}
          tone="emerald"
        />
        <StatCard
          title="Pending Fees"
          value={formatCurrency(metrics.pendingFees)}
          subtitle="Outstanding student balances"
          icon={AlertCircle}
          tone="amber"
        />
      </div>

      {/* Secondary Academic & Operations KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Admissions"
          value={metrics.admissions}
          subtitle="All submitted & converted"
          icon={FilePlus2}
          tone="cyan"
        />
        <StatCard
          title="Departments"
          value={metrics.departments}
          subtitle={`${metrics.courses} degree programs`}
          icon={Building2}
          tone="blue"
        />
        <StatCard
          title="Attendance Overview"
          value={`${metrics.attendanceRate}%`}
          subtitle="Recent class presence rate"
          icon={ClipboardCheck}
          tone="emerald"
        />
        <StatCard
          title="Examinations"
          value={metrics.examCount}
          subtitle={`${metrics.publishedResults} published results`}
          icon={Award}
          tone="indigo"
        />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Department-Wise Student & Faculty Distribution
              </h2>
              <p className="text-xs text-slate-500">Live headcount across academic departments</p>
            </div>
            <BookOpen className="h-4 w-4 text-slate-400" />
          </div>
          <div className="h-72 w-full">
            {departmentChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No department statistics available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={departmentChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="students" name="Students" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="faculty" name="Faculty" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Fee Collection by Mode
              </h2>
              <p className="text-xs text-slate-500">Verified manual payment channels</p>
            </div>
            <IndianRupee className="h-4 w-4 text-slate-400" />
          </div>
          <div className="h-72 w-full">
            {financeChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No verified payments recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={financeChart}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {financeChart.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatCurrency(val)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Admissions & Activity Feed */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Admission Applications
            </h2>
            <Link to="/admissions" className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400">
              View All
            </Link>
          </div>
          {recentAdmissions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No admissions submitted yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentAdmissions.map((adm) => (
                <div key={adm.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {adm.full_name}
                    </p>
                    <p className="text-slate-500">
                      {adm.application_no} • {adm.course?.code || 'Program'} • {formatDate(adm.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={adm.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Campus Activity
            </h2>
            <Activity className="h-4 w-4 text-slate-400" />
          </div>
          {recentActivities.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No recent activities logged.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentActivities.map((act) => (
                <div key={act.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {act.title}
                    </p>
                    <p className="text-slate-500">{act.subtitle}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatDate(act.time)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
