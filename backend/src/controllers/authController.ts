import { Request, Response } from "express";
import argon2 from "argon2";
import { NotificationType, Prisma, RoleName } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { isAdminTierRole } from "../middleware/auth";
import { recordAuditLog } from "../services/auditService";
import { notifyRoles } from "../services/notificationService";
import { ApiError, badRequest, forbidden, unauthorized } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { signAuthToken } from "../utils/jwt";
import { generateTotpSecret, generateTotpUri, verifyTotpCode } from "../utils/totp";
import {
  changePasswordSchema,
  disableMfaSchema,
  loginSchema,
  updateProfileSchema,
  verifyMfaSchema
} from "../validators/authValidator";
import { buildPaginationMeta, paginationQuerySchema } from "../validators/common";

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const safeUserSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  positionTitle: true,
  isActive: true,
  isDemo: true,
  mfaEnabled: true,
  assignedOfficeId: true,
  assignedOffice: {
    select: {
      id: true,
      officeCode: true,
      name: true,
      officeLevel: true
    }
  },
  lastLoginAt: true,
  createdAt: true,
  role: {
    select: {
      id: true,
      name: true,
      displayName: true,
      permissions: true,
      rolePermissions: {
        include: {
          permission: { select: { code: true } }
        }
      }
    }
  },
  userRoles: {
    include: {
      role: {
        select: {
          id: true,
          name: true,
          displayName: true,
          rolePermissions: {
            include: {
              permission: { select: { code: true } }
            }
          }
        }
      }
    }
  }
} satisfies Prisma.UserSelect;

type SafeUserRecord = Prisma.UserGetPayload<{ select: typeof safeUserSelect }>;

function formatAuthUser(user: SafeUserRecord) {
  const roleSet = new Set<RoleName>([user.role.name]);
  const permSet = new Set<string>();

  for (const rp of user.role.rolePermissions) {
    permSet.add(rp.permission.code);
  }
  for (const ur of user.userRoles) {
    roleSet.add(ur.role.name);
    for (const rp of ur.role.rolePermissions) {
      permSet.add(rp.permission.code);
    }
  }

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    positionTitle: user.positionTitle,
    isActive: user.isActive,
    isDemo: user.isDemo,
    mfaEnabled: user.mfaEnabled,
    assignedOfficeId: user.assignedOfficeId,
    assignedOffice: user.assignedOffice,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    role: {
      id: user.role.id,
      name: user.role.name,
      displayName: user.role.displayName,
      permissions: user.role.permissions
    },
    roles: Array.from(roleSet),
    permissions: Array.from(permSet)
  };
}

function extractClientContext(req: Request) {
  const forwarded = req.headers["x-forwarded-for"];
  const ipAddress =
    typeof forwarded === "string"
      ? forwarded.split(",")[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.ip ?? null;
  const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 300) : null;
  return { ipAddress, userAgent };
}

async function logLoginAttempt(params: {
  userId?: string | null;
  username: string;
  success: boolean;
  failureReason?: string | null;
  mfaUsed?: boolean;
  req: Request;
}) {
  const { ipAddress, userAgent } = extractClientContext(params.req);
  await prisma.loginHistory.create({
    data: {
      userId: params.userId ?? null,
      username: params.username,
      success: params.success,
      failureReason: params.failureReason ?? null,
      mfaUsed: params.mfaUsed ?? false,
      ipAddress,
      userAgent
    }
  });
}

async function recordFailedAttemptAndMaybeLock(user: {
  id: string;
  username: string;
  failedLoginAttempts: number;
}, failureReason: string, mfaUsed: boolean, req: Request): Promise<never> {
  const nextAttempts = user.failedLoginAttempts + 1;
  const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: nextAttempts,
      lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null
    }
  });

  await logLoginAttempt({
    userId: user.id,
    username: user.username,
    success: false,
    failureReason: shouldLock ? "ACCOUNT_LOCKED" : failureReason,
    mfaUsed,
    req
  });

  if (shouldLock) {
    await notifyRoles({
      roles: [RoleName.ADMIN, RoleName.SUPER_ADMINISTRATOR, RoleName.DILG_ADMINISTRATOR],
      type: NotificationType.SYSTEM,
      title: "Account Temporarily Locked",
      message: `Account '${user.username}' was locked after ${MAX_FAILED_LOGIN_ATTEMPTS} consecutive failed login attempts.`,
      entityType: "user",
      entityId: user.id
    });
    throw new ApiError(
      423,
      "Account temporarily locked after 5 consecutive failed attempts. Try again in 15 minutes or contact an administrator.",
      "ACCOUNT_LOCKED"
    );
  }

  throw unauthorized(mfaUsed ? "Invalid 6-digit MFA verification code" : "Invalid credentials");
}

