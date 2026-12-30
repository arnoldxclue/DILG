import { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { badRequest, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { uuidParamSchema } from "../validators/common";

const regionSchema = z.object({
  code: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional(),
  isDemo: z.boolean().default(false)
});

const provinceSchema = z.object({
  regionId: z.string().uuid(),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  isDemo: z.boolean().default(false)
});

const cityMunicipalitySchema = z.object({
  provinceId: z.string().uuid(),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  classification: z.string().trim().min(2).max(80).default("Municipality"),
  isDemo: z.boolean().default(false)
});

const barangaySchema = z.object({
  cityMunicipalityId: z.string().uuid(),
  code: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  isDemo: z.boolean().default(false)
});

export async function getHierarchyTree(_req: Request, res: Response): Promise<Response> {
  const regions = await prisma.region.findMany({
    orderBy: { name: "asc" },
    include: {
      provinces: {
        orderBy: { name: "asc" },
        include: {
          citiesMunicipalities: {
            orderBy: { name: "asc" },
            include: {
              barangays: {
                orderBy: { name: "asc" }
              }
            }
          }
        }
      }
    }
  });
  return sendSuccess(res, regions, "Geographic hierarchy retrieved");
}

export async function listRegions(_req: Request, res: Response): Promise<Response> {
  const regions = await prisma.region.findMany({
    include: { _count: { select: { provinces: true, offices: true, lgus: true } } },
    orderBy: { name: "asc" }
  });
  return sendSuccess(res, regions, "Regions retrieved");
}

export async function createRegion(req: Request, res: Response): Promise<Response> {
  const data = regionSchema.parse(req.body);
  const created = await prisma.region.create({ data });
  await recordAuditLog({
    userId: req.user!.id,
    action: "GEOGRAPHY_REGION_CREATE",
    entityType: "region",
    entityId: created.id,
    details: { code: created.code, name: created.name },
    req
  });
  return sendSuccess(res, created, "Region created successfully", 201);
}

export async function updateRegion(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = regionSchema.partial().parse(req.body);
  const existing = await prisma.region.findUnique({ where: { id } });
  if (!existing) throw notFoundError("Region not found");
  const updated = await prisma.region.update({ where: { id }, data });
  await recordAuditLog({
    userId: req.user!.id,
    action: "GEOGRAPHY_REGION_UPDATE",
    entityType: "region",
    entityId: id,
    details: data,
    req
  });
  return sendSuccess(res, updated, "Region updated successfully");
}

export async function listProvinces(req: Request, res: Response): Promise<Response> {
  const regionId = typeof req.query.regionId === "string" ? req.query.regionId : undefined;
  const provinces = await prisma.province.findMany({
    where: regionId ? { regionId } : undefined,
    include: {
      region: { select: { id: true, code: true, name: true } },
      _count: { select: { citiesMunicipalities: true, offices: true, lgus: true } }
    },
    orderBy: { name: "asc" }
  });
  return sendSuccess(res, provinces, "Provinces retrieved");
}

export async function createProvince(req: Request, res: Response): Promise<Response> {
  const data = provinceSchema.parse(req.body);
  const region = await prisma.region.findUnique({ where: { id: data.regionId } });
  if (!region) throw badRequest("Parent region not found");
  const created = await prisma.province.create({ data });
  await recordAuditLog({
    userId: req.user!.id,
    action: "GEOGRAPHY_PROVINCE_CREATE",
    entityType: "province",
    entityId: created.id,
    details: { code: created.code, name: created.name },
    req
  });
  return sendSuccess(res, created, "Province created successfully", 201);
}

export async function listCitiesMunicipalities(req: Request, res: Response): Promise<Response> {
  const provinceId = typeof req.query.provinceId === "string" ? req.query.provinceId : undefined;
  const items = await prisma.cityMunicipality.findMany({
    where: provinceId ? { provinceId } : undefined,
    include: {
      province: {
        select: { id: true, code: true, name: true, regionId: true }
      },
      _count: { select: { barangays: true, lgus: true } }
    },
    orderBy: { name: "asc" }
  });
  return sendSuccess(res, items, "Cities and municipalities retrieved");
}

export async function createCityMunicipality(req: Request, res: Response): Promise<Response> {
  const data = cityMunicipalitySchema.parse(req.body);
  const province = await prisma.province.findUnique({ where: { id: data.provinceId } });
  if (!province) throw badRequest("Parent province not found");
  const created = await prisma.cityMunicipality.create({ data });
  await recordAuditLog({
    userId: req.user!.id,
    action: "GEOGRAPHY_CITY_MUNICIPALITY_CREATE",
    entityType: "city_municipality",
    entityId: created.id,
    details: { code: created.code, name: created.name },
    req
  });
  return sendSuccess(res, created, "City/Municipality created successfully", 201);
}

export async function listBarangays(req: Request, res: Response): Promise<Response> {
  const cityMunicipalityId =
    typeof req.query.cityMunicipalityId === "string" ? req.query.cityMunicipalityId : undefined;
  const barangays = await prisma.barangay.findMany({
    where: cityMunicipalityId ? { cityMunicipalityId } : undefined,
    include: {
      cityMunicipality: { select: { id: true, code: true, name: true, provinceId: true } }
    },
    orderBy: { name: "asc" }
  });
  return sendSuccess(res, barangays, "Barangays retrieved");
}

export async function createBarangay(req: Request, res: Response): Promise<Response> {
  const data = barangaySchema.parse(req.body);
  const parent = await prisma.cityMunicipality.findUnique({
    where: { id: data.cityMunicipalityId }
  });
  if (!parent) throw badRequest("Parent city/municipality not found");
  const created = await prisma.barangay.create({ data });
  await recordAuditLog({
    userId: req.user!.id,
    action: "GEOGRAPHY_BARANGAY_CREATE",
    entityType: "barangay",
    entityId: created.id,
    details: { code: created.code, name: created.name },
    req
  });
  return sendSuccess(res, created, "Barangay created successfully", 201);
}
