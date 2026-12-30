import { NotificationType, Prisma, RoleName } from "@prisma/client";
import { prisma } from "../config/prisma";
import { expandAllowedRoles } from "../middleware/auth";

interface NotifyUsersInput {
  userIds: string[];
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  tx?: Prisma.TransactionClient;
}

export async function notifyUsers({
  userIds,
  type,
  title,
  message,
  entityType,
  entityId,
  tx
}: NotifyUsersInput): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const db = tx ?? prisma;
  await db.notification.createMany({
    data: uniqueIds.map((userId) => ({
      userId,
      type,
      title,
      message,
      entityType: entityType ?? null,
      entityId: entityId ?? null
    }))
  });
}

export async function notifyRoles({
  roles,
  excludeUserId,
  type,
  title,
  message,
  entityType,
  entityId,
  tx
}: {
  roles: RoleName[];
  excludeUserId?: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  tx?: Prisma.TransactionClient;
}): Promise<void> {
  const db = tx ?? prisma;
  const expandedRoles = Array.from(expandAllowedRoles(roles));
  const recipients = await db.user.findMany({
    where: {
      isActive: true,
      role: { name: { in: expandedRoles } },
      ...(excludeUserId ? { id: { not: excludeUserId } } : {})
    },
    select: { id: true }
  });

  await notifyUsers({
    userIds: recipients.map((u) => u.id),
    type,
    title,
    message,
    entityType,
    entityId,
    tx
  });
}
