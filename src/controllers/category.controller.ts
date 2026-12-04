import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import { HTTPSTATUS } from "../config/http.config.js";
import { getAllCategoriesService } from "../services/category.service.js";

export const getAllCategoriesController = asyncHandler(async (_req, res) => {
  const categories = await getAllCategoriesService();
  res.status(HTTPSTATUS.OK).json({ categories });
});
