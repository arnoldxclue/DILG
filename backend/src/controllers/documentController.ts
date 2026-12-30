import crypto from "crypto";
import fs from "fs";
import { Request, Response } from "express";
import { NotificationType, Prisma, ProcessingStatus, ReviewStatus, RoleName, SubmissionStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notifyRoles } from "../services/notificationService";
import { badRequest, forbidden, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import {
  resolveSafeStoragePath,
  savePrivateDocumentFile,
  validateUploadedFile
} from "../utils/fileSecurity";
import { buildPaginationMeta, uuidParamSchema } from "../validators/common";
import {
  listDocumentsQuerySchema,
  updateDocumentBodySchema,
  uploadDocumentBodySchema
} from "../validators/documentValidator";

async function generateTrackingNumber(tx: Prisma.TransactionClient): Promise<string> {
  // Serialize tracking-number sequence allocation across concurrent transactions in PostgreSQL
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(948271)`;

  const setting = await tx.systemSetting.findUnique({ where: { key: "trackingPrefix" } });
  const prefixObj = setting?.value as { prefix?: string } | null;
  const prefix = (prefixObj?.prefix || "DILG-ILO").replace(/[^A-Z0-9-]/gi, "").toUpperCase();
  const year = new Date().getUTCFullYear();
  const stem = `${prefix}-${year}-`;

  const existing = await tx.document.findMany({
    where: { trackingNumber: { startsWith: stem } },
    select: { trackingNumber: true }
  });

  let maxSeq = 0;
  for (const row of existing) {
    const tail = row.trackingNumber.slice(stem.length);
    const num = Number.parseInt(tail.split("-")[0] ?? "", 10);
    if (!Number.isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  const candidate = `${stem}${String(maxSeq + 1).padStart(4, "0")}`;
  const collision = await tx.document.findUnique({ where: { trackingNumber: candidate }, select: { id: true } });
  if (!collision) return candidate;
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${stem}${String(maxSeq + 1).padStart(4, "0")}-${suffix}`;
}

function parseOptionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest(`Invalid date value '${value}'`);
  }
  return parsed;
}

