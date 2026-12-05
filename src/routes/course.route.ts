import { Router } from "express";
import { isAuthenticated } from "../middlewares/isAuthenticated.middleware.js";
import { requirePermission } from "../middlewares/requirePermission.middleware.js";
import { validateSchema } from "../utils/validateSchema.js";
import { CourseSchema } from "../validations/course.validation.js";
import { PermissionType } from "../generated/prisma/enums.js";
import {
  getAllCoursesController,
  getCourseController,
  getInstructorOnlyCoursesController,
  saveCourseController,
} from "../controllers/course.controller.js";
import { requireAdmin } from "../middlewares/requireAdmin.middleware.js";
import {
  approveCourseController,
  getCourseReviewQueueController,
} from "../controllers/course-review.controller.js";

const courseRoutes = Router();

courseRoutes.post(
  "/save-full-course",
  isAuthenticated,
  requirePermission(PermissionType.CREATE_COURSE),
  validateSchema(CourseSchema),
  saveCourseController,
);

courseRoutes.get(
  "/",
  // isAuthenticated,
  // controller.createCourse,
  getAllCoursesController,
);

courseRoutes.get(
  "/admin/review-queue",
  isAuthenticated,
  requireAdmin,
  getCourseReviewQueueController,
);
courseRoutes.post(
  "/admin/:courseId/approve",
  isAuthenticated,
  requireAdmin,
  approveCourseController,
);

courseRoutes.get(
  "/get-instructor-courses",
  isAuthenticated,
  getInstructorOnlyCoursesController,
);

courseRoutes.get("/:slug", getCourseController);

export default courseRoutes;
