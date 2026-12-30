import { Request, Response } from "express";
import { AssistancePriority, AssistanceStatus, NotificationType, Prisma, RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { isAdminTierRole } from "../middleware/auth";
import { recordAuditLog } from "../services/auditService";
import { notifyRoles, notifyUsers } from "../services/notificationService";
import { badRequest, forbidden, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, paginationQuerySchema, uuidParamSchema } from "../validators/common";

const listAssistanceQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(AssistanceStatus).optional(),
  priority: z.nativeEnum(AssistancePriority).optional(),
  lguId: z.string().uuid().optional(),
  officeId: z.string().uuid().optional(),
  assignedToId: z.string().uuid().optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

const createAssistanceSchema = z.object({
  title: z.string().trim().min(3).max(200),
  requestType: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(5000),
  lguId: z.string().uuid("Valid LGU is required"),
  officeId: z.string().uuid().nullable().optional(),
  priority: z.nativeEnum(AssistancePriority).default(AssistancePriority.NORMAL),
  requestedAmount: z.coerce.number().min(0).max(999_999_999_999).nullable().optional(),
  targetDate: z.string().nullable().optional(),
  remarks: z.string().trim().max(2000).nullable().optional(),
  submitImmediately: z.boolean().default(false),
  documentIds: z.array(z.string().uuid()).optional(),
  isDemo: z.boolean().default(false)
});

const updateAssistanceSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  requestType: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(5).max(5000).optional(),
  lguId: z.string().uuid().optional(),
  officeId: z.string().uuid().nullable().optional(),
  priority: z.nativeEnum(AssistancePriority).optional(),
  requestedAmount: z.coerce.number().min(0).max(999_999_999_999).nullable().optional(),
  targetDate: z.string().nullable().optional(),
  remarks: z.string().trim().max(2000).nullable().optional(),
  recommendations: z.string().trim().max(2000).nullable().optional()
});

const attachDocumentSchema = z.object({
  documentId: z.string().uuid("Valid documentId is required"),
  label: z.string().trim().max(120).optional()
});

const assignAssistanceSchema = z.object({
  assignedToId: z.string().uuid("Valid assignee user ID is required"),
  notes: z.string().trim().max(1000).optional()
});

const transitionStatusSchema = z.object({
  status: z.nativeEnum(AssistanceStatus),
  remarks: z.string().trim().max(2000).optional(),
  recommendations: z.string().trim().max(2000).optional()
});

async function generateReferenceNumber(isDemo: boolean): Promise<string> {
  const year = new Date().getUTCFullYear();
  const setting = await prisma.systemSetting.findUnique({ where: { key: "assistancePrefix" } });
  const configured =
    setting && typeof setting.value === "object" && setting.value && "prefix" in setting.value
      ? String((setting.value as { prefix: unknown }).prefix)
      : "DILG-AR";
  const prefix = isDemo ? `DEMO-AR-${year}` : `${configured}-${year}`;

  const existingCount = await prisma.assistanceRequest.count({
    where: { referenceNumber: { startsWith: `${prefix}-` } }
  });

  for (let offset = 1; offset <= 25; offset += 1) {
    const seq = String(existingCount + offset).padStart(4, "0");
    const candidate = `${prefix}-${seq}`;
    const clash = await prisma.assistanceRequest.findUnique({
      where: { referenceNumber: candidate },
      select: { id: true }
    });
    if (!clash) return candidate;
  }

  return `${prefix}-${Date.now().toString().slice(-6)}`;
}

const requestListInclude = {
  lgu: { select: { id: true, lguCode: true, name: true, municipality: true, isDemo: true } },
  office: { select: { id: true, officeCode: true, name: true, officeLevel: true } },
  submittedBy: { select: { id: true, fullName: true, positionTitle: true } },
  assignedTo: { select: { id: true, fullName: true, positionTitle: true } },
  reviewedBy: { select: { id: true, fullName: true, positionTitle: true } },
  approvedBy: { select: { id: true, fullName: true, positionTitle: true } },
  _count: { select: { documents: true, history: true } }
} satisfies Prisma.AssistanceRequestInclude;

