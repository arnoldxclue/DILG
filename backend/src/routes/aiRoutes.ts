import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as aiController from "../controllers/aiController";
import { authenticate, requireRole } from "../middleware/auth";

export const aiRouter = Router();

aiRouter.use(authenticate);

aiRouter.get("/health", aiController.getAiHealth);
aiRouter.get("/metrics", aiController.getAiMetrics);
aiRouter.post(
  "/batch/process",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  aiController.batchProcessDocuments
);
aiRouter.post(
  "/documents/:id/process",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  aiController.processDocument
);
aiRouter.get("/documents/:id/analysis", aiController.getDocumentAnalysis);
aiRouter.post(
  "/documents/:id/retry",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  aiController.retryDocumentProcessing
);
aiRouter.put(
  "/analyses/:id/verify",
  requireRole(RoleName.ADMIN, RoleName.REVIEWER),
  aiController.verifyAiAnalysis
);
