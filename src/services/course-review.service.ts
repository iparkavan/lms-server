import { prisma } from "../lib/schema.js";
import { BadRequestException, NotFoundException, UnauthorizedException } from "../utils/app-error.js";

export const submitCourseForReviewService = async (courseId: string, userId: string) => {
  const instructor = await prisma.instructorProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!instructor) throw new UnauthorizedException("Instructor profile not found");

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: { sections: { include: { lectures: true } } },
  });
  if (!course) throw new NotFoundException("Course not found");
  if (course.instructorId !== instructor.id) throw new UnauthorizedException("You cannot submit this course");
  if (course.status === "PENDING_REVIEW") throw new BadRequestException("This course is already awaiting review");
  if (!course.title.trim() || course.description.trim().length < 100 || !course.categoryId) {
    throw new BadRequestException("Complete the course title, description, and category before submitting");
  }
  if (!course.sections.length || !course.sections.some((section) => section.lectures.length)) {
    throw new BadRequestException("Add at least one section and lecture before submitting");
  }

  return prisma.course.update({
    where: { id: course.id },
    data: { status: "PENDING_REVIEW", published: false },
  });
};

export const getCourseReviewQueueService = async () => {
  const [courses, counts] = await Promise.all([
    prisma.course.findMany({
      where: { status: "PENDING_REVIEW", published: false },
      orderBy: { updatedAt: "asc" },
      include: {
        category: { select: { id: true, name: true } },
        instructor: { include: { user: { select: { id: true, name: true, email: true } } } },
        sections: {
          orderBy: { order: "asc" },
          include: {
            lectures: {
              orderBy: { order: "asc" },
              include: { video: { select: { duration: true, status: true } } },
            },
          },
        },
        _count: { select: { sections: true } },
      },
    }),
    prisma.course.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts = Object.fromEntries(counts.map((item) => [item.status, item._count._all]));
  return {
    courses,
    stats: {
      pending: statusCounts.PENDING_REVIEW ?? 0,
      approved: statusCounts.APPROVED ?? 0,
      published: (statusCounts.APPROVED ?? 0) + (statusCounts.PUBLISHED ?? 0),
    },
  };
};

export const approveCourseService = async (courseId: string) => {
  const result = await prisma.course.updateMany({
    where: { id: courseId, status: "PENDING_REVIEW", published: false },
    data: { status: "APPROVED", published: true },
  });
  if (!result.count) {
    const exists = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!exists) throw new NotFoundException("Course not found");
    throw new BadRequestException("This course is no longer awaiting review");
  }

  return prisma.course.findUnique({
    where: { id: courseId },
    include: { category: true, instructor: { include: { user: { select: { id: true, name: true, email: true } } } } },
  });
};

