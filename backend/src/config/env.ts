import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().default("DILG-AID"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  BACKEND_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  STORAGE_ROOT: z.string().default("../storage"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(100).default(25),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(300),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  AI_SERVICE_URL: z.string().default("http://127.0.0.1:8001"),
  AI_SERVICE_INTERNAL_KEY: z.string().min(16).default("dev-internal-service-key-change-me"),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  AI_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.65)
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = {
  ...parsed.data,
  RESOLVED_STORAGE_ROOT: path.resolve(process.cwd(), parsed.data.STORAGE_ROOT),
  MAX_UPLOAD_SIZE_BYTES: parsed.data.MAX_UPLOAD_SIZE_MB * 1024 * 1024
};
