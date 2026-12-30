import { Request, Response, Router } from "express";
import { Prisma, RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { recordAuditLog } from "../services/auditService";
import { sendSuccess } from "../utils/apiResponse";

const updateSettingsSchema = z.object({
  trackingPrefix: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9-]+$/i, "Tracking prefix must be alphanumeric with hyphens")
    .optional(),
  assistancePrefix: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9-]+$/i, "Assistance prefix must be alphanumeric with hyphens")
    .optional(),
  aiConfidenceThreshold: z.coerce.number().min(0.1).max(0.99).optional(),
  aiVerificationNotice: z.string().trim().min(10).max(500).optional()
});

export const settingRouter = Router();
settingRouter.use(authenticate);

settingRouter.get("/", async (_req: Request, res: Response) => {
  const rows = await prisma.systemSetting.findMany({
    orderBy: { key: "asc" }
  });
  const settingsMap = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return sendSuccess(res, settingsMap, "System settings retrieved");
});

settingRouter.put("/", requireRole(RoleName.ADMIN), async (req: Request, res: Response) => {
  const data = updateSettingsSchema.parse(req.body);
  const updates: Array<{ key: string; value: Prisma.InputJsonValue }> = [];

  if (data.trackingPrefix !== undefined) {
    updates.push({
      key: "trackingPrefix",
      value: { prefix: data.trackingPrefix.toUpperCase() }
    });
  }
  if (data.assistancePrefix !== undefined) {
    updates.push({
      key: "assistancePrefix",
      value: { prefix: data.assistancePrefix.toUpperCase() }
    });
  }
  if (data.aiConfidenceThreshold !== undefined) {
    updates.push({
      key: "aiConfidenceThreshold",
      value: { threshold: data.aiConfidenceThreshold }
    });
  }
  if (data.aiVerificationNotice !== undefined) {
    updates.push({
      key: "aiVerificationNotice",
      value: { message: data.aiVerificationNotice }
    });
  }

  for (const item of updates) {
    await prisma.systemSetting.upsert({
      where: { key: item.key },
      update: { value: item.value },
      create: { key: item.key, value: item.value }
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "SETTINGS_UPDATE",
    entityType: "system_setting",
    details: { updatedKeys: updates.map((u) => u.key) },
    req
  });

  const rows = await prisma.systemSetting.findMany({ orderBy: { key: "asc" } });
  return sendSuccess(
    res,
    Object.fromEntries(rows.map((r) => [r.key, r.value])),
    "System settings updated"
  );
});
