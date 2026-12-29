import jwt, { SignOptions } from "jsonwebtoken";
import { RoleName } from "@prisma/client";
import { env } from "../config/env";

export interface JwtPayload {
  sub: string;
  role: RoleName;
  tv: number;
}

export function signAuthToken(payload: JwtPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
    issuer: "dilg-aid-api",
    audience: "dilg-aid-client"
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    issuer: "dilg-aid-api",
    audience: "dilg-aid-client"
  });
  if (typeof decoded !== "object" || !decoded || !("sub" in decoded) || !("role" in decoded) || !("tv" in decoded)) {
    throw new Error("Invalid JWT payload structure");
  }
  return decoded as unknown as JwtPayload;
}
