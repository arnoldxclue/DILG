import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import dilgLogo from "@/assets/dilg-logo.png";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/services/apiClient";
import { categoryApi, lguApi, reportApi } from "@/services/endpoints";
import { formatDate, formatDateTime } from "@/utils/formatters";

type ReportTab = "documents" | "submissions" | "assistance" | "users" | "regional" | "analytics";

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>("documents");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [lguId, setLguId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isDemo, setIsDemo] = useState("");
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  const filterParams = {
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(lguId ? { lguId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(isDemo ? { isDemo } : {})
  };

  const lgusQuery = useQuery({
    queryKey: ["lgus", "reportFilter"],
    queryFn: () => lguApi.list({ limit: 100 })
  });
  const categoriesQuery = useQuery({
    queryKey: ["categories", "reportFilter"],
    queryFn: () => categoryApi.list(false)
  });

  const documentsReport = useQuery({
    queryKey: ["reports", "documents", filterParams],
    queryFn: () => reportApi.documents(filterParams),
    enabled: tab === "documents"
  });
  const submissionsReport = useQuery({
    queryKey: ["reports", "submissions", filterParams],
    queryFn: () => reportApi.submissions(filterParams),
    enabled: tab === "submissions"
  });
  const assistanceReport = useQuery({
    queryKey: ["reports", "assistance", filterParams],
    queryFn: () => reportApi.assistance(filterParams),
    enabled: tab === "assistance"
  });
  const usersReport = useQuery({
    queryKey: ["reports", "users", filterParams],
    queryFn: () => reportApi.users(filterParams),
    enabled: tab === "users"
  });
  const regionalReport = useQuery({
    queryKey: ["reports", "regional", filterParams],
    queryFn: () => reportApi.regional(filterParams),
    enabled: tab === "regional"
  });
  const analyticsReport = useQuery({
    queryKey: ["reports", "analytics", filterParams],
    queryFn: () => reportApi.analytics(filterParams),
    enabled: tab === "analytics"
  });

  const handleExport = async (kind: "pdf" | "excel") => {
    setExporting(kind);
    try {
      const payload = { ...filterParams, reportType: tab };
      const { blob, filename } =
        kind === "pdf" ? await reportApi.exportPdf(payload) : await reportApi.exportExcel(payload);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? `dilg-aid-${tab}-report.${kind === "pdf" ? "pdf" : "xlsx"}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${kind.toUpperCase()} report successfully`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Export Actions & Controls */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Authoritative institutional reporting backed by live PostgreSQL records with PDF, Excel, and print support.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print Letterhead
          </Button>
          <Button variant="outline" size="sm" disabled={exporting !== null} onClick={() => void handleExport("excel")}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            {exporting === "excel" ? "Generating Excel..." : "Export Excel"}
          </Button>
          <Button size="sm" disabled={exporting !== null} onClick={() => void handleExport("pdf")}>
            <Download className="h-4 w-4" />
            {exporting === "pdf" ? "Generating PDF..." : "Export PDF"}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="no-print">
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-5">
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
          <Select value={lguId} onChange={(e) => setLguId(e.target.value)}>
            <option value="">All LGUs</option>
            {(lgusQuery.data?.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All Categories</option>
            {(categoriesQuery.data?.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={isDemo} onChange={(e) => setIsDemo(e.target.value)}>
            <option value="">All Records</option>
            <option value="true">[DEMO] Records Only</option>
            <option value="false">Official Records Only</option>
          </Select>
        </CardContent>
      </Card>

      {/* Report Tabs */}
      <div className="no-print flex flex-wrap gap-1.5">
        {(
          [
            ["documents", "Documents Report"],
            ["submissions", "LGU Submissions"],
            ["assistance", "Assistance Requests"],
            ["users", "User Registration"],
            ["regional", "Regional Performance"],
            ["analytics", "AI & Activity Analytics"]
          ] as Array<[ReportTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === key
                ? "border-[#0f2a4a] bg-[#0f2a4a] text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Institutional Print Letterhead + Report Body */}
      <Card>
        <CardHeader className="border-b-2 border-b-[#0f2a4a]">
          <div className="flex items-center gap-3.5">
            <img src={dilgLogo} alt="DILG Official Seal" className="h-12 w-12 rounded-full bg-white p-0.5 shadow-2xs" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Republic of the Philippines • Department of the Interior and Local Government
              </div>
              <CardTitle className="font-gov-serif text-base text-[#0f2a4a]">
                DILG-AID Administrative Report ({tab.toUpperCase()})
              </CardTitle>
              <CardDescription>
                Records labeled [DEMO] are demonstration data. Draft/Unverified AI items require human confirmation.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {tab === "documents" ? (
            documentsReport.isLoading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : documentsReport.isError ? (
              <div className="p-5">
                <ErrorState message={(documentsReport.error as Error).message} />
              </div>
            ) : !documentsReport.data?.data.records.length ? (
              <div className="p-5">
                <EmptyState title="No documents matched" description="Adjust report filters." />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tracking #</TableHead>
                    <TableHead>Document Title</TableHead>
                    <TableHead>LGU</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Review Status</TableHead>
                    <TableHead>Submitted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documentsReport.data.data.records.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">{r.trackingNumber}</TableCell>
                      <TableCell className="text-xs font-medium">
                        <div className="flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-slate-400" />
                          <span>{r.title}</span>
                          {r.isDemo ? <DemoBadge /> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{r.lguName}</TableCell>
                      <TableCell className="text-xs">{r.category}</TableCell>
                      <TableCell className="text-xs">
                        <StatusBadge status={r.reviewStatus} />
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{formatDate(r.submittedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : null}

          {tab === "submissions" ? (
            submissionsReport.isLoading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : !submissionsReport.data?.data.records.length ? (
              <div className="p-5">
                <EmptyState title="No submission records found" description="No compliance assignments matched." />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>LGU</TableHead>
                    <TableHead>Requirement</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Linked Tracking #</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {submissionsReport.data.data.records.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-xs font-medium">
                        {r.lguName} {r.isDemo ? <DemoBadge /> : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-mono text-[#0f2a4a]">{r.requirementCode}</span> — {r.requirementTitle}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{formatDate(r.dueDate)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.currentStatus} />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.linkedTrackingNumber ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : null}

          {tab === "assistance" ? (
            assistanceReport.isLoading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : !assistanceReport.data?.data.records.length ? (
              <div className="p-5">
                <EmptyState title="No assistance requests matched" description="Adjust report filters." />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference #</TableHead>
                    <TableHead>Title &amp; Type</TableHead>
                    <TableHead>LGU / Office</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Assigned / Decided</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assistanceReport.data.data.records.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">{r.referenceNumber}</TableCell>
                      <TableCell className="text-xs font-medium">
                        {r.title} {r.isDemo ? <DemoBadge /> : null}
                        <div className="text-[11px] font-normal text-slate-500">{r.requestType}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.lguName}
                        <div className="text-[11px] text-slate-500">{r.officeName}</div>
                      </TableCell>
                      <TableCell><StatusBadge status={r.priority} /></TableCell>
                      <TableCell><StatusBadge status={r.status} /></TableCell>
                      <TableCell className="text-xs text-slate-500">{r.assignedTo}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : null}

          {tab === "users" ? (
            usersReport.isLoading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : !usersReport.data?.data.records.length ? (
              <div className="p-5">
                <EmptyState title="No users matched" description="Adjust report filters." />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Full Name</TableHead>
                    <TableHead>Username</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Office</TableHead>
                    <TableHead>MFA &amp; Status</TableHead>
                    <TableHead>Last Login</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usersReport.data.data.records.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="text-xs font-medium">
                        {u.fullName} {u.isDemo ? <DemoBadge /> : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{u.username}</TableCell>
                      <TableCell className="text-xs">{u.roleDisplayName}</TableCell>
                      <TableCell className="text-xs">{u.officeName}</TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1">
                          <StatusBadge status={u.isActive ? "ACTIVE" : "INACTIVE"} />
                          {u.mfaEnabled ? <Badge variant="success">MFA</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">{formatDateTime(u.lastLoginAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : null}

          {tab === "regional" ? (
            regionalReport.isLoading ? (
              <TableSkeleton rows={4} cols={6} />
            ) : !regionalReport.data?.data.records.length ? (
              <div className="p-5">
                <EmptyState title="No regional data found" description="Register regions and LGUs in System Administration." />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Region</TableHead>
                    <TableHead>Provinces</TableHead>
                    <TableHead>Offices</TableHead>
                    <TableHead>LGUs</TableHead>
                    <TableHead>Documents</TableHead>
                    <TableHead>Assistance (Approved/Done)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {regionalReport.data.data.records.map((reg) => (
                    <TableRow key={reg.id}>
                      <TableCell className="text-xs font-medium">
                        {reg.regionName} <Badge variant="navy">{reg.regionCode}</Badge>{" "}
                        {reg.isDemo ? <DemoBadge /> : null}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">{reg.provinceCount}</TableCell>
                      <TableCell className="text-xs tabular-nums">{reg.officeCount}</TableCell>
                      <TableCell className="text-xs tabular-nums">{reg.lguCount}</TableCell>
                      <TableCell className="text-xs tabular-nums">{reg.documentCount}</TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {reg.assistanceCount} ({reg.approvedAssistanceCount})
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : null}

          {tab === "analytics" ? (
            analyticsReport.isLoading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : !analyticsReport.data?.data ? (
              <div className="p-5">
                <EmptyState title="No analytics available" description="Run AI processing to collect metrics." />
              </div>
            ) : (
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded border border-slate-200 p-3 text-xs">
                    <div className="text-slate-500">Total AI Jobs</div>
                    <div className="mt-1 text-lg font-bold text-[#0f2a4a]">
                      {analyticsReport.data.data.processingSummary.totalJobs}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 p-3 text-xs">
                    <div className="text-slate-500">Completed</div>
                    <div className="mt-1 text-lg font-bold text-emerald-700">
                      {analyticsReport.data.data.processingSummary.completedJobs}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 p-3 text-xs">
                    <div className="text-slate-500">Avg Duration</div>
                    <div className="mt-1 text-lg font-bold text-slate-900">
                      {analyticsReport.data.data.processingSummary.averageDurationMs} ms
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 p-3 text-xs">
                    <div className="text-slate-500">Human Verified</div>
                    <div className="mt-1 text-lg font-bold text-blue-700">
                      {analyticsReport.data.data.processingSummary.verifiedAnalysesCount}
                    </div>
                  </div>
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Uploaded Docs</TableHead>
                      <TableHead>Reviews</TableHead>
                      <TableHead>Audit Events</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {analyticsReport.data.data.userActivity.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="text-xs font-medium">
                          {u.fullName} {u.isDemo ? <DemoBadge /> : null}
                        </TableCell>
                        <TableCell className="text-xs">{u.role}</TableCell>
                        <TableCell className="text-xs tabular-nums">{u.uploadedDocuments}</TableCell>
                        <TableCell className="text-xs tabular-nums">{u.reviewsCompleted}</TableCell>
                        <TableCell className="text-xs tabular-nums">{u.auditEventsCount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
