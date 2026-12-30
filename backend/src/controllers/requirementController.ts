import { Request, Response } from "express";
import { LguStatus, NotificationType, Prisma, RoleName, SubmissionStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notifyRoles } from "../services/notificationService";
import { badRequest, forbidden, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, uuidParamSchema } from "../validators/common";
import {
  createRequirementSchema,
  createSubmissionSchema,
  listRequirementsQuerySchema,
  listSubmissionsQuerySchema,
  updateRequirementSchema,
  updateSubmissionStatusSchema
} from "../validators/phase7Validator";

const REVIEW_ONLY_SUBMISSION_STATUSES: SubmissionStatus[] = [
  SubmissionStatus.REVIEWED,
  SubmissionStatus.ACCEPTED,
  SubmissionStatus.NEEDS_REVISION,
  SubmissionStatus.ARCHIVED
];

export async function listRequirements(req: Request, res: Response): Promise<Response> {
  const query = listRequirementsQuerySchema.parse(req.query);
  const where: Prisma.RequirementWhereInput = {
    deletedAt: null,
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.frequency ? { frequency: query.frequency } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { title: { contains: query.search, mode: "insensitive" } },
            { reportingPeriod: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await prisma.$transaction([
    prisma.requirement.findMany({
      where,
      include: {
        category: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
        lguRequirements: {
          select: {
            id: true,
            lguId: true,
            currentStatus: true,
            customDueDate: true,
            lgu: { select: { id: true, name: true, lguCode: true, isDemo: true } }
          }
        }
      },
      orderBy: [{ dueDate: "asc" }],
      skip,
      take: query.limit
    }),
    prisma.requirement.count({ where })
  ]);

  const formatted = items.map((reqItem) => {
    const totalAssigned = reqItem.lguRequirements.length;
    const missingCount = reqItem.lguRequirements.filter(
      (a) => a.currentStatus === SubmissionStatus.NOT_SUBMITTED
    ).length;
    const acceptedCount = reqItem.lguRequirements.filter(
      (a) => a.currentStatus === SubmissionStatus.ACCEPTED
    ).length;
    return {
      ...reqItem,
      stats: {
        totalAssigned,
        submittedCount: totalAssigned - missingCount,
        missingCount,
        acceptedCount
      }
    };
  });

  return sendSuccess(
    res,
    formatted,
    "Requirements retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
}

export async function createRequirement(req: Request, res: Response): Promise<Response> {
  const data = createRequirementSchema.parse(req.body);
  const dueDate = new Date(data.dueDate);
  if (Number.isNaN(dueDate.getTime())) {
    throw badRequest("Invalid dueDate format");
  }

  let targetLguIds = data.lguIds ?? [];
  if (data.assignAllActiveLgus) {
    const activeLgus = await prisma.lgu.findMany({
      where: { deletedAt: null, status: LguStatus.ACTIVE },
      select: { id: true }
    });
    targetLguIds = activeLgus.map((l) => l.id);
  }

  const created = await prisma.$transaction(async (tx) => {
    const requirement = await tx.requirement.create({
      data: {
        code: data.code,
        title: data.title,
        description: data.description ?? null,
        categoryId: data.categoryId ?? null,
        frequency: data.frequency,
        reportingPeriod: data.reportingPeriod ?? null,
        dueDate,
        isActive: data.isActive,
        isDemo: data.isDemo,
        createdById: req.user!.id
      }
    });

    if (targetLguIds.length > 0) {
      await tx.lguRequirement.createMany({
        data: Array.from(new Set(targetLguIds)).map((lguId) => ({
          requirementId: requirement.id,
          lguId,
          currentStatus: SubmissionStatus.NOT_SUBMITTED
        })),
        skipDuplicates: true
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: "REQUIREMENT_CREATE",
      entityType: "requirement",
      entityId: requirement.id,
      details: { code: requirement.code, assignedLgus: targetLguIds.length },
      req,
      tx
    });

    const daysUntilDue = (dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysUntilDue <= 14 && daysUntilDue >= -1) {
      await notifyRoles({
        roles: [RoleName.DILG_PERSONNEL, RoleName.REVIEWER],
        type: NotificationType.DEADLINE_APPROACHING,
        title: "Submission Deadline Approaching",
        message: `${requirement.code}: "${requirement.title}" is due on ${dueDate.toISOString().slice(0, 10)}.`,
        entityType: "requirement",
        entityId: requirement.id,
        tx
      });
    }

    return requirement;
  });

  return sendSuccess(res, created, "Submission requirement created", 201);
}

export async function updateRequirement(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateRequirementSchema.parse(req.body);

  const existing = await prisma.requirement.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("Requirement not found");
  }

  let parsedDueDate: Date | undefined;
  if (data.dueDate !== undefined) {
    parsedDueDate = new Date(data.dueDate);
    if (Number.isNaN(parsedDueDate.getTime())) {
      throw badRequest("Invalid dueDate format");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const reqRecord = await tx.requirement.update({
      where: { id },
      data: {
        ...(data.code !== undefined ? { code: data.code } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
        ...(data.reportingPeriod !== undefined ? { reportingPeriod: data.reportingPeriod } : {}),
        ...(parsedDueDate !== undefined ? { dueDate: parsedDueDate } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.isDemo !== undefined ? { isDemo: data.isDemo } : {})
      }
    });

    if (data.lguIds && data.lguIds.length > 0) {
      await tx.lguRequirement.createMany({
        data: Array.from(new Set(data.lguIds)).map((lguId) => ({
          requirementId: id,
          lguId,
          currentStatus: SubmissionStatus.NOT_SUBMITTED
        })),
        skipDuplicates: true
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: "REQUIREMENT_UPDATE",
      entityType: "requirement",
      entityId: id,
      details: { updatedFields: Object.keys(data) },
      req,
      tx
    });

    return reqRecord;
  });

  return sendSuccess(res, updated, "Submission requirement updated");
}

export async function deleteRequirement(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.requirement.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("Requirement not found");
  }

  await prisma.$transaction(async (tx) => {
    await tx.requirement.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false }
    });
    await recordAuditLog({
      userId: req.user!.id,
      action: "REQUIREMENT_ARCHIVE",
      entityType: "requirement",
      entityId: id,
      details: { code: existing.code },
      req,
      tx
    });
  });

  return sendSuccess(res, null, "Requirement archived");
}

export async function listSubmissions(req: Request, res: Response): Promise<Response> {
  const query = listSubmissionsQuerySchema.parse(req.query);
  const where: Prisma.LguRequirementWhereInput = {
    requirement: { deletedAt: null },
    lgu: { deletedAt: null },
    ...(query.requirementId ? { requirementId: query.requirementId } : {}),
    ...(query.lguId ? { lguId: query.lguId } : {}),
    ...(query.status ? { currentStatus: query.status } : {}),
    ...(query.onlyMissing === "true" ? { currentStatus: SubmissionStatus.NOT_SUBMITTED } : {}),
    ...(query.search
      ? {
          OR: [
            { lgu: { name: { contains: query.search, mode: "insensitive" } } },
            { requirement: { title: { contains: query.search, mode: "insensitive" } } },
            { requirement: { code: { contains: query.search, mode: "insensitive" } } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [assignments, total] = await prisma.$transaction([
    prisma.lguRequirement.findMany({
      where,
      include: {
        lgu: { select: { id: true, lguCode: true, name: true, municipality: true, isDemo: true } },
        requirement: {
          select: {
            id: true,
            code: true,
            title: true,
            frequency: true,
            reportingPeriod: true,
            dueDate: true,
            isDemo: true,
            category: { select: { id: true, name: true } }
          }
        },
        submissions: {
          orderBy: { submittedAt: "desc" },
          include: {
            document: {
              select: {
                id: true,
                trackingNumber: true,
                title: true,
                processingStatus: true,
                reviewStatus: true
              }
            },
            submittedBy: { select: { id: true, fullName: true } },
            updatedBy: { select: { id: true, fullName: true } }
          }
        }
      },
      orderBy: [{ requirement: { dueDate: "asc" } }, { lgu: { name: "asc" } }],
      skip,
      take: query.limit
    }),
    prisma.lguRequirement.count({ where })
  ]);

  const now = Date.now();
  const formatted = assignments.map((item) => {
    const effectiveDue = item.customDueDate ?? item.requirement.dueDate;
    const daysLeft = Math.ceil((effectiveDue.getTime() - now) / (1000 * 60 * 60 * 24));
    const isMissing = item.currentStatus === SubmissionStatus.NOT_SUBMITTED;
    return {
      ...item,
      effectiveDueDate: effectiveDue,
      daysRemaining: daysLeft,
      isOverdue: isMissing && daysLeft < 0,
      isDueSoon: isMissing && daysLeft >= 0 && daysLeft <= 14,
      latestSubmission: item.submissions[0] ?? null
    };
  });

  return sendSuccess(
    res,
    formatted,
    "Submissions tracking records retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
}

export async function createSubmission(req: Request, res: Response): Promise<Response> {
  const data = createSubmissionSchema.parse(req.body);
  if (
    REVIEW_ONLY_SUBMISSION_STATUSES.includes(data.status) &&
    req.user!.role === RoleName.DILG_PERSONNEL
  ) {
    throw forbidden("Only Reviewers or Administrators can mark submissions as Reviewed, Accepted, Needs Revision, or Archived");
  }

  const assignment = await prisma.lguRequirement.findUnique({
    where: { id: data.lguRequirementId },
    include: { requirement: true, lgu: true }
  });
  if (!assignment) {
    throw notFoundError("LGU requirement assignment not found");
  }

  if (data.documentId) {
    const doc = await prisma.document.findFirst({
      where: { id: data.documentId, deletedAt: null }
    });
    if (!doc) {
      throw notFoundError("Referenced document not found");
    }
    if (doc.lguId !== assignment.lguId) {
      throw badRequest("Selected document belongs to a different LGU");
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const submission = await tx.submission.create({
      data: {
        lguRequirementId: data.lguRequirementId,
        documentId: data.documentId ?? null,
        submittedById: req.user!.id,
        status: data.status,
        remarks: data.remarks ?? null,
        updatedById: req.user!.id
      },
      include: {
        document: { select: { id: true, trackingNumber: true, title: true } }
      }
    });

    await tx.lguRequirement.update({
      where: { id: data.lguRequirementId },
      data: {
        currentStatus: data.status,
        ...(data.remarks ? { notes: data.remarks } : {})
      }
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: "SUBMISSION_RECORD",
      entityType: "submission",
      entityId: submission.id,
      details: {
        lguId: assignment.lguId,
        requirementId: assignment.requirementId,
        documentId: data.documentId ?? null,
        status: data.status
      },
      req,
      tx
    });

    await notifyRoles({
      roles: [RoleName.REVIEWER, RoleName.ADMIN],
      excludeUserId: req.user!.id,
      type: NotificationType.DOCUMENT_NEEDS_REVIEW,
      title: "Submission Recorded",
      message: `${assignment.lgu.name} recorded submission for ${assignment.requirement.code} (${data.status}).`,
      entityType: "submission",
      entityId: submission.id,
      tx
    });

    return submission;
  });

  return sendSuccess(res, created, "Submission recorded", 201);
}

export async function updateSubmissionStatus(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateSubmissionStatusSchema.parse(req.body);

  if (
    REVIEW_ONLY_SUBMISSION_STATUSES.includes(data.status) &&
    req.user!.role === RoleName.DILG_PERSONNEL
  ) {
    throw forbidden("Only Reviewers or Administrators can transition submissions to Reviewed, Accepted, Needs Revision, or Archived");
  }

  // Allow targeting either a Submission ID or an LguRequirement assignment ID
  const existingSub = await prisma.submission.findUnique({
    where: { id },
    include: { lguRequirement: { include: { lgu: true, requirement: true } } }
  });

  if (existingSub) {
    const updated = await prisma.$transaction(async (tx) => {
      const sub = await tx.submission.update({
        where: { id },
        data: {
          status: data.status,
          ...(data.remarks !== undefined ? { remarks: data.remarks } : {}),
          ...(data.documentId !== undefined ? { documentId: data.documentId } : {}),
          updatedById: req.user!.id
        }
      });

      await tx.lguRequirement.update({
        where: { id: existingSub.lguRequirementId },
        data: {
          currentStatus: data.status,
          ...(data.remarks !== undefined ? { notes: data.remarks } : {})
        }
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: "SUBMISSION_STATUS_CHANGE",
        entityType: "submission",
        entityId: sub.id,
        details: {
          previousStatus: existingSub.status,
          newStatus: data.status,
          remarks: data.remarks ?? null
        },
        req,
        tx
      });

      return sub;
    });

    return sendSuccess(res, updated, "Submission status updated");
  }

  const assignment = await prisma.lguRequirement.findUnique({
    where: { id },
    include: { lgu: true, requirement: true }
  });
  if (!assignment) {
    throw notFoundError("Submission or LGU requirement assignment not found");
  }

  const updatedAssignment = await prisma.$transaction(async (tx) => {
    const sub = await tx.submission.create({
      data: {
        lguRequirementId: assignment.id,
        documentId: data.documentId ?? null,
        submittedById: req.user!.id,
        status: data.status,
        remarks: data.remarks ?? null,
        updatedById: req.user!.id
      }
    });

    await tx.lguRequirement.update({
      where: { id: assignment.id },
      data: {
        currentStatus: data.status,
        ...(data.remarks !== undefined ? { notes: data.remarks } : {})
      }
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: "SUBMISSION_STATUS_CHANGE",
      entityType: "lgu_requirement",
      entityId: assignment.id,
      details: {
        previousStatus: assignment.currentStatus,
        newStatus: data.status,
        remarks: data.remarks ?? null
      },
      req,
      tx
    });

    return sub;
  });

  return sendSuccess(res, updatedAssignment, "Assignment submission status updated");
}

export async function getComplianceMatrix(req: Request, res: Response): Promise<Response> {
  const isDemoFilter =
    req.query.isDemo === "true" ? true : req.query.isDemo === "false" ? false : undefined;

  const [lgus, requirements, assignments] = await Promise.all([
    prisma.lgu.findMany({
      where: {
        deletedAt: null,
        status: LguStatus.ACTIVE,
        ...(isDemoFilter !== undefined ? { isDemo: isDemoFilter } : {})
      },
      select: { id: true, lguCode: true, name: true, isDemo: true },
      orderBy: [{ isDemo: "asc" }, { name: "asc" }],
      take: 60
    }),
    prisma.requirement.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        ...(isDemoFilter !== undefined ? { isDemo: isDemoFilter } : {})
      },
      select: { id: true, code: true, title: true, dueDate: true, frequency: true, isDemo: true },
      orderBy: { dueDate: "asc" },
      take: 25
    }),
    prisma.lguRequirement.findMany({
      where: {
        lgu: { deletedAt: null, status: LguStatus.ACTIVE },
        requirement: { deletedAt: null, isActive: true }
      },
      include: {
        requirement: { select: { dueDate: true } },
        submissions: {
          orderBy: { submittedAt: "desc" },
          take: 1,
          select: { documentId: true, submittedAt: true }
        }
      }
    })
  ]);

  const cellMap = new Map<string, typeof assignments[number]>();
  for (const a of assignments) {
    cellMap.set(`${a.lguId}:${a.requirementId}`, a);
  }

  const now = Date.now();
  const rows = lgus.map((lgu) => {
    let assigned = 0;
    let accepted = 0;
    let missing = 0;
    const cells: Record<
      string,
      {
        assignmentId: string;
        status: SubmissionStatus;
        effectiveDueDate: Date;
        isOverdue: boolean;
        hasDocument: boolean;
      } | null
    > = {};

    for (const r of requirements) {
      const a = cellMap.get(`${lgu.id}:${r.id}`);
      if (!a) {
        cells[r.id] = null;
        continue;
      }
      assigned += 1;
      if (a.currentStatus === SubmissionStatus.ACCEPTED) accepted += 1;
      if (a.currentStatus === SubmissionStatus.NOT_SUBMITTED) missing += 1;
      const effDue = a.customDueDate ?? a.requirement.dueDate;
      cells[r.id] = {
        assignmentId: a.id,
        status: a.currentStatus,
        effectiveDueDate: effDue,
        isOverdue: a.currentStatus === SubmissionStatus.NOT_SUBMITTED && effDue.getTime() < now,
        hasDocument: Boolean(a.submissions[0]?.documentId)
      };
    }

    return {
      lgu,
      summary: {
        assigned,
        submitted: assigned - missing,
        accepted,
        missing,
        completionRate: assigned > 0 ? Math.round(((assigned - missing) / assigned) * 100) : 0
      },
      cells
    };
  });

  return sendSuccess(
    res,
    {
      requirements,
      rows
    },
    "Compliance matrix retrieved"
  );
}

export async function checkDeadlinesAndNotify(req: Request, res: Response): Promise<Response> {
  const daysAheadRaw = Number(req.body?.daysAhead ?? 7);
  const daysAhead = Number.isFinite(daysAheadRaw) && daysAheadRaw >= 1 && daysAheadRaw <= 60 ? daysAheadRaw : 7;

  const horizon = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const recentCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const pending = await prisma.lguRequirement.findMany({
    where: {
      currentStatus: SubmissionStatus.NOT_SUBMITTED,
      lgu: { deletedAt: null, status: LguStatus.ACTIVE },
      requirement: { deletedAt: null, isActive: true }
    },
    include: {
      lgu: { select: { name: true } },
      requirement: { select: { id: true, code: true, title: true, dueDate: true } }
    }
  });

  const dueOrOverdue = pending.filter((p) => {
    const effDue = p.customDueDate ?? p.requirement.dueDate;
    return effDue <= horizon;
  });

  const byReq = new Map<string, { code: string; title: string; dueDate: Date; lgus: string[] }>();
  for (const item of dueOrOverdue) {
    const existing = byReq.get(item.requirement.id) ?? {
      code: item.requirement.code,
      title: item.requirement.title,
      dueDate: item.customDueDate ?? item.requirement.dueDate,
      lgus: []
    };
    existing.lgus.push(item.lgu.name);
    byReq.set(item.requirement.id, existing);
  }

  let notificationsDispatched = 0;
  for (const [reqId, info] of byReq.entries()) {
    const alreadyNotified = await prisma.notification.findFirst({
      where: {
        entityType: "requirement",
        entityId: reqId,
        type: NotificationType.DEADLINE_APPROACHING,
        createdAt: { gte: recentCutoff }
      },
      select: { id: true }
    });
    if (alreadyNotified) continue;

    const isOverdue = info.dueDate.getTime() < Date.now();
    await notifyRoles({
      roles: [RoleName.ADMIN, RoleName.DILG_PERSONNEL],
      type: NotificationType.DEADLINE_APPROACHING,
      title: isOverdue ? "Overdue LGU Requirement Alert" : "Upcoming Requirement Deadline",
      message: `${info.code} (${info.title}) has ${info.lgus.length} pending LGU(s) as of ${info.dueDate.toISOString().slice(0, 10)}.`,
      entityType: "requirement",
      entityId: reqId
    });
    notificationsDispatched += 1;
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "REQUIREMENT_DEADLINE_SCAN",
    entityType: "requirement",
    details: { daysAhead, pendingAssignmentsMatched: dueOrOverdue.length, notificationsDispatched },
    req
  });

  return sendSuccess(
    res,
    {
      daysAhead,
      pendingAssignmentsMatched: dueOrOverdue.length,
      requirementsAlerted: notificationsDispatched
    },
    `Deadline scan complete (${notificationsDispatched} requirement alert(s) dispatched)`
  );
}
