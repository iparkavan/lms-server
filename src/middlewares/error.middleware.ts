import type { Request, Response, NextFunction } from "express";
import { logError } from "../utils/log-error.js";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/app-error.js";

export function errorMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  logError(error, req);

  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      ...(error.errorCode ? { errorCode: error.errorCode } : {}),
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2003") {
      res.status(400).json({
        success: false,
        message:
          "Invalid reference. The selected category or related record does not exist.",
        code: error.code,
      });
      return;
    }

    if (error.code === "P2002") {
      res.status(409).json({
        success: false,
        message: "A record with this unique value already exists.",
        code: error.code,
      });
      return;
    }

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "The requested record was not found.",
        code: error.code,
      });
      return;
    }
  }

  res.status(500).json({
    success: false,
    message: "An unexpected server error occurred.",
  });
}
