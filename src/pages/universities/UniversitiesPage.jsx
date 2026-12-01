import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Copy,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { rawSupabase as supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useToast } from '@/contexts/ToastContext';
import { invokeAdminFunction } from '@/services/studentService';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/tables/DataTable';
import { FormField, Input, Select, Textarea } from '@/components/forms/FormFields';
import { formatDate } from '@/utils/formatters';

const INITIAL_FORM = {
  name: '',
  code: '',
  university_type: 'university',
  email: '',
  phone: '',
  website: '',
  address: '',
  admin_name: '',
  admin_email: '',
  admin_password: '',
};

export function UniversitiesPage() {
  const { isPlatformSuperAdmin, activeUniversityId, setActiveUniversityId } = useAuth();
  const { refreshSettings } = useSettings();
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [metrics, setMetrics] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);

  const loadUniversities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let q = supabase.from('universities').select('*').is('deleted_at', null).order('name');
      if (search.trim()) {
        q = q.or(`name.ilike.%${search.trim()}%,code.ilike.%${search.trim()}%,slug.ilike.%${search.trim()}%`);
      }

      const [uniRes, stuRes, facRes, deptRes] = await Promise.all([
        q,
        supabase.from('students').select('university_id').is('deleted_at', null),
        supabase.from('faculty').select('university_id').is('deleted_at', null),
        supabase.from('departments').select('university_id').is('deleted_at', null),
      ]);

      if (uniRes.error) throw uniRes.error;
      const list = uniRes.data || [];
      const countMap = {};
      list.forEach((u) => {
        countMap[u.id] = {
          students: (stuRes.data || []).filter((s) => s.university_id === u.id).length,
          faculty: (facRes.data || []).filter((f) => f.university_id === u.id).length,
          departments: (deptRes.data || []).filter((d) => d.university_id === u.id).length,
        };
      });

      setRows(list);
      setMetrics(countMap);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadUniversities();
  }, [loadUniversities]);

  if (!isPlatformSuperAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-rose-600" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Platform Super Admin Access Required
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Only Platform-level Super Administrators can onboard, suspend, or switch across multiple university tenants.
        </p>
      </div>
    );
  }

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await invokeAdminFunction({
        action: 'create_university',
        ...form,
        code: form.code.trim().toUpperCase(),
      });
      toast.success(`University ${result.university?.name || form.name} created and initialized!`);
      setCreateOpen(false);
      setForm(INITIAL_FORM);
      await refreshSettings();
      await loadUniversities();
      if (result.university?.id) {
        setActiveUniversityId(result.university.id);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (uni) => {
    try {
      const { error: updateErr } = await supabase
        .from('universities')
        .update({ is_active: !uni.is_active })
        .eq('id', uni.id);
      if (updateErr) throw updateErr;
      toast.success(`${uni.code} ${uni.is_active ? 'suspended' : 'activated'}.`);
      await refreshSettings();
      await loadUniversities();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCopyApplyLink = async (uni) => {
    const url = `${window.location.origin}/apply?u=${encodeURIComponent(uni.slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Copied admission link for ${uni.code}`);
    } catch {
      toast.info(url);
    }
  };

  const activeCount = rows.filter((r) => r.is_active).length;
  const suspendedCount = rows.filter((r) => !r.is_active).length;
  const activeWorkspace = rows.find((r) => r.id === activeUniversityId);

  const columns = [
    {
      header: 'University',
      accessorKey: 'name',
      cell: ({ row }) => {
        const u = row.original;
        const isCurrent = u.id === activeUniversityId;
        return (
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-blue-900 dark:bg-blue-900/50 dark:text-blue-200">
                {u.code}
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">{u.name}</span>
              {isCurrent && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  Active Workspace
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {u.email} · /{u.slug} · {u.university_type.replace('_', ' ')}
            </p>
          </div>
        );
      },
    },
    {
      header: 'Scale',
      id: 'scale',
      cell: ({ row }) => {
        const m = metrics[row.original.id] || { students: 0, faculty: 0, departments: 0 };
        return (
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold">{m.students}</span> students ·{' '}
            <span className="font-semibold">{m.faculty}</span> faculty ·{' '}
            <span className="font-semibold">{m.departments}</span> depts
          </div>
        );
      },
    },
    {
      header: 'Tier & Created',
      accessorKey: 'subscription_tier',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-semibold uppercase text-slate-700 dark:text-slate-200">
            {row.original.subscription_tier}
          </p>
          <p className="text-slate-500">{formatDate(row.original.created_at)}</p>
        </div>
      ),
    },
    {
      header: 'Status',
      accessorKey: 'is_active',
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />
      ),
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }) => {
        const u = row.original;
        const isCurrent = u.id === activeUniversityId;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveUniversityId(u.id);
                toast.success(`Switched workspace to ${u.code} — ${u.name}`);
              }}
              disabled={isCurrent}
              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-40 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
            >
              <ArrowRightLeft className="h-3 w-3" />
              {isCurrent ? 'Selected' : 'Switch'}
            </button>
            <button
              type="button"
              onClick={() => handleCopyApplyLink(u)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title="Copy university-specific public admission link"
            >
              <Copy className="h-3 w-3" />
              Apply URL
            </button>
            <button
              type="button"
              onClick={() => handleToggleActive(u)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                u.is_active
                  ? 'border-amber-200 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300'
                  : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
              }`}
            >
              {u.is_active ? (
                <>
                  <PauseCircle className="h-3 w-3" /> Suspend
                </>
              ) : (
                <>
                  <PlayCircle className="h-3 w-3" /> Activate
                </>
              )}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="University Tenant Console"
        description="Onboard new universities, manage tenant status, and switch active university workspaces."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            <Plus className="h-4 w-4" /> Onboard University
          </button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Universities" value={rows.length} icon={Building2} color="blue" />
        <StatCard label="Active Tenants" value={activeCount} icon={CheckCircle2} color="emerald" />
        <StatCard label="Suspended" value={suspendedCount} icon={PauseCircle} color="amber" />
        <StatCard
          label="Active Workspace"
          value={activeWorkspace?.code || 'None'}
          icon={Users}
          color="indigo"
        />
      </div>

      <DataTable
        data={rows}
        columns={columns}
        loading={loading}
        error={error}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search universities by name, code, or slug..."
        emptyTitle="No universities registered"
        emptyDescription="Click 'Onboard University' to provision your first institution tenant."
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Onboard New University Tenant"
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="University / Institution Name" required>
              <Input
                required
                placeholder="e.g. Nexora Global University"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </FormField>
            <FormField label="Short Code" required>
              <Input
                required
                placeholder="e.g. NGU"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              />
            </FormField>
            <FormField label="Institution Type" required>
              <Select
                value={form.university_type}
                onChange={(e) => setForm({ ...form, university_type: e.target.value })}
              >
                <option value="university">University</option>
                <option value="autonomous_college">Autonomous College</option>
                <option value="institute">Technical Institute</option>
                <option value="polytechnic">Polytechnic</option>
              </Select>
            </FormField>
            <FormField label="Official Registrar Email" required>
              <Input
                type="email"
                required
                placeholder="registrar@university.edu"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </FormField>
            <FormField label="Phone">
              <Input
                placeholder="+91-..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </FormField>
            <FormField label="Website">
              <Input
                placeholder="https://university.edu"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
              />
            </FormField>
          </div>

          <FormField label="Campus Address">
            <Textarea
              rows={2}
              placeholder="City, State, Postal Code"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </FormField>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Initial University Administrator Account
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Admin Full Name" required>
                <Input
                  required
                  placeholder="Dr. A. Mehta"
                  value={form.admin_name}
                  onChange={(e) => setForm({ ...form, admin_name: e.target.value })}
                />
              </FormField>
              <FormField label="Admin Email" required>
                <Input
                  type="email"
                  required
                  placeholder="admin@university.edu"
                  value={form.admin_email}
                  onChange={(e) => setForm({ ...form, admin_email: e.target.value })}
                />
              </FormField>
              <FormField label="Initial Password" required>
                <Input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Min 8 characters"
                  value={form.admin_password}
                  onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                />
              </FormField>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
            >
              {saving ? 'Provisioning Tenant...' : 'Create University & Admin'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
