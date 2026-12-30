import { Request, Response } from "express";
import { RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { badRequest, notFoundError } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { uuidParamSchema } from "../validators/common";

const updateRolePermissionsSchema = z.object({
  permissionIds: z.array(z.string().uuid()).optional(),
  permissionCodes: z.array(z.string().min(1)).optional()
});

const updateUserAssignmentsSchema = z.object({
  assignedOfficeId: z.string().uuid().nullable().optional(),
  additionalRoleIds: z.array(z.string().uuid()).optional()
});

export async function listRolesWithPermissions(_req: Request, res: Response): Promise<Response> {
  const roles = await prisma.role.findMany({
    include: {
      rolePermissions: {
        include: {
          permission: true
        }
      },
      _count: {
        select: { users: true, userRoles: true }
      }
    },
    orderBy: { displayName: "asc" }
  });

  const formatted = roles.map((role) => ({
    id: role.id,
    name: role.name,
    displayName: role.displayName,
    description: role.description,
    userCount: role._count.users,
    multiRoleUserCount: role._count.userRoles,
    permissions: role.rolePermissions.map((rp) => rp.permission)
  }));

  return sendSuccess(res, formatted, "Roles and permissions retrieved");
}

export async function listPermissionsCatalog(_req: Request, res: Response): Promise<Response> {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ module: "asc" }, { name: "asc" }]
  });
  return sendSuccess(res, permissions, "Permission catalog retrieved");
}

export async function updateRolePermissions(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const body = updateRolePermissionsSchema.parse(req.body);

  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) {
    throw notFoundError("Role not found");
  }

  let targetPermissions;
  if (body.permissionIds !== undefined) {
    targetPermissions = await prisma.permission.findMany({
      where: { id: { in: body.permissionIds } }
    });
  } else if (body.permissionCodes !== undefined) {
    targetPermissions = await prisma.permission.findMany({
      where: { code: { in: body.permissionCodes } }
    });
  } else {
    throw badRequest("Provide either permissionIds or permissionCodes");
  }

  if (
    role.name === RoleName.SUPER_ADMINISTRATOR &&
    !targetPermissions.some((p) => p.code === "roles.manage")
  ) {
    throw badRequest("Super Administrator must retain roles.manage permission");
  }

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    if (targetPermissions.length > 0) {
      await tx.rolePermission.createMany({
        data: targetPermissions.map((p) => ({ roleId: id, permissionId: p.id }))
      });
    }
    await tx.role.update({
      where: { id },
      data: {
        permissions: Object.fromEntries(targetPermissions.map((p) => [p.code, true]))
      }
    });
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "ROLE_PERMISSIONS_UPDATE",
    entityType: "role",
    entityId: id,
    details: {
      roleName: role.name,
      permissionCount: targetPermissions.length,
      permissionCodes: targetPermissions.map((p) => p.code)
    },
    req
  });

  const updated = await prisma.role.findUnique({
    where: { id },
    include: {
      rolePermissions: { include: { permission: true } }
    }
  });

  return sendSuccess(
    res,
    {
      ...updated,
      permissions: updated?.rolePermissions.map((rp) => rp.permission) ?? []
    },
    "Role permissions updated successfully"
  );
}

export async function updateUserAssignments(req: Request, res: Response): Promise<Response> {
  const { id } = uuidParamSchema.parse(req.params);
  const body = updateUserAssignmentsSchema.parse(req.body);

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    throw notFoundError("User not found");
  }

  if (body.assignedOfficeId) {
    const office = await prisma.office.findUnique({ where: { id: body.assignedOfficeId } });
    if (!office) {
      throw badRequest("Selected office does not exist");
    }
  }

  await prisma.$transaction(async (tx) => {
    if (body.assignedOfficeId !== undefined) {
      await tx.user.update({
        where: { id },
        data: { assignedOfficeId: body.assignedOfficeId }
      });
    }

    if (body.additionalRoleIds !== undefined) {
      const uniqueIds = Array.from(new Set([user.roleId, ...body.additionalRoleIds]));
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: uniqueIds.map((roleId) => ({ userId: id, roleId }))
      });
    }
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "USER_ASSIGNMENTS_UPDATE",
    entityType: "user",
    entityId: id,
    details: body,
    req
  });

  const updated = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      fullName: true,
      assignedOfficeId: true,
      assignedOffice: { select: { id: true, officeCode: true, name: true, officeLevel: true } },
      role: { select: { id: true, name: true, displayName: true } },
      userRoles: { include: { role: { select: { id: true, name: true, displayName: true } } } }
    }
  });

  return sendSuccess(res, updated, "User assignments updated successfully");
}

export async function listUserAssignments(_req: Request, res: Response): Promise<Response> {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      mfaEnabled: true,
      assignedOfficeId: true,
      assignedOffice: { select: { id: true, officeCode: true, name: true, officeLevel: true } },
      userRoles: {
        include: {
          role: { select: { id: true, name: true, displayName: true } }
        }
      }
    }
  });
  return sendSuccess(res, users, "User assignments retrieved");
}
