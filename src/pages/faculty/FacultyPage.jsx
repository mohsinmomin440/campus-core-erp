import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Download, Edit2, Eye, Plus, UserCheck } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { facultyCreateSchema } from '@/validations/academicSchemas';
import { listDepartments, listSubjectAllocations } from '@/services/academicService';
import { createFacultyAccount, listFaculty, updateFaculty } from '@/services/facultyService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { generateReportTablePdf } from '@/lib/pdfGenerator';
import { ROLES } from '@/utils/constants';
import { formatDate, formatTime } from '@/utils/formatters';

export function FacultyPage() {
  const { hasRole } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();
  const canManage = hasRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

  const { page, pageSize, from, to, setPage, setPageSize, resetPage } = usePagination(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [departmentFilter, setDepartmentFilter] = useState('');

  const [faculty, setFaculty] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [profileTarget, setProfileTarget] = useState(null);
  const [profileExtra, setProfileExtra] = useState({ allocations: [], timetable: [], leaves: [] });

  const form = useForm({
    resolver: zodResolver(facultyCreateSchema),
    defaultValues: { designation: 'Assistant Professor', experience_years: 2, weekly_workload_hours: 18, is_hod: false },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [facRes, deptRes] = await Promise.all([
        listFaculty({ from, to, search: debouncedSearch, departmentId: departmentFilter }),
        listDepartments(),
      ]);
      setFaculty(facRes.data);
      setTotalCount(facRes.count);
      setDepartments(deptRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, departmentFilter, from, to]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    form.reset({
      full_name: '',
      email: '',
      phone: '',
      password: '',
      employee_code: `FAC-${Math.floor(1000 + Math.random() * 9000)}`,
      department_id: departments[0]?.id || '',
      designation: 'Assistant Professor',
      qualification: 'M.Tech / Ph.D',
      specialization: '',
      experience_years: 2,
      weekly_workload_hours: 18,
      is_hod: false,
    });
    setCreateOpen(true);
  };

  const handleCreate = async (values) => {
    try {
      await createFacultyAccount(values);
      toast.success('Faculty account created.');
      setCreateOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openProfile = async (fac) => {
    setProfileTarget(fac);
    const [allocs, tt, leaves] = await Promise.all([
      listSubjectAllocations({ facultyId: fac.id }),
      supabase.from('timetable').select('*, subject:subjects(name), classroom:classrooms(room_code)').eq('faculty_id', fac.id),
      supabase.from('leave_applications').select('*').eq('faculty_id', fac.id).order('created_at', { ascending: false }).limit(10),
    ]);
    setProfileExtra({ allocations: allocs, timetable: tt.data || [], leaves: leaves.data || [] });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await updateFaculty(
        editTarget.id,
        editTarget.profile_id,
        {
          department_id: editForm.department_id,
          designation: editForm.designation,
          qualification: editForm.qualification,
          specialization: editForm.specialization,
          weekly_workload_hours: Number(editForm.weekly_workload_hours || 18),
          employment_status: editForm.employment_status,
        },
        { full_name: editForm.full_name, phone: editForm.phone }
      );
      toast.success('Faculty record updated.');
      setEditTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExportExcel = () => {
    exportToExcel({
      sheetName: 'Faculty',
      filename: 'campuscore_faculty.xlsx',
      columns: [
        { header: 'Emp Code', key: 'code', width: 16 },
        { header: 'Full Name', key: 'name', width: 24 },
        { header: 'Email', key: 'email', width: 26 },
        { header: 'Department', key: 'dept', width: 20 },
        { header: 'Designation', key: 'desig', width: 20 },
        { header: 'Workload (hrs/wk)', key: 'work', width: 16 },
        { header: 'Status', key: 'status', width: 14 },
      ],
      rows: faculty.map((f) => ({
        code: f.employee_code,
        name: f.profile?.full_name || '',
        email: f.profile?.email || '',
        dept: f.department?.name || '',
        desig: f.designation,
        work: f.weekly_workload_hours,
        status: f.employment_status,
      })),
    });
  };

  const handleExportPdf = () => {
    generateReportTablePdf({
      title: 'Faculty Directory Report',
      collegeInfo: settings,
      filename: 'campuscore_faculty.pdf',
      columns: ['Emp Code', 'Name', 'Department', 'Designation', 'Workload', 'Status'],
      rows: faculty.map((f) => [
        f.employee_code,
        f.profile?.full_name || '—',
        f.department?.code || '—',
        f.designation,
        `${f.weekly_workload_hours} hrs`,
        f.employment_status,
      ]),
    });
  };

  const columns = [
    { accessorKey: 'employee_code', header: 'Emp ID' },
    {
      id: 'name',
      header: 'Faculty Member',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{row.original.profile?.full_name}</p>
          <p className="text-[11px] text-slate-500">{row.original.profile?.email}</p>
        </div>
      ),
    },
    { id: 'dept', header: 'Department', cell: ({ row }) => row.original.department?.name || '—' },
    { accessorKey: 'designation', header: 'Designation' },
    { id: 'workload', header: 'Workload', cell: ({ row }) => `${row.original.weekly_workload_hours} hrs/wk` },
    { accessorKey: 'employment_status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.employment_status} /> },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openProfile(row.original)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
            title="Profile, Workload & Timetable"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditTarget(row.original);
                setEditForm({
                  full_name: row.original.profile?.full_name || '',
                  phone: row.original.profile?.phone || '',
                  department_id: row.original.department_id,
                  designation: row.original.designation,
                  qualification: row.original.qualification || '',
                  specialization: row.original.specialization || '',
                  weekly_workload_hours: row.original.weekly_workload_hours,
                  employment_status: row.original.employment_status,
                });
              }}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
              title="Edit"
            >
              <Edit2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Management"
        description="Manage faculty onboarding, department & subject assignments, workload capacity, and teaching timetables."
        actions={
          <>
            <button type="button" onClick={handleExportExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={handleExportPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" /> PDF
            </button>
            {canManage && (
              <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600">
                <Plus className="h-4 w-4" /> Add Faculty
              </button>
            )}
          </>
        }
      />

      <DataTable
        data={faculty}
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
        searchPlaceholder="Search by Employee ID, designation, specialization..."
        loading={loading}
        error={error}
        onRetry={loadData}
        filters={
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              resetPage();
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        }
      />

      {/* Add Faculty Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Faculty Member" size="lg">
        <form onSubmit={form.handleSubmit(handleCreate)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required error={form.formState.errors.full_name?.message}><Input {...form.register('full_name')} /></FormField>
            <FormField label="Email" required error={form.formState.errors.email?.message}><Input type="email" {...form.register('email')} /></FormField>
            <FormField label="Phone" required error={form.formState.errors.phone?.message}><Input {...form.register('phone')} /></FormField>
            <FormField label="Initial Password" required error={form.formState.errors.password?.message}><Input type="password" {...form.register('password')} /></FormField>
            <FormField label="Employee ID" required><Input {...form.register('employee_code')} /></FormField>
            <FormField label="Department" required>
              <Select {...form.register('department_id')}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
            <FormField label="Designation" required><Input {...form.register('designation')} /></FormField>
            <FormField label="Qualification"><Input {...form.register('qualification')} /></FormField>
            <FormField label="Specialization"><Input {...form.register('specialization')} /></FormField>
            <FormField label="Weekly Workload (Hours)"><Input type="number" {...form.register('weekly_workload_hours')} /></FormField>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" {...form.register('is_hod')} /> Provision with HOD Role
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" disabled={form.formState.isSubmitting} className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              {form.formState.isSubmitting ? 'Creating...' : 'Create Faculty'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Faculty Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Edit Faculty Details">
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <FormField label="Full Name"><Input value={editForm.full_name} onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))} /></FormField>
            <FormField label="Phone"><Input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} /></FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Department">
                <Select value={editForm.department_id} onChange={(e) => setEditForm((f) => ({ ...f, department_id: e.target.value }))}>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Status">
                <Select value={editForm.employment_status} onChange={(e) => setEditForm((f) => ({ ...f, employment_status: e.target.value }))}>
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="resigned">Resigned</option>
                  <option value="retired">Retired</option>
                  <option value="inactive">Inactive</option>
                </Select>
              </FormField>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Designation"><Input value={editForm.designation} onChange={(e) => setEditForm((f) => ({ ...f, designation: e.target.value }))} /></FormField>
              <FormField label="Weekly Workload Hours"><Input type="number" value={editForm.weekly_workload_hours} onChange={(e) => setEditForm((f) => ({ ...f, weekly_workload_hours: e.target.value }))} /></FormField>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">Save</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Faculty Profile, Workload & Timetable Modal */}
      <Modal open={Boolean(profileTarget)} onClose={() => setProfileTarget(null)} title="Faculty Profile & Workload" size="lg">
        {profileTarget && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <UserCheck className="h-8 w-8 text-blue-700" />
              <div>
                <h3 className="text-sm font-bold">{profileTarget.profile?.full_name}</h3>
                <p className="text-slate-500">
                  {profileTarget.employee_code} • {profileTarget.designation} • {profileTarget.department?.name}
                </p>
                <p className="text-slate-500">
                  Qualification: {profileTarget.qualification || '—'} • Joined {formatDate(profileTarget.joining_date)}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border p-4 dark:border-slate-800">
                <h4 className="mb-2 font-semibold uppercase text-slate-500">
                  Allocated Subjects ({profileExtra.allocations.length})
                </h4>
                {profileExtra.allocations.map((a) => (
                  <p key={a.id} className="py-1 border-b last:border-0 dark:border-slate-800">
                    {a.subject?.code} — {a.subject?.name} ({a.course?.code} Sec {a.section})
                  </p>
                ))}
                {profileExtra.allocations.length === 0 && <p className="text-slate-400">No subjects assigned.</p>}
              </div>

              <div className="rounded-xl border p-4 dark:border-slate-800">
                <h4 className="mb-2 font-semibold uppercase text-slate-500">
                  Timetable Slots ({profileExtra.timetable.length})
                </h4>
                {profileExtra.timetable.map((t) => (
                  <p key={t.id} className="py-1 border-b last:border-0 dark:border-slate-800">
                    Day {t.day_of_week}: {formatTime(t.start_time)}–{formatTime(t.end_time)} • {t.subject?.name} ({t.classroom?.room_code})
                  </p>
                ))}
                {profileExtra.timetable.length === 0 && <p className="text-slate-400">No timetable slots.</p>}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
