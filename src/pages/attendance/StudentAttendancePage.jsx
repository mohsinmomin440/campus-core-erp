import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  BellRing,
  Check,
  Download,
  Edit2,
  QrCode,
  ScanLine,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listCourses, listSemesters, listSubjectAllocations } from '@/services/academicService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { StatCard } from '@/components/common/StatCard';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDate, formatPercentage } from '@/utils/formatters';

export function StudentAttendancePage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const isStaff = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const isStudent = hasRole([ROLES.STUDENT]);
  const canEditPast = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const minAttendance = Number(settings?.min_attendance_percentage ?? 75);

  const [tab, setTab] = useState(isStaff ? 'mark' : 'history');
  const [allocations, setAllocations] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);

  const [selectedAllocId, setSelectedAllocId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [classStudents, setClassStudents] = useState([]);
  const [markStatusMap, setMarkStatusMap] = useState({});
  const [savingMarks, setSavingMarks] = useState(false);

  const [qrSession, setQrSession] = useState(null);
  const [qrDurationMins, setQrDurationMins] = useState(10);
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const scannerRef = useRef(null);
  const scannerStartTimerRef = useRef(null);

  const [historyRows, setHistoryRows] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [monthFilter, setMonthFilter] = useState(() => new Date().toISOString().slice(0, 7));

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ status: 'present', reason: '' });

  const loadBase = useCallback(async () => {
    try {
      const [allocRes, crsRes, semRes] = await Promise.all([
        listSubjectAllocations(roleEntities.faculty ? { facultyId: roleEntities.faculty.id } : {}),
        listCourses(),
        listSemesters(),
      ]);
      setAllocations(allocRes);
      setCourses(crsRes);
      setSemesters(semRes);
      if (allocRes[0] && !selectedAllocId) setSelectedAllocId(allocRes[0].id);
    } catch (err) {
      toast.error(err.message);
    }
  }, [roleEntities.faculty, selectedAllocId, toast]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const activeAlloc = useMemo(
    () => allocations.find((a) => a.id === selectedAllocId) || null,
    [allocations, selectedAllocId]
  );

  const loadClassRoster = useCallback(async () => {
    if (!activeAlloc) {
      setClassStudents([]);
      return;
    }
    const { data, error } = await supabase
      .from('students')
      .select('id, student_code, roll_number, profile:profiles(id, full_name)')
      .eq('course_id', activeAlloc.course_id)
      .eq('current_semester_id', activeAlloc.semester_id)
      .eq('section', activeAlloc.section)
      .eq('status', 'active')
      .is('deleted_at', null)
      .order('roll_number');

    if (error) {
      toast.error(error.message);
      return;
    }
    setClassStudents(data || []);
    const initial = {};
    (data || []).forEach((s) => {
      initial[s.id] = 'present';
    });
    setMarkStatusMap(initial);
  }, [activeAlloc, toast]);

  useEffect(() => {
    if (isStaff && activeAlloc) loadClassRoster();
  }, [activeAlloc, isStaff, loadClassRoster]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const start = `${monthFilter}-01`;
      const [yr, mo] = monthFilter.split('-').map(Number);
      const end = new Date(yr, mo, 0).toISOString().slice(0, 10);

      let q = supabase
        .from('student_attendance')
        .select('*, student:students(id, student_code, profile_id, profile:profiles(full_name)), subject:subjects(code, name)')
        .gte('attendance_date', start)
        .lte('attendance_date', end)
        .order('attendance_date', { ascending: false })
        .limit(300);

      if (roleEntities.student?.id) {
        q = q.eq('student_id', roleEntities.student.id);
      }

      const { data, error } = await q;
      if (error) throw error;
      setHistoryRows(data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }, [monthFilter, roleEntities.student?.id, toast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSaveManualAttendance = async () => {
    if (!activeAlloc || classStudents.length === 0) return;
    setSavingMarks(true);
    try {
      const { data: sessionRow, error: sesErr } = await supabase
        .from('attendance_sessions')
        .insert({
          subject_allocation_id: activeAlloc.id,
          faculty_id: activeAlloc.faculty_id,
          subject_id: activeAlloc.subject_id,
          course_id: activeAlloc.course_id,
          semester_id: activeAlloc.semester_id,
          section: activeAlloc.section,
          session_date: attendanceDate,
          mode: 'manual',
          is_closed: true,
        })
        .select()
        .single();

      if (sesErr) throw sesErr;

      const records = classStudents.map((stu) => ({
        session_id: sessionRow.id,
        student_id: stu.id,
        subject_id: activeAlloc.subject_id,
        course_id: activeAlloc.course_id,
        semester_id: activeAlloc.semester_id,
        faculty_id: activeAlloc.faculty_id,
        attendance_date: attendanceDate,
        status: markStatusMap[stu.id] || 'present',
        marked_via: 'manual',
        marked_by: profile?.id,
      }));

      const { error } = await supabase.from('student_attendance').insert(records);
      if (error) throw error;
      toast.success(`Attendance recorded for ${records.length} students.`);
      loadHistory();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingMarks(false);
    }
  };

  const handleGenerateQr = async () => {
    if (!activeAlloc) return;
    try {
      const token = `CC-ATT-${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + Number(qrDurationMins) * 60000).toISOString();
      const { data, error } = await supabase
        .from('attendance_sessions')
        .insert({
          subject_allocation_id: activeAlloc.id,
          faculty_id: activeAlloc.faculty_id,
          subject_id: activeAlloc.subject_id,
          course_id: activeAlloc.course_id,
          semester_id: activeAlloc.semester_id,
          section: activeAlloc.section,
          session_date: attendanceDate,
          mode: 'qr',
          qr_token: token,
          qr_expires_at: expiresAt,
          is_closed: false,
        })
        .select()
        .single();

      if (error) throw error;
      setQrSession(data);
      toast.success('Live QR Attendance Session activated.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCloseQr = async () => {
    if (!qrSession) return;
    await supabase.from('attendance_sessions').update({ is_closed: true }).eq('id', qrSession.id);
    setQrSession(null);
    toast.info('QR attendance session closed.');
    loadHistory();
  };

  const submitQrToken = async (token) => {
    try {
      const { error } = await supabase.rpc('scan_qr_attendance', { p_qr_token: token.trim() });
      if (error) throw error;
      toast.success('Your QR attendance has been marked Present!');
      setQrTokenInput('');
      loadHistory();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startCameraScanner = async () => {
    setScannerActive(true);
    scannerStartTimerRef.current = setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode('cc-qr-reader');
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await html5Qr.stop();
            setScannerActive(false);
            submitQrToken(decodedText);
          },
          () => {}
        );
      } catch (err) {
        setScannerActive(false);
        toast.error(err?.message || 'Camera access unavailable. Enter the QR token manually.');
      }
    }, 100);
  };

  const stopCameraScanner = async () => {
    if (scannerStartTimerRef.current) {
      clearTimeout(scannerStartTimerRef.current);
      scannerStartTimerRef.current = null;
    }
    try {
      if (scannerRef.current) await scannerRef.current.stop();
    } catch {
      // ignore stop error
    }
    setScannerActive(false);
  };

  useEffect(() => {
    return () => {
      if (scannerStartTimerRef.current) clearTimeout(scannerStartTimerRef.current);
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current.clear().catch(() => {});
      }
    };
  }, []);

  const studentPercentages = useMemo(() => {
    const map = {};
    historyRows.forEach((r) => {
      const sid = r.student_id;
      if (!map[sid]) {
        map[sid] = {
          student_id: sid,
          student_code: r.student?.student_code || '—',
          full_name: r.student?.profile?.full_name || 'Student',
          profile_id: r.student?.profile_id,
          total: 0,
          attended: 0,
        };
      }
      map[sid].total += 1;
      if (r.status === 'present' || r.status === 'late') map[sid].attended += 1;
    });
    return Object.values(map).map((m) => ({
      ...m,
      percentage: m.total > 0 ? (m.attended / m.total) * 100 : 0,
    }));
  }, [historyRows]);

  const lowAttendanceList = useMemo(
    () => studentPercentages.filter((s) => s.percentage < minAttendance),
    [minAttendance, studentPercentages]
  );

  const sendLowAttendanceAlerts = async () => {
    const payloads = lowAttendanceList
      .filter((s) => s.profile_id)
      .map((s) => ({
        recipient_profile_id: s.profile_id,
        title: 'Low Attendance Warning',
        message: `Your attendance is ${s.percentage.toFixed(1)}%, below the required ${minAttendance}% threshold.`,
        notification_type: 'attendance_alert',
      }));

    if (payloads.length === 0) return;
    const { error } = await supabase.from('notifications').insert(payloads);
    if (error) toast.error(error.message);
    else toast.success(`Sent ${payloads.length} low-attendance alerts.`);
  };

  const handleUpdateAttendance = async (e) => {
    e.preventDefault();
    if (!editTarget || !editForm.reason.trim()) {
      toast.error('Please enter an authorization reason for editing attendance.');
      return;
    }
    const { error } = await supabase
      .from('student_attendance')
      .update({
        status: editForm.status,
        modified_by: profile?.id,
        modification_reason: editForm.reason.trim(),
      })
      .eq('id', editTarget.id);

    if (error) toast.error(error.message);
    else {
      toast.success('Attendance updated with audit reason.');
      setEditTarget(null);
      loadHistory();
    }
  };

  const exportAttendanceExcel = () => {
    exportToExcel({
      sheetName: 'Attendance',
      filename: `student_attendance_${monthFilter}.xlsx`,
      columns: [
        { header: 'Date', key: 'date', width: 14 },
        { header: 'Student ID', key: 'code', width: 16 },
        { header: 'Student Name', key: 'name', width: 24 },
        { header: 'Subject', key: 'sub', width: 24 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Mode', key: 'mode', width: 10 },
      ],
      rows: historyRows.map((r) => ({
        date: r.attendance_date,
        code: r.student?.student_code || '',
        name: r.student?.profile?.full_name || '',
        sub: `${r.subject?.code || ''} ${r.subject?.name || ''}`,
        status: r.status,
        mode: r.marked_via,
      })),
    });
  };

  const exportAttendancePdf = () => {
    generateReportTablePdf({
      title: `Monthly Attendance Report (${monthFilter})`,
      collegeInfo: settings,
      filename: `student_attendance_${monthFilter}.pdf`,
      columns: ['Date', 'Student ID', 'Name', 'Subject', 'Status', 'Mode'],
      rows: historyRows.map((r) => [
        formatDate(r.attendance_date),
        r.student?.student_code || '—',
        r.student?.profile?.full_name || '—',
        r.subject?.code || '—',
        r.status.toUpperCase(),
        r.marked_via,
      ]),
    });
  };

  const overallStats = useMemo(() => {
    const total = historyRows.length;
    const present = historyRows.filter((r) => r.status === 'present').length;
    const late = historyRows.filter((r) => r.status === 'late').length;
    const absent = historyRows.filter((r) => r.status === 'absent').length;
    const pct = total > 0 ? ((present + late) / total) * 100 : 0;
    return { total, present, late, absent, pct };
  }, [historyRows]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Attendance Management"
        description="Daily, subject-wise, class-wise & QR attendance tracking, authorized corrections, and low-attendance alerts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-40 text-xs"
            />
            <button type="button" onClick={exportAttendanceExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={exportAttendancePdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Attendance Percentage" value={formatPercentage(overallStats.pct)} subtitle={`Minimum required: ${minAttendance}%`} icon={Check} tone={overallStats.pct >= minAttendance ? 'emerald' : 'rose'} />
        <StatCard title="Present Sessions" value={overallStats.present} icon={Check} tone="blue" />
        <StatCard title="Late / Absent" value={`${overallStats.late} / ${overallStats.absent}`} icon={AlertTriangle} tone="amber" />
        <StatCard title="Low Attendance Alerts" value={lowAttendanceList.length} subtitle={`Below ${minAttendance}% threshold`} icon={BellRing} tone="rose" />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {isStaff && (
          <button type="button" onClick={() => setTab('mark')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'mark' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
            Mark / QR Session
          </button>
        )}
        {isStudent && (
          <button type="button" onClick={() => setTab('scan')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'scan' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
            Scan QR Attendance
          </button>
        )}
        <button type="button" onClick={() => setTab('history')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'history' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Attendance History ({historyRows.length})
        </button>
        <button type="button" onClick={() => setTab('summary')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'summary' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Monthly Percentage & Alerts
        </button>
      </div>

      {/* Staff Mark & QR Tab */}
      {tab === 'mark' && isStaff && (
        <div className="space-y-5">
          <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
            <FormField label="Subject Allocation / Class">
              <Select value={selectedAllocId} onChange={(e) => setSelectedAllocId(e.target.value)}>
                <option value="">Select class...</option>
                {allocations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.subject?.code} — {a.subject?.name} ({a.course?.code} • {a.semester?.name} Sec {a.section})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Attendance Date">
              <Input type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} />
            </FormField>
            <div className="flex items-end gap-2">
              <FormField label="QR Valid (mins)" className="w-28">
                <Input type="number" min={1} max={60} value={qrDurationMins} onChange={(e) => setQrDurationMins(e.target.value)} />
              </FormField>
              <button
                type="button"
                disabled={!activeAlloc}
                onClick={handleGenerateQr}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-700 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 dark:bg-blue-950 dark:text-blue-300"
              >
                <QrCode className="h-4 w-4" /> Start QR
              </button>
            </div>
          </div>

          {qrSession && (
            <div className="flex flex-col items-center justify-between gap-6 rounded-xl border border-blue-200 bg-blue-50/40 p-6 sm:flex-row dark:border-blue-900 dark:bg-blue-950/20">
              <div className="space-y-2 text-xs">
                <h3 className="text-sm font-bold text-blue-900 dark:text-blue-300">
                  Live QR Code Attendance Active
                </h3>
                <p>Students can scan this QR code or enter the token below to mark Present.</p>
                <p className="font-mono text-xs font-semibold bg-white px-2.5 py-1 rounded border dark:bg-slate-900">
                  {qrSession.qr_token}
                </p>
                <button type="button" onClick={handleCloseQr} className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white">
                  Close QR Session
                </button>
              </div>
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <QRCodeSVG value={qrSession.qr_token} size={156} />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Class Roster ({classStudents.length} Students)</h3>
              <button
                type="button"
                disabled={savingMarks || classStudents.length === 0}
                onClick={handleSaveManualAttendance}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {savingMarks ? 'Saving...' : 'Submit Attendance'}
              </button>
            </div>
            {classStudents.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Select a subject allocation with active students to mark attendance.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {classStudents.map((stu) => (
                  <div key={stu.id} className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center">
                    <div className="text-xs">
                      <p className="font-semibold">{stu.profile?.full_name}</p>
                      <p className="text-slate-500">{stu.student_code} • Roll {stu.roll_number || '—'}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {['present', 'late', 'absent'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setMarkStatusMap((m) => ({ ...m, [stu.id]: st }))}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                            markStatusMap[stu.id] === st
                              ? st === 'present'
                                ? 'bg-emerald-600 text-white'
                                : st === 'late'
                                ? 'bg-amber-500 text-white'
                                : 'bg-rose-600 text-white'
                              : 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Student QR Scan Tab */}
      {tab === 'scan' && isStudent && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold">Scan Faculty Attendance QR Code</h3>
          <p className="mt-1 text-xs text-slate-500">Use your device camera or paste the active session token provided by your instructor.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {!scannerActive ? (
              <button type="button" onClick={startCameraScanner} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
                <ScanLine className="h-4 w-4" /> Open Camera Scanner
              </button>
            ) : (
              <button type="button" onClick={stopCameraScanner} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
                Stop Scanner
              </button>
            )}
          </div>
          {scannerActive && <div id="cc-qr-reader" className="mt-4 max-w-xs overflow-hidden rounded-xl border" />}
          <div className="mt-5 flex max-w-md gap-2">
            <Input
              placeholder="Paste QR token (CC-ATT-...)"
              value={qrTokenInput}
              onChange={(e) => setQrTokenInput(e.target.value)}
            />
            <button
              type="button"
              disabled={!qrTokenInput.trim()}
              onClick={() => submitQrToken(qrTokenInput)}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Mark Present
            </button>
          </div>
        </div>
      )}

      {/* History Tab */}
      {tab === 'history' && (
        <DataTable
          loading={loadingHistory}
          data={historyRows}
          totalCount={historyRows.length}
          columns={[
            { accessorKey: 'attendance_date', header: 'Date', cell: ({ row }) => formatDate(row.original.attendance_date) },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code || ''} — ${row.original.student?.profile?.full_name || ''}` },
            { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code || ''} ${row.original.subject?.name || ''}` },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            { accessorKey: 'marked_via', header: 'Mode' },
            ...(canEditPast
              ? [
                  {
                    id: 'edit',
                    header: 'Edit',
                    cell: ({ row }) => (
                      <button
                        type="button"
                        onClick={() => {
                          setEditTarget(row.original);
                          setEditForm({ status: row.original.status, reason: row.original.modification_reason || '' });
                        }}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
                        title="Authorized Attendance Edit"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {/* Monthly Percentage & Low Attendance Alerts Tab */}
      {tab === 'summary' && (
        <div className="space-y-4">
          {isStaff && lowAttendanceList.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <span>
                <strong>{lowAttendanceList.length}</strong> students are below the {minAttendance}% attendance requirement in {monthFilter}.
              </span>
              <button type="button" onClick={sendLowAttendanceAlerts} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700">
                <BellRing className="h-3.5 w-3.5" /> Dispatch Low Attendance Notifications
              </button>
            </div>
          )}
          <DataTable
            loading={loadingHistory}
            data={studentPercentages}
            totalCount={studentPercentages.length}
            columns={[
              { accessorKey: 'student_code', header: 'Student ID' },
              { accessorKey: 'full_name', header: 'Student Name' },
              { id: 'sessions', header: 'Attended / Total', cell: ({ row }) => `${row.original.attended} / ${row.original.total}` },
              { accessorKey: 'percentage', header: 'Percentage', cell: ({ row }) => formatPercentage(row.original.percentage) },
              {
                id: 'alert',
                header: 'Standing',
                cell: ({ row }) => (
                  <StatusBadge
                    status={row.original.percentage >= minAttendance ? 'active' : 'absent'}
                    label={row.original.percentage >= minAttendance ? 'Good Standing' : 'Low Attendance'}
                  />
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Authorized Attendance Edit Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Authorized Attendance Correction">
        {editTarget && (
          <form onSubmit={handleUpdateAttendance} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Editing attendance for <strong>{editTarget.student?.profile?.full_name}</strong> on {formatDate(editTarget.attendance_date)}.
            </p>
            <FormField label="Updated Status" required>
              <Select value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}>
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
              </Select>
            </FormField>
            <FormField label="Authorization Reason" required>
              <Input
                placeholder="e.g. Medical leave approved by HOD"
                value={editForm.reason}
                onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))}
                required
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Correction</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
