/**
 * Prompt Builder utility for Groq personalization context.
 * Ensures the response strictly matches:
 * {
 *   "recommendations": [
 *     {
 *       "title": string,
 *       "description": string,
 *       "details": string[],
 *       "estimatedCost": string,
 *       "tips": string[]
 *     }
 *   ]
 * }
 */

export function buildRecommendationPrompt({
  category,
  preferences,
  feedback = { liked: [], disliked: [] },
  refinementText = null,
  previousRecommendations = null,
}) {
  let categoryContext = '';

  if (category === 'recipes') {
    categoryContext = `
CATEGORY: Culinary & Recipe Recommendations
CONTEXT: The user is in Pakistan. Prioritize Pakistani and South Asian ingredients, local availability, halal ingredients, Pakistani portion sizes, rupee prices, and commonly available local markets. Use Celsius and metric units where relevant.
USER PREFERENCES:
- Diet: ${preferences.diet || 'Any'}
- Cuisine: ${preferences.cuisine || 'Any'}
- Cooking Time: ${preferences.cookingTime || 'Under 30 mins'}
- Allergies / Restrictions: ${preferences.allergies || 'None'}
- Budget: ${preferences.budget || 'Moderate'}

DETAILS FIELD INSTRUCTIONS:
- The "details" array must contain 3-4 key ingredients or primary cooking steps.
- "estimatedCost" should be an estimated cost in Pakistani rupees (PKR), per serving or for the full meal (e.g., "Rs 350 - Rs 500 total" or "Rs 120 per serving").
- "tips" should contain 2-3 Pakistani cooking, storage, substitution, or local-market tips.
`;
  } else if (category === 'fashion') {
    categoryContext = `
CATEGORY: Fashion & Outfit Recommendations
CONTEXT: The user is in Pakistan. Prioritize Pakistani brands, local fabrics and tailoring, modesty, Eid/wedding/office needs, seasonal weather, and realistic rupee prices. Use PKR rather than dollars.
USER PREFERENCES:
- Fashion audience: ${preferences.audience || 'Women'}
- Style: ${preferences.style || 'Casual'}
- Occasion: ${preferences.occasion || 'Daily Wear'}
- Budget: ${preferences.budget || 'Moderate'}
- Season: ${preferences.season || 'Current Season'}
- Color Palette: ${preferences.colors || 'Neutral / Versatile'}

DETAILS FIELD INSTRUCTIONS:
- Recommend garments, fits, accessories, and styling only for ${preferences.audience || 'Women'} fashion. Do not mix in items intended exclusively for the opposite gender.
- The "details" array must list specific locally relevant outfit items (e.g., "Cotton kurta", "Washed denim trousers", "Kolhapuri sandals").
- "estimatedCost" should provide the expected PKR total or item range (e.g., "Rs 4,500 - Rs 7,000 total").
- "tips" should contain 2-3 styling, accessory, or layering tips.
`;
  } else if (category === 'travel') {
    const isInternational = preferences.tripScope === 'International';
    categoryContext = `
CATEGORY: Travel & Destination Itinerary Recommendations
CONTEXT: The user is in Pakistan or is visiting Pakistan. Trip scope: ${preferences.tripScope || 'Domestic'}.
${isInternational
  ? 'Recommend only international destinations and activities outside Pakistan. Include realistic visa, passport, flight, baggage, currency, weather, and seasonal travel guidance. Budgets may be shown in PKR or the destination currency.'
  : 'Recommend only destinations and activities within Pakistan. Include realistic local transport, domestic lodging, seasonal road and weather conditions, family suitability, safety, and PKR budgets.'}
USER PREFERENCES:
- Destination Type: ${preferences.destinationType || 'City Break'}
- Budget Level: ${preferences.budget || 'Mid-range'}
- Trip Duration: ${preferences.days || '4-5 Days'}
- Travel Style: ${preferences.travelStyle || 'Relaxed Exploration'}

DETAILS FIELD INSTRUCTIONS:
- The "details" array must highlight 3-4 relevant landmarks, local areas, or daily experiences.
- "estimatedCost" should provide an estimated PKR daily or trip range (e.g., "Rs 8,000 - Rs 12,000 per day per person").
- "tips" should offer 2-3 essential travel tips (transport, visas, seasonal weather, local etiquette, or family safety).
`;
  }

  // Personalization history inclusion
  let personalizationContext = '';
  const likedList = feedback.liked || [];
  const dislikedList = feedback.disliked || [];

  if (likedList.length > 0 || dislikedList.length > 0) {
    personalizationContext = `
USER HISTORICAL FEEDBACK (LEARNED PREFERENCES):
${likedList.length > 0 ? `- Previously LIKED items: ${likedList.slice(-6).map((t) => `"${t}"`).join(', ')}. Produce new recommendations that mirror the appealing qualities, creativity, or flavor profile of these favorites.` : ''}
${dislikedList.length > 0 ? `- Previously DISLIKED items: ${dislikedList.slice(-6).map((t) => `"${t}"`).join(', ')}. Avoid these or anything overly similar in concept, style, ingredients, or vibe.` : ''}
`;
  }

  // Refinement flow
  let refinementContext = '';
  if (refinementText && previousRecommendations && previousRecommendations.length > 0) {
    const prevTitles = previousRecommendations.map((r) => r.title).join(', ');
    refinementContext = `
REFINEMENT REQUEST:
The user was previously shown these recommendations: [${prevTitles}].
The user wants to refine the suggestions with this specific instruction:
"${refinementText.trim()}"

Generate 3 replacement recommendations that follow this instruction exactly, while staying consistent with the category and profile.
Do not repeat the previous titles unless the user explicitly asked to keep one.
`;
  }

  const prompt = `
You are an expert personalized recommendation engine specializing in ${category.toUpperCase()}.
Your task is to generate exactly 3 tailored, creative, and realistic recommendations based on the user's profile and requirements below.

${categoryContext}
${personalizationContext}
${refinementContext}

OUTPUT FORMAT RULES (CRITICAL):
1. Return ONLY valid JSON. No markdown fences, no introductory text, and no concluding remarks.
2. Every title must be unique. Do not reuse a liked or disliked title.
3. "details" and "tips" must be arrays of plain strings, never objects.
4. The JSON must strictly adhere to this exact structure with exactly 3 items in the "recommendations" array:
{
  "recommendations": [
    {
      "title": "Distinctive & evocative title",
      "description": "Engaging 2-3 sentence overview explaining why this specifically fits the user's preferences.",
      "details": ["Key point 1", "Key point 2", "Key point 3"],
      "estimatedCost": "Clear cost estimation string",
      "tips": ["Actionable tip 1", "Actionable tip 2"]
    }
  ]
}
`.trim();

  return prompt;
}
