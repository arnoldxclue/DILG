import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  Bot,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  Filter,
  HandHeart,
  Landmark,
  Megaphone,
  Plus,
  ShieldCheck,
  Users
} from "lucide-react";
import dilgLogo from "@/assets/dilg-logo.png";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { useAuth } from "@/hooks/useAuth";
import { categoryApi, dashboardApi, lguApi } from "@/services/endpoints";
import { formatDate, formatDateTime, formatEnumLabel } from "@/utils/formatters";

const CHART_COLORS = ["#0f2a4a", "#1d4ed8", "#0284c7", "#0d9488", "#d97706", "#b91c1c"];

export function DashboardPage() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();

  const [lguId, setLguId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [scope, setScope] = useState<"" | "true" | "false">("");

  const filterParams = {
    ...(lguId ? { lguId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(scope ? { isDemo: scope } : {})
  };

  const summaryQuery = useQuery({
    queryKey: ["dashboard", "summary", filterParams],
    queryFn: () => dashboardApi.summary(filterParams)
  });
  const docStatsQuery = useQuery({
    queryKey: ["dashboard", "docStats", filterParams],
    queryFn: () => dashboardApi.documentStats(filterParams)
  });
  const subStatsQuery = useQuery({
    queryKey: ["dashboard", "subStats", filterParams],
    queryFn: () => dashboardApi.submissionStats(filterParams)
  });
  const lgusQuery = useQuery({
    queryKey: ["lgus", "dropdown"],
    queryFn: () => lguApi.list({ limit: 100 })
  });
  const categoriesQuery = useQuery({
    queryKey: ["categories", "dropdown"],
    queryFn: () => categoryApi.list(false)
  });

  if (summaryQuery.isError) {
    return (
      <ErrorState
        message={summaryQuery.error instanceof Error ? summaryQuery.error.message : "Failed to load dashboard."}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const summary = summaryQuery.data?.data;
  const counts = summary?.counts;
  const docStats = docStatsQuery.data?.data;
  const subStats = subStatsQuery.data?.data;

  const monthlyCombinedData = (() => {
    const map = new Map<string, { month: string; documents: number; assistanceRequests: number }>();
    for (const d of docStats?.documentsByMonth ?? []) {
      map.set(d.month, { month: d.month, documents: d.count, assistanceRequests: 0 });
    }
    for (const a of summary?.assistanceMonthlyTrends ?? []) {
      const existing = map.get(a.month) ?? { month: a.month, documents: 0, assistanceRequests: 0 };
      existing.assistanceRequests = a.total;
      map.set(a.month, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  })();

  return (
    <div className="space-y-6">
      {/* Executive Institutional Banner */}
      <div className="rounded-md border border-[#1e4b82]/30 bg-gradient-to-r from-[#0f2a4a] to-[#163a66] p-5 text-white shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <img
              src={dilgLogo}
              alt="Official DILG Seal"
              className="h-14 w-14 shrink-0 rounded-full bg-white p-1 shadow"
            />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[#fcd116]">
                Republic of the Philippines • Department of the Interior and Local Government
              </div>
              <h2 className="font-gov-serif text-xl font-bold tracking-wide text-white">
                DILG-AID Institutional Operations &amp; Document Intelligence
              </h2>
              <p className="mt-0.5 text-xs text-blue-100">
                Live PostgreSQL metrics for Assistance Requests, LGU Compliance, AI/OCR Indexing, and Regional Operations.
              </p>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap gap-2">
            {hasRole("ADMIN", "DILG_PERSONNEL") ? (
              <>
                <Button
                  size="sm"
                  className="bg-[#fcd116] text-[#091a32] hover:bg-[#e5be10]"
                  onClick={() => navigate("/assistance?new=1")}
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Assistance Request
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                  onClick={() => navigate("/documents")}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Upload Document
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
              onClick={() => navigate("/reports")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Generate Report
            </Button>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#0f2a4a]">
              <Filter className="h-4 w-4" />
              Dashboard Filters
            </div>
            <Select value={lguId} onChange={(e) => setLguId(e.target.value)} aria-label="Filter by LGU">
              <option value="">All Registered LGUs</option>
              {(lgusQuery.data?.data ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Filter by Category">
              <option value="">All Document Categories</option>
              {(categoriesQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select value={scope} onChange={(e) => setScope(e.target.value as "" | "true" | "false")} aria-label="Record Origin">
              <option value="">All Records (Demo + Official)</option>
              <option value="true">[DEMO] Records Only</option>
              <option value="false">Official Records Only</option>
            </Select>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="Date from" />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="Date to" />
          </div>
        </CardContent>
      </Card>

      {/* Primary KPI Grid */}
      {summaryQuery.isLoading || !counts ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <KpiCard
            title="Total Registered Users"
            value={counts.totalRegisteredUsers}
            sub={`${counts.activePersonnel} active personnel accounts`}
            icon={Users}
            accent="navy"
          />
          <KpiCard
            title="Total LGUs"
            value={counts.totalLgus}
            sub={`${counts.totalOffices} active DILG offices`}
            icon={Landmark}
            accent="blue"
          />
          <KpiCard
            title="Pending Assistance Requests"
            value={counts.pendingAssistanceRequests}
            sub="Draft, submitted, under review, or for compliance"
            icon={HandHeart}
            accent="amber"
          />
          <KpiCard
            title="Approved & Completed Requests"
            value={counts.approvedRequests + counts.completedTransactions}
            sub={`${counts.approvedRequests} approved • ${counts.completedTransactions} completed transactions`}
            icon={CheckCircle2}
            accent="green"
          />
          <KpiCard
            title="Digital Documents"
            value={counts.totalDocuments}
            sub={`${counts.aiProcessedDocuments} AI/OCR processed`}
            icon={FileText}
            accent="blue"
          />
          <KpiCard
            title="Compliance & Review Queue"
            value={counts.pendingReviews}
            sub={`${counts.reviewedDocuments} reviewed • ${counts.missingSubmissions} missing submissions`}
            icon={FileCheck2}
            accent={counts.pendingReviews > 0 ? "amber" : "green"}
          />
        </div>
      )}

      {/* Charts Row 1: Monthly Transactions & Assistance Request Trends */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Transactions Overview</CardTitle>
            <CardDescription>Documents ingested and assistance requests recorded by month</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {monthlyCombinedData.length === 0 ? (
              <EmptyState title="No monthly transaction records" description="Upload documents or create assistance requests to populate this chart." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyCombinedData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="documents" name="Documents" fill="#0f2a4a" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="assistanceRequests" name="Assistance Requests" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Assistance Request Trends</CardTitle>
            <CardDescription>Monthly submitted requests vs. approved/completed resolutions</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(summary?.assistanceMonthlyTrends ?? []).length === 0 ? (
              <EmptyState title="No assistance request trends yet" description="Create assistance requests to view trend analytics." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary?.assistanceMonthlyTrends ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="total" name="Total Submitted" stroke="#0f2a4a" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="approvedOrCompleted" name="Approved / Completed" stroke="#059669" strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Regional Performance + Category Distribution + Status Breakdown */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Regional Performance Statistics</CardTitle>
            <CardDescription>LGUs, documents, and assistance requests across registered regions</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(summary?.regionalPerformance ?? []).length === 0 ? (
              <EmptyState title="No regional hierarchy data" description="Register regions and link LGUs to view regional comparisons." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary?.regionalPerformance ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="regionCode" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="lguCount" name="LGUs" fill="#0f2a4a" />
                  <Bar dataKey="documentCount" name="Documents" fill="#0284c7" />
                  <Bar dataKey="assistanceCount" name="Requests" fill="#d97706" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Documents by Category</CardTitle>
            <CardDescription>Current classification distribution across uploaded files</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(docStats?.documentsByCategory ?? []).length === 0 ? (
              <EmptyState title="No documents categorized" description="Upload documents to populate category distribution." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={docStats?.documentsByCategory ?? []}
                    dataKey="count"
                    nameKey="category"
                    innerRadius={45}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {(docStats?.documentsByCategory ?? []).map((_, index) => (
                      <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compliance &amp; Assistance Status</CardTitle>
            <CardDescription>LGU requirement checklist &amp; request pipeline statuses</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(subStats?.submissionStatusDistribution ?? []).length === 0 ? (
              <EmptyState title="No compliance assignments" description="Assign requirements in Compliance Monitoring." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subStats?.submissionStatusDistribution ?? []} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="status" type="category" width={110} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Assignments" fill="#1e4b82" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Grids: Pending Approvals, Latest Announcements, Recent Uploads, System Activities */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-[#0f2a4a]" />
                Pending Approval List
              </CardTitle>
              <CardDescription>Assistance requests awaiting review or signatory action</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/assistance")}>
              Open Queue
            </Button>
          </CardHeader>
          <CardContent>
            {(summary?.pendingApprovalList ?? []).length === 0 ? (
              <EmptyState title="No pending approvals" description="All assistance requests have been processed." />
            ) : (
              <div className="divide-y divide-slate-100">
                {summary!.pendingApprovalList!.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => navigate(`/assistance?highlight=${item.id}`)}
                    className="flex cursor-pointer items-center justify-between gap-3 py-2.5 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-[#0f2a4a]">
                          {item.referenceNumber}
                        </span>
                        {item.isDemo ? <DemoBadge /> : null}
                      </div>
                      <p className="truncate text-xs font-medium text-slate-900">{item.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.lgu.name} • {item.assignedTo ? `Assigned to ${item.assignedTo.fullName}` : "Unassigned"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={item.status} />
                      <StatusBadge status={item.priority} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-[#0f2a4a]" />
                Latest Announcements &amp; Advisories
              </CardTitle>
              <CardDescription>Institutional communications and compliance reminders</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/communications")}>
              View All
            </Button>
          </CardHeader>
          <CardContent>
            {(summary?.latestAnnouncements ?? []).length === 0 ? (
              <EmptyState title="No active advisories" description="Publish official memos or demonstration advisories in Communications." />
            ) : (
              <div className="divide-y divide-slate-100">
                {summary!.latestAnnouncements!.map((ann) => (
                  <div key={ann.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={ann.priority} />
                        {ann.isDemo ? <DemoBadge /> : null}
                        <span className="text-[11px] font-medium text-slate-500">{ann.category}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">{formatDate(ann.publishedAt)}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900">{ann.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{ann.content}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#0f2a4a]" />
                Recent Document Uploads
              </CardTitle>
              <CardDescription>Latest files registered into the digital document repository</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/documents")}>
              All Documents
            </Button>
          </CardHeader>
          <CardContent>
            {(summary?.recentUploads ?? []).length === 0 ? (
              <EmptyState title="No documents uploaded yet" description="Upload a PDF, DOCX, or image file to begin OCR and AI indexing." />
            ) : (
              <div className="divide-y divide-slate-100">
                {summary!.recentUploads.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-[#0f2a4a]">
                          {doc.trackingNumber}
                        </span>
                        {doc.isDemo ? <DemoBadge /> : null}
                      </div>
                      <p className="truncate text-xs font-medium text-slate-900">{doc.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {doc.lgu.name} • {doc.category?.name ?? "Uncategorized"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={doc.processingStatus} />
                      <StatusBadge status={doc.reviewStatus} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#0f2a4a]" />
                Recent System Activities
              </CardTitle>
              <CardDescription>Latest audited actions recorded in PostgreSQL</CardDescription>
            </div>
            {hasRole("ADMIN") ? (
              <Button variant="outline" size="sm" onClick={() => navigate("/audit-logs")}>
                Full Audit Trail
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {(summary?.recentActivities ?? []).length === 0 ? (
              <EmptyState title="No system activities logged" description="Authenticated actions will appear here automatically." />
            ) : (
              <div className="divide-y divide-slate-100">
                {summary!.recentActivities.map((act) => (
                  <div key={act.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{formatEnumLabel(act.action)}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {act.actorName} • Entity: {formatEnumLabel(act.entityType)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDateTime(act.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  icon: Icon,
  accent
}: {
  title: string;
  value: number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: "navy" | "blue" | "amber" | "green";
}) {
  const accentStyles = {
    navy: "bg-[#0f2a4a]/10 text-[#0f2a4a]",
    blue: "bg-blue-50 text-blue-700",
    amber: "bg-amber-50 text-amber-700",
    green: "bg-emerald-50 text-emerald-700"
  };

  return (
    <Card className="border-t-2 border-t-[#0f2a4a]">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">{title}</p>
            <p className="mt-1 tabular-nums text-2xl font-bold text-slate-900">
              {value.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{sub}</p>
          </div>
          <div className={`rounded-md p-2.5 ${accentStyles[accent]}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
