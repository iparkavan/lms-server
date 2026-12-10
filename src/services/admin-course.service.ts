import { CourseStatus, Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/schema.js";
import { BadRequestException, NotFoundException } from "../utils/app-error.js";

const adminCourseInclude = {
  category: { select: { id: true, name: true } },
  instructor: {
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  },
  sections: {
    orderBy: { order: "asc" },
    include: {
      lectures: {
        orderBy: { order: "asc" },
        include: { video: { select: { duration: true, status: true } } },
      },
    },
  },
  _count: { select: { sections: true, enrollments: true } },
} satisfies Prisma.CourseInclude;

export const getAdminCoursesService = async (statusFilter?: CourseStatus) => {
  const where: Prisma.CourseWhereInput = statusFilter
    ? { status: statusFilter }
    : {};

  const [courses, counts] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      include: adminCourseInclude,
    }),
    prisma.course.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts = Object.fromEntries(
    counts.map((item) => [item.status, item._count._all]),
  ) as Partial<Record<CourseStatus, number>>;

  const total = counts.reduce((sum, item) => sum + item._count._all, 0);

  return {
    courses,
    stats: {
      total,
      draft: statusCounts.DRAFT ?? 0,
      pending: statusCounts.PENDING_REVIEW ?? 0,
      approved: statusCounts.APPROVED ?? 0,
      rejected: statusCounts.REJECTED ?? 0,
      published: (statusCounts.APPROVED ?? 0) + (statusCounts.PUBLISHED ?? 0),
    },
  };
};

export const getAdminCourseReviewQueueService = async () => {
  const [courses, counts] = await Promise.all([
    prisma.course.findMany({
      where: { status: "PENDING_REVIEW" },
      orderBy: { updatedAt: "asc" },
      include: adminCourseInclude,
    }),
    prisma.course.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts = Object.fromEntries(
    counts.map((item) => [item.status, item._count._all]),
  ) as Partial<Record<CourseStatus, number>>;

  return {
    courses,
    stats: {
      pending: statusCounts.PENDING_REVIEW ?? 0,
      approved: statusCounts.APPROVED ?? 0,
      rejected: statusCounts.REJECTED ?? 0,
      published: (statusCounts.APPROVED ?? 0) + (statusCounts.PUBLISHED ?? 0),
    },
  };
};

export const getAdminCourseByIdService = async (courseId: string) => {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: adminCourseInclude,
  });

  if (!course) {
    throw new NotFoundException("Course not found");
  }

  return course;
};

export const reviewAdminCourseService = async (
  courseId: string,
  status: "APPROVED" | "REJECTED",
  notes?: string,
) => {
  const isApproved = status === "APPROVED";

  return prisma.$transaction(async (tx) => {
    const existing = await tx.course.findUnique({
      where: { id: courseId },
      include: {
        instructor: { select: { userId: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException("Course not found");
    }

    if (existing.status !== "PENDING_REVIEW") {
      throw new BadRequestException("This course is not awaiting review");
    }

    const updatedCourse = await tx.course.update({
      where: { id: courseId },
      data: {
        status,
        published: isApproved,
      },
      include: adminCourseInclude,
    });

    const trimmedNotes = notes?.trim();
    const notificationMessage = isApproved
      ? `Your course "${existing.title}" has been approved and published.`
      : `Your course "${existing.title}" needs updates before approval.${trimmedNotes ? ` Review notes: ${trimmedNotes}` : ""}`;

    await tx.notification.create({
      data: {
        userId: existing.instructor.userId,
        message: notificationMessage,
      },
    });

    return updatedCourse;
  });
};
