import { Request, Response } from "express";
import { OfficeLevel, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, paginationQuerySchema, uuidParamSchema } from "../validators/common";

const listOfficesQuerySchema = paginationQuerySchema.extend({
  officeLevel: z.nativeEnum(OfficeLevel).optional(),
  regionId: z.string().uuid().optional(),
  provinceId: z.string().uuid().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

const createOfficeSchema = z.object({
  officeCode: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  officeLevel: z.nativeEnum(OfficeLevel).default(OfficeLevel.PROVINCIAL),
  regionId: z.string().uuid().nullable().optional(),
  provinceId: z.string().uuid().nullable().optional(),
  cityMunicipalityId: z.string().uuid().nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
  contactEmail: z.string().trim().email().nullable().optional().or(z.literal("")),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  headOfficer: z.string().trim().max(120).nullable().optional(),
  isActive: z.boolean().default(true),
  isDemo: z.boolean().default(false)
});

const updateOfficeSchema = createOfficeSchema.partial();

export async function listOffices(req: Request, res: Response): Promise<Response> {
  const query = listOfficesQuerySchema.parse(req.query);
  const where: Prisma.OfficeWhereInput = {
    ...(query.officeLevel ? { officeLevel: query.officeLevel } : {}),
    ...(query.regionId ? { regionId: query.regionId } : {}),
    ...(query.provinceId ? { provinceId: query.provinceId } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { officeCode: { contains: query.search, mode: "insensitive" } },
            { headOfficer: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await prisma.$transaction([
    prisma.office.findMany({
      where,
      include: {
        region: { select: { id: true, code: true, name: true } },
        province: { select: { id: true, code: true, name: true } },
        cityMunicipality: { select: { id: true, code: true, name: true } },
        _count: {
          select: {
            users: true,
            lgus: true,
            assistanceRequests: true
          }
        }
      },
      orderBy: [{ officeLevel: "asc" }, { name: "asc" }],
      skip,
      take: query.limit
    }),
    prisma.office.count({ where })
  ]);

  return sendSuccess(res, rows, "Offices retrieved", 200, buildPaginationMeta(query.page, query.limit, total));
}

export async function getOfficeById(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const office = await prisma.office.findUnique({
    where: { id },
    include: {
      region: true,
      province: true,
      cityMunicipality: true,
      users: {
        select: {
          id: true,
          fullName: true,
          username: true,
          positionTitle: true,
          isActive: true,
          role: { select: { name: true, displayName: true } }
        },
        orderBy: { fullName: "asc" }
      },
      lgus: {
        where: { deletedAt: null },
        select: {
          id: true,
          lguCode: true,
          name: true,
          lguType: true,
          status: true,
          isDemo: true
        },
        orderBy: { name: "asc" }
      }
    }
  });

  if (!office) {
    throw notFoundError("Office not found");
  }

  return sendSuccess(res, office, "Office profile retrieved");
}

export async function createOffice(req: Request, res: Response): Promise<Response> {
  const data = createOfficeSchema.parse(req.body);
  const created = await prisma.office.create({
    data: {
      officeCode: data.officeCode,
      name: data.name,
      officeLevel: data.officeLevel,
      regionId: data.regionId ?? null,
      provinceId: data.provinceId ?? null,
      cityMunicipalityId: data.cityMunicipalityId ?? null,
      address: data.address ?? null,
      contactEmail: data.contactEmail || null,
      contactPhone: data.contactPhone ?? null,
      headOfficer: data.headOfficer ?? null,
      isActive: data.isActive,
      isDemo: data.isDemo
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "OFFICE_CREATE",
    entityType: "office",
    entityId: created.id,
    details: { officeCode: created.officeCode, name: created.name, officeLevel: created.officeLevel },
    req
  });

  return sendSuccess(res, created, "DILG office registered successfully", 201);
}

export async function updateOffice(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateOfficeSchema.parse(req.body);
  const existing = await prisma.office.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Office not found");
  }

  const updated = await prisma.office.update({
    where: { id },
    data: {
      ...(data.officeCode !== undefined ? { officeCode: data.officeCode } : {}),
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.officeLevel !== undefined ? { officeLevel: data.officeLevel } : {}),
      ...(data.regionId !== undefined ? { regionId: data.regionId } : {}),
      ...(data.provinceId !== undefined ? { provinceId: data.provinceId } : {}),
      ...(data.cityMunicipalityId !== undefined ? { cityMunicipalityId: data.cityMunicipalityId } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail || null } : {}),
      ...(data.contactPhone !== undefined ? { contactPhone: data.contactPhone } : {}),
      ...(data.headOfficer !== undefined ? { headOfficer: data.headOfficer } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.isDemo !== undefined ? { isDemo: data.isDemo } : {})
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "OFFICE_UPDATE",
    entityType: "office",
    entityId: id,
    details: { updatedFields: Object.keys(data) },
    req
  });

  return sendSuccess(res, updated, "Office updated successfully");
}

export async function deactivateOffice(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.office.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Office not found");
  }

  const updated = await prisma.office.update({
    where: { id },
    data: { isActive: false }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "OFFICE_DEACTIVATE",
    entityType: "office",
    entityId: id,
    details: { officeCode: existing.officeCode },
    req
  });

  return sendSuccess(res, updated, "Office deactivated successfully");
}
