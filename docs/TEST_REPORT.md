# Test & Verification Report — Recipes RAG Hardening (Phases 0–6)

Branch: `rag-hardening`  
Date: 2026-11-30

---

## 1. Summary of Test Suites

| Check | Command / Script | Result | Details |
|---|---|---|---|
| Dataset Validation | `npm run validate:data` | **PASS** | 115 recipes, 0 duplicates, all times parseable, all ingredients mapped in `data/ingredient_prices.json` (130 canonical entries) |
| Dataset Enrichment | `npm run enrich:data` | **PASS** | Generated `data/recipes.enriched.json` and `docs/derived_labels_review.md` |
| Unit & In-Process Tests | `npm test` (`node test_suite.mjs`) | **PASS** | 11/11 test groups passed (constants, prompts, Zod schemas, feedback, normalizer, RAG helpers, Phase 1 502->200 fallback, Phase 2 `parseMinutes`/diet/allergens, Phase 3 retrieval/synonyms/ladder/cache/post-check, Phase 4 costing/CSV, Phase 5 UI helpers) |
| Linter | `npm run lint` (`oxlint`) | **PASS** | 0 errors (1 pre-existing warning in `src/pages/SavedPage.jsx:96` `react(set-state-in-effect)`) |
| Production Build | `npm run build` (`vite build`) | **PASS** | Built `dist/` in 1.80s (`dist/assets/index-BBFBwmtE.js` 324.29 kB) |
| Retrieval Eval (30 queries) | `node scripts/eval-retrieval.js` | **PASS** | **Hit@5 = 30/30 (1.000)**, **MRR@5 = 0.983** (target: Hit@5 >= 0.80) |
| Live API Integration | `node scripts/test-api-integration.js` | **PASS** | 9/9 live endpoint checks passed against Express server + killed-embedding server |
| Security Checks | `Select-String` on `dist/` + `git ls-files` + response scan | **PASS** | 0 matches for `AIza` or `GEMINI_API_KEY` in `dist/` or API responses; `server/.env`, `.env`, and `data/recipes.index.json` verified gitignored |
| Browser E2E (Chrome CDP) | `node scripts/e2e-browser.mjs` | **PASS** | Part 1 (RAG cards, `Based on:`, expand, like/dislike/save, refinement, `/saved` page, fallback banner) + Part 2 (server-stopped error + `Retry`); 7 screenshots saved to `docs/screenshots/` |

---

## 2. Retrieval Evaluation Results (`scripts/eval-retrieval.js`)

Evaluated over 30 queries (`data/eval/queries.json`: Roman Urdu + English with diet, allergy, regional cuisine, and cooking-time filters) against the rebuilt `data/recipes.index.json` (115 recipes, `gemini-embedding-001`, 3072 dimensions, `RAG_MIN_SCORE=0.71`, `RAG_HYBRID=true`):

- **Hit@5**: `30 / 30 = 1.000` (threshold target: `>= 0.80`)
- **MRR@5**: `0.983` (`29/30` queries matched an expected recipe at Rank 1; `q02` matched at Rank 2)
- **Tier usage**: All 30/30 queries succeeded at tier `a_all_filters` (no relaxation needed)

### `MIN_SCORE` Calibration (`scripts/inspect-scores.js`)
- Across 9 in-domain sample queries: cosine top-1 ranged `0.7171 – 0.7845`; hybrid top-1 ranged `0.7971 – 0.8945`.
- Off-topic noise query (`"quantum physics textbook repair manual"`): top-1 cosine & hybrid = `0.6900` (all top-8 `<= 0.6900`).
- Calibrated default `RAG_MIN_SCORE=0.71` cleanly rejects off-topic noise while passing all in-domain results.

---

## 3. Live API Integration Results (`scripts/test-api-integration.js`)

