import { Request, Response } from "express";
import { Prisma, RoleName } from "@prisma/client";
import argon2 from "argon2";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { badRequest, conflict, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { buildPaginationMeta, uuidParamSchema } from "../validators/common";
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  updateUserStatusSchema
} from "../validators/userValidator";

const userPublicSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  positionTitle: true,
  isActive: true,
  isDemo: true,
  failedLoginAttempts: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: {
    select: {
      id: true,
      name: true,
      displayName: true
    }
  }
};

export async function listRoles(_req: Request, res: Response): Promise<Response> {
  const roles = await prisma.role.findMany({
    orderBy: { name: "asc" }
  });
  return sendSuccess(res, roles, "Roles retrieved");
}

export async function listUsers(req: Request, res: Response): Promise<Response> {
  const query = listUsersQuerySchema.parse(req.query);
  const where: Prisma.UserWhereInput = {
    ...(query.role ? { role: { name: query.role } } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { username: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: userPublicSelect,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit
    }),
    prisma.user.count({ where })
  ]);

  return sendSuccess(res, users, "Users retrieved", 200, buildPaginationMeta(query.page, query.limit, total));
}

export async function createUser(req: Request, res: Response): Promise<Response> {
  const data = createUserSchema.parse(req.body);

  const [existing, role] = await Promise.all([
    prisma.user.findFirst({
      where: { OR: [{ email: data.email }, { username: data.username }] }
    }),
    prisma.role.findUnique({ where: { id: data.roleId } })
  ]);

  if (existing) {
    throw conflict("Email or username is already registered");
  }
  if (!role) {
    throw badRequest("Specified role does not exist");
  }

  const passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });

  const user = await prisma.user.create({
    data: {
      email: data.email,
      username: data.username,
      fullName: data.fullName,
      positionTitle: data.positionTitle ?? null,
      passwordHash,
      roleId: data.roleId,
      isDemo: data.isDemo
    },
    select: userPublicSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_CREATE",
    entityType: "user",
    entityId: user.id,
    details: { email: user.email, username: user.username, role: role.name },
    req
  });

  return sendSuccess(res, user, "User created successfully", 201);
}

export async function updateUser(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const data = updateUserSchema.parse(req.body);

  const target = await prisma.user.findUnique({
    where: { id },
    include: { role: true }
  });
  if (!target) {
    throw notFoundError("User not found");
  }

  let newRoleName: RoleName | undefined;
  if (data.roleId && data.roleId !== target.roleId) {
    const newRole = await prisma.role.findUnique({ where: { id: data.roleId } });
    if (!newRole) {
      throw badRequest("Target role does not exist");
    }
    if (target.role.name === RoleName.ADMIN && newRole.name !== RoleName.ADMIN) {
      const otherAdmins = await prisma.user.count({
        where: { id: { not: target.id }, isActive: true, role: { name: RoleName.ADMIN } }
      });
      if (otherAdmins === 0) {
        throw badRequest("Cannot change role of the last active system administrator");
      }
    }
    newRoleName = newRole.name;
  }

  const updatePayload: Prisma.UserUpdateInput = {
    ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
    ...(data.positionTitle !== undefined ? { positionTitle: data.positionTitle } : {}),
    ...(data.roleId ? { role: { connect: { id: data.roleId } } } : {})
  };

  if (data.password) {
    updatePayload.passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });
    updatePayload.tokenVersion = { increment: 1 };
  }

  const updated = await prisma.user.update({
    where: { id },
    data: updatePayload,
    select: userPublicSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_UPDATE",
    entityType: "user",
    entityId: updated.id,
    details: {
      updatedFields: Object.keys(data).filter((k) => k !== "password"),
      passwordReset: Boolean(data.password),
      ...(newRoleName ? { newRole: newRoleName } : {})
    },
    req
  });

  return sendSuccess(res, updated, "User updated successfully");
}

export async function updateUserStatus(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const { isActive } = updateUserStatusSchema.parse(req.body);

  if (id === req.user!.id && !isActive) {
    throw badRequest("You cannot deactivate your own active administrator account");
  }

  const target = await prisma.user.findUnique({
    where: { id },
    include: { role: true }
  });
  if (!target) {
    throw notFoundError("User not found");
  }

  if (!isActive && target.role.name === RoleName.ADMIN) {
    const otherAdmins = await prisma.user.count({
      where: { id: { not: target.id }, isActive: true, role: { name: RoleName.ADMIN } }
    });
    if (otherAdmins === 0) {
      throw badRequest("Cannot deactivate the last active system administrator");
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      isActive,
      ...(!isActive ? { tokenVersion: { increment: 1 } } : {})
    },
    select: userPublicSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_STATUS_CHANGE",
    entityType: "user",
    entityId: updated.id,
    details: { isActive },
    req
  });

  return sendSuccess(res, updated, `User ${isActive ? "activated" : "deactivated"} successfully`);
}

export async function unlockUser(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    throw notFoundError("User not found");
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
    select: userPublicSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_UNLOCK",
    entityType: "user",
    entityId: id,
    details: { username: updated.username },
    req
  });

  return sendSuccess(res, updated, "User lockout cleared successfully");
}

export async function resetUserPassword(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const { newPassword } = updateUserSchema.pick({ password: true }).extend({
    newPassword: updateUserSchema.shape.password.unwrap()
  }).parse(req.body);

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    throw notFoundError("User not found");
  }

  const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
  const updated = await prisma.user.update({
    where: { id },
    data: {
      passwordHash,
      tokenVersion: { increment: 1 },
      failedLoginAttempts: 0,
      lockedUntil: null
    },
    select: userPublicSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_PASSWORD_RESET",
    entityType: "user",
    entityId: id,
    details: { username: updated.username },
    req
  });

  return sendSuccess(res, updated, "User password reset and existing sessions invalidated");
}
