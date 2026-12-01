import { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, ClipboardCheck, CreditCard, Link2, UsersRound } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Select } from '@/components/forms/FormFields';
import { generateFeeReceiptPdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatCurrency, formatDate, formatPercentage } from '@/utils/formatters';

export function ParentPortalPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();

  const isAdmin = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const [links, setLinks] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentDetails, setStudentDetails] = useState({ attendance: [], results: [], fees: [], payments: [], notices: [] });
  const [loading, setLoading] = useState(true);

  const [linkOpen, setLinkOpen] = useState(false);
  const [parents, setParents] = useState([]);
  const [students, setStudents] = useState([]);
  const [linkForm, setLinkForm] = useState({ parent_id: '', student_id: '', relationship: 'father', is_verified: true });

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      let q = supabase
        .from('parent_students')
        .select(
          '*, parent:parents(id, profile:profiles(full_name, email)), student:students(id, student_code, roll_number, status, profile:profiles(full_name), course:courses(code, name), semester:semesters(name))'
        );

      if (!isAdmin && roleEntities.parent?.id) {
        q = q.eq('parent_id', roleEntities.parent.id).eq('is_verified', true);
      }

      const [res, pRes, sRes] = await Promise.all([
        q,
        isAdmin ? supabase.from('parents').select('id, profile:profiles(full_name, email)') : Promise.resolve({ data: [] }),
        isAdmin ? supabase.from('students').select('id, student_code, profile:profiles(full_name)').is('deleted_at', null) : Promise.resolve({ data: [] }),
      ]);

      const rows = res.data || [];
      setLinks(rows);
      setParents(pRes.data || []);
      setStudents(sRes.data || []);
      if (rows[0]?.student_id && !selectedStudentId) {
        setSelectedStudentId(rows[0].student_id);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, roleEntities.parent?.id, selectedStudentId, toast]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const loadWardData = useCallback(async () => {
    if (!selectedStudentId) return;
    const [attRes, resRes, feeRes, payRes, notRes] = await Promise.all([
      supabase.from('student_attendance').select('*, subject:subjects(code, name)').eq('student_id', selectedStudentId).order('attendance_date', { ascending: false }).limit(60),
      supabase.from('results').select('*, examination:examinations(name), semester:semesters(name)').eq('student_id', selectedStudentId).eq('is_published', true),
      supabase.from('student_fees').select('*, semester:semesters(name)').eq('student_id', selectedStudentId),
      supabase.from('payments').select('*').eq('student_id', selectedStudentId).eq('status', 'verified').order('payment_date', { ascending: false }),
      supabase.from('notices').select('*').order('publish_at', { ascending: false }).limit(6),
    ]);
    setStudentDetails({
      attendance: attRes.data || [],
      results: resRes.data || [],
      fees: feeRes.data || [],
      payments: payRes.data || [],
      notices: notRes.data || [],
    });
  }, [selectedStudentId]);

  useEffect(() => {
    loadWardData();
  }, [loadWardData]);

  const handleLinkStudent = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('parent_students').upsert(
      {
        ...linkForm,
        verified_by: linkForm.is_verified ? profile?.id : null,
        verified_at: linkForm.is_verified ? new Date().toISOString() : null,
      },
      { onConflict: 'parent_id,student_id' }
    );
    if (error) toast.error(error.message);
    else {
      toast.success('Parent-student link verified and saved.');
      setLinkOpen(false);
      loadLinks();
    }
  };

  const activeLink = links.find((l) => l.student_id === selectedStudentId);
  const attTotal = studentDetails.attendance.length;
  const attPresent = studentDetails.attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attPct = attTotal > 0 ? (attPresent / attTotal) * 100 : 0;
  const pendingFees = studentDetails.fees.reduce((acc, f) => acc + Math.max(0, Number(f.net_payable) - Number(f.paid_amount)), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parent Portal"
        description="Restricted strictly to authorized linked students — view attendance, exam results, academic progress, fees & notices."
        actions={
          <div className="flex flex-wrap gap-2">
            {links.length > 0 && (
              <Select value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)} className="w-64 text-xs">
                {links.map((l) => (
                  <option key={l.id} value={l.student_id}>
                    {l.student?.profile?.full_name} ({l.student?.student_code})
                  </option>
                ))}
              </Select>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setLinkForm({ parent_id: parents[0]?.id || '', student_id: students[0]?.id || '', relationship: 'father', is_verified: true });
                  setLinkOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Link2 className="h-4 w-4" /> Link Parent & Student
              </button>
            )}
          </div>
        }
      />

      {!loading && links.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-xs text-slate-500">
          No verified student links found for your account. An administrator must verify your parent-student relationship before academic records become visible.
        </div>
      ) : activeLink ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Student" value={activeLink.student?.profile?.full_name || '—'} subtitle={`${activeLink.student?.course?.code} • ${activeLink.student?.semester?.name}`} icon={UsersRound} tone="blue" />
            <StatCard title="Attendance" value={formatPercentage(attPct)} subtitle={`${attPresent} / ${attTotal} sessions`} icon={ClipboardCheck} tone="emerald" />
            <StatCard title="Latest CGPA" value={studentDetails.results[0]?.cgpa || '—'} subtitle={`${studentDetails.results.length} published exams`} icon={Award} tone="indigo" />
            <StatCard title="Fee Balance" value={formatCurrency(pendingFees)} icon={CreditCard} tone="amber" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold">Published Examination Results</h3>
              {studentDetails.results.length === 0 ? (
                <p className="text-xs text-slate-400">No published results yet.</p>
              ) : (
                <div className="divide-y text-xs dark:divide-slate-800">
                  {studentDetails.results.map((r) => (
                    <div key={r.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold">{r.examination?.name}</p>
                        <p className="text-slate-500">SGPA {r.sgpa} • CGPA {r.cgpa} • {Number(r.percentage).toFixed(2)}%</p>
                      </div>
                      <StatusBadge status={r.status} label={`${r.grade} (${r.status.toUpperCase()})`} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold">Verified Fee Payments & Receipts</h3>
              {studentDetails.payments.length === 0 ? (
                <p className="text-xs text-slate-400">No verified payments recorded yet.</p>
              ) : (
                <div className="divide-y text-xs dark:divide-slate-800">
                  {studentDetails.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold">{p.receipt_no}</p>
                        <p className="text-slate-500">{formatCurrency(p.amount)} • {formatDate(p.payment_date)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          generateFeeReceiptPdf({
                            payment: p,
                            studentFee: studentDetails.fees.find((f) => f.id === p.student_fee_id),
                            student: activeLink.student,
                            collegeInfo: settings,
                          })
                        }
                        className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold hover:bg-slate-200 dark:bg-slate-800"
                      >
                        Receipt PDF
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}

      <Modal open={linkOpen} onClose={() => setLinkOpen(false)} title="Verify & Link Parent to Student">
        <form onSubmit={handleLinkStudent} className="space-y-4">
          <FormField label="Parent Account" required>
            <Select value={linkForm.parent_id} onChange={(e) => setLinkForm((f) => ({ ...f, parent_id: e.target.value }))} required>
              {parents.map((p) => <option key={p.id} value={p.id}>{p.profile?.full_name} ({p.profile?.email})</option>)}
            </Select>
          </FormField>
          <FormField label="Student" required>
            <Select value={linkForm.student_id} onChange={(e) => setLinkForm((f) => ({ ...f, student_id: e.target.value }))} required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.student_code} — {s.profile?.full_name}</option>)}
            </Select>
          </FormField>
          <FormField label="Relationship">
            <Select value={linkForm.relationship} onChange={(e) => setLinkForm((f) => ({ ...f, relationship: e.target.value }))}>
              <option value="father">Father</option>
              <option value="mother">Mother</option>
              <option value="guardian">Guardian</option>
              <option value="other">Other</option>
            </Select>
          </FormField>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={linkForm.is_verified} onChange={(e) => setLinkForm((f) => ({ ...f, is_verified: e.target.checked }))} />
            Mark Parent-Student Linkage as Authorized & Verified
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLinkOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <CheckCircle2 className="h-3.5 w-3.5" /> Save Link
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
