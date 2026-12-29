import { NextFunction, Request, Response } from "express";
import { RoleName } from "@prisma/client";
import { prisma } from "../config/prisma";
import { forbidden, unauthorized } from "../utils/apiError";
import { verifyAuthToken } from "../utils/jwt";

export interface AuthenticatedUser {
  id: string;
  email: string;
  username: string;
  fullName: string;
  positionTitle: string | null;
  role: RoleName;
  isActive: boolean;
  isDemo: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw unauthorized("Missing or malformed Authorization header");
  }

  const token = header.slice(7).trim();
  if (!token) {
    throw unauthorized("Authentication token is empty");
  }

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw unauthorized("Invalid or expired authentication token");
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { role: true }
  });

  if (!user || !user.isActive) {
    throw unauthorized("Account is inactive or no longer exists");
  }

  if (user.tokenVersion !== payload.tv) {
    throw unauthorized("Session has been invalidated; please sign in again");
  }

  req.user = {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    positionTitle: user.positionTitle,
    role: user.role.name,
    isActive: user.isActive,
    isDemo: user.isDemo
  };

  next();
}

export function requireRole(...allowedRoles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw unauthorized();
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw forbidden(`Role '${req.user.role}' is not authorized to access this resource`);
    }
    next();
  };
}
