import React, { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Bot,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileSearch,
  FileText,
  HandHeart,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Users,
  X
} from "lucide-react";
import dilgLogo from "@/assets/dilg-logo.png";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { assistanceApi, documentApi, lguApi, notificationApi } from "@/services/endpoints";
import { RoleName } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDateTime, formatEnumLabel } from "@/utils/formatters";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: RoleName[];
  section: "Core Operations" | "Governance & AI" | "Administration";
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, section: "Core Operations" },
  { to: "/assistance", label: "Assistance Requests", icon: HandHeart, section: "Core Operations" },
  { to: "/documents", label: "Document Management", icon: FileText, section: "Core Operations" },
  { to: "/lgus", label: "LGU Management", icon: Landmark, section: "Core Operations" },
  { to: "/offices", label: "Office Management", icon: Building2, section: "Core Operations" },
  { to: "/ai-intelligence", label: "AI Intelligence", icon: Bot, section: "Governance & AI" },
  { to: "/compliance", label: "Compliance Monitoring", icon: ClipboardCheck, section: "Governance & AI" },
  { to: "/reviews", label: "Document Review", icon: FileSearch, roles: ["ADMIN", "REVIEWER"], section: "Governance & AI" },
  { to: "/communications", label: "Communications", icon: Megaphone, section: "Governance & AI" },
  { to: "/reports", label: "Reports & Analytics", icon: ShieldCheck, section: "Governance & AI" },
  { to: "/notifications", label: "Notifications", icon: Bell, section: "Administration" },
  { to: "/users", label: "User Management", icon: Users, roles: ["ADMIN"], section: "Administration" },
  { to: "/system-admin", label: "System Administration", icon: UserCog, roles: ["ADMIN"], section: "Administration" },
  { to: "/audit-logs", label: "Audit Trail", icon: ShieldAlert, roles: ["ADMIN"], section: "Administration" },
  { to: "/settings", label: "Settings", icon: Settings, section: "Administration" }
];

const ROUTE_TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/assistance": "Assistance Request Management",
  "/documents": "Document Management",
  "/lgus": "LGU Directory & Management",
  "/offices": "DILG Office Management",
  "/ai-intelligence": "AI Document Intelligence",
  "/compliance": "Compliance & Submission Monitoring",
  "/reviews": "Document Review Workspace",
  "/communications": "Communications & Advisories",
  "/reports": "Reports & Analytics",
  "/notifications": "Notification Center",
  "/users": "User Management",
  "/system-admin": "System Administration & RBAC",
  "/audit-logs": "Security Audit Trail",
  "/settings": "Account Settings & MFA Security"
};

