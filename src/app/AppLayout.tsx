import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Blocks,
  BookOpen,
  Calendar,
  CalendarRange,
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  FolderOpen,
  History,
  Home,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { repos } from '../core/localStorageRepos.ts';
import type { Employee } from '../core/types.ts';
import { useApp } from './AppContext.tsx';
import { getAllNavItems, type ModuleNavItem } from './moduleRegistry.ts';
import { Avatar, BrandLogo, ConfirmDialog } from '../ui/components.tsx';
import { NotificationBell } from '../ui/NotificationBell.tsx';

function NavIcon({
  name,
  className = 'w-[18px] h-[18px]',
}: {
  name: ModuleNavItem['iconName'];
  className?: string;
}) {
  switch (name) {
    case 'home': return <Home className={className} />;
    case 'file-text': return <FileText className={className} />;
    case 'calendar': return <Calendar className={className} />;
    case 'calendar-range': return <CalendarRange className={className} />;
    case 'book-open': return <BookOpen className={className} />;
    case 'user': return <User className={className} />;
    case 'layout-dashboard': return <LayoutDashboard className={className} />;
    case 'inbox': return <Inbox className={className} />;
    case 'users': return <Users className={className} />;
    case 'upload': return <Upload className={className} />;
    case 'bar-chart-3': return <BarChart3 className={className} />;
    case 'shield-check': return <ShieldCheck className={className} />;
    case 'history': return <History className={className} />;
    case 'clock': return <Clock className={className} />;
    case 'check-square': return <CheckSquare className={className} />;
    case 'folder-open': return <FolderOpen className={className} />;
    case 'wallet': return <Wallet className={className} />;
    case 'blocks': return <Blocks className={className} />;
  }
}

