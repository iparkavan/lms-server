import "express";
import type { RoleType } from "../generated/prisma/enums.js";

export interface GoogleOAuthState {
  mode: "STUDENT" | "INSTRUCTOR";
  redir?: string;
  frontendOrigin?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: {
      id: string;
      email: string | null;
      name: string;
      role: RoleType;
    };
    oauthState?: GoogleOAuthState;
  }
}
