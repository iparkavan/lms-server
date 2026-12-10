// config/passport.ts
import passport from "passport";
import { Strategy as JwtStrategy, ExtractJwt } from "passport-jwt";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { config } from "./app.config.js";
import { handleGoogleAuth } from "../services/auth.service.js";
import { prisma } from "../lib/schema.js";
import { Roles } from "../enums/role.enum.js";

if (!config.JWT_SECRET) {
  throw new Error("JWT_SECRET is missing from environment variables");
}

passport.use(
  new JwtStrategy(
    {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.JWT_SECRET,
    },
    async (payload, done) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: payload.id },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            createdAt: true,
            updatedAt: true,
            studentProfile: true,
            instructorProfile: true,
          },
        });
        if (user) return done(null, user);
        return done(null, false);
      } catch (err) {
        return done(err, false);
      }
    },
  ),
);

/* -------------------------------------------------------------------------- */
/* 🔵 GOOGLE STRATEGY — used for Google OAuth Login                           */
/* -------------------------------------------------------------------------- */
passport.use(
  new GoogleStrategy(
    {
      clientID: config.GOOGLE_CLIENT_ID!,
      clientSecret: config.GOOGLE_CLIENT_SECRET!,
      callbackURL: config.GOOGLE_CALLBACK_URL,
      passReqToCallback: true,
      proxy: true,
    },
    async (req, accessToken, refreshToken, profile, done) => {
      try {
        const intent = req.oauthState?.mode ?? Roles.STUDENT;

        const userType =
          intent === Roles.INSTRUCTOR ? Roles.INSTRUCTOR : Roles.STUDENT;
        const result = await handleGoogleAuth(
          profile,
          accessToken,
          refreshToken,
          userType,
        );

        return done(null, result as any);
      } catch (error) {
        console.error("Google SSO error:", error);
        return done(error as Error, undefined);
      }
    },
  ),
);

export default passport;
