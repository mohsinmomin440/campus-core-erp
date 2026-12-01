import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  FileDown,
  IndianRupee,
  Plus,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAcademicYears, listCourses, listSemesters } from '@/services/academicService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateFeeReceiptPdf, generateReportTablePdf } from '@/lib/pdfGenerator';
import { PAYMENT_MODES, ROLES } from '@/utils/constants';
import { formatCurrency, formatDate } from '@/utils/formatters';

export function FeesPage() {
  const { hasRole } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManageFees = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT]);

  const [tab, setTab] = useState('ledgers');
  const [structures, setStructures] = useState([]);
  const [studentFees, setStudentFees] = useState([]);
  const [payments, setPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [structOpen, setStructOpen] = useState(false);
  const [structForm, setStructForm] = useState({
    course_id: '',
    semester_id: '',
    academic_year_id: '',
    admission_fee: 0,
    tuition_fee: 25000,
    examination_fee: 1500,
    library_fee: 1000,
    transport_fee: 0,
    hostel_fee: 0,
    misc_fee: 500,
    due_date: '',
  });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    student_id: '',
    fee_structure_id: '',
    discount_amount: 0,
    late_fine_amount: 0,
  });

  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_mode: 'cash',
    reference_no: '',
    notes: '',
    auto_verify: true,
  });

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundForm, setRefundForm] = useState({
    amount: '',
    refund_mode: 'bank_transfer',
    reference_no: '',
    reason: '',
  });

  const [instTarget, setInstTarget] = useState(null);
  const [instList, setInstList] = useState([]);
  const [instForm, setInstForm] = useState({ installment_no: 1, due_date: '', amount_due: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [strRes, sfRes, payRes, refRes, crsRes, semRes, yrRes, stuRes] = await Promise.all([
        supabase
          .from('fee_structures')
          .select('*, course:courses(code, name), semester:semesters(name), academic_year:academic_years(name)')
          .order('created_at', { ascending: false }),
        supabase
          .from('student_fees')
          .select(
            '*, student:students(id, student_code, roll_number, profile:profiles(full_name), course:courses(code, name)), semester:semesters(name), academic_year:academic_years(name)'
          )
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*, student:students(id, student_code, roll_number, profile:profiles(full_name), course:courses(code, name))')
          .order('created_at', { ascending: false }),
        supabase
          .from('refunds')
          .select('*, student:students(student_code, profile:profiles(full_name)), payment:payments(receipt_no)')
          .order('created_at', { ascending: false }),
        listCourses(),
        listSemesters(),
        listAcademicYears(),
        canManageFees
          ? supabase.from('students').select('id, student_code, profile:profiles(full_name)').is('deleted_at', null).limit(300)
          : Promise.resolve({ data: [] }),
      ]);

      setStructures(strRes.data || []);
      setStudentFees(sfRes.data || []);
      setPayments(payRes.data || []);
      setRefunds(refRes.data || []);
      setCourses(crsRes);
      setSemesters(semRes);
      setYears(yrRes);
      setStudents(stuRes.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [canManageFees, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveStructure = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('fee_structures').insert({
      ...structForm,
      admission_fee: Number(structForm.admission_fee || 0),
      tuition_fee: Number(structForm.tuition_fee || 0),
      examination_fee: Number(structForm.examination_fee || 0),
      library_fee: Number(structForm.library_fee || 0),
      transport_fee: Number(structForm.transport_fee || 0),
      hostel_fee: Number(structForm.hostel_fee || 0),
      misc_fee: Number(structForm.misc_fee || 0),
      due_date: structForm.due_date || null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Fee structure created.');
      setStructOpen(false);
      loadAll();
    }
  };

  const handleAssignLedger = async (e) => {
    e.preventDefault();
    const fs = structures.find((s) => s.id === assignForm.fee_structure_id);
    if (!fs) return;
    const { error } = await supabase.from('student_fees').insert({
      student_id: assignForm.student_id,
      fee_structure_id: fs.id,
      academic_year_id: fs.academic_year_id,
      semester_id: fs.semester_id,
      gross_amount: fs.total_fee,
      discount_amount: Number(assignForm.discount_amount || 0),
      late_fine_amount: Number(assignForm.late_fine_amount || 0),
      due_date: fs.due_date,
      status: 'unpaid',
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Student fee ledger assigned.');
      setAssignOpen(false);
      loadAll();
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!payTarget) return;
    const { error } = await supabase.rpc('record_manual_fee_payment', {
      p_student_fee_id: payTarget.id,
      p_amount: Number(payForm.amount),
      p_payment_mode: payForm.payment_mode,
      p_reference_no: payForm.reference_no || null,
      p_installment_id: null,
      p_notes: payForm.notes || null,
      p_auto_verify: Boolean(payForm.auto_verify),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Manual fee payment recorded atomically.');
      setPayTarget(null);
      loadAll();
    }
  };

  const handleVerifyPayment = async (paymentId, action) => {
    const { error } = await supabase.rpc('verify_or_reject_payment', {
      p_payment_id: paymentId,
      p_action: action,
      p_notes: null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Payment ${action}.`);
      loadAll();
    }
  };

  const handleRefund = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    const { error } = await supabase.rpc('process_fee_refund', {
      p_payment_id: refundTarget.id,
      p_amount: Number(refundForm.amount),
      p_refund_mode: refundForm.refund_mode,
      p_reference_no: refundForm.reference_no || 'REFUND-MANUAL',
      p_reason: refundForm.reason,
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Refund processed and ledger updated.');
      setRefundTarget(null);
      loadAll();
    }
  };

  const openInstallments = async (feeRow) => {
    setInstTarget(feeRow);
    const { data } = await supabase
      .from('fee_installments')
      .select('*')
      .eq('student_fee_id', feeRow.id)
      .order('installment_no');
    setInstList(data || []);
    setInstForm({ installment_no: (data?.length || 0) + 1, due_date: '', amount_due: '' });
  };

  const handleAddInstallment = async (e) => {
    e.preventDefault();
    if (!instTarget) return;
    const { error } = await supabase.from('fee_installments').insert({
      student_fee_id: instTarget.id,
      installment_no: Number(instForm.installment_no),
      due_date: instForm.due_date,
      amount_due: Number(instForm.amount_due),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Installment plan entry added.');
      openInstallments(instTarget);
    }
  };

  const exportFeesExcel = () => {
    exportToExcel({
      sheetName: 'Fee Ledgers',
      filename: 'campuscore_fee_report.xlsx',
      columns: [
        { header: 'Student ID', key: 'code', width: 16 },
        { header: 'Name', key: 'name', width: 24 },
        { header: 'Semester', key: 'sem', width: 16 },
        { header: 'Gross', key: 'gross', width: 14 },
        { header: 'Scholarship', key: 'sch', width: 14 },
        { header: 'Net Payable', key: 'net', width: 14 },
        { header: 'Paid', key: 'paid', width: 14 },
        { header: 'Status', key: 'status', width: 12 },
      ],
      rows: studentFees.map((sf) => ({
        code: sf.student?.student_code || '',
        name: sf.student?.profile?.full_name || '',
        sem: sf.semester?.name || '',
        gross: sf.gross_amount,
        sch: sf.scholarship_amount,
        net: sf.net_payable,
        paid: sf.paid_amount,
        status: sf.status,
      })),
    });
  };

  const exportFeesPdf = () => {
    generateReportTablePdf({
      title: 'Financial Fee Ledgers Report',
      collegeInfo: settings,
      filename: 'campuscore_fee_report.pdf',
      columns: ['Student ID', 'Name', 'Semester', 'Net Payable', 'Paid', 'Balance', 'Status'],
      rows: studentFees.map((sf) => [
        sf.student?.student_code || '—',
        sf.student?.profile?.full_name || '—',
        sf.semester?.name || '—',
        formatCurrency(sf.net_payable),
        formatCurrency(sf.paid_amount),
        formatCurrency(Math.max(0, Number(sf.net_payable) - Number(sf.paid_amount))),
        sf.status.toUpperCase(),
      ]),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees, Payments & Receipts"
        description="Course/semester fee structures, installments, manually verified Cash/UPI/Bank-Transfer payments, refunds, and PDF receipts."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportFeesExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={exportFeesPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManageFees && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStructForm({
                      course_id: courses[0]?.id || '',
                      semester_id: '',
                      academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                      admission_fee: 0,
                      tuition_fee: 25000,
                      examination_fee: 1500,
                      library_fee: 1000,
                      transport_fee: 0,
                      hostel_fee: 0,
                      misc_fee: 500,
                      due_date: '',
                    });
                    setStructOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Fee Structure
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAssignForm({
                      student_id: students[0]?.id || '',
                      fee_structure_id: structures[0]?.id || '',
                      discount_amount: 0,
                      late_fine_amount: 0,
                    });
                    setAssignOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" /> Assign Student Fee
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'ledgers', label: `Student Fee Ledgers (${studentFees.length})` },
          { id: 'payments', label: `Payment History (${payments.length})` },
          { id: 'structures', label: `Fee Structures (${structures.length})` },
          { id: 'refunds', label: `Refunds (${refunds.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === t.id ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'ledgers' && (
        <DataTable
          loading={loading}
          data={studentFees}
          totalCount={studentFees.length}
          columns={[
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { id: 'sem', header: 'Semester', cell: ({ row }) => `${row.original.semester?.name} (${row.original.academic_year?.name})` },
            { accessorKey: 'net_payable', header: 'Net Payable', cell: ({ row }) => formatCurrency(row.original.net_payable) },
            { accessorKey: 'paid_amount', header: 'Paid', cell: ({ row }) => formatCurrency(row.original.paid_amount) },
            {
              id: 'bal',
              header: 'Balance',
              cell: ({ row }) => formatCurrency(Math.max(0, Number(row.original.net_payable) - Number(row.original.paid_amount))),
            },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            {
              id: 'actions',
              header: 'Actions',
              cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openInstallments(row.original)}
                    className="rounded-lg border px-2 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:border-slate-700"
                  >
                    Installments
                  </button>
                  {canManageFees && Number(row.original.net_payable) > Number(row.original.paid_amount) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayTarget(row.original);
                        setPayForm({
                          amount: String(Math.max(0, Number(row.original.net_payable) - Number(row.original.paid_amount))),
                          payment_mode: 'cash',
                          reference_no: '',
                          notes: '',
                          auto_verify: true,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <IndianRupee className="h-3 w-3" /> Record Pay
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'payments' && (
        <DataTable
          loading={loading}
          data={payments}
          totalCount={payments.length}
          columns={[
            { accessorKey: 'receipt_no', header: 'Receipt No' },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'amount', header: 'Amount', cell: ({ row }) => formatCurrency(row.original.amount) },
            { accessorKey: 'payment_mode', header: 'Mode', cell: ({ row }) => String(row.original.payment_mode).replace('_', ' ').toUpperCase() },
            { accessorKey: 'reference_no', header: 'Reference', cell: ({ row }) => row.original.reference_no || '—' },
            { accessorKey: 'payment_date', header: 'Date', cell: ({ row }) => formatDate(row.original.payment_date) },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            {
              id: 'actions',
              header: 'Receipt / Actions',
              cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                  {row.original.status === 'verified' && (
                    <button
                      type="button"
                      onClick={() => {
                        const sf = studentFees.find((f) => f.id === row.original.student_fee_id);
                        generateFeeReceiptPdf({
                          payment: row.original,
                          studentFee: sf,
                          student: row.original.student,
                          collegeInfo: settings,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold dark:bg-slate-800"
                    >
                      <FileDown className="h-3 w-3" /> Receipt PDF
                    </button>
                  )}
                  {canManageFees && row.original.status === 'pending_verification' && (
                    <>
                      <button type="button" onClick={() => handleVerifyPayment(row.original.id, 'verified')} className="rounded bg-emerald-600 p-1 text-white" title="Verify Payment">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => handleVerifyPayment(row.original.id, 'rejected')} className="rounded bg-rose-600 p-1 text-white" title="Reject">
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {canManageFees && row.original.status === 'verified' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefundTarget(row.original);
                        setRefundForm({ amount: String(row.original.amount), refund_mode: 'bank_transfer', reference_no: '', reason: '' });
                      }}
                      className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <RotateCcw className="h-3 w-3" /> Refund
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'structures' && (
        <DataTable
          loading={loading}
          data={structures}
          totalCount={structures.length}
          columns={[
            { id: 'course', header: 'Course', cell: ({ row }) => `${row.original.course?.code} — ${row.original.course?.name}` },
            { id: 'sem', header: 'Semester', cell: ({ row }) => row.original.semester?.name },
            { accessorKey: 'tuition_fee', header: 'Tuition', cell: ({ row }) => formatCurrency(row.original.tuition_fee) },
            { accessorKey: 'examination_fee', header: 'Exam', cell: ({ row }) => formatCurrency(row.original.examination_fee) },
            { accessorKey: 'library_fee', header: 'Library', cell: ({ row }) => formatCurrency(row.original.library_fee) },
            { accessorKey: 'total_fee', header: 'Total Fee', cell: ({ row }) => <strong>{formatCurrency(row.original.total_fee)}</strong> },
          ]}
        />
      )}

      {tab === 'refunds' && (
        <DataTable
          loading={loading}
          data={refunds}
          totalCount={refunds.length}
          columns={[
            { id: 'rec', header: 'Original Receipt', cell: ({ row }) => row.original.payment?.receipt_no || '—' },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'amount', header: 'Refund Amount', cell: ({ row }) => formatCurrency(row.original.amount) },
            { accessorKey: 'refund_mode', header: 'Mode' },
            { accessorKey: 'reason', header: 'Reason' },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      )}

      {/* Create Fee Structure Modal */}
      <Modal open={structOpen} onClose={() => setStructOpen(false)} title="Create Fee Structure" size="lg">
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Course" required>
              <Select value={structForm.course_id} onChange={(e) => setStructForm((f) => ({ ...f, course_id: e.target.value }))}>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </Select>
            </FormField>
            <FormField label="Semester" required>
              <Select value={structForm.semester_id} onChange={(e) => setStructForm((f) => ({ ...f, semester_id: e.target.value }))} required>
                <option value="">Select...</option>
                {semesters.filter((s) => !structForm.course_id || s.course_id === structForm.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Academic Year" required>
              <Select value={structForm.academic_year_id} onChange={(e) => setStructForm((f) => ({ ...f, academic_year_id: e.target.value }))}>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select>
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            {['admission_fee', 'tuition_fee', 'examination_fee', 'library_fee', 'transport_fee', 'hostel_fee', 'misc_fee'].map((k) => (
              <FormField key={k} label={k.replace('_', ' ').toUpperCase()}>
                <Input type="number" value={structForm[k]} onChange={(e) => setStructForm((f) => ({ ...f, [k]: e.target.value }))} />
              </FormField>
            ))}
            <FormField label="Due Date"><Input type="date" value={structForm.due_date} onChange={(e) => setStructForm((f) => ({ ...f, due_date: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStructOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Fee Structure</button>
          </div>
        </form>
      </Modal>

      {/* Assign Student Fee Modal */}
      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Fee Ledger to Student">
        <form onSubmit={handleAssignLedger} className="space-y-4">
          <FormField label="Student" required>
            <Select value={assignForm.student_id} onChange={(e) => setAssignForm((f) => ({ ...f, student_id: e.target.value }))} required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.student_code} — {s.profile?.full_name}</option>)}
            </Select>
          </FormField>
          <FormField label="Fee Structure" required>
            <Select value={assignForm.fee_structure_id} onChange={(e) => setAssignForm((f) => ({ ...f, fee_structure_id: e.target.value }))} required>
              {structures.map((fs) => <option key={fs.id} value={fs.id}>{fs.course?.code} • {fs.semester?.name} ({formatCurrency(fs.total_fee)})</option>)}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Fee Discount (INR)"><Input type="number" value={assignForm.discount_amount} onChange={(e) => setAssignForm((f) => ({ ...f, discount_amount: e.target.value }))} /></FormField>
            <FormField label="Late Fine (INR)"><Input type="number" value={assignForm.late_fine_amount} onChange={(e) => setAssignForm((f) => ({ ...f, late_fine_amount: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Assign Ledger</button>
          </div>
        </form>
      </Modal>

      {/* Manual Payment Modal */}
      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title="Record Verified Manual Payment">
        {payTarget && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
              <p><strong>Student:</strong> {payTarget.student?.profile?.full_name} ({payTarget.student?.student_code})</p>
              <p><strong>Remaining Balance:</strong> {formatCurrency(Math.max(0, Number(payTarget.net_payable) - Number(payTarget.paid_amount)))}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Amount (INR)" required>
                <Input type="number" step="0.01" min={1} value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} required />
              </FormField>
              <FormField label="Payment Mode" required>
                <Select value={payForm.payment_mode} onChange={(e) => setPayForm((f) => ({ ...f, payment_mode: e.target.value }))}>
                  {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </Select>
              </FormField>
            </div>
            <FormField label="UPI / Bank Reference / UTR No" hint="Required for UPI or Bank Transfer verification">
              <Input value={payForm.reference_no} onChange={(e) => setPayForm((f) => ({ ...f, reference_no: e.target.value }))} />
            </FormField>
            <FormField label="Notes"><Textarea rows={2} value={payForm.notes} onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))} /></FormField>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={payForm.auto_verify} onChange={(e) => setPayForm((f) => ({ ...f, auto_verify: e.target.checked }))} />
              Mark payment as immediately verified (uncheck to queue for secondary verification)
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
                <CreditCard className="h-3.5 w-3.5" /> Record Payment
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Refund Modal */}
      <Modal open={Boolean(refundTarget)} onClose={() => setRefundTarget(null)} title="Process Fee Refund">
        {refundTarget && (
          <form onSubmit={handleRefund} className="space-y-4">
            <FormField label="Refund Amount (INR)" required>
              <Input type="number" max={refundTarget.amount} min={1} value={refundForm.amount} onChange={(e) => setRefundForm((f) => ({ ...f, amount: e.target.value }))} required />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Refund Mode">
                <Select value={refundForm.refund_mode} onChange={(e) => setRefundForm((f) => ({ ...f, refund_mode: e.target.value }))}>
                  {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </Select>
              </FormField>
              <FormField label="Reference No"><Input value={refundForm.reference_no} onChange={(e) => setRefundForm((f) => ({ ...f, reference_no: e.target.value }))} /></FormField>
            </div>
            <FormField label="Reason" required>
              <Textarea rows={2} value={refundForm.reason} onChange={(e) => setRefundForm((f) => ({ ...f, reason: e.target.value }))} required />
            </FormField>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white">Confirm Refund</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Installments Modal */}
      <Modal open={Boolean(instTarget)} onClose={() => setInstTarget(null)} title="Installment Schedule">
        {instTarget && (
          <div className="space-y-4 text-xs">
            <div className="divide-y rounded-xl border dark:divide-slate-800 dark:border-slate-800">
              {instList.map((inst) => (
                <div key={inst.id} className="flex items-center justify-between p-3">
                  <span>Installment #{inst.installment_no} • Due {formatDate(inst.due_date)}</span>
                  <div className="flex items-center gap-2">
                    <strong>{formatCurrency(inst.amount_due)}</strong>
                    <StatusBadge status={inst.status} />
                  </div>
                </div>
              ))}
              {instList.length === 0 && <p className="p-4 text-center text-slate-400">No installments split yet.</p>}
            </div>
            {canManageFees && (
              <form onSubmit={handleAddInstallment} className="grid gap-3 border-t pt-4 sm:grid-cols-3 dark:border-slate-800">
                <Input type="number" placeholder="#" value={instForm.installment_no} onChange={(e) => setInstForm((f) => ({ ...f, installment_no: e.target.value }))} required />
                <Input type="date" value={instForm.due_date} onChange={(e) => setInstForm((f) => ({ ...f, due_date: e.target.value }))} required />
                <div className="flex gap-2">
                  <Input type="number" placeholder="Amount" value={instForm.amount_due} onChange={(e) => setInstForm((f) => ({ ...f, amount_due: e.target.value }))} required />
                  <button type="submit" className="rounded-lg bg-blue-900 px-3 text-xs font-semibold text-white">Add</button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
