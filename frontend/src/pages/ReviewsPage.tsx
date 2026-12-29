import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, FileSearch, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { categoryApi, documentApi, reviewApi } from "@/services/endpoints";
import { ReviewStatus, VerificationStatus } from "@/types/api";
import { formatDateTime } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";

export function ReviewsPage() {
  const { hasRole } = useAuth();
  const canReview = hasRole("ADMIN", "REVIEWER");
  const canPreviewFile = hasRole("ADMIN", "DILG_PERSONNEL", "REVIEWER");
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedDocId, setSelectedDocId] = useState("");

  // Review form state
  const [newStatus, setNewStatus] = useState<ReviewStatus>("REVIEWED");
  const [aiAction, setAiAction] = useState<VerificationStatus>("VERIFIED");
  const [verifiedCategoryId, setVerifiedCategoryId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editPeriod, setEditPeriod] = useState("");
  const [editRef, setEditRef] = useState("");
  const [editProgram, setEditProgram] = useState("");
  const [remarks, setRemarks] = useState("");

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState("");
  const [previewErr, setPreviewErr] = useState<string | null>(null);

  const queueQuery = useQuery({
    queryKey: ["reviews", "queue", { statusFilter, search }],
    queryFn: () =>
      reviewApi.list({
        queueOnly: "true",
        limit: 40,
        reviewStatus: statusFilter || undefined,
        search: search || undefined
      })
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "reviews"],
    queryFn: () => categoryApi.list()
  });

  const docDetailQuery = useQuery({
    queryKey: ["documents", "review-detail", selectedDocId],
    queryFn: () => documentApi.get(selectedDocId),
    enabled: Boolean(selectedDocId)
  });

  useEffect(() => {
    const queue = (queueQuery.data?.data ?? []) as Array<{ id: string }>;
    if (!selectedDocId && queue.length > 0) {
      setSelectedDocId(queue[0].id);
    }
  }, [queueQuery.data, selectedDocId]);

  useEffect(() => {
    const doc = docDetailQuery.data?.data;
    if (!doc) return;
    setEditTitle(doc.title);
    setEditPeriod(doc.reportingPeriod ?? "");
    setEditRef(doc.referenceNumber ?? "");
    setEditProgram(doc.programName ?? "");
    const latest = doc.aiAnalyses?.[0];
    setVerifiedCategoryId(
      doc.categoryId ?? latest?.verifiedCategoryId ?? latest?.predictedCategoryId ?? ""
    );
    setNewStatus(doc.reviewStatus === "FOR_REVIEW" ? "REVIEWED" : doc.reviewStatus);
    setRemarks("");
  }, [docDetailQuery.data]);

  useEffect(() => {
    let active = true;
    let localUrl: string | null = null;
    const load = async () => {
      setPreviewErr(null);
      if (!selectedDocId || !canPreviewFile) {
        setPreviewUrl(null);
        if (!canPreviewFile && selectedDocId) {
          setPreviewErr("Original file preview is restricted for your role.");
        }
        return;
      }
      try {
        const { blob, contentType } = await documentApi.downloadFile(selectedDocId, true);
        if (!active) return;
        localUrl = URL.createObjectURL(blob);
        setPreviewMime(contentType);
        setPreviewUrl(localUrl);
      } catch (err) {
        if (!active) return;
        setPreviewErr(err instanceof ApiClientError ? err.message : "Preview unavailable");
        setPreviewUrl(null);
      }
    };
    void load();
    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [selectedDocId, canPreviewFile]);

  const submitReviewMutation = useMutation({
    mutationFn: () => {
      const doc = docDetailQuery.data!.data;
      const latest = doc.aiAnalyses?.[0];
      return reviewApi.create({
        documentId: doc.id,
        aiAnalysisId: latest?.id ?? null,
        newStatus,
        aiVerificationAction: latest ? aiAction : undefined,
        verifiedCategoryId: verifiedCategoryId || null,
        editedMetadataJson: {
          title: editTitle.trim() || undefined,
          reportingPeriod: editPeriod.trim() || null,
          referenceNumber: editRef.trim() || null,
          programName: editProgram.trim() || null
        },
        remarks: remarks.trim() || undefined
      });
    },
    onSuccess: () => {
      toast.success("Document review and verification recorded");
      setRemarks("");
      void queryClient.invalidateQueries({ queryKey: ["reviews"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["submissions"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => toast.error(err instanceof ApiClientError ? err.message : "Failed to submit review")
  });

  const queueItems = (queueQuery.data?.data ?? []) as Array<{
    id: string;
    trackingNumber: string;
    title: string;
    reviewStatus: ReviewStatus;
    isDemo: boolean;
    lgu: { name: string };
  }>;

  const doc = docDetailQuery.data?.data;
  const latestAnalysis = doc?.aiAnalyses?.[0] ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left Queue */}
      <Card className="xl:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSearch className="h-4 w-4 text-[#0f2a4a]" />
            Review Queue
          </CardTitle>
          <CardDescription>Select a document to compare original content against AI results</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder="Search tracking # or title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Review States</option>
            <option value="FOR_REVIEW">For Review</option>
            <option value="NEEDS_REVISION">Needs Revision</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="ARCHIVED">Archived</option>
          </Select>

          {queueQuery.isLoading ? (
            <TableSkeleton rows={5} cols={1} />
          ) : queueQuery.isError ? (
            <ErrorState message={(queueQuery.error as Error)?.message ?? "Failed to load queue"} />
          ) : !queueItems.length ? (
            <EmptyState title="Queue is empty" description="No documents match the review filter." />
          ) : (
            <div className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
              {queueItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedDocId(item.id)}
                  className={`w-full px-3 py-3 text-left transition ${
                    selectedDocId === item.id ? "bg-blue-50/70" : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0f2a4a]">
                      {item.trackingNumber}
                    </span>
                    <StatusBadge status={item.reviewStatus} />
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <p className="truncate text-xs font-medium text-slate-900">{item.title}</p>
                    {item.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{item.lgu.name}</p>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right Workspace */}
      <div className="space-y-6 xl:col-span-8">
        {!selectedDocId || !doc ? (
          <Card>
            <CardContent className="p-8">
              <EmptyState
                title="No document selected"
                description="Pick a submitted document from the review queue on the left."
              />
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Original File Preview */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[#0f2a4a]" />
                    Original Document
                  </CardTitle>
                  <CardDescription>{doc.originalFileName}</CardDescription>
                </CardHeader>
                <CardContent>
                  {previewErr ? (
                    <p className="py-12 text-center text-xs text-slate-500">{previewErr}</p>
                  ) : !previewUrl ? (
                    <p className="py-12 text-center text-xs text-slate-500">Loading document preview...</p>
                  ) : previewMime === "application/pdf" ? (
                    <iframe
                      src={previewUrl}
                      title="Original PDF"
                      className="h-96 w-full rounded border border-slate-200"
                    />
                  ) : previewMime.startsWith("image/") ? (
                    <img
                      src={previewUrl}
                      alt={doc.title}
                      className="mx-auto max-h-96 rounded border border-slate-200 object-contain"
                    />
                  ) : (
                    <p className="py-12 text-center text-xs text-slate-600">
                      DOCX preview requires local download from the Documents module.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* OCR + AI Results */}
              <Card>
                <CardHeader>
                  <CardTitle>OCR Text & AI Suggestions</CardTitle>
                  <CardDescription>
                    {latestAnalysis
                      ? `${latestAnalysis.predictedCategoryLabel ?? "Unclassified"} (${Math.round((latestAnalysis.confidenceScore ?? 0) * 100)}%)`
                      : "No AI analysis executed yet"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>Verify AI classification and summary against original text before accepting.</span>
                  </div>
                  {latestAnalysis ? (
                    <>
                      <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                        <p className="font-semibold text-slate-800">AI Summary</p>
                        <p className="mt-1 text-slate-700">{latestAnalysis.summaryText ?? "—"}</p>
                      </div>
                      <div>
                        <p className="mb-1 font-semibold text-slate-800">Extracted OCR Text</p>
                        <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
                          {latestAnalysis.extractedText || "No text extracted."}
                        </pre>
                      </div>
                    </>
                  ) : (
                    <p className="text-slate-500">
                      Run AI Analysis in the AI Intelligence module or verify document manually below.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Reviewer Action Form */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#0f2a4a]" />
                  Human Verification & Review Decision
                </CardTitle>
                <CardDescription>
                  All review updates are logged to the immutable audit trail and sync linked submission tracking.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!canReview ? (
                  <p className="text-xs text-slate-500">
                    Only Reviewers and System Administrators can submit verification decisions.
                  </p>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitReviewMutation.mutate();
                    }}
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                  >
                    <div className="space-y-1">
                      <Label htmlFor="rev-title">Verified Document Title</Label>
                      <Input
                        id="rev-title"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rev-cat">Verified Document Category</Label>
                      <Select
                        id="rev-cat"
                        value={verifiedCategoryId}
                        onChange={(e) => setVerifiedCategoryId(e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {(categoriesQuery.data?.data ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rev-period">Reporting Period</Label>
                      <Input
                        id="rev-period"
                        value={editPeriod}
                        onChange={(e) => setEditPeriod(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rev-ref">Reference Number</Label>
                      <Input
                        id="rev-ref"
                        value={editRef}
                        onChange={(e) => setEditRef(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rev-program">Program Name</Label>
                      <Input
                        id="rev-program"
                        value={editProgram}
                        onChange={(e) => setEditProgram(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rev-status">Review Status Decision</Label>
                      <Select
                        id="rev-status"
                        value={newStatus}
                        onChange={(e) => setNewStatus(e.target.value as ReviewStatus)}
                      >
                        <option value="FOR_REVIEW">For Review</option>
                        <option value="NEEDS_REVISION">Needs Revision</option>
                        <option value="REVIEWED">Reviewed</option>
                        <option value="ACCEPTED">Accepted</option>
                        <option value="ARCHIVED">Archived</option>
                      </Select>
                    </div>
                    {latestAnalysis ? (
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="rev-ai">AI Output Verification Status</Label>
                        <Select
                          id="rev-ai"
                          value={aiAction}
                          onChange={(e) => setAiAction(e.target.value as VerificationStatus)}
                        >
                          <option value="VERIFIED">Verified Accurate</option>
                          <option value="CORRECTED">Corrected by Reviewer</option>
                          <option value="REJECTED">Rejected / Unusable</option>
                        </Select>
                      </div>
                    ) : null}
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="rev-remarks">Reviewer Remarks</Label>
                      <Textarea
                        id="rev-remarks"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="Add verification notes, required revisions, or acceptance remarks..."
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-2">
                      <Button type="submit" disabled={submitReviewMutation.isPending}>
                        {submitReviewMutation.isPending ? "Recording Review..." : "Submit Review Decision"}
                      </Button>
                    </div>
                  </form>
                )}

                {((doc as unknown as { reviews?: Array<{ id: string; newStatus: string; remarks: string | null; reviewedAt: string; reviewer: { fullName: string } }> }).reviews ?? []).length > 0 ? (
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Previous Reviews
                    </h4>
                    <div className="space-y-2 text-xs">
                      {(doc as unknown as { reviews: Array<{ id: string; newStatus: string; remarks: string | null; reviewedAt: string; reviewer: { fullName: string } }> }).reviews.map((r) => (
                        <div key={r.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900">
                              {r.reviewer.fullName} · <Badge variant="navy">{r.newStatus}</Badge>
                            </span>
                            <span className="text-slate-400">{formatDateTime(r.reviewedAt)}</span>
                          </div>
                          {r.remarks ? <p className="mt-1 text-slate-600">{r.remarks}</p> : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
