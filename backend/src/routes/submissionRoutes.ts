import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as requirementController from "../controllers/requirementController";
import { authenticate, requireRole } from "../middleware/auth";

export const submissionRouter = Router();

submissionRouter.use(authenticate);

submissionRouter.get("/", requirementController.listSubmissions);
submissionRouter.post(
  "/",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  requirementController.createSubmission
);
submissionRouter.put(
  "/:id/status",
  requireRole(RoleName.ADMIN, RoleName.REVIEWER, RoleName.DILG_PERSONNEL),
  requirementController.updateSubmissionStatus
);
