# Krikbuzz Live

An AI-powered real-time cricket match centre built with React, TypeScript, Node.js, Express, MongoDB Atlas, native WebSockets (`ws`), and Groq LLM (`openai/gpt-oss-20b`).

---

## Key Features

### Core Requirements (M1–M7)
- **M1 — Authentication & Server-Enforced Roles:** Email/password signup and login with `bcrypt` hashing and `HS256` JWTs. Public signup always creates `fan` accounts; `requireAuth` re-reads the user's role and ban status from MongoDB on every request. Admin-only endpoints reject `fan` tokens on the server.
- **M2 — Live Ball-by-Ball Feed & Scorecard:** Immutable `Ball` documents with strictly monotonic `seq` numbers, integer `legalBalls` as the source of truth for overs and run rates, full extras handling (`wide`, `no_ball`, `bye`, `leg_bye`), wickets, partnerships, fall of wickets, and an always-live `demo` match simulator (`2.5s` default interval, looping continuously across `demoCycle`s).
- **M3 — Real-Time Fan-Out & Complete Reconnect Replay:** Native WebSocket server at `/ws?matchId=<id>&since=<seq>` with room isolation, presence counts, and **paginated full replay** (`250` deliveries per `.lean()` batch) while buffering concurrent live `ball` and `commentary` events so reconnecting clients receive every missed ball in ascending order before transitioning to live events.
- **M4 — Over Predictions & Live Leaderboard:** Pre-over run-bucket predictions (`0-5`, `6-10`, `11+`), locked automatically once any legal or illegal delivery (`wide`/`no_ball`) starts the over, one prediction per user per `matchId`/`demoCycle`/`innings`/`over`, exact-once settlement (`10` exact / `3` adjacent / `0` otherwise), atomic `accuracyPct` aggregation, and deterministic match/global leaderboards.
- **M5 — Moderated Real-Time Fan Chat:** Match-scoped live chat rooms with sliding-window rate limiting (`5` messages / `10` seconds per user, `HTTP 429`), mute/ban enforcement (`HTTP 403`), pre-broadcast local regex + Groq JSON moderation returning `HTTP 422` for abusive content, and admin broadcast/delete controls.
- **M6 — Grounded AI Features (Groq):**
  - **Every-Ball Commentary (Async, Non-Blocking):** Every delivery immediately persists and broadcasts a provisional `Template` commentary line (`0ms` added latency). Wickets, boundaries, milestones, and innings/match ends fire immediate high-priority Groq calls; ordinary deliveries are micro-batched (`4` balls/call by default) and broadcast back with their original `seq` and a `Groq AI` badge. Falls back cleanly to clearly labeled `Template` commentary when Groq is unavailable or quota-limited.
  - **Ask the Match:** Grounded strictly in stored MongoDB match data and recent deliveries. Refuses unsupported queries (weather, ball speed, career stats, future guarantees) before calling the LLM, caches repeated questions per `(matchSlug, lastSeq, question)`, and falls back deterministically during outages.
- **M7 — Responsive UI & Accessibility:** Mobile-first bottom navigation bar (desktop vertical rail preserved), responsive tables and layouts across all seven screens, `:focus-visible` outlines, skip-to-content link, `aria-live="polite"` score announcer, `AuthModal` focus trap and `Escape` handling, semantic form labels, loading skeletons, empty states, and retryable error banners.

### Good-to-Have & Bonus Features
- **G2 — AI Innings Summary:** Generates and persists `3` grounded highlight bullets when an innings completes (with deterministic fallback), broadcast over WebSocket and displayed in Match Centre.
- **Voice "Ask the Match":** Browser Web Speech API microphone input and `speechSynthesis` read-aloud playback.
- **Live Wicket Push Alerts:** Opt-in browser `Notification` API toggle in the top navigation bar for live (non-replay) wickets.
- **PWA Offline Scorecard:** Web app manifest, service worker app-shell caching (bypasses `/api` and `/ws`), and `localStorage` match snapshot caching.

---

## Architecture

