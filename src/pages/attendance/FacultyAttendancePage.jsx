import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck2, Check, Download, Plus, X } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAllFacultyCompact } from '@/services/facultyService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDate } from '@/utils/formatters';

export function FacultyAttendancePage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const canMarkFaculty = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]);
  const [tab, setTab] = useState('attendance');
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [facultyList, setFacultyList] = useState([]);
  const [statusMap, setStatusMap] = useState({});
  const [history, setHistory] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    leave_type: 'casual',
    from_date: '',
    to_date: '',
    reason: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [facs, attRes, leaveRes] = await Promise.all([
        canMarkFaculty ? listAllFacultyCompact() : Promise.resolve([]),
        supabase
          .from('faculty_attendance')
          .select('*, faculty:faculty(id, employee_code, profile:profiles(full_name))')
          .order('attendance_date', { ascending: false })
          .limit(200),
        supabase
          .from('leave_applications')
          .select('*, applicant:profiles!leave_applications_applicant_profile_id_fkey(full_name, email), department:departments(name)')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      setFacultyList(facs);
      const map = {};
      facs.forEach((f) => {
        map[f.id] = 'present';
      });
      setStatusMap(map);
      setHistory(attRes.data || []);
      setLeaves(leaveRes.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [canMarkFaculty, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveFacultyAttendance = async () => {
    if (facultyList.length === 0) return;
    const rows = facultyList.map((f) => ({
      faculty_id: f.id,
      attendance_date: attendanceDate,
      status: statusMap[f.id] || 'present',
      marked_by: profile?.id,
    }));

    const { error } = await supabase
      .from('faculty_attendance')
      .upsert(rows, { onConflict: 'faculty_id,attendance_date' });

    if (error) toast.error(error.message);
    else {
      toast.success('Faculty attendance saved.');
      loadData();
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('leave_applications').insert({
      applicant_profile_id: profile?.id,
      faculty_id: roleEntities.faculty?.id || null,
      department_id: roleEntities.faculty?.department_id || null,
      ...leaveForm,
      status: 'pending',
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Leave application submitted.');
      setLeaveOpen(false);
      setLeaveForm({ leave_type: 'casual', from_date: '', to_date: '', reason: '' });
      loadData();
    }
  };

  const handleLeaveDecision = async (leaveId, status) => {
    const { error } = await supabase
      .from('leave_applications')
      .update({
        status,
        reviewed_by: profile?.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', leaveId);
    if (error) toast.error(error.message);
    else {
      toast.success(`Leave ${status}.`);
      loadData();
    }
  };

  const exportExcel = () => {
    exportToExcel({
      sheetName: 'Faculty Attendance',
      filename: 'faculty_attendance.xlsx',
      columns: [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Emp ID', key: 'code', width: 16 },
        { header: 'Faculty Name', key: 'name', width: 24 },
        { header: 'Status', key: 'status', width: 14 },
      ],
      rows: history.map((h) => ({
        date: h.attendance_date,
        code: h.faculty?.employee_code || '',
        name: h.faculty?.profile?.full_name || '',
        status: h.status,
      })),
    });
  };

  const exportPdf = () => {
    generateReportTablePdf({
      title: 'Faculty Attendance Summary',
      collegeInfo: settings,
      filename: 'faculty_attendance.pdf',
      columns: ['Date', 'Employee ID', 'Faculty Name', 'Status'],
      rows: history.map((h) => [
        formatDate(h.attendance_date),
        h.faculty?.employee_code || '—',
        h.faculty?.profile?.full_name || '—',
        h.status.toUpperCase(),
      ]),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Attendance & Leave Management"
        description="Track daily faculty attendance, monthly summaries, and leave request approvals."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={exportPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            <button type="button" onClick={() => setLeaveOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600">
              <Plus className="h-4 w-4" /> Apply for Leave
            </button>
          </div>
        }
      />

      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <button type="button" onClick={() => setTab('attendance')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'attendance' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Attendance Register
        </button>
        <button type="button" onClick={() => setTab('leaves')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'leaves' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Leave Applications ({leaves.length})
        </button>
      </div>

      {tab === 'attendance' && (
        <div className="space-y-6">
          {canMarkFaculty && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CalendarCheck2 className="h-5 w-5 text-blue-700" />
                  <h3 className="text-sm font-semibold">Mark Daily Faculty Attendance</h3>
                </div>
                <div className="flex items-center gap-2">
                  <Input type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} className="w-40 text-xs" />
                  <button type="button" onClick={handleSaveFacultyAttendance} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
                    Save Register
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {facultyList.map((f) => (
                  <div key={f.id} className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center">
                    <div className="text-xs">
                      <p className="font-semibold">{f.profile?.full_name}</p>
                      <p className="text-slate-500">{f.employee_code} • {f.designation}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {['present', 'absent', 'leave', 'half_day'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusMap((m) => ({ ...m, [f.id]: st }))}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                            statusMap[f.id] === st
                              ? 'bg-blue-900 text-white'
                              : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {st.replace('_', ' ')}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <DataTable
            loading={loading}
            data={history}
            totalCount={history.length}
            columns={[
              { accessorKey: 'attendance_date', header: 'Date', cell: ({ row }) => formatDate(row.original.attendance_date) },
              { id: 'code', header: 'Emp ID', cell: ({ row }) => row.original.faculty?.employee_code || '—' },
              { id: 'name', header: 'Faculty Name', cell: ({ row }) => row.original.faculty?.profile?.full_name || '—' },
              { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            ]}
          />
        </div>
      )}

      {tab === 'leaves' && (
        <DataTable
          loading={loading}
          data={leaves}
          totalCount={leaves.length}
          columns={[
            { id: 'applicant', header: 'Applicant', cell: ({ row }) => row.original.applicant?.full_name || '—' },
            { accessorKey: 'leave_type', header: 'Type', cell: ({ row }) => <span className="capitalize">{row.original.leave_type}</span> },
            { id: 'dates', header: 'Dates', cell: ({ row }) => `${formatDate(row.original.from_date)} → ${formatDate(row.original.to_date)}` },
            { accessorKey: 'reason', header: 'Reason' },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            ...(canMarkFaculty
              ? [
                  {
                    id: 'act',
                    header: 'Decision',
                    cell: ({ row }) =>
                      row.original.status === 'pending' ? (
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => handleLeaveDecision(row.original.id, 'approved')} className="rounded bg-emerald-600 p-1 text-white" title="Approve">
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => handleLeaveDecision(row.original.id, 'rejected')} className="rounded bg-rose-600 p-1 text-white" title="Reject">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        '—'
                      ),
                  },
                ]
              : []),
          ]}
        />
      )}

      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Submit Leave Application">
        <form onSubmit={handleSubmitLeave} className="space-y-4">
          <FormField label="Leave Type" required>
            <Select value={leaveForm.leave_type} onChange={(e) => setLeaveForm((f) => ({ ...f, leave_type: e.target.value }))}>
              <option value="casual">Casual Leave</option>
              <option value="sick">Sick Leave</option>
              <option value="earned">Earned Leave</option>
              <option value="academic">Academic / Conference</option>
              <option value="unpaid">Unpaid Leave</option>
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="From Date" required><Input type="date" value={leaveForm.from_date} onChange={(e) => setLeaveForm((f) => ({ ...f, from_date: e.target.value }))} required /></FormField>
            <FormField label="To Date" required><Input type="date" value={leaveForm.to_date} onChange={(e) => setLeaveForm((f) => ({ ...f, to_date: e.target.value }))} required /></FormField>
          </div>
          <FormField label="Reason" required>
            <Textarea rows={3} value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLeaveOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
