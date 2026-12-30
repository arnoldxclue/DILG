import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { aiRouter } from "./routes/aiRoutes";
import { authRouter } from "./routes/authRoutes";
import { auditRouter } from "./routes/auditRoutes";
import { categoryRouter } from "./routes/categoryRoutes";
import { dashboardRouter } from "./routes/dashboardRoutes";
import { roleRouter } from "./routes/roleRoutes";
import { geographyRouter } from "./routes/geographyRoutes";
import { officeRouter } from "./routes/officeRoutes";
import { assistanceRouter } from "./routes/assistanceRoutes";
import { announcementRouter } from "./routes/announcementRoutes";
import { documentRouter } from "./routes/documentRoutes";
import { healthRouter } from "./routes/healthRoutes";
import { lguRouter } from "./routes/lguRoutes";
import { notificationRouter } from "./routes/notificationRoutes";
import { reportRouter } from "./routes/reportRoutes";
import { requirementRouter } from "./routes/requirementRoutes";
import { reviewRouter } from "./routes/reviewRoutes";
import { settingRouter } from "./routes/settingRoutes";
import { submissionRouter } from "./routes/submissionRoutes";
import { userRouter } from "./routes/userRoutes";
import { errorHandler } from "./middleware/errorHandler";
import { notFoundHandler } from "./middleware/notFound";

export function createApp(): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" }
    })
  );

  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    })
  );

  if (env.NODE_ENV !== "test") {
    app.use(
      "/api",
      rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        limit: env.RATE_LIMIT_MAX_REQUESTS,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: {
          success: false,
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests; please try again shortly."
        }
      })
    );
  }

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/users", userRouter);
  app.use("/api/lgus", lguRouter);
  app.use("/api/categories", categoryRouter);
  app.use("/api/documents", documentRouter);
  app.use("/api/notifications", notificationRouter);
  app.use("/api/requirements", requirementRouter);
  app.use("/api/submissions", submissionRouter);
  app.use("/api/reviews", reviewRouter);
  app.use("/api/reports", reportRouter);
  app.use("/api/audit-logs", auditRouter);
  app.use("/api/settings", settingRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/roles", roleRouter);
  app.use("/api/geography", geographyRouter);
  app.use("/api/offices", officeRouter);
  app.use("/api/assistance-requests", assistanceRouter);
  app.use("/api/announcements", announcementRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
