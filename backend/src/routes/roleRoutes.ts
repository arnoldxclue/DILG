import { Router } from "express";
import * as rolePermissionController from "../controllers/rolePermissionController";
import { authenticate, requirePermission } from "../middleware/auth";

export const roleRouter = Router();

roleRouter.use(authenticate);

roleRouter.get("/", requirePermission("roles.view", "users.view"), rolePermissionController.listRolesWithPermissions);
roleRouter.get(
  "/permissions",
  requirePermission("roles.view", "users.view"),
  rolePermissionController.listPermissionsCatalog
);
roleRouter.put(
  "/:id/permissions",
  requirePermission("roles.manage"),
  rolePermissionController.updateRolePermissions
);
roleRouter.put(
  "/users/:id/assignments",
  requirePermission("users.manage", "roles.manage"),
  rolePermissionController.updateUserAssignments
);
roleRouter.get(
  "/users/assignments",
  requirePermission("users.view", "roles.view"),
  rolePermissionController.listUserAssignments
);
