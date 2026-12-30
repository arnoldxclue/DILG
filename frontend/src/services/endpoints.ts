import {
  AiAnalysisSummary,
  ApiSuccessResponse,
  AuditLogItem,
  DashboardSummary,
  DocumentCategory,
  DocumentRecord,
  DocumentStatistics,
  LguRecord,
  NotificationItem,
  RoleInfo,
  ReviewStatus,
  SubmissionStatistics,
  SubmissionStatus,
  UserProfile,
  VerificationStatus
} from "@/types/api";
import { apiFetch, apiFetchBlob, buildQueryString } from "./apiClient";

export const authApi = {
  login: (identifier: string, password: string) =>
    apiFetch<ApiSuccessResponse<{ token: string; user: UserProfile }>>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password })
    }),
  logout: () =>
    apiFetch<ApiSuccessResponse<null>>("/auth/logout", {
      method: "POST"
    }),
  me: () => apiFetch<ApiSuccessResponse<UserProfile>>("/auth/me"),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<ApiSuccessResponse<{ token: string }>>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    }),
  updateProfile: (fullName: string, positionTitle?: string | null) =>
    apiFetch<ApiSuccessResponse<UserProfile>>("/auth/profile", {
      method: "PUT",
      body: JSON.stringify({ fullName, positionTitle })
    })
};

export const dashboardApi = {
  summary: (params: Record<string, string | undefined>) =>
    apiFetch<ApiSuccessResponse<DashboardSummary>>(`/dashboard/summary${buildQueryString(params)}`),
  documentStats: (params: Record<string, string | undefined>) =>
    apiFetch<ApiSuccessResponse<DocumentStatistics>>(`/dashboard/document-statistics${buildQueryString(params)}`),
  submissionStats: (params: Record<string, string | undefined>) =>
    apiFetch<ApiSuccessResponse<SubmissionStatistics>>(`/dashboard/submission-statistics${buildQueryString(params)}`)
};

