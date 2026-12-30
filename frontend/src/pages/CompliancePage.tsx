import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BellRing, CheckSquare, ClipboardList, Grid3X3, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { categoryApi, complianceApi, documentApi, lguApi } from "@/services/endpoints";
import { SubmissionStatus } from "@/types/api";
import { formatDate } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function CompliancePage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("ADMIN");
  const isReviewerOrAdmin = hasRole("ADMIN", "REVIEWER");
  const canSubmit = hasRole("ADMIN", "DILG_PERSONNEL");
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"monitoring" | "matrix" | "requirements">("monitoring");
  const [matrixScope, setMatrixScope] = useState<string>("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [lguId, setLguId] = useState("");
  const [requirementId, setRequirementId] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);

  // Create Requirement Modal
  const [reqOpen, setReqOpen] = useState(false);
  const [reqCode, setReqCode] = useState("");
  const [reqTitle, setReqTitle] = useState("");
  const [reqDesc, setReqDesc] = useState("");
  const [reqCatId, setReqCatId] = useState("");
  const [reqFreq, setReqFreq] = useState("QUARTERLY");
  const [reqPeriod, setReqPeriod] = useState("");
  const [reqDueDate, setReqDueDate] = useState("");
  const [reqAssignAll, setReqAssignAll] = useState(true);
  const [reqDemo, setReqDemo] = useState(true);

  // Record / Update Submission Modal
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [activeAssignmentId, setActiveAssignmentId] = useState("");
  const [activeAssignmentLguId, setActiveAssignmentLguId] = useState("");
  const [activeAssignmentLabel, setActiveAssignmentLabel] = useState("");
  const [subDocId, setSubDocId] = useState("");
  const [subStatus, setSubStatus] = useState<SubmissionStatus>("SUBMITTED");
  const [subRemarks, setSubRemarks] = useState("");

  const lgusQuery = useQuery({
    queryKey: ["lgus", "compliance-opts"],
    queryFn: () => lguApi.list({ limit: 100 })
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "compliance-opts"],
    queryFn: () => categoryApi.list()
  });

  const requirementsQuery = useQuery({
    queryKey: ["requirements", "list"],
    queryFn: () => complianceApi.listRequirements({ limit: 100 })
  });

  const matrixQuery = useQuery({
    queryKey: ["requirements", "matrix", matrixScope],
    queryFn: () => complianceApi.getMatrix(matrixScope || undefined),
    enabled: tab === "matrix"
  });

  const scanDeadlinesMutation = useMutation({
    mutationFn: () => complianceApi.checkDeadlines(14),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Deadline scan failed")
  });

  const submissionsQuery = useQuery({
    queryKey: ["submissions", { page, search, lguId, requirementId, statusFilter, onlyMissing }],
    queryFn: () =>
      complianceApi.listSubmissions({
        page,
        limit: 15,
        search: search || undefined,
        lguId: lguId || undefined,
        requirementId: requirementId || undefined,
        status: statusFilter || undefined,
        onlyMissing: onlyMissing ? "true" : undefined
      })
  });

  const lguDocsQuery = useQuery({
    queryKey: ["documents", "for-lgu", activeAssignmentLguId],
    queryFn: () => documentApi.list({ lguId: activeAssignmentLguId, limit: 50 }),
    enabled: Boolean(activeAssignmentLguId && subModalOpen)
  });

  const createReqMutation = useMutation({
    mutationFn: () =>
      complianceApi.createRequirement({
        code: reqCode.trim().toUpperCase(),
        title: reqTitle.trim(),
        description: reqDesc.trim() || undefined,
        categoryId: reqCatId || null,
        frequency: reqFreq,
        reportingPeriod: reqPeriod.trim() || undefined,
        dueDate: reqDueDate,
        assignAllActiveLgus: reqAssignAll,
        isDemo: reqDemo
      }),
    onSuccess: () => {
      toast.success("Requirement configured");
      setReqOpen(false);
      setReqCode("");
      setReqTitle("");
      setReqDesc("");
      void queryClient.invalidateQueries({ queryKey: ["requirements"] });
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create requirement")
  });

  const archiveReqMutation = useMutation({
    mutationFn: (id: string) => complianceApi.deleteRequirement(id),
    onSuccess: () => {
      toast.success("Requirement archived");
      void queryClient.invalidateQueries({ queryKey: ["requirements"] });
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
    }
  });

  const submissionMutation = useMutation({
    mutationFn: () =>
      complianceApi.createSubmission({
        lguRequirementId: activeAssignmentId,
        documentId: subDocId || null,
        status: subStatus,
        remarks: subRemarks.trim() || undefined
      }),
    onSuccess: () => {
      toast.success("Submission status updated");
      setSubModalOpen(false);
      setSubDocId("");
      setSubRemarks("");
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["requirements"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to update submission")
  });

  const openSubmissionModal = (item: {
    id: string;
    lguId: string;
    currentStatus: SubmissionStatus;
    lgu: { name: string };
    requirement: { title: string };
  }) => {
    setActiveAssignmentId(item.id);
    setActiveAssignmentLguId(item.lguId);
    setActiveAssignmentLabel(`${item.lgu.name} — ${item.requirement.title}`);
    setSubDocId("");
    setSubStatus(item.currentStatus === "NOT_SUBMITTED" ? "SUBMITTED" : item.currentStatus);
    setSubRemarks("");
    setSubModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-950">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
        <span>
          <strong>Administrative Tracking Notice:</strong> Submission monitoring reflects configurable requirements and authorized personnel/reviewer decisions only. AI outputs never determine compliance automatically.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant={tab === "monitoring" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("monitoring")}
          >
            <CheckSquare className="h-4 w-4" />
            LGU Submission Tracking
          </Button>
          <Button
            variant={tab === "matrix" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("matrix")}
          >
            <Grid3X3 className="h-4 w-4" />
            Matrix Heatmap
          </Button>
          <Button
            variant={tab === "requirements" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("requirements")}
          >
            <ClipboardList className="h-4 w-4" />
            Requirements Directory ({requirementsQuery.data?.data.length ?? 0})
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSubmit ? (
            <Button
              variant="outline"
              size="sm"
              disabled={scanDeadlinesMutation.isPending}
              onClick={() => scanDeadlinesMutation.mutate()}
            >
              <BellRing className="h-4 w-4" />
              {scanDeadlinesMutation.isPending ? "Scanning..." : "Scan Deadlines"}
            </Button>
          ) : null}
          {isAdmin ? (
            <Button onClick={() => setReqOpen(true)}>
              <Plus className="h-4 w-4" />
              Configure Requirement
            </Button>
          ) : null}
        </div>
      </div>

      {tab === "monitoring" ? (
        <>
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  className="pl-8"
                  placeholder="Search LGU or requirement..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select
                value={lguId}
                onChange={(e) => {
                  setLguId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All LGUs</option>
                {(lgusQuery.data?.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
              <Select
                value={requirementId}
                onChange={(e) => {
                  setRequirementId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Requirements</option>
                {(requirementsQuery.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.title}
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="NOT_SUBMITTED">Not Submitted</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="PROCESSING">Processing</option>
                <option value="FOR_REVIEW">For Review</option>
                <option value="NEEDS_REVISION">Needs Revision</option>
                <option value="REVIEWED">Reviewed</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={onlyMissing}
                  onChange={(e) => {
                    setOnlyMissing(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Missing Submissions Only
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Submission Monitoring Matrix</CardTitle>
              <CardDescription>Track assigned LGU requirements, linked documents, and review statuses</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {submissionsQuery.isLoading ? (
                <TableSkeleton rows={6} cols={6} />
              ) : submissionsQuery.isError ? (
                <div className="p-5">
                  <ErrorState
                    message={(submissionsQuery.error as Error)?.message ?? "Failed to load submissions"}
                    onRetry={() => void submissionsQuery.refetch()}
                  />
                </div>
              ) : !submissionsQuery.data?.data.length ? (
                <div className="p-5">
                  <EmptyState
                    title="No submission assignments found"
                    description="Configure a requirement and assign it to active LGUs to begin tracking."
                  />
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>LGU</TableHead>
                        <TableHead>Requirement</TableHead>
                        <TableHead>Due Date</TableHead>
                        <TableHead>Linked Document</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {submissionsQuery.data.data.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900">{item.lgu.name}</span>
                              {item.lgu.isDemo ? <DemoBadge /> : null}
                            </div>
                            <p className="font-mono text-[11px] text-slate-500">{item.lgu.lguCode}</p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium text-slate-900">{item.requirement.title}</p>
                            <p className="font-mono text-[11px] text-slate-500">{item.requirement.code}</p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p>{formatDate(item.effectiveDueDate)}</p>
                            {item.isOverdue ? (
                              <Badge variant="danger">Overdue</Badge>
                            ) : item.isDueSoon ? (
                              <Badge variant="warning">Due Soon</Badge>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-xs">
                            {item.latestSubmission?.document ? (
                              <div>
                                <p className="font-mono font-semibold text-[#0f2a4a]">
                                  {item.latestSubmission.document.trackingNumber}
                                </p>
                                <p className="text-slate-500">{item.latestSubmission.document.title}</p>
                              </div>
                            ) : (
                              <span className="italic text-slate-400">No document linked</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={item.currentStatus} />
                          </TableCell>
                          <TableCell className="text-right">
                            {canSubmit || isReviewerOrAdmin ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openSubmissionModal(item)}
                              >
                                Record / Update
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <PaginationControls meta={submissionsQuery.data.meta} onPageChange={setPage} />
                </>
              )}
            </CardContent>
          </Card>
        </>
      ) : tab === "matrix" ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>LGU × Requirement Compliance Matrix</CardTitle>
              <CardDescription>
                Cross-LGU submission status grid with per-LGU completion percentages
              </CardDescription>
            </div>
            <Select
              className="w-44"
              value={matrixScope}
              onChange={(e) => setMatrixScope(e.target.value)}
            >
              <option value="">All Records</option>
              <option value="false">Official Only</option>
              <option value="true">Demo Only</option>
            </Select>
          </CardHeader>
          <CardContent className="p-0">
            {matrixQuery.isLoading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : !matrixQuery.data?.data.rows.length ? (
              <div className="p-5">
                <EmptyState
                  title="No matrix data available"
                  description="Ensure active LGUs and configured requirements exist."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>LGU</TableHead>
                    <TableHead>Rate</TableHead>
                    {matrixQuery.data.data.requirements.map((reqItem) => (
                      <TableHead key={reqItem.id} className="text-center">
                        <span className="font-mono text-[11px]">{reqItem.code}</span>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrixQuery.data.data.rows.map((row) => (
                    <TableRow key={row.lgu.id}>
                      <TableCell className="text-xs font-medium">
                        <div className="flex items-center gap-1.5">
                          <span>{row.lgu.name}</span>
                          {row.lgu.isDemo ? <DemoBadge /> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-bold tabular-nums text-[#0f2a4a]">
                        {row.summary.completionRate}% ({row.summary.submitted}/{row.summary.assigned})
                      </TableCell>
                      {matrixQuery.data!.data.requirements.map((reqItem) => {
                        const cell = row.cells[reqItem.id];
                        if (!cell) {
                          return (
                            <TableCell key={reqItem.id} className="text-center text-xs text-slate-300">
                              —
                            </TableCell>
                          );
                        }
                        return (
                          <TableCell key={reqItem.id} className="text-center">
                            <StatusBadge status={cell.status} />
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Configured Submission Requirements</CardTitle>
            <CardDescription>Templates managed by System Administrators</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {requirementsQuery.isLoading ? (
              <TableSkeleton rows={4} cols={5} />
            ) : !requirementsQuery.data?.data.length ? (
              <div className="p-5">
                <EmptyState
                  title="No requirements configured"
                  description="Administrators can create submission requirement checklists."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code & Title</TableHead>
                    <TableHead>Category / Period</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead>LGU Progress</TableHead>
                    {isAdmin ? <TableHead className="text-right">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requirementsQuery.data.data.map((reqItem) => (
                    <TableRow key={reqItem.id}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-[#0f2a4a]">
                            {reqItem.code}
                          </span>
                          {reqItem.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="font-medium text-slate-900">{reqItem.title}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p>{reqItem.category?.name ?? "General"}</p>
                        <p className="text-slate-500">
                          {reqItem.frequency} {reqItem.reportingPeriod ? `· ${reqItem.reportingPeriod}` : ""}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">{formatDate(reqItem.dueDate)}</TableCell>
                      <TableCell className="text-xs tabular-nums">
                        <span className="font-semibold text-emerald-700">{reqItem.stats.acceptedCount}</span>{" "}
                        accepted ·{" "}
                        <span className="font-semibold text-slate-900">{reqItem.stats.submittedCount}</span> /{" "}
                        {reqItem.stats.totalAssigned} submitted
                      </TableCell>
                      {isAdmin ? (
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => archiveReqMutation.mutate(reqItem.id)}
                            title="Archive requirement"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Requirement Modal */}
      <Dialog open={reqOpen} onOpenChange={setReqOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configure Submission Requirement</DialogTitle>
            <DialogDescription>Define a new LGU reporting checklist requirement and deadline.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createReqMutation.mutate();
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div className="space-y-1">
              <Label htmlFor="req-code">Requirement Code</Label>
              <Input
                id="req-code"
                required
                value={reqCode}
                onChange={(e) => setReqCode(e.target.value)}
                placeholder="e.g., REQ-2027-Q1-AR"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-due">Deadline</Label>
              <Input
                id="req-due"
                type="date"
                required
                value={reqDueDate}
                onChange={(e) => setReqDueDate(e.target.value)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="req-title">Requirement Title</Label>
              <Input
                id="req-title"
                required
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-cat">Expected Category</Label>
              <Select id="req-cat" value={reqCatId} onChange={(e) => setReqCatId(e.target.value)}>
                <option value="">Any Category</option>
                {(categoriesQuery.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="req-freq">Frequency</Label>
              <Select id="req-freq" value={reqFreq} onChange={(e) => setReqFreq(e.target.value)}>
                <option value="ONE_TIME">One-Time</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="SEMI_ANNUAL">Semi-Annual</option>
                <option value="ANNUAL">Annual</option>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="req-period">Reporting Period</Label>
              <Input
                id="req-period"
                value={reqPeriod}
                onChange={(e) => setReqPeriod(e.target.value)}
                placeholder="e.g., Q1 2027"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="req-desc">Description / Instructions</Label>
              <Textarea id="req-desc" value={reqDesc} onChange={(e) => setReqDesc(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={reqAssignAll}
                onChange={(e) => setReqAssignAll(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Assign to all active registered LGUs
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={reqDemo}
                onChange={(e) => setReqDemo(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Mark as [DEMO] requirement
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setReqOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createReqMutation.isPending}>
                {createReqMutation.isPending ? "Creating..." : "Create Requirement"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record / Update Submission Modal */}
      <Dialog open={subModalOpen} onOpenChange={setSubModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record / Update LGU Submission</DialogTitle>
            <DialogDescription>{activeAssignmentLabel}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submissionMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <Label htmlFor="sub-doc">Link Uploaded Document (Optional)</Label>
              <Select id="sub-doc" value={subDocId} onChange={(e) => setSubDocId(e.target.value)}>
                <option value="">No linked document</option>
                {(lguDocsQuery.data?.data ?? []).map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.trackingNumber} — {doc.title}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sub-status">Submission Status</Label>
              <Select
                id="sub-status"
                value={subStatus}
                onChange={(e) => setSubStatus(e.target.value as SubmissionStatus)}
              >
                <option value="SUBMITTED">Submitted</option>
                <option value="PROCESSING">Processing</option>
                <option value="FOR_REVIEW">For Review</option>
                {isReviewerOrAdmin ? (
                  <>
                    <option value="NEEDS_REVISION">Needs Revision</option>
                    <option value="REVIEWED">Reviewed</option>
                    <option value="ACCEPTED">Accepted</option>
                    <option value="ARCHIVED">Archived</option>
                  </>
                ) : null}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sub-remarks">Remarks</Label>
              <Textarea
                id="sub-remarks"
                value={subRemarks}
                onChange={(e) => setSubRemarks(e.target.value)}
                placeholder="Submission notes or reviewer remarks..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSubModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submissionMutation.isPending}>
                {submissionMutation.isPending ? "Saving..." : "Save Submission"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