export function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    })
  );

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      );
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifDropdownOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.roles || hasRole(...item.roles)),
    [hasRole]
  );

  const notificationsQuery = useQuery({
    queryKey: ["notifications", "header"],
    queryFn: () => notificationApi.list({ page: 1, limit: 8 }),
    refetchInterval: 45_000
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const quickDocsQuery = useQuery({
    queryKey: ["global-search-docs", paletteQuery],
    queryFn: () => documentApi.list({ search: paletteQuery || undefined, limit: 4 }),
    enabled: paletteOpen
  });

  const quickRequestsQuery = useQuery({
    queryKey: ["global-search-assistance", paletteQuery],
    queryFn: () => assistanceApi.list({ search: paletteQuery || undefined, limit: 4 }),
    enabled: paletteOpen
  });

  const quickLgusQuery = useQuery({
    queryKey: ["global-search-lgus", paletteQuery],
    queryFn: () => lguApi.list({ search: paletteQuery || undefined, limit: 4 }),
    enabled: paletteOpen
  });

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const pageTitle = ROUTE_TITLES[location.pathname] ?? "DILG-AID Portal";
  const sections: Array<NavItem["section"]> = ["Core Operations", "Governance & AI", "Administration"];

  const handleLogout = async () => {
    setProfileDropdownOpen(false);
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-900">
      {/* Republic of the Philippines Institutional Top Strip */}
      <div className="no-print border-b border-[#061325] bg-[#081a33] px-4 py-1 text-[11px] text-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium tracking-wide">
            <span className="font-gov-serif uppercase text-[#fcd116]">Republic of the Philippines</span>
            <span className="text-slate-500">•</span>
            <span>Department of the Interior and Local Government — Iloilo Provincial Operations</span>
          </div>
          <div className="flex items-center gap-3 text-slate-300">
            <span className="tabular-nums">PST {clockText}</span>
            {user?.isDemo ? <DemoBadge label="DEMO SESSION" /> : null}
          </div>
        </div>
      </div>
      <div className="no-print gov-tricolor-bar" />

      <div className="flex min-h-[calc(100vh-31px)]">
        {/* Desktop & Mobile Sidebar */}
        {mobileOpen ? (
          <div
            className="no-print fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        <aside
          className={cn(
            "no-print fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#08182e] bg-[#0f2a4a] text-white transition-all duration-200 lg:static lg:translate-x-0",
            sidebarCollapsed ? "lg:w-[70px]" : "lg:w-64",
            mobileOpen ? "w-64 translate-x-0" : "-translate-x-full lg:translate-x-0"
          )}
        >
          {/* Sidebar Brand Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-3.5">
            <div className={cn("flex items-center gap-2.5 overflow-hidden", sidebarCollapsed && "lg:justify-center")}>
              <img
                src={dilgLogo}
                alt="Official DILG Seal"
                className="h-10 w-10 shrink-0 rounded-full bg-white p-0.5 shadow-sm"
              />
              {!sidebarCollapsed ? (
                <div className="min-w-0">
                  <div className="font-gov-serif truncate text-sm font-bold tracking-wide text-white">
                    DILG-AID
                  </div>
                  <div className="truncate text-[10px] font-medium uppercase tracking-wider text-blue-200">
                    GovPH Institutional Portal
                  </div>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sidebar Nav */}
          <nav className="flex-1 overflow-y-auto px-2.5 py-3">
            {sections.map((sectionName) => {
              const items = visibleNavItems.filter((item) => item.section === sectionName);
              if (items.length === 0) return null;
              return (
                <div key={sectionName} className="mb-4">
                  {!sidebarCollapsed ? (
                    <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-blue-200/75">
                      {sectionName}
                    </div>
                  ) : null}
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === "/"}
                          title={item.label}
                          onClick={() => setMobileOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-2.5 rounded px-2.5 py-2 text-[13px] font-medium transition-colors",
                              sidebarCollapsed && "lg:justify-center lg:px-0",
                              isActive
                                ? "border-l-2 border-[#fcd116] bg-[#163a66] text-white shadow-xs"
                                : "text-slate-200 hover:bg-white/10 hover:text-white"
                            )
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[#fcd116]/90" />
                          {!sidebarCollapsed ? (
                            <span className="truncate">{item.label}</span>
                          ) : null}
                          {!sidebarCollapsed && item.to === "/notifications" && unreadCount > 0 ? (
                            <span className="ml-auto rounded-full bg-[#ce1126] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {unreadCount}
                            </span>
                          ) : null}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          <div className="border-t border-white/10 p-2.5">
            {!sidebarCollapsed ? (
              <div className="rounded bg-[#091a32] px-3 py-2 text-[11px] text-slate-300">
                <div className="font-medium text-white truncate">{user?.role.displayName}</div>
                <div className="truncate text-[10px] text-blue-200">
                  {user?.assignedOffice?.name ?? "Iloilo Provincial Pool"}
                </div>
              </div>
            ) : null}
          </div>
        </aside>

        {/* Main Shell Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Header */}
          <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-2.5 shadow-2xs sm:px-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  className="hidden rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:inline-flex"
                  aria-label="Toggle sidebar"
                  title={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="h-4 w-4" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] text-slate-500">
                    <span>DILG-AID</span>
                    <ChevronRight className="h-3 w-3" />
                    <span className="truncate font-medium text-[#0f2a4a]">{pageTitle}</span>
                  </div>
                  <h1 className="truncate text-base font-bold text-[#0f2a4a]">{pageTitle}</h1>
                </div>
              </div>

              {/* Header Action Controls */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="hidden items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300 hover:bg-slate-100 sm:inline-flex"
                >
                  <Search className="h-3.5 w-3.5 text-slate-500" />
                  <span>Search records, requests, LGUs...</span>
                  <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    Ctrl+K
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="rounded border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 sm:hidden"
                  aria-label="Search portal"
                >
                  <Search className="h-4 w-4" />
                </button>

                {/* Notification Center Dropdown */}
                <div className="relative" ref={notifRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifDropdownOpen((o) => !o);
                      setProfileDropdownOpen(false);
                    }}
                    className="relative rounded border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
                    aria-label="Open notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 ? (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ce1126] px-1 text-[10px] font-bold text-white">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    ) : null}
                  </button>

                  {notifDropdownOpen ? (
                    <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl sm:w-96">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
                        <span className="text-xs font-semibold text-[#0f2a4a]">
                          Notification Center ({unreadCount} unread)
                        </span>
                        {unreadCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => markAllMutation.mutate()}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Mark all read
                          </button>
                        ) : null}
                      </div>
                      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                        {(notificationsQuery.data?.data ?? []).length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-slate-500">
                            No notifications yet.
                          </div>
                        ) : (
                          (notificationsQuery.data?.data ?? []).slice(0, 6).map((item) => (
                            <div
                              key={item.id}
                              onClick={() => {
                                if (!item.isRead) markReadMutation.mutate(item.id);
                              }}
                              className={cn(
                                "cursor-pointer px-3.5 py-2.5 transition-colors hover:bg-slate-50",
                                !item.isRead && "bg-blue-50/40"
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                                {!item.isRead ? (
                                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                                ) : null}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{item.message}</p>
                              <p className="mt-1 text-[10px] text-slate-400">{formatDateTime(item.createdAt)}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setNotifDropdownOpen(false);
                            navigate("/notifications");
                          }}
                          className="text-xs font-medium text-[#0f2a4a] hover:underline"
                        >
                          View all notifications
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* User Profile Dropdown */}
                <div className="relative" ref={profileRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileDropdownOpen((o) => !o);
                      setNotifDropdownOpen(false);
                    }}
                    className="flex items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50"
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0f2a4a] text-xs font-bold text-white">
                      {user?.fullName
                        ?.replace(/^\[DEMO\]\s*/i, "")
                        .slice(0, 2)
                        .toUpperCase() ?? "DU"}
                    </div>
                    <div className="hidden text-left md:block">
                      <div className="max-w-[140px] truncate text-xs font-semibold text-slate-900">
                        {user?.fullName}
                      </div>
                      <div className="max-w-[140px] truncate text-[10px] text-slate-500">
                        {user?.role.displayName}
                      </div>
                    </div>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                  </button>

                  {profileDropdownOpen ? (
                    <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl">
                      <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
                        <div className="text-xs font-semibold text-slate-900">{user?.fullName}</div>
                        <div className="text-[11px] text-slate-500">{user?.email}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <span className="rounded bg-[#0f2a4a]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#0f2a4a]">
                            {user?.role.displayName}
                          </span>
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[10px] font-medium",
                              user?.mfaEnabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-800"
                            )}
                          >
                            {user?.mfaEnabled ? "MFA Protected" : "MFA Optional"}
                          </span>
                        </div>
                      </div>
                      <div className="py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate("/settings");
                          }}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <Settings className="h-3.5 w-3.5 text-slate-500" />
                          Account Settings
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileDropdownOpen(false);
                            navigate("/settings?tab=security");
                          }}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <Lock className="h-3.5 w-3.5 text-slate-500" />
                          Security, MFA & Login History
                        </button>
                      </div>
                      <div className="border-t border-slate-100 py-1">
                        <button
                          type="button"
                          onClick={() => void handleLogout()}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign Out
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="print-full flex-1 p-4 sm:p-6">
            <Outlet />
          </main>

          {/* Footer */}
          <footer className="no-print border-t border-slate-200 bg-white px-6 py-3 text-[11px] text-slate-500">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                DILG-AID — Assistance, Information &amp; Administration Dashboard (OJT Prototype Build)
              </span>
              <span>
                Demonstration entries marked [DEMO] • Does not claim official DILG endorsement unless formally authorized.
              </span>
            </div>
          </footer>
        </div>
      </div>

      {/* Global Search / Command Palette Modal */}
      <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Search className="h-4 w-4 text-[#0f2a4a]" />
              Global Portal Search
            </DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Type document title, tracking #, reference #, LGU name, or module..."
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
            autoFocus
          />

          <div className="mt-3 max-h-96 space-y-4 overflow-y-auto text-xs">
            <div>
              <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-500">
                Portal Modules
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {visibleNavItems
                  .filter(
                    (n) =>
                      !paletteQuery ||
                      n.label.toLowerCase().includes(paletteQuery.toLowerCase())
                  )
                  .slice(0, 6)
                  .map((nav) => {
                    const Icon = nav.icon;
                    return (
                      <Button
                        key={nav.to}
                        variant="ghost"
                        size="sm"
                        className="justify-start text-xs"
                        onClick={() => {
                          setPaletteOpen(false);
                          navigate(nav.to);
                        }}
                      >
                        <Icon className="h-3.5 w-3.5 text-[#0f2a4a]" />
                        {nav.label}
                      </Button>
                    );
                  })}
              </div>
            </div>

            {(quickRequestsQuery.data?.data ?? []).length > 0 ? (
              <div>
                <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-500">
                  Assistance Requests
                </div>
                <div className="space-y-1">
                  {quickRequestsQuery.data!.data.map((reqItem) => (
                    <button
                      key={reqItem.id}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        navigate(`/assistance?highlight=${reqItem.id}`);
                      }}
                      className="flex w-full items-center justify-between rounded border border-slate-100 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900">
                          {reqItem.referenceNumber} — {reqItem.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{reqItem.lgu.name}</div>
                      </div>
                      <StatusBadge status={reqItem.status} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {(quickDocsQuery.data?.data ?? []).length > 0 ? (
              <div>
                <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-500">
                  Documents
                </div>
                <div className="space-y-1">
                  {quickDocsQuery.data!.data.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        navigate("/documents");
                      }}
                      className="flex w-full items-center justify-between rounded border border-slate-100 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900">
                          {doc.trackingNumber} — {doc.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{doc.lgu.name}</div>
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {formatEnumLabel(doc.reviewStatus)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {(quickLgusQuery.data?.data ?? []).length > 0 ? (
              <div>
                <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-500">
                  Registered LGUs
                </div>
                <div className="space-y-1">
                  {quickLgusQuery.data!.data.map((lgu) => (
                    <button
                      key={lgu.id}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        navigate("/lgus");
                      }}
                      className="flex w-full items-center justify-between rounded border border-slate-100 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <div>
                        <div className="font-medium text-slate-900">{lgu.name}</div>
                        <div className="text-[11px] text-slate-500">{lgu.municipality}</div>
                      </div>
                      <StatusBadge status={lgu.status} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
