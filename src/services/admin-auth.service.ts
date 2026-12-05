import { RoleType } from "../generated/prisma/enums.js";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/schema.js";
import {
  ConflictException,
  UnauthorizedException,
} from "../utils/app-error.js";
import { compareValue, hashValue } from "../utils/bcrypt.js";
import { signJwt } from "../utils/jwt.js";

export const signupAdminService = async (data: {
  name: string;
  email: string;
  password: string;
}) => {
  const email = data.email.trim().toLowerCase();
  const hashedPassword = await hashValue(data.password, 12);

  try {
    const user = await prisma.$transaction(
      async (tx) => {
        const existingAdmin = await tx.user.findFirst({
          where: { role: RoleType.ADMIN },
          select: { id: true },
        });
        if (existingAdmin) {
          throw new ConflictException("An admin account already exists; signup is closed");
        }

        const existingUser = await tx.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
          select: { id: true },
        });
        if (existingUser) {
          throw new ConflictException("An account with this email already exists");
        }

        return tx.user.create({
          data: {
            name: data.name.trim(),
            email,
            password: hashedPassword,
            role: RoleType.ADMIN,
            accounts: {
              create: {
                provider: "EMAIL",
                providerAccountId: email,
              },
            },
          },
          select: { id: true, name: true, email: true, role: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const token = signJwt({
      id: user.id,
      name: user.name,
      email: user.email ?? undefined,
      role: user.role,
    });

    return { message: "Admin account created", user, token };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2002")
    ) {
      throw new ConflictException(
        "An admin account already exists or this email is already in use",
      );
    }
    throw error;
  }
};

export const loginAdminService = async (email: string, password: string) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findFirst({
    where: { email: { equals: normalizedEmail, mode: "insensitive" } },
  });

  // Keep the response identical for unknown users, non-admins, and bad passwords.
  if (
    !user ||
    user.role !== RoleType.ADMIN ||
    !user.password ||
    !(await compareValue(password, user.password))
  ) {
    throw new UnauthorizedException("Invalid email or password");
  }

  const token = signJwt({
    id: user.id,
    name: user.name,
    email: user.email ?? undefined,
    role: user.role,
  });

  return {
    message: "Admin login successful",
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    token,
  };
};
