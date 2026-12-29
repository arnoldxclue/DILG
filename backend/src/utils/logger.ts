import { env } from "../config/env";

type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

function shouldLog(level: LogLevel): boolean {
  return LEVEL_RANK[level] >= LEVEL_RANK[env.LOG_LEVEL];
}

function writeLog(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  if (!shouldLog(level)) return;
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    app: env.APP_NAME,
    message,
    ...(context ? { context } : {})
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>) => writeLog("debug", msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => writeLog("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => writeLog("warn", msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => writeLog("error", msg, ctx)
};
