import { prisma } from "../lib/schema.js";
import { NotFoundException } from "../utils/app-error.js";
import { FullCourseData } from "../validations/course.validation.js";
import { CourseLevel } from "../generated/prisma/enums.js";
import slugify from "slugify";
import { Prisma } from "../generated/prisma/client.js";

export type CourseSortBy = "popular" | "rating" | "newest" | "price-asc" | "price-desc";

export interface CourseCatalogQuery {
  page: number;
  pageSize: number;
  search?: string;
  category?: string;
  level?: CourseLevel;
  minPrice?: number;
  maxPrice?: number;
  sortBy: CourseSortBy;
}

const courseCatalogInclude = {
  category: true,
  instructor: {
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  },
  _count: {
    select: {
      reviews: true,
      enrollments: true,
    },
  },
} satisfies Prisma.CourseInclude;

export const getAllCoursesService = async (query: CourseCatalogQuery) => {
  const where: Prisma.CourseWhereInput = {
    published: true,
    status: { in: ["APPROVED", "PUBLISHED"] },
  };

  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: "insensitive" } },
      { subtitle: { contains: query.search, mode: "insensitive" } },
      { description: { contains: query.search, mode: "insensitive" } },
      {
        instructor: {
          user: { name: { contains: query.search, mode: "insensitive" } },
        },
      },
    ];
  }
  if (query.category) {
    where.category = {
      OR: [
        { id: query.category },
        { slug: query.category },
        { name: { equals: query.category, mode: "insensitive" } },
      ],
    };
  }
  if (query.level) where.level = query.level;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.price = {
      ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
    };
  }

  const orderBy: Prisma.CourseOrderByWithRelationInput[] = (() => {
    switch (query.sortBy) {
      case "rating":
        return [{ instructor: { rating: "desc" } }, { createdAt: "desc" }];
      case "newest":
        return [{ createdAt: "desc" }];
      case "price-asc":
        return [{ price: "asc" }, { createdAt: "desc" }];
      case "price-desc":
        return [{ price: "desc" }, { createdAt: "desc" }];
      default:
        return [{ enrollments: { _count: "desc" } }, { createdAt: "desc" }];
    }
  })();

  const [courses, totalItems] = await Promise.all([
    prisma.course.findMany({
      where,
      include: courseCatalogInclude,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.course.count({ where }),
  ]);
  const totalPages = Math.ceil(totalItems / query.pageSize);

  return {
    courses,
    pagination: {
      currentPage: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0,
    },
  };
};

export const saveCompleteCourseService = async (
  data: FullCourseData,
  instructorId: string,
) => {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // const { courseData } = data;
    const courseData = data.courseData;
    const courseInput = courseData.course;

    // Validate instructor
    const user = await tx.user.findUnique({ where: { id: instructorId } });
    if (!user) throw new NotFoundException("User not found");

    const instructor = await tx.instructorProfile.findUnique({
      where: { userId: user.id },
    });
    if (!instructor) throw new NotFoundException("Instructor not found");

    // Generate unique slug
    let baseSlug = slugify(courseInput.title, { lower: true });
    let slug = baseSlug;
    let count = 1;

    while (await tx.course.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${count++}`;
    }

    // Create course
    const course = await tx.course.create({
      data: {
        title: courseInput.title,
        description: courseInput.description,
        instructorId: instructor.id,
        slug,
        price: courseInput.price,
        level: courseInput.level as CourseLevel,
        categoryId: courseInput.category,
        thumbnail: courseInput.thumbnail,
        promoVideo: courseInput.promoVideo,
        status: "DRAFT",
      },
    });

    // Sections + Lectures
    for (let secIndex = 0; secIndex < courseData.sections.length; secIndex++) {
      const section = courseData.sections[secIndex];

      const savedSection = await tx.section.create({
        data: {
          courseId: course.id,
          title: section.title || `Section ${secIndex + 1}`,
          order: secIndex,
        },
      });

      if (section.lectures?.length) {
        for (let lecIndex = 0; lecIndex < section.lectures.length; lecIndex++) {
          const lecture = section.lectures[lecIndex];
          await tx.lecture.create({
            data: {
              title: lecture.title!,
              order: lecIndex,
              type: lecture.type,
              sectionId: savedSection.id,

              ...(lecture.type === "VIDEO" && {
                video: {
                  create: {
                    originalUrl: lecture.content_url ?? "",
                    duration: lecture.duration,
                  },
                },
              }),
            },
          });
        }
      }
    }

    return course;
  });
};

export const getCourseService = async (slug: string) => {
  const course = await prisma.course.findFirst({
    where: { slug, published: true, status: { in: ["APPROVED", "PUBLISHED"] } },
    include: {
      instructor: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
      sections: {
        include: {
          lectures: { include: { video: true } },
          _count: {
            select: {
              lectures: true,
            },
          },
        },
      },

      category: true,
      _count: { select: { reviews: true, enrollments: true, sections: true } },
    },
  });

  return course;
};

// export const publishCourse = (id: string) => {
//   return prisma.course.update({
//     where: { id },
//     data: { published: true },
//   });
// };

// export const deleteCourse = (id: string) => {
//   return prisma.course.delete({ where: { id } });
// };

export const validateBeforePublish = async (courseId: string) => {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { sections: { include: { lectures: true } } },
  });

  if (!course?.title || !course.description || course.description.length < 200)
    throw new Error("Course info incomplete");

  if (!course.thumbnail) throw new Error("Thumbnail required");

  if (course.sections.length === 0) throw new Error("Add at least one section");

  const lectures = course.sections.flatMap((s: any) => s.lectures);
  if (lectures.length === 0) throw new Error("Add lectures");

  const hasVideo = lectures.some((l: any) => l.type === "VIDEO");
  if (!hasVideo) throw new Error("At least one video required");
};

// INSTRUCTOR COURSE SERVICE
export const getInstructorOnlyCoursesService = async (instructorId: string) => {
  const instructor = await prisma.instructorProfile.findUnique({
    where: { userId: instructorId },
    select: { id: true },
  });
  if (!instructor) return [];

  const courses = await prisma.course.findMany({
    where: { instructorId: instructor.id },
  });

  return courses;
};
