import { Request, Response } from "express";
import { NotificationType, Prisma, ProcessingStatus, RoleName, VerificationStatus } from "@prisma/client";
import { z } from "zod";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { checkAiServiceHealth, requestDocumentAnalysis } from "../services/aiServiceClient";
import { recordAuditLog } from "../services/auditService";
import { notifyRoles, notifyUsers } from "../services/notificationService";
import { badRequest, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { uuidParamSchema } from "../validators/common";

const verifyAnalysisSchema = z.object({
  verificationStatus: z.enum([
    VerificationStatus.VERIFIED,
    VerificationStatus.CORRECTED,
    VerificationStatus.REJECTED
  ]),
  verifiedCategoryId: z.string().uuid().nullable().optional(),
  verificationNotes: z.string().trim().max(1500).optional(),
  applyToDocumentCategory: z.boolean().optional().default(true)
});

async function executeAiProcessing(
  documentId: string,
  requestedById: string,
  req: Request,
  retryOfJobId?: string
) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: { lgu: { select: { name: true } } }
  });
  if (!document) {
    throw notFoundError("Document not found");
  }

  const [categories, thresholdSetting, lastJob, lastAnalysis] = await Promise.all([
    prisma.documentCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" }
    }),
    prisma.systemSetting.findUnique({ where: { key: "aiConfidenceThreshold" } }),
    prisma.aiProcessingJob.findFirst({
      where: { documentId },
      orderBy: { attemptNumber: "desc" }
    }),
    prisma.aiAnalysis.findFirst({
      where: { documentId },
      orderBy: { versionNumber: "desc" }
    })
  ]);

  const thresholdValue = (thresholdSetting?.value as { threshold?: number } | null)?.threshold;
  const confidenceThreshold = typeof thresholdValue === "number" ? thresholdValue : env.AI_CONFIDENCE_THRESHOLD;
  const attemptNumber = (lastJob?.attemptNumber ?? 0) + 1;

  const job = await prisma.$transaction(async (tx) => {
    const createdJob = await tx.aiProcessingJob.create({
      data: {
        documentId,
        requestedById,
        attemptNumber,
        status: ProcessingStatus.PROCESSING,
        startedAt: new Date(),
        retryOfJobId: retryOfJobId ?? null
      }
    });
    await tx.document.update({
      where: { id: documentId },
      data: { processingStatus: ProcessingStatus.PROCESSING }
    });
    return createdJob;
  });

  try {
    const aiResult = await requestDocumentAnalysis({
      document_id: document.id,
      file_path: document.storagePath,
      mime_type: document.mimeType,
      original_file_name: document.originalFileName,
      categories: categories.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        description: c.description,
        classification_keywords: c.classificationKeywords
      })),
      confidence_threshold: confidenceThreshold
    });

    const ocrFailed = aiResult.ocr_status === "FAILED";
    const finalStatus = ocrFailed ? ProcessingStatus.FAILED : ProcessingStatus.COMPLETED;
    const nextVersion = (lastAnalysis?.versionNumber ?? 0) + 1;

    const result = await prisma.$transaction(async (tx) => {
      const updatedJob = await tx.aiProcessingJob.update({
        where: { id: job.id },
        data: {
          status: finalStatus,
          ocrStatus: aiResult.ocr_status,
          completedAt: new Date(),
          durationMs: aiResult.processing_duration_ms,
          errorMessage: ocrFailed ? aiResult.warnings.join(" ") || "OCR text extraction failed" : null
        }
      });

      const analysis = await tx.aiAnalysis.create({
        data: {
          documentId: document.id,
          jobId: job.id,
          versionNumber: nextVersion,
          extractedText: aiResult.extracted_text,
          extractionMethod: aiResult.extraction_method,
          pageCount: aiResult.page_count,
          ocrConfidence: aiResult.ocr_confidence,
          predictedCategoryId: aiResult.predicted_category_id,
          predictedCategoryLabel: aiResult.predicted_category_label,
          confidenceScore: aiResult.confidence_score,
          isLowConfidence: aiResult.is_low_confidence,
          supportingEvidence: {
            ...aiResult.supporting_evidence,
            page_details: aiResult.page_details ?? []
          } as Prisma.InputJsonValue,
          summaryText: aiResult.summary_text,
          structuredSummaryJson: aiResult.structured_summary as Prisma.InputJsonValue,
          extractedMetadataJson: aiResult.extracted_metadata as Prisma.InputJsonValue,
          modelIdentifier: aiResult.model_identifier,
          modelVersion: aiResult.model_version,
          processingDurationMs: aiResult.processing_duration_ms,
          verificationStatus: VerificationStatus.SUGGESTED,
          requiresHumanVerification: true
        },
        include: {
          predictedCategory: { select: { id: true, code: true, name: true } }
        }
      });

      await tx.document.update({
        where: { id: document.id },
        data: { processingStatus: finalStatus }
      });

      await recordAuditLog({
        userId: requestedById,
        action: retryOfJobId ? "AI_PROCESS_RETRY" : "AI_PROCESS_DOCUMENT",
        entityType: "ai_analysis",
        entityId: analysis.id,
        details: {
          documentId: document.id,
          trackingNumber: document.trackingNumber,
          ocrStatus: aiResult.ocr_status,
          predictedCategory: aiResult.predicted_category_label,
          confidenceScore: aiResult.confidence_score,
          isLowConfidence: aiResult.is_low_confidence,
          modelIdentifier: aiResult.model_identifier
        },
        req,
        tx
      });

      await notifyRoles({
        roles: [RoleName.REVIEWER],
        excludeUserId: requestedById,
        type: ocrFailed ? NotificationType.AI_FAILED : NotificationType.AI_COMPLETED,
        title: ocrFailed ? "AI Processing Needs Attention" : "AI Analysis Ready for Verification",
        message: ocrFailed
          ? `${document.trackingNumber} (${document.lgu.name}) OCR returned no readable text.`
          : `${document.trackingNumber} classified as '${aiResult.predicted_category_label}' (${Math.round(aiResult.confidence_score * 100)}%). Human verification required.`,
        entityType: "document",
        entityId: document.id,
        tx
      });

      return { job: updatedJob, analysis, warnings: aiResult.warnings };
    });

    return result;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "AI processing error";
    await prisma.$transaction(async (tx) => {
      await tx.aiProcessingJob.update({
        where: { id: job.id },
        data: {
          status: ProcessingStatus.FAILED,
          ocrStatus: "FAILED",
          completedAt: new Date(),
          errorMessage: errMsg
        }
      });
      await tx.document.update({
        where: { id: documentId },
        data: { processingStatus: ProcessingStatus.FAILED }
      });
      await recordAuditLog({
        userId: requestedById,
        action: "AI_PROCESS_FAILED",
        entityType: "document",
        entityId: documentId,
        details: { error: errMsg, jobId: job.id },
        req,
        tx
      });
    });
    throw err;
  }
}

