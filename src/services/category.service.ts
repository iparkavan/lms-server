import { prisma } from "../lib/schema.js";

export const getAllCategoriesService = async () => {
  return prisma.category.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      seoTitle: true,
      seoDescription: true,
      seoKeywords: true,
      metaImage: true,
    },
    orderBy: { name: "asc" },
  });
};
