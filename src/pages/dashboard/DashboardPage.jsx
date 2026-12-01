import { useAuth } from '@/contexts/AuthContext';
import { ROLES } from '@/utils/constants';
import { AdminDashboard } from '@/pages/dashboard/AdminDashboard';
import {
  AccountantDashboard,
  FacultyDashboard,
  HodDashboard,
  LibrarianDashboard,
  ParentDashboard,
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
    case ROLES.LIBRARIAN:
      return <LibrarianDashboard />;
    case ROLES.STUDENT:
      return <StudentDashboard />;
    case ROLES.PARENT:
      return <ParentDashboard />;
    default:
      return <AdminDashboard isSuperAdmin={false} />;
  }
}