```mermaid
flowchart LR
  Client["React + Vite SPA\n(Vercel)"] -->|REST HTTPS| API["Express API\n(Render)"]
  Client <-->|WSS /ws?matchId&since| WS["Native ws Hub\n(Render)"]
  API --> DB[("MongoDB Atlas\nReplica Set")]
  WS --> DB
  API --> Sim["Always-Live Simulator\n(demo match)"]
  Sim --> DB
  Sim --> WS
  API -->|Backend-only, 10 RPM limiter| Groq["Groq LLM API\n(openai/gpt-oss-20b)"]
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, Recharts, Lucide React |
| Backend | Node.js (>=20), Express 4, TypeScript 5.8, Mongoose 9, Zod 4, Helmet, `express-rate-limit` |
| Auth | `bcrypt` password hashing + `jsonwebtoken` (`HS256`) |
| Realtime | Native WebSocket (`ws`) |
| Database | MongoDB Atlas (replica set transactions on `Match` + `Ball` and `Prediction` + `User`) |
| AI | Groq Chat Completions API (`openai/gpt-oss-20b` default, backend-only) |
| Hosting | Vercel (frontend) + Render (backend) + MongoDB Atlas |

---

## Repository Structure

```text
krikbuzz/
├── public/                 # PWA manifest, icon, and service worker (sw.js)
├── src/
│   ├── components/         # Sidebar, TopNav, RightMatchPanel, AuthModal
│   ├── context/            # AppContext (REST sync, WS replay, alerts, offline cache)
│   ├── pages/              # Dashboard, MatchCentre, Predictions, Leaderboard,
│   │                       # FanChat, AskTheMatch, AdminDashboard
│   └── services/           # Typed API client and WS URL builder
├── server/
│   ├── src/
│   │   ├── ai/             # groqClient, commentary (micro-batched), askMatch,
│   │   │                   # moderation, inningsSummary (+ unused legacy geminiClient)
│   │   ├── config/         # env validation (Zod) + db connection/lock/tx helpers
│   │   ├── controllers/    # health, auth, match controllers
│   │   ├── middleware/     # auth, role, validate, sanitize, rateLimit, error
│   │   ├── models/         # User, Match, Ball, Prediction, ChatMessage, Commentary
│   │   ├── routes/         # Express routes (/api/*)
│   │   ├── scripts/        # seedMatches.ts, seedAdmin.ts
│   │   ├── services/       # auth, scoring, cricketMath, simulator, prediction,
│   │   │                   # leaderboard, chat, match, matchLookup
│   │   ├── utils/          # appError, asyncHandler, logger (secret redaction)
│   │   ├── validators/     # Zod request schemas
│   │   └── ws/             # Native WebSocket server with paginated replay
│   ├── tests/              # phase3.test.ts, phases4to7.test.ts, groq.test.ts
│   └── API.md              # Detailed endpoint reference
├── DEPLOYMENT.md           # Render, Vercel, CORS, and Atlas index migration guide
└── vercel.json             # SPA fallback routing
```

---

## Frontend Routes

| Route | Screen |
| --- | --- |
| `/` | Dashboard (hero match, KPIs, runs-per-over chart, demo standings, match switcher) |
| `/match-centre` | Match Centre (live scorecard, bowling, FOW, partnerships, G2 summary, ball-by-ball feed) |
| `/predictions` | Predictions (over-by-over `0-5`/`6-10`/`11+` challenge, lock status, history) |
| `/leaderboard` | Leaderboard (global & per-match rankings, timeframe & sort filters, pagination) |
| `/chat` | Fan Chat (real-time moderated room + live WebSocket presence count) |
| `/ask-ai` | Ask the Match (grounded Q&A + voice input & speech readback) |
| `/admin` | Admin Panel (admin-only simulator controls, scoring buttons, broadcasts) |

---

## API & WebSocket Contract

| Method / Protocol | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns `{ status: "ok", services: { database, ai, aiProvider, aiModel, ... } }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → always creates `fan` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/auth/me` | Bearer | Current user profile & stats |
| `GET` | `/api/matches` | Public | List matches with derived overs/run rates |
| `GET` | `/api/matches/:id` | Public | Match details + `simulatorRunning` |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Paginated replay of missed balls (`replay: true`) before live `ball` events (`replay: false`), strictly ordered by `seq` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | User's predictions + `nextOpenOver` |
| `GET` | `/api/matches/:id/leaderboard` | Public | Deterministic match rankings |
| `GET` | `/api/leaderboard` | Public | Global rankings (`weekly` / `monthly` / `alltime`) |
| `GET` | `/api/matches/:id/chat` | Public | Visible match chat messages |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }` — `5/10s` limit (`429`), moderation block (`422`) |
| `POST` | `/api/matches/:id/ask` | Public (IP-limited) | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST` | `/api/matches/:id/simulate` | Admin only | Start/stop/step/reset/status simulator |
| `POST` | `/api/matches/:id/broadcast` | Admin only | Official broadcast message to match chat |
| `DELETE` | `/api/chat/:messageId` | Admin only | Soft-delete a chat message |
| `PATCH` | `/api/admin/users/:id/moderation` | Admin only | Ban or mute a user |

Full payload examples are in [server/API.md](./server/API.md).

---

## Local Development Setup

### Prerequisites
- Node.js `>= 20` and `npm`
- MongoDB Atlas cluster (or local MongoDB)
- Free Groq API key from [console.groq.com/keys](https://console.groq.com/keys) *(optional — app runs in grounded fallback mode without it)*

### 1. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 2. Configure Environment Variables
- **Backend:** Copy `server/.env.example` → `server/.env` and fill in `MONGODB_URI`, `JWT_SECRET` (32+ chars), `CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000`, and optionally `GROQ_API_KEY` + `GROQ_MODEL=openai/gpt-oss-20b`.
- **Frontend:** Copy `.env.example` → `.env` only if pointing to a remote backend; leave empty locally to use the Vite proxy.
- **Security:** Never commit `.env` files and never place `GROQ_API_KEY`, `JWT_SECRET`, or `MONGODB_URI` in `VITE_*` variables.

### 3. Seed Database (First Time Only)
```bash
npm --prefix server run seed:matches
npm --prefix server run seed:admin
```

### 4. Start Frontend & Backend
```bash
# Terminal 1 — Backend (http://localhost:4000, WS /ws)
npm --prefix server run dev

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev
```

---

## Verification & Automated Tests

```bash
npm run lint                       # Root TypeScript check
npm run build                      # Frontend production build (Vite)
npm --prefix server run typecheck  # Backend strict TypeScript check
npm --prefix server run build      # Backend production build (tsc)
npm --prefix server test           # 59 automated tests (phase3, phases4to7, groq)
```

Latest verified local run results (standalone `mongodb-memory-server` + mocked Groq `fetch`):
- `npm run lint`, `npm run build`, `npm --prefix server run typecheck`, `npm --prefix server run build`: exit `0`
- `npm --prefix server test`: **59/59 passed, 0 failed** (`12` suites)
- Local 50-client WebSocket fan-out test: `delivered=50/50 | min=46.1ms | p50=46.3ms | p95=46.3ms | max=46.4ms`
- Paginated WebSocket replay test: `600` missed balls across `3` batches + concurrent live balls & commentary updates + mid-replay disconnect cleanup

> **Note:** Live Groq API calls, MongoDB Atlas replica-set ACID transactions, public Render `wss://` 50-client latency, and live browser QA must be verified against your deployed environment after configuring secrets and running the manual Atlas index migration in [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## Evaluator Walkthrough Notes

