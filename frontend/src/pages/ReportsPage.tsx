import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, FileSpreadsheet, Printer } from "lucide-react";
import { toast } from "sonner";
import dilgLogo from "@/assets/dilg-logo.png";
import { ApiClientError } from "@/services/apiClient";
import { categoryApi, lguApi, reportApi } from "@/services/endpoints";
import { formatDate } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ReportsPage() {
  const [reportType, setReportType] = useState<"documents" | "submissions" | "analytics">("documents");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [lguId, setLguId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isDemo, setIsDemo] = useState("");
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  const filterParams = {
    reportType,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    lguId: lguId || undefined,
    categoryId: categoryId || undefined,
    isDemo: isDemo || undefined
  };

  const lgusQuery = useQuery({
    queryKey: ["lgus", "report-opts"],
    queryFn: () => lguApi.list({ limit: 100 })
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "report-opts"],
    queryFn: () => categoryApi.list()
  });

  const docsReportQuery = useQuery({
    queryKey: ["reports", "documents", filterParams],
    queryFn: () => reportApi.documents(filterParams),
    enabled: reportType === "documents"
  });

  const subsReportQuery = useQuery({
    queryKey: ["reports", "submissions", filterParams],
    queryFn: () => reportApi.submissions(filterParams),
    enabled: reportType === "submissions"
  });

  const analyticsReportQuery = useQuery({
    queryKey: ["reports", "analytics", filterParams],
    queryFn: () => reportApi.analytics(filterParams),
    enabled: reportType === "analytics"
  });

  const handleExport = async (format: "pdf" | "excel") => {
    setExporting(format);
    try {
      const { blob, filename } =
        format === "pdf"
          ? await reportApi.exportPdf(filterParams)
          : await reportApi.exportExcel(filterParams);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename ?? `dilg-aid-${reportType}.${format === "pdf" ? "pdf" : "xlsx"}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`${format.toUpperCase()} report downloaded`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={reportType === "documents" ? "default" : "outline"}
            onClick={() => setReportType("documents")}
          >
            Documents Report
          </Button>
          <Button
            size="sm"
            variant={reportType === "submissions" ? "default" : "outline"}
            onClick={() => setReportType("submissions")}
          >
            LGU Submissions Report
          </Button>
          <Button
            size="sm"
            variant={reportType === "analytics" ? "default" : "outline"}
            onClick={() => setReportType("analytics")}
          >
            Processing & User Activity
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={exporting !== null}
            onClick={() => void handleExport("pdf")}
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === "pdf" ? "Generating PDF..." : "Export PDF"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={exporting !== null}
            onClick={() => void handleExport("excel")}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exporting === "excel" ? "Generating Excel..." : "Export Excel"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print Layout
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="no-print">
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label>From Date</Label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>To Date</Label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>LGU</Label>
            <Select value={lguId} onChange={(e) => setLguId(e.target.value)}>
              <option value="">All LGUs</option>
              {(lgusQuery.data?.data ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All Categories</option>
              {(categoriesQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Record Scope</Label>
            <Select value={isDemo} onChange={(e) => setIsDemo(e.target.value)}>
              <option value="">All Records</option>
              <option value="false">Official Only</option>
              <option value="true">Demo Only</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Official Government Report Letterhead (Screen & Print) */}
      <div className="rounded-sm border border-slate-200 bg-white px-5 py-4 shadow-2xs">
        <div className="flex items-center gap-4">
          <img
            src={dilgLogo}
            alt="Official DILG Seal"
            className="h-14 w-14 shrink-0 rounded-full border border-slate-200 bg-white p-0.5"
          />
          <div className="min-w-0 flex-1">
            <p className="font-gov-serif text-[11px] uppercase tracking-wider text-slate-600">
              Republic of the Philippines
            </p>
            <p className="text-sm font-bold uppercase text-[#0b223f]">
              Department of the Interior and Local Government
            </p>
            <p className="text-xs font-medium text-slate-600">
              Iloilo Provincial Office — Official Administrative &amp; Compliance Report
            </p>
          </div>
          <div className="hidden text-right text-[11px] text-slate-500 sm:block">
            <p className="font-semibold text-[#0b223f]">DILG-AID System</p>
            <p>Generated {new Date().toLocaleDateString("en-PH")}</p>
          </div>
        </div>
        <div className="gov-tricolor-bar mt-3 w-full" />
      </div>

      {/* Report Content */}
      {reportType === "documents" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#0f2a4a]" />
              Documents Received & Verification Report
            </CardTitle>
            <CardDescription>
              Clearly distinguishes verified/reviewed records from unverified/draft submissions and [DEMO] data.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {docsReportQuery.isLoading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : docsReportQuery.isError ? (
              <ErrorState message={(docsReportQuery.error as Error)?.message ?? "Failed to load report"} />
            ) : docsReportQuery.data?.data ? (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Total Documents</p>
                    <p className="text-lg font-bold text-slate-900 tabular-nums">
                      {docsReportQuery.data.data.summary.totalDocuments}
                    </p>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-emerald-800">Reviewed / Accepted</p>
                    <p className="text-lg font-bold text-emerald-900 tabular-nums">
                      {docsReportQuery.data.data.summary.reviewedOrAccepted}
                    </p>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50 p-3">
                    <p className="text-amber-800">Draft / Unverified</p>
                    <p className="text-lg font-bold text-amber-900 tabular-nums">
                      {docsReportQuery.data.data.summary.draftOrUnverified}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Demo vs Official</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {docsReportQuery.data.data.summary.demoRecordsCount} Demo /{" "}
                      {docsReportQuery.data.data.summary.officialRecordsCount} Official
                    </p>
                  </div>
                </div>

                {!docsReportQuery.data.data.records.length ? (
                  <EmptyState title="No matching records" description="Adjust report filters or upload documents." />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tracking #</TableHead>
                        <TableHead>Document & LGU</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Submitted</TableHead>
                        <TableHead>Verification State</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {docsReportQuery.data.data.records.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">
                            {r.trackingNumber}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900">{r.title}</span>
                              {r.isDemo ? <DemoBadge /> : null}
                            </div>
                            <p className="text-xs text-slate-500">{r.lguName}</p>
                          </TableCell>
                          <TableCell className="text-xs">{r.category}</TableCell>
                          <TableCell className="text-xs">{formatDate(r.submittedAt)}</TableCell>
                          <TableCell>
                            <Badge variant={r.verificationLabel.startsWith("Verified") ? "success" : "warning"}>
                              {r.verificationLabel}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : reportType === "submissions" ? (
        <Card>
          <CardHeader>
            <CardTitle>LGU Submission & Missing Requirements Report</CardTitle>
            <CardDescription>Live administrative tracking statuses per assigned requirement</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {subsReportQuery.isLoading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : subsReportQuery.data?.data ? (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Total Assignments</p>
                    <p className="text-lg font-bold text-slate-900 tabular-nums">
                      {subsReportQuery.data.data.summary.totalAssignments}
                    </p>
                  </div>
                  <div className="rounded border border-red-200 bg-red-50 p-3">
                    <p className="text-red-800">Missing Submissions</p>
                    <p className="text-lg font-bold text-red-900 tabular-nums">
                      {subsReportQuery.data.data.summary.missingSubmissions}
                    </p>
                  </div>
                  <div className="rounded border border-blue-200 bg-blue-50 p-3">
                    <p className="text-blue-800">Pending / In Review</p>
                    <p className="text-lg font-bold text-blue-900 tabular-nums">
                      {subsReportQuery.data.data.summary.pendingOrInReview}
                    </p>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-emerald-800">Accepted</p>
                    <p className="text-lg font-bold text-emerald-900 tabular-nums">
                      {subsReportQuery.data.data.summary.acceptedSubmissions}
                    </p>
                  </div>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>LGU</TableHead>
                      <TableHead>Requirement</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Linked Tracking #</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {subsReportQuery.data.data.records.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="text-xs font-medium">
                          {r.lguName} {r.isDemo ? <DemoBadge /> : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span className="font-mono text-[#0f2a4a]">{r.requirementCode}</span> — {r.requirementTitle}
                        </TableCell>
                        <TableCell className="text-xs">{formatDate(r.dueDate)}</TableCell>
                        <TableCell className="font-mono text-xs">{r.linkedTrackingNumber ?? "—"}</TableCell>
                        <TableCell>
                          <StatusBadge status={r.currentStatus} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>AI Processing & User Activity Analytics</CardTitle>
            <CardDescription>Real database processing times, verification totals, and user actions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {analyticsReportQuery.isLoading ? (
              <TableSkeleton rows={5} cols={4} />
            ) : analyticsReportQuery.data?.data ? (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Total AI Jobs</p>
                    <p className="text-lg font-bold text-slate-900 tabular-nums">
                      {analyticsReportQuery.data.data.processingSummary.totalJobs}
                    </p>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-emerald-800">Completed / Verified</p>
                    <p className="text-lg font-bold text-emerald-900 tabular-nums">
                      {analyticsReportQuery.data.data.processingSummary.completedJobs} /{" "}
                      {analyticsReportQuery.data.data.processingSummary.verifiedAnalysesCount}
                    </p>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50 p-3">
                    <p className="text-amber-800">Low Confidence Predictions</p>
                    <p className="text-lg font-bold text-amber-900 tabular-nums">
                      {analyticsReportQuery.data.data.processingSummary.lowConfidenceCount}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-slate-500">Average Processing Time</p>
                    <p className="text-lg font-bold text-slate-900 tabular-nums">
                      {analyticsReportQuery.data.data.processingSummary.averageDurationMs} ms
                    </p>
                  </div>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Uploads</TableHead>
                      <TableHead>Reviews</TableHead>
                      <TableHead>Audit Events</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {analyticsReportQuery.data.data.userActivity.map((u) => (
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
              </>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
