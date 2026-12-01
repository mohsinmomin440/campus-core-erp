import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Plus, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { listCourses, listSemesters, listSubjects } from '@/services/academicService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import { ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function AssignmentsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [attachFile, setAttachFile] = useState(null);
  const [form, setForm] = useState({
    course_id: '',
    semester_id: '',
    subject_id: '',
    title: '',
    instructions: '',
    max_marks: 20,
    due_at: '',
    allow_late_submission: true,
  });

  const [submitTarget, setSubmitTarget] = useState(null);
  const [subText, setSubText] = useState('');
  const [subFile, setSubFile] = useState(null);

  const [evalTarget, setEvalTarget] = useState(null);
  const [evalForm, setEvalForm] = useState({ marks_obtained: 0, feedback: '', status: 'evaluated' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, sRes, crs, sems, subs] = await Promise.all([
        supabase
          .from('assignments')
          .select('*, subject:subjects(code, name), course:courses(code), semester:semesters(name)')
          .order('due_at', { ascending: false }),
        supabase
          .from('assignment_submissions')
          .select('*, assignment:assignments(title, max_marks), student:students(student_code, profile:profiles(full_name))')
          .order('submitted_at', { ascending: false }),
        listCourses(),
        listSemesters(),
        listSubjects(),
      ]);
      setAssignments(aRes.data || []);
      setSubmissions(sRes.data || []);
      setCourses(crs);
      setSemesters(sems);
      setSubjects(subs);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateAssignment = async (e) => {
    e.preventDefault();
    try {
      let facultyId = roleEntities.faculty?.id;
      if (!facultyId) {
        const { data: fac } = await supabase.from('faculty').select('id').limit(1).maybeSingle();
        facultyId = fac?.id;
      }
      if (!facultyId) {
        toast.error('Faculty record required to create assignment.');
        return;
      }

      let attachmentPath = null;
      if (attachFile) {
        attachmentPath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.ASSIGNMENT_FILES,
          folder: profile.id,
          file: attachFile,
        });
      }

      const { error } = await supabase.from('assignments').insert({
        ...form,
        faculty_id: facultyId,
        max_marks: Number(form.max_marks),
        attachment_path: attachmentPath,
      });
      if (error) throw error;
      toast.success('Assignment published.');
      setCreateOpen(false);
      setAttachFile(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSubmitWork = async (e) => {
    e.preventDefault();
    if (!submitTarget || !roleEntities.student?.id) return;
    try {
      let filePath = null;
      if (subFile) {
        filePath = await uploadToBucket({
          bucket: STORAGE_BUCKETS.ASSIGNMENT_SUBMISSIONS,
          folder: profile.id,
          file: subFile,
        });
      }
      const isLate = new Date() > new Date(submitTarget.due_at);
      const { error } = await supabase.from('assignment_submissions').upsert(
        {
          assignment_id: submitTarget.id,
          student_id: roleEntities.student.id,
          submission_text: subText,
          file_path: filePath,
          is_late: isLate,
          status: 'submitted',
          submitted_at: new Date().toISOString(),
        },
        { onConflict: 'assignment_id,student_id' }
      );
      if (error) throw error;
      toast.success(isLate ? 'Submitted (marked as late).' : 'Assignment submitted on time!');
      setSubmitTarget(null);
      setSubFile(null);
      setSubText('');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleEvaluate = async (e) => {
    e.preventDefault();
    if (!evalTarget) return;
    const { error } = await supabase
      .from('assignment_submissions')
      .update({
        marks_obtained: Number(evalForm.marks_obtained),
        feedback: evalForm.feedback,
        status: evalForm.status,
        evaluated_by: profile?.id,
        evaluated_at: new Date().toISOString(),
      })
      .eq('id', evalTarget.id);
    if (error) toast.error(error.message);
    else {
      toast.success('Submission evaluated.');
      setEvalTarget(null);
      loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignment Management"
        description="Publish subject assignments with deadlines and attachments, collect student submissions, track late uploads, and evaluate with feedback."
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  course_id: courses[0]?.id || '',
                  semester_id: semesters[0]?.id || '',
                  subject_id: subjects[0]?.id || '',
                  title: '',
                  instructions: '',
                  max_marks: 20,
                  due_at: '',
                  allow_late_submission: true,
                });
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Create Assignment
            </button>
          )
        }
      />

      <DataTable
        loading={loading}
        data={assignments}
        totalCount={assignments.length}
        columns={[
          {
            id: 'title',
            header: 'Assignment',
            cell: ({ row }) => (
              <div>
                <p className="font-semibold">{row.original.title}</p>
                <p className="line-clamp-1 text-[11px] text-slate-500">{row.original.instructions}</p>
              </div>
            ),
          },
          { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} (${row.original.course?.code})` },
          { accessorKey: 'max_marks', header: 'Max Marks' },
          { accessorKey: 'due_at', header: 'Deadline', cell: ({ row }) => formatDateTime(row.original.due_at) },
          {
            id: 'act',
            header: 'Actions',
            cell: ({ row }) => (
              <div className="flex items-center gap-2">
                {row.original.attachment_path && (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await getSignedUrl(STORAGE_BUCKETS.ASSIGNMENT_FILES, row.original.attachment_path);
                      if (url) window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold dark:border-slate-700"
                  >
                    <Download className="h-3 w-3" /> Brief
                  </button>
                )}
                {isStudent && (
                  <button
                    type="button"
                    onClick={() => setSubmitTarget(row.original)}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    <Upload className="h-3 w-3" /> Submit
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="h-4 w-4 text-blue-700" /> Submissions & Evaluation Queue ({submissions.length})
        </h2>
        <DataTable
          loading={loading}
          data={submissions}
          totalCount={submissions.length}
          columns={[
            { id: 'ass', header: 'Assignment', cell: ({ row }) => row.original.assignment?.title },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'submitted_at', header: 'Submitted', cell: ({ row }) => formatDateTime(row.original.submitted_at) },
            {
              id: 'late',
              header: 'Timeliness',
              cell: ({ row }) => <StatusBadge status={row.original.is_late ? 'late' : 'active'} label={row.original.is_late ? 'Late' : 'On Time'} />,
            },
            {
              id: 'marks',
              header: 'Marks',
              cell: ({ row }) =>
                row.original.marks_obtained !== null
                  ? `${row.original.marks_obtained} / ${row.original.assignment?.max_marks}`
                  : 'Pending',
            },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            {
              id: 'actions',
              header: 'Action',
              cell: ({ row }) => (
                <div className="flex items-center gap-2">
                  {row.original.file_path && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = await getSignedUrl(STORAGE_BUCKETS.ASSIGNMENT_SUBMISSIONS, row.original.file_path);
                        if (url) window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View Work
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEvalTarget(row.original);
                        setEvalForm({
                          marks_obtained: row.original.marks_obtained ?? 0,
                          feedback: row.original.feedback || '',
                          status: 'evaluated',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Grade
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Assignment" size="lg">
        <form onSubmit={handleCreateAssignment} className="space-y-4">
          <FormField label="Assignment Title" required><Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Course"><Select value={form.course_id} onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value }))}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</Select></FormField>
            <FormField label="Semester"><Select value={form.semester_id} onChange={(e) => setForm((f) => ({ ...f, semester_id: e.target.value }))}>{semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></FormField>
            <FormField label="Subject"><Select value={form.subject_id} onChange={(e) => setForm((f) => ({ ...f, subject_id: e.target.value }))}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</Select></FormField>
          </div>
          <FormField label="Instructions" required><Textarea rows={3} value={form.instructions} onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))} required /></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Max Marks" required><Input type="number" value={form.max_marks} onChange={(e) => setForm((f) => ({ ...f, max_marks: e.target.value }))} required /></FormField>
            <FormField label="Deadline" required><Input type="datetime-local" value={form.due_at} onChange={(e) => setForm((f) => ({ ...f, due_at: e.target.value }))} required /></FormField>
          </div>
          <FileUpload label="Attachment (Optional)" value={attachFile} onChange={setAttachFile} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Publish</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(submitTarget)} onClose={() => setSubmitTarget(null)} title={`Submit: ${submitTarget?.title || ''}`}>
        <form onSubmit={handleSubmitWork} className="space-y-4">
          <FormField label="Submission Notes">
            <Textarea rows={3} value={subText} onChange={(e) => setSubText(e.target.value)} placeholder="Add notes or answer summary..." />
          </FormField>
          <FileUpload label="Upload Assignment File" value={subFile} onChange={setSubFile} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubmitTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Submit Assignment</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(evalTarget)} onClose={() => setEvalTarget(null)} title="Evaluate Student Submission">
        {evalTarget && (
          <form onSubmit={handleEvaluate} className="space-y-4">
            <FormField label={`Marks (Max ${evalTarget.assignment?.max_marks})`} required>
              <Input type="number" min={0} max={evalTarget.assignment?.max_marks} value={evalForm.marks_obtained} onChange={(e) => setEvalForm((f) => ({ ...f, marks_obtained: e.target.value }))} required />
            </FormField>
            <FormField label="Status">
              <Select value={evalForm.status} onChange={(e) => setEvalForm((f) => ({ ...f, status: e.target.value }))}>
                <option value="evaluated">Evaluated</option>
                <option value="resubmit_requested">Request Resubmission</option>
              </Select>
            </FormField>
            <FormField label="Faculty Feedback">
              <Textarea rows={3} value={evalForm.feedback} onChange={(e) => setEvalForm((f) => ({ ...f, feedback: e.target.value }))} />
            </FormField>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEvalTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Grade</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
