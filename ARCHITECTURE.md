# Krikbuzz Live — Architecture

## 1. System Overview

```mermaid
flowchart LR
  subgraph Client["Frontend (Vercel — Static SPA)"]
    UI["React 19 + TypeScript + Vite\n7 Screens + PWA Shell"]
    Cache["localStorage Match Snapshot\n+ Service Worker (sw.js)"]
    UI <--> Cache
  end

  subgraph Server["Backend (Render — Node.js / Express)"]
    REST["Express REST API\n(Auth, Matches, Predictions, Chat, Ask)"]
    WSHub["Native WebSocket Hub\n(/ws?matchId=:id&since=:seq)"]
    Sim["Always-Live Simulator\n(demo match, ~2.5s cadence)"]
    AI["Groq AI Layer\n(Global 10 RPM Limiter + Batcher)"]
    REST --> AI
    Sim --> REST
  end

  subgraph Data["Persistence & External Services"]
    Mongo[("MongoDB Atlas\n3-Node Replica Set")]
    Groq["Groq LLM API\n(openai/gpt-oss-20b)"]
  end

  UI -->|HTTPS + Bearer JWT| REST
  UI <-->|WSS| WSHub
  REST --> Mongo
  WSHub --> Mongo
  Sim --> Mongo
  Sim --> WSHub
  AI -->|Backend-only API Key| Groq
```

---

## 2. Data Model

All collections live in MongoDB (Mongoose schemas in `server/src/models/`):

```mermaid
erDiagram
  USER ||--o{ PREDICTION : submits
  USER ||--o{ CHAT_MESSAGE : posts
  MATCH ||--o{ BALL : contains
  MATCH ||--o{ PREDICTION : scopes
  MATCH ||--o{ CHAT_MESSAGE : hosts
  MATCH ||--o{ COMMENTARY : tracks
  BALL ||--|| COMMENTARY : describes

  USER {
    ObjectId _id
    string email UK
    string name
    string passwordHash
    string role "fan | admin"
    number points
    object stats "total, exact, adjacent, accuracyPct"
    ObjectId[] appliedPredictionIds "hidden idempotency ledger"
    boolean isBanned
    Date mutedUntil
  }

  MATCH {
    ObjectId _id
    string slug UK "e.g. demo"
    string status
    number currentInnings "1 | 2"
    number lastSeq "monotonic counter"
    number demoCycle "increments on demo reset"
    object innings1 "score, wickets, legalBalls, batters, bowlers"
    object innings2 "score, wickets, legalBalls, batters, bowlers"
    object winProbability "team1 + team2 = 100"
    object inningsSummaries "G2 3-highlight arrays"
  }

  BALL {
    ObjectId _id
    ObjectId matchId FK
    number demoCycle
    number seq "unique per matchId"
    number innings "1 | 2"
    number over "0-indexed"
    number overNumber "1-indexed"
    number ball "1..6"
    number legalBallCountAfter
    number runs
    object extras "none | wide | no_ball | bye | leg_bye"
    number totalRuns
    boolean isLegalDelivery
    object wicket
    string commentary
    string commentarySource "template | groq | gemini"
    string idempotencyKey "partial unique per matchId"
  }

  COMMENTARY {
    ObjectId _id
    ObjectId ballId UK
    ObjectId matchId FK
    number seq
    string text
    string source "template | groq | gemini"
    string status "pending | queued | processing | completed | fallback | skipped | failed"
    number attempts
  }

  PREDICTION {
    ObjectId _id
    ObjectId userId FK
    ObjectId matchId FK
    number demoCycle
    number innings "1 | 2"
    number over "1-indexed"
    string bucket "0-5 | 6-10 | 11+"
    string status "submitted | settled | void"
    boolean pointsApplied
    number actualRuns
    string resultType "exact | adjacent | incorrect"
    number pointsEarned "10 | 3 | 0"
  }

  CHAT_MESSAGE {
    ObjectId _id
    ObjectId matchId FK
    ObjectId userId FK
    string text
    string type "user | broadcast | ai"
    string moderationStatus "visible | blocked | deleted"
    string moderationReason
  }
```

### Key Indexes
- `Ball`: unique `{ matchId: 1, seq: 1 }`; partial unique `{ matchId: 1, idempotencyKey: 1 }` (`$type: 'string'`); query index `{ matchId: 1, demoCycle: 1, innings: 1, overNumber: 1, seq: 1 }`.
- `Prediction`: unique `{ userId: 1, matchId: 1, demoCycle: 1, innings: 1, over: 1 }`; settlement index `{ matchId: 1, demoCycle: 1, innings: 1, over: 1, status: 1 }`; recovery index `{ status: 1, pointsApplied: 1 }`.
- `Commentary`: unique `{ ballId: 1 }`; feed index `{ matchId: 1, seq: -1 }`.
- `User`: unique `{ email: 1 }`; leaderboard index `{ points: -1, 'stats.accuracyPct': -1 }`.

*(See [DEPLOYMENT.md](./DEPLOYMENT.md) §4 for the controlled manual Atlas index migration procedure — destructive `syncIndexes()` is never run at startup.)*

---

## 3. Core Flows & Correctness Guarantees