export async function listDocuments(req: Request, res: Response): Promise<Response> {
  const query = listDocumentsQuerySchema.parse(req.query);
  const dateFilter: Prisma.DateTimeFilter = {};
  if (query.dateFrom) {
    dateFilter.gte = new Date(query.dateFrom);
  }
  if (query.dateTo) {
    const end = new Date(query.dateTo);
    if (/^\d{4}-\d{2}-\d{2}$/.test(query.dateTo)) {
      end.setUTCHours(23, 59, 59, 999);
    }
    dateFilter.lte = end;
  }

  const where: Prisma.DocumentWhereInput = {
    deletedAt: null,
    ...(query.includeArchived === "true" ? {} : { isArchived: false }),
    ...(query.lguId ? { lguId: query.lguId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.processingStatus ? { processingStatus: query.processingStatus } : {}),
    ...(query.reviewStatus ? { reviewStatus: query.reviewStatus } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.dateFrom || query.dateTo ? { submittedAt: dateFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { trackingNumber: { contains: query.search, mode: "insensitive" } },
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            { programName: { contains: query.search, mode: "insensitive" } },
            { originalFileName: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [docs, total] = await prisma.$transaction([
    prisma.document.findMany({
      where,
      include: {
        lgu: { select: { id: true, lguCode: true, name: true, municipality: true, isDemo: true } },
        category: { select: { id: true, code: true, name: true } },
        uploadedBy: { select: { id: true, fullName: true, username: true } },
        aiAnalyses: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          select: {
            id: true,
            versionNumber: true,
            predictedCategoryLabel: true,
            confidenceScore: true,
            isLowConfidence: true,
            verificationStatus: true,
            createdAt: true
          }
        }
      },
      orderBy: [{ submittedAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.document.count({ where })
  ]);

  const formatted = docs.map(({ storagePath: _hiddenPath, storedFileName: _hiddenName, ...doc }) => ({
    ...doc,
    latestAnalysis: doc.aiAnalyses[0] ?? null
  }));

  return sendSuccess(
    res,
    formatted,
    "Documents retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
}

export async function uploadDocument(req: Request, res: Response): Promise<Response> {
  if (!req.file) {
    throw badRequest("Document file is required (field name: 'file')");
  }

  const fileMeta = validateUploadedFile(req.file);
  const body = uploadDocumentBodySchema.parse(req.body);
  const parsedDocDate = parseOptionalDate(body.documentDate);

  const lgu = await prisma.lgu.findFirst({
    where: { id: body.lguId, deletedAt: null }
  });
  if (!lgu) {
    throw notFoundError("Target LGU was not found or has been archived");
  }

  const categoryId = body.categoryId || null;
  if (categoryId) {
    const cat = await prisma.documentCategory.findFirst({
      where: { id: categoryId, isActive: true }
    });
    if (!cat) {
      throw badRequest("Selected document category is invalid or inactive");
    }
  }

  const lguRequirementId = body.lguRequirementId || null;
  if (lguRequirementId) {
    const assignment = await prisma.lguRequirement.findFirst({
      where: { id: lguRequirementId, lguId: lgu.id }
    });
    if (!assignment) {
      throw badRequest("Selected LGU requirement assignment does not belong to this LGU");
    }
  }

  const duplicateMatches = await prisma.document.findMany({
    where: { fileChecksumSha256: fileMeta.sha256, deletedAt: null },
    select: { id: true, trackingNumber: true, title: true, lgu: { select: { name: true } } },
    take: 5
  });

  const savedFile = await savePrivateDocumentFile(lgu.id, fileMeta.extension, req.file.buffer);

  try {
    const createdDoc = await prisma.$transaction(async (tx) => {
      const trackingNumber = await generateTrackingNumber(tx);
      const isDemo = body.isDemo || lgu.isDemo;

      const document = await tx.document.create({
        data: {
          trackingNumber,
          title: body.title,
          description: body.description ?? null,
          lguId: lgu.id,
          categoryId,
          reportingPeriod: body.reportingPeriod ?? null,
          documentDate: parsedDocDate ?? null,
          uploadedById: req.user!.id,
          originalFileName: req.file!.originalname,
          storedFileName: savedFile.storedFileName,
          storagePath: savedFile.relativeStoragePath,
          mimeType: fileMeta.canonicalMimeType,
          fileExtension: fileMeta.extension,
          fileSizeBytes: req.file!.size,
          fileChecksumSha256: fileMeta.sha256,
          referenceNumber: body.referenceNumber ?? null,
          programName: body.programName ?? null,
          isDemo
        },
        include: {
          lgu: { select: { id: true, lguCode: true, name: true, isDemo: true } },
          category: { select: { id: true, code: true, name: true } },
          uploadedBy: { select: { id: true, fullName: true } }
        }
      });

      await tx.documentVersion.create({
        data: {
          documentId: document.id,
          versionNumber: 1,
          title: document.title,
          categoryId: document.categoryId,
          reportingPeriod: document.reportingPeriod,
          originalFileName: document.originalFileName,
          storagePath: document.storagePath,
          mimeType: document.mimeType,
          fileSizeBytes: document.fileSizeBytes,
          fileChecksumSha256: document.fileChecksumSha256,
          changeSummary: "Initial document upload",
          changedById: req.user!.id
        }
      });

      if (lguRequirementId) {
        await tx.submission.create({
          data: {
            lguRequirementId,
            documentId: document.id,
            submittedById: req.user!.id,
            status: SubmissionStatus.SUBMITTED,
            remarks: `Linked during upload (${document.trackingNumber})`
          }
        });
        await tx.lguRequirement.update({
          where: { id: lguRequirementId },
          data: { currentStatus: SubmissionStatus.SUBMITTED }
        });
      }

      await recordAuditLog({
        userId: req.user!.id,
        action: "DOCUMENT_UPLOAD",
        entityType: "document",
        entityId: document.id,
        details: {
          trackingNumber: document.trackingNumber,
          lguId: lgu.id,
          fileExtension: fileMeta.extension,
          fileSizeBytes: req.file!.size,
          isDemo
        },
        req,
        tx
      });

      await notifyRoles({
        roles: [RoleName.REVIEWER, RoleName.ADMIN],
        excludeUserId: req.user!.id,
        type: NotificationType.DOCUMENT_UPLOADED,
        title: "New Document Uploaded",
        message: `${document.trackingNumber}: "${document.title}" submitted for ${lgu.name}.`,
        entityType: "document",
        entityId: document.id,
        tx
      });

      return document;
    });

    const { storagePath: _sp, storedFileName: _sn, ...safeDoc } = createdDoc;
    return sendSuccess(
      res,
      {
        ...safeDoc,
        isDuplicateChecksum: duplicateMatches.length > 0,
        duplicateMatches
      },
      duplicateMatches.length > 0
        ? "Document uploaded securely (identical file checksum detected on existing record)"
        : "Document uploaded securely",
      201
    );
  } catch (err) {
    await fs.promises.unlink(savedFile.absolutePath).catch(() => undefined);
    throw err;
  }
}

export async function getDocumentById(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const document = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    include: {
      lgu: { select: { id: true, lguCode: true, name: true, municipality: true, province: true, isDemo: true } },
      category: { select: { id: true, code: true, name: true } },
      uploadedBy: { select: { id: true, fullName: true, username: true } },
      aiAnalyses: {
        orderBy: { versionNumber: "desc" },
        include: {
          predictedCategory: { select: { id: true, code: true, name: true } },
          verifiedCategory: { select: { id: true, code: true, name: true } },
          verifiedBy: { select: { id: true, fullName: true } }
        }
      },
      aiProcessingJobs: {
        orderBy: { createdAt: "desc" },
        take: 10
      },
      reviews: {
        orderBy: { reviewedAt: "desc" },
        include: {
          reviewer: { select: { id: true, fullName: true, role: { select: { name: true } } } }
        }
      },
      submissions: {
        include: {
          lguRequirement: {
            include: {
              requirement: { select: { id: true, code: true, title: true, dueDate: true } }
            }
          }
        }
      }
    }
  });

  if (!document) {
    throw notFoundError("Document not found");
  }

  const { storagePath: _sp, storedFileName: _sn, ...safeDoc } = document;
  return sendSuccess(res, safeDoc, "Document details retrieved");
}

export async function updateDocument(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateDocumentBodySchema.parse(req.body);
  const parsedDocDate = parseOptionalDate(data.documentDate);

  const existing = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("Document not found");
  }

  if (data.categoryId) {
    const cat = await prisma.documentCategory.findFirst({
      where: { id: data.categoryId, isActive: true }
    });
    if (!cat) {
      throw badRequest("Selected category does not exist or is inactive");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const nextVersion = existing.currentVersion + 1;
    const doc = await tx.document.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.reportingPeriod !== undefined ? { reportingPeriod: data.reportingPeriod } : {}),
        ...(parsedDocDate !== undefined ? { documentDate: parsedDocDate } : {}),
        ...(data.referenceNumber !== undefined ? { referenceNumber: data.referenceNumber } : {}),
        ...(data.programName !== undefined ? { programName: data.programName } : {}),
        ...(data.isArchived !== undefined
          ? {
              isArchived: data.isArchived,
              reviewStatus: data.isArchived ? ReviewStatus.ARCHIVED : ReviewStatus.FOR_REVIEW
            }
          : {}),
        currentVersion: nextVersion
      },
      include: {
        lgu: { select: { id: true, lguCode: true, name: true, isDemo: true } },
        category: { select: { id: true, code: true, name: true } },
        uploadedBy: { select: { id: true, fullName: true } }
      }
    });

    await tx.documentVersion.create({
      data: {
        documentId: doc.id,
        versionNumber: nextVersion,
        title: doc.title,
        categoryId: doc.categoryId,
        reportingPeriod: doc.reportingPeriod,
        originalFileName: doc.originalFileName,
        storagePath: doc.storagePath,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        fileChecksumSha256: doc.fileChecksumSha256,
        changeSummary: data.changeSummary ?? "Document metadata updated",
        changedById: req.user!.id
      }
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: "DOCUMENT_UPDATE",
      entityType: "document",
      entityId: doc.id,
      details: { updatedFields: Object.keys(data), version: nextVersion },
      req,
      tx
    });

    return doc;
  });

  const { storagePath: _sp, storedFileName: _sn, ...safeDoc } = updated;
  return sendSuccess(res, safeDoc, "Document updated successfully");
}

export async function deleteOrArchiveDocument(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const mode = req.query.mode === "archive" ? "archive" : "delete";

  if (mode === "delete" && req.user!.role !== RoleName.ADMIN) {
    throw forbidden("Only administrators can permanently soft-delete documents; personnel may archive records");
  }

  const existing = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("Document not found");
  }

  await prisma.$transaction(async (tx) => {
    if (mode === "archive") {
      await tx.document.update({
        where: { id },
        data: {
          isArchived: true,
          reviewStatus: ReviewStatus.ARCHIVED
        }
      });
    } else {
      await tx.document.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          isArchived: true
        }
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: mode === "archive" ? "DOCUMENT_ARCHIVE" : "DOCUMENT_DELETE",
      entityType: "document",
      entityId: id,
      details: { trackingNumber: existing.trackingNumber, title: existing.title },
      req,
      tx
    });
  });

  return sendSuccess(res, null, mode === "archive" ? "Document archived" : "Document deleted");
}

