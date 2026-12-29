import { Request, Response } from "express";
import { NotificationType, Prisma, ReviewStatus, RoleName, SubmissionStatus, VerificationStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notifyUsers } from "../services/notificationService";
import { badRequest, forbidden, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, uuidParamSchema } from "../validators/common";
import {
  createReviewSchema,
  listReviewsQuerySchema,
  updateReviewSchema
} from "../validators/phase7Validator";

function mapReviewToSubmissionStatus(reviewStatus: ReviewStatus): SubmissionStatus {
  switch (reviewStatus) {
    case ReviewStatus.FOR_REVIEW:
      return SubmissionStatus.FOR_REVIEW;
    case ReviewStatus.NEEDS_REVISION:
      return SubmissionStatus.NEEDS_REVISION;
    case ReviewStatus.REVIEWED:
      return SubmissionStatus.REVIEWED;
    case ReviewStatus.ACCEPTED:
      return SubmissionStatus.ACCEPTED;
    case ReviewStatus.ARCHIVED:
      return SubmissionStatus.ARCHIVED;
  }
}

export async function listReviews(req: Request, res: Response): Promise<Response> {
  const query = listReviewsQuerySchema.parse(req.query);

  if (query.queueOnly === "true") {
    const docWhere: Prisma.DocumentWhereInput = {
      deletedAt: null,
      ...(query.reviewStatus ? { reviewStatus: query.reviewStatus } : {}),
      ...(query.lguId ? { lguId: query.lguId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { trackingNumber: { contains: query.search, mode: "insensitive" } }
            ]
          }
        : {})
    };
    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await prisma.$transaction([
      prisma.document.findMany({
        where: docWhere,
        include: {
          lgu: { select: { id: true, lguCode: true, name: true, isDemo: true } },
          category: { select: { id: true, code: true, name: true } },
          uploadedBy: { select: { id: true, fullName: true } },
          aiAnalyses: {
            orderBy: { versionNumber: "desc" },
            take: 1,
            include: {
              predictedCategory: { select: { id: true, name: true } },
              verifiedCategory: { select: { id: true, name: true } }
            }
          },
          reviews: {
            orderBy: { reviewedAt: "desc" },
            take: 3,
            include: { reviewer: { select: { id: true, fullName: true } } }
          }
        },
        orderBy: [{ reviewStatus: "asc" }, { submittedAt: "desc" }],
        skip,
        take: query.limit
      }),
      prisma.document.count({ where: docWhere })
    ]);

    const sanitized = docs.map(({ storagePath: _sp, storedFileName: _sn, ...rest }) => ({
      ...rest,
      latestAnalysis: rest.aiAnalyses[0] ?? null
    }));

    return sendSuccess(
      res,
      sanitized,
      "Review queue retrieved",
      200,
      buildPaginationMeta(query.page, query.limit, total)
    );
  }

  const where: Prisma.ReviewWhereInput = {
    ...(query.documentId ? { documentId: query.documentId } : {}),
    ...(query.reviewStatus ? { newStatus: query.reviewStatus } : {}),
    ...(query.lguId ? { document: { lguId: query.lguId } } : {}),
    ...(query.search
      ? {
          OR: [
            { remarks: { contains: query.search, mode: "insensitive" } },
            { document: { title: { contains: query.search, mode: "insensitive" } } },
            { document: { trackingNumber: { contains: query.search, mode: "insensitive" } } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [reviews, total] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      include: {
        reviewer: { select: { id: true, fullName: true, role: { select: { name: true } } } },
        document: {
          select: {
            id: true,
            trackingNumber: true,
            title: true,
            reviewStatus: true,
            isDemo: true,
            lgu: { select: { id: true, name: true } }
          }
        }
      },
      orderBy: { reviewedAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.review.count({ where })
  ]);

  return sendSuccess(
    res,
    reviews,
    "Review records retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
}

export async function createReview(req: Request, res: Response): Promise<Response> {
  const data = createReviewSchema.parse(req.body);
  const document = await prisma.document.findFirst({
    where: { id: data.documentId, deletedAt: null }
  });
  if (!document) {
    throw notFoundError("Document not found");
  }

  if (data.verifiedCategoryId) {
    const cat = await prisma.documentCategory.findUnique({ where: { id: data.verifiedCategoryId } });
    if (!cat) {
      throw badRequest("Selected category does not exist");
    }
  }

  let analysis = null;
  if (data.aiAnalysisId) {
    analysis = await prisma.aiAnalysis.findFirst({
      where: { id: data.aiAnalysisId, documentId: document.id }
    });
    if (!analysis) {
      throw badRequest("Referenced AI analysis does not belong to this document");
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const review = await tx.review.create({
      data: {
        documentId: document.id,
        aiAnalysisId: analysis?.id ?? null,
        reviewerId: req.user!.id,
        previousStatus: document.reviewStatus,
        newStatus: data.newStatus,
        aiVerificationAction: data.aiVerificationAction ?? null,
        editedMetadataJson: data.editedMetadataJson
          ? (data.editedMetadataJson as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        remarks: data.remarks ?? null
      },
      include: {
        reviewer: { select: { id: true, fullName: true } }
      }
    });

    const docUpdates: Prisma.DocumentUpdateInput = {
      reviewStatus: data.newStatus,
      isArchived: data.newStatus === ReviewStatus.ARCHIVED
    };

    let metadataEdited = false;
    if (data.editedMetadataJson) {
      if (data.editedMetadataJson.title) {
        docUpdates.title = data.editedMetadataJson.title;
        metadataEdited = true;
      }
      if (data.editedMetadataJson.reportingPeriod !== undefined) {
        docUpdates.reportingPeriod = data.editedMetadataJson.reportingPeriod;
        metadataEdited = true;
      }
      if (data.editedMetadataJson.referenceNumber !== undefined) {
        docUpdates.referenceNumber = data.editedMetadataJson.referenceNumber;
        metadataEdited = true;
      }
      if (data.editedMetadataJson.programName !== undefined) {
        docUpdates.programName = data.editedMetadataJson.programName;
        metadataEdited = true;
      }
    }

    if (data.verifiedCategoryId !== undefined) {
      docUpdates.category = data.verifiedCategoryId
        ? { connect: { id: data.verifiedCategoryId } }
        : { disconnect: true };
      metadataEdited = true;
    }

    if (metadataEdited) {
      const nextVersion = document.currentVersion + 1;
      docUpdates.currentVersion = nextVersion;
      const updatedDoc = await tx.document.update({
        where: { id: document.id },
        data: docUpdates
      });
      await tx.documentVersion.create({
        data: {
          documentId: document.id,
          versionNumber: nextVersion,
          title: updatedDoc.title,
          categoryId: updatedDoc.categoryId,
          reportingPeriod: updatedDoc.reportingPeriod,
          originalFileName: updatedDoc.originalFileName,
          storagePath: updatedDoc.storagePath,
          mimeType: updatedDoc.mimeType,
          fileSizeBytes: updatedDoc.fileSizeBytes,
          fileChecksumSha256: updatedDoc.fileChecksumSha256,
          changeSummary: "Metadata verified/corrected during human review",
          changedById: req.user!.id
        }
      });
    } else {
      await tx.document.update({
        where: { id: document.id },
        data: docUpdates
      });
    }

    if (analysis && data.aiVerificationAction) {
      await tx.aiAnalysis.update({
        where: { id: analysis.id },
        data: {
          verificationStatus: data.aiVerificationAction,
          verifiedCategoryId:
            data.verifiedCategoryId !== undefined
              ? data.verifiedCategoryId
              : analysis.predictedCategoryId,
          verificationNotes: data.remarks ?? analysis.verificationNotes,
          verifiedById: req.user!.id,
          verifiedAt: new Date()
        }
      });
    }

    // Sync any linked Requirement Submissions to reflect human review status
    const linkedSubs = await tx.submission.findMany({
      where: { documentId: document.id },
      select: { id: true, lguRequirementId: true }
    });
    const mappedSubStatus = mapReviewToSubmissionStatus(data.newStatus);
    for (const sub of linkedSubs) {
      await tx.submission.update({
        where: { id: sub.id },
        data: {
          status: mappedSubStatus,
          updatedById: req.user!.id,
          ...(data.remarks ? { remarks: data.remarks } : {})
        }
      });
      await tx.lguRequirement.update({
        where: { id: sub.lguRequirementId },
        data: { currentStatus: mappedSubStatus }
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: "REVIEW_CREATE",
      entityType: "review",
      entityId: review.id,
      details: {
        documentId: document.id,
        trackingNumber: document.trackingNumber,
        previousStatus: document.reviewStatus,
        newStatus: data.newStatus,
        aiVerificationAction: data.aiVerificationAction ?? null,
        metadataEdited
      },
      req,
      tx
    });

    await notifyUsers({
      userIds: [document.uploadedById],
      type: data.remarks ? NotificationType.REVIEWER_REMARK : NotificationType.STATUS_CHANGED,
      title: `Document Review: ${data.newStatus.replace("_", " ")}`,
      message: `${document.trackingNumber} was reviewed by ${req.user!.fullName}${data.remarks ? `: "${data.remarks.slice(0, 120)}"` : "."}`,
      entityType: "document",
      entityId: document.id,
      tx
    });

    return review;
  });

  return sendSuccess(res, result, "Document review recorded", 201);
}

export async function updateReview(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateReviewSchema.parse(req.body);

  const existing = await prisma.review.findUnique({
    where: { id },
    include: { document: { select: { id: true, trackingNumber: true } } }
  });
  if (!existing) {
    throw notFoundError("Review record not found");
  }

  if (existing.reviewerId !== req.user!.id && req.user!.role !== RoleName.ADMIN) {
    throw forbidden("Only the assigned reviewer or an administrator can edit this review");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.review.update({
      where: { id },
      data: {
        ...(data.newStatus ? { newStatus: data.newStatus } : {}),
        ...(data.remarks !== undefined ? { remarks: data.remarks } : {})
      }
    });

    if (data.newStatus) {
      await tx.document.update({
        where: { id: existing.documentId },
        data: {
          reviewStatus: data.newStatus,
          isArchived: data.newStatus === ReviewStatus.ARCHIVED
        }
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: "REVIEW_UPDATE",
      entityType: "review",
      entityId: id,
      details: {
        documentId: existing.documentId,
        newStatus: data.newStatus ?? existing.newStatus
      },
      req,
      tx
    });

    return rev;
  });

  return sendSuccess(res, updated, "Review updated");
}
