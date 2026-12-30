import { LguStatus, LguType } from "@prisma/client";
import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const listLgusQuerySchema = paginationQuerySchema.extend({
  municipality: z.string().trim().max(120).optional(),
  lguType: z.nativeEnum(LguType).optional(),
  status: z.nativeEnum(LguStatus).optional(),
  regionId: z.string().uuid().optional(),
  provinceId: z.string().uuid().optional(),
  assignedOfficeId: z.string().uuid().optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

export const createLguSchema = z.object({
  lguCode: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  lguType: z.nativeEnum(LguType).default(LguType.MUNICIPALITY),
  lguClassification: z.string().trim().max(80).nullable().optional(),
  municipality: z.string().trim().min(2).max(120),
  province: z.string().trim().min(2).max(120).default("Iloilo"),
  regionId: z.string().uuid().nullable().optional(),
  provinceId: z.string().uuid().nullable().optional(),
  cityMunicipalityId: z.string().uuid().nullable().optional(),
  barangayId: z.string().uuid().nullable().optional(),
  assignedOfficeId: z.string().uuid().nullable().optional(),
  focalPerson: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().email().optional().or(z.literal("")),
  contactPhone: z.string().trim().max(40).optional(),
  status: z.nativeEnum(LguStatus).default(LguStatus.ACTIVE),
  isDemo: z.boolean().default(false)
});

export const updateLguSchema = createLguSchema.partial();