export async function downloadDocument(req: Request, res: Response): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const inline = req.query.inline === "1" || req.query.inline === "true";

  const doc = await prisma.document.findFirst({
    where: { id, deletedAt: null }
  });
  if (!doc) {
    throw notFoundError("Document not found");
  }

  const absolutePath = resolveSafeStoragePath(doc.storagePath);
  if (!fs.existsSync(absolutePath)) {
    throw notFoundError("Document file could not be located in private storage");
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: inline ? "DOCUMENT_PREVIEW" : "DOCUMENT_DOWNLOAD",
    entityType: "document",
    entityId: doc.id,
    details: { trackingNumber: doc.trackingNumber },
    req
  });

  const safeHeaderName = doc.originalFileName.replace(/["\r\n\\]/g, "_");
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader(
    "Content-Disposition",
    `${inline ? "inline" : "attachment"}; filename="${safeHeaderName}"`
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");

  fs.createReadStream(absolutePath).pipe(res);
}

export async function getDocumentHistory(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, trackingNumber: true, title: true }
  });
  if (!existing) {
    throw notFoundError("Document not found");
  }

  const [versions, jobs, analyses, reviews, auditLogs] = await Promise.all([
    prisma.documentVersion.findMany({
      where: { documentId: id },
      include: { changedBy: { select: { id: true, fullName: true, username: true } } },
      orderBy: { versionNumber: "desc" }
    }),
    prisma.aiProcessingJob.findMany({
      where: { documentId: id },
      orderBy: { createdAt: "desc" }
    }),
    prisma.aiAnalysis.findMany({
      where: { documentId: id },
      select: {
        id: true,
        versionNumber: true,
        predictedCategoryLabel: true,
        confidenceScore: true,
        verificationStatus: true,
        modelIdentifier: true,
        verifiedAt: true,
        createdAt: true
      },
      orderBy: { versionNumber: "desc" }
    }),
    prisma.review.findMany({
      where: { documentId: id },
      include: { reviewer: { select: { id: true, fullName: true } } },
      orderBy: { reviewedAt: "desc" }
    }),
    prisma.auditLog.findMany({
      where: { entityType: "document", entityId: id },
      include: { user: { select: { id: true, fullName: true, username: true } } },
      orderBy: { createdAt: "desc" },
      take: 50
    })
  ]);

  return sendSuccess(
    res,
    {
      document: existing,
      versions,
      aiJobs: jobs,
      aiAnalyses: analyses,
      reviews,
      auditLogs
    },
    "Document history retrieved"
  );
}

