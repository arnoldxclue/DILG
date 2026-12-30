export type RoleName = "ADMIN" | "DILG_PERSONNEL" | "REVIEWER" | "VIEWER";
export type LguType = "MUNICIPALITY" | "COMPONENT_CITY" | "PROVINCE" | "BARANGAY";
export type LguStatus = "ACTIVE" | "INACTIVE";
export type ProcessingStatus = "PENDING" | "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
export type ReviewStatus = "FOR_REVIEW" | "NEEDS_REVISION" | "REVIEWED" | "ACCEPTED" | "ARCHIVED";
export type VerificationStatus = "SUGGESTED" | "VERIFIED" | "CORRECTED" | "REJECTED";
export type SubmissionStatus =
  | "NOT_SUBMITTED"
  | "SUBMITTED"
  | "PROCESSING"
  | "FOR_REVIEW"
  | "NEEDS_REVISION"
  | "REVIEWED"
  | "ACCEPTED"
  | "ARCHIVED";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: PaginationMeta;
  unreadCount?: number;
}

export interface RoleInfo {
  id: string;
  name: RoleName;
  displayName: string;
  description?: string | null;
  permissions: Record<string, boolean>;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  fullName: string;
  positionTitle: string | null;
  isActive: boolean;
  isDemo: boolean;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  role: RoleInfo;
}

export interface LguRecord {
  id: string;
  lguCode: string;
  name: string;
  lguType: LguType;
  municipality: string;
  province: string;
  focalPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  contactInfoRestricted?: boolean;
  status: LguStatus;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  documentCount?: number;
  assignedRequirementsCount?: number;
  outstandingRequirementsCount?: number;
}

export interface DocumentCategory {
  id: string;
  code: string;
  name: string;
  description: string | null;
  classificationKeywords: string[];
  isActive: boolean;
  sortOrder: number;
  _count?: { documents: number };
}

export interface AiAnalysisSummary {
  id: string;
  versionNumber: number;
  extractedText?: string | null;
  extractionMethod?: string | null;
  pageCount?: number | null;
  ocrConfidence?: number | null;
  predictedCategoryId?: string | null;
  predictedCategoryLabel: string | null;
  confidenceScore: number | null;
  isLowConfidence: boolean;
  supportingEvidence?: Record<string, unknown> | null;
  summaryText?: string | null;
  structuredSummaryJson?: Record<string, unknown> | null;
  extractedMetadataJson?: Record<string, unknown> | null;
  modelIdentifier?: string;
  modelVersion?: string;
  processingDurationMs?: number | null;
  verificationStatus: VerificationStatus;
  verifiedCategoryId?: string | null;
  verificationNotes?: string | null;
  verifiedAt?: string | null;
  requiresHumanVerification?: boolean;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  trackingNumber: string;
  title: string;
  description: string | null;
  lguId: string;
  categoryId: string | null;
  reportingPeriod: string | null;
  documentDate: string | null;
  submittedAt: string;
  originalFileName: string;
  mimeType: string;
  fileExtension: string;
  fileSizeBytes: number;
  fileChecksumSha256: string;
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  currentVersion: number;
  referenceNumber: string | null;
  programName: string | null;
  isDemo: boolean;
  isArchived: boolean;
  lgu: { id: string; lguCode: string; name: string; municipality?: string; isDemo: boolean };
  category: { id: string; code: string; name: string } | null;
  uploadedBy: { id: string; fullName: string; username?: string };
  latestAnalysis?: AiAnalysisSummary | null;
  aiAnalyses?: AiAnalysisSummary[];
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  detailsJson: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    role: { name: RoleName };
  } | null;
}

export interface DashboardSummary {
  counts: {
    totalDocuments: number;
    totalLgus: number;
    aiProcessedDocuments: number;
    pendingReviews: number;
    reviewedDocuments: number;
    missingSubmissions: number;
  };
  recentUploads: Array<{
    id: string;
    trackingNumber: string;
    title: string;
    submittedAt: string;
    processingStatus: ProcessingStatus;
    reviewStatus: ReviewStatus;
    isDemo: boolean;
    lgu: { id: string; name: string; isDemo: boolean };
    category: { id: string; name: string } | null;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    actorName: string;
    entityId?: string | null;
  }>;
}

export interface DocumentStatistics {
  documentsByCategory: Array<{ category: string; count: number }>;
  documentsByMonth: Array<{ month: string; count: number }>;
  aiProcessingStats: Array<{ status: ProcessingStatus; count: number }>;
}

export interface SubmissionStatistics {
  submissionStatusDistribution: Array<{ status: SubmissionStatus; count: number }>;
  lguSubmissionStats: Array<{
    lguId: string;
    lguName: string;
    isDemo: boolean;
    totalAssigned: number;
    submittedOrInProgress: number;
    accepted: number;
    missing: number;
  }>;
}
