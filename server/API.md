# Krikbuzz Live Backend API Documentation (Phase 3)

Base URL (local default): `http://localhost:4000`

All responses use JSON. Error responses follow a single envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request payload",
    "details": [{ "field": "email", "message": "Invalid email address" }]
  }
}
```

---

## Security & Authentication Notes
- **Password hashing:** `bcrypt` (cost factor configured via `BCRYPT_ROUNDS`, default `12`).
- **JWT:** HS256-pinned signed Bearer token (`Authorization: Bearer <token>`), TTL via `JWT_EXPIRES_IN`.
- **Role enforcement:** Roles are `fan` and `admin`. Public signup **rejects** unexpected fields (including `role`, `points`, `badge`) with `400 VALIDATION_ERROR` and additionally hardcodes `role: 'fan'` inside `auth.service.ts`.
- **Admin bootstrap:** Admins can only be created via CLI script (`npm run seed:admin`).
- **NoSQL sanitization:** Keys starting with `$`, containing `.`, or prototype-pollution keys are stripped recursively before validation.

---

## Endpoints

### `GET /api/health`
Public liveness/readiness endpoint reporting database state.

- **200 OK** (database connected):
```json
{
  "status": "ok",
  "uptimeSeconds": 124,
  "timestamp": "2026-12-25T10:00:00.000Z",
  "services": {
    "database": "connected"
  }
}
```
- **503 Service Unavailable** (database disconnected/degraded): same shape with `"status": "degraded"`.

---

### `POST /api/auth/signup`
Public endpoint creating a new **`fan`** account.

- **Request Body** (strict schema — unknown fields such as `role` are rejected):
```json
{
  "name": "Rahul Verma",
  "email": "rahul@example.com",
  "password": "StrongPassword123"
}
```
- **Validation Rules:**
  - `name`: 2–80 chars, trimmed
  - `email`: valid email, lowercased & trimmed, unique
  - `password`: 8–128 chars, must include at least one letter and one digit
- **201 Created:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "676b1234abcd5678ef901234",
    "name": "Rahul Verma",
    "email": "rahul@example.com",
    "role": "fan",
    "avatarUrl": null,
    "badge": "Novice",
    "points": 0,
    "stats": {
      "totalPredictions": 0,
      "exactMatches": 0,
      "adjacentMatches": 0,
      "accuracyPct": 0
    },
    "createdAt": "2026-12-25T10:00:00.000Z"
  }
}
```
- **Errors:** `400 VALIDATION_ERROR`, `409 EMAIL_EXISTS`, `429 AUTH_RATE_LIMITED`.

---

### `POST /api/auth/login`
Public endpoint verifying email/password and returning a JWT.

- **Request Body:**
```json
{
  "email": "rahul@example.com",
  "password": "StrongPassword123"
}
```
- **200 OK:** Same `{ token, user }` response shape as signup.
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (generic for both missing email and wrong password), `403 ACCOUNT_SUSPENDED`, `429 AUTH_RATE_LIMITED`.

---

### `GET /api/matches`
Public endpoint listing matches stored in MongoDB. Integer `legalBalls` is persisted in the DB and serialized with both `overs` (numeric cricket notation, e.g. `15.2`) and `oversDisplay` (string, e.g. `"15.2"`) for frontend compatibility.

- **Optional Query Parameters:**
  - `status`: `upcoming | live | innings_break | completed | abandoned`
  - `format`: `T20 | ODI | TEST`
- **200 OK:**
```json
{
  "matches": [
    {
      "id": "676b1234abcd5678ef901235",
      "slug": "match-1",
      "title": "1st T20I • India tour of Australia",
      "format": "T20",
      "maxOversPerInnings": 20,
      "status": "live",
      "series": "Ind vs Aus T20I Series 2026",
      "venue": "Melbourne Cricket Ground (MCG), Australia",
      "team1": { "name": "India", "shortName": "IND", "flag": "🇮🇳", "color": "#008080" },
      "team2": { "name": "Australia", "shortName": "AUS", "flag": "🇦🇺", "color": "#FFD700" },
      "toss": "Australia won the toss and elected to field first.",
      "currentInnings": 2,
      "lastSeq": 0,
      "innings1": { "teamName": "India", "score": 184, "wickets": 5, "overs": 20, "oversDisplay": "20", "legalBalls": 120, "runRate": 9.2 },
      "innings2": { "teamName": "Australia", "score": 142, "wickets": 3, "overs": 15.2, "oversDisplay": "15.2", "legalBalls": 92, "target": 185, "runRate": 9.26, "requiredRunRate": 9.21 },
      "winProbability": { "team1": 42, "team2": 58 },
      "summary": "Australia need 43 runs in 28 balls with 7 wickets in hand. Travis Head is batting on 68* alongside Steve Smith.",
      "aiInsight": "Australia hold a 58% win probability due to Travis Head acceleration and dew setting in at MCG. India need wickets in the next 2 overs to break the partnership.",
      "updatedAt": "2026-12-25T10:00:00.000Z"
    }
  ]
}
```
- **Errors:** `400 VALIDATION_ERROR`.

---

## Reserved for Later Phases (Not Yet Implemented)
- `GET /api/matches/:id/balls?since=:seq`
- `WS /ws?matchId=:id&since=:seq` (native `ws` server attached to `http.Server` in `src/server.ts`)
- Simulator scoring, predictions, leaderboard, fan chat, and Gemini AI services.
