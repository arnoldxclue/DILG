import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as requirementController from "../controllers/requirementController";
import { authenticate, requireRole } from "../middleware/auth";

export const requirementRouter = Router();

requirementRouter.use(authenticate);

requirementRouter.get("/matrix", requirementController.getComplianceMatrix);
requirementRouter.post(
  "/check-deadlines",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  requirementController.checkDeadlinesAndNotify
);
requirementRouter.get("/", requirementController.listRequirements);
requirementRouter.post("/", requireRole(RoleName.ADMIN), requirementController.createRequirement);
requirementRouter.put("/:id", requireRole(RoleName.ADMIN), requirementController.updateRequirement);
requirementRouter.delete("/:id", requireRole(RoleName.ADMIN), requirementController.deleteRequirement);
