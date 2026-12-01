import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Download, Edit2, Plus, Trash2, Users } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { departmentSchema } from '@/validations/academicSchemas';
import { listDepartments, saveDepartment, softDeleteDepartment } from '@/services/academicService';
import { listAllFacultyCompact } from '@/services/facultyService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';

export function DepartmentsPage() {
  const { hasRole } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();
  const canEdit = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const [departments, setDepartments] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [deptCounts, setDeptCounts] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [detailDept, setDetailDept] = useState(null);
  const [detailStats, setDetailStats] = useState({ students: [], faculty: [], courses: [], subjects: [] });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(departmentSchema) });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [depts, facs, stuRes, facRes, crsRes] = await Promise.all([
        listDepartments({ search }),
        listAllFacultyCompact().catch(() => []),
        supabase.from('students').select('department_id').is('deleted_at', null),
        supabase.from('faculty').select('department_id').is('deleted_at', null),
        supabase.from('courses').select('department_id').is('deleted_at', null),
      ]);

      const counts = {};
      depts.forEach((d) => {
        counts[d.id] = {
          students: (stuRes.data || []).filter((s) => s.department_id === d.id).length,
          faculty: (facRes.data || []).filter((f) => f.department_id === d.id).length,
          courses: (crsRes.data || []).filter((c) => c.department_id === d.id).length,
        };
      });

      setDepartments(depts);
      setFacultyList(facs);
      setDeptCounts(counts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingDept(null);
    reset({ code: '', name: '', description: '', hod_faculty_id: '' });
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditingDept(dept);
    reset({
      code: dept.code,
      name: dept.name,
      description: dept.description || '',
      hod_faculty_id: dept.hod_faculty_id || '',
    });
    setModalOpen(true);
  };

  const openDetail = async (dept) => {
    setDetailDept(dept);
    const [stu, fac, crs, sub] = await Promise.all([
      supabase.from('students').select('id, student_code, profile:profiles(full_name)').eq('department_id', dept.id).limit(20),
      supabase.from('faculty').select('id, employee_code, designation, profile:profiles(full_name)').eq('department_id', dept.id).limit(20),
      supabase.from('courses').select('id, code, name').eq('department_id', dept.id),
      supabase.from('subjects').select('id, code, name, semester_number').eq('department_id', dept.id),
    ]);
    setDetailStats({
      students: stu.data || [],
      faculty: fac.data || [],
      courses: crs.data || [],
      subjects: sub.data || [],
    });
  };

  const onSubmit = async (values) => {
    try {
      const saved = await saveDepartment(values, editingDept?.id);
      if (values.hod_faculty_id) {
        const fac = facultyList.find((f) => f.id === values.hod_faculty_id);
        if (fac?.profile?.id) {
          await supabase.from('user_roles').upsert(
            {
              user_id: fac.profile.id,
              role: 'hod',
              department_id: saved.id,
              is_primary: false,
            },
            { onConflict: 'user_id,role' }
          );
        }
      }
      toast.success(editingDept ? 'Department updated.' : 'Department created.');
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await softDeleteDepartment(deleteTarget.id);
      toast.success('Department deactivated.');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExportExcel = () => {
    exportToExcel({
      sheetName: 'Departments',
      filename: 'campuscore_departments.xlsx',
      columns: [
        { header: 'Code', key: 'code', width: 14 },
        { header: 'Department Name', key: 'name', width: 32 },
        { header: 'HOD', key: 'hod', width: 24 },
        { header: 'Faculty', key: 'faculty', width: 12 },
        { header: 'Students', key: 'students', width: 12 },
        { header: 'Courses', key: 'courses', width: 12 },
      ],
      rows: departments.map((d) => ({
        code: d.code,
        name: d.name,
        hod: d.hod?.profile?.full_name || 'Unassigned',
        faculty: deptCounts[d.id]?.faculty || 0,
        students: deptCounts[d.id]?.students || 0,
        courses: deptCounts[d.id]?.courses || 0,
      })),
    });
  };

  const handleExportPdf = () => {
    generateReportTablePdf({
      title: 'Academic Departments Report',
      collegeInfo: settings,
      filename: 'campuscore_departments.pdf',
      columns: ['Code', 'Department Name', 'HOD', 'Faculty', 'Students', 'Courses'],
      rows: departments.map((d) => [
        d.code,
        d.name,
        d.hod?.profile?.full_name || 'Unassigned',
        deptCounts[d.id]?.faculty || 0,
        deptCounts[d.id]?.students || 0,
        deptCounts[d.id]?.courses || 0,
      ]),
    });
  };

  const columns = [
    {
      accessorKey: 'code',
      header: 'Code',
      cell: ({ row }) => (
        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
          {row.original.code}
        </span>
      ),
    },
    {
      accessorKey: 'name',
      header: 'Department',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => openDetail(row.original)}
          className="text-left font-semibold text-slate-900 hover:text-blue-700 dark:text-white"
        >
          {row.original.name}
        </button>
      ),
    },
    {
      id: 'hod',
      header: 'Head of Department',
      cell: ({ row }) =>
        row.original.hod?.profile?.full_name ? (
          <span className="text-xs font-medium">{row.original.hod.profile.full_name}</span>
        ) : (
          <span className="text-xs text-slate-400">Unassigned</span>
        ),
    },
    {
      id: 'stats',
      header: 'Statistics',
      cell: ({ row }) => {
        const c = deptCounts[row.original.id] || { students: 0, faculty: 0, courses: 0 };
        return (
          <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>{c.students} Students</span>
            <span>•</span>
            <span>{c.faculty} Faculty</span>
            <span>•</span>
            <span>{c.courses} Courses</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    ...(canEdit
      ? [
          {
            id: 'actions',
            header: 'Actions',
            cell: ({ row }) => (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openDetail(row.original)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
                  title="Inspect Department"
                >
                  <Users className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(row.original)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
                  title="Edit"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(row.original)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  title="Deactivate"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Department Management"
        description="Manage academic departments, assign Heads of Department (HODs), and review departmental capacity."
        actions={
          <>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" />
                Add Department
              </button>
            )}
          </>
        }
      />

      <DataTable
        data={departments}
        columns={columns}
        totalCount={departments.length}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by department code or name..."
        loading={loading}
        error={error}
        onRetry={loadData}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDept ? 'Edit Department' : 'Create Department'}
        subtitle="Configure department details and assign an active faculty member as HOD."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Department Code" required error={errors.code?.message}>
              <Input placeholder="CS" {...register('code')} />
            </FormField>
            <FormField label="Department Name" required error={errors.name?.message}>
              <Input placeholder="Computer Science" {...register('name')} />
            </FormField>
          </div>
          <FormField label="Head of Department (HOD)" error={errors.hod_faculty_id?.message}>
            <Select {...register('hod_faculty_id')}>
              <option value="">— Unassigned —</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.profile?.full_name} ({f.employee_code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Description" error={errors.description?.message}>
            <Textarea rows={3} placeholder="Programs & research scope..." {...register('description')} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
            >
              {isSubmitting ? 'Saving...' : 'Save Department'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailDept)}
        onClose={() => setDetailDept(null)}
        title={detailDept ? `${detailDept.code} — ${detailDept.name}` : ''}
        subtitle="Department Faculty, Courses, Subjects & Students Overview"
        size="lg"
      >
        {detailDept && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
                <Building2 className="h-3.5 w-3.5" /> Courses ({detailStats.courses.length})
              </h3>
              <ul className="space-y-1 text-xs">
                {detailStats.courses.map((c) => (
                  <li key={c.id}>{c.code} — {c.name}</li>
                ))}
                {detailStats.courses.length === 0 && <li className="text-slate-400">None yet</li>}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                Faculty ({detailStats.faculty.length})
              </h3>
              <ul className="space-y-1 text-xs">
                {detailStats.faculty.map((f) => (
                  <li key={f.id}>{f.profile?.full_name} ({f.designation})</li>
                ))}
                {detailStats.faculty.length === 0 && <li className="text-slate-400">None assigned</li>}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                Subjects ({detailStats.subjects.length})
              </h3>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                {detailStats.subjects.map((s) => (
                  <li key={s.id}>{s.code} — {s.name} (Sem {s.semester_number})</li>
                ))}
                {detailStats.subjects.length === 0 && <li className="text-slate-400">None yet</li>}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                Students ({detailStats.students.length})
              </h3>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                {detailStats.students.map((st) => (
                  <li key={st.id}>{st.student_code} — {st.profile?.full_name}</li>
                ))}
                {detailStats.students.length === 0 && <li className="text-slate-400">None enrolled</li>}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Deactivate Department?"
        description={`Are you sure you want to deactivate ${deleteTarget?.name}? Existing historical records will remain preserved.`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}
