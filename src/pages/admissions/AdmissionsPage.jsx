import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, Download, Eye, FileCheck2, UserPlus, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import {
  convertAdmissionToStudent,
  listAdmissions,
  updateAdmissionReview,
} from '@/services/admissionService';
import { listSemesters } from '@/services/academicService';
import { getSignedUrl } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatCurrency, formatDate } from '@/utils/formatters';

export function AdmissionsPage() {
  const { profile, hasRole } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();
  const canConvert = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const { page, pageSize, from, to, setPage, setPageSize, resetPage } = usePagination(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('');

  const [admissions, setAdmissions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [semesters, setSemesters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewDocs, setReviewDocs] = useState([]);
  const [reviewState, setReviewState] = useState({
    documents_verified: false,
    admission_fee_amount: 0,
    admission_fee_status: 'unpaid',
    admission_fee_reference: '',
    review_notes: '',
  });

  const [convertTarget, setConvertTarget] = useState(null);
  const [convertForm, setConvertForm] = useState({
    password: '',
    semester_id: '',
    section: 'A',
    roll_number: '',
    batch: `${new Date().getFullYear()}`,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [admRes, semRes] = await Promise.all([
        listAdmissions({ from, to, status: statusFilter, search: debouncedSearch }),
        listSemesters(),
      ]);
      setAdmissions(admRes.data);
      setTotalCount(admRes.count);
      setSemesters(semRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, from, statusFilter, to]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openReview = async (adm) => {
    setReviewTarget(adm);
    setReviewState({
      documents_verified: adm.documents_verified,
      admission_fee_amount: adm.admission_fee_amount || 0,
      admission_fee_status: adm.admission_fee_status || 'unpaid',
      admission_fee_reference: adm.admission_fee_reference || '',
      review_notes: adm.review_notes || '',
    });
    const { data } = await supabase.from('student_documents').select('*').eq('admission_id', adm.id);
    setReviewDocs(data || []);
  };

  const handleReviewAction = async (nextStatus) => {
    if (!reviewTarget) return;
    try {
      await updateAdmissionReview(reviewTarget.id, {
        ...reviewState,
        admission_fee_amount: Number(reviewState.admission_fee_amount || 0),
        status: nextStatus,
        reviewed_by: profile?.id,
      });
      toast.success(`Application marked as ${nextStatus}.`);
      setReviewTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConvert = async (e) => {
    e.preventDefault();
    if (!convertTarget) return;
    try {
      const res = await convertAdmissionToStudent({
        admissionId: convertTarget.id,
        password: convertForm.password,
        semesterId: convertForm.semester_id,
        section: convertForm.section,
        rollNumber: convertForm.roll_number,
        batch: convertForm.batch,
      });
      toast.success(`Converted to Student ${res.student_code}!`);
      setConvertTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const exportAdmissionsExcel = () => {
    exportToExcel({
      sheetName: 'Admissions',
      filename: 'campuscore_admissions.xlsx',
      columns: [
        { header: 'App No', key: 'appNo', width: 20 },
        { header: 'Applicant Name', key: 'name', width: 26 },
        { header: 'Email', key: 'email', width: 26 },
        { header: 'Course', key: 'course', width: 16 },
        { header: 'Score %', key: 'pct', width: 12 },
        { header: 'Fee Status', key: 'fee', width: 16 },
        { header: 'Status', key: 'status', width: 16 },
      ],
      rows: admissions.map((a) => ({
        appNo: a.application_no,
        name: a.full_name,
        email: a.email,
        course: a.course?.code || '',
        pct: a.previous_percentage ?? '',
        fee: a.admission_fee_status,
        status: a.status,
      })),
    });
  };

  const exportAdmissionsPdf = () => {
    generateReportTablePdf({
      title: 'Admissions Pipeline Report',
      collegeInfo: settings,
      filename: 'campuscore_admissions.pdf',
      columns: ['Application No', 'Applicant', 'Course', 'Prev %', 'Fee Status', 'Status'],
      rows: admissions.map((a) => [
        a.application_no,
        a.full_name,
        a.course?.code || '—',
        `${a.previous_percentage ?? '—'}%`,
        a.admission_fee_status,
        a.status,
      ]),
    });
  };

  const columns = [
    { accessorKey: 'application_no', header: 'App No' },
    {
      id: 'applicant',
      header: 'Applicant',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{row.original.full_name}</p>
          <p className="text-[11px] text-slate-500">{row.original.email} • {row.original.phone}</p>
        </div>
      ),
    },
    {
      id: 'course',
      header: 'Program',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium">{row.original.course?.code} ({row.original.department?.code})</p>
          <p className="text-slate-500">Prev Score: {row.original.previous_percentage ?? '—'}%</p>
        </div>
      ),
    },
    {
      id: 'fee',
      header: 'Admission Fee',
      cell: ({ row }) => (
        <div className="space-y-1 text-xs">
          <StatusBadge status={row.original.admission_fee_status} />
          <p className="text-slate-500">{formatCurrency(row.original.admission_fee_amount)}</p>
        </div>
      ),
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: 'created_at', header: 'Applied', cell: ({ row }) => formatDate(row.original.created_at) },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openReview(row.original)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
            title="Review & Verify Documents"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canConvert && row.original.status === 'approved' && !row.original.converted_student_id && (
            <button
              type="button"
              onClick={() => {
                setConvertTarget(row.original);
                setConvertForm({
                  password: `Campus@${Math.floor(1000 + Math.random() * 9000)}`,
                  semester_id: semesters.find((s) => s.course_id === row.original.course_id)?.id || '',
                  section: 'A',
                  roll_number: '',
                  batch: `${new Date().getFullYear()}`,
                });
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            >
              <UserPlus className="h-3.5 w-3.5" /> Convert
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admission Management"
        description="Verify applicant documents, track admission fees, approve or reject applications, and convert approved applicants into active students."
        actions={
          <>
            <button type="button" onClick={exportAdmissionsExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={exportAdmissionsPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
          </>
        }
      />

      <DataTable
        data={admissions}
        columns={columns}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          resetPage();
        }}
        searchPlaceholder="Search application number, name or email..."
        loading={loading}
        error={error}
        onRetry={loadData}
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              resetPage();
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="converted">Converted</option>
          </select>
        }
      />

      {/* Review Modal */}
      <Modal open={Boolean(reviewTarget)} onClose={() => setReviewTarget(null)} title={`Review Application ${reviewTarget?.application_no || ''}`} size="lg">
        {reviewTarget && (
          <div className="space-y-5 text-xs">
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 dark:bg-slate-800/60">
              <p><strong>Applicant:</strong> {reviewTarget.full_name}</p>
              <p><strong>Email / Phone:</strong> {reviewTarget.email} / {reviewTarget.phone}</p>
              <p><strong>Program:</strong> {reviewTarget.course?.name} ({reviewTarget.department?.name})</p>
              <p><strong>Qualification:</strong> {reviewTarget.previous_qualification} ({reviewTarget.previous_percentage}%)</p>
              <p><strong>Guardian:</strong> {reviewTarget.guardian_name} ({reviewTarget.guardian_phone})</p>
              <p><strong>Status:</strong> <StatusBadge status={reviewTarget.status} /></p>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 font-semibold uppercase text-slate-500">
                <FileCheck2 className="h-4 w-4" /> Submitted Documents ({reviewDocs.length})
              </h4>
              {reviewDocs.length === 0 ? (
                <p className="text-slate-400">No documents attached.</p>
              ) : (
                <div className="space-y-1.5">
                  {reviewDocs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded-lg border px-3 py-2 dark:border-slate-800">
                      <span>{d.document_name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const url = await getSignedUrl(STORAGE_BUCKETS.ADMISSION_DOCUMENTS, d.file_path);
                          if (url) window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        Inspect Document
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Admission Fee (INR)">
                <Input type="number" value={reviewState.admission_fee_amount} onChange={(e) => setReviewState((s) => ({ ...s, admission_fee_amount: e.target.value }))} />
              </FormField>
              <FormField label="Fee Status">
                <Select value={reviewState.admission_fee_status} onChange={(e) => setReviewState((s) => ({ ...s, admission_fee_status: e.target.value }))}>
                  <option value="unpaid">Unpaid</option>
                  <option value="pending_verification">Pending Verification</option>
                  <option value="paid">Paid / Verified</option>
                  <option value="waived">Waived</option>
                </Select>
              </FormField>
              <FormField label="Reference No">
                <Input value={reviewState.admission_fee_reference} onChange={(e) => setReviewState((s) => ({ ...s, admission_fee_reference: e.target.value }))} />
              </FormField>
            </div>

            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={reviewState.documents_verified}
                onChange={(e) => setReviewState((s) => ({ ...s, documents_verified: e.target.checked }))}
              />
              Mark Physical / Scanned Documents as Verified
            </label>

            <FormField label="Review Notes">
              <Textarea rows={2} value={reviewState.review_notes} onChange={(e) => setReviewState((s) => ({ ...s, review_notes: e.target.value }))} />
            </FormField>

            {reviewTarget.status !== 'converted' && (
              <div className="flex flex-wrap justify-end gap-2 border-t pt-4 dark:border-slate-800">
                <button type="button" onClick={() => handleReviewAction('under_review')} className="rounded-lg border px-3.5 py-2 font-semibold">
                  Save Review
                </button>
                <button type="button" onClick={() => handleReviewAction('rejected')} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3.5 py-2 font-semibold text-white">
                  <XCircle className="h-4 w-4" /> Reject
                </button>
                <button type="button" onClick={() => handleReviewAction('approved')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white">
                  <CheckCircle className="h-4 w-4" /> Approve Application
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Convert to Student Modal */}
      <Modal open={Boolean(convertTarget)} onClose={() => setConvertTarget(null)} title="Convert Approved Application to Student">
        {convertTarget && (
          <form onSubmit={handleConvert} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Converting <strong>{convertTarget.full_name}</strong> ({convertTarget.application_no}) will provision their login account, Student ID, enrollment, and fee ledger.
            </p>
            <FormField label="Starting Semester" required>
              <Select value={convertForm.semester_id} onChange={(e) => setConvertForm((f) => ({ ...f, semester_id: e.target.value }))} required>
                <option value="">Select semester...</option>
                {semesters.filter((s) => s.course_id === convertTarget.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Section" required><Input value={convertForm.section} onChange={(e) => setConvertForm((f) => ({ ...f, section: e.target.value }))} /></FormField>
              <FormField label="Roll Number"><Input value={convertForm.roll_number} onChange={(e) => setConvertForm((f) => ({ ...f, roll_number: e.target.value }))} /></FormField>
              <FormField label="Batch"><Input value={convertForm.batch} onChange={(e) => setConvertForm((f) => ({ ...f, batch: e.target.value }))} /></FormField>
              <FormField label="Initial Student Password" required><Input value={convertForm.password} onChange={(e) => setConvertForm((f) => ({ ...f, password: e.target.value }))} /></FormField>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConvertTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Convert to Student</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