export async function login(req: Request, res: Response): Promise<Response> {
  const parsed = loginSchema.parse(req.body);
  const identifier = (parsed.identifier ?? parsed.email)!.toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { username: identifier }]
    },
    select: {
      id: true,
      email: true,
      username: true,
      fullName: true,
      passwordHash: true,
      isActive: true,
      mfaEnabled: true,
      mfaSecret: true,
      failedLoginAttempts: true,
      lockedUntil: true,
      tokenVersion: true,
      role: { select: { name: true } }
    }
  });

  if (!user) {
    await logLoginAttempt({
      username: identifier,
      success: false,
      failureReason: "USER_NOT_FOUND",
      req
    });
    throw unauthorized("Invalid credentials");
  }

  if (!user.isActive) {
    await logLoginAttempt({
      userId: user.id,
      username: user.username,
      success: false,
      failureReason: "ACCOUNT_INACTIVE",
      req
    });
    throw unauthorized("Your account is deactivated. Contact an administrator.");
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await logLoginAttempt({
      userId: user.id,
      username: user.username,
      success: false,
      failureReason: "ACCOUNT_LOCKED",
      req
    });
    throw new ApiError(
      423,
      "Account temporarily locked due to failed login attempts. Try again later or ask an administrator to unlock it.",
      "ACCOUNT_LOCKED"
    );
  }

  const passwordValid = await argon2.verify(user.passwordHash, parsed.password);
  if (!passwordValid) {
    return recordFailedAttemptAndMaybeLock(user, "INVALID_CREDENTIALS", false, req);
  }

  if (user.mfaEnabled) {
    if (!parsed.totpCode) {
      return sendSuccess(
        res,
        {
          mfaRequired: true,
          user: {
            id: user.id,
            username: user.username,
            fullName: user.fullName
          }
        },
        "Multi-factor verification code required"
      );
    }

    const totpValid = verifyTotpCode(user.mfaSecret, parsed.totpCode);
    if (!totpValid) {
      return recordFailedAttemptAndMaybeLock(user, "INVALID_MFA_CODE", true, req);
    }
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null
    },
    select: { ...safeUserSelect, tokenVersion: true }
  });

  const token = signAuthToken({
    sub: updated.id,
    role: updated.role.name,
    tv: updated.tokenVersion
  });

  await logLoginAttempt({
    userId: updated.id,
    username: updated.username,
    success: true,
    mfaUsed: updated.mfaEnabled,
    req
  });

  await recordAuditLog({
    userId: updated.id,
    action: "AUTH_LOGIN",
    entityType: "user",
    entityId: updated.id,
    details: { role: updated.role.name, mfaUsed: updated.mfaEnabled },
    req
  });

  const { tokenVersion: _tv, ...rawUser } = updated;
  return sendSuccess(
    res,
    { token, mfaRequired: false, user: formatAuthUser(rawUser) },
    "Signed in successfully"
  );
}

export async function logout(req: Request, res: Response): Promise<Response> {
  const userId = req.user!.id;
  await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } }
  });

  await recordAuditLog({
    userId,
    action: "AUTH_LOGOUT",
    entityType: "user",
    entityId: userId,
    req
  });

  return sendSuccess(res, null, "Signed out and session invalidated");
}

export async function getMe(req: Request, res: Response): Promise<Response> {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: safeUserSelect
  });

  if (!user) {
    throw unauthorized("Authenticated user no longer exists");
  }

  return sendSuccess(res, formatAuthUser(user), "Authenticated profile retrieved");
}

export async function changePassword(req: Request, res: Response): Promise<Response> {
  const parsed = changePasswordSchema.parse(req.body);
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: { role: true }
  });

  if (!user) {
    throw unauthorized();
  }

  const matches = await argon2.verify(user.passwordHash, parsed.currentPassword);
  if (!matches) {
    throw badRequest("Current password is incorrect");
  }

  if (parsed.currentPassword === parsed.newPassword) {
    throw badRequest("New password must differ from current password");
  }

  const newHash = await argon2.hash(parsed.newPassword, { type: argon2.argon2id });
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: newHash,
      tokenVersion: { increment: 1 }
    },
    select: { id: true, tokenVersion: true, role: { select: { name: true } } }
  });

  const newToken = signAuthToken({
    sub: updated.id,
    role: updated.role.name,
    tv: updated.tokenVersion
  });

  await recordAuditLog({
    userId: user.id,
    action: "AUTH_CHANGE_PASSWORD",
    entityType: "user",
    entityId: user.id,
    req
  });

  return sendSuccess(res, { token: newToken }, "Password updated successfully");
}

