import { Router } from "express";
import * as assistanceController from "../controllers/assistanceController";
import { authenticate, requirePermission } from "../middleware/auth";

export const assistanceRouter = Router();

assistanceRouter.use(authenticate);

assistanceRouter.get("/", assistanceController.listAssistanceRequests);
assistanceRouter.get("/:id", assistanceController.getAssistanceRequestById);
assistanceRouter.post(
  "/",
  requirePermission("assistance.create"),
  assistanceController.createAssistanceRequest
);
assistanceRouter.put(
  "/:id",
  requirePermission("assistance.create", "assistance.review"),
  assistanceController.updateAssistanceRequest
);
assistanceRouter.post(
  "/:id/submit",
  requirePermission("assistance.create"),
  assistanceController.submitAssistanceRequest
);
assistanceRouter.post(
  "/:id/assign",
  requirePermission("assistance.assign"),
  assistanceController.assignAssistanceRequest
);
assistanceRouter.post(
  "/:id/status",
  requirePermission("assistance.review", "assistance.approve"),
  assistanceController.transitionAssistanceStatus
);
assistanceRouter.post(
  "/:id/documents",
  requirePermission("assistance.create"),
  assistanceController.attachDocumentToRequest
);
assistanceRouter.delete(
  "/:id/documents/:documentId",
  requirePermission("assistance.create"),
  assistanceController.removeDocumentFromRequest
);
