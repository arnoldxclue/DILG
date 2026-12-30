import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env";
import * as authController from "../controllers/authController";
import { authenticate } from "../middleware/auth";

export const authRouter = Router();

const loginLimiter =
  env.NODE_ENV === "test"
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 25,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: {
          success: false,
          code: "AUTH_RATE_LIMIT",
          message: "Too many login attempts. Please wait 15 minutes and try again."
        }
      });

authRouter.post("/login", loginLimiter, authController.login);
authRouter.post("/logout", authenticate, authController.logout);
authRouter.get("/me", authenticate, authController.getMe);
authRouter.post("/change-password", authenticate, authController.changePassword);
authRouter.put("/profile", authenticate, authController.updateProfile);
authRouter.post("/mfa/setup", authenticate, authController.setupMfa);
authRouter.post("/mfa/verify", authenticate, authController.verifyAndEnableMfa);
authRouter.post("/mfa/disable", authenticate, authController.disableMfa);
authRouter.get("/login-history", authenticate, authController.getLoginHistory);
