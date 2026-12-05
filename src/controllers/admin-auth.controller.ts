import { Request, Response } from "express";
import { HTTPSTATUS } from "../config/http.config.js";
import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import {
  loginAdminService,
  signupAdminService,
} from "../services/admin-auth.service.js";

export const adminLoginController = asyncHandler(
  async (req: Request, res: Response) => {
    const { email, password } = req.body;
    const result = await loginAdminService(email, password);
    res.status(HTTPSTATUS.OK).json({ success: true, ...result });
  },
);

export const adminSignupController = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await signupAdminService(req.body);
    res.status(HTTPSTATUS.CREATED).json({ success: true, ...result });
  },
);
