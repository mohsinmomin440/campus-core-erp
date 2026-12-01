import { Link, Outlet } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_LABELS } from '@/utils/constants';

export function RoleRoute({ allowedRoles = [] }) {
  const { hasRole, primaryRole, roles } = useAuth();

  if (roles.length === 0 || !hasRole(allowedRoles)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Access Restricted</h2>
        <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
          Your active role ({ROLE_LABELS[primaryRole] || primaryRole || 'Unassigned'}) does not have permission to view this module.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 rounded-lg bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  return <Outlet />;
}
