import { RoleType } from "@prisma/client";
import "express";
import "express-session";

declare module "express-serve-static-core" {
  interface Request {
    user?: {
      id: string;
      email: string;
      name: string;
      role: RoleType;
    };
  }
}

declare module "express-session" {
  interface SessionData {
    oauthIntent?: RoleType;
  }
}
