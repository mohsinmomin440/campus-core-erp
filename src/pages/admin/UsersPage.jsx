import { useCallback, useEffect, useState } from 'react';
import { Plus, Power, Shield } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { useDebounce } from '@/hooks/useDebounce';
import { listDepartments } from '@/services/academicService';
import { invokeAdminFunction } from '@/services/studentService';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FormField, Input, Select } from '@/components/forms/FormFields';
import { DataTable } from '@/components/tables/DataTable';
import { ALL_ROLES, ROLE_BADGE_COLORS, ROLE_LABELS, ROLES } from '@/utils/constants';
import { formatDateTime } from '@/utils/formatters';

export function UsersPage() {
  const { hasRole, activeUniversityId } = useAuth();
  const toast = useToast();
  const isSuperAdmin = hasRole([ROLES.SUPER_ADMIN]);

  const { page, pageSize, from, to, setPage, setPageSize, resetPage } = usePagination(15);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [users, setUsers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    role: 'admin',
    department_id: '',
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let q = supabase
        .from('profiles')
        .select('*, roles:user_roles(id, role, department_id, is_primary)', { count: 'exact' })
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .range(from, to);

      if (activeUniversityId) {
        q = q.eq('university_id', activeUniversityId);
      }
      if (debouncedSearch) {
        q = q.or(`full_name.ilike.%${debouncedSearch}%,email.ilike.%${debouncedSearch}%`);
      }

      const [res, deptRes] = await Promise.all([q, listDepartments({ universityId: activeUniversityId || '' })]);
      if (res.error) throw res.error;
      setUsers(res.data || []);
      setTotalCount(res.count || 0);
      setDepartments(deptRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeUniversityId, debouncedSearch, from, to]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await invokeAdminFunction({
        action: 'create_user',
        ...form,
        university_id: activeUniversityId || undefined,
        department_id: form.department_id || null,
      });
      toast.success('User provisioned with authoritative role.');
      setCreateOpen(false);
      setForm({ full_name: '', email: '', phone: '', password: '', role: 'admin', department_id: '' });
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleStatus = async (user) => {
    try {
      await invokeAdminFunction({
        action: 'toggle_user_status',
        user_id: user.id,
        is_active: !user.is_active,
      });
      toast.success(`User ${user.is_active ? 'deactivated' : 'activated'}.`);
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columns = [
    {
      id: 'user',
      header: 'User',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{row.original.full_name}</p>
          <p className="text-[11px] text-slate-500">{row.original.email}</p>
        </div>
      ),
    },
    {
      id: 'roles',
      header: 'Assigned Roles',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {(row.original.roles || []).map((r) => (
            <span key={r.id} className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ROLE_BADGE_COLORS[r.role] || ''}`}>
              {ROLE_LABELS[r.role] || r.role}
            </span>
          ))}
        </div>
      ),
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    {
      accessorKey: 'last_login_at',
      header: 'Last Login',
      cell: ({ row }) => formatDateTime(row.original.last_login_at),
    },
    {
      id: 'actions',
      header: 'Control',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => toggleStatus(row.original)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
            row.original.is_active
              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300'
              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300'
          }`}
        >
          <Power className="h-3.5 w-3.5" />
          {row.original.is_active ? 'Deactivate' : 'Activate'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Role Provisioning"
        description="Provision administrators, accountants, librarians, HODs, faculty, parents & manage account activation."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            <Plus className="h-4 w-4" /> Provision User
          </button>
        }
      />

      <DataTable
        data={users}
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
        searchPlaceholder="Search name or email..."
        loading={loading}
        error={error}
        onRetry={loadUsers}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Provision New ERP User">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <FormField label="Full Name" required>
            <Input value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} required />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Email" required>
              <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
            </FormField>
            <FormField label="Phone">
              <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Role" required>
              <Select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
                {ALL_ROLES.filter((r) => isSuperAdmin || r !== ROLES.SUPER_ADMIN).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Department (required for HOD/Faculty)">
              <Select value={form.department_id} onChange={(e) => setForm((f) => ({ ...f, department_id: e.target.value }))}>
                <option value="">None / Institution-wide</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
          </div>
          <FormField label="Initial Password" required>
            <Input type="password" minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white">
              <Shield className="h-3.5 w-3.5" /> Provision Account
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
