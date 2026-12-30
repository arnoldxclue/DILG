import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CheckSquare,
  Command,
  Cpu,
  FileSearch,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
  X
} from "lucide-react";
import dilgLogo from "@/assets/dilg-logo.png";
import { useAuth } from "@/hooks/useAuth";
import { notificationApi } from "@/services/endpoints";
import { RoleName } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatEnumLabel } from "@/utils/formatters";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  section: "OPERATIONS & RECORDS" | "INTELLIGENCE & MONITORING" | "ADMINISTRATION";
  roles?: RoleName[];
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard, section: "OPERATIONS & RECORDS" },
  { label: "LGU Management", to: "/lgus", icon: Building2, section: "OPERATIONS & RECORDS" },
  { label: "Documents", to: "/documents", icon: FileText, section: "OPERATIONS & RECORDS" },
  { label: "AI Intelligence", to: "/ai-intelligence", icon: Cpu, section: "INTELLIGENCE & MONITORING" },
  { label: "Compliance Monitoring", to: "/compliance", icon: CheckSquare, section: "INTELLIGENCE & MONITORING" },
  { label: "Document Review", to: "/reviews", icon: FileSearch, section: "INTELLIGENCE & MONITORING" },
  { label: "Reports & Analytics", to: "/reports", icon: BarChart3, section: "INTELLIGENCE & MONITORING" },
  { label: "Notifications", to: "/notifications", icon: Bell, section: "ADMINISTRATION" },
  { label: "User Management", to: "/users", icon: Users, section: "ADMINISTRATION", roles: ["ADMIN"] },
  { label: "Audit Logs", to: "/audit-logs", icon: Activity, section: "ADMINISTRATION", roles: ["ADMIN"] },
  { label: "Settings", to: "/settings", icon: Settings, section: "ADMINISTRATION" }
];

const ROUTE_TITLES: Record<string, string> = {
  "/": "Administrative Dashboard",
  "/lgus": "LGU Management",
  "/documents": "Document Management",
  "/ai-intelligence": "AI Document Intelligence",
  "/compliance": "Compliance & Submission Monitoring",
  "/reviews": "Document Review Workspace",
  "/reports": "Reports & Analytics",
  "/notifications": "Notifications",
  "/users": "User Management",
  "/audit-logs": "System Audit Logs",
  "/settings": "Settings & Configuration"
};

