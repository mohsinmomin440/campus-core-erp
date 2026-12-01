import { useCallback, useEffect, useState } from 'react';
import { Clock, HelpCircle, Play, Plus, Send } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { listCourses, listSemesters, listSubjects } from '@/services/academicService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { ROLES } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function QuizzesPage() {
  const { hasRole, roleEntities } = useAuth();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [quizzes, setQuizzes] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [quizForm, setQuizForm] = useState({
    course_id: '',
    semester_id: '',
    subject_id: '',
    title: '',
    description: '',
    duration_minutes: 20,
    max_attempts: 1,
    start_at: '',
    end_at: '',
    is_published: true,
  });

  const [qBuilderTarget, setQBuilderTarget] = useState(null);
  const [existingQuestions, setExistingQuestions] = useState([]);
  const [qForm, setQForm] = useState({
    question_text: '',
    question_type: 'mcq',
    marks: 1,
    options: ['', '', '', ''],
    correctIdx: 0,
  });

  // Live Quiz Player State
  const [activeAttempt, setActiveAttempt] = useState(null);
  const [playerQuestions, setPlayerQuestions] = useState([]);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [qzRes, attRes, crs, sems, subs] = await Promise.all([
        supabase
          .from('quizzes')
          .select('*, subject:subjects(code, name), course:courses(code), semester:semesters(name)')
          .order('start_at', { ascending: false }),
        supabase
          .from('quiz_attempts')
          .select('*, quiz:quizzes(title), student:students(student_code, profile:profiles(full_name))')
          .order('created_at', { ascending: false }),
        listCourses(),
        listSemesters(),
        listSubjects(),
      ]);
      setQuizzes(qzRes.data || []);
      setAttempts(attRes.data || []);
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

  const submitLiveQuiz = useCallback(async () => {
    if (!activeAttempt) return;
    const payload = Object.entries(selectedAnswers).map(([question_id, selected_option_id]) => ({
      question_id,
      selected_option_id,
    }));
    const { data, error } = await supabase.rpc('submit_quiz_attempt', {
      p_attempt_id: activeAttempt.attempt.id,
      p_answers: payload,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Quiz graded automatically! Score: ${data.score} / ${data.max_score}`);
      setActiveAttempt(null);
      setPlayerQuestions([]);
      setSelectedAnswers({});
      loadAll();
    }
  }, [activeAttempt, loadAll, selectedAnswers, toast]);

  useEffect(() => {
    if (!activeAttempt || secondsLeft <= 0) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          submitLiveQuiz();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [activeAttempt, secondsLeft, submitLiveQuiz]);

  const handleCreateQuiz = async (e) => {
    e.preventDefault();
    let facultyId = roleEntities.faculty?.id;
    if (!facultyId) {
      const { data: fac } = await supabase.from('faculty').select('id').limit(1).maybeSingle();
      facultyId = fac?.id;
    }
    if (!facultyId) {
      toast.error('Faculty record required to create quizzes.');
      return;
    }
    const { data, error } = await supabase
      .from('quizzes')
      .insert({
        ...quizForm,
        faculty_id: facultyId,
        duration_minutes: Number(quizForm.duration_minutes),
        max_attempts: Number(quizForm.max_attempts),
      })
      .select()
      .single();
    if (error) toast.error(error.message);
    else {
      toast.success('Quiz created. Add questions now.');
      setCreateOpen(false);
      openQuestionBuilder(data);
      loadAll();
    }
  };

  const openQuestionBuilder = async (quiz) => {
    setQBuilderTarget(quiz);
    const { data } = await supabase
      .from('quiz_questions')
      .select('*, options:quiz_options(*)')
      .eq('quiz_id', quiz.id)
      .order('sort_order');
    setExistingQuestions(data || []);
  };

  const handleAddQuestion = async (e) => {
    e.preventDefault();
    if (!qBuilderTarget) return;
    try {
      const { data: qRow, error: qErr } = await supabase
        .from('quiz_questions')
        .insert({
          quiz_id: qBuilderTarget.id,
          question_text: qForm.question_text,
          question_type: qForm.question_type,
          marks: Number(qForm.marks),
          sort_order: existingQuestions.length + 1,
        })
        .select()
        .single();
      if (qErr) throw qErr;

      const opts =
        qForm.question_type === 'true_false'
          ? ['True', 'False'].map((txt, idx) => ({
              question_id: qRow.id,
              option_text: txt,
              is_correct: idx === Number(qForm.correctIdx),
              sort_order: idx + 1,
            }))
          : qForm.options
              .map((txt, idx) => ({
                question_id: qRow.id,
                option_text: txt.trim(),
                is_correct: idx === Number(qForm.correctIdx),
                sort_order: idx + 1,
              }))
              .filter((o) => o.option_text);

      const { error: oErr } = await supabase.from('quiz_options').insert(opts);
      if (oErr) throw oErr;

      await supabase
        .from('quizzes')
        .update({ total_marks: Number(qBuilderTarget.total_marks || 0) + Number(qForm.marks) })
        .eq('id', qBuilderTarget.id);

      setQForm({ question_text: '', question_type: 'mcq', marks: 1, options: ['', '', '', ''], correctIdx: 0 });
      toast.success('Question added to bank.');
      openQuestionBuilder(qBuilderTarget);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStartQuiz = async (quiz) => {
    if (!roleEntities.student?.id) return;
    try {
      const { data: questions, error: qErr } = await supabase.rpc('get_quiz_questions_for_student', {
        p_quiz_id: quiz.id,
      });
      if (qErr) throw qErr;

      const existingCount = attempts.filter(
        (a) => a.quiz_id === quiz.id && a.student_id === roleEntities.student.id
      ).length;

      if (existingCount >= quiz.max_attempts) {
        toast.error('Maximum attempts reached for this quiz.');
        return;
      }

      const { data: attRow, error: aErr } = await supabase
        .from('quiz_attempts')
        .insert({
          quiz_id: quiz.id,
          student_id: roleEntities.student.id,
          attempt_number: existingCount + 1,
          max_score: quiz.total_marks || 0,
          status: 'in_progress',
        })
        .select()
        .single();
      if (aErr) throw aErr;

      setPlayerQuestions(questions || []);
      setActiveAttempt({ quiz, attempt: attRow });
      setSecondsLeft(quiz.duration_minutes * 60);
      setSelectedAnswers({});
    } catch (err) {
      toast.error(err.message);
    }
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Online Quiz Management"
        description="Question bank (MCQ & True/False), timed scheduling, attempt limits, and secure server-side auto-evaluation."
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setQuizForm({
                  course_id: courses[0]?.id || '',
                  semester_id: semesters[0]?.id || '',
                  subject_id: subjects[0]?.id || '',
                  title: '',
                  description: '',
                  duration_minutes: 20,
                  max_attempts: 1,
                  start_at: '',
                  end_at: '',
                  is_published: true,
                });
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Create Quiz
            </button>
          )
        }
      />

      {activeAttempt && (
        <div className="rounded-2xl border-2 border-blue-600 bg-white p-6 shadow-lg dark:bg-slate-900">
          <div className="mb-5 flex items-center justify-between border-b pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold">{activeAttempt.quiz.title}</h2>
              <p className="text-xs text-slate-500">Attempt #{activeAttempt.attempt.attempt_number}</p>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-1.5 text-sm font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <Clock className="h-4 w-4" />
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </div>
          </div>

          <div className="space-y-5">
            {playerQuestions.map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-sm font-semibold">
                  {idx + 1}. {q.question_text}{' '}
                  <span className="text-xs font-normal text-slate-500">({q.marks} marks)</span>
                </p>
                <div className="mt-3 space-y-2">
                  {(q.options || []).map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                        selectedAnswers[q.id] === opt.id
                          ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={selectedAnswers[q.id] === opt.id}
                        onChange={() => setSelectedAnswers((a) => ({ ...a, [q.id]: opt.id }))}
                      />
                      <span>{opt.option_text}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={submitLiveQuiz}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Send className="h-4 w-4" /> Submit Quiz for Auto-Evaluation
            </button>
          </div>
        </div>
      )}

      <DataTable
        loading={loading}
        data={quizzes}
        totalCount={quizzes.length}
        columns={[
          { accessorKey: 'title', header: 'Quiz Title' },
          { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} — ${row.original.subject?.name}` },
          { id: 'dur', header: 'Duration / Attempts', cell: ({ row }) => `${row.original.duration_minutes} mins • Max ${row.original.max_attempts}` },
          { accessorKey: 'total_marks', header: 'Marks' },
          { id: 'window', header: 'Schedule', cell: ({ row }) => `${formatDateTime(row.original.start_at)} → ${formatDateTime(row.original.end_at)}` },
          {
            id: 'actions',
            header: 'Actions',
            cell: ({ row }) => (
              <div className="flex items-center gap-2">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openQuestionBuilder(row.original)}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                  >
                    <HelpCircle className="h-3.5 w-3.5" /> Questions
                  </button>
                )}
                {isStudent && row.original.is_published && (
                  <button
                    type="button"
                    onClick={() => handleStartQuiz(row.original)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    <Play className="h-3.5 w-3.5" /> Attempt
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Quiz Results & Attempt Performance ({attempts.length})</h2>
        <DataTable
          loading={loading}
          data={attempts}
          totalCount={attempts.length}
          columns={[
            { id: 'qz', header: 'Quiz', cell: ({ row }) => row.original.quiz?.title },
            { id: 'stu', header: 'Student', cell: ({ row }) => `${row.original.student?.student_code} — ${row.original.student?.profile?.full_name}` },
            { accessorKey: 'attempt_number', header: 'Attempt #' },
            { id: 'score', header: 'Score', cell: ({ row }) => `${row.original.score} / ${row.original.max_score}` },
            { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
          ]}
        />
      </div>

      {/* Create Quiz Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Online Quiz">
        <form onSubmit={handleCreateQuiz} className="space-y-4">
          <FormField label="Quiz Title" required><Input value={quizForm.title} onChange={(e) => setQuizForm((f) => ({ ...f, title: e.target.value }))} required /></FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Course"><Select value={quizForm.course_id} onChange={(e) => setQuizForm((f) => ({ ...f, course_id: e.target.value }))}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</Select></FormField>
            <FormField label="Semester"><Select value={quizForm.semester_id} onChange={(e) => setQuizForm((f) => ({ ...f, semester_id: e.target.value }))}>{semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></FormField>
            <FormField label="Subject"><Select value={quizForm.subject_id} onChange={(e) => setQuizForm((f) => ({ ...f, subject_id: e.target.value }))}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</Select></FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Duration (minutes)" required><Input type="number" min={1} value={quizForm.duration_minutes} onChange={(e) => setQuizForm((f) => ({ ...f, duration_minutes: e.target.value }))} /></FormField>
            <FormField label="Max Attempts" required><Input type="number" min={1} value={quizForm.max_attempts} onChange={(e) => setQuizForm((f) => ({ ...f, max_attempts: e.target.value }))} /></FormField>
            <FormField label="Starts At" required><Input type="datetime-local" value={quizForm.start_at} onChange={(e) => setQuizForm((f) => ({ ...f, start_at: e.target.value }))} required /></FormField>
            <FormField label="Ends At" required><Input type="datetime-local" value={quizForm.end_at} onChange={(e) => setQuizForm((f) => ({ ...f, end_at: e.target.value }))} required /></FormField>
          </div>
          <FormField label="Description"><Textarea rows={2} value={quizForm.description} onChange={(e) => setQuizForm((f) => ({ ...f, description: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create Quiz</button>
          </div>
        </form>
      </Modal>

      {/* Question Bank Builder Modal */}
      <Modal open={Boolean(qBuilderTarget)} onClose={() => setQBuilderTarget(null)} title={`Question Bank — ${qBuilderTarget?.title || ''}`} size="lg">
        {qBuilderTarget && (
          <div className="space-y-6 text-xs">
            <form onSubmit={handleAddQuestion} className="space-y-3 rounded-xl border p-4 dark:border-slate-800">
              <h3 className="font-semibold">Add Question</h3>
              <FormField label="Question Text" required>
                <Textarea rows={2} value={qForm.question_text} onChange={(e) => setQForm((f) => ({ ...f, question_text: e.target.value }))} required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Type">
                  <Select value={qForm.question_type} onChange={(e) => setQForm((f) => ({ ...f, question_type: e.target.value, correctIdx: 0 }))}>
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="true_false">True / False</option>
                  </Select>
                </FormField>
                <FormField label="Marks"><Input type="number" min={1} value={qForm.marks} onChange={(e) => setQForm((f) => ({ ...f, marks: e.target.value }))} /></FormField>
              </div>
              {qForm.question_type === 'mcq' ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {qForm.options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input type="radio" checked={Number(qForm.correctIdx) === idx} onChange={() => setQForm((f) => ({ ...f, correctIdx: idx }))} />
                      <Input
                        placeholder={`Option ${idx + 1}`}
                        value={opt}
                        onChange={(e) => {
                          const next = [...qForm.options];
                          next[idx] = e.target.value;
                          setQForm((f) => ({ ...f, options: next }));
                        }}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <FormField label="Correct Answer">
                  <Select value={qForm.correctIdx} onChange={(e) => setQForm((f) => ({ ...f, correctIdx: Number(e.target.value) }))}>
                    <option value={0}>True</option>
                    <option value={1}>False</option>
                  </Select>
                </FormField>
              )}
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 font-semibold text-white">Add to Question Bank</button>
            </form>

            <div className="space-y-2">
              <h4 className="font-semibold uppercase text-slate-500">Existing Questions ({existingQuestions.length})</h4>
              {existingQuestions.map((q, i) => (
                <div key={q.id} className="rounded-lg border p-3 dark:border-slate-800">
                  <p className="font-semibold">{i + 1}. {q.question_text} ({q.marks}m)</p>
                  <p className="mt-1 text-slate-500">
                    {(q.options || []).map((o) => (o.is_correct ? `[✓ ${o.option_text}]` : o.option_text)).join(' • ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
