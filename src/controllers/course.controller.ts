// src/modules/course/course.controller.ts
// import * as service from "../services/course.service";
import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import { HTTPSTATUS } from "../config/http.config.js";
import { BadRequestException, NotFoundException } from "../utils/app-error.js";
import { CourseLevel } from "../generated/prisma/enums.js";
import { FullCourseData } from "../validations/course.validation.js";
import {
  getAllCoursesService,
  getCourseService,
  getInstructorOnlyCoursesService,
  saveCompleteCourseService,
  type CourseCatalogQuery,
  type CourseSortBy,
} from "../services/course.service.js";

// 📚 Get All Courses
const queryString = (value: unknown, name: string) => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new BadRequestException(`${name} must be a single value`);
  }
  return value.trim();
};

const queryNumber = (
  value: unknown,
  name: string,
  fallback: number,
  { integer = false, min = 0, max = Number.MAX_SAFE_INTEGER } = {},
) => {
  const rawValue = queryString(value, name);
  if (rawValue === undefined || rawValue === "") return fallback;
  const parsed = Number(rawValue);
  if (
    !Number.isFinite(parsed) ||
    (integer && !Number.isInteger(parsed)) ||
    parsed < min ||
    parsed > max
  ) {
    throw new BadRequestException(`${name} is out of range`);
  }
  return parsed;
};

const parseCourseCatalogQuery = (
  query: Record<string, unknown>,
): CourseCatalogQuery => {
  const search = queryString(query.search ?? query.q, "search");
  const category = queryString(query.category, "category");
  const rawLevel = queryString(query.level, "level")?.toUpperCase();
  const rawSortBy = queryString(query.sortBy, "sortBy") || "popular";
  const minPrice = queryNumber(query.minPrice, "minPrice", 0);
  const maxPrice = queryNumber(
    query.maxPrice,
    "maxPrice",
    Number.MAX_SAFE_INTEGER,
  );
  const page = queryNumber(query.page, "page", 1, {
    integer: true,
    min: 1,
  });
  const pageSize = queryNumber(query.pageSize ?? query.limit, "pageSize", 12, {
    integer: true,
    min: 1,
    max: 50,
  });

  if (search && search.length > 120) {
    throw new BadRequestException("search cannot exceed 120 characters");
  }
  if (category && category.length > 100) {
    throw new BadRequestException("category cannot exceed 100 characters");
  }
  if (rawLevel && !Object.values(CourseLevel).includes(rawLevel as CourseLevel)) {
    throw new BadRequestException(
      "level must be BEGINNER, INTERMEDIATE, or ADVANCED",
    );
  }
  if (
    !["popular", "rating", "newest", "price-asc", "price-desc"].includes(
      rawSortBy,
    )
  ) {
    throw new BadRequestException("sortBy is not supported");
  }
  if (minPrice > maxPrice) {
    throw new BadRequestException("minPrice cannot be greater than maxPrice");
  }

  return {
    page,
    pageSize,
    search: search || undefined,
    category: category && category !== "all" ? category : undefined,
    level: rawLevel as CourseCatalogQuery["level"],
    minPrice: query.minPrice === undefined ? undefined : minPrice,
    maxPrice: query.maxPrice === undefined ? undefined : maxPrice,
    sortBy: rawSortBy as CourseSortBy,
  };
};

export const getAllCoursesController = asyncHandler(async (req, res) => {
  const result = await getAllCoursesService(
    parseCourseCatalogQuery(req.query as Record<string, unknown>),
  );
  res.status(HTTPSTATUS.OK).json(result);
});

export const saveCourseController = asyncHandler(async (req, res) => {
  const instructorId = req.user?.id; // from auth middleware
  const courseData = req.body.courseData;

  const data = req.body as FullCourseData;

  const courseId = await saveCompleteCourseService(data, instructorId!);

  res.status(HTTPSTATUS.CREATED).json({ success: true, courseId });
});

export const getCourseController = asyncHandler(async (req, res) => {
  const { slug } = req.params;
  const slugValue = Array.isArray(slug) ? slug[0] : slug;
  const course = await getCourseService(slugValue);
  if (!course) throw new NotFoundException("Published course not found");
  res.status(HTTPSTATUS.OK).json(course);
});

// export const publishCourse = async (req: Request, res: Response) => {
//   const course = await service.publishCourse(req.params.id);
//   res.json(course);
// };

// export const deleteCourse = async (req: Request, res: Response) => {
//   await service.deleteCourse(req.params.id);
//   res.json({ message: "Course deleted" });
// };

export const getInstructorOnlyCoursesController = asyncHandler(
  async (req, res, next) => {
    const instructorId = req.user?.id;

    const instructorCourse = await getInstructorOnlyCoursesService(
      instructorId!,
    );

    return res.status(HTTPSTATUS.OK).json({
      message: "Instructor courses fetched successfully",
      instructorCourse,
    });
  },
);
