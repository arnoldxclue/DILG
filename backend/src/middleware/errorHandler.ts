import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../config/env";
import { ApiError } from "../utils/apiError";
import { logger } from "../utils/logger";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {})
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      success: false,
      code: err.code,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? `Uploaded file exceeds the ${env.MAX_UPLOAD_SIZE_MB} MB limit`
          : err.message
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({
        success: false,
        code: "UNIQUE_CONSTRAINT",
        message: "A record with this unique identifier already exists"
      });
    }
    if (err.code === "P2025") {
      return res.status(404).json({
        success: false,
        code: "RECORD_NOT_FOUND",
        message: "Requested record was not found"
      });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        success: false,
        code: "FOREIGN_KEY_CONSTRAINT",
        message: "Referenced related record does not exist or cannot be modified"
      });
    }
  }

  logger.error("Unhandled backend error", {
    method: req.method,
    path: req.originalUrl,
    error: err instanceof Error ? err.message : String(err)
  });

  return res.status(500).json({
    success: false,
    code: "INTERNAL_SERVER_ERROR",
    message: env.NODE_ENV === "production" ? "An unexpected server error occurred" : err instanceof Error ? err.message : "Unknown error"
  });
}