export async function getAiHealth(_req: Request, res: Response): Promise<Response> {
  const status = await checkAiServiceHealth();
  return sendSuccess(res, status, "AI service health inspected");
}

export async function processDocument(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const result = await executeAiProcessing(id, req.user!.id, req);
  return sendSuccess(res, result, "AI document analysis completed", 201);
}

export async function retryDocumentProcessing(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const lastJob = await prisma.aiProcessingJob.findFirst({
    where: { documentId: id },
    orderBy: { createdAt: "desc" }
  });
  const result = await executeAiProcessing(id, req.user!.id, req, lastJob?.id);
  return sendSuccess(res, result, "AI document reprocessing completed", 201);
}

export async function getDocumentAnalysis(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const document = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      trackingNumber: true,
      title: true,
      processingStatus: true,
      reviewStatus: true,
      categoryId: true,
      isDemo: true,
      lgu: { select: { id: true, name: true } },
      category: { select: { id: true, name: true } }
    }
  });
  if (!document) {
    throw notFoundError("Document not found");
  }

  const [analyses, jobs, noticeSetting] = await Promise.all([
    prisma.aiAnalysis.findMany({
      where: { documentId: id },
      include: {
        predictedCategory: { select: { id: true, code: true, name: true } },
        verifiedCategory: { select: { id: true, code: true, name: true } },
        verifiedBy: { select: { id: true, fullName: true } }
      },
      orderBy: { versionNumber: "desc" }
    }),
    prisma.aiProcessingJob.findMany({
      where: { documentId: id },
      include: { requestedBy: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: "desc" }
    }),
    prisma.systemSetting.findUnique({ where: { key: "aiVerificationNotice" } })
  ]);

  const verificationNotice =
    (noticeSetting?.value as { message?: string } | null)?.message ??
    "AI results are suggestions only and require human verification.";

  return sendSuccess(
    res,
    {
      document,
      latestAnalysis: analyses[0] ?? null,
      analyses,
      jobs,
      verificationNotice
    },
    "Document AI analysis history retrieved"
  );
}

