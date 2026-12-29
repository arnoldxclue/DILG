import { Request, Response, Router } from "express";
import { Prisma, RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, paginationQuerySchema } from "../validators/common";

const auditQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  userId: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional()
});

export const auditRouter = Router();

// Strictly read-only and ADMIN-only: audit logs cannot be modified or deleted by API callers.
auditRouter.use(authenticate, requireRole(RoleName.ADMIN));

auditRouter.get("/", async (req: Request, res: Response) => {
  const query = auditQuerySchema.parse(req.query);
  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (query.dateFrom) createdAtFilter.gte = new Date(query.dateFrom);
  if (query.dateTo) {
    const end = new Date(query.dateTo);
    if (/^\d{4}-\d{2}-\d{2}$/.test(query.dateTo)) {
      end.setUTCHours(23, 59, 59, 999);
    }
    createdAtFilter.lte = end;
  }

  const where: Prisma.AuditLogWhereInput = {
    ...(query.action ? { action: { contains: query.action, mode: "insensitive" } } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.dateFrom || query.dateTo ? { createdAt: createdAtFilter } : {}),
    ...(query.search
      ? {
          OR: [
            { action: { contains: query.search, mode: "insensitive" } },
            { entityType: { contains: query.search, mode: "insensitive" } },
            { entityId: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            email: true,
            role: { select: { name: true } }
          }
        }
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.auditLog.count({ where })
  ]);

  return sendSuccess(
    res,
    logs,
    "Audit logs retrieved",
    200,
    buildPaginationMeta(query.page, query.limit, total)
  );
});
