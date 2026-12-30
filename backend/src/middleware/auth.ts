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
  roles: RoleName[];
  permissions: string[];
  assignedOfficeId: string | null;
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

const ADMIN_EQUIVALENT_ROLES: RoleName[] = [
  RoleName.ADMIN,
  RoleName.SUPER_ADMINISTRATOR,
  RoleName.DILG_ADMINISTRATOR,
  RoleName.REGIONAL_ADMINISTRATOR,
  RoleName.PROVINCIAL_ADMINISTRATOR
];

const PERSONNEL_EQUIVALENT_ROLES: RoleName[] = [
  RoleName.DILG_PERSONNEL,
  RoleName.CITY_MUNICIPAL_ADMINISTRATOR,
  RoleName.ENCODER
];

const REVIEWER_EQUIVALENT_ROLES: RoleName[] = [
  RoleName.REVIEWER,
  RoleName.APPROVING_OFFICER
];

const VIEWER_EQUIVALENT_ROLES: RoleName[] = [
  RoleName.VIEWER,
  RoleName.READ_ONLY_USER
];

export function isAdminTierRole(role: RoleName): boolean {
  return ADMIN_EQUIVALENT_ROLES.includes(role);
}

export function isReadOnlyRole(role: RoleName): boolean {
  return VIEWER_EQUIVALENT_ROLES.includes(role);
}

export function expandAllowedRoles(allowedRoles: RoleName[]): Set<RoleName> {
  const expanded = new Set<RoleName>();
  for (const role of allowedRoles) {
    expanded.add(role);
    if (role === RoleName.ADMIN) {
      for (const equiv of ADMIN_EQUIVALENT_ROLES) expanded.add(equiv);
    } else if (role === RoleName.DILG_PERSONNEL) {
      for (const equiv of PERSONNEL_EQUIVALENT_ROLES) expanded.add(equiv);
    } else if (role === RoleName.REVIEWER) {
      for (const equiv of REVIEWER_EQUIVALENT_ROLES) expanded.add(equiv);
    } else if (role === RoleName.VIEWER) {
      for (const equiv of VIEWER_EQUIVALENT_ROLES) expanded.add(equiv);
    }
  }
  return expanded;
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
    include: {
      role: {
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true } } }
          }
        }
      },
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: { select: { code: true } } }
              }
            }
          }
        }
      }
    }
  });

  if (!user || !user.isActive) {
    throw unauthorized("Account is inactive or no longer exists");
  }

  if (user.tokenVersion !== payload.tv) {
    throw unauthorized("Session has been invalidated; please sign in again");
  }

  const roleSet = new Set<RoleName>([user.role.name]);
  const permissionSet = new Set<string>();

  for (const rp of user.role.rolePermissions) {
    permissionSet.add(rp.permission.code);
  }
  for (const ur of user.userRoles) {
    roleSet.add(ur.role.name);
    for (const rp of ur.role.rolePermissions) {
      permissionSet.add(rp.permission.code);
    }
  }

  req.user = {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    positionTitle: user.positionTitle,
    role: user.role.name,
    roles: Array.from(roleSet),
    permissions: Array.from(permissionSet),
    assignedOfficeId: user.assignedOfficeId,
    isActive: user.isActive,
    isDemo: user.isDemo
  };

  next();
}

export function requireRole(...allowedRoles: RoleName[]) {
  const expanded = expandAllowedRoles(allowedRoles);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw unauthorized();
    }
    const matches = req.user.roles.some((r) => expanded.has(r));
    if (!matches) {
      throw forbidden(`Role '${req.user.role}' is not authorized to access this resource`);
    }
    next();
  };
}

export function requirePermission(...requiredCodes: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw unauthorized();
    }
    if (req.user.roles.includes(RoleName.SUPER_ADMINISTRATOR)) {
      next();
      return;
    }
    const hasPermission = requiredCodes.some((code) => req.user!.permissions.includes(code));
    if (!hasPermission) {
      throw forbidden(`Missing required permission (${requiredCodes.join(" or ")})`);
    }
    next();
  };
}
