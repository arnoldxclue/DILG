import { Router } from "express";
import { RoleName } from "@prisma/client";
import * as reviewController from "../controllers/reviewController";
import { authenticate, requireRole } from "../middleware/auth";

export const reviewRouter = Router();

reviewRouter.use(authenticate);

reviewRouter.get("/", reviewController.listReviews);
reviewRouter.post("/", requireRole(RoleName.ADMIN, RoleName.REVIEWER), reviewController.createReview);
reviewRouter.put("/:id", requireRole(RoleName.ADMIN, RoleName.REVIEWER), reviewController.updateReview);
