import { Router } from "express";
import * as reportController from "../controllers/reportController";
import { authenticate } from "../middleware/auth";

export const reportRouter = Router();

reportRouter.use(authenticate);

reportRouter.get("/documents", reportController.getDocumentsReport);
reportRouter.get("/submissions", reportController.getSubmissionsReport);
reportRouter.get("/analytics", reportController.getAnalyticsReport);
reportRouter.get("/export/pdf", reportController.exportPdfReport);
reportRouter.get("/export/excel", reportController.exportExcelReport);
