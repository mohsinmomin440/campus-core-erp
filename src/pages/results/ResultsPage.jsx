import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Award, Calculator, CheckCircle2, FileDown, Save } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { computeSemesterResult } from '@/utils/grading';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { generateMarksheetPdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDate } from '@/utils/formatters';

export function ResultsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { settings, gradingScales } = useSettings();
  const toast = useToast();

  const canEnterMarks = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const canPublish = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const [tab, setTab] = useState(canEnterMarks ? 'entry' : 'results');
  const [exams, setExams] = useState([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [examSubjects, setExamSubjects] = useState([]);
  const [selectedExamSubjectId, setSelectedExamSubjectId] = useState('');
  const [rosterMarks, setRosterMarks] = useState([]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadExams = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('examinations')
      .select('*, course:courses(code, name), semester:semesters(id, name)')
      .order('start_date', { ascending: false });
    setExams(data || []);
    if (data?.[0] && !selectedExamId) setSelectedExamId(data[0].id);
    setLoading(false);
  }, [selectedExamId]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) || null,
    [exams, selectedExamId]
  );

  const loadExamData = useCallback(async () => {
    if (!selectedExam) return;
    const [esRes, resRes] = await Promise.all([
      supabase
        .from('exam_subjects')
        .select('*, subject:subjects(id, code, name, credits)')
        .eq('examination_id', selectedExam.id)
        .order('exam_date'),
      supabase
        .from('results')
        .select('*, student:students(id, student_code, roll_number, profile:profiles(full_name), course:courses(code, name)), semester:semesters(name)')
        .eq('examination_id', selectedExam.id)
        .order('percentage', { ascending: false }),
    ]);
    setExamSubjects(esRes.data || []);
    if (esRes.data?.[0]) setSelectedExamSubjectId(esRes.data[0].id);
    setResults(resRes.data || []);
  }, [selectedExam]);

  useEffect(() => {
    loadExamData();
  }, [loadExamData]);

  const loadSubjectMarksRoster = useCallback(async () => {
    if (!selectedExam || !selectedExamSubjectId || !canEnterMarks) return;
    const [stuRes, marksRes] = await Promise.all([
      supabase
        .from('students')
        .select('id, student_code, roll_number, profile:profiles(full_name)')
        .eq('course_id', selectedExam.course_id)
        .eq('current_semester_id', selectedExam.semester_id)
        .is('deleted_at', null)
        .order('roll_number'),
      supabase
        .from('marks')
        .select('*')
        .eq('exam_subject_id', selectedExamSubjectId),
    ]);

    const existingMap = {};
    (marksRes.data || []).forEach((m) => {
      existingMap[m.student_id] = m;
    });

    setRosterMarks(
      (stuRes.data || []).map((s) => {
        const m = existingMap[s.id];
        return {
          student_id: s.id,
          student_code: s.student_code,
          roll_number: s.roll_number,
          full_name: s.profile?.full_name || 'Student',
          internal_marks: m?.internal_marks ?? 0,
          external_marks: m?.external_marks ?? 0,
          practical_marks: m?.practical_marks ?? 0,
          assignment_marks: m?.assignment_marks ?? 0,
          is_absent: m?.is_absent ?? false,
        };
      })
    );
  }, [canEnterMarks, selectedExam, selectedExamSubjectId]);

  useEffect(() => {
    loadSubjectMarksRoster();
  }, [loadSubjectMarksRoster]);

  const handleSaveMarks = async () => {
    if (!selectedExamSubjectId || rosterMarks.length === 0) return;
    const rows = rosterMarks.map((r) => ({
      exam_subject_id: selectedExamSubjectId,
      student_id: r.student_id,
      internal_marks: Number(r.internal_marks || 0),
      external_marks: Number(r.external_marks || 0),
      practical_marks: Number(r.practical_marks || 0),
      assignment_marks: Number(r.assignment_marks || 0),
      is_absent: Boolean(r.is_absent),
      entered_by: profile?.id,
    }));

    const { error } = await supabase
      .from('marks')
      .upsert(rows, { onConflict: 'exam_subject_id,student_id' });

    if (error) toast.error(error.message);
    else toast.success('Subject marks saved.');
  };

  const handleComputeResults = async (publishNow = false) => {
    if (!selectedExam) return;
    try {
      const esIds = examSubjects.map((e) => e.id);
      if (esIds.length === 0) {
        toast.error('No exam subjects configured yet.');
        return;
      }

      const [stuRes, marksRes, priorRes] = await Promise.all([
        supabase
          .from('students')
          .select('id')
          .eq('course_id', selectedExam.course_id)
          .eq('current_semester_id', selectedExam.semester_id)
          .is('deleted_at', null),
        supabase.from('marks').select('*').in('exam_subject_id', esIds),
        supabase
          .from('results')
          .select('student_id, sgpa')
          .neq('examination_id', selectedExam.id)
          .eq('is_published', true),
      ]);

      const marksByStudent = {};
      (marksRes.data || []).forEach((m) => {
        if (!marksByStudent[m.student_id]) marksByStudent[m.student_id] = [];
        marksByStudent[m.student_id].push(m);
      });

      const upsertPayloads = (stuRes.data || []).map((stu) => {
        const stuMarks = marksByStudent[stu.id] || [];
        const entries = examSubjects.map((es) => {
          const m = stuMarks.find((x) => x.exam_subject_id === es.id);
          return {
            subject_id: es.subject_id,
            credits: es.subject?.credits || 4,
            max_marks: es.max_marks,
            passing_marks: es.passing_marks,
            total_marks: m ? m.total_marks : 0,
            is_absent: m ? m.is_absent : true,
          };
        });

        const priorForStu = (priorRes.data || []).filter((p) => p.student_id === stu.id);
        const priorCount = priorForStu.length;
        const priorAvgGpa = priorCount > 0 ? priorForStu.reduce((a, b) => a + Number(b.sgpa), 0) / priorCount : 0;

        const computed = computeSemesterResult({
          subjectEntries: entries,
          scales: gradingScales,
          gradingConfig: settings?.grading_config,
          priorCredits: priorCount * 20,
          priorQualityPoints: priorAvgGpa * priorCount * 20,
        });

        return {
          examination_id: selectedExam.id,
          student_id: stu.id,
          semester_id: selectedExam.semester_id,
          total_obtained: computed.totalObtained,
          total_max: computed.totalMax,
          percentage: computed.percentage,
          sgpa: computed.sgpa,
          cgpa: computed.cgpa,
          grade: computed.grade,
          backlog_count: computed.backlogCount,
          status: computed.status,
          is_published: publishNow,
          published_at: publishNow ? new Date().toISOString() : null,
          published_by: publishNow ? profile?.id : null,
        };
      });

      if (upsertPayloads.length > 0) {
        const { error } = await supabase
          .from('results')
          .upsert(upsertPayloads, { onConflict: 'examination_id,student_id' });
        if (error) throw error;
      }

      if (publishNow) {
        await supabase
          .from('examinations')
          .update({ is_published: true, published_at: new Date().toISOString() })
          .eq('id', selectedExam.id);
      }

      toast.success(
        publishNow
          ? 'Results calculated using institution grading rules and published!'
          : 'Draft SGPA/CGPA & grades calculated!'
      );
      loadExamData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDownloadMarksheet = async (resultRow) => {
    const esIds = examSubjects.map((e) => e.id);
    const { data: stuMarks } = esIds.length
      ? await supabase
          .from('marks')
          .select('*, exam_subject:exam_subjects(max_marks, passing_marks, subject:subjects(code, name))')
          .eq('student_id', resultRow.student_id)
          .in('exam_subject_id', esIds)
      : { data: [] };

    generateMarksheetPdf({
      student: resultRow.student,
      examination: selectedExam,
      result: resultRow,
      marks: stuMarks || [],
      collegeInfo: settings,
    });
  };

  const analyticsData = useMemo(() => {
    const counts = { pass: 0, atkt: 0, fail: 0, withheld: 0 };
    results.forEach((r) => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return [
      { status: 'Pass', count: counts.pass },
      { status: 'ATKT / Backlog', count: counts.atkt },
      { status: 'Fail', count: counts.fail },
    ];
  }, [results]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Results, SGPA/CGPA & Marksheets"
        description={`Configurable grading formula: ${settings?.grading_config?.sgpa_formula || 'credit_weighted'} • Max ATKT: ${settings?.grading_config?.max_atkt_backlogs ?? 2}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} className="w-64 text-xs">
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name} ({ex.course?.code})</option>
              ))}
            </Select>
            {canPublish && (
              <>
                <button type="button" onClick={() => handleComputeResults(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                  <Calculator className="h-3.5 w-3.5" /> Compute Draft
                </button>
                <button type="button" onClick={() => handleComputeResults(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Calculate & Publish
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {canEnterMarks && (
          <button type="button" onClick={() => setTab('entry')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'entry' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
            Marks Entry
          </button>
        )}
        <button type="button" onClick={() => setTab('results')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'results' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Published Results & Marksheets ({results.length})
        </button>
        <button type="button" onClick={() => setTab('analytics')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'analytics' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          Result Analytics & Backlogs
        </button>
      </div>

      {tab === 'entry' && canEnterMarks && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <FormField label="Select Exam Subject" className="min-w-[280px]">
              <Select value={selectedExamSubjectId} onChange={(e) => setSelectedExamSubjectId(e.target.value)}>
                {examSubjects.map((es) => (
                  <option key={es.id} value={es.id}>
                    {es.subject?.code} — {es.subject?.name} (Max {es.max_marks})
                  </option>
                ))}
              </Select>
            </FormField>
            <button type="button" onClick={handleSaveMarks} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <Save className="h-4 w-4" /> Save All Marks
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50">
                  <th className="p-3">Student</th>
                  <th className="p-3">Internal</th>
                  <th className="p-3">External</th>
                  <th className="p-3">Practical</th>
                  <th className="p-3">Assign.</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Absent</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {rosterMarks.map((r, idx) => {
                  const total =
                    Number(r.internal_marks || 0) +
                    Number(r.external_marks || 0) +
                    Number(r.practical_marks || 0) +
                    Number(r.assignment_marks || 0);
                  return (
                    <tr key={r.student_id}>
                      <td className="p-3">
                        <p className="font-semibold">{r.full_name}</p>
                        <p className="text-[11px] text-slate-500">{r.student_code}</p>
                      </td>
                      {['internal_marks', 'external_marks', 'practical_marks', 'assignment_marks'].map((field) => (
                        <td key={field} className="p-2">
                          <Input
                            type="number"
                            min={0}
                            disabled={r.is_absent}
                            value={r[field]}
                            onChange={(e) => {
                              const next = [...rosterMarks];
                              next[idx] = { ...next[idx], [field]: e.target.value };
                              setRosterMarks(next);
                            }}
                            className="w-20 text-xs"
                          />
                        </td>
                      ))}
                      <td className="p-3 font-bold">{r.is_absent ? 'AB' : total}</td>
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={r.is_absent}
                          onChange={(e) => {
                            const next = [...rosterMarks];
                            next[idx] = { ...next[idx], is_absent: e.target.checked };
                            setRosterMarks(next);
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'results' && (
        <DataTable
          loading={loading}
          data={roleEntities.student ? results.filter((r) => r.student_id === roleEntities.student.id) : results}
          totalCount={results.length}
          columns={[
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { id: 'marks', header: 'Total Marks', cell: ({ row }) => `${row.original.total_obtained} / ${row.original.total_max}` },
            { accessorKey: 'percentage', header: '%', cell: ({ row }) => `${Number(row.original.percentage).toFixed(2)}%` },
            { id: 'gpa', header: 'SGPA / CGPA', cell: ({ row }) => `${row.original.sgpa} / ${row.original.cgpa}` },
            { accessorKey: 'grade', header: 'Grade' },
            { accessorKey: 'backlog_count', header: 'Backlogs' },
            { accessorKey: 'status', header: 'Result', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
            {
              id: 'pdf',
              header: 'Marksheet',
              cell: ({ row }) => (
                <button
                  type="button"
                  onClick={() => handleDownloadMarksheet(row.original)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold hover:bg-slate-200 dark:bg-slate-800"
                >
                  <FileDown className="h-3.5 w-3.5" /> PDF
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'analytics' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <Award className="h-4 w-4 text-blue-700" /> Examination Outcome Distribution
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analyticsData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="status" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-semibold">Backlog / ATKT Records</h3>
            <div className="divide-y text-xs dark:divide-slate-800">
              {results.filter((r) => r.backlog_count > 0).map((r) => (
                <div key={r.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-semibold">{r.student?.profile?.full_name}</p>
                    <p className="text-slate-500">{r.student?.student_code} • Published {formatDate(r.published_at)}</p>
                  </div>
                  <StatusBadge status={r.status} label={`${r.backlog_count} Backlog(s)`} />
                </div>
              ))}
              {results.filter((r) => r.backlog_count > 0).length === 0 && (
                <p className="py-6 text-center text-slate-400">Zero backlogs recorded in this examination.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
