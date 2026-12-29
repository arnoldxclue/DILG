import { Request, Response } from "express";
import { LguStatus, Prisma, RoleName, SubmissionStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, uuidParamSchema } from "../validators/common";
import { createLguSchema, listLgusQuerySchema, updateLguSchema } from "../validators/lguValidator";

function canViewContactInfo(role: RoleName): boolean {
  return role === RoleName.ADMIN || role === RoleName.DILG_PERSONNEL || role === RoleName.REVIEWER;
}

function sanitizeLgu<T extends { contactEmail: string | null; contactPhone: string | null }>(
  lgu: T,
  role: RoleName
) {
  if (canViewContactInfo(role)) {
    return lgu;
  }
  return {
    ...lgu,
    contactEmail: null,
    contactPhone: null,
    contactInfoRestricted: true
  };
}

export async function listLgus(req: Request, res: Response): Promise<Response> {
  const query = listLgusQuerySchema.parse(req.query);
  const where: Prisma.LguWhereInput = {
    deletedAt: null,
    ...(query.municipality ? { municipality: { contains: query.municipality, mode: "insensitive" } } : {}),
    ...(query.lguType ? { lguType: query.lguType } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { lguCode: { contains: query.search, mode: "insensitive" } },
            { municipality: { contains: query.search, mode: "insensitive" } },
            { focalPerson: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [lgus, total] = await prisma.$transaction([
    prisma.lgu.findMany({
      where,
      include: {
        _count: {
          select: {
            documents: { where: { deletedAt: null } },
            lguRequirements: true
          }
        },
        lguRequirements: {
          where: { currentStatus: SubmissionStatus.NOT_SUBMITTED },
          select: { id: true }
        }
      },
      orderBy: [{ isDemo: "asc" }, { name: "asc" }],
      skip,
      take: query.limit
    }),
    prisma.lgu.count({ where })
  ]);

  const formatted = lgus.map((lgu) => {
    const { lguRequirements, _count, ...rest } = lgu;
    return {
      ...sanitizeLgu(rest, req.user!.role),
      documentCount: _count.documents,
      assignedRequirementsCount: _count.lguRequirements,
      outstandingRequirementsCount: lguRequirements.length
    };
  });

  return sendSuccess(res, formatted, "LGUs retrieved", 200, buildPaginationMeta(query.page, query.limit, total));
}

export async function getLguById(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const lgu = await prisma.lgu.findFirst({
    where: { id, deletedAt: null },
    include: {
      documents: {
        where: { deletedAt: null },
        orderBy: { submittedAt: "desc" },
        take: 25,
        include: {
          category: { select: { id: true, name: true, code: true } },
          uploadedBy: { select: { id: true, fullName: true } }
        }
      },
      lguRequirements: {
        include: {
          requirement: {
            include: { category: { select: { id: true, name: true } } }
          },
          submissions: {
            orderBy: { submittedAt: "desc" },
            take: 5,
            include: {
              document: { select: { id: true, trackingNumber: true, title: true } }
            }
          }
        },
        orderBy: { requirement: { dueDate: "asc" } }
      }
    }
  });

  if (!lgu) {
    throw notFoundError("LGU not found");
  }

  return sendSuccess(res, sanitizeLgu(lgu, req.user!.role), "LGU profile retrieved");
}

export async function createLgu(req: Request, res: Response): Promise<Response> {
  const data = createLguSchema.parse(req.body);
  const lgu = await prisma.lgu.create({
    data: {
      lguCode: data.lguCode,
      name: data.name,
      lguType: data.lguType,
      municipality: data.municipality,
      province: data.province,
      focalPerson: data.focalPerson ?? null,
      contactEmail: data.contactEmail || null,
      contactPhone: data.contactPhone ?? null,
      status: data.status,
      isDemo: data.isDemo
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "LGU_CREATE",
    entityType: "lgu",
    entityId: lgu.id,
    details: { lguCode: lgu.lguCode, name: lgu.name, isDemo: lgu.isDemo },
    req
  });

  return sendSuccess(res, lgu, "LGU registered successfully", 201);
}

export async function updateLgu(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateLguSchema.parse(req.body);

  const existing = await prisma.lgu.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("LGU not found");
  }

  const updated = await prisma.lgu.update({
    where: { id },
    data: {
      ...(data.lguCode !== undefined ? { lguCode: data.lguCode } : {}),
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.lguType !== undefined ? { lguType: data.lguType } : {}),
      ...(data.municipality !== undefined ? { municipality: data.municipality } : {}),
      ...(data.province !== undefined ? { province: data.province } : {}),
      ...(data.focalPerson !== undefined ? { focalPerson: data.focalPerson } : {}),
      ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail || null } : {}),
      ...(data.contactPhone !== undefined ? { contactPhone: data.contactPhone } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.isDemo !== undefined ? { isDemo: data.isDemo } : {})
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "LGU_UPDATE",
    entityType: "lgu",
    entityId: updated.id,
    details: { updatedFields: Object.keys(data) },
    req
  });

  return sendSuccess(res, updated, "LGU updated successfully");
}

export async function deleteLgu(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.lgu.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw notFoundError("LGU not found");
  }

  await prisma.lgu.update({
    where: { id },
    data: {
      deletedAt: new Date(),
      status: LguStatus.INACTIVE
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "LGU_ARCHIVE",
    entityType: "lgu",
    entityId: id,
    details: { lguCode: existing.lguCode, name: existing.name },
    req
  });

  return sendSuccess(res, null, "LGU archived successfully");
}
