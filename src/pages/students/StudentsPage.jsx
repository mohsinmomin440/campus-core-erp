import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowUpRight,
  CreditCard,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { studentCreateSchema } from '@/validations/academicSchemas';
import {
  listAcademicYears,
  listCourses,
  listDepartments,
  listSemesters,
} from '@/services/academicService';
import {
  createStudentAccount,
  deactivateOrDeleteStudent,
  listStudentDocuments,
  listStudents,
  promoteStudent,
  saveStudentDocumentRecord,
  updateStudent,
} from '@/services/studentService';
import { getSignedUrl, uploadToBucket } from '@/services/storageService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { FileUpload } from '@/components/forms/FileUpload';
import { DataTable } from '@/components/tables/DataTable';
import {
  downloadStudentImportTemplate,
  exportToExcel,
  parseExcelFile,
} from '@/lib/excelUtils';
import { generateReportTablePdf, generateStudentIdCardPdf } from '@/lib/pdfGenerator';
import { FILE_LIMITS, ROLES, STORAGE_BUCKETS } from '@/utils/constants';
import { formatDate } from '@/utils/formatters';

export function StudentsPage() {
  const { hasRole } = useAuth();
  const { settings, currentAcademicYear } = useSettings();
  const toast = useToast();
  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const { page, pageSize, from, to, setPage, setPageSize, resetPage } = usePagination(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [filters, setFilters] = useState({ departmentId: '', courseId: '', semesterId: '', status: '' });
  const [students, setStudents] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [departments, setDepartments] = useState([]);
  const [courses, setCourses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [years, setYears] = useState([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [profileTarget, setProfileTarget] = useState(null);
  const [profileDocs, setProfileDocs] = useState([]);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [promoteTarget, setPromoteTarget] = useState(null);
  const [promoteSemId, setPromoteSemId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState([]);
  const [importing, setImporting] = useState(false);

  const [photoFile, setPhotoFile] = useState(null);
  const [docFile, setDocFile] = useState(null);
  const [docType, setDocType] = useState('marksheet_12');

  const createForm = useForm({
    resolver: zodResolver(studentCreateSchema),
    defaultValues: { section: 'A', batch: `${new Date().getFullYear()}` },
  });

  const [editState, setEditState] = useState({});

  const loadMetadata = useCallback(async () => {
    const [d, c, s, y] = await Promise.all([
      listDepartments(),
      listCourses(),
      listSemesters(),
      listAcademicYears(),
    ]);
    setDepartments(d);
    setCourses(c);
    setSemesters(s);
    setYears(y);
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listStudents({
        from,
        to,
        search: debouncedSearch,
        ...filters,
      });
      setStudents(res.data);
      setTotalCount(res.count);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, filters, from, to]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const openCreateModal = () => {
    const rnd = Math.floor(1000 + Math.random() * 9000);
    createForm.reset({
      full_name: '',
      email: '',
      phone: '',
      password: '',
      department_id: departments[0]?.id || '',
      course_id: '',
      current_semester_id: '',
      academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
      student_code: `CC-${new Date().getFullYear()}-${rnd}`,
      admission_number: `ADM-${new Date().getFullYear()}-${rnd}`,
      roll_number: '',
      section: 'A',
      batch: `${new Date().getFullYear()}`,
    });
    setCreateOpen(true);
  };

  const handleCreate = async (values) => {
    try {
      await createStudentAccount(values);
      toast.success('Student account & academic record created.');
      setCreateOpen(false);
      loadStudents();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openEditModal = (stu) => {
    setEditTarget(stu);
    setEditState({
      full_name: stu.profile?.full_name || '',
      phone: stu.profile?.phone || '',
      department_id: stu.department_id,
      course_id: stu.course_id,
      current_semester_id: stu.current_semester_id || '',
      roll_number: stu.roll_number || '',
      section: stu.section || 'A',
      batch: stu.batch || '',
      guardian_name: stu.guardian_name || '',
      guardian_phone: stu.guardian_phone || '',
      status: stu.status || 'active',
      transfer_details: stu.transfer_details || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await updateStudent(
        editTarget.id,
        editTarget.profile_id,
        {
          department_id: editState.department_id,
          course_id: editState.course_id,
          current_semester_id: editState.current_semester_id || null,
          roll_number: editState.roll_number || null,
          section: editState.section,
          batch: editState.batch || null,
          guardian_name: editState.guardian_name || null,
          guardian_phone: editState.guardian_phone || null,
          status: editState.status,
          transfer_details: editState.transfer_details || null,
        },
        {
          full_name: editState.full_name,
          phone: editState.phone || null,
        }
      );
      toast.success('Student record updated.');
      setEditTarget(null);
      loadStudents();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openProfileModal = async (stu) => {
    setProfileTarget(stu);
    setProfilePhotoUrl('');
    setPhotoFile(null);
    setDocFile(null);
    try {
      const [docs, photoUrl] = await Promise.all([
        listStudentDocuments(stu.id),
        stu.photo_url ? getSignedUrl(STORAGE_BUCKETS.STUDENT_PROFILES, stu.photo_url) : Promise.resolve(''),
      ]);
      setProfileDocs(docs);
      setProfilePhotoUrl(photoUrl || '');
    } catch {
      setProfileDocs([]);
    }
  };

  const handleUploadPhoto = async () => {
    if (!photoFile || !profileTarget) return;
    try {
      const path = await uploadToBucket({
        bucket: STORAGE_BUCKETS.STUDENT_PROFILES,
        folder: profileTarget.profile_id,
        file: photoFile,
        allowedTypes: FILE_LIMITS.IMAGE_TYPES,
        maxBytes: FILE_LIMITS.IMAGE_MAX_BYTES,
      });
      await updateStudent(profileTarget.id, null, { photo_url: path }, null);
      const signed = await getSignedUrl(STORAGE_BUCKETS.STUDENT_PROFILES, path);
      setProfilePhotoUrl(signed || '');
      setPhotoFile(null);
      toast.success('Student photo uploaded.');
      loadStudents();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleUploadDoc = async () => {
    if (!docFile || !profileTarget) return;
    try {
      const path = await uploadToBucket({
        bucket: STORAGE_BUCKETS.STUDENT_DOCUMENTS,
        folder: profileTarget.profile_id,
        file: docFile,
        allowedTypes: FILE_LIMITS.DOCUMENT_TYPES,
        maxBytes: FILE_LIMITS.DOCUMENT_MAX_BYTES,
      });
      await saveStudentDocumentRecord({
        student_id: profileTarget.id,
        document_type: docType,
        document_name: docFile.name,
        file_path: path,
        mime_type: docFile.type,
        file_size_bytes: docFile.size,
      });
      setDocFile(null);
      setProfileDocs(await listStudentDocuments(profileTarget.id));
      toast.success('Student document uploaded.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePromote = async () => {
    if (!promoteTarget || !promoteSemId) return;
    try {
      await promoteStudent(
        promoteTarget.id,
        promoteSemId,
        currentAcademicYear?.id || promoteTarget.academic_year_id,
        promoteTarget.course_id
      );
      toast.success('Student promoted and enrolled in next semester.');
      setPromoteTarget(null);
      loadStudents();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExcelSelect = async (file) => {
    if (!file) {
      setImportRows([]);
      return;
    }
    try {
      const { rows } = await parseExcelFile(file);
      setImportRows(rows);
      toast.info(`Parsed ${rows.length} rows ready for validation & import.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleBulkImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    let created = 0;
    let failed = 0;
    for (const row of importRows) {
      try {
        const dept = departments.find((d) => d.code.toLowerCase() === String(row.department_code || '').toLowerCase());
        const crs = courses.find((c) => c.code.toLowerCase() === String(row.course_code || '').toLowerCase());
        const sem = semesters.find(
          (s) => s.course_id === crs?.id && Number(s.semester_number) === Number(row.semester_number || 1)
        );
        if (!dept || !crs || !row.email || !row.full_name) {
          failed += 1;
          continue;
        }
        await createStudentAccount({
          full_name: String(row.full_name),
          email: String(row.email),
          phone: String(row.phone || '0000000000'),
          password: `Campus@${Math.floor(1000 + Math.random() * 9000)}`,
          department_id: dept.id,
          course_id: crs.id,
          current_semester_id: sem?.id || '',
          academic_year_id: currentAcademicYear?.id || years[0]?.id || '',
          student_code: String(row.student_code || `CC-${Date.now().toString().slice(-6)}`),
          admission_number: `ADM-${Date.now().toString().slice(-6)}-${created}`,
          roll_number: row.roll_number ? String(row.roll_number) : '',
          section: String(row.section || 'A'),
          batch: String(row.batch || `${new Date().getFullYear()}`),
        });
        created += 1;
      } catch {
        failed += 1;
      }
    }
    setImporting(false);
    toast.success(`Bulk import finished: ${created} created, ${failed} skipped/failed.`);
    setImportOpen(false);
    setImportRows([]);
    loadStudents();
  };

  const exportStudentsExcel = () => {
    exportToExcel({
      sheetName: 'Students',
      filename: 'campuscore_students.xlsx',
      columns: [
        { header: 'Student Code', key: 'code', width: 18 },
        { header: 'Full Name', key: 'name', width: 26 },
        { header: 'Email', key: 'email', width: 28 },
        { header: 'Department', key: 'dept', width: 18 },
        { header: 'Course', key: 'course', width: 14 },
        { header: 'Semester', key: 'sem', width: 14 },
        { header: 'Roll No', key: 'roll', width: 12 },
        { header: 'Status', key: 'status', width: 14 },
      ],
      rows: students.map((s) => ({
        code: s.student_code,
        name: s.profile?.full_name || '',
        email: s.profile?.email || '',
        dept: s.department?.code || '',
        course: s.course?.code || '',
        sem: s.semester?.name || '',
        roll: s.roll_number || '',
        status: s.status,
      })),
    });
  };

  const exportStudentsPdf = () => {
    generateReportTablePdf({
      title: 'Student Directory Report',
      collegeInfo: settings,
      filename: 'campuscore_students.pdf',
      columns: ['Student ID', 'Name', 'Course', 'Semester', 'Roll', 'Status'],
      rows: students.map((s) => [
        s.student_code,
        s.profile?.full_name || '—',
        s.course?.code || '—',
        s.semester?.name || '—',
        s.roll_number || '—',
        s.status,
      ]),
    });
  };

  const columns = [
    {
      accessorKey: 'student_code',
      header: 'Student ID',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{row.original.student_code}</p>
          <p className="text-[11px] text-slate-500">Adm: {row.original.admission_number}</p>
        </div>
      ),
    },
    {
      id: 'name',
      header: 'Student',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{row.original.profile?.full_name}</p>
          <p className="text-[11px] text-slate-500">{row.original.profile?.email}</p>
        </div>
      ),
    },
    {
      id: 'academic',
      header: 'Course & Semester',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium">{row.original.course?.code} • {row.original.department?.code}</p>
          <p className="text-slate-500">{row.original.semester?.name || 'Unassigned'} (Sec {row.original.section})</p>
        </div>
      ),
    },
    {
      accessorKey: 'roll_number',
      header: 'Roll No',
      cell: ({ row }) => row.original.roll_number || '—',
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openProfileModal(row.original)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
            title="Profile & Documents"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => generateStudentIdCardPdf({ student: row.original, collegeInfo: settings })}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-700 dark:hover:bg-slate-800"
            title="Download ID Card PDF"
          >
            <CreditCard className="h-4 w-4" />
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEditModal(row.original)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
                title="Edit Student"
              >
                <Edit2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromoteTarget(row.original);
                  setPromoteSemId('');
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-700 dark:hover:bg-slate-800"
                title="Promote Semester"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(row.original)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                title="Deactivate / Remove"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Management"
        description="Manage student enrollments, ID cards, documents, promotions, transfers, and Excel bulk onboarding."
        actions={
          <>
            <button
              type="button"
              onClick={exportStudentsExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={exportStudentsPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Bulk Import
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                >
                  <Plus className="h-4 w-4" /> Add Student
                </button>
              </>
            )}
          </>
        }
      />

      <DataTable
        data={students}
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
        searchPlaceholder="Search by Student ID, admission no, roll, batch..."
        loading={loading}
        error={error}
        onRetry={loadStudents}
        filters={
          <div className="flex flex-wrap gap-2">
            <select
              value={filters.departmentId}
              onChange={(e) => {
                setFilters((f) => ({ ...f, departmentId: e.target.value }));
                resetPage();
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Departments</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
            </select>
            <select
              value={filters.courseId}
              onChange={(e) => {
                setFilters((f) => ({ ...f, courseId: e.target.value }));
                resetPage();
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Courses</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
            </select>
            <select
              value={filters.status}
              onChange={(e) => {
                setFilters((f) => ({ ...f, status: e.target.value }));
                resetPage();
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="promoted">Promoted</option>
              <option value="transferred">Transferred</option>
              <option value="graduated">Graduated</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        }
      />

      {/* Add Student Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add New Student" size="lg">
        <form onSubmit={createForm.handleSubmit(handleCreate)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required error={createForm.formState.errors.full_name?.message}>
              <Input {...createForm.register('full_name')} />
            </FormField>
            <FormField label="Email" required error={createForm.formState.errors.email?.message}>
              <Input type="email" {...createForm.register('email')} />
            </FormField>
            <FormField label="Phone" required error={createForm.formState.errors.phone?.message}>
              <Input {...createForm.register('phone')} />
            </FormField>
            <FormField label="Initial Password" required error={createForm.formState.errors.password?.message}>
              <Input type="password" {...createForm.register('password')} />
            </FormField>
            <FormField label="Student ID" required error={createForm.formState.errors.student_code?.message}>
              <Input {...createForm.register('student_code')} />
            </FormField>
            <FormField label="Admission Number" required error={createForm.formState.errors.admission_number?.message}>
              <Input {...createForm.register('admission_number')} />
            </FormField>
            <FormField label="Department" required error={createForm.formState.errors.department_id?.message}>
              <Select {...createForm.register('department_id')}>
                <option value="">Select department...</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Course" required error={createForm.formState.errors.course_id?.message}>
              <Select {...createForm.register('course_id')}>
                <option value="">Select course...</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Semester">
              <Select {...createForm.register('current_semester_id')}>
                <option value="">Select semester...</option>
                {semesters.map((s) => <option key={s.id} value={s.id}>{s.course?.code} • {s.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Academic Year">
              <Select {...createForm.register('academic_year_id')}>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Roll Number"><Input {...createForm.register('roll_number')} /></FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Section"><Input {...createForm.register('section')} /></FormField>
              <FormField label="Batch"><Input {...createForm.register('batch')} /></FormField>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              {createForm.formState.isSubmitting ? 'Creating...' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit / Transfer / Status Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Edit / Transfer Student" size="lg">
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name"><Input value={editState.full_name} onChange={(e) => setEditState((s) => ({ ...s, full_name: e.target.value }))} /></FormField>
              <FormField label="Phone"><Input value={editState.phone} onChange={(e) => setEditState((s) => ({ ...s, phone: e.target.value }))} /></FormField>
              <FormField label="Department">
                <Select value={editState.department_id} onChange={(e) => setEditState((s) => ({ ...s, department_id: e.target.value }))}>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Course">
                <Select value={editState.course_id} onChange={(e) => setEditState((s) => ({ ...s, course_id: e.target.value }))}>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Semester">
                <Select value={editState.current_semester_id} onChange={(e) => setEditState((s) => ({ ...s, current_semester_id: e.target.value }))}>
                  <option value="">Unassigned</option>
                  {semesters.map((s) => <option key={s.id} value={s.id}>{s.course?.code} • {s.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Student Status">
                <Select value={editState.status} onChange={(e) => setEditState((s) => ({ ...s, status: e.target.value }))}>
                  <option value="active">Active</option>
                  <option value="promoted">Promoted</option>
                  <option value="transferred">Transferred</option>
                  <option value="graduated">Graduated</option>
                  <option value="suspended">Suspended</option>
                  <option value="inactive">Inactive</option>
                </Select>
              </FormField>
              <FormField label="Roll Number"><Input value={editState.roll_number} onChange={(e) => setEditState((s) => ({ ...s, roll_number: e.target.value }))} /></FormField>
              <FormField label="Section"><Input value={editState.section} onChange={(e) => setEditState((s) => ({ ...s, section: e.target.value }))} /></FormField>
              <FormField label="Guardian Name"><Input value={editState.guardian_name} onChange={(e) => setEditState((s) => ({ ...s, guardian_name: e.target.value }))} /></FormField>
              <FormField label="Guardian Phone"><Input value={editState.guardian_phone} onChange={(e) => setEditState((s) => ({ ...s, guardian_phone: e.target.value }))} /></FormField>
            </div>
            <FormField label="Transfer / Status Remarks">
              <Textarea rows={2} value={editState.transfer_details} onChange={(e) => setEditState((s) => ({ ...s, transfer_details: e.target.value }))} />
            </FormField>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save Changes</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Student Profile & Document Vault Modal */}
      <Modal open={Boolean(profileTarget)} onClose={() => setProfileTarget(null)} title="Student Profile & Documents" size="lg">
        {profileTarget && (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {profilePhotoUrl ? (
                <img src={profilePhotoUrl} alt={profileTarget.profile?.full_name} className="h-20 w-20 rounded-xl object-cover border" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-slate-100 text-xs font-semibold text-slate-400 dark:bg-slate-800">
                  No Photo
                </div>
              )}
              <div className="space-y-1 text-xs">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{profileTarget.profile?.full_name}</h3>
                <p>{profileTarget.student_code} • Adm: {profileTarget.admission_number}</p>
                <p className="text-slate-500">{profileTarget.course?.name} • {profileTarget.semester?.name} • Sec {profileTarget.section}</p>
                <p className="text-slate-500">Admitted: {formatDate(profileTarget.admission_date)}</p>
              </div>
            </div>

            {canManage && (
              <div className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2 dark:border-slate-800">
                <div className="space-y-2">
                  <FileUpload
                    label="Update Student Photo"
                    accept=".jpg,.jpeg,.png,.webp"
                    allowedMimeTypes={FILE_LIMITS.IMAGE_TYPES}
                    maxBytes={FILE_LIMITS.IMAGE_MAX_BYTES}
                    value={photoFile}
                    onChange={setPhotoFile}
                  />
                  {photoFile && (
                    <button type="button" onClick={handleUploadPhoto} className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white">
                      <Upload className="h-3.5 w-3.5" /> Save Photo
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  <FormField label="Document Type">
                    <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                      <option value="marksheet_10">10th Marksheet</option>
                      <option value="marksheet_12">12th Marksheet</option>
                      <option value="transfer_certificate">Transfer Certificate</option>
                      <option value="id_proof">Government ID Proof</option>
                      <option value="other">Other</option>
                    </Select>
                  </FormField>
                  <FileUpload label="Upload Student Document" value={docFile} onChange={setDocFile} />
                  {docFile && (
                    <button type="button" onClick={handleUploadDoc} className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white">
                      <Upload className="h-3.5 w-3.5" /> Upload Document
                    </button>
                  )}
                </div>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Uploaded Documents ({profileDocs.length})</h4>
              {profileDocs.length === 0 ? (
                <p className="text-xs text-slate-400">No documents uploaded.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {profileDocs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <div>
                        <p className="font-semibold">{doc.document_name}</p>
                        <p className="text-slate-500 uppercase">{doc.document_type.replace(/_/g, ' ')}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const bucket = doc.student_id ? STORAGE_BUCKETS.STUDENT_DOCUMENTS : STORAGE_BUCKETS.ADMISSION_DOCUMENTS;
                          const url = await getSignedUrl(bucket, doc.file_path);
                          if (url) window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        View File
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Promote Modal */}
      <Modal open={Boolean(promoteTarget)} onClose={() => setPromoteTarget(null)} title="Promote Student Semester">
        {promoteTarget && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Promote <strong>{promoteTarget.profile?.full_name}</strong> ({promoteTarget.student_code}) from{' '}
              <strong>{promoteTarget.semester?.name || 'Current'}</strong> to:
            </p>
            <FormField label="Target Semester" required>
              <Select value={promoteSemId} onChange={(e) => setPromoteSemId(e.target.value)}>
                <option value="">Select target semester...</option>
                {semesters
                  .filter((s) => s.course_id === promoteTarget.course_id)
                  .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </FormField>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPromoteTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="button" disabled={!promoteSemId} onClick={handlePromote} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                Confirm Promotion
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Excel Import Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Bulk Import Students from Excel" size="lg">
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
            <span>Download the standard Excel template with required headers (`department_code`, `course_code`, etc.).</span>
            <button type="button" onClick={downloadStudentImportTemplate} className="font-semibold text-blue-700 hover:underline">
              Download Template
            </button>
          </div>
          <FileUpload
            label="Select .xlsx Excel File"
            accept=".xlsx"
            allowedMimeTypes={['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']}
            onChange={handleExcelSelect}
          />
          {importRows.length > 0 && (
            <div className="max-h-52 overflow-auto rounded-xl border p-3 text-xs">
              <p className="mb-2 font-semibold">{importRows.length} rows ready:</p>
              {importRows.slice(0, 10).map((r, i) => (
                <div key={i} className="border-b py-1">
                  {r.full_name} • {r.email} • {r.department_code}/{r.course_code}
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button
              type="button"
              disabled={importing || importRows.length === 0}
              onClick={handleBulkImport}
              className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {importing ? 'Importing...' : `Import ${importRows.length} Students`}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          try {
            await deactivateOrDeleteStudent(deleteTarget.id, deleteTarget.profile_id, true);
            toast.success('Student account deactivated.');
            setDeleteTarget(null);
            loadStudents();
          } catch (err) {
            toast.error(err.message);
          }
        }}
        title="Deactivate Student?"
        description={`This will deactivate ${deleteTarget?.profile?.full_name}'s login access and mark the student inactive.`}
        confirmLabel="Deactivate Student"
      />
    </div>
  );
}