export const lguApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<LguRecord[]>>(`/lgus${buildQueryString(params)}`),
  get: (id: string) =>
    apiFetch<
      ApiSuccessResponse<
        LguRecord & {
          documents: DocumentRecord[];
          lguRequirements: Array<{
            id: string;
            currentStatus: string;
            customDueDate: string | null;
            requirement: {
              id: string;
              code: string;
              title: string;
              dueDate: string;
              frequency: string;
              category: { id: string; name: string } | null;
            };
            submissions: Array<{
              id: string;
              status: string;
              submittedAt: string;
              document: { id: string; trackingNumber: string; title: string } | null;
            }>;
          }>;
        }
      >
    >(`/lgus/${id}`),
  create: (payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<LguRecord>>("/lgus", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<LguRecord>>(`/lgus/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  archive: (id: string) =>
    apiFetch<ApiSuccessResponse<null>>(`/lgus/${id}`, {
      method: "DELETE"
    })
};

export const categoryApi = {
  list: (includeInactive = false) =>
    apiFetch<ApiSuccessResponse<DocumentCategory[]>>(
      `/categories${buildQueryString({ includeInactive: includeInactive ? "true" : undefined })}`
    ),
  create: (payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<DocumentCategory>>("/categories", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<DocumentCategory>>(`/categories/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  remove: (id: string) =>
    apiFetch<ApiSuccessResponse<DocumentCategory | null>>(`/categories/${id}`, {
      method: "DELETE"
    })
};

export const documentApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<DocumentRecord[]>>(`/documents${buildQueryString(params)}`),
  get: (id: string) => apiFetch<ApiSuccessResponse<DocumentRecord>>(`/documents/${id}`),
  upload: (formData: FormData) =>
    apiFetch<ApiSuccessResponse<DocumentRecord>>("/documents/upload", {
      method: "POST",
      body: formData
    }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<DocumentRecord>>(`/documents/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  archiveOrDelete: (id: string, mode: "archive" | "delete" = "archive") =>
    apiFetch<ApiSuccessResponse<null>>(`/documents/${id}?mode=${mode}`, {
      method: "DELETE"
    }),
  history: (id: string) =>
    apiFetch<
      ApiSuccessResponse<{
        document: { id: string; trackingNumber: string; title: string };
        versions: Array<{
          id: string;
          versionNumber: number;
          title: string;
          originalFileName: string;
          changeSummary: string;
          createdAt: string;
          changedBy: { fullName: string };
        }>;
        aiJobs: Array<{
          id: string;
          attemptNumber: number;
          status: string;
          ocrStatus: string | null;
          durationMs: number | null;
          errorMessage: string | null;
          createdAt: string;
        }>;
        reviews: Array<{
          id: string;
          previousStatus: string;
          newStatus: string;
          remarks: string | null;
          reviewedAt: string;
          reviewer: { fullName: string };
        }>;
        auditLogs: Array<{
          id: string;
          action: string;
          createdAt: string;
          user: { fullName: string } | null;
        }>;
      }>
    >(`/documents/${id}/history`),
  downloadFile: (id: string, inline = false) =>
    apiFetchBlob(`/documents/${id}/download${inline ? "?inline=1" : ""}`),
  searchContent: (params: Record<string, string | number | undefined>) =>
    apiFetch<
      ApiSuccessResponse<
        Array<{
          id: string;
          tracking_number: string;
          title: string;
          lgu_id: string;
          lgu_name: string;
          category_name: string | null;
          processing_status: string;
          review_status: string;
          is_demo: boolean;
          submitted_at: string;
          rank: number;
          snippet: string | null;
        }>
      >
    >(`/documents/search/content${buildQueryString(params)}`),
  uploadVersion: (id: string, formData: FormData) =>
    apiFetch<ApiSuccessResponse<DocumentRecord>>(`/documents/${id}/versions`, {
      method: "POST",
      body: formData
    }),
  downloadVersion: (id: string, versionNumber: number) =>
    apiFetchBlob(`/documents/${id}/versions/${versionNumber}/download`),
  verifyIntegrity: (id: string) =>
    apiFetch<
      ApiSuccessResponse<{
        documentId: string;
        trackingNumber: string;
        verified: boolean;
        expectedSha256: string;
        actualSha256: string;
        expectedBytes: number;
        actualBytes: number;
        checkedAt: string;
      }>
    >(`/documents/${id}/verify-integrity`)
};

export const notificationApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<NotificationItem[]>>(`/notifications${buildQueryString(params)}`),
  markRead: (id: string) =>
    apiFetch<ApiSuccessResponse<NotificationItem>>(`/notifications/${id}/read`, { method: "PUT" }),
  markAllRead: () =>
    apiFetch<ApiSuccessResponse<{ updatedCount: number }>>("/notifications/read-all", { method: "PUT" })
};

export const userApi = {
  roles: () => apiFetch<ApiSuccessResponse<RoleInfo[]>>("/users/roles"),
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<UserProfile[]>>(`/users${buildQueryString(params)}`),
  create: (payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<UserProfile>>("/users", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<UserProfile>>(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  updateStatus: (id: string, isActive: boolean) =>
    apiFetch<ApiSuccessResponse<UserProfile>>(`/users/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ isActive })
    }),
  unlock: (id: string) =>
    apiFetch<ApiSuccessResponse<UserProfile>>(`/users/${id}/unlock`, {
      method: "POST"
    })
};

export const auditApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<AuditLogItem[]>>(`/audit-logs${buildQueryString(params)}`)
};

