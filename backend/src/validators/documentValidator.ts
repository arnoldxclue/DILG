import { ProcessingStatus, ReviewStatus } from "@prisma/client";
import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const listDocumentsQuerySchema = paginationQuerySchema.extend({
  lguId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  processingStatus: z.nativeEnum(ProcessingStatus).optional(),
  reviewStatus: z.nativeEnum(ReviewStatus).optional(),
  dateFrom: z.string().datetime().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  dateTo: z.string().datetime().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  includeArchived: z.enum(["true", "false"]).optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

export const uploadDocumentBodySchema = z.object({
  title: z.string().trim().min(2, "Document title is required").max(200),
  description: z.string().trim().max(2000).optional(),
  lguId: z.string().uuid("Valid LGU is required"),
  categoryId: z.string().uuid().optional().or(z.literal("")),
  lguRequirementId: z.string().uuid().optional().or(z.literal("")),
  reportingPeriod: z.string().trim().max(80).optional(),
  documentDate: z.string().trim().optional(),
  referenceNumber: z.string().trim().max(100).optional(),
  programName: z.string().trim().max(150).optional(),
  isDemo: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true")
    .optional()
    .default(false)
});

export const updateDocumentBodySchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  reportingPeriod: z.string().trim().max(80).nullable().optional(),
  documentDate: z.string().trim().nullable().optional(),
  referenceNumber: z.string().trim().max(100).nullable().optional(),
  programName: z.string().trim().max(150).nullable().optional(),
  isArchived: z.boolean().optional(),
  changeSummary: z.string().trim().max(250).optional()
});
