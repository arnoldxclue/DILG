import { RequirementFrequency, ReviewStatus, SubmissionStatus, VerificationStatus } from "@prisma/client";
import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const listRequirementsQuerySchema = paginationQuerySchema.extend({
  categoryId: z.string().uuid().optional(),
  frequency: z.nativeEnum(RequirementFrequency).optional(),
  isActive: z.enum(["true", "false"]).optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

export const createRequirementSchema = z.object({
  code: z.string().trim().min(2).max(60).toUpperCase(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(1500).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  frequency: z.nativeEnum(RequirementFrequency).default(RequirementFrequency.QUARTERLY),
  reportingPeriod: z.string().trim().max(80).optional(),
  dueDate: z.string().min(1, "Due date is required"),
  isActive: z.boolean().default(true),
  isDemo: z.boolean().default(false),
  lguIds: z.array(z.string().uuid()).optional(),
  assignAllActiveLgus: z.boolean().optional().default(false)
});

export const updateRequirementSchema = createRequirementSchema.partial();

export const listSubmissionsQuerySchema = paginationQuerySchema.extend({
  requirementId: z.string().uuid().optional(),
  lguId: z.string().uuid().optional(),
  status: z.nativeEnum(SubmissionStatus).optional(),
  onlyMissing: z.enum(["true", "false"]).optional()
});

export const createSubmissionSchema = z.object({
  lguRequirementId: z.string().uuid("Valid LGU requirement assignment ID is required"),
  documentId: z.string().uuid().nullable().optional(),
  status: z.nativeEnum(SubmissionStatus).default(SubmissionStatus.SUBMITTED),
  remarks: z.string().trim().max(1000).optional()
});

export const updateSubmissionStatusSchema = z.object({
  status: z.nativeEnum(SubmissionStatus),
  remarks: z.string().trim().max(1000).optional(),
  documentId: z.string().uuid().nullable().optional()
});

export const listReviewsQuerySchema = paginationQuerySchema.extend({
  reviewStatus: z.nativeEnum(ReviewStatus).optional(),
  lguId: z.string().uuid().optional(),
  documentId: z.string().uuid().optional(),
  queueOnly: z.enum(["true", "false"]).optional()
});

export const createReviewSchema = z.object({
  documentId: z.string().uuid("Document ID is required"),
  aiAnalysisId: z.string().uuid().nullable().optional(),
  newStatus: z.nativeEnum(ReviewStatus),
  aiVerificationAction: z.nativeEnum(VerificationStatus).optional(),
  verifiedCategoryId: z.string().uuid().nullable().optional(),
  editedMetadataJson: z
    .object({
      title: z.string().trim().min(2).max(200).optional(),
      reportingPeriod: z.string().trim().max(80).nullable().optional(),
      referenceNumber: z.string().trim().max(100).nullable().optional(),
      programName: z.string().trim().max(150).nullable().optional()
    })
    .optional(),
  remarks: z.string().trim().max(2000).optional()
});

export const updateReviewSchema = z.object({
  newStatus: z.nativeEnum(ReviewStatus).optional(),
  remarks: z.string().trim().max(2000).optional()
});

export const reportFilterSchema = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  lguId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  isDemo: z.enum(["true", "false"]).optional(),
  reportType: z
    .enum(["documents", "submissions", "analytics", "assistance", "users", "regional"])
    .default("documents")
});
