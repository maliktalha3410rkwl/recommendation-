# RAG Hardening Progress Log

Project: AI Personalized Recommendation Generator (`ishmal-project`)
Branch: `rag-hardening`

---

## Phase 0 — Baseline

### Actions & Observations
- Extracted project archive to `C:\Users\aimay\.gemini\antigravity\scratch\ishmal-project`.
- Read all baseline files:
  - `README.md`, `server/index.js`, `server/llm.js`, `server/prompt.js`, `server/schemas.js`
  - `server/rag/{cost,diet,embeddings,recipes,vector}.js`, `server/scripts/build-index.js`
  - `src/services/aiService.js`, `src/pages/HomePage.jsx`, `src/components/RecommendationCard.jsx`, `src/utils/constants.js`, `test_suite.mjs`
- Verified `server/.env` and `data/recipes.index.json` are gitignored via `.gitignore` (`.env` and `data/recipes.index.json` rules) and excluded from `git ls-files`.
- Ran `npm install` in root (45 packages changed, audited 52 packages, 0 vulnerabilities) and verified `server/` dependencies (`npm install --prefix server --offline`: 72 packages, 0 vulnerabilities).
- Dataset snapshot: `data/pakistani_recipes.json` has 51 recipes; `data/ingredient_prices.json` has 125 ingredients (all `priceRs: null`).

