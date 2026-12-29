import { Router } from "express";
import { prisma } from "../config/prisma";
import { sendSuccess } from "../utils/apiResponse";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  return sendSuccess(
    res,
    {
      service: "dilg-aid-backend",
      database: "connected",
      timestamp: new Date().toISOString()
    },
    "Service healthy"
  );
});
