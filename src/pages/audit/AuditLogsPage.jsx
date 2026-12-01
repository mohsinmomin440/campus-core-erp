import { useCallback, useEffect, useState } from 'react';
import { Database, Download, Eye, ShieldCheck } from 'lucide-react';
import { fetchAuditLogs } from '@/services/auditService';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { PageHeader } from '@/components/common/PageHeader';
import { Modal } from '@/components/common/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/tables/DataTable';
import { exportToExcel } from '@/lib/excelUtils';
import { formatDateTime } from '@/utils/formatters';

export function AuditLogsPage() {
  const { activeUniversityId } = useAuth();
  const toast = useToast();
  const { page, pageSize, from, to, setPage, setPageSize, resetPage } = usePagination(20);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [actionFilter, setActionFilter] = useState('');

  const [logs, setLogs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inspectRow, setInspectRow] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAuditLogs({
        from,
        to,
        action: actionFilter,
        search: debouncedSearch,
        universityId: activeUniversityId || '',
      });
      setLogs(res.data);
      setTotalCount(res.count);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [actionFilter, activeUniversityId, debouncedSearch, from, to]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleExportAudit = () => {
    exportToExcel({
      sheetName: 'Audit Logs',
      filename: `campuscore_audit_logs_${new Date().toISOString().slice(0, 10)}.xlsx`,
      columns: [
        { header: 'Timestamp', key: 'ts', width: 22 },
        { header: 'Actor', key: 'actor', width: 26 },
        { header: 'Role', key: 'role', width: 16 },
        { header: 'Action', key: 'action', width: 18 },
        { header: 'Table', key: 'table', width: 20 },
        { header: 'Status', key: 'status', width: 12 },
      ],
      rows: logs.map((l) => ({
        ts: l.created_at,
        actor: l.actor?.email || 'system',
        role: l.actor_role || '',
        action: l.action,
        table: l.table_name,
        status: l.status,
      })),
    });
    toast.success('Authorized audit log export downloaded.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs, Security & Backup Controls"
        description="Immutable log of logins, role/permission modifications, financial transactions, data mutations, and free-tier backup guidance."
        actions={
          <button
            type="button"
            onClick={handleExportAudit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" /> Export Audit Excel
          </button>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              Supabase Free-Tier Database Backup Procedure (Manual Export)
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Supabase Free does not include automated daily PITR backups. Super Admins should run weekly manual logical backups via{' '}
              <code>npx supabase db dump --linked -f campuscore_backup.sql</code> and export key tables from the Reports Center.
            </p>
          </div>
        </div>
      </div>

      <DataTable
        loading={loading}
        error={error}
        onRetry={loadLogs}
        data={logs}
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
        searchPlaceholder="Filter by action, table, or actor role..."
        filters={
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              resetPage();
            }}
            className="rounded-lg border px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">All Actions</option>
            <option value="USER_LOGIN">USER_LOGIN</option>
            <option value="USER_LOGOUT">USER_LOGOUT</option>
            <option value="CREATE_USER">CREATE_USER</option>
            <option value="ACTIVATE_USER">ACTIVATE_USER</option>
            <option value="DEACTIVATE_USER">DEACTIVATE_USER</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>
        }
        columns={[
          { accessorKey: 'created_at', header: 'Timestamp', cell: ({ row }) => formatDateTime(row.original.created_at) },
          { id: 'actor', header: 'Actor', cell: ({ row }) => `${row.original.actor?.full_name || 'System'} (${row.original.actor_role || 'system'})` },
          { accessorKey: 'action', header: 'Action', cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.action}</span> },
          { accessorKey: 'table_name', header: 'Entity / Table' },
          { accessorKey: 'status', header: 'Outcome', cell: ({ row }) => <StatusBadge status={row.original.status === 'success' ? 'active' : 'absent'} label={row.original.status} /> },
          {
            id: 'diff',
            header: 'Payload',
            cell: ({ row }) => (
              <button
                type="button"
                onClick={() => setInspectRow(row.original)}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
              >
                <Eye className="h-3.5 w-3.5" /> Inspect
              </button>
            ),
          },
        ]}
      />

      <Modal open={Boolean(inspectRow)} onClose={() => setInspectRow(null)} title="Audit Event Diff Inspector" size="lg">
        {inspectRow && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-blue-700" />
              {inspectRow.action} on {inspectRow.table_name} ({formatDateTime(inspectRow.created_at)})
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-semibold text-slate-500">Previous Data</p>
                <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
                  {JSON.stringify(inspectRow.old_data || {}, null, 2)}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-semibold text-slate-500">New Data</p>
                <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
                  {JSON.stringify(inspectRow.new_data || {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
