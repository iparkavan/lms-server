import { Router } from "express";
import {
  approveAdminCourseController,
  getAdminCourseByIdController,
  getAdminCourseReviewQueueController,
  getAdminCoursesController,
  rejectAdminCourseController,
  reviewAdminCourseController,
} from "../controllers/admin-course.controller.js";

const adminCourseRoutes = Router();

adminCourseRoutes.get("/", getAdminCoursesController);
adminCourseRoutes.get("/review-queue", getAdminCourseReviewQueueController);
adminCourseRoutes.get("/:courseId", getAdminCourseByIdController);
adminCourseRoutes.patch("/:courseId/review", reviewAdminCourseController);
adminCourseRoutes.post("/:courseId/approve", approveAdminCourseController);
adminCourseRoutes.post("/:courseId/reject", rejectAdminCourseController);

export default adminCourseRoutes;
