import { Router } from "express";
import * as announcementController from "../controllers/announcementController";
import { authenticate, requirePermission } from "../middleware/auth";

export const announcementRouter = Router();

announcementRouter.use(authenticate);

announcementRouter.get("/", announcementController.listAnnouncements);
announcementRouter.post("/", requirePermission("communications.manage"), announcementController.createAnnouncement);
announcementRouter.put("/:id", requirePermission("communications.manage"), announcementController.updateAnnouncement);
announcementRouter.delete("/:id", requirePermission("communications.manage"), announcementController.deleteAnnouncement);
