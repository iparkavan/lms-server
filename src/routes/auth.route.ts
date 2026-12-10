import crypto from "node:crypto";
import { Router } from "express";
import {
  buildFrontendAuthErrorUrl,
  createGoogleOAuthState,
  getDefaultFrontendOrigin,
  getGoogleConfigController,
  getProfileController,
  googleAuthCallbackController,
  googleOneTapController,
  loginSendOtpController,
  resolveFrontendOrigin,
  sanitizeRedirectPath,
  signupSendOtpController,
  verifyGoogleOAuthState,
  verifyOtpController,
} from "../controllers/auth.controller.js";
import passport from "passport";
import {
  loginInstructorController,
  signupInstructorController,
} from "../controllers/instructor-auth.controller.js";
import { Roles } from "../enums/role.enum.js";

const OAUTH_NONCE_COOKIE = "oauth_nonce";

const mapGoogleAuthErrorCode = (error: unknown): string => {
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error || "");

  if (message.includes("no email")) return "google_no_email";
  if (message.includes("not verified")) return "google_unverified_email";
  return "google_auth_failed";
};

const authRoutes = Router();

authRoutes.get("/google/config", getGoogleConfigController);
authRoutes.post("/google/one-tap", googleOneTapController);

authRoutes.get("/google", (req, res, next) => {
  const mode =
    req.query.mode === Roles.INSTRUCTOR ? Roles.INSTRUCTOR : Roles.STUDENT;
  const redir = sanitizeRedirectPath(req.query.redir);
  const frontendOrigin = resolveFrontendOrigin(req);
  const nonce = crypto.randomUUID();

  const stateToken = createGoogleOAuthState({
    mode,
    redir,
    frontendOrigin,
    nonce,
  });

  res.cookie(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });

  passport.authenticate("google", {
    scope: ["profile", "email"],
    state: stateToken,
    prompt: "select_account",
    session: false,
  })(req, res, next);
});

authRoutes.get("/google/callback", (req, res, next) => {
  const cookieNonce = req.cookies?.[OAUTH_NONCE_COOKIE];
  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    path: "/",
  });

  const statePayload = verifyGoogleOAuthState(req.query.state);
  const fallbackOrigin =
    statePayload?.frontendOrigin || getDefaultFrontendOrigin();

  if (req.query.error) {
    const errorCode =
      req.query.error === "access_denied"
        ? "google_access_denied"
        : "google_auth_failed";

    return res.redirect(
      buildFrontendAuthErrorUrl({
        frontendOrigin: fallbackOrigin,
        errorCode,
        mode: statePayload?.mode,
        redir: statePayload?.redir,
      }),
    );
  }

  if (!statePayload || !cookieNonce || cookieNonce !== statePayload.nonce) {
    return res.redirect(
      buildFrontendAuthErrorUrl({
        frontendOrigin: fallbackOrigin,
        errorCode: "google_session_expired",
        mode: statePayload?.mode,
        redir: statePayload?.redir,
      }),
    );
  }

  req.oauthState = {
    mode: statePayload.mode,
    redir: statePayload.redir,
    frontendOrigin: statePayload.frontendOrigin,
  };

  passport.authenticate(
    "google",
    { session: false },
    (err: unknown, authResult: any) => {
      if (err || !authResult?.token || !authResult?.user) {
        if (err) {
          console.error("Google OAuth callback error:", err);
        }

        return res.redirect(
          buildFrontendAuthErrorUrl({
            frontendOrigin: statePayload.frontendOrigin,
            errorCode: mapGoogleAuthErrorCode(err),
            mode: statePayload.mode,
            redir: statePayload.redir,
          }),
        );
      }

      req.user = authResult;
      return googleAuthCallbackController(req, res);
    },
  )(req, res, next);
});

authRoutes.get(
  "/profile",
  passport.authenticate("jwt", { session: false }),
  getProfileController,
);

// STUDENT ROUTES
authRoutes.post("/login/send-otp", loginSendOtpController);
authRoutes.post("/signup/send-otp", signupSendOtpController);
authRoutes.post("/verify-otp", verifyOtpController);

// INSTRUCTOR ROUTES
authRoutes.post("/instructor/signup", signupInstructorController);
authRoutes.post("/instructor/login", loginInstructorController);

export default authRoutes;