export function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [manilaClock, setManilaClock] = useState(() =>
    new Date().toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setManilaClock(
        new Date().toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      );
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const { data: notifResponse } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => notificationApi.list({ unreadOnly: "true", limit: 1 }),
    refetchInterval: 30000
  });

  const unreadCount = notifResponse?.unreadCount ?? 0;
  const pageTitle = ROUTE_TITLES[location.pathname] ?? "DILG-AID Workspace";

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.roles || hasRole(...item.roles)
  );

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) return;
    navigate(`/documents?search=${encodeURIComponent(q)}`);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const navSections: Array<NavItem["section"]> = [
    "OPERATIONS & RECORDS",
    "INTELLIGENCE & MONITORING",
    "ADMINISTRATION"
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f6f9]">
      {/* Republic of the Philippines GovPH Top Institutional Strip */}
      <div className="no-print border-b border-[#163a66] bg-[#08192e] px-4 py-1.5 text-[11px] text-slate-200 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium tracking-wide">
            <span className="font-gov-serif uppercase text-[#fcd116]">Republic of the Philippines</span>
            <span className="text-slate-500">|</span>
            <span className="uppercase text-slate-200">
              Department of the Interior and Local Government
            </span>
          </div>
          <div className="flex items-center gap-3 text-slate-300">
            <span className="hidden sm:inline">Philippine Standard Time: {manilaClock}</span>
            <span className="rounded-sm border border-[#fcd116]/40 bg-[#0f2a4a] px-1.5 py-0.5 text-[10px] font-semibold text-[#fcd116]">
              RA 10173 Protected
            </span>
          </div>
        </div>
      </div>
      <div className="no-print gov-tricolor-bar w-full" />

      <div className="flex min-w-0 flex-1">
        {/* Mobile Sidebar Backdrop */}
        {sidebarOpen ? (
          <div
            className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}

        {/* Sidebar */}
        <aside
          className={cn(
            "no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#163a66] bg-[#0b223f] text-slate-100 transition-transform lg:static lg:translate-x-0",
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="flex items-center justify-between border-b border-white/10 bg-[#08192e]/60 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <img
                src={dilgLogo}
                alt="Official DILG Seal"
                className="h-11 w-11 shrink-0 rounded-full bg-white p-0.5 shadow-sm ring-1 ring-[#fcd116]/70"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#fcd116]">
                  DILG Region VI
                </p>
                <p className="truncate text-sm font-bold tracking-wide text-white">DILG-AID</p>
                <p className="truncate text-[11px] text-slate-300">Iloilo Provincial Office</p>
              </div>
            </div>
            <button
              className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Primary Navigation">
            {navSections.map((section) => {
              const items = visibleNavItems.filter((item) => item.section === section);
              if (!items.length) return null;
              return (
                <div key={section} className="space-y-1">
                  <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {section}
                  </p>
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === "/"}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center justify-between rounded-sm px-3 py-2 text-[13px] font-medium transition-colors",
                            isActive
                              ? "border-l-4 border-[#fcd116] bg-[#163a66] pl-2 text-white"
                              : "text-slate-200 hover:bg-white/10 hover:text-white"
                          )
                        }
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.to === "/notifications" && unreadCount > 0 ? (
                          <span className="rounded-sm bg-[#fcd116] px-1.5 py-0.5 text-[10px] font-bold text-[#08192e]">
                            {unreadCount}
                          </span>
                        ) : null}
                      </NavLink>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          <div className="border-t border-white/10 bg-[#08192e]/50 px-4 py-3 text-[11px] text-slate-300">
            <p className="font-semibold text-[#fcd116]">Human-Verified Governance</p>
            <p className="mt-0.5 text-slate-400">
              AI suggestions are advisory and require official personnel verification.
            </p>
          </div>
        </aside>

        {/* Main Content Shell */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Agency Header */}
          <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 shadow-2xs lg:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                className="rounded-sm border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <img
                src={dilgLogo}
                alt="DILG Seal"
                className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-white p-0.5 lg:hidden"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  <span className="hidden xl:inline">DILG Iloilo Provincial Office</span>
                  <span className="xl:hidden">DILG Iloilo</span>
                  <span>/</span>
                  <span className="truncate font-semibold text-[#0f2a4a]">{pageTitle}</span>
                </div>
                <h1 className="truncate text-base font-bold text-slate-900">{pageTitle}</h1>
              </div>
            </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search tracking # or title..."
                className="h-9 w-44 xl:w-56 rounded-md border border-slate-300 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </form>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex text-xs text-slate-600"
              onClick={() => setPaletteOpen(true)}
              title="Quick Navigation & OCR Search (Ctrl+K)"
            >
              <Command className="h-3.5 w-3.5" />
              <span>Ctrl+K</span>
            </Button>

            <button
              type="button"
              onClick={() => navigate("/notifications")}
              className="relative rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              ) : null}
            </button>

            <div className="hidden items-center gap-2 border-l border-slate-200 pl-3 sm:flex">
              <div className="text-right whitespace-nowrap">
                <div className="flex items-center justify-end gap-1.5">
                  <span className="max-w-[200px] truncate text-xs font-semibold text-slate-900">{user?.fullName}</span>
                  {user?.isDemo ? <DemoBadge /> : null}
                </div>
                <p className="text-[11px] text-slate-500">
                  {user ? formatEnumLabel(user.role.name) : ""}
                </p>
              </div>
            </div>

            <Button variant="outline" size="sm" onClick={handleLogout} title="Sign out">
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        {user?.isDemo ? (
          <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 lg:px-6">
            <strong>Demo Environment Active:</strong> Seeded users, LGUs, and sample test documents are fictional demonstration records clearly marked with <code className="rounded bg-amber-100 px-1">[DEMO]</code>.
          </div>
        ) : null}

        <main className="print-full flex-1 p-4 lg:p-6">
          <Outlet />
        </main>

        <footer className="no-print border-t border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-500 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Republic of the Philippines · Department of the Interior and Local Government — Iloilo Provincial Office
            </span>
            <span>DILG-AID OJT Information System · Human Verification Required on All AI Outputs</span>
          </div>
        </footer>
        </div>
      </div>

      {/* Command Palette (Ctrl+K) */}
      <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Command className="h-4 w-4 text-[#0f2a4a]" />
              Quick Command & OCR Search
            </DialogTitle>
            <DialogDescription>
              Jump directly to any module or search inside OCR-extracted document text.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              autoFocus
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              placeholder="Type module name or OCR keywords..."
            />
            {paletteQuery.trim().length >= 2 ? (
              <button
                type="button"
                onClick={() => {
                  const q = paletteQuery.trim();
                  setPaletteOpen(false);
                  setPaletteQuery("");
                  navigate(`/documents?search=${encodeURIComponent(q)}&mode=fts`);
                }}
                className="flex w-full items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-left text-xs font-medium text-blue-900 hover:bg-blue-100"
              >
                <span>Search inside OCR/extracted text for &ldquo;{paletteQuery.trim()}&rdquo;</span>
                <span className="font-mono text-[10px] uppercase">PostgreSQL FTS</span>
              </button>
            ) : null}
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
              {visibleNavItems
                .filter((item) =>
                  item.label.toLowerCase().includes(paletteQuery.trim().toLowerCase())
                )
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        setPaletteQuery("");
                        navigate(item.to);
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      <Icon className="h-4 w-4 text-[#0f2a4a]" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
