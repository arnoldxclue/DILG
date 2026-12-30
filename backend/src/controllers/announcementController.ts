import { Request, Response } from "express";
import { AnnouncementPriority, NotificationType, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { notifyUsers } from "../services/notificationService";
import { notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, paginationQuerySchema, uuidParamSchema } from "../validators/common";

const listAnnouncementsQuery = paginationQuerySchema.extend({
  category: z.string().trim().max(80).optional(),
  priority: z.nativeEnum(AnnouncementPriority).optional(),
  targetRegionId: z.string().uuid().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(5).max(5000),
  category: z.string().trim().min(2).max(80).default("Advisory"),
  priority: z.nativeEnum(AnnouncementPriority).default(AnnouncementPriority.NORMAL),
  targetRegionId: z.string().uuid().nullable().optional(),
  isPinned: z.boolean().default(false),
  isActive: z.boolean().default(true),
  isDemo: z.boolean().default(false),
  expiresAt: z.string().nullable().optional()
});

const updateAnnouncementSchema = createAnnouncementSchema.partial();

export async function listAnnouncements(req: Request, res: Response): Promise<Response> {
  const query = listAnnouncementsQuery.parse(req.query);
  const where: Prisma.AnnouncementWhereInput = {
    ...(query.category ? { category: { contains: query.category, mode: "insensitive" } } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.targetRegionId ? { targetRegionId: query.targetRegionId } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
    ...(query.isDemo !== undefined ? { isDemo: query.isDemo === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { content: { contains: query.search, mode: "insensitive" } },
            { category: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await prisma.$transaction([
    prisma.announcement.findMany({
      where,
      include: {
        targetRegion: { select: { id: true, code: true, name: true } },
        publishedBy: { select: { id: true, fullName: true, positionTitle: true } }
      },
      orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.announcement.count({ where })
  ]);

  return sendSuccess(res, items, "Announcements retrieved", 200, buildPaginationMeta(query.page, query.limit, total));
}

export async function createAnnouncement(req: Request, res: Response): Promise<Response> {
  const data = createAnnouncementSchema.parse(req.body);
  const created = await prisma.announcement.create({
    data: {
      title: data.title,
      content: data.content,
      category: data.category,
      priority: data.priority,
      targetRegionId: data.targetRegionId ?? null,
      publishedById: req.user!.id,
      isPinned: data.isPinned,
      isActive: data.isActive,
      isDemo: data.isDemo,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null
    },
    include: {
      targetRegion: { select: { id: true, code: true, name: true } },
      publishedBy: { select: { id: true, fullName: true, positionTitle: true } }
    }
  });

  if (created.isActive) {
    const activeUsers = await prisma.user.findMany({
      where: { isActive: true, id: { not: req.user!.id } },
      select: { id: true }
    });
    await notifyUsers({
      userIds: activeUsers.map((u) => u.id),
      type: NotificationType.ANNOUNCEMENT_PUBLISHED,
      title: `New ${created.priority} Advisory: ${created.title}`,
      message: `${created.category} issued by ${req.user!.fullName}`,
      entityType: "announcement",
      entityId: created.id
    });
  }

  await recordAuditLog({
    userId: req.user!.id,
    action: "ANNOUNCEMENT_CREATE",
    entityType: "announcement",
    entityId: created.id,
    details: { title: created.title, priority: created.priority, category: created.category },
    req
  });

  return sendSuccess(res, created, "Announcement published successfully", 201);
}

export async function updateAnnouncement(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateAnnouncementSchema.parse(req.body);
  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Announcement not found");
  }

  const updated = await prisma.announcement.update({
    where: { id },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.content !== undefined ? { content: data.content } : {}),
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.priority !== undefined ? { priority: data.priority } : {}),
      ...(data.targetRegionId !== undefined ? { targetRegionId: data.targetRegionId } : {}),
      ...(data.isPinned !== undefined ? { isPinned: data.isPinned } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.isDemo !== undefined ? { isDemo: data.isDemo } : {}),
      ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt ? new Date(data.expiresAt) : null } : {})
    },
    include: {
      targetRegion: { select: { id: true, code: true, name: true } },
      publishedBy: { select: { id: true, fullName: true, positionTitle: true } }
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ANNOUNCEMENT_UPDATE",
    entityType: "announcement",
    entityId: id,
    details: { updatedFields: Object.keys(data) },
    req
  });

  return sendSuccess(res, updated, "Announcement updated successfully");
}

export async function deleteAnnouncement(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    throw notFoundError("Announcement not found");
  }

  await prisma.announcement.update({
    where: { id },
    data: { isActive: false, isPinned: false }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ANNOUNCEMENT_ARCHIVE",
    entityType: "announcement",
    entityId: id,
    details: { title: existing.title },
    req
  });

  return sendSuccess(res, null, "Announcement archived successfully");
}
