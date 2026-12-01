import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  ChevronRight,
  GraduationCap,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { NAV_SECTIONS } from '@/utils/navigation';
import { ROLE_BADGE_COLORS, ROLE_LABELS } from '@/utils/constants';
import { formatDateTime, getInitials } from '@/utils/formatters';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';

export function AppShell() {
  const {
    profile,
    primaryRole,
    roles,
    isPlatformSuperAdmin,
    activeUniversityId,
    setActiveUniversityId,
    signOut,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { settings, currentAcademicYear, universities, activeUniversity } = useSettings();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  const visibleSections = useMemo(() => {
    return NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          item.roles.some((r) => roles.includes(r)) &&
          (!item.platformOnly || isPlatformSuperAdmin)
      ),
    })).filter((s) => s.items.length > 0);
  }, [isPlatformSuperAdmin, roles]);

  const flatModules = useMemo(
    () => visibleSections.flatMap((s) => s.items),
    [visibleSections]
  );

  const searchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return flatModules.filter((m) => m.label.toLowerCase().includes(q)).slice(0, 6);
  }, [flatModules, quickSearch]);

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    return parts.map((seg, idx) => ({
      label: seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      to: `/${parts.slice(0, idx + 1).join('/')}`,
    }));
  }, [location.pathname]);

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const renderNavLinks = (isMobile = false) => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {visibleSections.map((section) => (
        <div key={section.title}>
          {(!collapsed || isMobile) && (
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {section.title}
            </p>
          )}
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => isMobile && setMobileOpen(false)}
                  title={collapsed && !isMobile ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-blue-900 text-white shadow-xs dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 lg:flex dark:border-slate-800 dark:bg-slate-900 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <Link to="/dashboard" className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white dark:bg-blue-600">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  CampusCore
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {activeUniversity?.code
                    ? `${activeUniversity.code} · ${activeUniversity.name}`
                    : settings?.college_short_name || 'Multi-University ERP'}
                </p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
        {renderNavLinks(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-sm font-bold">CampusCore ERP</span>
                  {activeUniversity && (
                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {activeUniversity.code} · {activeUniversity.name}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex dark:text-slate-400">
              <Link to="/dashboard" className="font-medium hover:text-slate-900 dark:hover:text-white">
                {activeUniversity?.code || settings?.college_short_name || 'ERP'}
              </Link>
              {breadcrumbs.map((crumb) => (
                <span key={crumb.to} className="flex items-center gap-1.5">
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  <Link
                    to={crumb.to}
                    className="font-medium text-slate-700 hover:text-blue-700 dark:text-slate-200"
                  >
                    {crumb.label}
                  </Link>
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Quick Module Jump Search */}
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Jump to module..."
                className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:w-64 focus:border-blue-600 focus:bg-white focus:outline-none transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {searchMatches.length > 0 && (
                <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {searchMatches.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.path}
                        type="button"
                        onClick={() => {
                          navigate(m.path);
                          setQuickSearch('');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Icon className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isPlatformSuperAdmin && universities?.length > 0 ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs dark:border-blue-800 dark:bg-blue-950/50">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" />
                <select
                  aria-label="Active University Workspace"
                  value={activeUniversityId || ''}
                  onChange={(e) => setActiveUniversityId(e.target.value)}
                  className="max-w-[125px] truncate bg-transparent font-semibold text-blue-950 focus:outline-none sm:max-w-[190px] dark:text-blue-200"
                >
                  {universities.map((u) => (
                    <option
                      key={u.id}
                      value={u.id}
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {u.code} — {u.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : activeUniversity ? (
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Building2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                {activeUniversity.code}
              </span>
            ) : null}

            {currentAcademicYear && (
              <span className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 xl:inline-block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                AY {currentAcademicYear.name}
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileMenuOpen(false);
                }}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.is_read) markAsRead(n.id);
                          }}
                          className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                            !n.is_read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {n.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                            {n.message}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {formatDateTime(n.created_at)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-200 p-2 text-center dark:border-slate-800">
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="block rounded-lg py-1.5 text-xs font-medium text-blue-700 hover:bg-slate-50 dark:text-blue-400 dark:hover:bg-slate-800"
                    >
                      Open Notification Center
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 py-1.5 pl-2 pr-3 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-900 text-xs font-bold text-white dark:bg-blue-600">
                  {getInitials(profile?.full_name)}
                </div>
                <div className="hidden sm:block">
                  <p className="max-w-[130px] truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {profile?.full_name || 'User'}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {ROLE_LABELS[primaryRole] || primaryRole || 'Member'}
                  </p>
                </div>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-xs font-semibold">{profile?.full_name}</p>
                    <p className="truncate text-[11px] text-slate-500">{profile?.email}</p>
                    {primaryRole && (
                      <span
                        className={`mt-1.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          ROLE_BADGE_COLORS[primaryRole] || ''
                        }`}
                      >
                        {ROLE_LABELS[primaryRole] || primaryRole}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5">
                    <Link
                      to="/profile"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <User className="h-4 w-4" />
                      Profile & Security
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <ErrorBoundary>
            <Outlet key={activeUniversityId || 'default'} />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
