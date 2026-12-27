# Krikbuzz Live Backend API Documentation (Phases 3–7)

Base URL (local default): `http://localhost:4000`  
WebSocket URL (local default): `ws://localhost:4000/ws?matchId=:id&since=:seq`

Error envelope across all endpoints:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error",
    "details": []
  }
}
```

## REST Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Liveness/readiness (`database`, `websocket`, `gemini`, `demoSimulator`) |
| `POST` | `/api/auth/signup` | Public | Create `fan` account (`role` self-assignment rejected with `400`). Returns `201 { token, user }` |
| `POST` | `/api/auth/login` | Public | Authenticate user with `bcrypt`. Returns `200 { token, user }` |
| `GET` | `/api/auth/me` | Auth | Returns current authenticated `user` DTO |
| `GET` | `/api/matches` | Public | List matches (optional `?status=&format=`). Includes always-live `demo` match |
| `GET` | `/api/matches/:id` | Public | Single match detail by `slug` (`demo`, `match-1`) or `ObjectId` |
| `GET` | `/api/matches/:id/balls?since=:seq&limit=:n` | Public | Return persisted deliveries with `seq > since` in ascending order |
| `POST` | `/api/matches/:id/simulate` | Admin | Body `{ action: 'start' \| 'stop' \| 'step' \| 'reset' \| 'status', ... }`. Admin-only RBAC enforced on server |
| `POST` | `/api/matches/:id/predictions` | Auth | Body `{ innings, over, bucket: '0-5' \| '6-10' \| '11+' }`. One per user/over; locks when over starts; exact=10, adjacent=3, other=0 |
| `GET` | `/api/matches/:id/predictions/me` | Auth | Authenticated user's predictions & next open over |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked prediction points for match (deterministic sort) |
| `GET` | `/api/leaderboard?timeframe=alltime\|weekly\|monthly` | Public | Global ranked prediction standings |
| `GET` | `/api/matches/:id/chat?limit=:n` | Public | Recent visible chat messages for match |
| `POST` | `/api/matches/:id/chat` | Auth | Body `{ text }`. Rate limit: **5 msgs / 10s** (`429`). Moderated before broadcast; blocked returns **`422`** |
| `POST` | `/api/matches/:id/broadcast` | Admin | Official system broadcast into match chat |
| `DELETE` | `/api/chat/:messageId` | Admin | Soft-delete message & emit `chat_deleted` over WS |
| `PATCH` | `/api/admin/users/:id/moderation` | Admin | Mute (`mutedMinutes`) or ban (`isBanned`) user |
| `POST` | `/api/matches/:id/ask` | Public | Body `{ question }`. Grounded answer strictly from stored DB data; refuses unsupported questions |

## WebSocket Contract (`WS /ws?matchId=:id&since=:seq`)
- Native `ws` server mounted on `/ws`.
- On connect: registers client in buffering mode **before** querying MongoDB so live deliveries arriving during replay are never dropped or delivered out of order.
- Events sent by server:
  - `connected` `{ matchId, matchSlug, since, latestSeq, serverTime }`
  - `ball` `{ type: 'ball', seq, replay: true|false, matchId, matchSlug, delivery, match? }`
  - `replay_complete` `{ matchId, matchSlug, replayedCount, lastSeq }`
  - `commentary` `{ matchId, matchSlug, seq, text, source: 'gemini' | 'template' }`
  - `chat` `{ matchId, matchSlug, message }`
  - `chat_deleted` `{ matchId, matchSlug, messageId }`
  - `prediction_settled` `{ matchId, matchSlug, innings, over, actualRuns, actualBucket, settledCount }`
  - `presence` `{ matchId, matchSlug, count }`
  - `match_reset` `{ matchId, matchSlug, demoCycle, match }`
  - `error` `{ code, message }`
