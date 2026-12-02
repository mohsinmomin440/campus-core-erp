import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { RoleRoute } from '@/routes/RoleRoute';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { RegisterUniversityPage } from '@/pages/auth/RegisterUniversityPage';
import { PublicAdmissionPage } from '@/pages/admissions/PublicAdmissionPage';
import { ALL_ROLES, ROLES } from '@/utils/constants';

const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProfilePage = lazy(() => import('@/pages/auth/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const UsersPage = lazy(() => import('@/pages/admin/UsersPage').then((m) => ({ default: m.UsersPage })));
const StudentsPage = lazy(() => import('@/pages/students/StudentsPage').then((m) => ({ default: m.StudentsPage })));
const FacultyPage = lazy(() => import('@/pages/faculty/FacultyPage').then((m) => ({ default: m.FacultyPage })));
const DepartmentsPage = lazy(() => import('@/pages/departments/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })));
const CoursesPage = lazy(() => import('@/pages/courses/CoursesPage').then((m) => ({ default: m.CoursesPage })));
const AdmissionsPage = lazy(() => import('@/pages/admissions/AdmissionsPage').then((m) => ({ default: m.AdmissionsPage })));
const StudentAttendancePage = lazy(() => import('@/pages/attendance/StudentAttendancePage').then((m) => ({ default: m.StudentAttendancePage })));
const FacultyAttendancePage = lazy(() => import('@/pages/attendance/FacultyAttendancePage').then((m) => ({ default: m.FacultyAttendancePage })));
const ExaminationsPage = lazy(() => import('@/pages/examinations/ExaminationsPage').then((m) => ({ default: m.ExaminationsPage })));
const ResultsPage = lazy(() => import('@/pages/results/ResultsPage').then((m) => ({ default: m.ResultsPage })));
const FeesPage = lazy(() => import('@/pages/fees/FeesPage').then((m) => ({ default: m.FeesPage })));
const ScholarshipsPage = lazy(() => import('@/pages/scholarships/ScholarshipsPage').then((m) => ({ default: m.ScholarshipsPage })));
const TimetablePage = lazy(() => import('@/pages/timetable/TimetablePage').then((m) => ({ default: m.TimetablePage })));
const NoticesPage = lazy(() => import('@/pages/notices/NoticesPage').then((m) => ({ default: m.NoticesPage })));
const NotificationsPage = lazy(() => import('@/pages/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AuditLogsPage = lazy(() => import('@/pages/audit/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const UniversitiesPage = lazy(() => import('@/pages/universities/UniversitiesPage').then((m) => ({ default: m.UniversitiesPage })));

export function App() {
  return (
    <Suspense fallback={<LoadingSpinner fullScreen label="Loading CampusCore module..." />}>
      <Routes>
        {/* Public Auth & Online Admission Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/register-university" element={<RegisterUniversityPage />} />
        <Route path="/apply" element={<PublicAdmissionPage />} />

        {/* Protected Authenticated ERP Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route element={<RoleRoute allowedRoles={ALL_ROLES} />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/notices" element={<NoticesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.ACCOUNTANT]} />}>
              <Route path="/students" element={<StudentsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD]} />}>
              <Route path="/faculty" element={<FacultyPage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY]} />}>
              <Route path="/courses" element={<CoursesPage />} />
              <Route path="/faculty-attendance" element={<FacultyAttendancePage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.ACCOUNTANT]} />}>
              <Route path="/admissions" element={<AdmissionsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT, ROLES.PARENT]} />}>
              <Route path="/attendance" element={<StudentAttendancePage />} />
              <Route path="/results" element={<ResultsPage />} />
              <Route path="/timetable" element={<TimetablePage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT]} />}>
              <Route path="/examinations" element={<ExaminationsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.PARENT]} />}>
              <Route path="/fees" element={<FeesPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT]} />}>
              <Route path="/scholarships" element={<ScholarshipsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.ACCOUNTANT]} />}>
              <Route path="/reports" element={<ReportsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN]} />}>
              <Route path="/users" element={<UsersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN]} />}>
              <Route path="/universities" element={<UniversitiesPage />} />
              <Route path="/audit-logs" element={<AuditLogsPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
