# Krikbuzz Live — Production Deployment Guide

## Architecture
- **Frontend (Static SPA):** Vercel (root directory `.`, build `npm run build`, output `dist/`)
- **Backend (Express + Native `ws`):** Render / Railway / Fly.io (root directory `server/`, persistent WebSocket support required)
- **Database:** MongoDB Atlas (M0+ replica set)
- **AI:** Groq LLM API (`openai/gpt-oss-20b` default, strictly backend-only via `GROQ_API_KEY`)

---

## 1. Backend Deployment (Render / Railway)
1. Create a new **Web Service** connected to `nautiyalabhinav79/krikbuzz` (branch `dev` or approved `main`).
2. Configure:
   - **Root Directory:** `server`
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - *Why `--include=dev` is required:* With `NODE_ENV=production` set in Render's environment, plain `npm install` omits `devDependencies` (including `typescript` and `@types/cors`, `@types/express`, `@types/jsonwebtoken`, `@types/bcrypt`, and `@types/ws`), causing `TS7016` declaration errors during `npm run build`.
   - *Optional build optimization:* Add `MONGOMS_DISABLE_POSTINSTALL=1` to skip downloading the `mongodb-memory-server` test binary on Render.
3. Set these **environment variables** in the host dashboard (never commit `.env`):
   - `NODE_ENV=production`
   - `PORT=4000` (or host-assigned port)
   - `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/krikbuzz?retryWrites=true&w=majority`
   - `JWT_SECRET=<random 64-char hex string>`
   - `JWT_EXPIRES_IN=1h`
   - `BCRYPT_ROUNDS=12`
   - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
   - `SIMULATOR_INTERVAL_MS=2500`
   - `SIMULATOR_AUTO_START=true`
   - `GROQ_API_KEY=<your Groq API key from console.groq.com>`
   - `GROQ_MODEL=openai/gpt-oss-20b`
   - `GROQ_MAX_RPM=10`
   - `GROQ_COMMENTARY_INTERVAL_BALLS=12`
   - `GROQ_COMMENTARY_BATCH_SIZE=4`
   - `GROQ_COMMENTARY_BATCH_FLUSH_MS=10000`
   - `GROQ_ASK_RATE_LIMIT_MAX=6`
   - `GROQ_QUOTA_COOLDOWN_MS=60000`
4. Verify after deploy:
   - `GET https://<backend-host>/api/health` returns `200` with `database: "connected"`, `aiProvider: "groq"`, and `ai: "configured"`.
   - `GET https://<backend-host>/api/matches` includes slug `demo`.
   - `wss://<backend-host>/ws?matchId=demo&since=0` upgrades successfully and sends `connected` + `replay_complete`.

*(Optional seed command against Atlas from local machine after setting `server/.env`: `npm --prefix server run seed:matches` and `npm --prefix server run seed:admin`.)*

---

## 2. Frontend Deployment (Vercel)
1. Import `nautiyalabhinav79/krikbuzz` in Vercel.
2. Configure:
   - **Framework Preset:** Vite
   - **Root Directory:** `.`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Set environment variables in Vercel:
   - `VITE_API_BASE_URL=https://<backend-host>`
   - `VITE_WS_BASE_URL=wss://<backend-host>`
4. **Security check:** Never add `GROQ_API_KEY`, `GEMINI_API_KEY`, `JWT_SECRET`, or `MONGODB_URI` to Vercel.
5. [vercel.json](./vercel.json) provides SPA fallback routing so direct loads on `/match-centre`, `/predictions`, `/leaderboard`, `/chat`, `/ask-ai`, and `/admin` return `index.html`.

---

## 3. CORS & HTTPS/WSS Verification
- Set backend `CORS_ORIGINS` to the exact Vercel production URL (no trailing slash).
- Confirm frontend uses `https://` for REST and `wss://` for WebSockets (mixed `http`/`ws` content is blocked by browsers on HTTPS pages).
- Test from a second device/network (phone on mobile data) before submission.

---

## 4. Controlled MongoDB Atlas Index Migration (`demoCycle` & `pointsApplied`)
Do **not** run destructive `syncIndexes()` automatically during application startup. Run these steps manually once in `mongosh` against your Atlas database **only after inspecting existing index names first**:

1. **Backfill existing documents** so `demoCycle` exists before creating new unique indexes:
   ```js
   db.balls.updateMany({ demoCycle: { $exists: false } }, { $set: { demoCycle: 1 } });
   db.predictions.updateMany({ demoCycle: { $exists: false } }, { $set: { demoCycle: 1 } });
   ```
2. **Inspect existing index names before dropping anything (read-only):**
   ```js
   db.balls.getIndexes();
   db.predictions.getIndexes();
   ```
3. **Create the new indexes alongside existing ones (non-destructive):**
   ```js
   db.balls.createIndex(
     { matchId: 1, demoCycle: 1, innings: 1, overNumber: 1, seq: 1 },
     { name: "matchId_1_demoCycle_1_innings_1_overNumber_1_seq_1" }
   );
   db.predictions.createIndex(
     { userId: 1, matchId: 1, demoCycle: 1, innings: 1, over: 1 },
     { unique: true, name: "userId_1_matchId_1_demoCycle_1_innings_1_over_1" }
   );
   db.predictions.createIndex(
     { matchId: 1, demoCycle: 1, innings: 1, over: 1, status: 1 },
     { name: "matchId_1_demoCycle_1_innings_1_over_1_status_1" }
   );
   db.predictions.createIndex(
     { status: 1, pointsApplied: 1 },
     { name: "status_1_pointsApplied_1" }
   );
   ```
4. **Verify** the new indexes exist and confirm the deployed app passes health and prediction checks.
5. **Drop obsolete indexes explicitly using the exact names observed in step 2** (never guess or drop blindly):
   ```js
   // Verify these exact names match db.balls.getIndexes() / db.predictions.getIndexes() first:
   db.predictions.dropIndex("<exact-old-unique-userId-matchId-innings-over-index-name>");
   db.predictions.dropIndex("<exact-old-matchId-innings-over-status-index-name>");
   db.balls.dropIndex("<exact-old-matchId-innings-overNumber-seq-index-name>");
   ```