const fullTextQuerySchema = z.object({
  q: z.string().trim().min(2, "Search query must be at least 2 characters").max(200),
  lguId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

interface FullTextRow {
  id: string;
  tracking_number: string;
  title: string;
  lgu_id: string;
  lgu_name: string;
  category_name: string | null;
  processing_status: string;
  review_status: string;
  is_demo: boolean;
  submitted_at: Date;
  rank: number;
  snippet: string | null;
}

export async function searchDocumentContent(req: Request, res: Response): Promise<Response> {
  const { q, lguId, categoryId, limit } = fullTextQuerySchema.parse(req.query);

  const lguFilter = lguId ? Prisma.sql`AND d.lgu_id = ${lguId}::uuid` : Prisma.empty;
  const catFilter = categoryId ? Prisma.sql`AND d.category_id = ${categoryId}::uuid` : Prisma.empty;

  const rows = await prisma.$queryRaw<FullTextRow[]>`
    SELECT DISTINCT ON (d.id)
      d.id,
      d.tracking_number,
      d.title,
      d.lgu_id,
      l.name AS lgu_name,
      c.name AS category_name,
      d.processing_status::text,
      d.review_status::text,
      d.is_demo,
      d.submitted_at,
      ts_rank(
        to_tsvector('english', COALESCE(d.title, '') || ' ' || COALESCE(d.program_name, '') || ' ' || COALESCE(a.extracted_text, '')),
        plainto_tsquery('english', ${q})
      ) AS rank,
      ts_headline(
        'english',
        COALESCE(NULLIF(a.extracted_text, ''), d.title),
        plainto_tsquery('english', ${q}),
        'MaxWords=28, MinWords=10, StartSel=<<, StopSel=>>'
      ) AS snippet
    FROM documents d
    JOIN lgus l ON l.id = d.lgu_id
    LEFT JOIN document_categories c ON c.id = d.category_id
    LEFT JOIN LATERAL (
      SELECT extracted_text
      FROM ai_analyses aa
      WHERE aa.document_id = d.id
      ORDER BY aa.version_number DESC
      LIMIT 1
    ) a ON TRUE
    WHERE d.deleted_at IS NULL
      AND d.is_archived = FALSE
      ${lguFilter}
      ${catFilter}
      AND (
        to_tsvector('english', COALESCE(d.title, '') || ' ' || COALESCE(d.program_name, '') || ' ' || COALESCE(a.extracted_text, ''))
        @@ plainto_tsquery('english', ${q})
        OR d.tracking_number ILIKE ${`%${q}%`}
      )
    ORDER BY d.id, rank DESC
    LIMIT ${limit}
  `;

  const sorted = [...rows].sort((a, b) => Number(b.rank) - Number(a.rank));
  return sendSuccess(res, sorted, "Full-text OCR search completed");
}

export async function uploadDocumentVersion(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  if (!req.file) {
    throw badRequest("Revised document file is required (field name: 'file')");
  }

  const existing = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    include: { lgu: { select: { name: true } } }
  });
  if (!existing) {
    throw notFoundError("Document not found");
  }

  const changeSummary =
    typeof req.body?.changeSummary === "string" && req.body.changeSummary.trim()
      ? req.body.changeSummary.trim().slice(0, 250)
      : "Uploaded revised document file";

  const fileMeta = validateUploadedFile(req.file);
  const savedFile = await savePrivateDocumentFile(existing.lguId, fileMeta.extension, req.file.buffer);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const nextVersion = existing.currentVersion + 1;
      const doc = await tx.document.update({
        where: { id },
        data: {
          originalFileName: req.file!.originalname,
          storedFileName: savedFile.storedFileName,
          storagePath: savedFile.relativeStoragePath,
          mimeType: fileMeta.canonicalMimeType,
          fileExtension: fileMeta.extension,
          fileSizeBytes: req.file!.size,
          fileChecksumSha256: fileMeta.sha256,
          currentVersion: nextVersion,
          processingStatus: ProcessingStatus.PENDING,
          reviewStatus: ReviewStatus.FOR_REVIEW,
          isArchived: false
        },
        include: {
          lgu: { select: { id: true, lguCode: true, name: true, isDemo: true } },
          category: { select: { id: true, code: true, name: true } }
        }
      });

      await tx.documentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: nextVersion,
          title: doc.title,
          categoryId: doc.categoryId,
          reportingPeriod: doc.reportingPeriod,
          originalFileName: doc.originalFileName,
          storagePath: doc.storagePath,
          mimeType: doc.mimeType,
          fileSizeBytes: doc.fileSizeBytes,
          fileChecksumSha256: doc.fileChecksumSha256,
          changeSummary,
          changedById: req.user!.id
        }
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: "DOCUMENT_VERSION_UPLOAD",
        entityType: "document",
        entityId: doc.id,
        details: { trackingNumber: doc.trackingNumber, versionNumber: nextVersion, changeSummary },
        req,
        tx
      });

      await notifyRoles({
        roles: [RoleName.REVIEWER, RoleName.ADMIN],
        excludeUserId: req.user!.id,
        type: NotificationType.DOCUMENT_NEEDS_REVIEW,
        title: "Document Revision Uploaded",
        message: `${doc.trackingNumber} updated to v${nextVersion} (${existing.lgu.name}): ${changeSummary}`,
        entityType: "document",
        entityId: doc.id,
        tx
      });

      return doc;
    });

    const { storagePath: _sp, storedFileName: _sn, ...safeDoc } = updated;
    return sendSuccess(res, safeDoc, `Uploaded revision v${updated.currentVersion}`, 201);
  } catch (err) {
    await fs.promises.unlink(savedFile.absolutePath).catch(() => undefined);
    throw err;
  }
}

