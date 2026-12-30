import { z } from "zod";

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).optional(),
    email: z.string().trim().min(1).optional(),
    password: z.string().min(1, "Password is required"),
    totpCode: z.string().trim().regex(/^\d{6}$/, "MFA verification code must be 6 digits").optional()
  })
  .refine((data) => Boolean(data.identifier || data.email), {
    message: "Email or username is required",
    path: ["identifier"]
  });

export const verifyMfaSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "MFA verification code must be 6 digits")
});

export const disableMfaSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  code: z.string().trim().regex(/^\d{6}$/, "MFA verification code must be 6 digits").optional()
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128)
    .regex(/[A-Z]/, "New password must contain at least one uppercase letter")
    .regex(/[a-z]/, "New password must contain at least one lowercase letter")
    .regex(/[0-9]/, "New password must contain at least one digit")
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  positionTitle: z.string().trim().max(120).nullable().optional()
});
