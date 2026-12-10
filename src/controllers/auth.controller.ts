// controllers/studentOtp.ts
import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { generateOtp, verifyOtp } from "../services/otp.service.js";
import {
  googleOneTapSchema,
  loginSchema,
  studentSignUpSchema,
  verifyUserSchema,
} from "../validations/auth.validation.js";
import { HTTPSTATUS } from "../config/http.config.js";
import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import { config } from "../config/app.config.js";
import { BadRequestException, NotFoundException } from "../utils/app-error.js";
import {
  handleGoogleOneTapAuth,
  studentOrInstructorSignInWithOtp,
} from "../services/auth.service.js";
import { prisma } from "../lib/schema.js";
import { Roles } from "../enums/role.enum.js";

export const loginSendOtpController = asyncHandler(
  async (req: Request, res: Response) => {
    const { email } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      throw new NotFoundException("Email not found, Create an account");
    }

    await generateOtp(email);

    res.json({
      message: "OTP sent to email",
      email,
      name: user.name, // Use name from DB
    });
  },
);

export const signupSendOtpController = asyncHandler(
  async (req: Request, res: Response) => {
    const body = studentSignUpSchema.parse(req.body);
    const { email, name } = body;

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new BadRequestException("Email already registered. Please log in.");
    }

    // Send OTP since email is new
    await generateOtp(email);

    res.status(HTTPSTATUS.OK).json({
      message: "OTP sent to email",
      email,
      name,
    });
  },
);

export const verifyOtpController = asyncHandler(
  async (req: Request, res: Response) => {
    const body = verifyUserSchema.parse(req.body);

    const { name, email, otp, type } = body;

    const isValid = await verifyOtp(email, otp);

    if (!isValid)
      return res.status(400).json({ message: "Invalid or expired OTP" });

    const { message, user, token } = await studentOrInstructorSignInWithOtp(
      email,
      name,
      type,
    );

    // Set token in header
    res.setHeader("Authorization", `Bearer ${token}`);

    res.status(HTTPSTATUS.OK).json({
      message,
      user,
      token, // optional in body
    });
  },
);

interface GoogleOAuthStateTokenPayload {
  purpose: "google_oauth";
  mode: "STUDENT" | "INSTRUCTOR";
  redir?: string;
  frontendOrigin: string;
  nonce: string;
}

const getAllowedFrontendOrigins = (): string[] =>
  [config.LOCAL_FRONTEND_ORIGIN, config.FRONTEND_ORIGIN]
    .map((origin) => origin.replace(/\/+$/, ""))
    .filter(Boolean);

export const getDefaultFrontendOrigin = (): string =>
  (config.NODE_ENV === "development"
    ? config.LOCAL_FRONTEND_ORIGIN
    : config.FRONTEND_ORIGIN
  ).replace(/\/+$/, "");

export const resolveFrontendOrigin = (req: Request): string => {
  const allowed = getAllowedFrontendOrigins();
  const candidates = [req.query.origin, req.headers.referer, req.headers.origin];

  for (const candidate of candidates) {
    if (typeof candidate !== "string" || !candidate) continue;
    try {
      const origin = new URL(candidate).origin.replace(/\/+$/, "");
      if (allowed.includes(origin)) {
        return origin;
      }
    } catch {
      // Ignore malformed origin/referer values
    }
  }

  return getDefaultFrontendOrigin();
};

export const sanitizeRedirectPath = (redir: unknown): string | undefined => {
  if (typeof redir !== "string") return undefined;
  const trimmed = redir.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return undefined;
  }
  return trimmed;
};

export const createGoogleOAuthState = (payload: {
  mode: "STUDENT" | "INSTRUCTOR";
  redir?: string;
  frontendOrigin: string;
  nonce: string;
}): string => {
  if (!config.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from environment variables");
  }

  return jwt.sign(
    {
      purpose: "google_oauth",
      mode: payload.mode,
      ...(payload.redir ? { redir: payload.redir } : {}),
      frontendOrigin: payload.frontendOrigin,
      nonce: payload.nonce,
    },
    config.JWT_SECRET,
    { expiresIn: "10m" },
  );
};

export const verifyGoogleOAuthState = (
  stateToken: unknown,
): GoogleOAuthStateTokenPayload | null => {
  if (typeof stateToken !== "string" || !stateToken || !config.JWT_SECRET) {
    return null;
  }

  try {
    const decoded = jwt.verify(
      stateToken,
      config.JWT_SECRET,
    ) as Partial<GoogleOAuthStateTokenPayload>;

    if (decoded.purpose !== "google_oauth" || !decoded.nonce) {
      return null;
    }

    const mode =
      decoded.mode === Roles.INSTRUCTOR ? Roles.INSTRUCTOR : Roles.STUDENT;
    const allowedOrigins = getAllowedFrontendOrigins();
    const frontendOrigin =
      decoded.frontendOrigin && allowedOrigins.includes(decoded.frontendOrigin)
        ? decoded.frontendOrigin
        : getDefaultFrontendOrigin();

    return {
      purpose: "google_oauth",
      mode,
      redir: sanitizeRedirectPath(decoded.redir),
      frontendOrigin,
      nonce: decoded.nonce,
    };
  } catch {
    return null;
  }
};

export const buildFrontendAuthErrorUrl = (options: {
  frontendOrigin?: string;
  errorCode: string;
  mode?: "STUDENT" | "INSTRUCTOR";
  redir?: string;
}): string => {
  const origin = options.frontendOrigin || getDefaultFrontendOrigin();
  const url = new URL(`${origin}/passwordless-auth`);
  url.searchParams.set("action", "login");
  url.searchParams.set("error", options.errorCode);
  if (options.mode === Roles.INSTRUCTOR) {
    url.searchParams.set("mode", Roles.INSTRUCTOR);
  }
  if (options.redir) {
    url.searchParams.set("redir", options.redir);
  }
  return url.toString();
};

export const googleAuthCallbackController = (req: Request, res: Response) => {
  const authResult = req.user as
    | { user?: unknown; token?: string }
    | undefined;
  const redirectOrigin =
    req.oauthState?.frontendOrigin || getDefaultFrontendOrigin();

  if (!authResult?.token || !authResult?.user) {
    return res.redirect(
      buildFrontendAuthErrorUrl({
        frontendOrigin: redirectOrigin,
        errorCode: "google_auth_failed",
        mode: req.oauthState?.mode,
        redir: req.oauthState?.redir,
      }),
    );
  }

  const successUrl = new URL(`${redirectOrigin}/auth/success`);
  successUrl.searchParams.set("token", authResult.token);
  if (req.oauthState?.redir) {
    successUrl.searchParams.set("redir", req.oauthState.redir);
  }

  return res.redirect(successUrl.toString());
};

export const getGoogleConfigController = (_req: Request, res: Response) => {
  res.status(HTTPSTATUS.OK).json({
    clientId: config.GOOGLE_CLIENT_ID || null,
  });
};

export const googleOneTapController = asyncHandler(
  async (req: Request, res: Response) => {
    const { credential, mode } = googleOneTapSchema.parse(req.body);
    const userType =
      mode === Roles.INSTRUCTOR ? Roles.INSTRUCTOR : Roles.STUDENT;

    const result = await handleGoogleOneTapAuth(credential, userType);

    res.setHeader("Authorization", `Bearer ${result.token}`);
    res.status(HTTPSTATUS.OK).json(result);
  },
);

export const getProfileController = (req: Request, res: Response) => {
  res.json({ user: req.user });
};
