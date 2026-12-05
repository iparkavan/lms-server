import { Router } from "express";
import {
  adminLoginController,
  adminSignupController,
} from "../controllers/admin-auth.controller.js";
import { validateSchema } from "../utils/validateSchema.js";
import {
  adminLoginSchema,
  adminSignupSchema,
} from "../validations/auth.validation.js";

const adminAuthRoutes = Router();

adminAuthRoutes.post(
  "/login",
  validateSchema(adminLoginSchema),
  adminLoginController,
);
adminAuthRoutes.post(
  "/signup",
  validateSchema(adminSignupSchema),
  adminSignupController,
);

export default adminAuthRoutes;
