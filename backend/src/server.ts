import fs from "fs";
import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { logger } from "./utils/logger";

async function bootstrap(): Promise<void> {
  fs.mkdirSync(env.RESOLVED_STORAGE_ROOT, { recursive: true });
  await prisma.$connect();

  const app = createApp();
  const server = app.listen(env.BACKEND_PORT, () => {
    logger.info("DILG-AID backend listening", {
      port: env.BACKEND_PORT,
      env: env.NODE_ENV
    });
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch(async (err) => {
  logger.error("Failed to start backend server", {
    error: err instanceof Error ? err.message : String(err)
  });
  await prisma.$disconnect();
  process.exit(1);
});
