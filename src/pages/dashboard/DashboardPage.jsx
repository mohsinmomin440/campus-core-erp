import { useAuth } from '@/contexts/AuthContext';
import { ROLES } from '@/utils/constants';
import { AdminDashboard } from '@/pages/dashboard/AdminDashboard';
import {
  AccountantDashboard,
  FacultyDashboard,
  HodDashboard,
  StudentDashboard,
} from '@/pages/dashboard/RoleDashboards';

export function DashboardPage() {
  const { primaryRole } = useAuth();

  switch (primaryRole) {
    case ROLES.SUPER_ADMIN:
      return <AdminDashboard isSuperAdmin />;
    case ROLES.ADMIN:
      return <AdminDashboard isSuperAdmin={false} />;
    case ROLES.HOD:
      return <HodDashboard />;
    case ROLES.FACULTY:
      return <FacultyDashboard />;
    case ROLES.ACCOUNTANT:
      return <AccountantDashboard />;
    case ROLES.STUDENT:
      return <StudentDashboard />;
    default:
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Dashboard</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            This role-specific dashboard is no longer available. Open an enabled module from the navigation menu.
          </p>
        </div>
      );
  }
}