### Baseline Test & Lint Results
- `npm test` (`node test_suite.mjs`): **PASSED** (all 6 test groups passed).
- `npm run lint` (`oxlint`): **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96` `react(set-state-in-effect)`).

### Known Baseline Issues Identified for Upcoming Phases
1. `server/index.js` `generateValidatedRecommendations()` only catches `index_missing` for fallback; `index_model_mismatch` and embedding API errors (429/503, empty vector, etc.) are re-thrown and surface as 502s.
2. `parseMinutes()` in `server/rag/recipes.js` only reads the first number (`"3 hours"` -> `3`, `"1 hour 15 minutes"` -> `1`).
3. `server/rag/cost.js` does not parse quantities/units and sums raw `priceRs` once per ingredient.
4. `server/rag/recipes.js` lacks allergy hard filters, cuisine routing, Roman Urdu synonyms, hybrid scoring, fallback ladder, query embedding cache, and post-generation diet/allergy checks.

---

## Phase 1 — Fix the 502 Error & Harden Fallback

### Changes
- **`server/llm.js` & `server/rag/embeddings.js`**: Exported `scrubKey()` and enhanced it to redact both `GEMINI_API_KEY` and any `AIza...` key pattern; tagged empty-vector and embedding errors with `code = 'embed_failed'`.
- **`server/rag/recipes.js`**: Added dependency injection support (`deps.loadRecipeIndex`, `deps.embedText`) in `retrieveRecipes` and explicit empty-vector guard throwing `embed_failed` instead of silently scoring `0`.
- **`server/index.js`**:
  - Wrapped the entire `retrieveRecipes()` call in `generateValidatedRecommendations()` so **any** retrieval error (`index_missing`, `index_model_mismatch`, `embed_failed`, empty vector, etc.) logs a scrubbed structured `rag_fallback` warning and falls back to the plain-LLM flow with `retrievalFallback: true` and normalized `retrievalFallbackReason`.
  - Added `X-Request-Id` (`crypto.randomUUID()`) and structured JSON logs on `/api/recommend` (`requestId`, `category`, `status`, `retrievalHits`, `retrievalFallback`, `fallbackReason`, `latencyMs`).
  - Hardened `generateWithSchema()` repair JSON parsing and `sendError()` so final LLM/validation failures return clean JSON with `retryable` flag and `requestId` instead of crashing; added Express malformed-JSON 400 middleware; added `createApp(deps)` factory and `isMainModule()` guard.
- **`test_suite.mjs`**: Added `[Test 7]` covering simulated embedding 429 failure, empty vector, `index_model_mismatch`, in-process Express `/api/recommend` 200 fallback and 503 retryable JSON error responses, and `scrubKey` verification.

### Test & Lint Results
- `npm test`: **PASSED** (Tests 1–7 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).

---

## Phase 2 — Dataset Repair, Enrichment & Expansion

### Changes
- **`server/rag/recipes.js`**: Rewrote `parseMinutes()` to parse hours (`hours/hrs/hr/h`) and minutes (`minutes/mins/min/m`) including decimals (`1.5 hours` -> `90`) and `"0 minutes"` (`0`), fixing all 8 affected slow-cooked recipes (`Beef Nihari` 200m, `Siri Paya` 270m, `Chicken Haleem` 150m, `Yakhni Pulao` 110m, `Rajma Chawal` 90m, `Aloo Gosht` 90m, `Kheer` 70m, `Sarson Ka Saag` 85m).
- **`server/rag/diet.js`**:
  - Added `Pescatarian` diet derivation (fish/seafood only, no land meat/poultry) and filtering (`recipeMatchesDietPreference`).
  - Excluded plant-based milks/butters (e.g. `Coconut Milk`, `Peanut Butter`) from false dairy matches.
  - Added conservative `deriveAllergens()` (`gluten`, `dairy`, `nuts`, `egg`, `soy`, `shellfish`, `fish`) and `recipeMatchesAllergies()`, avoiding false positives on gluten-free flours (`Besan`, `Rice Flour`, `Cornmeal`) and `Eggplant`.
- **`server/rag/enrich.js`** & **`server/scripts/enrich-recipes.js`**: Added derived-field pipeline (`id`, `diet`, `allergens`, `region`, `spiceLevel`, `difficulty`, `mainProtein`, `isNoCook`, `totalMinutes`, `tags`), persisted `data/recipes.enriched.json`, printed review table to console, and generated `docs/derived_labels_review.md`.
- **`data/pakistani_recipes.json`** & **`data/ingredient_prices.json`**:
  - Preserved all 51 existing recipes untouched.
  - Added 64 authentic traditional Pakistani recipes (total **115 recipes**), prioritizing Breakfast, Lunch, Beverages, quick `<=15 min` dishes, Seafood/Pescatarian, light/high-protein, regional specialties (Sindhi, Balochi, Pashtun/Peshawari, Kashmiri, Punjabi), and classic sides (raita, salad, chutney, naan/roti). Every new recipe is marked `"source": "ai_drafted_needs_review"`.
  - Synced 26 new ingredient entries into `data/ingredient_prices.json` (total **151**, all `priceRs: null`).
- **`server/scripts/validate-data.js` & `package.json`**: Added `npm run validate:data` and `npm run enrich:data`; updated `server/scripts/build-index.js` to include all derived fields.
- **`test_suite.mjs`**: Added `[Test 8]` testing `parseMinutes` (all 8 affected recipes + 0 min), Pescatarian/plant-milk diet rules, all 7 allergen rules, and enrichment fields.

### Ambiguity Decisions
- `Pescatarian` filter in `recipeMatchesDietPreference` strictly matches `derivedDiet === 'Pescatarian'` (fish/seafood dishes, 9 in corpus) so selecting Pescatarian returns seafood rather than generic dal/sabzi; easily extendable to include Vegetarian/Vegan if desired.

### Test & Lint Results
- `npm run validate:data`: **PASSED** (115 recipes, 0 duplicates, all times parseable, all 151 ingredients mapped in price file).
- `npm run enrich:data`: **PASSED** (wrote `data/recipes.enriched.json` and `docs/derived_labels_review.md`).
- `npm test`: **PASSED** (Tests 1–8 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).

---

## Phase 3 — Retrieval Quality, Hybrid Scoring, Calibration & Post-Checks

### Changes
- **`server/rag/synonyms.js`**: Added editable `ROMAN_URDU_SYNONYMS` map (`chawal`, `dahi`, `aloo`, `gosht`, `murghi`, `anda`, `pyaz`, `tamatar`, `daal`, `doodh`, etc.) and `expandRomanUrduQuery()`.
- **`server/rag/env.js`**: Shared dotenv loader for CLI scripts under `scripts/`.
- **`server/rag/recipes.js`**:
  - Added strict non-relaxable hard filters for `diet` (incl. `Pescatarian`) and `allergies` (`Nut-Free`, `Dairy-Free`, `Gluten-Free`, `Egg-Free`, `Shellfish-Free`, `Soy-Free`), plus `cookingTime` via fixed `parseMinutes`.
  - Added `isCuisineOutOfDataset()`: skips RAG with `cuisine_out_of_dataset` for non-South-Asian cuisines (`Chinese & Asian`, `Continental`, `British & European`, `American Classics`, `Mediterranean`, `Middle Eastern`, `International Vegetarian`). Regional Pakistani selections (`Punjabi`, `Sindhi`, `Pashtun`, `Balochi`, `Kashmiri`) act as a `+0.06` soft boost instead of a hard filter.
  - Handled `Keto`, `Paleo`, and `High-Protein` as soft query focus + `mainProtein` boost (`+0.05`) without claiming verified nutritional macros.
  - Updated `buildQueryText()` to put Roman-Urdu-expanded free text first.
  - Implemented hybrid scoring (`cosine + ingredientOverlapBonus + softBoost`, toggleable via `RAG_HYBRID=true|false`) and env-configurable `RAG_TOP_K` (default 8) and `RAG_MIN_SCORE` (calibrated to `0.71`).
  - Implemented fallback ladder: `(a) all filters -> (b) relax time limit -> (c) relax soft prefs & minimal query -> (d) plain LLM`, never relaxing diet or allergies.
  - Improved `buildEmbeddingText()` with `category`, `region`, `spiceLevel`, and a 2-step method summary; added SHA-256 `datasetHash` (`index_stale` detection via `validateLoadedIndex()`).
  - Added 10-minute in-memory `Map` cache for query embeddings.
- **`server/scripts/build-index.js`**: Rebuilt `data/recipes.index.json` (115 recipes, `3072d` `gemini-embedding-001`, 77.6s) with `datasetHash`, derived fields, and `ingredientNames`.
- **`scripts/inspect-scores.js`**: Printed top-8 cosine & hybrid scores for 10 sample queries against the rebuilt index.
- **`server/prompt.js` & `server/index.js`**:
  - Added strict diet/allergy rules to plain-LLM and RAG prompts and Keto/Paleo/High-Protein non-verification guidance.
  - Added `sourceRecipeId` verification and targeted repair (`buildSourceIdRepairPrompt`), dropping/falling back on unknown IDs.
  - Added code-level post-check (`recipeViolatesDietaryRules`) on generated recipes to drop/fallback any card violating user diet or allergies; propagated `source` field for UI unverified-draft badge.

### `MIN_SCORE` Calibration (`node scripts/inspect-scores.js`)
- Across 9 in-domain queries (Roman Urdu, quick breakfast, Pescatarian, Sindhi, Vegan/Nut-Free, High-Protein, beverage, Kashmiri):
  - Cosine top-1 range: `0.7171 – 0.7845`
  - Hybrid top-1 range: `0.7971 – 0.8945`
- Across 1 off-topic noise query (`"quantum physics textbook repair manual"`):
  - Top-1 cosine & hybrid: `0.6900` (all top-8 `<= 0.6900`)
- Chosen default: **`RAG_MIN_SCORE=0.71`** (rejects all off-topic noise `0.6900` while comfortably passing all in-domain cosine and hybrid results).

### Test & Lint Results
- `npm test`: **PASSED** (Tests 1–9 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).

---

## Phase 4 — Quantity-Aware Ingredient Costing & Price Import/Export

### Changes
- **`data/ingredient_prices.json`**: Migrated 151 ingredient keys into 130 canonical entries with `{ canonicalName, aliases[], baseUnit: "kg"|"litre"|"piece"|"dozen"|"bunch", pricePerUnit: null, priceRs: null, asOf: null, source: "" }`. All prices remain `null`.
- **`data/unit_conversions.json`**: Added approximate density, piece-weight, and bunch-weight conversion tables (`_comment` notes values are approximate).
- **`server/rag/cost.js`**:
  - Implemented `parseQuantity()` handling fractions (`1/2`, `1 1/2`), decimals (`1.5`), weights/volumes (`500 grams`, `1 kg`, `2 tablespoons, sliced`), piece sizes (`3 medium`), and pantry staples (`To taste`, `A pinch` -> cost `0`, `isPantryStaple: true`).
  - Implemented `normalizeIngredientName()` and `findPriceEntry()` (exact -> bracket/adjective-stripped alias match -> conservative Jaccard fuzzy match; unknown ingredients recorded in `missingNames`, never guessed).
  - Updated `computeRecipeCost()` to return `estimatedCostRs`, `perServingRs`, `pricedCount`, `missingCount`, `missingNames`, `pantryStapleCount`, and `costLabel` (`"Rs 1,250"`, `"Rs 900-1,300 (partial)"`, `"estimate unavailable"`).
  - Added `scoreBudgetPreference()` for soft per-serving budget re-ranking in `server/rag/recipes.js` ONLY when prices exist (`pricedCount > 0`).
- **`server/index.js`**: Passed `servings` and propagated `perServingRs`, `pricedCount`, `missingCount`, `missingNames` on RAG recipe cards.
- **`scripts/export-price-template.js` & `scripts/import-prices.js` & `package.json`**: Added `npm run export:prices` (wrote `data/ingredient_prices.template.csv`, 130 rows with `pricePerUnit` blank) and `npm run import:prices` (validates and imports user-filled CSV without inventing prices).
- **`test_suite.mjs`**: Added `[Test 10]` covering quantity parsing, alias/bracket normalization, exact & partial costing (`500g chicken @ Rs 700/kg => Rs 350`), dozen/piece conversions, budget scoring, and CSV import validation.

### Test & Lint Results
- `npm run export:prices`: **PASSED** (130 rows written to `data/ingredient_prices.template.csv`).
- `npm run validate:data`: **PASSED** (115 recipes, all ingredients mapped).
- `npm test`: **PASSED** (Tests 1–10 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).

---

## Phase 5 — UI Transparency, Fallback Reasons, Costing & Draft Badges

### Changes
- **`src/utils/recommendations.js`**: Added `fallbackBannerMessage(reason)` mapping backend fallback reasons (`cuisine_out_of_dataset`, `hard_filter_empty`, `embed_failed`, `index_missing`, `index_model_mismatch`, `index_stale`, `low_similarity`, `no_hits`) to plain Urdu-friendly English; preserved `perServingRs`, `pricedCount`, `missingCount`, and `source` fields in `normalizeRecommendation()`.
- **`src/pages/HomePage.jsx`**:
  - Wired `retrievalFallbackReason` from `/api/recommend` into both the fallback banner (`data-testid="fallback-banner"`) and toast notification.
  - Added non-verification disclaimer when user selects `Keto / Low-Carb`, `Paleo`, or `High-Protein`.
- **`src/components/RecommendationCard.jsx`**:
  - Preserved `"Based on: <recipe name>"` on RAG cards and left Fashion and Travel card layouts unchanged.
  - Displayed per-serving PKR cost (`~Rs X / serving`), clear `estimate unavailable` / `partial (X priced · Y missing)` states, and `"AI-drafted, unverified"` badge for `source === 'ai_drafted_needs_review'`.
- **`test_suite.mjs`**: Added `[Test 11]` verifying `fallbackBannerMessage()` and Phase 5 card normalization fields.

### Test & Lint Results
- `npm test`: **PASSED** (Tests 1–11 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).
- `npm run build`: **PASSED** (Vite production bundle built in 2.11s).

---

## Phase 6 — Full Testing, Eval, Security & Browser E2E

### Changes
- **`server/index.js`**: Fixed `dotenv` path loading by importing `./rag/env.js` so `node server/index.js` loads `server/.env` reliably regardless of working directory (root vs `server/`).
- **`server/rag/recipes.js`**: Added conflicting free-text diet/allergy check (e.g. `Vegan` + `"beef"` without negation) so impossible combinations trigger `hard_filter_empty` and show the fallback banner instead of adapting unrelated dishes.
- **`data/eval/queries.json` & `scripts/eval-retrieval.js`**: Created 30-query Roman Urdu + English retrieval eval benchmark; achieved **Hit@5 = 30/30 (1.000)** and **MRR@5 = 0.983**.
- **`scripts/test-api-integration.js`**: Live API integration suite against `http://localhost:3001` (and killed-embedding server on `:3002`); all 9 checks passed with 0 `AIza` leaks.
- **`scripts/e2e-browser.mjs`**: Headless Chrome CDP E2E suite testing Recipes RAG cards (`Based on:`), expand, like/dislike/save, RefinementBox, `/saved` page, fallback banner (`Chinese & Asian`), and stopped-server error + `Retry` state; captured 7 screenshots in `docs/screenshots/`.
- **`docs/TEST_REPORT.md`**: Compiled full test report, eval metrics, known limitations, and user TODOs.

### Test & Lint Results
- `npm test`: **PASSED** (Tests 1–11 passed).
- `npm run lint`: **PASSED** (0 errors, 1 pre-existing warning in `src/pages/SavedPage.jsx:96`).
- `npm run build` + `dist/` secret scan + `git ls-files` check: **PASSED** (0 secret leaks, `.env` and `data/recipes.index.json` gitignored).
- `node scripts/eval-retrieval.js`: **PASSED** (Hit@5 = 1.000, MRR@5 = 0.983).
- `node scripts/test-api-integration.js`: **PASSED** (9/9 live checks).
- `node scripts/e2e-browser.mjs`: **PASSED** (Part 1 + Part 2, 7 screenshots in `docs/screenshots/`).






