import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { AppLayout } from "@/layouts/AppLayout";
import { RoleName } from "@/types/api";
import { LoginPage } from "@/pages/LoginPage";

const DashboardPage = lazy(() => import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const LgusPage = lazy(() => import("@/pages/LgusPage").then((m) => ({ default: m.LgusPage })));
const DocumentsPage = lazy(() => import("@/pages/DocumentsPage").then((m) => ({ default: m.DocumentsPage })));
const AiIntelligencePage = lazy(() =>
  import("@/pages/AiIntelligencePage").then((m) => ({ default: m.AiIntelligencePage }))
);
const CompliancePage = lazy(() => import("@/pages/CompliancePage").then((m) => ({ default: m.CompliancePage })));
const ReviewsPage = lazy(() => import("@/pages/ReviewsPage").then((m) => ({ default: m.ReviewsPage })));
const ReportsPage = lazy(() => import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const NotificationsPage = lazy(() =>
  import("@/pages/NotificationsPage").then((m) => ({ default: m.NotificationsPage }))
);
const UsersPage = lazy(() => import("@/pages/UsersPage").then((m) => ({ default: m.UsersPage })));
const AuditLogsPage = lazy(() => import("@/pages/AuditLogsPage").then((m) => ({ default: m.AuditLogsPage })));
const SettingsPage = lazy(() => import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const OfficesPage = lazy(() => import("@/pages/OfficesPage").then((m) => ({ default: m.OfficesPage })));
const AssistancePage = lazy(() => import("@/pages/AssistancePage").then((m) => ({ default: m.AssistancePage })));
const CommunicationsPage = lazy(() =>
  import("@/pages/CommunicationsPage").then((m) => ({ default: m.CommunicationsPage }))
);
const SystemAdminPage = lazy(() =>
  import("@/pages/SystemAdminPage").then((m) => ({ default: m.SystemAdminPage }))
);

function PageLoader() {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-xs text-slate-500">
      Loading workspace module...
    </div>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: 1
    }
  }
});

function ProtectedRoute({
  children,
  roles
}: {
  children: React.ReactNode;
  roles?: RoleName[];
}) {
  const { isAuthenticated, isLoading, hasRole } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verifying session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !hasRole(...roles)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="lgus" element={<LgusPage />} />
              <Route path="offices" element={<OfficesPage />} />
              <Route path="assistance" element={<AssistancePage />} />
              <Route path="communications" element={<CommunicationsPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="ai-intelligence" element={<AiIntelligencePage />} />
              <Route path="compliance" element={<CompliancePage />} />
              <Route path="reviews" element={<ReviewsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route
                path="users"
                element={
                  <ProtectedRoute roles={["ADMIN"]}>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="audit-logs"
                element={
                  <ProtectedRoute roles={["ADMIN"]}>
                    <AuditLogsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="system-admin"
                element={
                  <ProtectedRoute roles={["ADMIN"]}>
                    <SystemAdminPage />
                  </ProtectedRoute>
                }
              />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
