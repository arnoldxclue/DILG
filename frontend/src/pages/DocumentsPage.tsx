import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Download, Edit, Eye, FileCheck2, FilePlus2, FileText, History, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { ApiClientError } from "@/services/apiClient";
import { categoryApi, complianceApi, documentApi, lguApi } from "@/services/endpoints";
import { DocumentRecord } from "@/types/api";
import { formatDate, formatDateTime, formatEnumLabel, formatFileSize } from "@/utils/formatters";
import { Badge, DemoBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, PaginationControls, TableSkeleton } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function DocumentsPage() {
  const { hasRole } = useAuth();
  const canUploadOrEdit = hasRole("ADMIN", "DILG_PERSONNEL");
  const canDownload = hasRole("ADMIN", "DILG_PERSONNEL", "REVIEWER");
  const isAdmin = hasRole("ADMIN");
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [searchMode, setSearchMode] = useState<"metadata" | "fts">(
    searchParams.get("mode") === "fts" ? "fts" : "metadata"
  );
  const [lguId, setLguId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [processingStatus, setProcessingStatus] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);

  // Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState<DocumentRecord | null>(null);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionFile, setRevisionFile] = useState<File | null>(null);
  const [revisionSummary, setRevisionSummary] = useState("Uploaded revised submission file");
  const [integrityResult, setIntegrityResult] = useState<{
    verified: boolean;
    expectedSha256: string;
    actualSha256: string;
    checkedAt: string;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>("");
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Upload form
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadLguId, setUploadLguId] = useState("");
  const [uploadReqAssignmentId, setUploadReqAssignmentId] = useState("");
  const [uploadCategoryId, setUploadCategoryId] = useState("");
  const [uploadPeriod, setUploadPeriod] = useState("");
  const [uploadRef, setUploadRef] = useState("");
  const [uploadProgram, setUploadProgram] = useState("");
  const [uploadDesc, setUploadDesc] = useState("");
  const [uploadDemo, setUploadDemo] = useState(true);

  // Edit form
  const [editTitle, setEditTitle] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editPeriod, setEditPeriod] = useState("");
  const [editRef, setEditRef] = useState("");
  const [editProgram, setEditProgram] = useState("");
  const [editSummary, setEditSummary] = useState("Metadata updated by personnel");

  useEffect(() => {
    const paramSearch = searchParams.get("search");
    const paramMode = searchParams.get("mode");
    if (paramSearch !== null && paramSearch !== search) {
      setSearch(paramSearch);
    }
    if (paramMode === "fts" && searchMode !== "fts") {
      setSearchMode("fts");
    }
  }, [searchParams, search, searchMode]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const lgusQuery = useQuery({
    queryKey: ["lgus", "dropdown"],
    queryFn: () => lguApi.list({ limit: 100 })
  });

  const categoriesQuery = useQuery({
    queryKey: ["categories", "dropdown"],
    queryFn: () => categoryApi.list()
  });

  const lguAssignmentsQuery = useQuery({
    queryKey: ["submissions", "upload-options", uploadLguId],
    queryFn: () => complianceApi.listSubmissions({ lguId: uploadLguId, limit: 50 }),
    enabled: Boolean(uploadLguId && uploadOpen)
  });

  const docsQuery = useQuery({
    queryKey: [
      "documents",
      { page, search, lguId, categoryId, processingStatus, reviewStatus, dateFrom, dateTo, includeArchived }
    ],
    queryFn: () =>
      documentApi.list({
        page,
        limit: 15,
        search: search || undefined,
        lguId: lguId || undefined,
        categoryId: categoryId || undefined,
        processingStatus: processingStatus || undefined,
        reviewStatus: reviewStatus || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        includeArchived: includeArchived ? "true" : undefined
      }),
    enabled: searchMode === "metadata"
  });

  const ftsQuery = useQuery({
    queryKey: ["documents", "fts", { search, lguId, categoryId }],
    queryFn: () =>
      documentApi.searchContent({
        q: search.trim(),
        lguId: lguId || undefined,
        categoryId: categoryId || undefined,
        limit: 25
      }),
    enabled: searchMode === "fts" && search.trim().length >= 2
  });

  const detailQuery = useQuery({
    queryKey: ["documents", "detail", selectedDocId],
    queryFn: () => documentApi.get(selectedDocId!),
    enabled: Boolean(selectedDocId)
  });

  const historyQuery = useQuery({
    queryKey: ["documents", "history", selectedDocId],
    queryFn: () => documentApi.history(selectedDocId!),
    enabled: Boolean(selectedDocId)
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!uploadFile) throw new Error("Please select a document file to upload");
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("title", uploadTitle.trim());
      fd.append("lguId", uploadLguId);
      if (uploadReqAssignmentId) fd.append("lguRequirementId", uploadReqAssignmentId);
      if (uploadCategoryId) fd.append("categoryId", uploadCategoryId);
      if (uploadPeriod) fd.append("reportingPeriod", uploadPeriod.trim());
      if (uploadRef) fd.append("referenceNumber", uploadRef.trim());
      if (uploadProgram) fd.append("programName", uploadProgram.trim());
      if (uploadDesc) fd.append("description", uploadDesc.trim());
      fd.append("isDemo", String(uploadDemo));
      return documentApi.upload(fd);
    },
    onSuccess: (res) => {
      const extra = res.data as DocumentRecord & { isDuplicateChecksum?: boolean };
      if (extra.isDuplicateChecksum) {
        toast.warning(`Uploaded ${res.data.trackingNumber} — identical SHA-256 file already exists in registry.`);
      } else {
        toast.success(`Uploaded ${res.data.trackingNumber}`);
      }
      setUploadOpen(false);
      setUploadFile(null);
      setUploadTitle("");
      setUploadReqAssignmentId("");
      setUploadDesc("");
      setUploadRef("");
      setUploadProgram("");
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError || err instanceof Error ? err.message : "Upload failed");
    }
  });

  const editMutation = useMutation({
    mutationFn: () =>
      documentApi.update(editingDoc!.id, {
        title: editTitle.trim(),
        categoryId: editCategoryId || null,
        reportingPeriod: editPeriod || null,
        referenceNumber: editRef || null,
        programName: editProgram || null,
        changeSummary: editSummary.trim() || "Metadata updated"
      }),
    onSuccess: () => {
      toast.success("Document metadata updated");
      setEditingDoc(null);
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to update document");
    }
  });

  const archiveDeleteMutation = useMutation({
    mutationFn: ({ id, mode }: { id: string; mode: "archive" | "delete" }) =>
      documentApi.archiveOrDelete(id, mode),
    onSuccess: (_res, vars) => {
      toast.success(vars.mode === "archive" ? "Document archived" : "Document removed");
      setSelectedDocId(null);
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Action failed");
    }
  });

  const revisionMutation = useMutation({
    mutationFn: async () => {
      if (!revisionFile || !selectedDocId) throw new Error("Select a revised file first");
      const fd = new FormData();
      fd.append("file", revisionFile);
      fd.append("changeSummary", revisionSummary.trim() || "Uploaded revised file");
      return documentApi.uploadVersion(selectedDocId, fd);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setRevisionOpen(false);
      setRevisionFile(null);
      setIntegrityResult(null);
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      if (detailQuery.data?.data) {
        void loadPreview(detailQuery.data.data);
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError || err instanceof Error ? err.message : "Revision upload failed");
    }
  });

  const handleVerifyIntegrity = async (docId: string) => {
    try {
      const res = await documentApi.verifyIntegrity(docId);
      setIntegrityResult(res.data);
      if (res.data.verified) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Integrity verification failed");
    }
  };

  const handleDownloadVersion = async (docId: string, versionNumber: number) => {
    try {
      const { blob, filename } = await documentApi.downloadVersion(docId, versionNumber);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename ?? `document-v${versionNumber}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Version download failed");
    }
  };

  const renderHighlightedSnippet = (snippet: string | null) => {
    if (!snippet) return null;
    const parts = snippet.split(/(<<.*?>>)/g);
    return (
      <p className="mt-1 text-xs text-slate-600">
        {parts.map((part, idx) =>
          part.startsWith("<<") && part.endsWith(">>") ? (
            <mark key={idx} className="rounded bg-amber-200 px-0.5 font-semibold text-slate-950">
              {part.slice(2, -2)}
            </mark>
          ) : (
            <span key={idx}>{part}</span>
          )
        )}
      </p>
    );
  };

  const loadPreview = async (doc: DocumentRecord) => {
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    if (!canDownload) {
      setPreviewError("Raw document preview and downloads are disabled for the Viewer role.");
      return;
    }
    try {
      const { blob, contentType } = await documentApi.downloadFile(doc.id, true);
      const url = URL.createObjectURL(blob);
      setPreviewMime(contentType);
      setPreviewUrl(url);
    } catch (err) {
      setPreviewError(err instanceof ApiClientError ? err.message : "Unable to load preview");
    }
  };

  const handleDownload = async (doc: DocumentRecord) => {
    try {
      const { blob, filename } = await documentApi.downloadFile(doc.id, false);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename ?? doc.originalFileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Download failed");
    }
  };

  const openDetailModal = (doc: { id: string }) => {
    setIntegrityResult(null);
    setSelectedDocId(doc.id);
    void loadPreview(doc as DocumentRecord);
  };

  const openEditModal = (doc: DocumentRecord) => {
    setEditingDoc(doc);
    setEditTitle(doc.title);
    setEditCategoryId(doc.categoryId ?? "");
    setEditPeriod(doc.reportingPeriod ?? "");
    setEditRef(doc.referenceNumber ?? "");
    setEditProgram(doc.programName ?? "");
    setEditSummary("Metadata updated");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Centralized LGU document repository with protected private storage and version history.
        </p>
        {canUploadOrEdit ? (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" />
            Upload Document
          </Button>
        ) : null}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={searchMode === "metadata" ? "default" : "outline"}
              onClick={() => setSearchMode("metadata")}
            >
              Standard Filter & Search
            </Button>
            <Button
              size="sm"
              variant={searchMode === "fts" ? "default" : "outline"}
              onClick={() => setSearchMode("fts")}
            >
              Search Inside OCR Text (PostgreSQL FTS)
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8"
              placeholder={
                searchMode === "fts"
                  ? "Search words inside OCR/PDF text (2+ chars)..."
                  : "Search tracking #, title, program..."
              }
              value={search}
              onChange={(e) => {
                const v = e.target.value;
                setSearch(v);
                setPage(1);
                if (!v) setSearchParams({});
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
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {(categoriesQuery.data?.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select
            value={processingStatus}
            onChange={(e) => {
              setProcessingStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All AI Processing States</option>
            <option value="PENDING">Pending</option>
            <option value="QUEUED">Queued</option>
            <option value="PROCESSING">Processing</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
          </Select>
          <Select
            value={reviewStatus}
            onChange={(e) => {
              setReviewStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Review States</option>
            <option value="FOR_REVIEW">For Review</option>
            <option value="NEEDS_REVISION">Needs Revision</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Date from"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Date to"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => {
                setIncludeArchived(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300"
            />
            Include Archived
          </label>
          </div>
        </CardContent>
      </Card>

      {/* Documents Table / Full-Text Search Results */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#0f2a4a]" />
            {searchMode === "fts" ? "OCR Full-Text Search Results" : "Document Registry"}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {searchMode === "fts" ? (
            search.trim().length < 2 ? (
              <div className="p-5">
                <EmptyState
                  title="Enter at least 2 characters"
                  description="Type keywords to rank matches across OCR-extracted document text and titles."
                />
              </div>
            ) : ftsQuery.isLoading ? (
              <TableSkeleton rows={4} cols={4} />
            ) : ftsQuery.isError ? (
              <div className="p-5">
                <ErrorState
                  message={(ftsQuery.error as Error)?.message ?? "Full-text search failed"}
                  onRetry={() => void ftsQuery.refetch()}
                />
              </div>
            ) : !ftsQuery.data?.data.length ? (
              <div className="p-5">
                <EmptyState
                  title="No OCR text matches found"
                  description="Ensure documents have been analyzed in AI Intelligence so extracted text is indexed."
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {ftsQuery.data.data.map((hit) => (
                  <div key={hit.id} className="flex items-start justify-between gap-4 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0f2a4a]">
                          {hit.tracking_number}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">{hit.title}</span>
                        {hit.is_demo ? <DemoBadge /> : null}
                        <StatusBadge status={hit.review_status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {hit.lgu_name} · {hit.category_name ?? "Uncategorized"} · Rank{" "}
                        {Number(hit.rank).toFixed(3)}
                      </p>
                      {renderHighlightedSnippet(hit.snippet)}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openDetailModal({ id: hit.id })}>
                      <Eye className="h-3.5 w-3.5" />
                      Inspect
                    </Button>
                  </div>
                ))}
              </div>
            )
          ) : docsQuery.isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : docsQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={(docsQuery.error as Error)?.message ?? "Failed to load documents"}
                onRetry={() => void docsQuery.refetch()}
              />
            </div>
          ) : !docsQuery.data?.data.length ? (
            <div className="p-5">
              <EmptyState
                title="No documents found"
                description="Upload an anonymized sample PDF, DOCX, JPG, or PNG document to begin."
                action={
                  canUploadOrEdit ? (
                    <Button size="sm" onClick={() => setUploadOpen(true)}>
                      <Upload className="h-3.5 w-3.5" />
                      Upload First Document
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tracking #</TableHead>
                    <TableHead>Document & LGU</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Processing</TableHead>
                    <TableHead>Review</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docsQuery.data.data.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-mono text-xs font-semibold text-[#0f2a4a]">
                        {doc.trackingNumber}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{doc.title}</span>
                          {doc.isDemo ? <DemoBadge /> : null}
                        </div>
                        <p className="text-xs text-slate-500">
                          {doc.lgu.name} · {formatFileSize(doc.fileSizeBytes)} ({doc.fileExtension.toUpperCase()})
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        {doc.category?.name ?? <span className="italic text-slate-400">Unassigned</span>}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{formatDate(doc.submittedAt)}</TableCell>
                      <TableCell>
                        <StatusBadge status={doc.processingStatus} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={doc.reviewStatus} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => openDetailModal(doc)}>
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Button>
                          {canDownload ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleDownload(doc)}
                              title="Download protected file"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                          {canUploadOrEdit ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(doc)}
                              title="Edit metadata"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationControls meta={docsQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Upload Document Modal */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Document</DialogTitle>
            <DialogDescription>
              Supported formats: PDF, DOCX, JPG, JPEG, PNG (max 25 MB). Use anonymized or sample documents during testing.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              uploadMutation.mutate();
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="doc-file">File (PDF, DOCX, JPG, PNG)</Label>
              <Input
                id="doc-file"
                type="file"
                required
                accept=".pdf,.docx,.jpg,.jpeg,.png"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="doc-title">Document Title</Label>
              <Input
                id="doc-title"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g., [DEMO] Q4 Accomplishment Report"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-lgu">Submitting LGU</Label>
              <Select
                id="doc-lgu"
                required
                value={uploadLguId}
                onChange={(e) => {
                  setUploadLguId(e.target.value);
                  setUploadReqAssignmentId("");
                }}
              >
                <option value="">Select LGU...</option>
                {(lgusQuery.data?.data ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-req">Link Requirement (Optional)</Label>
              <Select
                id="doc-req"
                value={uploadReqAssignmentId}
                disabled={!uploadLguId}
                onChange={(e) => setUploadReqAssignmentId(e.target.value)}
              >
                <option value="">None / General Document</option>
                {(lguAssignmentsQuery.data?.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.requirement.code} — {a.requirement.title} ({a.currentStatus})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-cat">Document Category (Optional)</Label>
              <Select
                id="doc-cat"
                value={uploadCategoryId}
                onChange={(e) => setUploadCategoryId(e.target.value)}
              >
                <option value="">Assign later / AI suggest</option>
                {(categoriesQuery.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-period">Reporting Period</Label>
              <Input
                id="doc-period"
                value={uploadPeriod}
                onChange={(e) => setUploadPeriod(e.target.value)}
                placeholder="e.g., Q4 2026"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-ref">Reference Number</Label>
              <Input
                id="doc-ref"
                value={uploadRef}
                onChange={(e) => setUploadRef(e.target.value)}
                placeholder="e.g., RES-2026-041"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="doc-program">Program / Project Name</Label>
              <Input
                id="doc-program"
                value={uploadProgram}
                onChange={(e) => setUploadProgram(e.target.value)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="doc-desc">Remarks / Description</Label>
              <Textarea
                id="doc-desc"
                value={uploadDesc}
                onChange={(e) => setUploadDesc(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={uploadDemo}
                onChange={(e) => setUploadDemo(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Label this upload as a [DEMO] / anonymized test document
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={uploadMutation.isPending}>
                {uploadMutation.isPending ? "Uploading..." : "Upload Securely"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Metadata Modal */}
      <Dialog open={Boolean(editingDoc)} onOpenChange={(o) => !o && setEditingDoc(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Document Metadata</DialogTitle>
            <DialogDescription>
              Updates increment the document version history and record an audit log entry.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <Label htmlFor="edit-title">Document Title</Label>
              <Input
                id="edit-title"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-cat">Category</Label>
                <Select
                  id="edit-cat"
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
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
                <Label htmlFor="edit-period">Reporting Period</Label>
                <Input
                  id="edit-period"
                  value={editPeriod}
                  onChange={(e) => setEditPeriod(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-ref">Reference Number</Label>
                <Input id="edit-ref" value={editRef} onChange={(e) => setEditRef(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-prog">Program Name</Label>
                <Input
                  id="edit-prog"
                  value={editProgram}
                  onChange={(e) => setEditProgram(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-summary">Version Change Summary</Label>
              <Input
                id="edit-summary"
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingDoc(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editMutation.isPending}>
                {editMutation.isPending ? "Saving..." : "Save Metadata"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inspect / Preview / History Modal */}
      <Dialog
        open={Boolean(selectedDocId)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedDocId(null);
            if (previewUrl) {
              URL.revokeObjectURL(previewUrl);
              setPreviewUrl(null);
            }
          }
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="font-mono text-[#0f2a4a]">
                {detailQuery.data?.data.trackingNumber ?? "Document Details"}
              </span>
              {detailQuery.data?.data.isDemo ? <DemoBadge /> : null}
            </DialogTitle>
            <DialogDescription>{detailQuery.data?.data.title}</DialogDescription>
          </DialogHeader>

          {detailQuery.isLoading ? (
            <TableSkeleton rows={4} cols={2} />
          ) : detailQuery.data?.data ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">LGU:</span>
                  <p className="font-semibold text-slate-900">{detailQuery.data.data.lgu.name}</p>
                </div>
                <div>
                  <span className="text-slate-500">Category:</span>
                  <p className="font-semibold text-slate-900">
                    {detailQuery.data.data.category?.name ?? "Unassigned"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Version:</span>
                  <p className="font-semibold text-slate-900">v{detailQuery.data.data.currentVersion}</p>
                </div>
                <div>
                  <span className="text-slate-500">Checksum (SHA-256):</span>
                  <p className="truncate font-mono text-[11px] text-slate-700">
                    {detailQuery.data.data.fileChecksumSha256}
                  </p>
                </div>
              </div>

              {/* Preview Box */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Document Preview & Integrity</span>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleVerifyIntegrity(detailQuery.data.data.id)}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      Verify Integrity
                    </Button>
                    {canUploadOrEdit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRevisionOpen(true)}
                      >
                        <FilePlus2 className="h-3.5 w-3.5" />
                        Upload Revision
                      </Button>
                    ) : null}
                    {canDownload ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownload(detailQuery.data.data)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Current
                      </Button>
                    ) : null}
                    {canUploadOrEdit && !detailQuery.data.data.isArchived ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          archiveDeleteMutation.mutate({
                            id: detailQuery.data.data.id,
                            mode: "archive"
                          })
                        }
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </Button>
                    ) : null}
                    {isAdmin ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() =>
                          archiveDeleteMutation.mutate({
                            id: detailQuery.data.data.id,
                            mode: "delete"
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </div>

                {integrityResult ? (
                  <div
                    className={`mb-3 rounded border px-3 py-2 text-xs ${
                      integrityResult.verified
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-red-200 bg-red-50 text-red-900"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <strong>
                        {integrityResult.verified ? "SHA-256 Integrity Verified" : "Integrity Mismatch Detected"}
                      </strong>
                      <Badge variant={integrityResult.verified ? "success" : "danger"}>
                        {integrityResult.verified ? "MATCH" : "MISMATCH"}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-[11px] break-all">
                      Disk SHA-256: {integrityResult.actualSha256}
                    </p>
                  </div>
                ) : null}

                {previewError ? (
                  <p className="py-8 text-center text-xs text-slate-500">{previewError}</p>
                ) : !previewUrl ? (
                  <p className="py-8 text-center text-xs text-slate-500">Loading authenticated preview...</p>
                ) : previewMime === "application/pdf" ? (
                  <iframe
                    src={previewUrl}
                    title="PDF Document Preview"
                    className="h-80 w-full rounded border border-slate-200 bg-white"
                  />
                ) : previewMime.startsWith("image/") ? (
                  <img
                    src={previewUrl}
                    alt={detailQuery.data.data.title}
                    className="mx-auto max-h-80 rounded border border-slate-200 object-contain"
                  />
                ) : (
                  <p className="py-6 text-center text-xs text-slate-600">
                    Inline browser preview is unavailable for DOCX files. Use Download Original to inspect locally.
                  </p>
                )}
              </div>

              {/* Version & Audit Timeline */}
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <History className="h-3.5 w-3.5" />
                  Document Version & Activity History
                </h4>
                {historyQuery.isLoading ? (
                  <TableSkeleton rows={3} cols={2} />
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto rounded-md border border-slate-200 p-3 text-xs">
                    {(historyQuery.data?.data.versions ?? []).map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                        <div>
                          <span className="font-semibold text-[#0f2a4a]">v{v.versionNumber}</span> ·{" "}
                          <span>{v.changeSummary}</span>{" "}
                          <span className="text-slate-500">
                            ({v.originalFileName}) by {v.changedBy.fullName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">{formatDateTime(v.createdAt)}</span>
                          {canDownload ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void handleDownloadVersion(detailQuery.data!.data.id, v.versionNumber)
                              }
                            >
                              <Download className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                    {(historyQuery.data?.data.auditLogs ?? []).map((log) => (
                      <div key={log.id} className="flex items-center justify-between text-slate-600">
                        <span>
                          {formatEnumLabel(log.action)} — {log.user?.fullName ?? "System"}
                        </span>
                        <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Upload File Revision Modal */}
      <Dialog open={revisionOpen} onOpenChange={setRevisionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Revised Document File</DialogTitle>
            <DialogDescription>
              Stores the new file as the next version while preserving previous versions for audit download.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              revisionMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1">
              <Label htmlFor="rev-file">Revised File (PDF, DOCX, JPG, PNG)</Label>
              <Input
                id="rev-file"
                type="file"
                required
                accept=".pdf,.docx,.jpg,.jpeg,.png"
                onChange={(e) => setRevisionFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rev-sum">Revision Summary</Label>
              <Input
                id="rev-sum"
                required
                value={revisionSummary}
                onChange={(e) => setRevisionSummary(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRevisionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={revisionMutation.isPending}>
                {revisionMutation.isPending ? "Uploading..." : "Upload Revision"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
