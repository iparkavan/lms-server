import { Router } from "express";
import {
  googleAuthCallbackController,
  loginSendOtpController,
  signupSendOtpController,
  verifyOtpController,
} from "../controllers/auth.controller.js";
import passport from "passport";
import {
  loginInstructorController,
  signupInstructorController,
} from "../controllers/instructor-auth.controller.js";
import { Roles } from "../enums/role.enum.js";

const authRoutes = Router();

authRoutes.get("/google", (req, res, next) => {
  const mode =
    req.query.mode === Roles.INSTRUCTOR ? Roles.INSTRUCTOR : Roles.STUDENT;

  console.log("[Google] Selected role:", mode);

  req.session.oauthIntent = mode;

  req.session.save((error) => {
    if (error) {
      return next(error);
    }

    passport.authenticate("google", {
      scope: ["profile", "email"],
    })(req, res, next);
  });
});

authRoutes.get(
  "/google/callback",
  passport.authenticate("google", {
    session: false,
  }),
  googleAuthCallbackController,
);

authRoutes.get(
  "/profile",
  passport.authenticate("jwt", { session: false }),
  (req, res) => {
    res.json({ user: req.user });
  },
);

// STUDENT ROUTES
authRoutes.post("/login/send-otp", loginSendOtpController);
authRoutes.post("/signup/send-otp", signupSendOtpController);
authRoutes.post("/verify-otp", verifyOtpController);
// authRoutes.get(
//   "/google",
//   passport.authenticate("google", {
//     scope: ["profile", "email"],
//     session: false,
//   }),
// );

// INSTRUCTOR ROUTES
authRoutes.post("/instructor/signup", signupInstructorController);
authRoutes.post("/instructor/login", loginInstructorController);

// authRoutes.get("/google/callback", (req, res, next) => {
//   passport.authenticate("google", { session: false }, (err, user, info) => {
//     if (err) {
//       console.error("Google Auth Error:", err.message);

//       return res.status(400).json({
//         success: false,
//         message: err.message || "Authentication failed",
//       });
//     }

//     if (!user) {
//       return res.status(401).json({
//         success: false,
//         message: info?.message || "User not found",
//       });
//     }

//     googleAuthCallbackController;
//   })(req, res, next);
// });

export default authRoutes;
