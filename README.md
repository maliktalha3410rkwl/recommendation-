# PakRecommend — AI Personalized Lifestyle Recommendation Generator

A full-stack, production-grade lifestyle web application tailored for Pakistan. It generates personalized recommendations for **Pakistani Recipes**, **Desi & Fusion Fashion**, and **Travel Itineraries across Pakistan** using the Google Gemini API, grounded retrieval, and a personalized user preference engine.

---

## ✨ Features

- **Authentication & Security**:
  - Full Registration, Login, Logout, and Forgot/Reset Password flows.
  - Password hashing with `bcryptjs`, JWT authentication stored in HTTP-only cookies, double-submit CSRF protection, input sanitization, and sliding-window rate limiting.
- **3-Step Onboarding & Profile Management**:
  - Interactive onboarding wizard capturing dietary habits, spice tolerance, allergen hard-filters, fashion aesthetics, and travel interests.
  - Dedicated Profile & Settings page to update preferences, change passwords, or permanently delete your account.
- **Interactive Dashboard & Analytics**:
  - Responsive collapsible sidebar + top bar with light/dark mode toggle.
  - Real-time KPIs (total generated, saved favorites, top category, last activity).
  - Interactive **Chart.js** visualizations (Doughnut category distribution & 7-day activity line chart).
  - Quick Generate panel and "Recommended for You Today" showcase.
- **Grounded Recommendation Engine**:
  - **Recipes**: Deterministic SQLite scorer filters and ranks 115 authentic Pakistani dishes against diet, spice, time, and allergens before sending ONLY top-10 candidates to Gemini (`responseSchema` JSON). Includes a dynamic **Serving Scaler**, **Shopping List** exporter, and mandatory **Allergy Disclaimer**.
  - **Fashion & Travel**: Context-aware Gemini styling and Pakistan expedition planning with structured outfits, color palettes, day-by-day itineraries, and packing checklists.
  - **Feedback Loop**: Like/Dislike buttons on every card to continuously refine future scoring.
- **Favorites, History & Shopping List**:
  - Dedicated Favorites page with category filters and search.
  - Full History timeline with one-click "Regenerate".
  - Interactive Recipe Shopping List with check/uncheck and clear-completed controls.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, React Router v7, Lucide Icons, Chart.js
- **Backend**: Node.js (v22+/v24+), Express, Native `node:sqlite` (`DatabaseSync`), Zod validation, `bcryptjs`, JSON Web Tokens
- **AI / Retrieval**: Google Gemini (`@google/genai`), `gemini-embedding-001`, Grounded Top-10 Scoring & Cosine Similarity Vector Search

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    subgraph Client ["React + Vite Frontend"]
        UI["Landing / Auth / Onboarding"]
        Dash["Dashboard & Chart.js Analytics"]
        Pages["Recipes / Fashion / Travel / Favorites / History"]
        APIClient["apiClient (CSRF + Cookies)"]
    end

    subgraph Server ["Node.js / Express Backend"]
        AuthMW["Auth (JWT) + CSRF + Rate Limiter + Sanitizer"]
        Routes["API Routes (/auth, /profile, /dashboard, /recipes, /recommend)"]
        Scorer["Grounded Recipe Scorer (Top-10 Filter & Allergen Screen)"]
        Cache["In-Memory Recommendation Cache (5m TTL)"]
        LLM["Gemini API (responseSchema Structured Output)"]
        DB[("SQLite Database (node:sqlite)")]
    end

    UI --> APIClient
    Dash --> APIClient
    Pages --> APIClient
    APIClient -->|HTTPS / JSON| AuthMW
    AuthMW --> Routes
    Routes --> Cache
    Routes --> Scorer
    Scorer --> DB
    Scorer -->|Top 10 Grounded Candidates| LLM
    Routes -->|Fashion & Travel Prompts| LLM
    Routes --> DB
```

---

## 📸 Screenshots

> _Placeholder: Add screenshots of the Landing Page, Dark Mode Dashboard with Chart.js graphs, and Grounded Recipe Card with Serving Scaler here._

- `[Landing Page]` — Hero section, 3 lifestyle pillars, and how-it-works guide.
- `[Dashboard]` — Stat cards, doughnut & line charts, Quick Generate, and recent activity.
- `[Recipes]` — Grounded Pakistani dishes with interactive serving scaler and shopping list integration.

---

## 🚀 Setup & Running Locally

### 1. Prerequisites
- **Node.js v22.5+** (or v24+) for built-in `node:sqlite` support.
- A Google Gemini API Key.

### 2. Installation
Clone the repository and install dependencies for both the root frontend and backend server:

```bash
npm install
npm install --prefix server
```

### 3. Environment Variables
Copy `server/.env.example` to `server/.env` and configure your keys:

```bash
cp server/.env.example server/.env
```

Edit `server/.env`:
```env
GEMINI_API_KEY=your_google_gemini_api_key_here
JWT_SECRET=your_long_random_jwt_secret
PORT=3001
```
*(Never commit `server/.env` or expose API keys in frontend code.)*

### 4. Start the Application (Single Command)
Run both the Express backend (port `3001`) and Vite frontend (port `5173`) with a single command:

```bash
npm start
```

On first startup, the backend automatically initializes the SQLite database (`server/data/app.db`) and seeds **115 authentic Pakistani recipes**.

Open your browser at **http://localhost:5173**.

---

## 🧪 Testing & Linting

Run the automated test suite (covering auth, onboarding, scorer, CSRF, rate limiting, caching, and RAG fallbacks):
```bash
npm test
```

Run the linter (`oxlint`):
```bash
npm run lint
```

Build for production:
```bash
npm run build
```
