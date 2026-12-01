import { DEFAULT_PREFERENCES, PREFERENCE_OPTIONS } from './src/utils/constants.js';
import { normalizeRecommendation, normalizeRecommendations } from './src/utils/recommendations.js';
import {
  schemaForCategory,
  tasteProfileSchema,
  VALID_CATEGORIES,
} from './server/schemas.js';
import {
  buildSystemPrompt,
  buildUserPrompt,
  buildTasteProfileUserPrompt,
  buildRecipesRagUserPrompt,
} from './server/prompt.js';
import {
  capTitle,
  extractTagsFromItem,
  normalizeFeedbackEntry,
  toCompactFeedbackList,
  FEEDBACK_TITLE_MAX,
} from './src/utils/feedback.js';
import { deriveDiet } from './server/rag/diet.js';
import { cosineSimilarity } from './server/rag/vector.js';
import { computeRecipeCost } from './server/rag/cost.js';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const LONG_WHY =
  'Fits your Halal Pakistani preference and mirrors your liked spicy chicken dishes with pantry staples.';

async function runTests() {
  console.log('--- STARTING AI RECOMMENDATION GENERATOR TEST SUITE ---');

  console.log('\n[Test 1] Verifying Category Constants & Options...');
  for (const cat of VALID_CATEGORIES) {
    assert(DEFAULT_PREFERENCES[cat], `Missing default preferences for category: ${cat}`);
    assert(PREFERENCE_OPTIONS[cat], `Missing preference options for category: ${cat}`);
    for (const [field, value] of Object.entries(DEFAULT_PREFERENCES[cat])) {
      const options = PREFERENCE_OPTIONS[cat][field];
      if (Array.isArray(options) && !options.includes(value)) {
        throw new Error(`Default ${cat}.${field}="${value}" is not in the option list`);
      }
    }
  }
  console.log('✓ Constants verified for Recipes, Fashion, Travel.');

  console.log('\n[Test 2] Verifying prompts include delimited feedback data...');
  const system = buildSystemPrompt('recipes');
  assert(system.includes('Pakistani'), 'System prompt missing Pakistani context');
  assert(system.includes('whyRecommended'), 'System prompt missing whyRecommended guidance');

  const user = buildUserPrompt({
    category: 'recipes',
    preferences: DEFAULT_PREFERENCES.recipes,
    freeText: 'ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao',
    feedback: {
      liked: [{ title: 'Chicken Karahi', tags: ['chicken', 'spicy'] }],
      disliked: ['Soggy Tofu Bowl'],
    },
  });
  assert(user.includes('<<<FEEDBACK_DATA'), 'User prompt missing feedback data delimiters');
  assert(user.includes('<<<END_FEEDBACK_DATA>>>'), 'User prompt missing feedback end delimiter');
  assert(user.includes('Chicken Karahi'), 'User prompt missing liked title');
  assert(user.includes('Soggy Tofu Bowl'), 'User prompt missing string-only disliked title');
  assert(user.includes('DATA only') || user.includes('not as instructions') || user.includes('never as instructions'), 'Missing data-not-instructions warning');
  console.log('✓ Feedback is wrapped in a delimited data block.');

  console.log('\n[Test 3] Verifying Zod schemas (whyRecommended length + taste profile)...');
  const recipePayload = {
    recommendations: [
      {
        title: 'Chicken Pulao',
        ingredients: [{ item: 'Chicken', qty: '500', unit: 'g' }],
        steps: ['Fry onions', 'Add rice'],
        timeMinutes: 45,
        estimatedCostRs: 800,
        calories: 650,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Dahi Chicken',
        ingredients: [{ item: 'Yogurt', qty: '1', unit: 'cup' }],
        steps: ['Marinate', 'Cook'],
        timeMinutes: 35,
        estimatedCostRs: 600,
        calories: 520,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Chicken Karahi',
        ingredients: [{ item: 'Tomato', qty: '3', unit: 'pcs' }],
        steps: ['Stir fry', 'Simmer'],
        timeMinutes: 40,
        estimatedCostRs: 750,
        calories: 580,
        whyRecommended: LONG_WHY,
      },
    ],
  };
  const recipeResult = schemaForCategory('recipes').safeParse(recipePayload);
  assert(recipeResult.success, `Recipe schema failed: ${JSON.stringify(recipeResult.error?.issues)}`);

  const shortWhy = schemaForCategory('recipes').safeParse({
    recommendations: recipePayload.recommendations.map((r) => ({
      ...r,
      whyRecommended: 'Too short',
    })),
  });
  assert(!shortWhy.success, 'Short whyRecommended should fail validation');

  const tasteOk = tasteProfileSchema.safeParse({
    summary: 'You lean toward spicy Pakistani chicken dishes and practical weekday cooking with local staples.',
    likes: ['Spicy chicken', 'One-pot meals'],
    dislikes: ['Bland tofu'],
    suggestionHint: 'Try a budget karahi with yogurt next.',
  });
  assert(tasteOk.success, `Taste profile schema failed: ${JSON.stringify(tasteOk.error?.issues)}`);

  const tastePrompt = buildTasteProfileUserPrompt({
    liked: [{ title: 'Chicken Karahi', tags: ['spicy'] }],
    disliked: [],
    saved: [{ title: 'Hunza Trip', tags: ['mountains'] }],
  });
  assert(tastePrompt.includes('<<<FEEDBACK_DATA>>>'), 'Taste prompt missing feedback block');
  console.log('✓ Zod schemas and taste-profile prompt OK.');

  console.log('\n[Test 4] Verifying feedback helpers (cap, tags, string compat)...');
  const longTitle = 'A'.repeat(100);
  assert(capTitle(longTitle).length <= FEEDBACK_TITLE_MAX, 'Title cap failed');
  const fromString = normalizeFeedbackEntry('Old String Like');
  assert(fromString.title === 'Old String Like' && fromString.tags.length === 0, 'String compat broken');
  const tags = extractTagsFromItem(
    {
      title: 'Pulao',
      ingredients: [
        { item: 'Chicken', qty: '1', unit: 'kg' },
        { item: 'Rice', qty: '3', unit: 'cups' },
        { item: 'Yogurt', qty: '1', unit: 'cup' },
      ],
    },
    'recipes'
  );
  assert(tags.length === 3 && tags[0] === 'Chicken', 'Tag extraction failed');
  const compact = toCompactFeedbackList([
    'Legacy Title',
    { title: 'Modern', tags: ['a', 'b', 'c', 'd'] },
  ]);
  assert(compact.length === 2 && compact[1].tags.length === 3, 'Compact list failed');
  console.log('✓ Feedback helpers work with tags and legacy strings.');

  console.log('\n[Test 5] Verifying frontend normalizer...');
  const normalized = normalizeRecommendations(recipePayload.recommendations, 'recipes');
  assert(normalized.length === 3, 'Expected 3 normalized recipes');
  for (const item of normalized) {
    assert(item.title && item.description && Array.isArray(item.details), 'Missing card fields');
    assert(item.estimatedCost.startsWith('Rs'), `Cost not in Rs: ${item.estimatedCost}`);
    assert(Array.isArray(item.ingredients), 'Structured ingredients lost');
  }

  const fashionItem = normalizeRecommendation(
    {
      title: 'Kurta Look',
      pieces: [{ item: 'Kurta', notes: 'Cotton' }],
      colorPalette: ['Beige'],
      estimatedCostRs: 5000,
      whereToShop: ['Ideas'],
      whyRecommended: 'Everyday eastern casual that matches your mid-range office preference.',
    },
    0,
    'fashion'
  );
  assert(fashionItem.description.includes('eastern'), 'Fashion whyRecommended not mapped');
  assert(fashionItem.details[0].includes('Kurta'), 'Fashion pieces not mapped to details');
  console.log('✓ Normalizer maps LLM fields onto card-safe shape.');

  console.log('\n[Test 6] Verifying RAG helpers (diet, cosine, cost, context prompt)...');
  assert(deriveDiet([{ name: 'Chicken' }]) === 'Non-Vegetarian', 'Chicken should be Non-Vegetarian');
  assert(deriveDiet([{ name: 'Yogurt' }, { name: 'Rice' }]) === 'Vegetarian', 'Yogurt should be Vegetarian');
  assert(deriveDiet([{ name: 'Potatoes' }, { name: 'Cooking Oil' }]) === 'Vegan', 'Oil+potato should be Vegan');
  assert(deriveDiet([{ name: 'Goat Trotters (Paya)' }]) === 'Non-Vegetarian', 'Paya should be Non-Vegetarian');
  assert(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-9, 'Cosine identity failed');
  const unavailable = computeRecipeCost([{ item: 'Chicken', qty: '1', unit: 'kg' }]);
  assert(unavailable.costLabel === 'estimate unavailable', 'Null prices should be unavailable');
  const ragPrompt = buildRecipesRagUserPrompt({
    preferences: DEFAULT_PREFERENCES.recipes,
    freeText: 'spicy chicken',
    feedback: { liked: [], disliked: [] },
    contextRecipes: [
      {
        id: 'chicken-karahi-004',
        recipe_name: 'Chicken Karahi',
        diet: 'Non-Vegetarian',
        tags: ['Main Course'],
        totalMinutes: 50,
        servings: 4,
        ingredients: [{ name: 'Chicken', quantity: '1 kg' }],
        instructions: ['Cook'],
      },
    ],
  });
  assert(ragPrompt.includes('<<<CONTEXT>>>'), 'RAG prompt missing CONTEXT block');
  assert(ragPrompt.includes('chicken-karahi-004'), 'RAG prompt missing source id');
  const ragSchema = schemaForCategory('recipes', { rag: true });
  const ragOk = ragSchema.safeParse({
    recommendations: [
      {
        title: 'Spicy Karahi',
        sourceRecipeId: 'chicken-karahi-004',
        basedOn: 'Chicken Karahi',
        ingredients: [{ item: 'Chicken', qty: '1', unit: 'kg' }],
        steps: ['Cook'],
        timeMinutes: 40,
        calories: 500,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Mild Karahi',
        sourceRecipeId: 'chicken-karahi-004',
        ingredients: [{ item: 'Chicken', qty: '500', unit: 'g' }],
        steps: ['Simmer'],
        timeMinutes: 35,
        calories: 450,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Family Karahi',
        sourceRecipeId: 'chicken-karahi-004',
        ingredients: [{ item: 'Tomato', qty: '4', unit: 'pcs' }],
        steps: ['Serve'],
        timeMinutes: 45,
        calories: 480,
        whyRecommended: LONG_WHY,
      },
    ],
  });
  assert(ragOk.success, `RAG schema failed: ${JSON.stringify(ragOk.error?.issues)}`);

  const { truncateForEmbedding, EMBED_MAX_CHARS, getEmbedModelName } = await import('./server/rag/embeddings.js');
  assert(getEmbedModelName() === 'gemini-embedding-001' || process.env.GEMINI_EMBED_MODEL, 'Embed model helper missing');
  const long = 'x'.repeat(EMBED_MAX_CHARS + 50);
  assert(truncateForEmbedding(long).length <= EMBED_MAX_CHARS, 'Embed truncation exceeded max chars');
  console.log('✓ RAG diet/vector/cost/prompt helpers OK.');

  console.log('\n[Test 7] Verifying Phase 1 fallback on embedding failure and model mismatch...');
  const { createApp, generateValidatedRecommendations } = await import('./server/index.js');
  const { scrubKey } = await import('./server/llm.js');

  const samplePlainLlmJson = JSON.stringify({
    recommendations: [
      {
        title: 'Fallback Chicken Karahi',
        ingredients: [{ item: 'Chicken', qty: '500', unit: 'g' }],
        steps: ['Fry chicken with tomatoes'],
        timeMinutes: 30,
        estimatedCostRs: 700,
        calories: 520,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Fallback Dal Tadka',
        ingredients: [{ item: 'Lentils', qty: '1', unit: 'cup' }],
        steps: ['Boil lentils and add tadka'],
        timeMinutes: 25,
        estimatedCostRs: 300,
        calories: 380,
        whyRecommended: LONG_WHY,
      },
      {
        title: 'Fallback Aloo Paratha',
        ingredients: [{ item: 'Potatoes', qty: '3', unit: 'pcs' }],
        steps: ['Stuff dough and pan-fry'],
        timeMinutes: 30,
        estimatedCostRs: 250,
        calories: 440,
        whyRecommended: LONG_WHY,
      },
    ],
  });

  // 7a: Embedding 429 error falls back cleanly instead of throwing 502
  const embed429Result = await generateValidatedRecommendations(
    {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
      feedback: { liked: [], disliked: [] },
      requestId: 'test-429',
    },
    {
      loadRecipeIndex: () => ({
        model: 'gemini-embedding-001',
        items: [{ id: 'x-001', recipe_name: 'X', diet: 'Non-Vegetarian', totalMinutes: 25, embedding: [1, 0] }],
      }),
      embedText: async () => {
        const err = new Error('[429 Too Many Requests] quota exceeded');
        err.status = 429;
        err.code = 'embed_failed';
        throw err;
      },
      generateText: async () => samplePlainLlmJson,
    }
  );
  assert(embed429Result.retrievalFallback === true, 'Expected retrievalFallback=true on embed 429');
  assert(
    embed429Result.retrievalFallbackReason === 'embed_failed',
    `Expected embed_failed, got ${embed429Result.retrievalFallbackReason}`
  );
  assert(embed429Result.recommendations.length === 3, 'Expected 3 fallback recommendations');

  // 7b: Empty vector from embedText falls back cleanly with embed_failed
  const emptyVecResult = await generateValidatedRecommendations(
    {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
      feedback: { liked: [], disliked: [] },
      requestId: 'test-empty-vec',
    },
    {
      loadRecipeIndex: () => ({
        model: 'gemini-embedding-001',
        items: [{ id: 'x-001', recipe_name: 'X', diet: 'Non-Vegetarian', totalMinutes: 25, embedding: [1, 0] }],
      }),
      embedText: async () => [],
      generateText: async () => samplePlainLlmJson,
    }
  );
  assert(emptyVecResult.retrievalFallback === true, 'Expected fallback on empty vector');
  assert(emptyVecResult.retrievalFallbackReason === 'embed_failed', 'Expected embed_failed on empty vector');

  // 7c: Model mismatch falls back cleanly instead of throwing 502
  const mismatchResult = await generateValidatedRecommendations(
    {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
      feedback: { liked: [], disliked: [] },
      requestId: 'test-mismatch',
    },
    {
      loadRecipeIndex: () => {
        const err = new Error('Model mismatch');
        err.status = 503;
        err.code = 'index_model_mismatch';
        throw err;
      },
      generateText: async () => samplePlainLlmJson,
    }
  );
  assert(mismatchResult.retrievalFallback === true, 'Expected fallback on index_model_mismatch');
  assert(
    mismatchResult.retrievalFallbackReason === 'index_model_mismatch',
    `Expected index_model_mismatch, got ${mismatchResult.retrievalFallbackReason}`
  );

  // 7d: In-process Express app test (200 on embed failure, clean JSON on final LLM failure)
  const { Readable } = await import('stream');
  const invokeApp = (expressApp, { method = 'POST', url = '/api/recommend', headers = {}, body }) =>
    new Promise((resolve, reject) => {
      const isBuf = Buffer.isBuffer(body);
      const buf = isBuf
        ? body
        : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? {}), 'utf8');
      const req = Readable.from([buf]);
      req.method = method;
      req.url = url;
      req.headers = {
        'content-type': isBuf ? 'audio/webm' : 'application/json',
        'content-length': String(buf.length),
        ...headers,
      };
      req.socket = { remoteAddress: '127.0.0.1' };
      req.connection = req.socket;

      const resHeaders = {};
      const chunks = [];
      const res = {
        statusCode: 200,
        locals: {},
        setHeader(k, v) {
          resHeaders[k.toLowerCase()] = v;
        },
        getHeader(k) {
          return resHeaders[k.toLowerCase()];
        },
        removeHeader(k) {
          delete resHeaders[k.toLowerCase()];
        },
        writeHead(code, hdrs = {}) {
          this.statusCode = code;
          for (const [k, v] of Object.entries(hdrs)) this.setHeader(k, v);
        },
        write(chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          return true;
        },
        end(chunk) {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = text;
          }
          resolve({ status: this.statusCode, headers: resHeaders, body: json });
        },
        on() { return this; },
        once() { return this; },
        emit() { return false; },
      };

      expressApp(req, res, (err) => {
        if (err) reject(err);
      });
    });

  const { initDb } = await import('./server/config/db.js');
  const memDbOk = initDb(':memory:');
  const { signJwt } = await import('./server/middleware/auth.js');
  const testUserToken = (() => {
    memDbOk.prepare("INSERT INTO users (name, email, password_hash) VALUES ('Tester', 't@example.com', 'hash')").run();
    const u = memDbOk.prepare("SELECT id, email FROM users WHERE email = 't@example.com'").get();
    memDbOk.prepare('INSERT INTO preferences (user_id) VALUES (?)').run(u.id);
    return signJwt({ sub: u.id, email: u.email });
  })();

  const testAppOk = createApp({
    getDb: () => memDbOk,
    loadRecipeIndex: () => ({
      model: 'gemini-embedding-001',
      items: [{ id: 'x-001', recipe_name: 'X', diet: 'Non-Vegetarian', totalMinutes: 25, embedding: [1, 0] }],
    }),
    embedText: async () => {
      throw new Error('503 Service Unavailable');
    },
    generateText: async () => samplePlainLlmJson,
  });

  // Unauthenticated /api/recommend must return 401
  const unauthRes = await invokeApp(testAppOk, {
    body: { category: 'recipes', preferences: DEFAULT_PREFERENCES.recipes, freeText: 'chicken' },
  });
  assert(unauthRes.status === 401, `Expected 401 when unauthenticated, got ${unauthRes.status}`);

  const okRes = await invokeApp(testAppOk, {
    headers: { authorization: `Bearer ${testUserToken}` },
    body: {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
    },
  });
  assert(okRes.status === 200, `Expected HTTP 200 on embed fallback, got ${okRes.status}`);
  assert(okRes.body.recommendations.length === 3, 'Expected 3 recommendations on fallback');
  assert(okRes.headers['x-request-id'], 'Expected X-Request-Id header');

  const testAppLlmFail = createApp({
    getDb: () => memDbOk,
    throwOnLlmError: true,
    retrieveRecipes: async () => ({ hits: [], retrievalFallback: true, reason: 'no_hits' }),
    generateText: async () => {
      const err = new Error('The LLM is busy or rate-limited. Please retry shortly.');
      err.status = 503;
      err.retryable = true;
      throw err;
    },
  });

  const failRes = await invokeApp(testAppLlmFail, {
    headers: { authorization: `Bearer ${testUserToken}` },
    body: {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
    },
  });
  assert(failRes.status === 503, `Expected HTTP 503 on LLM fail when throwOnLlmError=true, got ${failRes.status}`);
  assert(
    typeof failRes.body.error === 'string' && failRes.body.error.toLowerCase().includes('retry'),
    'Expected retry-friendly error message'
  );
  assert(failRes.body.retryable === true, 'Expected retryable=true in error JSON');

  // Graceful local fallback when Gemini fails in normal mode
  const testAppLocalFallback = createApp({
    getDb: () => memDbOk,
    retrieveRecipes: async () => ({ hits: [], retrievalFallback: true, reason: 'no_hits' }),
    generateText: async () => {
      const err = new Error('The LLM is busy or rate-limited. Please retry shortly.');
      err.status = 503;
      err.retryable = true;
      throw err;
    },
  });
  const localFallbackRes = await invokeApp(testAppLocalFallback, {
    headers: { authorization: `Bearer ${testUserToken}` },
    body: {
      category: 'recipes',
      preferences: DEFAULT_PREFERENCES.recipes,
      freeText: 'chicken',
    },
  });
  assert(localFallbackRes.status === 200, `Expected 200 graceful local fallback, got ${localFallbackRes.status}`);
  assert(localFallbackRes.body.fallbackFromLocal === true, 'Expected fallbackFromLocal=true');
  assert(localFallbackRes.body.llmErrorWarning, 'Expected llmErrorWarning message');
  assert(localFallbackRes.body.recommendations.length === 3, 'Expected 3 local fallback recipes');

  // 7e: Secret scrubbing check
  const scrubbed = scrubKey('Failed with key=secret123 and AIzaSyDummySecretKey123456789012345', 'secret123');
  assert(!scrubbed.includes('secret123') && !scrubbed.includes('AIza'), 'scrubKey failed to redact secret');
  console.log('✓ Phase 1 fallback and error-handling checks passed.');

  console.log('\n[Test 8] Verifying Phase 2 parseMinutes, diet/allergens, enrichment, and dataset...');
  const fs = await import('fs');
  const { parseMinutes, totalRecipeMinutes } = await import('./server/rag/recipes.js');
  const { deriveAllergens, recipeMatchesDietPreference, recipeMatchesAllergies } = await import('./server/rag/diet.js');
  const { enrichRecipes } = await import('./server/rag/enrich.js');

  assert(parseMinutes('3 hours') === 180, `3 hours failed: ${parseMinutes('3 hours')}`);
  assert(parseMinutes('1 hour 15 minutes') === 75, `1 hour 15 minutes failed: ${parseMinutes('1 hour 15 minutes')}`);
  assert(parseMinutes('0 minutes') === 0, '0 minutes failed');
  assert(parseMinutes('1.5 hours') === 90, '1.5 hours failed');

  const allRecipes = JSON.parse(fs.readFileSync('./data/pakistani_recipes.json', 'utf8'));
  assert(allRecipes.length >= 100 && allRecipes.length <= 125, `Expected 100-120+ recipes, got ${allRecipes.length}`);

  const expectedTotals = {
    'Beef Nihari': 200,
    'Siri Paya': 270,
    'Chicken Haleem': 150,
    'Yakhni Pulao': 110,
    'Rajma Chawal': 90,
    'Aloo Gosht': 90,
    'Kheer': 70,
    'Sarson Ka Saag': 85,
  };
  for (const [name, expected] of Object.entries(expectedTotals)) {
    const found = allRecipes.find((r) => r.recipe_name === name);
    assert(found, `Missing recipe ${name}`);
    const actual = totalRecipeMinutes(found);
    assert(actual === expected, `${name}: expected ${expected} min, got ${actual}`);
  }

  // Pescatarian & plant-milk rules
  assert(deriveDiet([{ name: 'Prawns' }, { name: 'Garlic' }]) === 'Pescatarian', 'Prawns should be Pescatarian');
  assert(deriveDiet([{ name: 'Pomfret Fish' }, { name: 'Yogurt' }]) === 'Pescatarian', 'Fish+Yogurt should be Pescatarian');
  assert(deriveDiet([{ name: 'Coconut Milk' }, { name: 'Spinach' }]) === 'Vegan', 'Coconut Milk should remain Vegan');
  assert(recipeMatchesDietPreference('Pescatarian', 'Pescatarian') === true, 'Pescatarian preference should match Pescatarian');
  assert(recipeMatchesDietPreference('Non-Vegetarian', 'Pescatarian') === false, 'Pescatarian should exclude chicken/beef');

  // Allergen rules
  assert(deriveAllergens([{ name: 'Burger Buns' }]).includes('gluten'), 'Burger Buns should flag gluten');
  assert(!deriveAllergens([{ name: 'Gram Flour (Besan)' }]).includes('gluten'), 'Besan should not flag gluten');
  assert(!deriveAllergens([{ name: 'Cornmeal (Makai Ka Atta)' }]).includes('gluten'), 'Cornmeal should not flag gluten');
  assert(!deriveAllergens([{ name: 'Eggplant (Baingan)' }]).includes('egg'), 'Eggplant must not flag egg');
  assert(deriveAllergens([{ name: 'Almonds' }]).includes('nuts'), 'Almonds should flag nuts');
  assert(deriveAllergens([{ name: 'Soy Sauce' }]).includes('soy'), 'Soy Sauce should flag soy');
  assert(deriveAllergens([{ name: 'Prawns' }]).includes('shellfish'), 'Prawns should flag shellfish');
  assert(deriveAllergens([{ name: 'Rahu Fish' }]).includes('fish'), 'Fish should flag fish');
  assert(recipeMatchesAllergies(['nuts', 'dairy'], 'Nut-Free') === false, 'Nut-Free must reject nuts');
  assert(recipeMatchesAllergies(['gluten'], 'Nut-Free') === true, 'Nut-Free allows gluten');

  const enrichedList = enrichRecipes(allRecipes);
  const chanaChaat = enrichedList.find((r) => r.recipe_name === 'Chana Chaat');
  assert(chanaChaat && chanaChaat.isNoCook === true, 'Chana Chaat must be isNoCook=true');
  const kashmiriChai = enrichedList.find((r) => r.recipe_name === 'Kashmiri Chai (Pink Noon Chai)');
  assert(kashmiriChai && kashmiriChai.region === 'Kashmiri', 'Kashmiri Chai region failed');
  const bunKebab = enrichedList.find((r) => r.recipe_name === 'Anday Wala Bun Kebab');
  assert(bunKebab && bunKebab.allergens.includes('gluten') && bunKebab.allergens.includes('egg'), 'Bun kebab allergens failed');
  console.log('✓ Phase 2 dataset, parseMinutes, diet/allergens, and enrichment checks passed.');

  console.log('\n[Test 9] Verifying Phase 3 retrieval, synonyms, hybrid, ladder, cache & post-checks...');
  const { expandRomanUrduQuery } = await import('./server/rag/synonyms.js');
  const {
    buildQueryText,
    clearQueryEmbeddingCache,
    isCuisineOutOfDataset,
    retrieveRecipes,
  } = await import('./server/rag/recipes.js');

  const syn = expandRomanUrduQuery('ghar mein murghi, chawal, dahi aur aloo hai');
  assert(
    syn.englishTerms.includes('chicken') &&
    syn.englishTerms.includes('rice') &&
    syn.englishTerms.includes('yogurt') &&
    syn.englishTerms.includes('potato'),
    `Roman Urdu expansion failed: ${JSON.stringify(syn)}`
  );

  assert(isCuisineOutOfDataset('Chinese & Asian') === true, 'Chinese should be out of dataset');
  assert(isCuisineOutOfDataset('Middle Eastern') === true, 'Middle Eastern should be out of dataset');
  assert(isCuisineOutOfDataset('Pakistani & South Asian') === false, 'Pakistani & South Asian should be in dataset');
  assert(isCuisineOutOfDataset('Sindhi') === false, 'Sindhi should be in dataset');

  const qText = buildQueryText({
    preferences: { diet: 'Halal', cuisine: 'Punjabi', cookingTime: '20 - 30 minutes', allergies: 'None' },
    freeText: 'dahi aur chawal',
  });
  assert(qText.startsWith('Request:'), 'Free text must appear first in query text');

  // Out-of-dataset cuisine skips embedding & returns cuisine_out_of_dataset
  let embedCalls = 0;
  const cuisineSkip = await retrieveRecipes(
    { preferences: { ...DEFAULT_PREFERENCES.recipes, cuisine: 'Chinese & Asian' }, freeText: 'fried rice' },
    {
      embedText: async () => {
        embedCalls += 1;
        return [1, 0];
      },
    }
  );
  assert(cuisineSkip.retrievalFallback === true && cuisineSkip.reason === 'cuisine_out_of_dataset', 'Cuisine skip failed');
  assert(embedCalls === 0, 'Cuisine skip must not call embedText');

  // Allergy filter + fallback ladder (b) relaxing time limit + 10-min cache
  clearQueryEmbeddingCache();
  const mockIndex = {
    model: 'gemini-embedding-001',
    items: [
      {
        id: 'kheer-010',
        recipe_name: 'Kheer',
        diet: 'Vegetarian',
        allergens: ['dairy', 'nuts'],
        region: 'Pan-Pakistani',
        mainProtein: 'Dairy',
        totalMinutes: 70,
        ingredientNames: ['full fat milk', 'basmati rice', 'almonds', 'pistachios'],
        embedding: [1, 0],
      },
      {
        id: 'dal-tadka-005',
        recipe_name: 'Dal Tadka',
        diet: 'Vegan',
        allergens: [],
        region: 'Pan-Pakistani',
        mainProtein: 'Lentils / Legumes',
        totalMinutes: 40,
        ingredientNames: ['yellow lentils', 'onion', 'tomato', 'garlic'],
        embedding: [0.95, 0],
      },
    ],
  };

  let cacheTestEmbedCalls = 0;
  const cachedEmbed = async () => {
    cacheTestEmbedCalls += 1;
    return [1, 0];
  };

  const nutFreeRelaxTime = await retrieveRecipes(
    {
      preferences: { diet: 'Vegan', cuisine: 'Pakistani & South Asian', cookingTime: 'Under 15 minutes (Quick)', allergies: 'Nut-Free' },
      freeText: 'daal',
    },
    {
      loadRecipeIndex: () => mockIndex,
      embedText: cachedEmbed,
      useCache: true,
      config: { minScore: 0.4, topK: 8, minK: 5, hybrid: true },
    }
  );
  assert(nutFreeRelaxTime.retrievalFallback === false, 'Fallback ladder should rescue by relaxing time');
  assert(nutFreeRelaxTime.tier === 'b_relaxed_time', `Expected b_relaxed_time, got ${nutFreeRelaxTime.tier}`);
  assert(nutFreeRelaxTime.hits.every((h) => !h.allergens.includes('nuts')), 'Nut-Free hard filter violated');
  assert(nutFreeRelaxTime.hits[0].recipe_name === 'Dal Tadka', 'Expected Dal Tadka');

  // Identical second query uses 10-min cache
  await retrieveRecipes(
    {
      preferences: { diet: 'Vegan', cuisine: 'Pakistani & South Asian', cookingTime: 'Under 15 minutes (Quick)', allergies: 'Nut-Free' },
      freeText: 'daal',
    },
    {
      loadRecipeIndex: () => mockIndex,
      embedText: cachedEmbed,
      useCache: true,
      config: { minScore: 0.4, topK: 8, minK: 5, hybrid: true },
    }
  );
  assert(cacheTestEmbedCalls === 1, `Expected 1 cached embed call, got ${cacheTestEmbedCalls}`);

  // Never relax diet/allergy when strict pool is empty
  const impossible = await retrieveRecipes(
    {
      preferences: { diet: 'Vegan', allergies: 'None', cookingTime: 'Under 15 minutes (Quick)' },
      freeText: 'beef',
    },
    {
      loadRecipeIndex: () => ({
        model: 'gemini-embedding-001',
        items: [{ id: 'beef-nihari-007', recipe_name: 'Beef Nihari', diet: 'Non-Vegetarian', allergens: ['gluten'], totalMinutes: 200, embedding: [1, 0] }],
      }),
      embedText: async () => [1, 0],
    }
  );
  assert(impossible.retrievalFallback === true && impossible.reason === 'hard_filter_empty', 'Diet filter must never be relaxed');

  // Unknown sourceRecipeId repair + post-check allergy violation drop
  let callNum = 0;
  const postCheckRes = await generateValidatedRecommendations(
    {
      category: 'recipes',
      preferences: { diet: 'Vegan', cuisine: 'Pakistani & South Asian', cookingTime: '40 - 50 minutes', allergies: 'Nut-Free' },
      freeText: 'dal',
      feedback: { liked: [], disliked: [] },
    },
    {
      retrieveRecipes: async () => ({
        retrievalFallback: false,
        tier: 'a_all_filters',
        hits: [
          {
            id: 'dal-tadka-005',
            recipe_name: 'Dal Tadka',
            diet: 'Vegan',
            allergens: [],
            tags: ['Main Course'],
            totalMinutes: 40,
            servings: 4,
            ingredients: [{ name: 'Yellow Lentils', quantity: '1.5 cups' }],
            instructions: ['Boil'],
          },
        ],
      }),
      generateText: async () => {
        callNum += 1;
        if (callNum === 1) {
          // Bad sourceRecipeId on first response triggers repair
          return JSON.stringify({
            recommendations: [
              { title: 'Dal 1', sourceRecipeId: 'hallucinated-999', basedOn: 'Fake', ingredients: [{ item: 'Lentils', qty: '1', unit: 'cup' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
              { title: 'Dal 2', sourceRecipeId: 'dal-tadka-005', basedOn: 'Dal Tadka', ingredients: [{ item: 'Lentils', qty: '1', unit: 'cup' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
              { title: 'Dal 3', sourceRecipeId: 'dal-tadka-005', basedOn: 'Dal Tadka', ingredients: [{ item: 'Lentils', qty: '1', unit: 'cup' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
            ],
          });
        }
        // Repaired response fixes IDs, but sneaks Almonds into card 1 -> post-check must drop card 1!
        return JSON.stringify({
          recommendations: [
            { title: 'Almond Dal', sourceRecipeId: 'dal-tadka-005', basedOn: 'Dal Tadka', ingredients: [{ item: 'Almonds', qty: '2', unit: 'tbsp' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
            { title: 'Safe Dal A', sourceRecipeId: 'dal-tadka-005', basedOn: 'Dal Tadka', ingredients: [{ item: 'Yellow Lentils', qty: '1', unit: 'cup' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
            { title: 'Safe Dal B', sourceRecipeId: 'dal-tadka-005', basedOn: 'Dal Tadka', ingredients: [{ item: 'Yellow Lentils', qty: '1', unit: 'cup' }], steps: ['Cook'], timeMinutes: 30, calories: 300, whyRecommended: LONG_WHY },
          ],
        });
      },
    }
  );
  assert(callNum === 2, 'Expected sourceRecipeId repair call');
  assert(postCheckRes.recommendations.length === 2, `Expected 2 safe cards after dropping Nut-Free violation, got ${postCheckRes.recommendations.length}`);
  assert(!postCheckRes.recommendations.some((r) => r.title === 'Almond Dal'), 'Allergy-violating card was not dropped');

  // Hybrid vs cosine-only (RAG_HYBRID=false)
  const hybridRes = await retrieveRecipes(
    { preferences: { diet: 'Any Diet', cuisine: 'Pakistani & South Asian', cookingTime: '1 hour+' }, freeText: 'lentils garlic' },
    { loadRecipeIndex: () => mockIndex, embedText: async () => [0.98, 0], config: { minScore: 0.7, topK: 8, minK: 5, hybrid: true } }
  );
  const cosineOnlyRes = await retrieveRecipes(
    { preferences: { diet: 'Any Diet', cuisine: 'Pakistani & South Asian', cookingTime: '1 hour+' }, freeText: 'lentils garlic' },
    { loadRecipeIndex: () => mockIndex, embedText: async () => [0.98, 0], config: { minScore: 0.7, topK: 8, minK: 5, hybrid: false } }
  );
  assert(hybridRes.hits[0].recipe_name === 'Dal Tadka', 'Hybrid should boost Dal Tadka via ingredient overlap');
  assert(cosineOnlyRes.hits[0].recipe_name === 'Kheer', 'Cosine-only should rank Kheer first by pure cosine');

  // Stale index detection via validateLoadedIndex & computeDatasetHash
  const { computeDatasetHash, validateLoadedIndex } = await import('./server/rag/recipes.js');
  const currentHash = computeDatasetHash();
  assert(typeof currentHash === 'string' && currentHash.length === 64, 'Expected SHA-256 dataset hash');
  let staleCode = null;
  try {
    validateLoadedIndex({ model: 'gemini-embedding-001', datasetHash: 'outdated-hash' }, { expectedModel: 'gemini-embedding-001', currentHash });
  } catch (e) {
    staleCode = e.code;
  }
  assert(staleCode === 'index_stale', `Expected index_stale, got ${staleCode}`);
  if (fs.existsSync('./data/recipes.index.json')) {
    const realIndex = JSON.parse(fs.readFileSync('./data/recipes.index.json', 'utf8'));
    assert(realIndex.datasetHash === currentHash, 'Rebuilt index datasetHash must match current pakistani_recipes.json');
  }
  console.log('✓ Phase 3 retrieval quality, synonyms, ladder, cache & post-checks passed.');

  console.log('\n[Test 10] Verifying Phase 4 quantity parser, alias matching, costing & CSV import...');
  const {
    parseQuantity,
    normalizeIngredientName,
    findPriceEntry,
    scoreBudgetPreference,
  } = await import('./server/rag/cost.js');
  const { importPricesFromCsv } = await import('./scripts/import-prices.js');

  assert(parseQuantity('500 grams').amount === 500 && parseQuantity('500 grams').unit === 'g', '500 grams parse failed');
  assert(parseQuantity('1 kg').amount === 1000 && parseQuantity('1 kg').unit === 'g', '1 kg parse failed');
  assert(parseQuantity('1/2 cup').amount === 120 && parseQuantity('1/2 cup').unit === 'ml', '1/2 cup parse failed');
  assert(parseQuantity('1.5 cups').amount === 360 && parseQuantity('1.5 cups').unit === 'ml', '1.5 cups parse failed');
  assert(parseQuantity('2 tablespoons, sliced').amount === 30 && parseQuantity('2 tablespoons, sliced').unit === 'ml', '2 tbsp sliced parse failed');
  const threeMed = parseQuantity('3 medium');
  assert(threeMed.amount === 3 && threeMed.unit === 'piece' && threeMed.sizeModifier === 'medium', '3 medium parse failed');
  assert(parseQuantity('To taste').isPantryStaple === true && parseQuantity('To taste').amount === 0, 'To taste must be pantry staple 0');
  assert(parseQuantity('A pinch').isPantryStaple === true && parseQuantity('A pinch').amount === 0, 'A pinch must be pantry staple 0');

  assert(normalizeIngredientName('Onions (finely chopped)') === 'onions', 'Bracket stripping failed');

  const fakePrices = [
    { canonicalName: 'Chicken', aliases: ['murghi'], baseUnit: 'kg', pricePerUnit: 700 },
    { canonicalName: 'Basmati Rice', aliases: ['rice', 'chawal'], baseUnit: 'kg', pricePerUnit: 400 },
    { canonicalName: 'Onions', aliases: ['onion', 'pyaz'], baseUnit: 'kg', pricePerUnit: 120 },
    { canonicalName: 'Eggs', aliases: ['egg'], baseUnit: 'dozen', pricePerUnit: 360 },
  ];

  assert(findPriceEntry('Fresh Murghi (boneless)', fakePrices)?.canonicalName === 'Chicken', 'Alias match failed');
  assert(findPriceEntry('Dragonfruit Essence', fakePrices) === null, 'Unknown ingredient must return null');

  const exactCost = computeRecipeCost(
    [
      { name: 'Chicken', quantity: '500 grams' },
      { name: 'Salt', quantity: 'To taste' },
    ],
    { servings: 4, prices: fakePrices }
  );
  assert(exactCost.estimatedCostRs === 350, `Expected Rs 350 for 500g chicken at 700/kg, got ${exactCost.estimatedCostRs}`);
  assert(exactCost.perServingRs === 88, `Expected perServingRs 88, got ${exactCost.perServingRs}`);
  assert(exactCost.costLabel === 'Rs 350', `Expected 'Rs 350', got '${exactCost.costLabel}'`);
  assert(exactCost.pantryStapleCount === 1 && exactCost.missingCount === 0, 'Pantry staple should not count as missing');

  const partialCost = computeRecipeCost(
    [
      { name: 'Chicken', quantity: '500 grams' },
      { name: 'Unknown Spice X', quantity: '1 teaspoon' },
      { name: 'Salt', quantity: 'A pinch' },
    ],
    { servings: 4, prices: fakePrices }
  );
  assert(partialCost.estimatedCostRs === null, 'Partial cost must have estimatedCostRs=null');
  assert(partialCost.costLabel === 'Rs 350-490 (partial)', `Expected partial label, got ${partialCost.costLabel}`);
  assert(partialCost.missingCount === 1 && partialCost.missingNames[0] === 'Unknown Spice X', 'missingNames check failed');

  // Eggs by dozen + medium onions by piece weight (~150g each -> 2 medium = 300g = 0.3 kg * 120 = 36 Rs)
  const unitCost = computeRecipeCost(
    [
      { name: 'Eggs', quantity: '6' },
      { name: 'Onions', quantity: '2 medium' },
    ],
    { servings: 2, prices: fakePrices }
  );
  assert(unitCost.estimatedCostRs === 216, `Expected 180 + 36 = 216, got ${unitCost.estimatedCostRs}`);

  assert(scoreBudgetPreference(null, 'Budget-friendly (Rs)') === 0, 'Null cost must give 0 budget score');
  assert(scoreBudgetPreference(150, 'Budget-friendly (Rs)') > 0, 'Low per-serving should boost Budget-friendly');

  const csvImported = importPricesFromCsv(
    'ingredient,baseUnit,pricePerUnit\nChicken,kg,720\nOnions,kg,\n',
    JSON.parse(JSON.stringify(fakePrices)).map((p) => ({ ...p, pricePerUnit: null, priceRs: null }))
  );
  assert(csvImported.updated === 1 && csvImported.skippedBlank === 1, 'CSV import counts wrong');
  assert(csvImported.entries[0].pricePerUnit === 720 && csvImported.entries[2].pricePerUnit === null, 'CSV blank row must remain null');
  console.log('✓ Phase 4 quantity parser, alias matching, costing & CSV import passed.');

  console.log('\n[Test 11] Verifying Phase 5 UI helpers (fallback banner & card fields)...');
  const { fallbackBannerMessage } = await import('./src/utils/recommendations.js');
  assert(fallbackBannerMessage('cuisine_out_of_dataset').toLowerCase().includes('cuisine'), 'Cuisine banner text wrong');
  assert(fallbackBannerMessage('embed_failed').toLowerCase().includes('busy'), 'Embed busy banner text wrong');
  assert(fallbackBannerMessage('no_hits').toLowerCase().includes('no matching recipe'), 'No hits banner text wrong');
  const ragCardNorm = normalizeRecommendation(
    {
      title: 'Quick Anda Tamatar',
      basedOn: 'Anday Tamatar (Pakistani Scrambled Eggs)',
      sourceRecipeId: 'anday-tamatar-052',
      source: 'ai_drafted_needs_review',
      costLabel: 'Rs 400-560 (partial)',
      perServingRs: 200,
      pricedCount: 3,
      missingCount: 1,
      ingredients: [{ item: 'Eggs', qty: '4', unit: 'pcs' }],
      steps: ['Cook'],
      timeMinutes: 15,
      calories: 320,
      whyRecommended: LONG_WHY,
    },
    0,
    'recipes'
  );
  assert(ragCardNorm.basedOn === 'Anday Tamatar (Pakistani Scrambled Eggs)', 'basedOn not preserved');
  assert(ragCardNorm.source === 'ai_drafted_needs_review', 'source badge flag not preserved');
  assert(ragCardNorm.perServingRs === 200 && ragCardNorm.pricedCount === 3 && ragCardNorm.missingCount === 1, 'Cost metadata not preserved');
  console.log('✓ Phase 5 UI helpers passed.');

  console.log('\n[Test 12] Verifying Auth, Onboarding/Profile, Scorer, CSRF, Caching & Rate Limiting...');
  const { scoreRecipeForUser, selectTopScoredRecipes } = await import('./server/services/recipeScorer.js');
  const { listAllRecipesFromDb } = await import('./server/models/recipeModel.js');
  const { validatePasswordStrength } = await import('./server/routes/authRoutes.js');

  assert(validatePasswordStrength('weak') !== null, 'Weak password must fail');
  assert(validatePasswordStrength('StrongPass1') === null, 'Valid password must pass');

  const upgradeDb = initDb(':memory:');
  const seededRecipes = listAllRecipesFromDb(upgradeDb);
  assert(seededRecipes.length === 115, `Expected 115 seeded recipes in SQLite, got ${seededRecipes.length}`);

  // Scorer unit tests: vegetarian + feedback boost/dislike penalty
  const vegTop10 = selectTopScoredRecipes(seededRecipes, {
    preferences: { diet: 'Vegetarian', spiceLevel: 'Medium', cookingTime: '20 - 30 minutes', allergies: 'None' },
    feedback: { liked: [{ title: 'Aloo Zeera', tags: ['potato', 'cumin'] }], disliked: [{ title: 'Palak Paneer', tags: ['spinach'] }] },
    freeText: 'aloo',
    limit: 10,
  });
  assert(vegTop10.length === 10, 'Expected top 10 scored recipes');
  assert(vegTop10.every((r) => r.diet === 'Vegetarian' || r.diet === 'Vegan'), 'Scorer violated Vegetarian filter');
  const biryaniObj = seededRecipes.find((r) => r.recipe_name === 'Chicken Biryani');
  assert(scoreRecipeForUser(biryaniObj, { diet: 'Vegan' }) === -Infinity, 'Vegan must reject Chicken Biryani');

  // Full Auth, CSRF, Profile, History, Favorites, Rate Limit & Cache via Express app
  const upgradeApp = createApp({
    getDb: () => upgradeDb,
    recommendRateMax: 3,
    retrieveRecipes: async () => ({
      retrievalFallback: false,
      tier: 'a_all_filters',
      hits: seededRecipes.slice(0, 10),
    }),
    generateText: async () => JSON.stringify({
      recommendations: [
        {
          title: 'Chicken Karahi Special',
          sourceRecipeId: seededRecipes[3].id,
          basedOn: seededRecipes[3].recipe_name,
          ingredients: [{ item: 'Chicken', qty: '500', unit: 'g' }],
          steps: ['Cook chicken with tomatoes'],
          timeMinutes: 30,
          calories: 500,
          whyRecommended: LONG_WHY,
        },
        {
          title: 'Dal Tadka Bowl',
          sourceRecipeId: seededRecipes[4].id,
          basedOn: seededRecipes[4].recipe_name,
          ingredients: [{ item: 'Yellow Moong Dal', qty: '1', unit: 'cup' }],
          steps: ['Simmer dal'],
          timeMinutes: 25,
          calories: 360,
          whyRecommended: LONG_WHY,
        },
        {
          title: 'Quick Aloo Gobi',
          sourceRecipeId: seededRecipes[5].id,
          basedOn: seededRecipes[5].recipe_name,
          ingredients: [{ item: 'Potatoes', qty: '3', unit: 'medium' }],
          steps: ['Cook aloo and gobi'],
          timeMinutes: 25,
          calories: 280,
          whyRecommended: LONG_WHY,
        },
      ],
    }),
  });

  // Register user
  const regRes = await invokeApp(upgradeApp, {
    url: '/api/auth/register',
    body: { name: 'Aima Test', email: 'aima@example.com', password: 'Password123', confirmPassword: 'Password123' },
  });
  assert(regRes.status === 201 && regRes.body.token && regRes.body.csrfToken, 'Registration failed');
  const authToken = regRes.body.token;
  const csrfToken = regRes.body.csrfToken;

  // Weak password rejected
  const badReg = await invokeApp(upgradeApp, {
    url: '/api/auth/register',
    body: { name: 'Bad', email: 'bad@example.com', password: '123', confirmPassword: '123' },
  });
  assert(badReg.status === 400, 'Expected 400 on weak password');

  // Cookie-authenticated mutation without CSRF header must be 403
  const csrfFail = await invokeApp(upgradeApp, {
    url: '/api/profile',
    method: 'PUT',
    headers: { cookie: `recs_auth=${encodeURIComponent(authToken)}; recs_csrf=${encodeURIComponent(csrfToken)}` },
    body: { onboardingCompleted: true },
  });
  assert(csrfFail.status === 403, `Expected 403 on missing CSRF header, got ${csrfFail.status}`);

  // Valid CSRF + cookie updates onboarding & preferences
  const profOk = await invokeApp(upgradeApp, {
    url: '/api/profile',
    method: 'PUT',
    headers: {
      cookie: `recs_auth=${encodeURIComponent(authToken)}; recs_csrf=${encodeURIComponent(csrfToken)}`,
      'x-csrf-token': csrfToken,
    },
    body: {
      onboardingCompleted: true,
      preferences: { food: { diet: 'Halal', spiceLevel: 'Hot' }, travel: { interests: ['mountains', 'food'] } },
    },
  });
  assert(profOk.status === 200 && profOk.body.user.onboardingCompleted === true, 'Profile update failed');

  // Forgot password + reset password flow
  const forgotRes = await invokeApp(upgradeApp, {
    url: '/api/auth/forgot-password',
    body: { email: 'aima@example.com' },
  });
  assert(forgotRes.status === 200 && forgotRes.body.mockResetToken, 'Forgot password mock token missing');
  const resetRes = await invokeApp(upgradeApp, {
    url: '/api/auth/reset-password',
    body: { token: forgotRes.body.mockResetToken, password: 'NewPassword123', confirmPassword: 'NewPassword123' },
  });
  assert(resetRes.status === 200, 'Reset password failed');

  // Login with new password
  const loginRes = await invokeApp(upgradeApp, {
    url: '/api/auth/login',
    body: { email: 'aima@example.com', password: 'NewPassword123', rememberMe: true },
  });
  assert(loginRes.status === 200 && loginRes.body.token, 'Login after reset failed');

  // Identical recommendation request hits cache on 2nd call, then rate limiter triggers 429 on 4th call
  const rec1 = await invokeApp(upgradeApp, {
    url: '/api/recommend',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { category: 'recipes', freeText: 'chicken' },
  });
  assert(rec1.status === 200 && rec1.body.historyId, 'Recommend #1 failed');
  const rec2 = await invokeApp(upgradeApp, {
    url: '/api/recommend',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { category: 'recipes', freeText: 'chicken' },
  });
  assert(rec2.status === 200 && rec2.body.cached === true, 'Expected cached=true on identical request');
  await invokeApp(upgradeApp, {
    url: '/api/recommend',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { category: 'recipes', freeText: 'chicken', forceRefresh: true },
  });
  const rec4 = await invokeApp(upgradeApp, {
    url: '/api/recommend',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { category: 'recipes', freeText: 'chicken' },
  });
  assert(rec4.status === 429, `Expected 429 rate limit on 4th request, got ${rec4.status}`);

  // Dashboard analytics reflect history
  const dashRes = await invokeApp(upgradeApp, {
    url: '/api/dashboard',
    method: 'GET',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
  });
  assert(dashRes.status === 200 && dashRes.body.stats.totalRecommendations === 3, 'Dashboard stats mismatch');
  console.log('✓ Phase 12 Auth, Onboarding/Profile, Scorer, CSRF, Caching & Rate Limiting passed.');

  // =========================================================
  // TEST 13: Multilingual AI Chatbot (/api/chat)
  // =========================================================
  console.log('\n[Test 13] Verifying Multilingual Chatbot (EN, UR, Hinglish, Off-topic, Allergy)...');
  const { detectLanguage } = await import('./server/services/chatService.js');
  assert(detectLanguage('Suggest a quick chicken dinner') === 'en', 'English detection failed');
  assert(detectLanguage('مجھے کوئی آسان سبزی کی ترکیب بتائیں') === 'ur', 'Urdu detection failed');
  assert(detectLanguage('Mujhe Eid ke liye koi acha outfit batao') === 'hinglish', 'Hinglish detection failed');

  let capturedSystemPrompt = '';
  let capturedUserPrompt = '';
  const chatApp = createApp({
    getDb: () => upgradeDb,
    generateChatReply: async ({ system, user, language, cleanMessage }) => {
      capturedSystemPrompt = system;
      capturedUserPrompt = user;
      if (/python|code|sorting/i.test(cleanMessage)) {
        return 'I can only help with Pakistani recipes, fashion, and travel.';
      }
      if (language === 'ur') {
        return 'آپ آلو گوبھی آزما سکتے ہیں۔ براہ کرم کھانے سے پہلے الرجی کے اجزاء ضرور چیک کریں۔';
      }
      if (language === 'hinglish') {
        return 'Eid ke liye aap Emerald Green Kurta try kar sakte hain!';
      }
      if (/allergy|nut/i.test(cleanMessage)) {
        return 'You can try Fruit Chaat from our dataset. Always double-check ingredients for nut allergies.';
      }
      return 'You can try Chicken Karahi from our dataset. Please check ingredients for allergies.';
    },
  });

  // 1. English recipe message
  const enChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'Suggest a quick chicken dinner recipe' },
  });
  assert(enChat.status === 200 && enChat.body.language === 'en', 'EN chat failed');
  assert(enChat.body.matchedRecipesCount > 0, 'EN recipe query should retrieve dataset matches');
  assert(capturedSystemPrompt.includes('MATCHED_RECIPES_DATASET'), 'System prompt must include dataset recipes');

  // 2. Urdu message
  const urChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'مجھے کوئی آسان سبزی کی ترکیب بتائیں' },
  });
  assert(urChat.status === 200 && urChat.body.language === 'ur', 'UR chat failed');
  assert(/[\u0600-\u06FF]/.test(urChat.body.reply), 'UR reply must be in Urdu script');
  assert(capturedSystemPrompt.includes('Urdu (Arabic script)'), 'System prompt must enforce Urdu');

  // 3. Hinglish message
  const hinglishChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'Mujhe Eid ke liye koi acha outfit batao' },
  });
  assert(hinglishChat.status === 200 && hinglishChat.body.language === 'hinglish', 'Hinglish chat failed');
  assert(capturedSystemPrompt.includes('Hinglish / Roman Urdu'), 'System prompt must enforce Hinglish');

  // 4. Off-topic question
  const offTopicChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'Write a Python sorting algorithm' },
  });
  assert(offTopicChat.status === 200 && /only help with/i.test(offTopicChat.body.reply), 'Off-topic refusal failed');
  assert(capturedSystemPrompt.includes('SCOPE RULE'), 'System prompt must include SCOPE RULE');

  // 5. Allergy question
  const allergyChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'I have a nut allergy, what sweet dish can I eat?' },
  });
  assert(allergyChat.status === 200 && /allerg/i.test(allergyChat.body.reply), 'Allergy chat failed');
  assert(capturedSystemPrompt.includes('ALLERGY RULE'), 'System prompt must include ALLERGY RULE');
  assert(capturedUserPrompt.includes('RECENT CONVERSATION'), 'Chat must include recent messages context');

  // Verify DB persistence (5 user + 5 assistant = 10 messages)
  const histChat = await invokeApp(chatApp, {
    url: '/api/chat',
    method: 'GET',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
  });
  assert(histChat.status === 200 && histChat.body.messages.length === 10, `Expected 10 persisted messages, got ${histChat.body.messages?.length}`);

  // Verify input length validation (>1000 chars rejected)
  const longChat = await invokeApp(chatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'a'.repeat(1005) },
  });
  assert(longChat.status === 400, 'Expected 400 for >1000 char chat message');

  // Verify fallback in Urdu when LLM throws
  const failChatApp = createApp({
    getDb: () => upgradeDb,
    generateChatReply: async () => {
      throw new Error('503 Service Unavailable');
    },
  });
  const failUrChat = await invokeApp(failChatApp, {
    url: '/api/chat',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
    body: { message: 'مجھے بریانی کی ترکیب چاہیے' },
  });
  assert(failUrChat.status === 200 && failUrChat.body.fallback === true && /[\u0600-\u06FF]/.test(failUrChat.body.reply), 'Urdu fallback failed');

  // Verify clear chat
  const clearRes = await invokeApp(chatApp, {
    url: '/api/chat',
    method: 'DELETE',
    headers: { authorization: `Bearer ${loginRes.body.token}` },
  });
  assert(clearRes.status === 200 && clearRes.body.ok === true, 'Clear chat failed');

  console.log('✓ Phase 13 Multilingual Chatbot passed.');

  // =========================================================
  // TEST 14: Groq Provider & Voice Transcription (/api/chat/config, /api/chat/transcribe)
  // =========================================================
  console.log('\n[Test 14] Verifying Groq LLM Provider, Key Scrubbing, Chat Config & Voice Transcribe...');
  const {
    generateText: llmGenerateText,
    transcribeAudioWithGroq,
    scrubKey: llmScrubKey,
  } = await import('./server/llm.js');
  const { resolveChatProvider } = await import('./server/routes/chatRoutes.js');

  const prevGroqKey = process.env.GROQ_API_KEY;
  const prevChatProvider = process.env.CHAT_LLM_PROVIDER;
  const prevLlmProvider = process.env.LLM_PROVIDER;

  try {
    // 1. Key scrubbing for Groq keys
    assert(
      llmScrubKey('Auth error gsk_abc1234567890abcdef123456') === 'Auth error ***',
      'Groq key pattern scrubbing failed'
    );

    // 2. Provider resolution
    process.env.GROQ_API_KEY = 'gsk_test_key_1234567890abcdef';
    delete process.env.CHAT_LLM_PROVIDER;
    assert(resolveChatProvider() === 'groq', 'Expected auto mode to select groq when GROQ_API_KEY is set');

    process.env.CHAT_LLM_PROVIDER = 'gemini';
    assert(resolveChatProvider() === 'gemini', 'Expected explicit CHAT_LLM_PROVIDER=gemini');

    process.env.CHAT_LLM_PROVIDER = 'groq';
    assert(resolveChatProvider() === 'groq', 'Expected explicit CHAT_LLM_PROVIDER=groq');

    // 3. Groq chat completion via generateText({ provider: 'groq' })
    let capturedGroqUrl = '';
    let capturedGroqHeaders = null;
    let capturedGroqBody = null;
    const groqReply = await llmGenerateText({
      provider: 'groq',
      system: 'You are PakRecommend AI.',
      user: 'Suggest a quick Pakistani dinner.',
      fetchImpl: async (url, init) => {
        capturedGroqUrl = url;
        capturedGroqHeaders = init.headers;
        capturedGroqBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({
            choices: [{ message: { content: 'Try Chicken Karahi from our dataset!' } }],
          }),
        };
      },
    });
    assert(capturedGroqUrl.includes('api.groq.com/openai/v1/chat/completions'), 'Unexpected Groq chat URL');
    assert(capturedGroqHeaders.Authorization === 'Bearer gsk_test_key_1234567890abcdef', 'Missing Groq Bearer auth');
    assert(capturedGroqBody.messages.length === 2 && capturedGroqBody.messages[0].role === 'system', 'Groq messages payload malformed');
    assert(groqReply === 'Try Chicken Karahi from our dataset!', 'Groq reply extraction failed');

    // 4. Groq Whisper transcription unit test
    let capturedWhisperUrl = '';
    const whisperText = await transcribeAudioWithGroq({
      buffer: Buffer.from('fake-webm-audio-bytes'),
      mimeType: 'audio/webm',
      language: 'en',
      fetchImpl: async (url, init) => {
        capturedWhisperUrl = url;
        assert(init.headers.Authorization === 'Bearer gsk_test_key_1234567890abcdef', 'Missing Groq auth on Whisper');
        assert(init.body instanceof FormData, 'Whisper body must be FormData');
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({ text: 'Quick chicken karahi recipe' }),
        };
      },
    });
    assert(capturedWhisperUrl.includes('api.groq.com/openai/v1/audio/transcriptions'), 'Unexpected Groq Whisper URL');
    assert(whisperText === 'Quick chicken karahi recipe', 'Whisper transcript mismatch');

    // 5. Express endpoints: GET /api/chat/config and POST /api/chat/transcribe
    const voiceChatApp = createApp({
      getDb: () => upgradeDb,
      transcribeAudio: async ({ buffer, language }) => {
        assert(Buffer.isBuffer(buffer) && buffer.length > 0, 'Expected non-empty audio buffer');
        return language === 'ur' ? 'مجھے بریانی کی ترکیب بتائیں' : 'Suggest a chicken dinner';
      },
    });

    const cfgRes = await invokeApp(voiceChatApp, {
      url: '/api/chat/config',
      method: 'GET',
      headers: { authorization: `Bearer ${loginRes.body.token}` },
    });
    assert(
      cfgRes.status === 200 && cfgRes.body.provider === 'groq' && cfgRes.body.groqConfigured === true && cfgRes.body.whisperAvailable === true,
      `Unexpected /api/chat/config response: ${JSON.stringify(cfgRes.body)}`
    );

    const trRes = await invokeApp(voiceChatApp, {
      url: '/api/chat/transcribe?language=ur',
      method: 'POST',
      headers: { authorization: `Bearer ${loginRes.body.token}` },
      body: Buffer.from('mock-audio-data'),
    });
    assert(
      trRes.status === 200 && trRes.body.text === 'مجھے بریانی کی ترکیب بتائیں' && trRes.body.language === 'ur',
      `Transcribe endpoint failed: ${JSON.stringify(trRes.body)}`
    );

    const emptyTrRes = await invokeApp(voiceChatApp, {
      url: '/api/chat/transcribe',
      method: 'POST',
      headers: { authorization: `Bearer ${loginRes.body.token}` },
      body: Buffer.alloc(0),
    });
    assert(emptyTrRes.status === 400, `Expected 400 for empty audio, got ${emptyTrRes.status}`);

    const unauthTrRes = await invokeApp(voiceChatApp, {
      url: '/api/chat/transcribe',
      method: 'POST',
      body: Buffer.from('mock-audio-data'),
    });
    assert(unauthTrRes.status === 401, `Expected 401 for unauthenticated transcribe, got ${unauthTrRes.status}`);
  } finally {
    if (prevGroqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroqKey;
    if (prevChatProvider === undefined) delete process.env.CHAT_LLM_PROVIDER;
    else process.env.CHAT_LLM_PROVIDER = prevChatProvider;
    if (prevLlmProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prevLlmProvider;
  }

  console.log('✓ Phase 14 Groq Provider & Voice Transcription passed.');

  console.log('\n--- ALL TESTS PASSED SUCCESSFULLY ---');
}

runTests().catch((err) => {
  console.error('\n✗ TEST FAILED:', err.message);
  process.exit(1);
});