export async function listAssistanceRequests(req: Request, res: Response): Promise<Response> {
  const query = listAssistanceQuerySchema.parse(req.query);
  const where: Prisma.AssistanceRequestWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.lguId ? { lguId: query.lguId } : {}),
    ...(query.officeId ? { officeId: query.officeId } : {}),
    ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { referenceNumber: { contains: query.search, mode: "insensitive" } },
            { title: { contains: query.search, mode: "insensitive" } },
            { requestType: { contains: query.search, mode: "insensitive" } },
            { lgu: { name: { contains: query.search, mode: "insensitive" } } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await prisma.$transaction([
    prisma.assistanceRequest.findMany({
      where,
      include: requestListInclude,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.assistanceRequest.count({ where })
  ]);

  return sendSuccess(
    res,
    items,
    "Assistance requests retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
}

export async function getAssistanceRequestById(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const item = await prisma.assistanceRequest.findUnique({
    where: { id },
    include: {
      ...requestListInclude,
      documents: {
        include: {
          document: {
            select: {
              id: true,
              trackingNumber: true,
              title: true,
              originalFileName: true,
              mimeType: true,
              fileSizeBytes: true,
              processingStatus: true,
              reviewStatus: true,
              isDemo: true
            }
          }
        },
        orderBy: { createdAt: "desc" }
      },
      history: {
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              positionTitle: true,
              role: { select: { name: true, displayName: true } }
            }
          }
        },
        orderBy: { createdAt: "desc" }
      }
    }
  });

  if (!item) {
    throw notFoundError("Assistance request not found");
  }

  return sendSuccess(res, item, "Assistance request details retrieved");
}

export async function createAssistanceRequest(req: Request, res: Response): Promise<Response> {
  const data = createAssistanceSchema.parse(req.body);

  const lgu = await prisma.lgu.findFirst({ where: { id: data.lguId, deletedAt: null } });
  if (!lgu) {
    throw badRequest("Selected LGU does not exist");
  }

  if (data.officeId) {
    const office = await prisma.office.findUnique({ where: { id: data.officeId } });
    if (!office) throw badRequest("Selected office does not exist");
  }

  if (data.documentIds && data.documentIds.length > 0) {
    const foundDocs = await prisma.document.count({
      where: { id: { in: data.documentIds }, deletedAt: null }
    });
    if (foundDocs !== data.documentIds.length) {
      throw badRequest("One or more supporting documents were not found");
    }
  }

  const isDemoRecord = data.isDemo || lgu.isDemo;
  const referenceNumber = await generateReferenceNumber(isDemoRecord);
  const initialStatus = data.submitImmediately ? AssistanceStatus.SUBMITTED : AssistanceStatus.DRAFT;

  const created = await prisma.$transaction(async (tx) => {
    const requestRecord = await tx.assistanceRequest.create({
      data: {
        referenceNumber,
        title: data.title,
        requestType: data.requestType,
        description: data.description,
        lguId: data.lguId,
        officeId: data.officeId ?? lgu.assignedOfficeId ?? null,
        submittedById: req.user!.id,
        status: initialStatus,
        priority: data.priority,
        requestedAmount: data.requestedAmount ?? null,
        targetDate: data.targetDate ? new Date(data.targetDate) : null,
        remarks: data.remarks ?? null,
        submittedAt: data.submitImmediately ? new Date() : null,
        isDemo: isDemoRecord
      },
      include: requestListInclude
    });

    if (data.documentIds && data.documentIds.length > 0) {
      await tx.requestDocument.createMany({
        data: data.documentIds.map((documentId) => ({
          requestId: requestRecord.id,
          documentId
        }))
      });
    }

    await tx.assistanceRequestHistory.create({
      data: {
        requestId: requestRecord.id,
        actorId: req.user!.id,
        fromStatus: null,
        toStatus: initialStatus,
        action: data.submitImmediately ? "REQUEST_SUBMITTED" : "REQUEST_DRAFT_CREATED",
        notes: data.remarks ?? `Created assistance request ${referenceNumber}.`
      }
    });

    return requestRecord;
  });

  if (data.submitImmediately) {
    await notifyRoles({
      roles: [RoleName.ADMIN, RoleName.REVIEWER, RoleName.APPROVING_OFFICER],
      excludeUserId: req.user!.id,
      type: NotificationType.ASSISTANCE_SUBMITTED,
      title: `Assistance Request Submitted: ${created.referenceNumber}`,
      message: `${created.title} (${lgu.name}) awaits assignment/review.`,
      entityType: "assistance_request",
      entityId: created.id
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_CREATE",
    entityType: "assistance_request",
    entityId: created.id,
    details: { referenceNumber: created.referenceNumber, status: created.status, lguId: created.lguId },
    req
  });

  return sendSuccess(res, created, "Assistance request created successfully", 201);
}

export async function updateAssistanceRequest(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateAssistanceSchema.parse(req.body);

  const existing = await prisma.assistanceRequest.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Assistance request not found");
  }

  if (
    existing.status === AssistanceStatus.COMPLETED ||
    existing.status === AssistanceStatus.REJECTED
  ) {
    throw badRequest(`Cannot edit assistance request in final status ${existing.status}`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.assistanceRequest.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.requestType !== undefined ? { requestType: data.requestType } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.lguId !== undefined ? { lguId: data.lguId } : {}),
        ...(data.officeId !== undefined ? { officeId: data.officeId } : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.requestedAmount !== undefined ? { requestedAmount: data.requestedAmount } : {}),
        ...(data.targetDate !== undefined ? { targetDate: data.targetDate ? new Date(data.targetDate) : null } : {}),
        ...(data.remarks !== undefined ? { remarks: data.remarks } : {}),
        ...(data.recommendations !== undefined ? { recommendations: data.recommendations } : {})
      },
      include: requestListInclude
    });

    await tx.assistanceRequestHistory.create({
      data: {
        requestId: id,
        actorId: req.user!.id,
        fromStatus: existing.status,
        toStatus: existing.status,
        action: "REQUEST_UPDATED",
        notes: `Updated fields: ${Object.keys(data).join(", ")}`
      }
    });

    return rec;
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_UPDATE",
    entityType: "assistance_request",
    entityId: id,
    details: { updatedFields: Object.keys(data) },
    req
  });

  return sendSuccess(res, updated, "Assistance request updated successfully");
}

