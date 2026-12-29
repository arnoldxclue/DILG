import { Request, Response, Router } from "express";
import { RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { recordAuditLog } from "../services/auditService";
import { notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { uuidParamSchema } from "../validators/common";

const createCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[A-Z0-9_]+$/, "Category code must be uppercase alphanumeric with underscores")
    .toUpperCase(),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  classificationKeywords: z.array(z.string().trim().min(1).max(60)).default([]),
  sortOrder: z.coerce.number().int().min(0).default(10)
});

const updateCategorySchema = createCategorySchema.partial().extend({
  isActive: z.boolean().optional()
});

export const categoryRouter = Router();
categoryRouter.use(authenticate);

categoryRouter.get("/", async (req: Request, res: Response) => {
  const includeInactive = req.query.includeInactive === "true";
  const categories = await prisma.documentCategory.findMany({
    where: includeInactive ? undefined : { isActive: true },
    include: {
      _count: {
        select: { documents: { where: { deletedAt: null } } }
      }
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
  });
  return sendSuccess(res, categories, "Document categories retrieved");
});

categoryRouter.post("/", requireRole(RoleName.ADMIN), async (req: Request, res: Response) => {
  const data = createCategorySchema.parse(req.body);
  const category = await prisma.documentCategory.create({ data });

  await recordAuditLog({
    userId: req.user!.id,
    action: "CATEGORY_CREATE",
    entityType: "document_category",
    entityId: category.id,
    details: { code: category.code, name: category.name },
    req
  });

  return sendSuccess(res, category, "Document category created", 201);
});

categoryRouter.put("/:id", requireRole(RoleName.ADMIN), async (req: Request, res: Response) => {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateCategorySchema.parse(req.body);

  const existing = await prisma.documentCategory.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Document category not found");
  }

  const updated = await prisma.documentCategory.update({
    where: { id },
    data
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "CATEGORY_UPDATE",
    entityType: "document_category",
    entityId: updated.id,
    details: { updatedFields: Object.keys(data) },
    req
  });

  return sendSuccess(res, updated, "Document category updated");
});

categoryRouter.delete("/:id", requireRole(RoleName.ADMIN), async (req: Request, res: Response) => {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.documentCategory.findUnique({
    where: { id },
    include: { _count: { select: { documents: true } } }
  });
  if (!existing) {
    throw notFoundError("Document category not found");
  }

  if (existing._count.documents > 0) {
    const disabled = await prisma.documentCategory.update({
      where: { id },
      data: { isActive: false }
    });
    await recordAuditLog({
      userId: req.user!.id,
      action: "CATEGORY_DEACTIVATE",
      entityType: "document_category",
      entityId: id,
      details: { reason: "REFERENCED_BY_DOCUMENTS" },
      req
    });
    return sendSuccess(res, disabled, "Category deactivated because documents reference it");
  }

  await prisma.documentCategory.delete({ where: { id } });
  await recordAuditLog({
    userId: req.user!.id,
    action: "CATEGORY_DELETE",
    entityType: "document_category",
    entityId: id,
    details: { code: existing.code },
    req
  });

  return sendSuccess(res, null, "Document category deleted");
});
