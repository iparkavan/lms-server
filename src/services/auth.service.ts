// import { PrismaClient, ProviderType, RoleType, User } from "@prisma/client";
// import { signJwt } from "../utils/jwt";
// import { prisma } from "../lib/schema";
// import { ProviderType, RoleType } from "../generated/prisma/enums";

import { createRemoteJWKSet, jwtVerify } from "jose";
import { Prisma } from "../generated/prisma/client.js";
import { ProviderType, RoleType } from "../generated/prisma/enums.js";
import { prisma } from "../lib/schema.js";
import { signJwt } from "../utils/jwt.js";
import { config } from "../config/app.config.js";
import { BadRequestException, UnauthorizedException } from "../utils/app-error.js";

// const prisma = new PrismaClient();

export interface AuthInput {
  email: string;
  name?: string | null;
  provider: ProviderType | "EMAIL";
  providerAccountId: string;
  userType?: "STUDENT" | "INSTRUCTOR"; // NEW: dynamic role
  accessToken?: string | null;
  refreshToken?: string | null;
}

const sanitizeUser = <T extends { password?: string | null }>(user: T) => {
  const { password: _password, ...safeUser } = user;
  return safeUser;
};

const deriveProfileCompletion = (user: {
  role: RoleType;
  studentProfile?: unknown | null;
  instructorProfile?: unknown | null;
}) => {
  if (user.role === RoleType.STUDENT) return !!user.studentProfile;
  if (user.role === RoleType.INSTRUCTOR) return !!user.instructorProfile;
  return true; // ADMIN
};

export const signInOrCreateUser = async (data: AuthInput) => {
  const {
    email,
    name,
    provider,
    providerAccountId,
    userType,
    accessToken,
    refreshToken,
  } = data;

  const normalizedProvider =
    provider === "EMAIL" ? ProviderType.EMAIL : provider;

  return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // 1️⃣ For OAuth providers, check if this provider account is already linked
    if (normalizedProvider !== ProviderType.EMAIL) {
      const existingOAuthAccount = await tx.account.findUnique({
        where: {
          provider_providerAccountId: {
            provider: normalizedProvider,
            providerAccountId,
          },
        },
        include: {
          user: {
            include: {
              studentProfile: true,
              instructorProfile: true,
            },
          },
        },
      });

      if (existingOAuthAccount?.user) {
        if (accessToken !== undefined || refreshToken !== undefined) {
          await tx.account.update({
            where: { id: existingOAuthAccount.id },
            data: {
              ...(accessToken !== undefined ? { accessToken } : {}),
              ...(refreshToken ? { refreshToken } : {}),
            },
          });
        }

        const existingUser = existingOAuthAccount.user;
        const token = signJwt({
          id: existingUser.id,
          name: existingUser.name,
          email: existingUser.email || email,
          role: existingUser.role,
        });

        return {
          message: "User logged in successfully",
          user: sanitizeUser(existingUser),
          isProfileComplete: deriveProfileCompletion(existingUser),
          token,
        };
      }
    }

    // 2️⃣ Check if user already exists by email (case-insensitive)
    const user = await tx.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      include: {
        studentProfile: true,
        instructorProfile: true,
      },
    });

    // 3️⃣ If user exists, link provider account if needed and sign in
    if (user) {
      const accountProviderId =
        normalizedProvider === ProviderType.EMAIL ? email : providerAccountId;

      const existingAccount = await tx.account.findUnique({
        where: {
          provider_providerAccountId: {
            provider: normalizedProvider,
            providerAccountId: accountProviderId,
          },
        },
      });

      if (!existingAccount) {
        await tx.account.create({
          data: {
            userId: user.id,
            provider: normalizedProvider,
            providerAccountId: accountProviderId,
            accessToken:
              normalizedProvider === ProviderType.EMAIL ? null : accessToken,
            refreshToken:
              normalizedProvider === ProviderType.EMAIL ? null : refreshToken,
          },
        });
      } else if (
        normalizedProvider !== ProviderType.EMAIL &&
        (accessToken !== undefined || refreshToken !== undefined)
      ) {
        await tx.account.update({
          where: { id: existingAccount.id },
          data: {
            ...(accessToken !== undefined ? { accessToken } : {}),
            ...(refreshToken ? { refreshToken } : {}),
          },
        });
      }

      const token = signJwt({
        id: user.id,
        name: user.name,
        email: user.email!,
        role: user.role,
      });

      return {
        message: "User logged in successfully",
        user: sanitizeUser(user),
        isProfileComplete: deriveProfileCompletion(user),
        token,
      };
    }

    // 4️⃣ If user does NOT exist → create new user
    const newUser = await tx.user.create({
      data: {
        email,
        name: name || "New User",
        role:
          userType === "INSTRUCTOR" ? RoleType.INSTRUCTOR : RoleType.STUDENT,
      },
    });

    // 5️⃣ Create account for provider
    await tx.account.create({
      data: {
        userId: newUser.id,
        provider: normalizedProvider,
        providerAccountId:
          normalizedProvider === ProviderType.EMAIL ? email : providerAccountId,
        accessToken:
          normalizedProvider === ProviderType.EMAIL ? null : accessToken,
        refreshToken:
          normalizedProvider === ProviderType.EMAIL ? null : refreshToken,
      },
    });

    // 6️⃣ Create InstructorProfile if userType = INSTRUCTOR
    const instructorProfile =
      userType === "INSTRUCTOR"
        ? await tx.instructorProfile.create({
            data: {
              userId: newUser.id,
            },
          })
        : null;

    const userWithProfiles = {
      ...newUser,
      studentProfile: null,
      instructorProfile,
    };

    // 7️⃣ Sign JWT token
    const token = signJwt({
      id: newUser.id,
      name: newUser.name,
      email: newUser.email!,
      role: newUser.role,
    });

    return {
      message: "User registered successfully",
      user: sanitizeUser(userWithProfiles),
      isProfileComplete: deriveProfileCompletion(userWithProfiles),
      token,
    };
  });
};