export async function submitAssistanceRequest(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.assistanceRequest.findUnique({
    where: { id },
    include: { lgu: { select: { name: true } } }
  });
  if (!existing) throw notFoundError("Assistance request not found");

  if (
    existing.status !== AssistanceStatus.DRAFT &&
    existing.status !== AssistanceStatus.FOR_COMPLIANCE
  ) {
    throw badRequest(`Cannot submit assistance request from status '${existing.status}'`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.assistanceRequest.update({
      where: { id },
      data: {
        status: AssistanceStatus.SUBMITTED,
        submittedAt: existing.submittedAt ?? new Date()
      },
      include: requestListInclude
    });

    await tx.assistanceRequestHistory.create({
      data: {
        requestId: id,
        actorId: req.user!.id,
        fromStatus: existing.status,
        toStatus: AssistanceStatus.SUBMITTED,
        action: "REQUEST_SUBMITTED",
        notes: "Submitted assistance request for DILG processing."
      }
    });

    return rec;
  });

  await notifyRoles({
    roles: [RoleName.ADMIN, RoleName.REVIEWER, RoleName.APPROVING_OFFICER],
    excludeUserId: req.user!.id,
    type: NotificationType.ASSISTANCE_SUBMITTED,
    title: `Assistance Request Submitted: ${updated.referenceNumber}`,
    message: `${updated.title} (${existing.lgu.name}) was submitted for processing.`,
    entityType: "assistance_request",
    entityId: id
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_SUBMIT",
    entityType: "assistance_request",
    entityId: id,
    details: { referenceNumber: updated.referenceNumber, fromStatus: existing.status },
    req
  });

  return sendSuccess(res, updated, "Assistance request submitted");
}

export async function assignAssistanceRequest(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const body = assignAssistanceSchema.parse(req.body);

  const [existing, assignee] = await Promise.all([
    prisma.assistanceRequest.findUnique({ where: { id } }),
    prisma.user.findFirst({ where: { id: body.assignedToId, isActive: true } })
  ]);
  if (!existing) throw notFoundError("Assistance request not found");
  if (!assignee) throw badRequest("Assigned personnel must be an active user");

  const nextStatus =
    existing.status === AssistanceStatus.SUBMITTED
      ? AssistanceStatus.UNDER_REVIEW
      : existing.status;

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.assistanceRequest.update({
      where: { id },
      data: {
        assignedToId: assignee.id,
        status: nextStatus
      },
      include: requestListInclude
    });

    await tx.assistanceRequestHistory.create({
      data: {
        requestId: id,
        actorId: req.user!.id,
        fromStatus: existing.status,
        toStatus: nextStatus,
        action: "PERSONNEL_ASSIGNED",
        notes: body.notes
          ? `${body.notes} (Assigned to ${assignee.fullName})`
          : `Assigned to ${assignee.fullName}`
      }
    });

    return rec;
  });

  if (assignee.id !== req.user!.id) {
    await notifyUsers({
      userIds: [assignee.id],
      type: NotificationType.ASSISTANCE_STATUS_CHANGED,
      title: `Assigned Assistance Request: ${updated.referenceNumber}`,
      message: `You were assigned to process "${updated.title}".`,
      entityType: "assistance_request",
      entityId: id
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_ASSIGN",
    entityType: "assistance_request",
    entityId: id,
    details: { assignedToId: assignee.id, assigneeName: assignee.fullName },
    req
  });

  return sendSuccess(res, updated, "Assistance request assigned successfully");
}

