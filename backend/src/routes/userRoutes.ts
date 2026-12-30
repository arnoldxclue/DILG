import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as userController from "../controllers/userController";
import { authenticate, requireRole } from "../middleware/auth";

export const userRouter = Router();

userRouter.use(authenticate, requireRole(RoleName.ADMIN));

userRouter.get("/roles", userController.listRoles);
userRouter.get("/", userController.listUsers);
userRouter.post("/", userController.createUser);
userRouter.put("/:id", userController.updateUser);
userRouter.put("/:id/status", userController.updateUserStatus);
userRouter.post("/:id/unlock", userController.unlockUser);
userRouter.post("/:id/reset-password", userController.resetUserPassword);
