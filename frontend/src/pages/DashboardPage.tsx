import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dilgLogo from "@/assets/dilg-logo.png";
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
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  RefreshCw
} from "lucide-react";
import { dashboardApi, lguApi } from "@/services/endpoints";
import { formatDateTime, formatEnumLabel } from "@/utils/formatters";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const CHART_COLORS = ["#0f2a4a", "#1d4ed8", "#0284c7", "#15803d", "#d97706", "#b91c1c", "#64748b"];

export function DashboardPage() {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [lguId, setLguId] = useState("");
  const [isDemo, setIsDemo] = useState("");

  const filterParams = {
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    lguId: lguId || undefined,
    isDemo: isDemo || undefined
  };

  const lgusQuery = useQuery({
    queryKey: ["lgus", "filter-options"],
    queryFn: () => lguApi.list({ limit: 100 })
  });

  const summaryQuery = useQuery({
    queryKey: ["dashboard", "summary", filterParams],
    queryFn: () => dashboardApi.summary(filterParams)
  });

  const docStatsQuery = useQuery({
    queryKey: ["dashboard", "doc-stats", filterParams],
    queryFn: () => dashboardApi.documentStats(filterParams)
  });

  const subStatsQuery = useQuery({
    queryKey: ["dashboard", "sub-stats", filterParams],
    queryFn: () => dashboardApi.submissionStats(filterParams)
  });

  const summary = summaryQuery.data?.data;
  const docStats = docStatsQuery.data?.data;
  const subStats = subStatsQuery.data?.data;

  const statCards = [
    {
      label: "Total Documents",
      value: summary?.counts.totalDocuments ?? 0,
      icon: FileText,
      tone: "text-[#0f2a4a]"
    },
    {
      label: "Registered LGUs",
      value: summary?.counts.totalLgus ?? 0,
      icon: Building2,
      tone: "text-blue-700"
    },
    {
      label: "AI-Processed Docs",
      value: summary?.counts.aiProcessedDocuments ?? 0,
      icon: Cpu,
      tone: "text-sky-700"
    },
    {
      label: "Pending Reviews",
      value: summary?.counts.pendingReviews ?? 0,
      icon: Clock,
      tone: "text-amber-700"
    },
    {
      label: "Reviewed Documents",
      value: summary?.counts.reviewedDocuments ?? 0,
      icon: CheckCircle2,
      tone: "text-emerald-700"
    },
    {
      label: "Missing Submissions",
      value: summary?.counts.missingSubmissions ?? 0,
      icon: AlertTriangle,
      tone: "text-red-700"
    }
  ];

  const handleRefresh = () => {
    void summaryQuery.refetch();
    void docStatsQuery.refetch();
    void subStatsQuery.refetch();
  };

  return (
    <div className="space-y-6">
      {/* Official Government Executive Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-slate-200 border-l-4 border-l-[#ce1126] bg-white px-5 py-4 shadow-2xs">
        <div className="flex items-center gap-4">
          <img
            src={dilgLogo}
            alt="Official DILG Seal"
            className="h-12 w-12 shrink-0 rounded-full border border-slate-200 bg-white p-0.5"
          />
          <div>
            <p className="font-gov-serif text-[11px] font-semibold uppercase tracking-wider text-[#0f2a4a]">
              Department of the Interior and Local Government — Iloilo Provincial Office
            </p>
            <h2 className="text-base font-bold text-slate-900">
              Provincial Document Intelligence &amp; LGU Submission Monitoring
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/documents">Document Repository</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/compliance">Compliance Matrix</Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/reports">Generate Reports</Link>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 pt-5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="dash-from">Submitted From</Label>
            <Input
              id="dash-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dash-to">Submitted To</Label>
            <Input
              id="dash-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dash-lgu">LGU Filter</Label>
            <Select id="dash-lgu" value={lguId} onChange={(e) => setLguId(e.target.value)}>
              <option value="">All Registered LGUs</option>
              {(lgusQuery.data?.data ?? []).map((lgu) => (
                <option key={lgu.id} value={lgu.id}>
                  {lgu.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dash-scope">Record Scope</Label>
            <Select id="dash-scope" value={isDemo} onChange={(e) => setIsDemo(e.target.value)}>
              <option value="">All Records</option>
              <option value="false">Official Records Only</option>
              <option value="true">Demo Records Only</option>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setLguId("");
                setIsDemo("");
              }}
            >
              Reset
            </Button>
            <Button variant="default" size="icon" onClick={handleRefresh} title="Refresh statistics">
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {summaryQuery.isError ? (
        <ErrorState
          message={(summaryQuery.error as Error)?.message ?? "Failed to load dashboard summary"}
          onRetry={handleRefresh}
        />
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className="border-t-2 border-t-[#0f2a4a]">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{card.label}</span>
                  <Icon className={`h-4 w-4 ${card.tone}`} />
                </div>
                {summaryQuery.isLoading ? (
                  <Skeleton className="mt-3 h-7 w-16" />
                ) : (
                  <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{card.value}</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Documents by Category</CardTitle>
            <CardDescription>Live count from PostgreSQL document records</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {docStatsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !docStats?.documentsByCategory.length ? (
              <EmptyState
                title="No categorized documents yet"
                description="Upload documents in the Documents module to view category breakdowns."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={docStats.documentsByCategory} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Documents" fill="#0f2a4a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Documents by Month</CardTitle>
            <CardDescription>Monthly submission trend based on submitted timestamps</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {docStatsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !docStats?.documentsByMonth.length ? (
              <EmptyState
                title="No monthly trend data yet"
                description="Monthly document volumes will populate once documents are uploaded."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={docStats.documentsByMonth} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" name="Documents" stroke="#1d4ed8" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Submission Status Distribution</CardTitle>
            <CardDescription>Across all assigned LGU requirements</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {subStatsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !subStats?.submissionStatusDistribution.length ? (
              <EmptyState
                title="No requirement assignments"
                description="Configure submission requirements to monitor status distribution."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={subStats.submissionStatusDistribution.map((s) => ({
                      ...s,
                      name: formatEnumLabel(s.status)
                    }))}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {subStats.submissionStatusDistribution.map((entry, idx) => (
                      <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>LGU Submission Statistics</CardTitle>
            <CardDescription>Submitted vs. Missing assigned requirements per LGU</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {subStatsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !subStats?.lguSubmissionStats.length ? (
              <EmptyState title="No LGU statistics available" description="Register LGUs and assign requirements." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subStats.lguSubmissionStats} margin={{ top: 10, right: 12, left: 0, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="lguName"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v: string) => v.replace("[DEMO] ", "").slice(0, 14)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="submittedOrInProgress" name="Submitted" stackId="a" fill="#15803d" />
                  <Bar dataKey="missing" name="Missing" stackId="a" fill="#b91c1c" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>AI Processing Statistics</CardTitle>
            <CardDescription>Document OCR & NLP pipeline states</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {docStatsQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !docStats?.aiProcessingStats.length ? (
              <EmptyState
                title="No AI processing records yet"
                description="Processing statuses appear as documents are uploaded and queued."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={docStats.aiProcessingStats.map((item) => ({
                    ...item,
                    label: formatEnumLabel(item.status)
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Documents" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Uploads</CardTitle>
            <CardDescription>Latest documents recorded in the system</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {!summary?.recentUploads.length ? (
              <div className="p-5">
                <EmptyState
                  title="No documents uploaded yet"
                  description="Go to Documents to upload an anonymized test document."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tracking #</TableHead>
                    <TableHead>Title & LGU</TableHead>
                    <TableHead>Processing</TableHead>
                    <TableHead>Review</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.recentUploads.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-mono text-xs font-medium text-[#0f2a4a]">
                        {doc.trackingNumber}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{doc.title}</span>
                          {doc.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="text-xs text-slate-500">{doc.lgu.name}</p>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={doc.processingStatus} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={doc.reviewStatus} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent System Activities</CardTitle>
            <CardDescription>Audit trail highlights (authorized summary)</CardDescription>
          </CardHeader>
          <CardContent>
            {!summary?.recentActivities.length ? (
              <EmptyState
                title="No recorded activities yet"
                description="Sign-ins, uploads, and administrative updates are recorded automatically."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {summary.recentActivities.map((act) => (
                  <li key={act.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-slate-800">
                        {formatEnumLabel(act.action)}{" "}
                        <span className="font-normal text-slate-500">({act.entityType})</span>
                      </p>
                      <p className="text-slate-500">Actor: {act.actorName}</p>
                    </div>
                    <span className="whitespace-nowrap text-slate-400">{formatDateTime(act.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
