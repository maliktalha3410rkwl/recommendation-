import { z } from 'zod';

const WHY_MIN = 40;

const whyRecommendedSchema = z
  .string()
  .min(
    WHY_MIN,
    `whyRecommended must be at least ${WHY_MIN} characters and reference the user's preferences or feedback when relevant`
  );

const ingredientSchema = z.object({
  item: z.string().min(1),
  qty: z.union([z.string(), z.number()]).transform((v) => String(v)),
  unit: z.string().min(1),
});

export const recipeItemSchema = z.object({
  title: z.string().min(1),
  ingredients: z.array(ingredientSchema).min(1),
  steps: z.array(z.string().min(1)).min(1),
  timeMinutes: z.number().positive(),
  estimatedCostRs: z.number().nonnegative(),
  calories: z.number().nonnegative(),
  whyRecommended: whyRecommendedSchema,
});

/** RAG path: must cite a corpus recipe id. Cost is filled in code after validation. */
export const recipeRagItemSchema = z.object({
  title: z.string().min(1),
  ingredients: z.array(ingredientSchema).min(1),
  steps: z.array(z.string().min(1)).min(1),
  timeMinutes: z.number().positive(),
  estimatedCostRs: z.number().nonnegative().nullable().optional(),
  calories: z.number().nonnegative(),
  whyRecommended: whyRecommendedSchema,
  sourceRecipeId: z.string().min(1),
  basedOn: z.string().min(1).optional(),
  costLabel: z.string().optional(),
});

export const recipesRagResponseSchema = z.object({
  recommendations: z.array(recipeRagItemSchema).length(3),
});

export const fashionItemSchema = z.object({
  title: z.string().min(1),
  pieces: z
    .array(
      z.object({
        item: z.string().min(1),
        notes: z.string().min(1),
      })
    )
    .min(1),
  colorPalette: z.array(z.string().min(1)).min(1),
  estimatedCostRs: z.number().nonnegative(),
  whereToShop: z.array(z.string().min(1)).min(1),
  whyRecommended: whyRecommendedSchema,
});

export const travelItemSchema = z.object({
  title: z.string().min(1),
  destination: z.string().min(1),
  highlights: z.array(z.string().min(1)).min(1),
  days: z
    .array(
      z.object({
        day: z.union([z.string(), z.number()]).transform((v) => String(v)),
        plan: z.string().min(1),
      })
    )
    .min(1),
  estimatedCostRs: z.number().nonnegative(),
  bestSeason: z.string().min(1),
  whyRecommended: whyRecommendedSchema,
});

export const recipesResponseSchema = z.object({
  recommendations: z.array(recipeItemSchema).length(3),
});

export const fashionResponseSchema = z.object({
  recommendations: z.array(fashionItemSchema).length(3),
});

export const travelResponseSchema = z.object({
  recommendations: z.array(travelItemSchema).length(3),
});

export const tasteProfileSchema = z.object({
  summary: z.string().min(40).max(600),
  likes: z.array(z.string().min(1)).min(1).max(12),
  dislikes: z.array(z.string().min(1)).max(12),
  suggestionHint: z.string().min(10).max(240),
});

export function schemaForCategory(category, { rag = false } = {}) {
  if (category === 'recipes') return rag ? recipesRagResponseSchema : recipesResponseSchema;
  if (category === 'fashion') return fashionResponseSchema;
  if (category === 'travel') return travelResponseSchema;
  return null;
}

export const VALID_CATEGORIES = ['recipes', 'fashion', 'travel'];