export function AppLayout({
  currentPath,
  children,
}: {
  currentPath: string;
  children: React.ReactNode;
}) {
  const {
    user,
    area,
    can,
    isModuleEnabled,
    navigate,
    logout,
    resetSampleData,
    dataVersion,
  } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const searchRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const cleanPath = currentPath.split('?')[0];

  const navItems = useMemo(
    () =>
      getAllNavItems(area).filter(
        (item) =>
          isModuleEnabled(item.moduleKey) &&
          item.requiredPermissions.every((p) => can(p)),
      ),
    [area, can, isModuleEnabled],
  );

  const bottomItems = useMemo(
    () =>
      navItems
        .filter((n) => n.showInBottomNav)
        .sort((a, b) => (a.bottomNavOrder ?? 99) - (b.bottomNavOrder ?? 99))
        .slice(0, 5),
    [navItems],
  );

  useEffect(() => {
    if (area !== 'manager') return;
    let active = true;
    repos.employees.getAll(user.id).then((list) => {
      if (active) setEmployees(list);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [area, user.id, dataVersion]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { navMatches: [], empMatches: [] };
    const navMatches = navItems.filter((n) => n.label.toLowerCase().includes(q)).slice(0, 5);
    const empMatches =
      area === 'manager'
        ? employees
            .filter(
              (e) =>
                e.name.toLowerCase().includes(q) ||
                e.email.toLowerCase().includes(q) ||
                e.department.toLowerCase().includes(q) ||
                e.employeeCode.toLowerCase().includes(q),
            )
            .slice(0, 5)
        : [];
    return { navMatches, empMatches };
  }, [searchQuery, navItems, area, employees]);

  const isActive = (itemPath: string) => {
    if (cleanPath === itemPath) return true;
    if (itemPath === '/manager/team' && cleanPath.startsWith('/manager/team/')) return true;
    return false;
  };

  return (
    <div className="min-h-screen bg-[#F6F5FA] text-[#1B1530] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:shrink-0 md:sticky md:top-0 md:h-screen bg-white border-r border-[#E8E5F0] portal-transition ${
          collapsed ? 'md:w-[72px]' : 'md:w-[240px]'
        }`}
      >
        <div
          className={`flex items-center h-16 border-b border-[#E8E5F0] shrink-0 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={32} />
            {!collapsed ? (
              <span className="text-[15px] font-semibold tracking-tight text-[#1B1530] whitespace-nowrap truncate">
                Avanzar Health
              </span>
            ) : null}
          </div>
          {!collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="w-8 h-8 flex items-center justify-center rounded-[8px] text-[#5F5875] hover:text-[#1B1530] hover:bg-[#F6F5FA] portal-transition cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = isActive(item.path);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                aria-current={active ? 'page' : undefined}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  collapsed ? 'justify-center px-0' : 'gap-3 px-3'
                } h-10 rounded-[10px] text-[14px] font-medium portal-transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#EDE9FE] text-[#3C1B8A]'
                    : 'text-[#5F5875] hover:bg-[#F6F5FA] hover:text-[#1B1530]'
                }`}
              >
                <NavIcon
                  name={item.iconName}
                  className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#6D1ECC]' : 'text-[#7B7491]'}`}
                />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className={collapsed ? 'border-t border-[#E8E5F0] p-3' : undefined}>
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full h-10 flex items-center justify-center rounded-[10px] text-[#5F5875] hover:text-[#1B1530] hover:bg-[#F6F5FA] portal-transition cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-[#E8E5F0] px-4 md:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex md:hidden items-center gap-2 shrink-0">
              <BrandLogo size={28} />
              <span className="text-[14px] font-semibold text-[#1B1530] hidden sm:inline">
                Avanzar Health
              </span>
            </div>

            <div ref={searchRef} className="relative flex-1 max-w-md min-w-0">
              <Search
                className="w-4 h-4 text-[#8E87A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder={area === 'manager' ? 'Search team or pages…' : 'Search pages…'}
                aria-label="Search portal"
                className="w-full h-9 pl-9 pr-3 text-[13px] bg-[#F6F5FA] border border-[#E8E5F0] rounded-[10px] text-[#1B1530] placeholder:text-[#8E87A3] focus:bg-white focus:border-[#6D1ECC] focus:outline-none focus:ring-2 focus:ring-[#6D1ECC]/15 portal-transition"
              />
              {searchOpen && searchQuery.trim() ? (
                <div className="absolute left-0 right-0 top-11 bg-white border border-[#E8E5F0] rounded-[12px] shadow-xl py-2 z-50 max-h-80 overflow-y-auto">
                  {searchResults.navMatches.length === 0 && searchResults.empMatches.length === 0 ? (
                    <p className="px-4 py-3 text-[13px] text-[#5F5875]">No matches found.</p>
                  ) : (
                    <>
                      {searchResults.navMatches.length > 0 ? (
                        <div>
                          <p className="px-3.5 py-1 text-[11px] font-semibold text-[#5F5875] uppercase tracking-wider">
                            Pages
                          </p>
                          {searchResults.navMatches.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                navigate(item.path);
                                setSearchQuery('');
                                setSearchOpen(false);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer text-left"
                            >
                              <NavIcon name={item.iconName} className="w-4 h-4 text-[#6D1ECC]" />
                              <span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {searchResults.empMatches.length > 0 ? (
                        <div className={searchResults.navMatches.length > 0 ? 'mt-1 pt-1 border-t border-[#E8E5F0]' : ''}>
                          <p className="px-3.5 py-1 text-[11px] font-semibold text-[#5F5875] uppercase tracking-wider">
                            People
                          </p>
                          {searchResults.empMatches.map((emp) => (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => {
                                navigate(`/manager/team/${emp.id}`);
                                setSearchQuery('');
                                setSearchOpen(false);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left hover:bg-[#F6F5FA] cursor-pointer"
                            >
                              <Avatar name={emp.name} avatarUrl={emp.avatarUrl} size="xs" />
                              <div className="min-w-0">
                                <p className="text-[13px] font-medium text-[#1B1530] truncate">{emp.name}</p>
                                <p className="text-[12px] text-[#5F5875] truncate">
                                  {emp.designation} · {emp.department}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell userId={user.id} refreshKey={dataVersion} onNavigate={navigate} />

            {/* Profile Menu */}
            <div ref={profileRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-[10px] hover:bg-[#F6F5FA] portal-transition cursor-pointer"
                aria-expanded={profileOpen}
              >
                <Avatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
                <div className="text-left leading-tight hidden lg:block">
                  <p className="text-[13px] font-medium text-[#1B1530] truncate max-w-[140px]">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-[#5F5875]">
                    {area === 'manager' ? 'Manager' : user.department}
                  </p>
                </div>
                <ChevronDown className="w-4 h-4 text-[#5F5875]" />
              </button>

              {profileOpen ? (
                <div className="absolute right-0 top-12 w-60 bg-white border border-[#E8E5F0] rounded-[12px] shadow-xl py-1.5 z-50">
                  <div className="px-3.5 py-2.5 border-b border-[#E8E5F0]">
                    <p className="text-[13px] font-semibold text-[#1B1530] truncate">{user.name}</p>
                    <p className="text-[12px] text-[#5F5875] truncate">{user.email}</p>
                  </div>
                  <div className="py-1">
                    {area === 'employee' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate('/employee/profile');
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer"
                      >
                        <User className="w-4 h-4 text-[#5F5875]" />
                        My profile
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            navigate('/manager/my-leave');
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-[#5F5875]" />
                          My leave
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            navigate('/manager/modules');
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer"
                        >
                          <Blocks className="w-4 h-4 text-[#5F5875]" />
                          Modules
                        </button>
                      </>
                    )}
                    {area === 'manager' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setResetOpen(true);
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#1B1530] hover:bg-[#F6F5FA] cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 text-[#5F5875]" />
                        Restore original data
                      </button>
                    ) : null}
                  </div>
                  <div className="pt-1 border-t border-[#E8E5F0]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-[13px] text-[#991B1B] hover:bg-[#FEE2E2]/60 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="md:hidden w-9 h-9 flex items-center justify-center rounded-[10px] text-[#5F5875] hover:bg-[#F6F5FA] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 md:px-6 md:py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Phone Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-[#E8E5F0] grid"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, bottomItems.length)}, minmax(0, 1fr))` }}
        aria-label="Mobile navigation"
      >
        {bottomItems.map((item) => {
          const active = isActive(item.path);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium portal-transition cursor-pointer ${
                active ? 'text-[#6D1ECC]' : 'text-[#5F5875]'
              }`}
            >
              <NavIcon name={item.iconName} className="w-5 h-5" />
              <span className="truncate max-w-full">{item.shortLabel ?? item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Phone Drawer Menu */}
      {mobileMenuOpen ? (
        <div className="md:hidden fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="fixed inset-0 bg-[#1B1530]/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-[82vw] max-w-xs h-full bg-white flex flex-col border-l border-[#E8E5F0]">
            <div className="flex items-center justify-between px-4 h-16 border-b border-[#E8E5F0]">
              <span className="font-semibold text-[15px] text-[#1B1530]">Menu</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 -mr-1.5 flex items-center justify-center rounded-[10px] text-[#5F5875]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-[#E8E5F0] flex items-center gap-3">
              <Avatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-[#1B1530] truncate">{user.name}</p>
                <p className="text-[12px] text-[#5F5875] truncate">{user.email}</p>
              </div>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigate(item.path);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 h-10 rounded-[10px] text-[14px] font-medium ${
                      active ? 'bg-[#EDE9FE] text-[#3C1B8A]' : 'text-[#5F5875]'
                    }`}
                  >
                    <NavIcon name={item.iconName} className="w-[18px] h-[18px] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#E8E5F0] space-y-1">
              {area === 'manager' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setResetOpen(true);
                  }}
                  className="w-full h-10 px-3 flex items-center gap-3 rounded-[10px] text-[13px] text-[#5F5875] hover:bg-[#F6F5FA]"
                >
                  <RotateCcw className="w-4 h-4" />
                  Restore original data
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="w-full h-10 px-3 flex items-center gap-3 rounded-[10px] text-[13px] text-[#991B1B] hover:bg-[#FEE2E2]/60"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={resetOpen}
        title="Restore original data?"
        message="This puts every record back to how it started on this device. Requests and changes made here will be removed."
        confirmLabel="Restore"
        destructive
        onConfirm={async () => {
          setResetOpen(false);
          await resetSampleData();
        }}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