export async function updateProfile(req: Request, res: Response): Promise<Response> {
  const parsed = updateProfileSchema.parse(req.body);
  const updated = await prisma.user.update({
    where: { id: req.user!.id },
    data: {
      fullName: parsed.fullName,
      positionTitle: parsed.positionTitle ?? null
    },
    select: safeUserSelect
  });

  await recordAuditLog({
    userId: req.user!.id,
    action: "AUTH_PROFILE_UPDATE",
    entityType: "user",
    entityId: req.user!.id,
    details: { fullName: parsed.fullName },
    req
  });

  return sendSuccess(res, formatAuthUser(updated), "Profile updated successfully");
}

export async function setupMfa(req: Request, res: Response): Promise<Response> {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) throw unauthorized();

  const secret = generateTotpSecret();
  await prisma.user.update({
    where: { id: user.id },
    data: { mfaSecret: secret, mfaEnabled: false }
  });

  const otpauthUri = generateTotpUri({
    secret,
    accountName: user.email,
    issuer: "DILG-AID"
  });

  await recordAuditLog({
    userId: user.id,
    action: "AUTH_MFA_SETUP_INITIATED",
    entityType: "user",
    entityId: user.id,
    req
  });

  return sendSuccess(
    res,
    {
      secret,
      otpauthUri,
      mfaEnabled: false
    },
    "MFA enrollment secret generated. Enter the 6-digit code from your authenticator app to activate."
  );
}

export async function verifyAndEnableMfa(req: Request, res: Response): Promise<Response> {
  const parsed = verifyMfaSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user || !user.mfaSecret) {
    throw badRequest("Initiate MFA setup before verifying a code");
  }

  const valid = verifyTotpCode(user.mfaSecret, parsed.code);
  if (!valid) {
    throw badRequest("Invalid 6-digit authenticator verification code");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { mfaEnabled: true }
  });

  await recordAuditLog({
    userId: user.id,
    action: "AUTH_MFA_ENABLED",
    entityType: "user",
    entityId: user.id,
    req
  });

  return sendSuccess(res, { mfaEnabled: true }, "Multi-factor authentication enabled successfully");
}

export async function disableMfa(req: Request, res: Response): Promise<Response> {
  const parsed = disableMfaSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) throw unauthorized();

  const matches = await argon2.verify(user.passwordHash, parsed.currentPassword);
  if (!matches) {
    throw badRequest("Current password is incorrect");
  }

  if (user.mfaEnabled && parsed.code) {
    const codeValid = verifyTotpCode(user.mfaSecret, parsed.code);
    if (!codeValid) {
      throw badRequest("Invalid 6-digit authenticator code");
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { mfaEnabled: false, mfaSecret: null }
  });

  await recordAuditLog({
    userId: user.id,
    action: "AUTH_MFA_DISABLED",
    entityType: "user",
    entityId: user.id,
    req
  });

  return sendSuccess(res, { mfaEnabled: false }, "Multi-factor authentication disabled");
}

const loginHistoryQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(["self", "all"]).default("self"),
  success: z.enum(["true", "false"]).optional()
});

export async function getLoginHistory(req: Request, res: Response): Promise<Response> {
  const query = loginHistoryQuerySchema.parse(req.query);
  const canViewAll = isAdminTierRole(req.user!.role) || req.user!.permissions.includes("audit.view");

  if (query.scope === "all" && !canViewAll) {
    throw forbidden("You are not authorized to inspect system-wide login history");
  }

  const where: Prisma.LoginHistoryWhereInput = {
    ...(query.scope === "self" ? { userId: req.user!.id } : {}),
    ...(query.success !== undefined ? { success: query.success === "true" } : {}),
    ...(query.search
      ? {
          OR: [
            { username: { contains: query.search, mode: "insensitive" } },
            { failureReason: { contains: query.search, mode: "insensitive" } },
            { ipAddress: { contains: query.search, mode: "insensitive" } }
          ]
        }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await prisma.$transaction([
    prisma.loginHistory.findMany({
      where,
      include: {
        user: {
          select: { id: true, fullName: true, username: true, role: { select: { name: true, displayName: true } } }
        }
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.loginHistory.count({ where })
  ]);

  return sendSuccess(res, rows, "Login history retrieved", 200, buildPaginationMeta(query.page, query.limit, total));
}
