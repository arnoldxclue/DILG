export type RoleName =
  | "SUPER_ADMINISTRATOR"
  | "DILG_ADMINISTRATOR"
  | "REGIONAL_ADMINISTRATOR"
  | "PROVINCIAL_ADMINISTRATOR"
  | "CITY_MUNICIPAL_ADMINISTRATOR"
  | "ENCODER"
  | "REVIEWER"
  | "APPROVING_OFFICER"
  | "READ_ONLY_USER"
  | "ADMIN"
  | "DILG_PERSONNEL"
  | "VIEWER";

export type LguType = "MUNICIPALITY" | "COMPONENT_CITY" | "PROVINCE" | "BARANGAY";
export type LguStatus = "ACTIVE" | "INACTIVE";
export type OfficeLevel = "CENTRAL" | "REGIONAL" | "PROVINCIAL" | "CITY_MUNICIPAL";
export type AssistanceStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "FOR_COMPLIANCE"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED";
export type AssistancePriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type AnnouncementPriority = "NORMAL" | "IMPORTANT" | "URGENT";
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

export interface PermissionItem {
  id: string;
  code: string;
  module: string;
  name: string;
  description: string | null;
}

export interface RoleInfo {
  id: string;
  name: RoleName;
  displayName: string;
  description?: string | null;
  permissions: Record<string, boolean>;
}

export interface RoleWithPermissions {
  id: string;
  name: RoleName;
  displayName: string;
  description: string | null;
  userCount: number;
  multiRoleUserCount: number;
  permissions: PermissionItem[];
}

export interface OfficeSummary {
  id: string;
  officeCode: string;
  name: string;
  officeLevel: OfficeLevel;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  fullName: string;
  positionTitle: string | null;
  isActive: boolean;
  isDemo: boolean;
  mfaEnabled?: boolean;
  assignedOfficeId?: string | null;
  assignedOffice?: OfficeSummary | null;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  role: RoleInfo;
  roles?: RoleName[];
  permissions?: string[];
}

export interface RegionItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isDemo: boolean;
  _count?: { provinces: number; offices: number; lgus: number };
}

export interface ProvinceItem {
  id: string;
  regionId: string;
  code: string;
  name: string;
  isDemo: boolean;
  region?: { id: string; code: string; name: string };
  _count?: { citiesMunicipalities: number; offices: number; lgus: number };
}

export interface CityMunicipalityItem {
  id: string;
  provinceId: string;
  code: string;
  name: string;
  classification: string;
  isDemo: boolean;
  province?: { id: string; code: string; name: string; regionId: string };
  _count?: { barangays: number; lgus: number };
}

export interface BarangayItem {
  id: string;
  cityMunicipalityId: string;
  code: string;
  name: string;
  isDemo: boolean;
  cityMunicipality?: { id: string; code: string; name: string; provinceId: string };
}

export interface OfficeRecord {
  id: string;
  officeCode: string;
  name: string;
  officeLevel: OfficeLevel;
  regionId: string | null;
  provinceId: string | null;
  cityMunicipalityId: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  headOfficer: string | null;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  region?: { id: string; code: string; name: string } | null;
  province?: { id: string; code: string; name: string } | null;
  cityMunicipality?: { id: string; code: string; name: string } | null;
  _count?: { users: number; lgus: number; assistanceRequests: number };
}

export interface LguRecord {
  id: string;
  lguCode: string;
  name: string;
  lguType: LguType;
  lguClassification?: string | null;
  municipality: string;
  province: string;
  regionId?: string | null;
  provinceId?: string | null;
  cityMunicipalityId?: string | null;
  barangayId?: string | null;
  assignedOfficeId?: string | null;
  region?: { id: string; code: string; name: string } | null;
  provinceEntity?: { id: string; code: string; name: string } | null;
  cityMunicipality?: { id: string; code: string; name: string; classification: string } | null;
  barangay?: { id: string; code: string; name: string } | null;
  assignedOffice?: OfficeSummary | null;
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
  assistanceRequestsCount?: number;
  outstandingRequirementsCount?: number;
}

export interface AssistanceRequestRecord {
  id: string;
  referenceNumber: string;
  title: string;
  requestType: string;
  description: string;
  lguId: string;
  officeId: string | null;
  submittedById: string;
  assignedToId: string | null;
  reviewedById: string | null;
  approvedById: string | null;
  status: AssistanceStatus;
  priority: AssistancePriority;
  requestedAmount: string | number | null;
  remarks: string | null;
  recommendations: string | null;
  targetDate: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  completedAt: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  lgu: { id: string; lguCode: string; name: string; municipality: string; isDemo: boolean };
  office: OfficeSummary | null;
  submittedBy: { id: string; fullName: string; positionTitle: string | null };
  assignedTo: { id: string; fullName: string; positionTitle: string | null } | null;
  reviewedBy: { id: string; fullName: string; positionTitle: string | null } | null;
  approvedBy: { id: string; fullName: string; positionTitle: string | null } | null;
  _count?: { documents: number; history: number };
}

export interface AssistanceRequestDetail extends AssistanceRequestRecord {
  documents: Array<{
    id: string;
    label: string | null;
    createdAt: string;
    document: {
      id: string;
      trackingNumber: string;
      title: string;
      originalFileName: string;
      mimeType: string;
      fileSizeBytes: number;
      processingStatus: ProcessingStatus;
      reviewStatus: ReviewStatus;
      isDemo: boolean;
    };
  }>;
  history: Array<{
    id: string;
    fromStatus: AssistanceStatus | null;
    toStatus: AssistanceStatus;
    action: string;
    notes: string | null;
    createdAt: string;
    actor: {
      id: string;
      fullName: string;
      positionTitle: string | null;
      role: { name: RoleName; displayName: string };
    } | null;
  }>;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  content: string;
  category: string;
  priority: AnnouncementPriority;
  targetRegionId: string | null;
  targetRegion?: { id: string; code: string; name: string } | null;
  publishedBy: { id: string; fullName: string; positionTitle: string | null };
  isPinned: boolean;
  isActive: boolean;
  isDemo: boolean;
  publishedAt: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface LoginHistoryRecord {
  id: string;
  userId: string | null;
  username: string;
  success: boolean;
  failureReason: string | null;
  mfaUsed: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  user?: {
    id: string;
    fullName: string;
    username: string;
    role: { name: RoleName; displayName: string };
  } | null;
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
    totalRegisteredUsers: number;
    activePersonnel: number;
    totalOffices: number;
    pendingAssistanceRequests: number;
    approvedRequests: number;
    completedTransactions: number;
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
  pendingApprovalList?: Array<{
    id: string;
    referenceNumber: string;
    title: string;
    requestType: string;
    status: AssistanceStatus;
    priority: AssistancePriority;
    createdAt: string;
    isDemo: boolean;
    lgu: { id: string; name: string; isDemo: boolean };
    assignedTo: { id: string; fullName: string } | null;
  }>;
  latestAnnouncements?: Array<{
    id: string;
    title: string;
    content: string;
    category: string;
    priority: AnnouncementPriority;
    isPinned: boolean;
    isDemo: boolean;
    publishedAt: string;
    publishedBy: { fullName: string };
  }>;
  assistanceStatusDistribution?: Array<{ status: AssistanceStatus; count: number }>;
  assistanceMonthlyTrends?: Array<{ month: string; total: number; approvedOrCompleted: number }>;
  regionalPerformance?: Array<{
    regionId: string;
    regionCode: string;
    regionName: string;
    isDemo: boolean;
    officeCount: number;
    lguCount: number;
    documentCount: number;
    assistanceCount: number;
    approvedAssistanceCount: number;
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