export async function verifyAiAnalysis(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = verifyAnalysisSchema.parse(req.body);

  const analysis = await prisma.aiAnalysis.findUnique({
    where: { id },
    include: {
      document: { select: { id: true, trackingNumber: true, uploadedById: true } }
    }
  });
  if (!analysis) {
    throw notFoundError("AI analysis record not found");
  }

  if (data.verifiedCategoryId) {
    const cat = await prisma.documentCategory.findUnique({ where: { id: data.verifiedCategoryId } });
    if (!cat) {
      throw badRequest("Selected verified category does not exist");
    }
  }

  const resolvedCategoryId =
    data.verifiedCategoryId !== undefined ? data.verifiedCategoryId : analysis.predictedCategoryId;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.aiAnalysis.update({
      where: { id },
      data: {
        verificationStatus: data.verificationStatus,
        verifiedCategoryId: resolvedCategoryId,
        verificationNotes: data.verificationNotes ?? null,
        verifiedById: req.user!.id,
        verifiedAt: new Date()
      },
      include: {
        predictedCategory: { select: { id: true, name: true } },
        verifiedCategory: { select: { id: true, name: true } },
        verifiedBy: { select: { id: true, fullName: true } }
      }
    });

    if (
      data.applyToDocumentCategory &&
      resolvedCategoryId &&
      (data.verificationStatus === VerificationStatus.VERIFIED ||
        data.verificationStatus === VerificationStatus.CORRECTED)
    ) {
      await tx.document.update({
        where: { id: analysis.documentId },
        data: { categoryId: resolvedCategoryId }
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: "AI_ANALYSIS_VERIFY",
      entityType: "ai_analysis",
      entityId: saved.id,
      details: {
        documentId: analysis.documentId,
        verificationStatus: data.verificationStatus,
        verifiedCategoryId: resolvedCategoryId
      },
      req,
      tx
    });

    await notifyUsers({
      userIds: [analysis.document.uploadedById],
      type: NotificationType.STATUS_CHANGED,
      title: "AI Analysis Verified",
      message: `${analysis.document.trackingNumber} AI classification was marked ${data.verificationStatus.toLowerCase()}.`,
      entityType: "document",
      entityId: analysis.documentId,
      tx
    });

    return saved;
  });

  return sendSuccess(res, updated, "AI analysis verification saved");
}

const batchProcessSchema = z.object({
  documentIds: z.array(z.string().uuid()).max(10).optional(),
  onlyPendingOrFailed: z.boolean().optional().default(true),
  limit: z.coerce.number().int().min(1).max(10).default(5)
});

export async function batchProcessDocuments(req: Request, res: Response): Promise<Response> {
  const data = batchProcessSchema.parse(req.body ?? {});
  let targetIds = data.documentIds ?? [];

  if (targetIds.length === 0) {
    const candidates = await prisma.document.findMany({
      where: {
        deletedAt: null,
        isArchived: false,
        ...(data.onlyPendingOrFailed
          ? { processingStatus: { in: [ProcessingStatus.PENDING, ProcessingStatus.FAILED] } }
          : {})
      },
      orderBy: { submittedAt: "desc" },
      take: data.limit,
      select: { id: true }
    });
    targetIds = candidates.map((c) => c.id);
  }

  const results: Array<{
    documentId: string;
    status: "COMPLETED" | "FAILED";
    predictedCategory?: string | null;
    confidenceScore?: number | null;
    error?: string;
  }> = [];

  for (const docId of targetIds) {
    try {
      const out = await executeAiProcessing(docId, req.user!.id, req);
      results.push({
        documentId: docId,
        status: out.job.status === ProcessingStatus.FAILED ? "FAILED" : "COMPLETED",
        predictedCategory: out.analysis.predictedCategoryLabel,
        confidenceScore: out.analysis.confidenceScore
      });
    } catch (err) {
      results.push({
        documentId: docId,
        status: "FAILED",
        error: err instanceof Error ? err.message : "Processing failed"
      });
    }
  }

  const succeededCount = results.filter((r) => r.status === "COMPLETED").length;
  await recordAuditLog({
    userId: req.user!.id,
    action: "AI_BATCH_PROCESS",
    entityType: "ai_analysis",
    details: { requestedCount: targetIds.length, succeededCount, failedCount: results.length - succeededCount },
    req
  });

  return sendSuccess(
    res,
    {
      processedCount: results.length,
      succeededCount,
      failedCount: results.length - succeededCount,
      results
    },
    `Batch AI processing finished (${succeededCount}/${results.length} succeeded)`
  );
}

