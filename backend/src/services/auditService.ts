import { Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

interface AuditLogInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  req?: Request;
  tx?: Prisma.TransactionClient;
}

export async function recordAuditLog({
  userId,
  action,
  entityType,
  entityId,
  details,
  req,
  tx
}: AuditLogInput): Promise<void> {
  const db = tx ?? prisma;
  const ipAddress = req
    ? (typeof req.headers["x-forwarded-for"] === "string"
        ? req.headers["x-forwarded-for"].split(",")[0].trim()
        : req.ip) ?? null
    : null;
  const userAgent = req?.headers["user-agent"] ? String(req.headers["user-agent"]).slice(0, 255) : null;

  await db.auditLog.create({
    data: {
      userId: userId ?? null,
      action,
      entityType,
      entityId: entityId ?? null,
      detailsJson: (details ?? {}) as Prisma.InputJsonValue,
      ipAddress,
      userAgent
    }
  });
}