export async function transitionAssistanceStatus(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const body = transitionStatusSchema.parse(req.body);

  const existing = await prisma.assistanceRequest.findUnique({ where: { id } });
  if (!existing) throw notFoundError("Assistance request not found");

  const approvalStatuses: AssistanceStatus[] = [
    AssistanceStatus.APPROVED,
    AssistanceStatus.REJECTED,
    AssistanceStatus.COMPLETED
  ];
  if (approvalStatuses.includes(body.status)) {
    const canApprove =
      isAdminTierRole(req.user!.role) ||
      req.user!.roles.includes(RoleName.APPROVING_OFFICER) ||
      req.user!.permissions.includes("assistance.approve");
    if (!canApprove) {
      throw forbidden("Only Approving Officers or Administrators may approve, reject, or complete requests");
    }
  }

  if (body.status === AssistanceStatus.COMPLETED && existing.status !== AssistanceStatus.APPROVED) {
    throw badRequest("Only an APPROVED assistance request can be marked as COMPLETED");
  }

  if (body.status === AssistanceStatus.REJECTED && !body.remarks?.trim()) {
    throw badRequest("Remarks/reason are required when rejecting an assistance request");
  }

  const now = new Date();
  const updateData: Prisma.AssistanceRequestUncheckedUpdateInput = {
    status: body.status,
    ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
    ...(body.recommendations !== undefined ? { recommendations: body.recommendations } : {})
  };

  if (
    body.status === AssistanceStatus.UNDER_REVIEW ||
    body.status === AssistanceStatus.FOR_COMPLIANCE
  ) {
    updateData.reviewedById = req.user!.id;
    updateData.reviewedAt = now;
  } else if (
    body.status === AssistanceStatus.APPROVED ||
    body.status === AssistanceStatus.REJECTED
  ) {
    updateData.approvedById = req.user!.id;
    updateData.approvedAt = now;
  } else if (body.status === AssistanceStatus.COMPLETED) {
    updateData.completedAt = now;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.assistanceRequest.update({
      where: { id },
      data: updateData,
      include: requestListInclude
    });

    await tx.assistanceRequestHistory.create({
      data: {
        requestId: id,
        actorId: req.user!.id,
        fromStatus: existing.status,
        toStatus: body.status,
        action: `STATUS_${body.status}`,
        notes: body.remarks ?? `Status transitioned to ${body.status}.`
      }
    });

    return rec;
  });

  if (existing.submittedById !== req.user!.id) {
    await notifyUsers({
      userIds: [existing.submittedById],
      type: NotificationType.ASSISTANCE_STATUS_CHANGED,
      title: `${updated.referenceNumber}: Status updated to ${body.status}`,
      message: body.remarks || `${updated.title} is now ${body.status}.`,
      entityType: "assistance_request",
      entityId: id
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: `ASSISTANCE_${body.status}`,
    entityType: "assistance_request",
    entityId: id,
    details: {
      referenceNumber: updated.referenceNumber,
      fromStatus: existing.status,
      toStatus: body.status,
      remarks: body.remarks
    },
    req
  });

  return sendSuccess(res, updated, `Assistance request marked as ${body.status}`);
}

export async function attachDocumentToRequest(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const body = attachDocumentSchema.parse(req.body);

  const [requestRecord, docRecord] = await Promise.all([
    prisma.assistanceRequest.findUnique({ where: { id } }),
    prisma.document.findFirst({ where: { id: body.documentId, deletedAt: null } })
  ]);

  if (!requestRecord) throw notFoundError("Assistance request not found");
  if (!docRecord) throw badRequest("Referenced document was not found");

  const linked = await prisma.requestDocument.upsert({
    where: {
      requestId_documentId: {
        requestId: id,
        documentId: body.documentId
      }
    },
    update: { label: body.label ?? null },
    create: {
      requestId: id,
      documentId: body.documentId,
      label: body.label ?? null
    },
    include: {
      document: {
        select: {
          id: true,
          trackingNumber: true,
          title: true,
          originalFileName: true,
          mimeType: true,
          processingStatus: true,
          reviewStatus: true
        }
      }
    }
  });

  await prisma.assistanceRequestHistory.create({
    data: {
      requestId: id,
      actorId: req.user!.id,
      fromStatus: requestRecord.status,
      toStatus: requestRecord.status,
      action: "SUPPORTING_DOCUMENT_ATTACHED",
      notes: `Attached ${docRecord.trackingNumber} (${docRecord.title}).`
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_ATTACH_DOCUMENT",
    entityType: "assistance_request",
    entityId: id,
    details: { documentId: docRecord.id, trackingNumber: docRecord.trackingNumber },
    req
  });

  return sendSuccess(res, linked, "Supporting document attached", 201);
}

export async function removeDocumentFromRequest(req: Request, res: Response): Promise<Response> {
  const id = uuidParamSchema.parse({ id: req.params.id }).id;
  const documentId = uuidParamSchema.parse({ id: req.params.documentId }).id;

  await prisma.requestDocument.deleteMany({
    where: { requestId: id, documentId }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ASSISTANCE_REMOVE_DOCUMENT",
    entityType: "assistance_request",
    entityId: id,
    details: { documentId },
    req
  });

  return sendSuccess(res, null, "Supporting document unlinked");
}