export async function downloadDocumentVersion(req: Request, res: Response): Promise<void> {
  const { id } = uuidParamSchema.parse(req.params);
  const versionNumber = Number.parseInt(String(req.params.versionNumber), 10);
  if (Number.isNaN(versionNumber) || versionNumber < 1) {
    throw badRequest("Invalid version number");
  }

  const version = await prisma.documentVersion.findFirst({
    where: {
      documentId: id,
      versionNumber,
      document: { deletedAt: null }
    },
    include: { document: { select: { trackingNumber: true } } }
  });
  if (!version) {
    throw notFoundError("Document version not found");
  }

  const absolutePath = resolveSafeStoragePath(version.storagePath);
  if (!fs.existsSync(absolutePath)) {
    throw notFoundError("Historical version file could not be located in private storage");
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "DOCUMENT_VERSION_DOWNLOAD",
    entityType: "document",
    entityId: id,
    details: { trackingNumber: version.document.trackingNumber, versionNumber },
    req
  });

  const safeHeaderName = `v${versionNumber}-${version.originalFileName.replace(/["\r\n\\]/g, "_")}`;
  res.setHeader("Content-Type", version.mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${safeHeaderName}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(absolutePath).pipe(res);
}

export async function verifyDocumentIntegrity(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const doc = await prisma.document.findFirst({
    where: { id, deletedAt: null }
  });
  if (!doc) {
    throw notFoundError("Document not found");
  }

  const absolutePath = resolveSafeStoragePath(doc.storagePath);
  if (!fs.existsSync(absolutePath)) {
    throw notFoundError("Document file missing from private storage");
  }

  const fileBuffer = await fs.promises.readFile(absolutePath);
  const actualSha256 = crypto.createHash("sha256").update(fileBuffer).digest("hex");
  const verified = actualSha256 === doc.fileChecksumSha256 && fileBuffer.length === doc.fileSizeBytes;

  await recordAuditLog({
    userId: req.user!.id,
    action: "DOCUMENT_INTEGRITY_CHECK",
    entityType: "document",
    entityId: doc.id,
    details: { trackingNumber: doc.trackingNumber, verified, expectedSha256: doc.fileChecksumSha256, actualSha256 },
    req
  });

  return sendSuccess(
    res,
    {
      documentId: doc.id,
      trackingNumber: doc.trackingNumber,
      verified,
      expectedSha256: doc.fileChecksumSha256,
      actualSha256,
      expectedBytes: doc.fileSizeBytes,
      actualBytes: fileBuffer.length,
      checkedAt: new Date().toISOString()
    },
    verified ? "File integrity verified (SHA-256 matches database record)" : "Integrity mismatch detected!"
  );
}
