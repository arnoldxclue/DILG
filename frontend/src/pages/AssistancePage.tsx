import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FilePlus2,
  HandHeart,
  Link2,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  XCircle
} from "lucide-react";
import { toast } from "sonner";
import { DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { assistanceApi, documentApi, lguApi, officeApi, userApi } from "@/services/endpoints";
import { AssistancePriority, AssistanceStatus } from "@/types/api";
import { formatDate, formatDateTime, formatEnumLabel, formatFileSize } from "@/utils/formatters";

const STATUS_TABS: Array<{ label: string; value: AssistanceStatus | "" }> = [
  { label: "All", value: "" },
  { label: "Draft", value: "DRAFT" },
  { label: "Submitted", value: "SUBMITTED" },
  { label: "Under Review", value: "UNDER_REVIEW" },
  { label: "For Compliance", value: "FOR_COMPLIANCE" },
  { label: "Approved", value: "APPROVED" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Rejected", value: "REJECTED" }
];

export function AssistancePage() {
  const { hasPermission, hasRole } = useAuth();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const canCreate = hasPermission("assistance.create") || hasRole("ADMIN", "DILG_PERSONNEL");
  const canAssign = hasPermission("assistance.assign") || hasRole("ADMIN");
  const canReview = hasPermission("assistance.review") || hasRole("ADMIN", "REVIEWER");
  const canApprove = hasPermission("assistance.approve") || hasRole("ADMIN");

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AssistanceStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [demoFilter, setDemoFilter] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [requestType, setRequestType] = useState("Technical Advisory");
  const [lguId, setLguId] = useState("");
  const [officeId, setOfficeId] = useState("");
  const [priority, setPriority] = useState<AssistancePriority>("NORMAL");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [description, setDescription] = useState("");
  const [remarks, setRemarks] = useState("");
  const [submitImmediately, setSubmitImmediately] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  const [detailId, setDetailId] = useState<string | null>(searchParams.get("highlight"));
  const [assigneeId, setAssigneeId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [actionRemarks, setActionRemarks] = useState("");
  const [actionRecommendations, setActionRecommendations] = useState("");
  const [docToAttachId, setDocToAttachId] = useState("");
  const [docAttachLabel, setDocAttachLabel] = useState("");

  useEffect(() => {
    if (searchParams.get("new") === "1" && canCreate) {
      setCreateOpen(true);
    }
    const highlight = searchParams.get("highlight");
    if (highlight) setDetailId(highlight);
  }, [searchParams, canCreate]);

  const requestsQuery = useQuery({
    queryKey: ["assistance", { page, search, statusFilter, priorityFilter, demoFilter }],
    queryFn: () =>
      assistanceApi.list({
        page,
        limit: 15,
        search: search || undefined,
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        isDemo: demoFilter || undefined
      })
  });

  const detailQuery = useQuery({
    queryKey: ["assistance", "detail", detailId],
    queryFn: () => assistanceApi.get(detailId!),
    enabled: Boolean(detailId)
  });

  const lgusQuery = useQuery({
    queryKey: ["lgus", "dropdown"],
    queryFn: () => lguApi.list({ limit: 100 })
  });
  const officesQuery = useQuery({
    queryKey: ["offices", "dropdown"],
    queryFn: () => officeApi.list({ limit: 100, isActive: "true" })
  });
  const docsQuery = useQuery({
    queryKey: ["documents", "dropdown"],
    queryFn: () => documentApi.list({ limit: 100 }),
    enabled: Boolean(detailId)
  });
  const usersQuery = useQuery({
    queryKey: ["users", "assignable"],
    queryFn: () => userApi.list({ limit: 100, isActive: "true" }),
    enabled: canAssign && Boolean(detailId)
  });

  const detail = detailQuery.data?.data;

  useEffect(() => {
    if (detail) {
      setAssigneeId(detail.assignedToId ?? "");
      setActionRemarks(detail.remarks ?? "");
      setActionRecommendations(detail.recommendations ?? "");
    }
  }, [detail]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["assistance"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      assistanceApi.create({
        title: title.trim(),
        requestType: requestType.trim(),
        description: description.trim(),
        lguId,
        officeId: officeId || null,
        priority,
        requestedAmount: requestedAmount ? Number(requestedAmount) : null,
        targetDate: targetDate || null,
        remarks: remarks.trim() || null,
        submitImmediately,
        isDemo
      }),
    onSuccess: (res) => {
      toast.success(res.message);
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setRemarks("");
      setRequestedAmount("");
      setTargetDate("");
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to create request")
  });

  const submitDraftMutation = useMutation({
    mutationFn: (id: string) => assistanceApi.submit(id),
    onSuccess: (res) => {
      toast.success(res.message);
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Submission failed")
  });

  const assignMutation = useMutation({
    mutationFn: (id: string) => assistanceApi.assign(id, { assignedToId: assigneeId, notes: assignNotes || undefined }),
    onSuccess: (res) => {
      toast.success(res.message);
      setAssignNotes("");
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Assignment failed")
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AssistanceStatus }) =>
      assistanceApi.transitionStatus(id, {
        status,
        remarks: actionRemarks.trim() || undefined,
        recommendations: actionRecommendations.trim() || undefined
      }),
    onSuccess: (res) => {
      toast.success(res.message);
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Status update failed")
  });

  const attachDocMutation = useMutation({
    mutationFn: (id: string) => assistanceApi.attachDocument(id, docToAttachId, docAttachLabel.trim() || undefined),
    onSuccess: (res) => {
      toast.success(res.message);
      setDocToAttachId("");
      setDocAttachLabel("");
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Attach failed")
  });

  const removeDocMutation = useMutation({
    mutationFn: ({ id, documentId }: { id: string; documentId: string }) =>
      assistanceApi.removeDocument(id, documentId),
    onSuccess: (res) => {
      toast.success(res.message);
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Unlink failed")
  });

  const handleDownloadSupportingDoc = async (documentId: string, filename: string) => {
    try {
      const { blob } = await documentApi.downloadFile(documentId, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Download failed");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Centralized assistance request intake, personnel assignment, supporting documentation, and approval workflow.
        </p>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Assistance Request
          </Button>
        ) : null}
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.label}
            type="button"
            onClick={() => {
              setStatusFilter(tab.value);
              setPage(1);
            }}
            className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              statusFilter === tab.value
                ? "border-[#0f2a4a] bg-[#0f2a4a] text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder="Search reference #, title, LGU..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Priorities</option>
            <option value="LOW">Low</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </Select>
          <Select
            value={demoFilter}
            onChange={(e) => {
              setDemoFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Records</option>
            <option value="true">[DEMO] Requests Only</option>
            <option value="false">Official Requests Only</option>
          </Select>
        </CardContent>
      </Card>

      {/* Queue Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HandHeart className="h-4 w-4 text-[#0f2a4a]" />
            Assistance Requests Registry
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {requestsQuery.isLoading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : requestsQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={requestsQuery.error instanceof Error ? requestsQuery.error.message : "Failed to load requests"}
                onRetry={() => void requestsQuery.refetch()}
              />
            </div>
          ) : !requestsQuery.data?.data.length ? (
            <div className="p-5">
              <EmptyState title="No assistance requests matched" description="Adjust filters or create a new request." />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference #</TableHead>
                    <TableHead>Request Subject &amp; Type</TableHead>
                    <TableHead>LGU &amp; Office</TableHead>
                    <TableHead>Assigned To</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requestsQuery.data.data.map((reqItem) => (
                    <TableRow key={reqItem.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">
                        {reqItem.referenceNumber}
                        <div className="mt-0.5 text-[10px] font-sans text-slate-400">
                          {formatDate(reqItem.createdAt)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{reqItem.title}</span>
                          {reqItem.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="text-xs text-slate-500">
                          {reqItem.requestType} · {reqItem._count?.documents ?? 0} attachment(s)
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-slate-800">{reqItem.lgu.name}</div>
                        <p className="text-slate-500">{reqItem.office?.name ?? "Unassigned Office"}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        {reqItem.assignedTo ? reqItem.assignedTo.fullName : <span className="text-slate-400">Unassigned</span>}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={reqItem.priority} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={reqItem.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => setDetailId(reqItem.id)}>
                          <ClipboardList className="h-3.5 w-3.5" />
                          Manage
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationControls meta={requestsQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Create Assistance Request Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Assistance Request</DialogTitle>
            <DialogDescription>
              A unique transaction reference number will be generated automatically upon creation.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              <Label htmlFor="ar-title">Request Title / Subject</Label>
              <Input
                id="ar-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Technical Assistance for Municipal DRRM Plan"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="ar-lgu">Requesting LGU</Label>
              <Select
                id="ar-lgu"
                required
                value={lguId}
                onChange={(e) => setLguId(e.target.value)}
                className="mt-1"
              >
                <option value="">-- Select LGU --</option>
                {(lgusQuery.data?.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ar-office">Routing DILG Office</Label>
              <Select
                id="ar-office"
                value={officeId}
                onChange={(e) => setOfficeId(e.target.value)}
                className="mt-1"
              >
                <option value="">-- Auto / LGU Assigned Office --</option>
                {(officesQuery.data?.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ar-type">Assistance Category / Type</Label>
              <Select
                id="ar-type"
                value={requestType}
                onChange={(e) => setRequestType(e.target.value)}
                className="mt-1"
              >
                <option value="Technical Advisory">Technical Advisory</option>
                <option value="Governance Coaching">Governance Coaching</option>
                <option value="Capability Building">Capability Building</option>
                <option value="Systems & Transparency Support">Systems &amp; Transparency Support</option>
                <option value="Infrastructure / Fund Facilitation">Infrastructure / Fund Facilitation</option>
                <option value="Other Assistance">Other Assistance</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ar-prio">Priority</Label>
              <Select
                id="ar-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as AssistancePriority)}
                className="mt-1"
              >
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ar-amt">Estimated Allocation (PHP, Optional)</Label>
              <Input
                id="ar-amt"
                type="number"
                min="0"
                step="0.01"
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="ar-date">Target Assistance Date (Optional)</Label>
              <Input
                id="ar-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="ar-desc">Detailed Request Justification &amp; Scope</Label>
              <Textarea
                id="ar-desc"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="ar-rem">Initial Notes / Endorsement Remarks</Label>
              <Input
                id="ar-rem"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="flex flex-wrap gap-5 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={submitImmediately}
                  onChange={(e) => setSubmitImmediately(e.target.checked)}
                />
                Submit immediately into active workflow (uncheck to save as Draft)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isDemo}
                  onChange={(e) => setIsDemo(e.target.checked)}
                />
                Mark as [DEMO] request
              </label>
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Saving..." : submitImmediately ? "Submit Request" : "Save Draft"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Request Processing & Timeline Workspace Dialog */}
      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[#0f2a4a]">{detail?.referenceNumber ?? "Assistance Request"}</span>
              {detail?.status ? <StatusBadge status={detail.status} /> : null}
              {detail?.priority ? <StatusBadge status={detail.priority} /> : null}
              {detail?.isDemo ? <DemoBadge /> : null}
            </DialogTitle>
            <DialogDescription>{detail?.title}</DialogDescription>
          </DialogHeader>

          {detailQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : detail ? (
            <div className="space-y-5 text-xs">
              {/* Overview Box */}
              <div className="grid grid-cols-1 gap-3 rounded border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Requesting LGU:</span>{" "}
                  <strong className="block text-slate-900">{detail.lgu.name}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Handling Office:</span>{" "}
                  <strong className="block text-slate-900">{detail.office?.name ?? "Provincial Pool"}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Submitted By:</span>{" "}
                  <strong className="block text-slate-900">{detail.submittedBy.fullName}</strong>
                </div>
                <div className="sm:col-span-3">
                  <span className="text-slate-500">Description:</span>
                  <p className="mt-0.5 text-slate-800">{detail.description}</p>
                </div>
                {detail.requestedAmount ? (
                  <div>
                    <span className="text-slate-500">Requested Amount:</span>{" "}
                    <strong className="text-slate-900">
                      PHP {Number(detail.requestedAmount).toLocaleString()}
                    </strong>
                  </div>
                ) : null}
                {detail.targetDate ? (
                  <div>
                    <span className="text-slate-500">Target Date:</span>{" "}
                    <strong className="text-slate-900">{formatDate(detail.targetDate)}</strong>
                  </div>
                ) : null}
                {detail.approvedBy ? (
                  <div>
                    <span className="text-slate-500">Approved/Decided By:</span>{" "}
                    <strong className="text-slate-900">{detail.approvedBy.fullName}</strong>
                  </div>
                ) : null}
              </div>

              {/* Submit Draft / Assign Personnel */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {(detail.status === "DRAFT" || detail.status === "FOR_COMPLIANCE") && canCreate ? (
                  <Card>
                    <CardHeader className="py-2.5">
                      <CardTitle className="text-xs">Intake Submission</CardTitle>
                    </CardHeader>
                    <CardContent className="p-3.5">
                      <Button
                        size="sm"
                        onClick={() => submitDraftMutation.mutate(detail.id)}
                        disabled={submitDraftMutation.isPending}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {detail.status === "DRAFT" ? "Submit Request" : "Resubmit After Compliance"}
                      </Button>
                    </CardContent>
                  </Card>
                ) : null}

                {canAssign ? (
                  <Card>
                    <CardHeader className="py-2.5">
                      <CardTitle className="flex items-center gap-1.5 text-xs">
                        <UserCheck className="h-3.5 w-3.5" />
                        Assign Processing Personnel
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 p-3.5">
                      <div className="flex gap-2">
                        <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                          <option value="">-- Select Personnel --</option>
                          {(usersQuery.data?.data ?? []).map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.fullName} ({u.role.displayName})
                            </option>
                          ))}
                        </Select>
                        <Button
                          size="sm"
                          disabled={!assigneeId || assignMutation.isPending}
                          onClick={() => assignMutation.mutate(detail.id)}
                        >
                          Assign
                        </Button>
                      </div>
                      <Input
                        placeholder="Optional assignment instruction..."
                        value={assignNotes}
                        onChange={(e) => setAssignNotes(e.target.value)}
                      />
                    </CardContent>
                  </Card>
                ) : null}
              </div>

              {/* Review & Approval Decision Panel */}
              {canReview || canApprove ? (
                <Card>
                  <CardHeader className="py-2.5">
                    <CardTitle className="text-xs">Review Remarks, Recommendations &amp; Decision</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 p-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="det-rem">Remarks / Action Notes</Label>
                        <Textarea
                          id="det-rem"
                          value={actionRemarks}
                          onChange={(e) => setActionRemarks(e.target.value)}
                          placeholder="Enter review findings or reason for decision..."
                          className="mt-1 min-h-[70px]"
                        />
                      </div>
                      <div>
                        <Label htmlFor="det-rec">Recommendations</Label>
                        <Textarea
                          id="det-rec"
                          value={actionRecommendations}
                          onChange={(e) => setActionRecommendations(e.target.value)}
                          placeholder="Recommended technical interventions or follow-ups..."
                          className="mt-1 min-h-[70px]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canReview ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={transitionMutation.isPending}
                            onClick={() => transitionMutation.mutate({ id: detail.id, status: "UNDER_REVIEW" })}
                          >
                            Mark Under Review
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={transitionMutation.isPending}
                            onClick={() => transitionMutation.mutate({ id: detail.id, status: "FOR_COMPLIANCE" })}
                          >
                            Return for Compliance
                          </Button>
                        </>
                      ) : null}
                      {canApprove ? (
                        <>
                          <Button
                            size="sm"
                            disabled={transitionMutation.isPending}
                            onClick={() => transitionMutation.mutate({ id: detail.id, status: "APPROVED" })}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve Request
                          </Button>
                          {detail.status === "APPROVED" ? (
                            <Button
                              size="sm"
                              variant="accent"
                              disabled={transitionMutation.isPending}
                              onClick={() => transitionMutation.mutate({ id: detail.id, status: "COMPLETED" })}
                            >
                              Mark Completed
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={transitionMutation.isPending}
                            onClick={() => transitionMutation.mutate({ id: detail.id, status: "REJECTED" })}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject Request
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* Supporting Documents */}
              <Card>
                <CardHeader className="py-2.5">
                  <CardTitle className="flex items-center gap-1.5 text-xs">
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Supporting Documents ({detail.documents.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-3.5">
                  {canCreate ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Select value={docToAttachId} onChange={(e) => setDocToAttachId(e.target.value)}>
                        <option value="">-- Link existing uploaded document --</option>
                        {(docsQuery.data?.data ?? []).map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.trackingNumber} — {doc.title}
                          </option>
                        ))}
                      </Select>
                      <Input
                        placeholder="Label (e.g., Endorsement Letter)"
                        value={docAttachLabel}
                        onChange={(e) => setDocAttachLabel(e.target.value)}
                      />
                      <Button
                        size="sm"
                        disabled={!docToAttachId || attachDocMutation.isPending}
                        onClick={() => attachDocMutation.mutate(detail.id)}
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Attach
                      </Button>
                    </div>
                  ) : null}

                  {detail.documents.length === 0 ? (
                    <p className="text-slate-500">No supporting documents attached yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded border border-slate-200">
                      {detail.documents.map((rd) => (
                        <div key={rd.id} className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-[#0f2a4a]">
                                {rd.document.trackingNumber}
                              </span>
                              <span className="truncate font-medium text-slate-900">
                                {rd.document.title}
                              </span>
                              {rd.label ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  {rd.label}
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-slate-500">
                              {rd.document.originalFileName} ({formatFileSize(rd.document.fileSizeBytes)})
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            {hasPermission("documents.download") || !hasRole("VIEWER") ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  void handleDownloadSupportingDoc(
                                    rd.document.id,
                                    rd.document.originalFileName
                                  )
                                }
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                            {canCreate ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  removeDocMutation.mutate({ id: detail.id, documentId: rd.document.id })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Request Activity Timeline */}
              <Card>
                <CardHeader className="py-2.5">
                  <CardTitle className="flex items-center gap-1.5 text-xs">
                    <Clock className="h-3.5 w-3.5" />
                    Request Activity Timeline
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3.5">
                  <div className="space-y-3 border-l-2 border-slate-200 pl-3.5">
                    {detail.history.map((h) => (
                      <div key={h.id} className="relative">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {formatEnumLabel(h.action)}
                            </span>
                            <StatusBadge status={h.toStatus} />
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(h.createdAt)}
                          </span>
                        </div>
                        {h.notes ? <p className="mt-0.5 text-slate-600">{h.notes}</p> : null}
                        <p className="text-[10px] text-slate-400">
                          Actor: {h.actor?.fullName ?? "System"} ({h.actor?.role.displayName ?? "Automated"})
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
