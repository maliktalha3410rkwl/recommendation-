/**
 * Calibrate MIN_SCORE using real embedding score distributions across 10 sample queries.
 * Usage: node scripts/inspect-scores.js
 */
import '../server/rag/env.js';
import { embedText } from '../server/rag/embeddings.js';
import {
  buildQueryText,
  loadRecipeIndex,
  maxMinutesFromPreference,
} from '../server/rag/recipes.js';
import { recipeMatchesAllergies, recipeMatchesDietPreference } from '../server/rag/diet.js';
import { expandRomanUrduQuery } from '../server/rag/synonyms.js';
import { cosineSimilarity } from '../server/rag/vector.js';

const SAMPLE_QUERIES = [
  {
    label: '1. Roman Urdu pantry (chicken, chawal, dahi)',
    preferences: { diet: 'Halal', cuisine: 'Pakistani & South Asian', cookingTime: '40 - 50 minutes', allergies: 'None' },
    freeText: 'ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao',
  },
  {
    label: '2. Roman Urdu quick vegetarian (aloo, pyaz, tamatar)',
    preferences: { diet: 'Vegetarian', cuisine: 'Pakistani & South Asian', cookingTime: '20 - 30 minutes', allergies: 'None' },
    freeText: 'aloo aur tamatar se jaldi kuch banao',
  },
  {
    label: '3. Quick breakfast (<15 min)',
    preferences: { diet: 'Any Diet', cuisine: 'Pakistani & South Asian', cookingTime: 'Under 15 minutes (Quick)', allergies: 'None' },
    freeText: 'nashta egg omelette quick breakfast',
  },
  {
    label: '4. Pescatarian seafood',
    preferences: { diet: 'Pescatarian', cuisine: 'Pakistani & South Asian', cookingTime: '40 - 50 minutes', allergies: 'None' },
    freeText: 'spicy grilled fish or prawn curry',
  },
  {
    label: '5. Sindhi regional',
    preferences: { diet: 'Any Diet', cuisine: 'Sindhi', cookingTime: '1 hour+ (Slow Cook / Weekend)', allergies: 'None' },
    freeText: 'authentic sindhi lunch or biryani',
  },
  {
    label: '6. Vegan + Gluten-Free + Nut-Free',
    preferences: { diet: 'Vegan', cuisine: 'Pakistani & South Asian', cookingTime: '40 - 50 minutes', allergies: 'Nut-Free' },
    freeText: 'healthy daal or chickpea salad',
  },
  {
    label: '7. High-Protein gym meal',
    preferences: { diet: 'High-Protein', cuisine: 'Pakistani & South Asian', cookingTime: '20 - 30 minutes', allergies: 'None' },
    freeText: 'high protein grilled chicken or prawns',
  },
  {
    label: '8. Summer beverage',
    preferences: { diet: 'Vegetarian', cuisine: 'Pakistani & South Asian', cookingTime: 'Under 15 minutes (Quick)', allergies: 'None' },
    freeText: 'thanda lassi ya sharbat garmi ke liye',
  },
  {
    label: '9. Kashmiri winter special',
    preferences: { diet: 'Any Diet', cuisine: 'Kashmiri', cookingTime: '40 - 50 minutes', allergies: 'None' },
    freeText: 'kashmiri chai or dum aloo',
  },
  {
    label: '10. Off-topic / unrelated query (noise check)',
    preferences: { diet: 'Any Diet', cuisine: 'Pakistani & South Asian', cookingTime: '1 hour+ (Slow Cook / Weekend)', allergies: 'None' },
    freeText: 'quantum physics textbook repair manual',
  },
];

async function main() {
  const index = loadRecipeIndex();
  console.log(`Loaded index: model=${index.model}, recipes=${index.items.length}\n`);

  const top1Scores = [];
  const top8Cutoffs = [];

  for (const sample of SAMPLE_QUERIES) {
    const maxMin = maxMinutesFromPreference(sample.preferences.cookingTime);
    const pool = index.items.filter((item) => {
      if (!recipeMatchesDietPreference(item.diet, sample.preferences.diet)) return false;
      if (!recipeMatchesAllergies(item.allergens, sample.preferences.allergies)) return false;
      if (Number.isFinite(maxMin) && maxMin < Infinity && (item.totalMinutes || 0) > maxMin) return false;
      return true;
    });

    const queryText = buildQueryText({ preferences: sample.preferences, freeText: sample.freeText });
    const qVec = await embedText(queryText, 'RETRIEVAL_QUERY');
    const { englishTerms } = expandRomanUrduQuery(sample.freeText);

    const scored = pool.map((item) => {
      const cosine = cosineSimilarity(qVec, item.embedding);
      const haystack = `${item.recipe_name.toLowerCase()} ${(item.ingredientNames || []).join(' ')}`;
      let matches = 0;
      for (const term of englishTerms) {
        if (term.length >= 3 && haystack.includes(term)) matches += 1;
      }
      const overlap = Math.min(0.15, matches * 0.04);
      return {
        name: item.recipe_name,
        cosine,
        hybrid: cosine + overlap,
      };
    });

    scored.sort((a, b) => b.hybrid - a.hybrid);
    const top8 = scored.slice(0, 8);
    if (top8.length > 0) {
      top1Scores.push(top8[0].cosine);
      top8Cutoffs.push(top8[top8.length - 1].cosine);
    }

    console.log(`=== ${sample.label} (pool=${pool.length}) ===`);
    top8.forEach((r, idx) => {
      console.log(
        `  ${idx + 1}. cos=${r.cosine.toFixed(4)} | hyb=${r.hybrid.toFixed(4)} | ${r.name}`
      );
    });
    console.log('');
  }

  console.log('Summary cosine top-1 (queries 1-9 vs query 10):');
  console.log('  In-domain top-1 range:', Math.min(...top1Scores.slice(0, 9)).toFixed(4), '..', Math.max(...top1Scores.slice(0, 9)).toFixed(4));
  console.log('  Off-topic top-1:', (top1Scores[9] ?? 0).toFixed(4));
}

main().catch((err) => {
  console.error('inspect-scores failed:', err.message);
  process.exit(1);
});
