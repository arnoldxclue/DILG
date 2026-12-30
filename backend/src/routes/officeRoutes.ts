import { Router } from "express";
import * as officeController from "../controllers/officeController";
import { authenticate, requirePermission } from "../middleware/auth";

export const officeRouter = Router();

officeRouter.use(authenticate);

officeRouter.get("/", officeController.listOffices);
officeRouter.get("/:id", officeController.getOfficeById);
officeRouter.post("/", requirePermission("offices.manage"), officeController.createOffice);
officeRouter.put("/:id", requirePermission("offices.manage"), officeController.updateOffice);
officeRouter.delete("/:id", requirePermission("offices.manage"), officeController.deactivateOffice);
