import { Router } from "express";
import multer from "multer";
import { RoleName } from "@prisma/client";
import { env } from "../config/env";
import * as documentController from "../controllers/documentController";
import { authenticate, requireRole } from "../middleware/auth";

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE_BYTES,
    files: 1
  }
});

export const documentRouter = Router();

documentRouter.use(authenticate);

documentRouter.get("/", documentController.listDocuments);
documentRouter.post(
  "/upload",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  uploadMiddleware.single("file"),
  documentController.uploadDocument
);
documentRouter.get("/:id", documentController.getDocumentById);
documentRouter.put(
  "/:id",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  documentController.updateDocument
);
documentRouter.delete(
  "/:id",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL),
  documentController.deleteOrArchiveDocument
);
documentRouter.get(
  "/:id/download",
  requireRole(RoleName.ADMIN, RoleName.DILG_PERSONNEL, RoleName.REVIEWER),
  documentController.downloadDocument
);
documentRouter.get("/:id/history", documentController.getDocumentHistory);
