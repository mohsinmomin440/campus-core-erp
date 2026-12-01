import {
  LayoutDashboard,
  Users,
  GraduationCap,
  UserCheck,
  Building2,
  BookOpenCheck,
  FilePlus2,
  ClipboardCheck,
  CalendarCheck2,
  FileSpreadsheet,
  Award,
  CreditCard,
  BadgeDollarSign,
  FolderKanban,
  FileText,
  HelpCircle,
  CalendarClock,
  Library,
  Bus,
  BedDouble,
  Briefcase,
  Sparkles,
  Megaphone,
  Bell,
  MessageSquareWarning,
  UsersRound,
  BarChart3,
  Settings,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { ROLES } from '@/utils/constants';

const ALL = Object.values(ROLES);

export const NAV_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, roles: ALL },
      { label: 'Universities', path: '/universities', icon: Globe, roles: [ROLES.SUPER_ADMIN], platformOnly: true },
      { label: 'Parent Portal', path: '/parent-portal', icon: UsersRound, roles: [ROLES.PARENT, ROLES.SUPER_ADMIN, ROLES.ADMIN] },
    ],
  },
  {
    title: 'Academic Core',
    items: [
      { label: 'Students', path: '/students', icon: GraduationCap, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.ACCOUNTANT] },
      { label: 'Faculty', path: '/faculty', icon: UserCheck, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
      { label: 'Departments', path: '/departments', icon: Building2, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD] },
      { label: 'Courses & Semesters', path: '/courses', icon: BookOpenCheck, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY] },
      { label: 'Admissions', path: '/admissions', icon: FilePlus2, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.ACCOUNTANT] },
      { label: 'Timetable', path: '/timetable', icon: CalendarClock, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT, ROLES.PARENT] },
    ],
  },
  {
    title: 'Attendance & Exams',
    items: [
      { label: 'Student Attendance', path: '/attendance', icon: ClipboardCheck, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT, ROLES.PARENT] },
      { label: 'Faculty Attendance', path: '/faculty-attendance', icon: CalendarCheck2, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY] },
      { label: 'Examinations', path: '/examinations', icon: FileSpreadsheet, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT] },
      { label: 'Results & Marksheet', path: '/results', icon: Award, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT, ROLES.PARENT] },
    ],
  },
  {
    title: 'Finance & Aid',
    items: [
      { label: 'Fees & Payments', path: '/fees', icon: CreditCard, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.PARENT] },
      { label: 'Scholarships', path: '/scholarships', icon: BadgeDollarSign, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT] },
    ],
  },
  {
    title: 'Learning & Assessments',
    items: [
      { label: 'Study Materials (LMS)', path: '/lms', icon: FolderKanban, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT] },
      { label: 'Assignments', path: '/assignments', icon: FileText, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT] },
      { label: 'Online Quizzes', path: '/quizzes', icon: HelpCircle, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT] },
    ],
  },
  {
    title: 'Campus Operations',
    items: [
      { label: 'Library', path: '/library', icon: Library, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.LIBRARIAN, ROLES.FACULTY, ROLES.STUDENT] },
      { label: 'Transport', path: '/transport', icon: Bus, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.PARENT] },
      { label: 'Hostel', path: '/hostel', icon: BedDouble, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.PARENT] },
      { label: 'Placements', path: '/placements', icon: Briefcase, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.STUDENT] },
      { label: 'Events & Certificates', path: '/events', icon: Sparkles, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.FACULTY, ROLES.STUDENT] },
    ],
  },
  {
    title: 'Communication & Admin',
    items: [
      { label: 'Notice Board', path: '/notices', icon: Megaphone, roles: ALL },
      { label: 'Notifications', path: '/notifications', icon: Bell, roles: ALL },
      { label: 'Complaints', path: '/complaints', icon: MessageSquareWarning, roles: ALL },
      { label: 'Reports & Analytics', path: '/reports', icon: BarChart3, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HOD, ROLES.ACCOUNTANT, ROLES.LIBRARIAN] },
      { label: 'Users & Roles', path: '/users', icon: Users, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN] },
      { label: 'System Settings', path: '/settings', icon: Settings, roles: [ROLES.SUPER_ADMIN, ROLES.ADMIN] },
      { label: 'Audit Logs & Security', path: '/audit-logs', icon: ShieldCheck, roles: [ROLES.SUPER_ADMIN] },
    ],
  },
];
