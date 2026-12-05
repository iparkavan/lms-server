import { NextFunction, Request, Response } from "express";
import { HTTPSTATUS } from "../config/http.config.js";

export const requireAdmin = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (!req.user) {
    return res.status(HTTPSTATUS.UNAUTHORIZED).json({ message: "Unauthorized" });
  }

  if (req.user.role !== "ADMIN") {
    return res.status(HTTPSTATUS.FORBIDDEN).json({ message: "Admin access required" });
  }

  next();
};
