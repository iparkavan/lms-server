import jwt, { type SignOptions } from "jsonwebtoken";
import { config } from "../config/app.config.js";

export interface CustomJwtPayload {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

export function signJwt(payload: CustomJwtPayload) {
  if (!config.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from environment variables");
  }

  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: (config.JWT_EXPIRES_IN || "7d") as SignOptions["expiresIn"],
  });
}

export function verifyJwt<T = CustomJwtPayload>(token: string): T {
  if (!config.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from environment variables");
  }

  return jwt.verify(token, config.JWT_SECRET) as T;
}
