import { useCallback, useEffect, useState } from 'react';
import { BadgeDollarSign, CheckCircle2, Plus, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { listAcademicYears } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatCurrency } from '@/utils/formatters';

export function ScholarshipsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [tab, setTab] = useState('programs');
  const [programs, setPrograms] = useState([]);
  const [applications, setApplications] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [progOpen, setProgOpen] = useState(false);
  const [progForm, setProgForm] = useState({
    name: '',
    category: 'merit',
    description: '',
    amount_type: 'fixed',
    amount_value: 10000,
    min_percentage: 75,
    academic_year_id: '',
  });

  const [applyTarget, setApplyTarget] = useState(null);
  const [applyForm, setApplyForm] = useState({ statement: '' });
  const [docFile, setDocFile] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, aRes, yRes] = await Promise.all([
        supabase.from('scholarships').select('*, academic_year:academic_years(name)').order('created_at', { ascending: false }),
        supabase
          .from('scholarship_applications')
          .select('*, scholarship:scholarships(name, category, amount_type, amount_value), student:students(student_code, profile:profiles(full_name))')
          .order('created_at', { ascending: false }),
        listAcademicYears(),
      ]);
      setPrograms(pRes.data || []);
      setApplications(aRes.data || []);
      setYears(yRes);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateProgram = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('scholarships').insert({
      ...progForm,
      amount_value: Number(progForm.amount_value),
      min_percentage: Number(progForm.min_percentage || 0),
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Scholarship category created.');
      setProgOpen(false);
      loadData();
    }
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!applyTarget || !roleEntities.student?.id) return;
    try {
      let docPath = null;
      if (docFile) {
        docPath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.STUDENT_DOCUMENTS,
          folder: profile.id,
          file: docFile,
        });
      }
      const { error } = await supabase.from('scholarship_applications').insert({
        scholarship_id: applyTarget.id,
        student_id: roleEntities.student.id,
        academic_year_id: applyTarget.academic_year_id,
        statement: applyForm.statement,
        supporting_doc_path: docPath,
        status: 'applied',
      });
      if (error) throw error;
      toast.success('Scholarship application submitted.');
      setApplyTarget(null);
      setDocFile(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleApprove = async (app) => {
    const amount = Number(app.scholarship?.amount_value || 0);
    const { error } = await supabase.rpc('approve_scholarship_application', {
      p_application_id: app.id,
      p_awarded_amount: amount,
      p_notes: 'Verified and adjusted against student fee ledger.',
    });
    if (error) toast.error(error.message);
    else {
      toast.success('Scholarship approved and applied to student fee ledger!');
      loadData();
    }
  };

  const handleReject = async (appId) => {
    const { error } = await supabase
      .from('scholarship_applications')
      .update({ status: 'rejected', reviewed_by: profile?.id, reviewed_at: new Date().toISOString() })
      .eq('id', appId);
    if (error) toast.error(error.message);
    else {
      toast.info('Application rejected.');
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scholarship Management"
        description="Manage scholarship categories, student eligibility, document verification, and automatic fee adjustments."
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setProgForm({
                  name: '',
                  category: 'merit',
                  description: '',
                  amount_type: 'fixed',
                  amount_value: 10000,
                  min_percentage: 75,
                  academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                });
                setProgOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> New Scholarship
            </button>
          )
        }
      />

      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <button type="button" onClick={() => setTab('programs')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'programs' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Scholarship Schemes ({programs.length})
        </button>
        <button type="button" onClick={() => setTab('applications')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'applications' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Applications & Awards ({applications.length})
        </button>
      </div>

      {tab === 'programs' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {programs.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BadgeDollarSign className="h-5 w-5 text-emerald-600" />
                  <h3 className="text-sm font-bold">{p.name}</h3>
                </div>
                <StatusBadge status="active" label={p.category.replace('_', ' ')} />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{p.description || 'Institutional aid program.'}</p>
              <div className="mt-4 flex items-center justify-between text-xs font-semibold">
                <span>
                  Award: {p.amount_type === 'fixed' ? formatCurrency(p.amount_value) : `${p.amount_value}%`}
                </span>
                <span className="text-slate-500">Min {p.min_percentage}%</span>
              </div>
              {isStudent && p.is_active && (
                <button
                  type="button"
                  onClick={() => setApplyTarget(p)}
                  className="mt-4 w-full rounded-lg bg-blue-900 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Apply Now
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'applications' && (
        <DataTable
          loading={loading}
          data={applications}
          totalCount={applications.length}
          columns={[
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { id: 'sch', header: 'Scholarship', cell: ({ row }) => row.original.scholarship?.name },
            { accessorKey: 'awarded_amount', header: 'Awarded', cell: ({ row }) => formatCurrency(row.original.awarded_amount) },
            {
              id: 'doc',
              header: 'Document',
              cell: ({ row }) =>
                row.original.supporting_doc_path ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await getSignedUrl(STORAGE_BUCKETS.STUDENT_DOCUMENTS, row.original.supporting_doc_path);
                      if (url) window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View Doc
                  </button>
                ) : (
                  '—'
                ),
            },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            ...(canManage
              ? [
                  {
                    id: 'act',
                    header: 'Decision',
                    cell: ({ row }) =>
                      row.original.status === 'applied' || row.original.status === 'verified' ? (
                        <div className="flex gap-1.5">
                          <button type="button" onClick={() => handleApprove(row.original)} className="rounded bg-emerald-600 p-1 text-white" title="Approve & Credit Fee Ledger">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => handleReject(row.original.id)} className="rounded bg-rose-600 p-1 text-white" title="Reject">
                            <XCircle className="h-3.5 w-3.5" />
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

      <Modal open={progOpen} onClose={() => setProgOpen(false)} title="Create Scholarship Category">
        <form onSubmit={handleCreateProgram} className="space-y-4">
          <FormField label="Scholarship Name" required><Input value={progForm.name} onChange={(e) => setProgForm((f) => ({ ...f, name: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Category">
              <Select value={progForm.category} onChange={(e) => setProgForm((f) => ({ ...f, category: e.target.value }))}>
                <option value="merit">Merit-Based</option>
                <option value="need_based">Need-Based</option>
                <option value="sports">Sports</option>
                <option value="minority">Minority</option>
                <option value="government">Government</option>
                <option value="institutional">Institutional</option>
              </Select>
            </FormField>
            <FormField label="Academic Year">
              <Select value={progForm.academic_year_id} onChange={(e) => setProgForm((f) => ({ ...f, academic_year_id: e.target.value }))}>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Amount Type">
              <Select value={progForm.amount_type} onChange={(e) => setProgForm((f) => ({ ...f, amount_type: e.target.value }))}>
                <option value="fixed">Fixed INR</option>
                <option value="percentage">Percentage</option>
              </Select>
            </FormField>
            <FormField label="Value" required><Input type="number" value={progForm.amount_value} onChange={(e) => setProgForm((f) => ({ ...f, amount_value: e.target.value }))} required /></FormField>
          </div>
          <FormField label="Minimum Eligibility (%)"><Input type="number" value={progForm.min_percentage} onChange={(e) => setProgForm((f) => ({ ...f, min_percentage: e.target.value }))} /></FormField>
          <FormField label="Description"><Textarea rows={2} value={progForm.description} onChange={(e) => setProgForm((f) => ({ ...f, description: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProgOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(applyTarget)} onClose={() => setApplyTarget(null)} title={`Apply: ${applyTarget?.name || ''}`}>
        <form onSubmit={handleApply} className="space-y-4">
          <FormField label="Eligibility Statement / Justification" required>
            <Textarea rows={3} value={applyForm.statement} onChange={(e) => setApplyForm({ statement: e.target.value })} required />
          </FormField>
          <FileUpload label="Supporting Document (Income/Merit Certificate)" value={docFile} onChange={setDocFile} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApplyTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Submit Application</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
