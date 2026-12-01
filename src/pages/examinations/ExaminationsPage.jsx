import { useCallback, useEffect, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, Plus, Ticket } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import {
  listAcademicYears,
  listCourses,
  listSemesters,
  listSubjects,
} from '@/services/academicService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDate, formatTime } from '@/utils/formatters';

export function ExaminationsPage() {
  const { profile, hasRole, roleEntities } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();

  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const isStudent = hasRole([ROLES.STUDENT]);

  const [exams, setExams] = useState([]);
  const [selectedExam, setSelectedExam] = useState(null);
  const [examSubjects, setExamSubjects] = useState([]);
  const [registrations, setRegistrations] = useState([]);

  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);

  const [examOpen, setExamOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    name: '',
    exam_type: 'internal',
    academic_year_id: '',
    course_id: '',
    semester_id: '',
    start_date: '',
    end_date: '',
  });

  const [subOpen, setSubOpen] = useState(false);
  const [subForm, setSubForm] = useState({
    subject_id: '',
    exam_date: '',
    start_time: '10:00',
    end_time: '13:00',
    room_code: 'Hall-A',
    max_internal: 30,
    max_external: 70,
    max_practical: 0,
    max_assignment: 0,
    passing_marks: 40,
  });

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, crsRes, semRes, subRes, yrRes] = await Promise.all([
        supabase
          .from('examinations')
          .select('*, course:courses(code, name), semester:semesters(name), academic_year:academic_years(name)')
          .order('start_date', { ascending: false }),
        listCourses(),
        listSemesters(),
        listSubjects(),
        listAcademicYears(),
      ]);

      const exList = exRes.data || [];
      setExams(exList);
      setCourses(crsRes);
      setSemesters(semRes);
      setSubjects(subRes);
      setYears(yrRes);
      if (exList[0] && !selectedExam) setSelectedExam(exList[0]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedExam, toast]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadExamDetails = useCallback(async () => {
    if (!selectedExam) {
      setExamSubjects([]);
      setRegistrations([]);
      return;
    }
    const [esRes, regRes] = await Promise.all([
      supabase
        .from('exam_subjects')
        .select('*, subject:subjects(code, name, credits)')
        .eq('examination_id', selectedExam.id)
        .order('exam_date'),
      supabase
        .from('exam_registrations')
        .select('*, student:students(student_code, profile:profiles(full_name))')
        .eq('examination_id', selectedExam.id),
    ]);
    setExamSubjects(esRes.data || []);
    setRegistrations(regRes.data || []);
  }, [selectedExam]);

  useEffect(() => {
    loadExamDetails();
  }, [loadExamDetails]);

  const handleCreateExam = async (e) => {
    e.preventDefault();
    const { data, error } = await supabase
      .from('examinations')
      .insert({ ...examForm, created_by: profile?.id })
      .select('*, course:courses(code, name), semester:semesters(name), academic_year:academic_years(name)')
      .single();

    if (error) toast.error(error.message);
    else {
      toast.success('Examination created.');
      setExamOpen(false);
      setSelectedExam(data);
      loadBase();
    }
  };

  const handleAddExamSubject = async (e) => {
    e.preventDefault();
    if (!selectedExam) return;
    const { error } = await supabase.from('exam_subjects').insert({
      examination_id: selectedExam.id,
      ...subForm,
      max_internal: Number(subForm.max_internal),
      max_external: Number(subForm.max_external),
      max_practical: Number(subForm.max_practical),
      max_assignment: Number(subForm.max_assignment),
      passing_marks: Number(subForm.passing_marks),
    });

    if (error) toast.error(error.message);
    else {
      toast.success('Subject scheduled in examination timetable.');
      setSubOpen(false);
      loadExamDetails();
    }
  };

  const handleStudentRegister = async () => {
    if (!selectedExam || !roleEntities.student?.id) return;
    const hallTicket = `HT-${selectedExam.course?.code || 'CC'}-${Math.floor(10000 + Math.random() * 89999)}`;
    const { error } = await supabase.from('exam_registrations').insert({
      examination_id: selectedExam.id,
      student_id: roleEntities.student.id,
      status: 'registered',
      hall_ticket_no: hallTicket,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Registered for ${selectedExam.name} (Hall Ticket: ${hallTicket})`);
      loadExamDetails();
    }
  };

  const exportExamSchedulePdf = () => {
    if (!selectedExam) return;
    generateReportTablePdf({
      title: `Examination Timetable — ${selectedExam.name}`,
      subtitle: `${selectedExam.course?.code || ''} ${selectedExam.semester?.name || ''}`,
      collegeInfo: settings,
      filename: `exam_timetable_${selectedExam.name.replace(/\s+/g, '_')}.pdf`,
      columns: ['Date', 'Time', 'Subject Code', 'Subject Name', 'Room', 'Max Marks', 'Passing'],
      rows: examSubjects.map((es) => [
        formatDate(es.exam_date),
        `${formatTime(es.start_time)} - ${formatTime(es.end_time)}`,
        es.subject?.code || '—',
        es.subject?.name || '—',
        es.room_code || '—',
        es.max_marks,
        es.passing_marks,
      ]),
    });
  };

  const isAlreadyRegistered = registrations.some((r) => r.student_id === roleEntities.student?.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examination Management"
        description="Configure internal, external & practical examinations, subject schedules, passing criteria, and exam registrations."
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedExam && (
              <button type="button" onClick={exportExamSchedulePdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                <Download className="h-3.5 w-3.5" /> Exam Timetable PDF
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setExamForm({
                    name: '',
                    exam_type: 'external',
                    academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
                    course_id: courses[0]?.id || '',
                    semester_id: '',
                    start_date: '',
                    end_date: '',
                  });
                  setExamOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> Create Examination
              </button>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Examinations List */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
            <FileSpreadsheet className="h-4 w-4" /> Examinations ({exams.length})
          </h2>
          <div className="space-y-2">
            {exams.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setSelectedExam(ex)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  selectedExam?.id === ex.id
                    ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-900 dark:text-white">{ex.name}</p>
                  <StatusBadge status={ex.is_published ? 'active' : 'pending'} label={ex.is_published ? 'Published' : ex.exam_type} />
                </div>
                <p className="mt-1 text-slate-500">
                  {ex.course?.code} • {ex.semester?.name} • {formatDate(ex.start_date)}
                </p>
              </button>
            ))}
            {!loading && exams.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">No examinations created yet.</p>
            )}
          </div>
        </div>

        {/* Selected Exam Timetable & Registrations */}
        <div className="space-y-6 lg:col-span-2">
          {selectedExam ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="text-base font-bold">{selectedExam.name}</h2>
                  <p className="text-xs text-slate-500">
                    {selectedExam.course?.name} • {selectedExam.semester?.name} • {formatDate(selectedExam.start_date)} to {formatDate(selectedExam.end_date)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {isStudent && !isAlreadyRegistered && (
                    <button type="button" onClick={handleStudentRegister} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white">
                      <Ticket className="h-4 w-4" /> Register for Exam
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setSubOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Calendar className="h-4 w-4" /> Schedule Subject
                    </button>
                  )}
                </div>
              </div>

              <DataTable
                data={examSubjects}
                totalCount={examSubjects.length}
                columns={[
                  { accessorKey: 'exam_date', header: 'Date', cell: ({ row }) => formatDate(row.original.exam_date) },
                  { id: 'time', header: 'Slot', cell: ({ row }) => `${formatTime(row.original.start_time)}–${formatTime(row.original.end_time)}` },
                  { id: 'sub', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} — ${row.original.subject?.name}` },
                  { accessorKey: 'room_code', header: 'Room' },
                  { id: 'marks', header: 'Max / Pass', cell: ({ row }) => `${row.original.max_marks} / ${row.original.passing_marks}` },
                ]}
              />

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 text-xs font-semibold uppercase text-slate-500">
                  Registered Candidates ({registrations.length})
                </h3>
                {registrations.length === 0 ? (
                  <p className="text-xs text-slate-400">No candidates registered yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    {registrations.map((reg) => (
                      <div key={reg.id} className="flex items-center justify-between py-2">
                        <span>{reg.student?.student_code} — {reg.student?.profile?.full_name}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-500">{reg.hall_ticket_no}</span>
                          <StatusBadge status={reg.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed p-12 text-center text-xs text-slate-400">
              Select an examination to view or configure its schedule.
            </div>
          )}
        </div>
      </div>

      {/* Create Examination Modal */}
      <Modal open={examOpen} onClose={() => setExamOpen(false)} title="Create Examination">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <FormField label="Examination Name" required>
            <Input placeholder="End Semester Examination May 2027" value={examForm.name} onChange={(e) => setExamForm((f) => ({ ...f, name: e.target.value }))} required />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Exam Type" required>
              <Select value={examForm.exam_type} onChange={(e) => setExamForm((f) => ({ ...f, exam_type: e.target.value }))}>
                <option value="internal">Internal</option>
                <option value="external">External</option>
                <option value="practical">Practical</option>
                <option value="supplementary">Supplementary / ATKT</option>
              </Select>
            </FormField>
            <FormField label="Academic Year" required>
              <Select value={examForm.academic_year_id} onChange={(e) => setExamForm((f) => ({ ...f, academic_year_id: e.target.value }))}>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Course" required>
              <Select value={examForm.course_id} onChange={(e) => setExamForm((f) => ({ ...f, course_id: e.target.value }))}>
                <option value="">Select course...</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Semester" required>
              <Select value={examForm.semester_id} onChange={(e) => setExamForm((f) => ({ ...f, semester_id: e.target.value }))} required>
                <option value="">Select semester...</option>
                {semesters.filter((s) => !examForm.course_id || s.course_id === examForm.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Start Date" required><Input type="date" value={examForm.start_date} onChange={(e) => setExamForm((f) => ({ ...f, start_date: e.target.value }))} required /></FormField>
            <FormField label="End Date" required><Input type="date" value={examForm.end_date} onChange={(e) => setExamForm((f) => ({ ...f, end_date: e.target.value }))} required /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExamOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create Exam</button>
          </div>
        </form>
      </Modal>

      {/* Schedule Exam Subject Modal */}
      <Modal open={subOpen} onClose={() => setSubOpen(false)} title="Schedule Exam Subject">
        <form onSubmit={handleAddExamSubject} className="space-y-4">
          <FormField label="Subject" required>
            <Select value={subForm.subject_id} onChange={(e) => setSubForm((f) => ({ ...f, subject_id: e.target.value }))} required>
              <option value="">Select subject...</option>
              {subjects.filter((s) => !selectedExam || s.course_id === selectedExam.course_id).map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Exam Date" required><Input type="date" value={subForm.exam_date} onChange={(e) => setSubForm((f) => ({ ...f, exam_date: e.target.value }))} required /></FormField>
            <FormField label="Room / Hall"><Input value={subForm.room_code} onChange={(e) => setSubForm((f) => ({ ...f, room_code: e.target.value }))} /></FormField>
            <FormField label="Start Time" required><Input type="time" value={subForm.start_time} onChange={(e) => setSubForm((f) => ({ ...f, start_time: e.target.value }))} required /></FormField>
            <FormField label="End Time" required><Input type="time" value={subForm.end_time} onChange={(e) => setSubForm((f) => ({ ...f, end_time: e.target.value }))} required /></FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <FormField label="Internal"><Input type="number" value={subForm.max_internal} onChange={(e) => setSubForm((f) => ({ ...f, max_internal: e.target.value }))} /></FormField>
            <FormField label="External"><Input type="number" value={subForm.max_external} onChange={(e) => setSubForm((f) => ({ ...f, max_external: e.target.value }))} /></FormField>
            <FormField label="Practical"><Input type="number" value={subForm.max_practical} onChange={(e) => setSubForm((f) => ({ ...f, max_practical: e.target.value }))} /></FormField>
            <FormField label="Assign."><Input type="number" value={subForm.max_assignment} onChange={(e) => setSubForm((f) => ({ ...f, max_assignment: e.target.value }))} /></FormField>
            <FormField label="Passing"><Input type="number" value={subForm.passing_marks} onChange={(e) => setSubForm((f) => ({ ...f, passing_marks: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Add Subject</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