export const settingsApi = {
  get: () => apiFetch<ApiSuccessResponse<Record<string, unknown>>>("/settings"),
  update: (payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<Record<string, unknown>>>("/settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    })
};

export const aiApi = {
  health: () =>
    apiFetch<
      ApiSuccessResponse<{
        reachable: boolean;
        status: string;
        tesseract_available?: boolean;
        tesseract_version?: string | null;
        transformers_available?: boolean;
        transformers_enabled?: boolean;
        classifier_model?: string;
        summarizer_model?: string;
        error?: string;
      }>
    >("/ai/health"),
  processDocument: (documentId: string) =>
    apiFetch<ApiSuccessResponse<{ analysis: AiAnalysisSummary; warnings: string[] }>>(
      `/ai/documents/${documentId}/process`,
      { method: "POST" }
    ),
  retryDocument: (documentId: string) =>
    apiFetch<ApiSuccessResponse<{ analysis: AiAnalysisSummary; warnings: string[] }>>(
      `/ai/documents/${documentId}/retry`,
      { method: "POST" }
    ),
  getAnalysis: (documentId: string) =>
    apiFetch<
      ApiSuccessResponse<{
        document: {
          id: string;
          trackingNumber: string;
          title: string;
          processingStatus: string;
          reviewStatus: string;
          isDemo: boolean;
          lgu: { id: string; name: string };
          category: { id: string; name: string } | null;
        };
        latestAnalysis: AiAnalysisSummary | null;
        analyses: AiAnalysisSummary[];
        jobs: Array<{
          id: string;
          attemptNumber: number;
          status: string;
          ocrStatus: string | null;
          durationMs: number | null;
          errorMessage: string | null;
          createdAt: string;
        }>;
        verificationNotice: string;
      }>
    >(`/ai/documents/${documentId}/analysis`),
  verifyAnalysis: (
    analysisId: string,
    payload: {
      verificationStatus: "VERIFIED" | "CORRECTED" | "REJECTED";
      verifiedCategoryId?: string | null;
      verificationNotes?: string;
      applyToDocumentCategory?: boolean;
    }
  ) =>
    apiFetch<ApiSuccessResponse<AiAnalysisSummary>>(`/ai/analyses/${analysisId}/verify`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  batchProcess: (payload?: { documentIds?: string[]; onlyPendingOrFailed?: boolean; limit?: number }) =>
    apiFetch<
      ApiSuccessResponse<{
        processedCount: number;
        succeededCount: number;
        failedCount: number;
        results: Array<{
          documentId: string;
          status: string;
          predictedCategory?: string | null;
          confidenceScore?: number | null;
          error?: string;
        }>;
      }>
    >("/ai/batch/process", {
      method: "POST",
      body: JSON.stringify(payload ?? {})
    }),
  metrics: () =>
    apiFetch<
      ApiSuccessResponse<{
        totalAnalyses: number;
        totalJobs: number;
        completedJobs: number;
        failedJobs: number;
        verificationBreakdown: {
          suggested: number;
          verified: number;
          corrected: number;
          rejected: number;
          reviewedTotal: number;
        };
        humanAgreementRate: number | null;
        lowConfidenceCount: number;
        avgConfidenceScore: number | null;
        avgOcrConfidence: number | null;
        avgDurationMs: number;
        extractionMethodBreakdown: Array<{ method: string; count: number }>;
        topCorrectionPairs: Array<{ transition: string; count: number }>;
      }>
    >("/ai/metrics")
};

export const complianceApi = {
  listRequirements: (params: Record<string, string | number | undefined>) =>
    apiFetch<
      ApiSuccessResponse<
        Array<{
          id: string;
          code: string;
          title: string;
          description: string | null;
          frequency: string;
          reportingPeriod: string | null;
          dueDate: string;
          isActive: boolean;
          isDemo: boolean;
          category: { id: string; code: string; name: string } | null;
          stats: {
            totalAssigned: number;
            submittedCount: number;
            missingCount: number;
            acceptedCount: number;
          };
        }>
      >
    >(`/requirements${buildQueryString(params)}`),
  createRequirement: (payload: Record<string, unknown>) =>
    apiFetch<ApiSuccessResponse<unknown>>("/requirements", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  deleteRequirement: (id: string) =>
    apiFetch<ApiSuccessResponse<null>>(`/requirements/${id}`, { method: "DELETE" }),
  listSubmissions: (params: Record<string, string | number | undefined>) =>
    apiFetch<
      ApiSuccessResponse<
        Array<{
          id: string;
          lguId: string;
          requirementId: string;
          currentStatus: SubmissionStatus;
          effectiveDueDate: string;
          daysRemaining: number;
          isOverdue: boolean;
          isDueSoon: boolean;
          lgu: { id: string; lguCode: string; name: string; isDemo: boolean };
          requirement: {
            id: string;
            code: string;
            title: string;
            dueDate: string;
            isDemo: boolean;
          };
          latestSubmission: {
            id: string;
            status: SubmissionStatus;
            submittedAt: string;
            document: { id: string; trackingNumber: string; title: string } | null;
          } | null;
        }>
      >
    >(`/submissions${buildQueryString(params)}`),
  createSubmission: (payload: {
    lguRequirementId: string;
    documentId?: string | null;
    status: SubmissionStatus;
    remarks?: string;
  }) =>
    apiFetch<ApiSuccessResponse<unknown>>("/submissions", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  getMatrix: (isDemo?: string) =>
    apiFetch<
      ApiSuccessResponse<{
        requirements: Array<{
          id: string;
          code: string;
          title: string;
          dueDate: string;
          isDemo: boolean;
        }>;
        rows: Array<{
          lgu: { id: string; lguCode: string; name: string; isDemo: boolean };
          summary: {
            assigned: number;
            submitted: number;
            accepted: number;
            missing: number;
            completionRate: number;
          };
          cells: Record<
            string,
            {
              assignmentId: string;
              status: SubmissionStatus;
              effectiveDueDate: string;
              isOverdue: boolean;
              hasDocument: boolean;
            } | null
          >;
        }>;
      }>
    >(`/requirements/matrix${buildQueryString({ isDemo })}`),
  checkDeadlines: (daysAhead = 7) =>
    apiFetch<
      ApiSuccessResponse<{
        daysAhead: number;
        pendingAssignmentsMatched: number;
        requirementsAlerted: number;
      }>
    >("/requirements/check-deadlines", {
      method: "POST",
      body: JSON.stringify({ daysAhead })
    })
};

export const reviewApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiFetch<ApiSuccessResponse<unknown[]>>(`/reviews${buildQueryString(params)}`),
  create: (payload: {
    documentId: string;
    aiAnalysisId?: string | null;
    newStatus: ReviewStatus;
    aiVerificationAction?: VerificationStatus;
    verifiedCategoryId?: string | null;
    editedMetadataJson?: Record<string, unknown>;
    remarks?: string;
  }) =>
    apiFetch<ApiSuccessResponse<unknown>>("/reviews", {
      method: "POST",
      body: JSON.stringify(payload)
    })
};

export const reportApi = {
  documents: (params: Record<string, string | undefined>) =>
    apiFetch<
      ApiSuccessResponse<{
        summary: {
          totalDocuments: number;
          reviewedOrAccepted: number;
          draftOrUnverified: number;
          demoRecordsCount: number;
          officialRecordsCount: number;
        };
        records: Array<{
          id: string;
          trackingNumber: string;
          title: string;
          lguName: string;
          category: string;
          submittedAt: string;
          reviewStatus: string;
          verificationLabel: string;
          isDemo: boolean;
        }>;
      }>
    >(`/reports/documents${buildQueryString(params)}`),
  submissions: (params: Record<string, string | undefined>) =>
    apiFetch<
      ApiSuccessResponse<{
        summary: {
          totalAssignments: number;
          missingSubmissions: number;
          pendingOrInReview: number;
          acceptedSubmissions: number;
        };
        records: Array<{
          id: string;
          lguName: string;
          requirementCode: string;
          requirementTitle: string;
          dueDate: string;
          currentStatus: string;
          linkedTrackingNumber: string | null;
          isDemo: boolean;
        }>;
      }>
    >(`/reports/submissions${buildQueryString(params)}`),
  analytics: (params: Record<string, string | undefined>) =>
    apiFetch<
      ApiSuccessResponse<{
        processingSummary: {
          totalJobs: number;
          completedJobs: number;
          failedJobs: number;
          averageDurationMs: number;
          lowConfidenceCount: number;
          verifiedAnalysesCount: number;
        };
        userActivity: Array<{
          id: string;
          fullName: string;
          role: string;
          isDemo: boolean;
          uploadedDocuments: number;
          reviewsCompleted: number;
          auditEventsCount: number;
        }>;
      }>
    >(`/reports/analytics${buildQueryString(params)}`),
  exportPdf: (params: Record<string, string | undefined>) =>
    apiFetchBlob(`/reports/export/pdf${buildQueryString(params)}`),
  exportExcel: (params: Record<string, string | undefined>) =>
    apiFetchBlob(`/reports/export/excel${buildQueryString(params)}`)
};
