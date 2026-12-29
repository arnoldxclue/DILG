import { LguStatus, LguType } from "@prisma/client";
import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const listLgusQuerySchema = paginationQuerySchema.extend({
  municipality: z.string().trim().max(120).optional(),
  lguType: z.nativeEnum(LguType).optional(),
  status: z.nativeEnum(LguStatus).optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

export const createLguSchema = z.object({
  lguCode: z.string().trim().min(2).max(40).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  lguType: z.nativeEnum(LguType).default(LguType.MUNICIPALITY),
  municipality: z.string().trim().min(2).max(120),
  province: z.string().trim().min(2).max(120).default("Iloilo"),
  focalPerson: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().email().optional().or(z.literal("")),
  contactPhone: z.string().trim().max(40).optional(),
  status: z.nativeEnum(LguStatus).default(LguStatus.ACTIVE),
  isDemo: z.boolean().default(false)
});

export const updateLguSchema = createLguSchema.partial();