All 9 live checks passed against `http://localhost:3001` (and killed-embedding server on `http://localhost:3002`):
1. `GET /api/health` -> `200 { ok: true }`
2. `recipes` (Vegetarian + 20-30 min, `"aloo sabzi"`) -> `200`, RAG (`retrievalHits: 5`, `retrievalFallback: false`)
3. `recipes` (Halal + 40-50 min + Roman Urdu `"ghar mein chicken, chawal, dahi hai, 4 log, spicy kuch banao"`) -> `200`, RAG (`retrievalHits: 8`, `retrievalFallback: false`)
4. `recipes` (Vegetarian + `Nut-Free`, `"kheer or sweet dessert"`) -> `200`, RAG (`retrievalHits: 3`), post-verified 0 nut ingredients
5. `recipes` (Vegan + Under 15 min + `"beef"`) -> `200`, `retrievalFallback: true`, `retrievalFallbackReason: "hard_filter_empty"` (100% Vegan output)
6. `recipes` (`cuisine: "Chinese & Asian"`) -> `200`, `retrievalFallback: true`, `retrievalFallbackReason: "cuisine_out_of_dataset"`
7. `fashion` -> `200`, 3 recommendations (`retrievalFallback: false`)
8. `travel` -> `200`, 3 recommendations (`retrievalFallback: false`)
9. Invalid payloads (`invalid_cat`, array `preferences`) -> `400` JSON errors
10. Killed embedding (`GEMINI_EMBED_MODEL=bad-embed-model-999` on port 3002) -> `200` with `retrievalFallback: true`, `retrievalFallbackReason: "index_model_mismatch"` (no 502 crash)

---

## 4. Browser E2E Screenshots (`docs/screenshots/`)

- `docs/screenshots/01_home_initial.png` — Initial Recipes form
- `docs/screenshots/02_recipes_rag_cards.png` — 3 RAG recipe cards showing `Based on:`, `AI-drafted, unverified` badge, `estimate unavailable`, Like/Dislike/Save, and RefinementBox
- `docs/screenshots/03_card_expanded.png` — Expanded recipe card showing Ingredients and numbered Steps
- `docs/screenshots/04_after_refinement.png` — Updated cards after RefinementBox submission
- `docs/screenshots/05_saved_page.png` — Saved item rendered on `/saved`
- `docs/screenshots/06_fallback_banner.png` — Fallback banner & toast for `Chinese & Asian` (`Cuisine not in our Pakistani recipe dataset yet — AI generated these fresh ideas for you.`)
- `docs/screenshots/07_error_retry.png` — Error banner with `Retry` button when backend server is stopped

---

## 5. Known Limitations

1. **Ingredient prices are all `null`**: Until you fill `data/ingredient_prices.template.csv` and run `npm run import:prices`, recipe cards show `estimate unavailable` and budget preference re-ranking is inactive.
2. **Approximate unit conversions**: `data/unit_conversions.json` uses approximate Pakistani home-cooking cup/tbsp densities and produce weights (e.g. medium onion ~150g).
3. **Drafted recipes & derived labels**: Recipes #52–#115 carry `"source": "ai_drafted_needs_review"` and display an `"AI-drafted, unverified"` badge until reviewed; `Keto / Low-Carb`, `Paleo`, and `High-Protein` remain unverified soft culinary preferences (no macro nutrition dataset).
4. **Fashion & Travel RAG**: Still use the plain-LLM flow (deferred to Phase 7 pending your approval).
5. **Pre-existing lint warning**: `src/pages/SavedPage.jsx:96` has 1 pre-existing `react(set-state-in-effect)` warning (left untouched).

---

## 6. Remaining TODO for You ("What I Must Do")

1. **Review the 64 new drafted recipes** (`source: "ai_drafted_needs_review"` in `data/pakistani_recipes.json`, rows #52–#115) and remove `"source": "ai_drafted_needs_review"` (or adjust ingredients/steps) once verified.
2. **Review derived labels** in `docs/derived_labels_review.md` and `data/recipes.enriched.json` (diet, conservative allergens, region, spiceLevel, difficulty, mainProtein).
3. **Fill real PKR prices** in `data/ingredient_prices.template.csv` (`pricePerUnit` column) and import with:
   ```bash
   npm run import:prices
   ```
4. **Rebuild the index** if you edit any recipes in `data/pakistani_recipes.json`:
   ```bash
   npm run validate:data
   npm run build:index
   ```
5. **Reply `"approved"`** when ready for **Phase 7** (Fashion & Travel structured datasets + `docs/FASHION_TRAVEL_PLAN.md`).
