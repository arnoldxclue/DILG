import { Request, Response } from "express";
import argon2 from "argon2";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { badRequest, unauthorized } from "../utils/apiError";
import { sendSuccess } from "../utils/apiResponse";
import { signAuthToken } from "../utils/jwt";
import { changePasswordSchema, loginSchema, updateProfileSchema } from "../validators/authValidator";

const safeUserSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  positionTitle: true,
  isActive: true,
  isDemo: true,
  lastLoginAt: true,
  createdAt: true,
  role: {
    select: {
      id: true,
      name: true,
      displayName: true,
      permissions: true
    }
  }
};

export async function login(req: Request, res: Response): Promise<Response> {
  const parsed = loginSchema.parse(req.body);
  const identifier = (parsed.identifier ?? parsed.email ?? "").trim().toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { username: identifier }]
    },
    include: { role: true }
  });

  if (!user) {
    await recordAuditLog({
      action: "AUTH_LOGIN_FAILED",
      entityType: "auth",
      details: { identifier, reason: "UNKNOWN_ACCOUNT" },
      req
    });
    throw unauthorized("Invalid credentials");
  }

  if (!user.isActive) {
    await recordAuditLog({
      userId: user.id,
      action: "AUTH_LOGIN_BLOCKED",
      entityType: "user",
      entityId: user.id,
      details: { reason: "ACCOUNT_INACTIVE" },
      req
    });
    throw unauthorized("Account is deactivated. Please contact your system administrator.");
  }

  const valid = await argon2.verify(user.passwordHash, parsed.password);
  if (!valid) {
    await recordAuditLog({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      entityType: "user",
      entityId: user.id,
      details: { reason: "INVALID_PASSWORD" },
      req
    });
    throw unauthorized("Invalid credentials");
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: { ...safeUserSelect, tokenVersion: true }
  });

  const token = signAuthToken({
    sub: updated.id,
    role: updated.role.name,
    tv: updated.tokenVersion
  });

  await recordAuditLog({
    userId: updated.id,
    action: "AUTH_LOGIN",
    entityType: "user",
    entityId: updated.id,
    details: { role: updated.role.name },
    req
  });

  const { tokenVersion: _tv, ...sanitizedUser } = updated;
  return sendSuccess(res, { token, user: sanitizedUser }, "Signed in successfully");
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

  return sendSuccess(res, user, "Authenticated profile retrieved");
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

  return sendSuccess(res, updated, "Profile updated successfully");
}
