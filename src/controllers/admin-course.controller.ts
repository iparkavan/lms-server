import { HTTPSTATUS } from "../config/http.config.js";
import { CourseStatus } from "../generated/prisma/enums.js";
import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import {
  getAdminCourseByIdService,
  getAdminCourseReviewQueueService,
  getAdminCoursesService,
  reviewAdminCourseService,
} from "../services/admin-course.service.js";
import { BadRequestException, NotFoundException } from "../utils/app-error.js";
import { adminReviewCourseSchema } from "../validations/course.validation.js";

const getCourseIdParam = (courseIdParam: string | string[] | undefined) => {
  if (!courseIdParam || Array.isArray(courseIdParam)) {
    throw new NotFoundException("Course not found");
  }
  return courseIdParam;
};

export const getAdminCoursesController = asyncHandler(async (req, res) => {
  const rawStatus =
    typeof req.query.status === "string"
      ? req.query.status.trim().toUpperCase()
      : undefined;

  let statusFilter: CourseStatus | undefined;
  if (rawStatus && rawStatus !== "ALL") {
    if (!Object.values(CourseStatus).includes(rawStatus as CourseStatus)) {
      throw new BadRequestException("Invalid course status filter");
    }
    statusFilter = rawStatus as CourseStatus;
  }

  const result = await getAdminCoursesService(statusFilter);
  res.status(HTTPSTATUS.OK).json(result);
});

export const getAdminCourseReviewQueueController = asyncHandler(
  async (_req, res) => {
    const result = await getAdminCourseReviewQueueService();
    res.status(HTTPSTATUS.OK).json(result);
  },
);

export const getAdminCourseByIdController = asyncHandler(async (req, res) => {
  const courseId = getCourseIdParam(req.params.courseId);
  const course = await getAdminCourseByIdService(courseId);
  res.status(HTTPSTATUS.OK).json({ course });
});

export const reviewAdminCourseController = asyncHandler(async (req, res) => {
  const courseId = getCourseIdParam(req.params.courseId);
  const { status, notes } = adminReviewCourseSchema.parse(req.body);
  const course = await reviewAdminCourseService(courseId, status, notes);

  res.status(HTTPSTATUS.OK).json({
    message:
      status === "APPROVED"
        ? "Course approved and published"
        : "Course rejected and returned to instructor",
    course,
  });
});

export const approveAdminCourseController = asyncHandler(async (req, res) => {
  const courseId = getCourseIdParam(req.params.courseId);
  const notes =
    typeof req.body?.notes === "string" ? req.body.notes : undefined;
  const course = await reviewAdminCourseService(courseId, "APPROVED", notes);

  res.status(HTTPSTATUS.OK).json({
    message: "Course approved and published",
    course,
  });
});

export const rejectAdminCourseController = asyncHandler(async (req, res) => {
  const courseId = getCourseIdParam(req.params.courseId);
  const notes =
    typeof req.body?.notes === "string" ? req.body.notes : undefined;
  const course = await reviewAdminCourseService(courseId, "REJECTED", notes);

  res.status(HTTPSTATUS.OK).json({
    message: "Course rejected and returned to instructor",
    course,
  });
});