export async function getAiMetrics(_req: Request, res: Response): Promise<Response> {
  const [analyses, jobs] = await Promise.all([
    prisma.aiAnalysis.findMany({
      include: {
        predictedCategory: { select: { name: true } },
        verifiedCategory: { select: { name: true } }
      },
      orderBy: { createdAt: "desc" }
    }),
    prisma.aiProcessingJob.findMany({
      select: { status: true, durationMs: true, ocrStatus: true }
    })
  ]);

  const totalAnalyses = analyses.length;
  const verifiedCount = analyses.filter((a) => a.verificationStatus === VerificationStatus.VERIFIED).length;
  const correctedCount = analyses.filter((a) => a.verificationStatus === VerificationStatus.CORRECTED).length;
  const rejectedCount = analyses.filter((a) => a.verificationStatus === VerificationStatus.REJECTED).length;
  const suggestedPendingCount = analyses.filter((a) => a.verificationStatus === VerificationStatus.SUGGESTED).length;
  const reviewedTotal = verifiedCount + correctedCount + rejectedCount;

  const humanAgreementRate =
    reviewedTotal > 0 ? Number((verifiedCount / reviewedTotal).toFixed(4)) : null;

  const lowConfidenceCount = analyses.filter((a) => a.isLowConfidence).length;
  const confidences = analyses.map((a) => a.confidenceScore).filter((c): c is number => typeof c === "number");
  const ocrConfs = analyses.map((a) => a.ocrConfidence).filter((c): c is number => typeof c === "number");
  const durations = jobs.map((j) => j.durationMs).filter((d): d is number => typeof d === "number");

  const methodMap = new Map<string, number>();
  const correctionPairsMap = new Map<string, number>();
  for (const a of analyses) {
    const m = a.extractionMethod ?? "UNKNOWN";
    methodMap.set(m, (methodMap.get(m) ?? 0) + 1);
    if (a.verificationStatus === VerificationStatus.CORRECTED && a.verifiedCategory?.name) {
      const pair = `${a.predictedCategoryLabel ?? "Unclassified"} -> ${a.verifiedCategory.name}`;
      correctionPairsMap.set(pair, (correctionPairsMap.get(pair) ?? 0) + 1);
    }
  }

  return sendSuccess(
    res,
    {
      totalAnalyses,
      totalJobs: jobs.length,
      completedJobs: jobs.filter((j) => j.status === ProcessingStatus.COMPLETED).length,
      failedJobs: jobs.filter((j) => j.status === ProcessingStatus.FAILED).length,
      verificationBreakdown: {
        suggested: suggestedPendingCount,
        verified: verifiedCount,
        corrected: correctedCount,
        rejected: rejectedCount,
        reviewedTotal
      },
      humanAgreementRate,
      lowConfidenceCount,
      avgConfidenceScore: confidences.length
        ? Number((confidences.reduce((s, x) => s + x, 0) / confidences.length).toFixed(4))
        : null,
      avgOcrConfidence: ocrConfs.length
        ? Number((ocrConfs.reduce((s, x) => s + x, 0) / ocrConfs.length).toFixed(4))
        : null,
      avgDurationMs: durations.length
        ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length)
        : 0,
      extractionMethodBreakdown: Array.from(methodMap.entries()).map(([method, count]) => ({
        method,
        count
      })),
      topCorrectionPairs: Array.from(correctionPairsMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([transition, count]) => ({ transition, count }))
    },
    "AI model calibration metrics retrieved"
  );
}
