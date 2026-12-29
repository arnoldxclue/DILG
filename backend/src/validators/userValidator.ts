import { RoleName } from "@prisma/client";
import { z } from "zod";
import { paginationQuerySchema } from "./common";

export const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.nativeEnum(RoleName).optional(),
  isActive: z.enum(["true", "false"]).optional()
});

export const createUserSchema = z.object({
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username can only contain letters, numbers, underscores, dots, and hyphens")
    .toLowerCase(),
  fullName: z.string().trim().min(2).max(120),
  positionTitle: z.string().trim().max(120).optional(),
  roleId: z.string().uuid("Valid roleId is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one digit"),
  isDemo: z.boolean().optional().default(false)
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  positionTitle: z.string().trim().max(120).nullable().optional(),
  roleId: z.string().uuid().optional(),
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one digit")
    .optional()
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean()
});
