import { SchemaType } from '@google/generative-ai';

export function buildGeminiResponseSchema(category, { rag = false } = {}) {
  if (category === 'recipes') {
    const props = {
      title: { type: SchemaType.STRING },
      ingredients: {
        type: SchemaType.ARRAY,
        items: {
          type: SchemaType.OBJECT,
          properties: {
            item: { type: SchemaType.STRING },
            qty: { type: SchemaType.STRING },
            unit: { type: SchemaType.STRING },
          },
          required: ['item', 'qty', 'unit'],
        },
      },
      steps: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      timeMinutes: { type: SchemaType.NUMBER },
      calories: { type: SchemaType.NUMBER },
      whyRecommended: { type: SchemaType.STRING },
    };
    const required = ['title', 'ingredients', 'steps', 'timeMinutes', 'calories', 'whyRecommended'];

    if (rag) {
      props.sourceRecipeId = { type: SchemaType.STRING };
      props.basedOn = { type: SchemaType.STRING };
      required.push('sourceRecipeId', 'basedOn');
    } else {
      props.estimatedCostRs = { type: SchemaType.NUMBER };
      required.push('estimatedCostRs');
    }

    return {
      type: SchemaType.OBJECT,
      properties: {
        recommendations: {
          type: SchemaType.ARRAY,
          items: { type: SchemaType.OBJECT, properties: props, required },
        },
      },
      required: ['recommendations'],
    };
  }

  if (category === 'fashion') {
    return {
      type: SchemaType.OBJECT,
      properties: {
        recommendations: {
          type: SchemaType.ARRAY,
          items: {
            type: SchemaType.OBJECT,
            properties: {
              title: { type: SchemaType.STRING },
              pieces: {
                type: SchemaType.ARRAY,
                items: {
                  type: SchemaType.OBJECT,
                  properties: {
                    item: { type: SchemaType.STRING },
                    notes: { type: SchemaType.STRING },
                  },
                  required: ['item', 'notes'],
                },
              },
              colorPalette: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
              estimatedCostRs: { type: SchemaType.NUMBER },
              whereToShop: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
              whyRecommended: { type: SchemaType.STRING },
            },
            required: ['title', 'pieces', 'colorPalette', 'estimatedCostRs', 'whereToShop', 'whyRecommended'],
          },
        },
      },
      required: ['recommendations'],
    };
  }

  return {
    type: SchemaType.OBJECT,
    properties: {
      recommendations: {
        type: SchemaType.ARRAY,
        items: {
          type: SchemaType.OBJECT,
          properties: {
            title: { type: SchemaType.STRING },
            destination: { type: SchemaType.STRING },
            highlights: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
            days: {
              type: SchemaType.ARRAY,
              items: {
                type: SchemaType.OBJECT,
                properties: {
                  day: { type: SchemaType.STRING },
                  plan: { type: SchemaType.STRING },
                },
                required: ['day', 'plan'],
              },
            },
            estimatedCostRs: { type: SchemaType.NUMBER },
            bestSeason: { type: SchemaType.STRING },
            whyRecommended: { type: SchemaType.STRING },
          },
          required: ['title', 'destination', 'highlights', 'days', 'estimatedCostRs', 'bestSeason', 'whyRecommended'],
        },
      },
    },
    required: ['recommendations'],
  };
}
