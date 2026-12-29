import { Router } from "express";
import * as dashboardController from "../controllers/dashboardController";
import { authenticate } from "../middleware/auth";

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get("/summary", dashboardController.getDashboardSummary);
dashboardRouter.get("/document-statistics", dashboardController.getDocumentStatistics);
dashboardRouter.get("/submission-statistics", dashboardController.getSubmissionStatistics);
