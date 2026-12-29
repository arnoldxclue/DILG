import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as lguController from "../controllers/lguController";
import { authenticate, requireRole } from "../middleware/auth";

export const lguRouter = Router();

lguRouter.use(authenticate);

lguRouter.get("/", lguController.listLgus);
lguRouter.get("/:id", lguController.getLguById);
lguRouter.post("/", requireRole(RoleName.ADMIN), lguController.createLgu);
lguRouter.put("/:id", requireRole(RoleName.ADMIN), lguController.updateLgu);
lguRouter.delete("/:id", requireRole(RoleName.ADMIN), lguController.deleteLgu);