### 3.1 Delivery Persistence & Sequence Ordering
1. `recordDelivery()` validates idempotency (`idempotencyKey`) first.
2. Integer `legalBalls` is the single source of truth for overs (`overs`, `oversDisplay`), run rates, and over transitions. Wides and no-balls never increment `legalBalls`.
3. On MongoDB Atlas (replica set), `Match.findOneAndUpdate({ $inc: { lastSeq: 1 }, ... })` and `Ball.create(...)` execute inside **one ACID transaction**, preventing sequence gaps or desynced scorecards.
4. On standalone MongoDB (local dev/tests), a compare-and-swap rollback guarded by `{ _id, lastSeq }` prevents overwriting newer concurrent match state.
5. The persisted delivery is broadcast over WebSocket **only after** database persistence succeeds.

### 3.2 Complete Reconnect Replay (`/ws?matchId=:id&since=:seq`)
1. When a client connects with `since`, it is registered in `replaying: true` mode **before** querying MongoDB.
2. Any live `ball` or `commentary` events broadcast while replaying are buffered in `liveBuffer` / `commentaryBuffer`.
3. Missed persisted balls are streamed in ascending `.lean()` batches of `250` (`seq > cursorSeq`) with zero truncation — keeping memory bounded even for large catch-ups.
4. If `liveBuffer` hits its cap (`1000`) during a storm, `liveBufferOverflowed` triggers an extra DB catch-up pass before finishing replay.
5. In one synchronous tick, buffered live balls are sorted, deduplicated (`seq > highestSeqSent`), and sent; buffered commentary updates are flushed strictly **after** their matching ball frames; `replaying` becomes `false`; and `replay_complete` is sent strictly last.

### 3.3 Prediction Locking & Atomic Settlement
- Both `recordDelivery()` and `submitPrediction()` share `withMatchLock(matchId)` in-process and **write to the same `Match` document inside MongoDB transactions** on replica sets (eliminating WiredTiger write skew across instances).
- Over `N` locks the instant **any** delivery (including wides and no-balls) exists for Over `N`, or `legalBalls > (N - 1) * 6`.
- Settlement awards `10` (exact), `3` (adjacent), or `0` (incorrect) using a single atomic MongoDB aggregation-pipeline update on `User` that increments `points`, counters, and computes `accuracyPct` in one write, guarded by a hidden `appliedPredictionIds` ledger for standalone crash recovery.

### 3.4 Asynchronous, Rate-Limited AI (Groq)
- **Zero live-feed blocking:** Every delivery emits an immediate provisional `Template` line. High-priority deliveries (`wicket`, `four`, `six`, milestones, innings/match end) trigger immediate single-ball async Groq calls; ordinary deliveries are micro-batched (`4` balls/call, `10s` flush timer) and broadcast back with their original `seq`.
- **Global protection:** Shared 10 RPM sliding-window limiter (`GROQ_MAX_RPM`), retry cooldown re-checks before every wait and attempt, separate RPM slot reservation per retry, in-flight request deduplication, `429` `Retry-After` backoff, strict quota-exhaustion detection with circuit-breaker cooldown, API-key redaction in logs/errors, and strict JSON response validation.
- **Hallucination control:** `Ask the Match` pre-filters unsupported questions (weather, ball speeds, career stats, future guarantees) before calling Groq, supplies only stored match JSON and recent balls, and refuses cleanly when data is unavailable.

---

## 4. Key Trade-Offs & Scaling Path

| Decision | Trade-Off Chosen | Why |
| --- | --- | --- |
| Native `ws` over Socket.IO | Slightly more custom reconnect/room code | Matches the exact required `/ws?matchId=:id&since=:seq` contract with smaller overhead and predictable frame ordering. |
| Micro-batched async Groq commentary | Ordinary balls show `Template` briefly before upgrading to `Groq AI` | Satisfies every-ball AI commentary inside free-tier RPM budgets without ever delaying ball persistence or WebSocket delivery. |
| Local regex + Groq moderation (fail-open on LLM outage) | Subtle non-regex abuse could pass during a Groq outage | Keeps fan chat alive during LLM outages while blocking obvious profanity/slurs/threats/spam deterministically with `HTTP 422`. |
| In-memory WS rooms, rate limits, and RPM limiter | Single-instance backend state | Zero extra infrastructure cost on Render free tier. |

### What Breaks First at 100,000 Concurrent Fans (Next Steps)
1. **Single-node WebSocket fan-out & memory:** One Render instance cannot hold 100k open sockets or serialize JSON broadcasts fast enough in one event loop.
2. **In-memory state:** Room lists, `express-rate-limit`, chat `5/10s` limiter, `withMatchLock`, and Groq RPM limiter do not share state across horizontal replicas.
3. **Cold MongoDB replays:** Many simultaneous fans reconnecting at `since=0` would hit Atlas read throughput.

**Production scale-out path:** Place multiple stateless WS/API nodes behind a load balancer connected via **Redis pub/sub** (G1), move rate limits and locks to Redis, serve cached ball replay pages via CDN/Redis, keep Atlas as the authoritative write store, and add a dedicated non-blocking background worker queue for AI commentary and innings summaries.