// ----------------------------
// OPTIONAL helper for OTP flow
// ----------------------------
export const studentOrInstructorSignInWithOtp = async (
  email: string,
  name?: string,
  type: "STUDENT" | "INSTRUCTOR" = "STUDENT",
) => {
  return await signInOrCreateUser({
    email,
    name,
    provider: "EMAIL",
    providerAccountId: email,
    userType: type,
  });
};

// ----------------------------
// OPTIONAL helper for Google OAuth
// ----------------------------

export const handleGoogleAuth = async (
  profile: any,
  accessToken: string,
  refreshToken: string,
  type: "STUDENT" | "INSTRUCTOR" = "STUDENT",
) => {
  const primaryEmail = profile.emails?.[0];
  const email = primaryEmail?.value?.trim().toLowerCase();
  const isEmailVerified =
    primaryEmail?.verified ?? profile._json?.email_verified;

  if (!email) {
    throw new Error("Google account has no email");
  }

  if (isEmailVerified === false) {
    throw new Error("Google account email is not verified");
  }

  const googleId = profile.id;
  if (!googleId) {
    throw new Error("Google account profile id is missing");
  }

  const name =
    profile.displayName?.trim() ||
    [profile.name?.givenName, profile.name?.familyName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    email.split("@")[0];

  return await signInOrCreateUser({
    email,
    name,
    provider: ProviderType.GOOGLE,
    providerAccountId: googleId,
    accessToken,
    refreshToken,
    userType: type,
  });
};

const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

export const handleGoogleOneTapAuth = async (
  credential: string,
  type: "STUDENT" | "INSTRUCTOR" = "STUDENT",
) => {
  if (!config.GOOGLE_CLIENT_ID) {
    throw new Error("GOOGLE_CLIENT_ID is missing from environment variables");
  }

  let payload: {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    given_name?: string;
    family_name?: string;
  };

  try {
    const verified = await jwtVerify(credential, googleJwks, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: config.GOOGLE_CLIENT_ID,
    });
    payload = verified.payload as typeof payload;
  } catch {
    throw new UnauthorizedException("Invalid or expired Google credential");
  }

  const email = payload.email?.trim().toLowerCase();
  if (!email) {
    throw new BadRequestException("Google account has no email");
  }

  if (payload.email_verified !== true) {
    throw new BadRequestException("Google account email is not verified");
  }

  if (!payload.sub) {
    throw new BadRequestException("Google account profile id is missing");
  }

  const name =
    payload.name?.trim() ||
    [payload.given_name, payload.family_name]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    email.split("@")[0];

  return await signInOrCreateUser({
    email,
    name,
    provider: ProviderType.GOOGLE,
    providerAccountId: payload.sub,
    userType: type,
  });
};
