import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import { HTTPSTATUS } from "../config/http.config.js";
import {
  approveCourseService,
  getCourseReviewQueueService,
  submitCourseForReviewService,
} from "../services/course-review.service.js";
import { NotFoundException } from "../utils/app-error.js";

export const submitCourseForReviewController = asyncHandler(async (req, res) => {
  const courseId = req.params.courseId;
  if (!courseId || Array.isArray(courseId)) throw new NotFoundException("Course not found");
  const course = await submitCourseForReviewService(courseId, req.user!.id);
  res.status(HTTPSTATUS.OK).json({ message: "Course submitted for admin review", course });
});

export const getCourseReviewQueueController = asyncHandler(async (_req, res) => {
  const result = await getCourseReviewQueueService();
  res.status(HTTPSTATUS.OK).json(result);
});

export const approveCourseController = asyncHandler(async (req, res) => {
  const courseId = req.params.courseId;
  if (!courseId || Array.isArray(courseId)) throw new NotFoundException("Course not found");
  const course = await approveCourseService(courseId);
  res.status(HTTPSTATUS.OK).json({ message: "Course approved and published", course });
});