- **How a reconnecting fan gets missed balls:** Clients track the highest processed `seq` and reconnect to `/ws?matchId=demo&since=<lastSeq>`. The server registers the socket in `replaying` mode *before* querying MongoDB, streams every missed ball in ascending `250`-ball `.lean()` batches while buffering concurrent live `ball` and `commentary` frames, flushes buffered frames synchronously (deduplicating any `seq <= highestSeqSent`), and emits `replay_complete` strictly last.
- **How AI hallucination is prevented:** `Ask the Match` pre-filters unsupported topics (weather, ball speeds, career stats, predictions/guarantees) before calling Groq, passes only stored MongoDB match JSON and recent balls into the prompt, and instructs the model to reply with `"I cannot verify that from available match data."` when data is missing. Commentary prompts are strictly grounded in each persisted delivery and labeled honestly (`Groq AI` vs provisional `Template`).
- **What breaks first at 100,000 fans:** A single Node.js instance's in-memory WebSocket fan-out, RAM/socket descriptors, and in-memory rate-limit/lock maps. Horizontal scaling requires stateless API/WS nodes behind a load balancer connected via **Redis pub/sub** (G1) and distributed rate-limit/lock state, plus read-replicas/CDN caching for scorecard snapshots.

---

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for complete Render, Vercel, CORS, HTTPS/WSS, and controlled MongoDB Atlas index migration instructions, and [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, data model, and trade-offs.

---

## Test Logins (Safe Evaluator Access)

- **Fan account:** Create a new account directly via **Sign Up** in the app UI (or `POST /api/auth/signup` with `{ "name": "Demo Fan", "email": "...", "password": "..." }`). All public signups are enforced as `fan` on the server.
- **Admin account:** Admin privileges are strictly server-provisioned via `server/src/scripts/seedAdmin.ts` using environment variables (`ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`). For security, real admin credentials are never committed to this public repository — evaluators testing admin-only endpoints (`POST /api/matches/:id/simulate`, broadcasts, moderation) can either request a demo admin login from the project owner or provision one locally via `npm --prefix server run seed:admin`.

---

## Feature Status Matrix

| Requirement | Status | Notes |
| --- | --- | --- |
| **M1** Auth & server-enforced roles | Implemented & tested locally | Bcrypt + HS256 JWT, DB-authoritative RBAC, dummy bcrypt timing guard. |
| **M2** Live ball feed & scorecard | Implemented & tested locally | Monotonic `seq`, integer `legalBalls`, extras, always-live `demo` simulator, `demoCycle` isolation. |
| **M3** Realtime WS & full reconnect replay | Implemented & tested locally | Native `ws`, paginated `.lean()` replay (600-ball test passing), local 50-client test (`max 46.4ms`). Public Render `wss://` 50-client test pending post-deploy. |
| **M4** Predictions & leaderboard | Implemented & tested locally | Legal + illegal ball locking, `10/3/0` scoring, atomic `accuracyPct`, `appliedPredictionIds` recovery ledger. Live Atlas replica-set tx verification pending. |
| **M5** Moderated realtime fan chat | Implemented & tested locally | `5/10s` rate limit (`429`), local regex + Groq moderation (`422`), live WS presence count. Live Groq verification pending `GROQ_API_KEY`. |
| **M6** Grounded AI commentary & Ask the Match | Implemented & tested (mocked Groq) | Immediate `Template` line + micro-batched `Groq AI` upgrade, global 10 RPM limiter, cooldown circuit breaker, strict refusal. Live Groq verification pending `GROQ_API_KEY`. |
| **M7** Responsive UI & accessibility | Implemented & build-verified | Mobile bottom nav, `:focus-visible`, skip link, `AuthModal` focus trap, `aria-live`, form labels, loading/empty/error states. Live device/browser QA pending. |
| **G1** Redis pub/sub multi-instance WS | Not implemented | Documented as the primary next step in [ARCHITECTURE.md](./ARCHITECTURE.md). |
| **G2** AI innings summary (3 highlights) | Implemented & tested (mocked Groq) | Persisted on `Match.inningsSummaries`, broadcast via WS `innings_summary`, rendered in Match Centre. |
| **Bonus** Voice Ask, Wicket Alerts, PWA | Implemented & build-verified | Web Speech API mic + read-aloud, opt-in `Notification` API, `manifest.webmanifest` + `sw.js` + `localStorage` snapshot. |

---

## AI Usage Log

This project was developed with AI engineering assistance (Antigravity / Gemini coding agent) under the developer's direction and review:

- **AI-assisted work:** Repository audits, backend architecture scaffolding (Express/Mongoose models, JWT/bcrypt auth, scoring math, native `ws` paginated replay, micro-batched Groq client, prediction concurrency hardening), responsive/accessibility refinements across the React screens, automated test suites (`phase3.test.ts`, `phases4to7.test.ts`, `groq.test.ts`), and technical documentation (`README.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`).
- **Developer (manual) work:** Problem statement analysis and design decisions (native `ws`, `npm`, MongoDB Atlas, switching primary LLM to Groq `openai/gpt-oss-20b`), approving every milestone and code review step, creating and managing MongoDB Atlas / Render / Vercel / Groq accounts and secret environment variables, reviewing commits/merges, and running final live deployment verification.

