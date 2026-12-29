import { Request, Response } from "express";

export function notFoundHandler(req: Request, res: Response): Response {
  return res.status(404).json({
    success: false,
    code: "ENDPOINT_NOT_FOUND",
    message: `Route ${req.method} ${req.originalUrl} does not exist`
  });
}
