import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BookOpenCheck, Calendar, CheckCircle2, Download, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import {
  academicYearSchema,
  courseSchema,
  semesterSchema,
  subjectSchema,
} from '@/validations/academicSchemas';
import {
  createAcademicYear,
  createSemester,
  createSubject,
  createSubjectAllocation,
  deleteSubjectAllocation,
  listAcademicYears,
  listCourses,
  listDepartments,
  listSemesters,
  listSubjectAllocations,
  listSubjects,
  saveCourse,
  setCurrentAcademicYear,
} from '@/services/academicService';
import { listAllFacultyCompact } from '@/services/facultyService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { formatCurrency, formatDate } from '@/utils/formatters';
import { ROLES } from '@/utils/constants';

export function CoursesPage() {
  const { hasRole } = useAuth();
  const { refreshSettings } = useSettings();
  const toast = useToast();
  const canManageStructure = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const canAllocateSubjects = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]);

  const [tab, setTab] = useState('courses');
  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [years, setYears] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalType, setModalType] = useState(null); // 'course' | 'year' | 'semester' | 'subject' | 'allocation'
  const [allocForm, setAllocForm] = useState({
    faculty_id: '',
    subject_id: '',
    course_id: '',
    semester_id: '',
    academic_year_id: '',
    section: 'A',
  });

  const courseForm = useForm({
    resolver: zodResolver(courseSchema),
    defaultValues: { degree_level: 'undergraduate', duration_years: 3, total_semesters: 6, base_fee: 35000 },
  });
  const yearForm = useForm({ resolver: zodResolver(academicYearSchema) });
  const semForm = useForm({ resolver: zodResolver(semesterSchema), defaultValues: { semester_number: 1 } });
  const subForm = useForm({
    resolver: zodResolver(subjectSchema),
    defaultValues: { semester_number: 1, credits: 4, subject_type: 'theory', max_internal: 30, max_external: 70, max_practical: 0 },
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [depts, crs, yrs, sems, subs, allocs, facs] = await Promise.all([
        listDepartments(),
        listCourses(),
        listAcademicYears(),
        listSemesters(),
        listSubjects(),
        listSubjectAllocations(),
        listAllFacultyCompact().catch(() => []),
      ]);
      setDepartments(depts);
      setCourses(crs);
      setYears(yrs);
      setSemesters(sems);
      setSubjects(subs);
      setAllocations(allocs);
      setFacultyList(facs);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateCourse = async (vals) => {
    try {
      await saveCourse(vals);
      toast.success('Course created.');
      setModalType(null);
      courseForm.reset();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateYear = async (vals) => {
    try {
      await createAcademicYear(vals);
      toast.success('Academic year added.');
      setModalType(null);
      yearForm.reset();
      await refreshSettings();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSetCurrentYear = async (id) => {
    try {
      await setCurrentAcademicYear(id);
      toast.success('Active academic year updated.');
      await refreshSettings();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSemester = async (vals) => {
    try {
      await createSemester(vals);
      toast.success('Semester created.');
      setModalType(null);
      semForm.reset();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateSubject = async (vals) => {
    try {
      await createSubject(vals);
      toast.success('Subject created.');
      setModalType(null);
      subForm.reset();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateAllocation = async (e) => {
    e.preventDefault();
    try {
      if (!allocForm.faculty_id || !allocForm.subject_id || !allocForm.course_id || !allocForm.semester_id || !allocForm.academic_year_id) {
        toast.error('Complete all subject allocation fields.');
        return;
      }
      await createSubjectAllocation(allocForm);
      toast.success('Subject allocated to faculty.');
      setModalType(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const exportCoursesExcel = () => {
    exportToExcel({
      sheetName: 'Courses',
      filename: 'campuscore_courses.xlsx',
      columns: [
        { header: 'Code', key: 'code', width: 14 },
        { header: 'Course Name', key: 'name', width: 32 },
        { header: 'Department', key: 'dept', width: 24 },
        { header: 'Duration (Yrs)', key: 'dur', width: 16 },
        { header: 'Semesters', key: 'sems', width: 12 },
        { header: 'Base Fee', key: 'fee', width: 16 },
      ],
      rows: courses.map((c) => ({
        code: c.code,
        name: c.name,
        dept: c.department?.name || '',
        dur: c.duration_years,
        sems: c.total_semesters,
        fee: c.base_fee,
      })),
    });
  };

  const tabs = [
    { id: 'courses', label: `Courses (${courses.length})` },
    { id: 'semesters', label: `Semesters (${semesters.length})` },
    { id: 'subjects', label: `Subjects (${subjects.length})` },
    { id: 'allocations', label: `Subject Allocations (${allocations.length})` },
    { id: 'years', label: `Academic Years (${years.length})` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courses, Semesters & Academic Structure"
        description="Configure degree programs, semesters, academic years, subjects, and faculty allocations."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportCoursesExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </button>
            {canManageStructure && tab === 'courses' && (
              <button
                type="button"
                onClick={() => setModalType('course')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> New Course
              </button>
            )}
            {canManageStructure && tab === 'semesters' && (
              <button
                type="button"
                onClick={() => setModalType('semester')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> New Semester
              </button>
            )}
            {canAllocateSubjects && tab === 'subjects' && (
              <button
                type="button"
                onClick={() => setModalType('subject')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> New Subject
              </button>
            )}
            {canAllocateSubjects && tab === 'allocations' && (
              <button
                type="button"
                onClick={() => setModalType('allocation')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> Allocate Subject
              </button>
            )}
            {canManageStructure && tab === 'years' && (
              <button
                type="button"
                onClick={() => setModalType('year')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> Add Academic Year
              </button>
            )}
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-blue-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'courses' && (
        <DataTable
          loading={loading}
          data={courses}
          totalCount={courses.length}
          columns={[
            { accessorKey: 'code', header: 'Code' },
            { accessorKey: 'name', header: 'Course Name' },
            { id: 'dept', header: 'Department', cell: ({ row }) => row.original.department?.name || '—' },
            { accessorKey: 'degree_level', header: 'Level', cell: ({ row }) => <StatusBadge status="active" label={row.original.degree_level} /> },
            { id: 'dur', header: 'Duration', cell: ({ row }) => `${row.original.duration_years} yrs (${row.original.total_semesters} sems)` },
            { accessorKey: 'base_fee', header: 'Base Fee', cell: ({ row }) => formatCurrency(row.original.base_fee) },
          ]}
        />
      )}

      {tab === 'semesters' && (
        <DataTable
          loading={loading}
          data={semesters}
          totalCount={semesters.length}
          columns={[
            { id: 'course', header: 'Course', cell: ({ row }) => `${row.original.course?.code} — ${row.original.course?.name}` },
            { accessorKey: 'semester_number', header: 'Sem #' },
            { accessorKey: 'name', header: 'Name' },
            { id: 'ay', header: 'Academic Year', cell: ({ row }) => row.original.academic_year?.name },
            { id: 'dates', header: 'Duration', cell: ({ row }) => `${formatDate(row.original.start_date)} – ${formatDate(row.original.end_date)}` },
            { accessorKey: 'is_active', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} /> },
          ]}
        />
      )}

      {tab === 'subjects' && (
        <DataTable
          loading={loading}
          data={subjects}
          totalCount={subjects.length}
          columns={[
            { accessorKey: 'code', header: 'Code' },
            { accessorKey: 'name', header: 'Subject' },
            { id: 'course', header: 'Course', cell: ({ row }) => row.original.course?.code },
            { accessorKey: 'semester_number', header: 'Sem #' },
            { accessorKey: 'credits', header: 'Credits' },
            { accessorKey: 'subject_type', header: 'Type', cell: ({ row }) => <StatusBadge status="issued" label={row.original.subject_type} /> },
            { id: 'marks', header: 'Marks Split (Int/Ext/Prac)', cell: ({ row }) => `${row.original.max_internal} / ${row.original.max_external} / ${row.original.max_practical}` },
          ]}
        />
      )}

      {tab === 'allocations' && (
        <DataTable
          loading={loading}
          data={allocations}
          totalCount={allocations.length}
          columns={[
            { id: 'faculty', header: 'Faculty', cell: ({ row }) => `${row.original.faculty?.profile?.full_name} (${row.original.faculty?.employee_code})` },
            { id: 'subject', header: 'Subject', cell: ({ row }) => `${row.original.subject?.code} — ${row.original.subject?.name}` },
            { id: 'course', header: 'Course / Sem', cell: ({ row }) => `${row.original.course?.code} • ${row.original.semester?.name}` },
            { accessorKey: 'section', header: 'Section' },
            ...(canAllocateSubjects
              ? [
                  {
                    id: 'act',
                    header: 'Remove',
                    cell: ({ row }) => (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteSubjectAllocation(row.original.id);
                          toast.success('Allocation removed.');
                          loadAll();
                        }}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {tab === 'years' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {years.map((y) => (
            <div key={y.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  <h3 className="text-base font-bold">{y.name}</h3>
                </div>
                {y.is_current && <StatusBadge status="active" label="Current" />}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {formatDate(y.start_date)} to {formatDate(y.end_date)}
              </p>
              {canManageStructure && !y.is_current && (
                <button
                  type="button"
                  onClick={() => handleSetCurrentYear(y.id)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Set as Current Year
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Course Modal */}
      <Modal open={modalType === 'course'} onClose={() => setModalType(null)} title="Create Course">
        <form onSubmit={courseForm.handleSubmit(handleCreateCourse)} className="space-y-4">
          <FormField label="Department" required error={courseForm.formState.errors.department_id?.message}>
            <Select {...courseForm.register('department_id')}>
              <option value="">Select department...</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Course Code" required error={courseForm.formState.errors.code?.message}>
              <Input placeholder="BCA" {...courseForm.register('code')} />
            </FormField>
            <FormField label="Degree Level" required>
              <Select {...courseForm.register('degree_level')}>
                <option value="diploma">Diploma</option>
                <option value="undergraduate">Undergraduate</option>
                <option value="postgraduate">Postgraduate</option>
                <option value="doctorate">Doctorate</option>
                <option value="certificate">Certificate</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Course Name" required error={courseForm.formState.errors.name?.message}>
            <Input placeholder="Bachelor of Computer Applications" {...courseForm.register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Duration (Years)" required>
              <Input type="number" {...courseForm.register('duration_years')} />
            </FormField>
            <FormField label="Total Semesters" required>
              <Input type="number" {...courseForm.register('total_semesters')} />
            </FormField>
            <FormField label="Base Fee (INR)" required>
              <Input type="number" {...courseForm.register('base_fee')} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalType(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create Course</button>
          </div>
        </form>
      </Modal>

      {/* Academic Year Modal */}
      <Modal open={modalType === 'year'} onClose={() => setModalType(null)} title="Create Academic Year">
        <form onSubmit={yearForm.handleSubmit(handleCreateYear)} className="space-y-4">
          <FormField label="Year Label" required error={yearForm.formState.errors.name?.message}>
            <Input placeholder="2027-2028" {...yearForm.register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Start Date" required><Input type="date" {...yearForm.register('start_date')} /></FormField>
            <FormField label="End Date" required><Input type="date" {...yearForm.register('end_date')} /></FormField>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" {...yearForm.register('is_current')} /> Set as current academic year
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalType(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save</button>
          </div>
        </form>
      </Modal>

      {/* Semester Modal */}
      <Modal open={modalType === 'semester'} onClose={() => setModalType(null)} title="Create Semester">
        <form onSubmit={semForm.handleSubmit(handleCreateSemester)} className="space-y-4">
          <FormField label="Course" required>
            <Select {...semForm.register('course_id')}>
              <option value="">Select course...</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Academic Year" required>
            <Select {...semForm.register('academic_year_id')}>
              <option value="">Select year...</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Semester Number" required><Input type="number" {...semForm.register('semester_number')} /></FormField>
            <FormField label="Semester Name" required><Input placeholder="Semester 3" {...semForm.register('name')} /></FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Start Date"><Input type="date" {...semForm.register('start_date')} /></FormField>
            <FormField label="End Date"><Input type="date" {...semForm.register('end_date')} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalType(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create Semester</button>
          </div>
        </form>
      </Modal>

      {/* Subject Modal */}
      <Modal open={modalType === 'subject'} onClose={() => setModalType(null)} title="Create Subject">
        <form onSubmit={subForm.handleSubmit(handleCreateSubject)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Department" required>
              <Select {...subForm.register('department_id')}>
                <option value="">Select...</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Course" required>
              <Select {...subForm.register('course_id')}>
                <option value="">Select...</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Subject Code" required><Input placeholder="BCA301" {...subForm.register('code')} /></FormField>
            <FormField label="Semester #" required><Input type="number" {...subForm.register('semester_number')} /></FormField>
            <FormField label="Credits" required><Input type="number" step="0.5" {...subForm.register('credits')} /></FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Subject Name" required><Input placeholder="Database Management Systems" {...subForm.register('name')} /></FormField>
            <FormField label="Type" required>
              <Select {...subForm.register('subject_type')}>
                <option value="theory">Theory</option>
                <option value="practical">Practical</option>
                <option value="elective">Elective</option>
                <option value="project">Project</option>
              </Select>
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Max Internal"><Input type="number" {...subForm.register('max_internal')} /></FormField>
            <FormField label="Max External"><Input type="number" {...subForm.register('max_external')} /></FormField>
            <FormField label="Max Practical"><Input type="number" {...subForm.register('max_practical')} /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalType(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Create Subject</button>
          </div>
        </form>
      </Modal>

      {/* Subject Allocation Modal */}
      <Modal open={modalType === 'allocation'} onClose={() => setModalType(null)} title="Allocate Subject to Faculty">
        <form onSubmit={handleCreateAllocation} className="space-y-4">
          <FormField label="Faculty Member" required>
            <Select value={allocForm.faculty_id} onChange={(e) => setAllocForm((s) => ({ ...s, faculty_id: e.target.value }))}>
              <option value="">Select faculty...</option>
              {facultyList.map((f) => <option key={f.id} value={f.id}>{f.profile?.full_name} ({f.employee_code})</option>)}
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Course" required>
              <Select value={allocForm.course_id} onChange={(e) => setAllocForm((s) => ({ ...s, course_id: e.target.value }))}>
                <option value="">Select course...</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Academic Year" required>
              <Select value={allocForm.academic_year_id} onChange={(e) => setAllocForm((s) => ({ ...s, academic_year_id: e.target.value }))}>
                <option value="">Select year...</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select>
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Semester" required>
              <Select value={allocForm.semester_id} onChange={(e) => setAllocForm((s) => ({ ...s, semester_id: e.target.value }))}>
                <option value="">Select...</option>
                {semesters.filter((s) => !allocForm.course_id || s.course_id === allocForm.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.course?.code})</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Subject" required>
              <Select value={allocForm.subject_id} onChange={(e) => setAllocForm((s) => ({ ...s, subject_id: e.target.value }))}>
                <option value="">Select...</option>
                {subjects.filter((s) => !allocForm.course_id || s.course_id === allocForm.course_id).map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Section" required>
              <Input value={allocForm.section} onChange={(e) => setAllocForm((s) => ({ ...s, section: e.target.value }))} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalType(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <BookOpenCheck className="h-3.5 w-3.5" /> Save Allocation
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
