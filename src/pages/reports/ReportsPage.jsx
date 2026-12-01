import { useCallback, useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { BarChart3, Download, FileSpreadsheet, Filter } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHeader } from '@/components/common/PageHeader';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatCurrency, formatDate } from '@/utils/formatters';

const REPORT_CATALOG = [
  { id: 'students', label: 'Student Enrollment Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'faculty', label: 'Faculty Workload & Directory Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'attendance', label: 'Student Attendance Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'examinations', label: 'Examination & Results Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'financial', label: 'Financial Collections & Fee Ledger Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT] },
  { id: 'departments', label: 'Department Summary Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'admissions', label: 'Admissions Pipeline Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'placements', label: 'Placement & Applications Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
  { id: 'library', label: 'Library Circulation & Fines Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.LIBRARIAN] },
  { id: 'transport', label: 'Transport Allocations Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT] },
  { id: 'hostel', label: 'Hostel Occupancy & Fees Report', roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT] },
];

export function ReportsPage() {
  const { roles } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const availableReports = REPORT_CATALOG.filter((r) => r.roles.some((role) => roles.includes(role)));
  const [reportId, setReportId] = useState(availableReports[0]?.id || 'students');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(false);

  const runReport = useCallback(async () => {
    setLoading(true);
    try {
      let cols = [];
      let formattedRows = [];
      let chart = [];

      const applyDateFilter = (q, col = 'created_at') => {
        let next = q;
        if (fromDate) next = next.gte(col, fromDate);
        if (toDate) next = next.lte(col, `${toDate}T23:59:59`);
        return next;
      };

      if (reportId === 'students') {
        const { data, error } = await applyDateFilter(
          supabase.from('students').select('student_code, section, status, admission_date, profile:profiles(full_name), course:courses(code), department:departments(code)').is('deleted_at', null),
          'admission_date'
        );
        if (error) throw error;
        cols = ['Student ID', 'Name', 'Department', 'Course', 'Section', 'Status'];
        formattedRows = (data || []).map((r) => [r.student_code, r.profile?.full_name || '—', r.department?.code || '—', r.course?.code || '—', r.section, r.status]);
        const byDept = {};
        (data || []).forEach((r) => { byDept[r.department?.code || 'NA'] = (byDept[r.department?.code || 'NA'] || 0) + 1; });
        chart = Object.entries(byDept).map(([label, value]) => ({ label, value }));
      } else if (reportId === 'faculty') {
        const { data, error } = await supabase.from('faculty').select('employee_code, designation, weekly_workload_hours, employment_status, profile:profiles(full_name), department:departments!faculty_department_id_fkey(code)').is('deleted_at', null);
        if (error) throw error;
        cols = ['Emp ID', 'Faculty Name', 'Department', 'Designation', 'Workload Hrs', 'Status'];
        formattedRows = (data || []).map((r) => [r.employee_code, r.profile?.full_name || '—', r.department?.code || '—', r.designation, r.weekly_workload_hours, r.employment_status]);
        chart = (data || []).slice(0, 10).map((r) => ({ label: r.employee_code, value: r.weekly_workload_hours }));
      } else if (reportId === 'attendance') {
        const { data, error } = await applyDateFilter(
          supabase.from('student_attendance').select('attendance_date, status, student:students(student_code), subject:subjects(code)').limit(500),
          'attendance_date'
        );
        if (error) throw error;
        cols = ['Date', 'Student ID', 'Subject', 'Status'];
        formattedRows = (data || []).map((r) => [formatDate(r.attendance_date), r.student?.student_code || '—', r.subject?.code || '—', r.status.toUpperCase()]);
        const counts = { present: 0, late: 0, absent: 0 };
        (data || []).forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
        chart = Object.entries(counts).map(([label, value]) => ({ label, value }));
      } else if (reportId === 'examinations') {
        const { data, error } = await supabase.from('results').select('percentage, sgpa, cgpa, grade, status, student:students(student_code, profile:profiles(full_name)), examination:examinations(name)');
        if (error) throw error;
        cols = ['Exam', 'Student ID', 'Name', 'Percentage', 'SGPA', 'Grade', 'Status'];
        formattedRows = (data || []).map((r) => [r.examination?.name || '—', r.student?.student_code || '—', r.student?.profile?.full_name || '—', `${r.percentage}%`, r.sgpa, r.grade, r.status]);
        const counts = { pass: 0, atkt: 0, fail: 0 };
        (data || []).forEach((r) => { if (r.status in counts) counts[r.status] += 1; });
        chart = Object.entries(counts).map(([label, value]) => ({ label, value }));
      } else if (reportId === 'financial') {
        const { data, error } = await applyDateFilter(
          supabase.from('payments').select('receipt_no, amount, payment_mode, payment_date, status, student:students(student_code, profile:profiles(full_name))'),
          'payment_date'
        );
        if (error) throw error;
        cols = ['Receipt No', 'Date', 'Student ID', 'Name', 'Mode', 'Amount', 'Status'];
        formattedRows = (data || []).map((r) => [r.receipt_no, formatDate(r.payment_date), r.student?.student_code || '—', r.student?.profile?.full_name || '—', r.payment_mode.toUpperCase(), formatCurrency(r.amount), r.status]);
        const modes = { cash: 0, upi: 0, bank_transfer: 0 };
        (data || []).filter((p) => p.status === 'verified').forEach((p) => { modes[p.payment_mode] = (modes[p.payment_mode] || 0) + Number(p.amount); });
        chart = Object.entries(modes).map(([label, value]) => ({ label, value }));
      } else if (reportId === 'departments') {
        const { data, error } = await supabase.from('departments').select('code, name, is_active').is('deleted_at', null);
        if (error) throw error;
        cols = ['Code', 'Department Name', 'Status'];
        formattedRows = (data || []).map((d) => [d.code, d.name, d.is_active ? 'Active' : 'Inactive']);
      } else if (reportId === 'admissions') {
        const { data, error } = await applyDateFilter(
          supabase.from('admissions').select('application_no, full_name, previous_percentage, status, created_at, course:courses(code)')
        );
        if (error) throw error;
        cols = ['Application No', 'Applicant', 'Course', 'Prev %', 'Status', 'Applied'];
        formattedRows = (data || []).map((a) => [a.application_no, a.full_name, a.course?.code || '—', `${a.previous_percentage ?? 0}%`, a.status, formatDate(a.created_at)]);
        const st = {};
        (data || []).forEach((a) => { st[a.status] = (st[a.status] || 0) + 1; });
        chart = Object.entries(st).map(([label, value]) => ({ label, value }));
      } else if (reportId === 'placements') {
        const { data, error } = await supabase.from('job_applications').select('status, applied_at, student:students(student_code), drive:placement_drives(job_title, company:companies(name))');
        if (error) throw error;
        cols = ['Student ID', 'Company', 'Role', 'Status', 'Applied'];
        formattedRows = (data || []).map((p) => [p.student?.student_code || '—', p.drive?.company?.name || '—', p.drive?.job_title || '—', p.status, formatDate(p.applied_at)]);
      } else if (reportId === 'library') {
        const { data, error } = await applyDateFilter(
          supabase.from('book_transactions').select('issued_at, due_at, fine_amount, status, book:books(title), borrower:profiles!book_transactions_borrower_profile_id_fkey(full_name)'),
          'issued_at'
        );
        if (error) throw error;
        cols = ['Book', 'Borrower', 'Issued', 'Due', 'Fine', 'Status'];
        formattedRows = (data || []).map((b) => [b.book?.title || '—', b.borrower?.full_name || '—', formatDate(b.issued_at), formatDate(b.due_at), formatCurrency(b.fine_amount), b.status]);
      } else if (reportId === 'transport') {
        const { data, error } = await supabase.from('student_transport').select('fee_amount, payment_status, status, student:students(student_code), route:transport_routes(route_name)');
        if (error) throw error;
        cols = ['Student ID', 'Route', 'Fee', 'Payment', 'Status'];
        formattedRows = (data || []).map((t) => [t.student?.student_code || '—', t.route?.route_name || '—', formatCurrency(t.fee_amount), t.payment_status, t.status]);
      } else if (reportId === 'hostel') {
        const { data, error } = await supabase.from('hostel_allocations').select('fee_amount, payment_status, status, student:students(student_code), hostel:hostels(name), room:hostel_rooms(room_number)');
        if (error) throw error;
        cols = ['Student ID', 'Hostel', 'Room', 'Fee', 'Payment', 'Status'];
        formattedRows = (data || []).map((h) => [h.student?.student_code || '—', h.hostel?.name || '—', h.room?.room_number || '—', formatCurrency(h.fee_amount), h.payment_status, h.status]);
      }

      setColumns(cols);
      setRows(formattedRows);
      setChartData(chart);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [fromDate, reportId, toDate, toast]);

  useEffect(() => {
    runReport();
  }, [runReport]);

  const activeTitle = availableReports.find((r) => r.id === reportId)?.label || 'Institutional Report';

  const handleExportPdf = () => {
    generateReportTablePdf({
      title: activeTitle,
      subtitle: fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Now'}` : undefined,
      collegeInfo: settings,
      filename: `campuscore_${reportId}_report.pdf`,
      columns,
      rows,
    });
  };

  const handleExportExcel = () => {
    exportToExcel({
      sheetName: reportId,
      filename: `campuscore_${reportId}_report.xlsx`,
      columns: columns.map((c, idx) => ({ header: c, key: `c${idx}`, width: 20 })),
      rows: rows.map((r) => {
        const obj = {};
        r.forEach((val, idx) => { obj[`c${idx}`] = val; });
        return obj;
      }),
    });
  };

  const tableObjects = rows.map((r, idx) => {
    const obj = { id: idx };
    columns.forEach((_, cIdx) => { obj[`c${cIdx}`] = r[cIdx]; });
    return obj;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics Center"
        description="Cross-module institutional reports with date range filtering, interactive charts, and PDF / Excel exports."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleExportExcel} disabled={rows.length === 0} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-slate-700">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel Export
            </button>
            <button type="button" onClick={handleExportPdf} disabled={rows.length === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /> PDF Export
            </button>
          </div>
        }
      />

      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <FormField label="Report Category" className="sm:col-span-2">
          <Select value={reportId} onChange={(e) => setReportId(e.target.value)}>
            {availableReports.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </Select>
        </FormField>
        <FormField label="From Date"><Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></FormField>
        <FormField label="To Date">
          <div className="flex gap-2">
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            <button type="button" onClick={runReport} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-blue-600">
              <Filter className="h-3.5 w-3.5" /> Run
            </button>
          </div>
        </FormField>
      </div>

      {chartData.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="h-4 w-4 text-blue-700" /> {activeTitle} — Chart Summary
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <DataTable
        loading={loading}
        data={tableObjects}
        totalCount={tableObjects.length}
        columns={columns.map((c, idx) => ({ accessorKey: `c${idx}`, header: c }))}
      />
    </div>
  );
}
