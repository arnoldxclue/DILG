import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Cpu,
  Layers,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { aiApi, categoryApi, documentApi } from "@/services/endpoints";
import { formatDateTime, formatEnumLabel } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/states";

export function AiIntelligencePage() {
  const { hasRole } = useAuth();
  const canProcess = hasRole("ADMIN", "DILG_PERSONNEL");
  const canVerify = hasRole("ADMIN", "REVIEWER");
  const queryClient = useQueryClient();

  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [verifyCategoryId, setVerifyCategoryId] = useState<string>("");
  const [verifyNotes, setVerifyNotes] = useState<string>("");

  const aiHealthQuery = useQuery({
    queryKey: ["ai", "health"],
    queryFn: () => aiApi.health(),
    refetchInterval: 30000
  });

  const aiMetricsQuery = useQuery({
    queryKey: ["ai", "metrics"],
    queryFn: () => aiApi.metrics()
  });

  const docsQuery = useQuery({
    queryKey: ["documents", "ai-queue", statusFilter],
    queryFn: () =>
      documentApi.list({
        limit: 50,
        processingStatus: statusFilter || undefined
      })
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "ai"],
    queryFn: () => categoryApi.list()
  });

  useEffect(() => {
    const docs = docsQuery.data?.data ?? [];
    if (!selectedDocId && docs.length > 0) {
      setSelectedDocId(docs[0].id);
    }
  }, [docsQuery.data, selectedDocId]);

  const analysisQuery = useQuery({
    queryKey: ["ai", "analysis", selectedDocId],
    queryFn: () => aiApi.getAnalysis(selectedDocId),
    enabled: Boolean(selectedDocId)
  });

  useEffect(() => {
    const latest = analysisQuery.data?.data.latestAnalysis;
    if (latest) {
      setVerifyCategoryId(latest.verifiedCategoryId ?? latest.predictedCategoryId ?? "");
      setVerifyNotes(latest.verificationNotes ?? "");
    }
  }, [analysisQuery.data]);

  const processMutation = useMutation({
    mutationFn: ({ docId, retry }: { docId: string; retry: boolean }) =>
      retry ? aiApi.retryDocument(docId) : aiApi.processDocument(docId),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["ai", "analysis", selectedDocId] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "AI processing failed");
      void queryClient.invalidateQueries({ queryKey: ["ai", "analysis", selectedDocId] });
      void queryClient.invalidateQueries({ queryKey: ["ai", "metrics"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    }
  });

  const batchMutation = useMutation({
    mutationFn: () => aiApi.batchProcess({ onlyPendingOrFailed: true, limit: 5 }),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ["ai"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Batch AI processing failed");
    }
  });

  const verifyMutation = useMutation({
    mutationFn: ({
      analysisId,
      verificationStatus
    }: {
      analysisId: string;
      verificationStatus: "VERIFIED" | "CORRECTED" | "REJECTED";
    }) =>
      aiApi.verifyAnalysis(analysisId, {
        verificationStatus,
        verifiedCategoryId: verifyCategoryId || null,
        verificationNotes: verifyNotes.trim() || undefined,
        applyToDocumentCategory: verificationStatus !== "REJECTED"
      }),
    onSuccess: () => {
      toast.success("AI verification saved");
      void queryClient.invalidateQueries({ queryKey: ["ai", "analysis", selectedDocId] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to save verification");
    }
  });

  const aiHealth = aiHealthQuery.data?.data;
  const detail = analysisQuery.data?.data;
  const latest = detail?.latestAnalysis ?? null;
  const summaryStruct = (latest?.structuredSummaryJson ?? null) as Record<string, string> | null;
  const metadataJson = (latest?.extractedMetadataJson ?? null) as Record<string, unknown> | null;
  const evidence = (latest?.supportingEvidence ?? null) as {
    method?: string;
    matched_keywords?: string[];
    supporting_snippets?: string[];
    explanation?: string;
    top_candidates?: Array<{ label: string; score: number }>;
    page_details?: Array<{
      page_number: number;
      method: string;
      word_count: number;
      char_count: number;
      confidence: number | null;
      needs_review: boolean;
    }>;
  } | null;
  const aiMetrics = aiMetricsQuery.data?.data;

  return (
    <div className="space-y-6">
      {/* AI Service Status Banner */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5 text-xs">
          <div className="flex items-center gap-3">
            <Cpu className="h-5 w-5 text-[#0f2a4a]" />
            <div>
              <p className="font-semibold text-slate-900">
                Local Python AI & OCR Engine ({aiHealth?.reachable ? "Online" : "Offline"})
              </p>
              <p className="text-slate-500">
                {aiHealth?.reachable
                  ? `Tesseract ${aiHealth.tesseract_version ?? "N/A"} · Classifier: ${aiHealth.classifier_model} · Summarizer: ${aiHealth.summarizer_model}`
                  : aiHealth?.error ?? "Start FastAPI ai-service on port 8001 to run OCR & NLP processing."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={aiHealth?.reachable ? "success" : "danger"}>
              {aiHealth?.reachable ? "Service Reachable" : "Service Unreachable"}
            </Badge>
            {canProcess ? (
              <Button
                variant="outline"
                size="sm"
                disabled={batchMutation.isPending || !aiHealth?.reachable}
                onClick={() => batchMutation.mutate()}
              >
                <Layers className="h-3.5 w-3.5" />
                {batchMutation.isPending ? "Batch Processing..." : "Batch Process Pending"}
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => void aiHealthQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* AI Calibration & Human-Agreement Metrics */}
      {aiMetrics ? (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-700">
              <BarChart2 className="h-4 w-4 text-[#0f2a4a]" />
              AI Calibration & Human-Agreement Telemetry (Live DB)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 pt-0 text-xs sm:grid-cols-5">
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">Human Agreement</span>
              <p className="text-base font-bold text-[#0f2a4a] tabular-nums">
                {aiMetrics.humanAgreementRate !== null
                  ? `${Math.round(aiMetrics.humanAgreementRate * 100)}%`
                  : "Unverified"}
              </p>
              <span className="text-[11px] text-slate-400">
                {aiMetrics.verificationBreakdown.verified}/{aiMetrics.verificationBreakdown.reviewedTotal} verified
              </span>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">Total Analyses</span>
              <p className="text-base font-bold text-slate-900 tabular-nums">{aiMetrics.totalAnalyses}</p>
              <span className="text-[11px] text-slate-400">
                {aiMetrics.verificationBreakdown.suggested} awaiting review
              </span>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">Avg OCR Confidence</span>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {aiMetrics.avgOcrConfidence !== null ? `${Math.round(aiMetrics.avgOcrConfidence * 100)}%` : "—"}
              </p>
              <span className="text-[11px] text-slate-400">{aiMetrics.lowConfidenceCount} low-conf alerts</span>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">Avg Latency</span>
              <p className="text-base font-bold text-slate-900 tabular-nums">{aiMetrics.avgDurationMs} ms</p>
              <span className="text-[11px] text-slate-400">{aiMetrics.completedJobs}/{aiMetrics.totalJobs} jobs ok</span>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
              <span className="text-slate-500">Corrections</span>
              <p className="text-base font-bold text-amber-800 tabular-nums">
                {aiMetrics.verificationBreakdown.corrected}
              </p>
              <span className="truncate block text-[11px] text-slate-500">
                {aiMetrics.topCorrectionPairs[0]?.transition ?? "No corrections yet"}
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Document Selector + Run Actions */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 pt-5 md:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="ai-status-filter">Filter Queue by Processing Status</Label>
            <Select
              id="ai-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setSelectedDocId("");
              }}
            >
              <option value="">All Documents</option>
              <option value="PENDING">Pending</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Failed</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ai-doc-select">Target Document</Label>
            <Select
              id="ai-doc-select"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
            >
              <option value="">Select a document...</option>
              {(docsQuery.data?.data ?? []).map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.trackingNumber} — {doc.title} ({doc.processingStatus})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-end gap-2">
            {canProcess && selectedDocId ? (
              <>
                <Button
                  className="flex-1"
                  disabled={processMutation.isPending || !aiHealth?.reachable}
                  onClick={() => processMutation.mutate({ docId: selectedDocId, retry: false })}
                >
                  <Play className="h-4 w-4" />
                  {processMutation.isPending ? "Analyzing..." : "Run AI Analysis"}
                </Button>
                {detail?.jobs.length ? (
                  <Button
                    variant="outline"
                    disabled={processMutation.isPending || !aiHealth?.reachable}
                    onClick={() => processMutation.mutate({ docId: selectedDocId, retry: true })}
                    title="Retry processing"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Retry
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {!selectedDocId ? (
        <EmptyState
          title="No document selected"
          description="Upload a document in the Documents module or choose one above to run OCR, classification, metadata extraction, and summarization."
        />
      ) : analysisQuery.isLoading ? (
        <TableSkeleton rows={5} cols={3} />
      ) : analysisQuery.isError ? (
        <ErrorState
          message={(analysisQuery.error as Error)?.message ?? "Failed to load AI analysis"}
          onRetry={() => void analysisQuery.refetch()}
        />
      ) : detail ? (
        <div className="space-y-6">
          {/* Mandatory Human Verification Warning */}
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Human Verification Notice</p>
              <p className="mt-0.5">{detail.verificationNotice}</p>
            </div>
          </div>

          {!latest ? (
            <EmptyState
              title="No AI analysis executed for this document yet"
              description="Click 'Run AI Analysis' above to extract text via PyMuPDF/Tesseract OCR, classify the document, extract metadata, and generate a grounded summary."
            />
          ) : (
            <>
              {/* Classification + Verification Panel */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#0f2a4a]" />
                        AI Classification (v{latest.versionNumber})
                      </CardTitle>
                      <StatusBadge status={latest.verificationStatus} />
                    </div>
                    <CardDescription>
                      Model: <code>{latest.modelIdentifier}</code> · Duration: {latest.processingDurationMs ?? 0} ms
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 p-3">
                      <div>
                        <span className="text-slate-500">Suggested Category</span>
                        <p className="text-base font-bold text-[#0f2a4a]">
                          {latest.predictedCategoryLabel ?? "Unclassified"}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500">Confidence</span>
                        <p className="text-base font-bold text-slate-900 tabular-nums">
                          {latest.confidenceScore !== null ? `${Math.round(latest.confidenceScore * 100)}%` : "—"}
                        </p>
                      </div>
                    </div>

                    {latest.isLowConfidence ? (
                      <div className="flex items-center gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          Low confidence prediction — do not treat as confirmed without manual review.
                        </span>
                      </div>
                    ) : null}

                    {evidence ? (
                      <div className="space-y-2">
                        <p className="text-slate-700">{evidence.explanation}</p>
                        {evidence.matched_keywords?.length ? (
                          <div className="flex flex-wrap gap-1">
                            {evidence.matched_keywords.map((kw) => (
                              <Badge key={kw} variant="navy">
                                {kw}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        {evidence.supporting_snippets?.length ? (
                          <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2.5">
                            <p className="font-semibold text-slate-700">Supporting Snippets:</p>
                            {evidence.supporting_snippets.map((snip, i) => (
                              <p key={i} className="italic text-slate-600">
                                “{snip}”
                              </p>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {canVerify ? (
                      <div className="space-y-3 border-t border-slate-200 pt-3">
                        <Label htmlFor="verify-cat">Verify or Correct Category</Label>
                        <Select
                          id="verify-cat"
                          value={verifyCategoryId}
                          onChange={(e) => setVerifyCategoryId(e.target.value)}
                        >
                          <option value="">Select confirmed category...</option>
                          {(categoriesQuery.data?.data ?? []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                        <Textarea
                          placeholder="Verification notes or correction rationale..."
                          value={verifyNotes}
                          onChange={(e) => setVerifyNotes(e.target.value)}
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={verifyMutation.isPending}
                            onClick={() =>
                              verifyMutation.mutate({
                                analysisId: latest.id,
                                verificationStatus: "VERIFIED"
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify Suggestion
                          </Button>
                          <Button
                            size="sm"
                            variant="accent"
                            disabled={verifyMutation.isPending || !verifyCategoryId}
                            onClick={() =>
                              verifyMutation.mutate({
                                analysisId: latest.id,
                                verificationStatus: "CORRECTED"
                              })
                            }
                          >
                            Save Correction
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={verifyMutation.isPending}
                            onClick={() =>
                              verifyMutation.mutate({
                                analysisId: latest.id,
                                verificationStatus: "REJECTED"
                              })
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                {/* Extracted Metadata */}
                <Card>
                  <CardHeader>
                    <CardTitle>Extracted Structured Metadata</CardTitle>
                    <CardDescription>Uncertain fields remain null until verified</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {metadataJson ? (
                      <dl className="divide-y divide-slate-100 rounded border border-slate-200">
                        {Object.entries(metadataJson).map(([key, val]) => (
                          <div key={key} className="grid grid-cols-3 gap-2 px-3 py-2">
                            <dt className="font-medium text-slate-500">{formatEnumLabel(key)}</dt>
                            <dd className="col-span-2 font-medium text-slate-900">
                              {Array.isArray(val)
                                ? val.length
                                  ? val.join(", ")
                                  : "null (not found)"
                                : val
                                  ? String(val)
                                  : "null (not found)"}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-slate-500">No metadata extracted.</p>
                    )}

                    <div className="pt-2">
                      <p className="mb-1.5 font-semibold text-slate-700">
                        OCR Provenance ({latest.extractionMethod ?? "N/A"})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="neutral">Pages: {latest.pageCount ?? "—"}</Badge>
                        <Badge variant="neutral">
                          OCR Confidence:{" "}
                          {latest.ocrConfidence !== null && latest.ocrConfidence !== undefined
                            ? `${Math.round(latest.ocrConfidence * 100)}%`
                            : "—"}
                        </Badge>
                        {detail.document.isDemo ? <DemoBadge /> : null}
                      </div>

                      {evidence?.page_details?.length ? (
                        <div className="mt-3 overflow-x-auto rounded border border-slate-200">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-50 text-slate-600">
                              <tr>
                                <th className="px-2.5 py-1.5">Page</th>
                                <th className="px-2.5 py-1.5">Method</th>
                                <th className="px-2.5 py-1.5">Words</th>
                                <th className="px-2.5 py-1.5">Conf</th>
                                <th className="px-2.5 py-1.5">Check</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {evidence.page_details.map((pg) => (
                                <tr key={pg.page_number}>
                                  <td className="px-2.5 py-1.5 font-medium">#{pg.page_number}</td>
                                  <td className="px-2.5 py-1.5 font-mono">{pg.method}</td>
                                  <td className="px-2.5 py-1.5 tabular-nums">{pg.word_count}</td>
                                  <td className="px-2.5 py-1.5 tabular-nums">
                                    {pg.confidence !== null && pg.confidence !== undefined
                                      ? `${Math.round(pg.confidence * 100)}%`
                                      : "—"}
                                  </td>
                                  <td className="px-2.5 py-1.5">
                                    <Badge variant={pg.needs_review ? "warning" : "success"}>
                                      {pg.needs_review ? "Needs Review" : "Clear"}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Structured Summary & OCR Extracted Text */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>AI-Assisted Document Summary</CardTitle>
                    <CardDescription>
                      Grounded strictly to extracted text; missing items marked &ldquo;Not found in document.&rdquo;
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    {summaryStruct ? (
                      <dl className="space-y-2.5">
                        {[
                          ["Main Subject", summaryStruct.main_subject],
                          ["Important Activities", summaryStruct.important_activities],
                          ["Reporting Period", summaryStruct.reporting_period],
                          ["Relevant Dates", summaryStruct.relevant_dates],
                          ["Identified Programs", summaryStruct.identified_programs],
                          ["Key Information", summaryStruct.key_information],
                          ["Important Observations", summaryStruct.important_observations]
                        ].map(([label, value]) => (
                          <div key={label} className="rounded border border-slate-100 bg-slate-50 p-2.5">
                            <dt className="font-semibold text-[#0f2a4a]">{label}</dt>
                            <dd className="mt-0.5 text-slate-700">{value || "Not found in document."}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-slate-700">{latest.summaryText ?? "No summary available."}</p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Extracted Text (OCR / Embedded)</CardTitle>
                    <CardDescription>Cleaned text stored securely in PostgreSQL</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                      {latest.extractedText || "No readable text extracted."}
                    </pre>

                    <div>
                      <h4 className="mb-1.5 text-xs font-semibold text-slate-700">
                        Processing Job Attempts ({detail.jobs.length})
                      </h4>
                      <div className="space-y-1.5 text-xs">
                        {detail.jobs.map((j) => (
                          <div
                            key={j.id}
                            className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5"
                          >
                            <span>
                              Attempt #{j.attemptNumber} · <StatusBadge status={j.status} />{" "}
                              {j.durationMs ? `(${j.durationMs} ms)` : ""}
                            </span>
                            <span className="text-slate-400">{formatDateTime(j.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
