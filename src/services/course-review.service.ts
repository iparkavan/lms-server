export { submitCourseForReviewService } from "./instructor-course.service.js";
export {
  getAdminCourseReviewQueueService as getCourseReviewQueueService,
  reviewAdminCourseService,
} from "./admin-course.service.js";
import { reviewAdminCourseService } from "./admin-course.service.js";

export const approveCourseService = (courseId: string) =>
  reviewAdminCourseService(courseId, "APPROVED");
