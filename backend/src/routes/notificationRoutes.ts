import { Request, Response, Router } from "express";
import { prisma } from "../config/prisma";
import { authenticate } from "../middleware/auth";
import { notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, paginationQuerySchema, uuidParamSchema } from "../validators/common";

export const notificationRouter = Router();

notificationRouter.use(authenticate);

notificationRouter.get("/", async (req: Request, res: Response) => {
  const { page, limit } = paginationQuerySchema.parse(req.query);
  const unreadOnly = req.query.unreadOnly === "true";

  const where = {
    userId: req.user!.id,
    ...(unreadOnly ? { isRead: false } : {})
  };

  const skip = (page - 1) * limit;
  const [items, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.user!.id, isRead: false } })
  ]);

  return res.status(200).json({
    success: true,
    message: "Notifications retrieved",
    data: items,
    unreadCount,
    meta: buildPaginationMeta(page, limit, total)
  });
});

notificationRouter.put("/read-all", async (req: Request, res: Response) => {
  const result = await prisma.notification.updateMany({
    where: { userId: req.user!.id, isRead: false },
    data: { isRead: true, readAt: new Date() }
  });
  return sendSuccess(res, { updatedCount: result.count }, "All notifications marked as read");
});

notificationRouter.put("/:id/read", async (req: Request, res: Response) => {
  const { id } = uuidParamSchema.parse(req.params);
  const existing = await prisma.notification.findFirst({
    where: { id, userId: req.user!.id }
  });
  if (!existing) {
    throw notFoundError("Notification not found");
  }

  const updated = await prisma.notification.update({
    where: { id },
    data: { isRead: true, readAt: existing.readAt ?? new Date() }
  });

  return sendSuccess(res, updated, "Notification marked as read");
});
