# Krikbuzz Live

A real-time, mobile-first cricket match centre with AI commentary, grounded match Q&A, over-by-over predictions, a live leaderboard, moderated fan chat, offline PWA scorecard support, wicket push notifications, and voice "Ask the Match".

## Quick Start

Requires **Node.js >= 22.5** (built-in `node:sqlite` — zero database setup required).

```bash
npm run install:all
npm run build
npm start
```

Open **http://localhost:3000**.

- Always-live demo match id: **`demo`** (`Mumbai Mavericks vs Bengaluru Blazers · T6 Blitz`, 1 ball every 2.5 s, looping forever with strictly increasing `seq`).
- Secondary paused match id: **`ind-aus`** (`India vs Australia · T20I`, controllable via admin simulation deck).
- Default dev admin account (configurable via `.env`): `admin@krikbuzz.live` / `Admin@1234`.
- Optional AI provider: copy `.env.example` to `.env` and set any one of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY`. Without a key, the built-in grounded deterministic AI engine runs automatically so every feature works offline/out-of-the-box with zero hallucinations.

## Architecture

```
Browser / PWA (React + Vite + Tailwind + Service Worker)
   │  REST (Bearer JWT)          WebSocket (/ws?matchId=<id>&since=<seq>)
   ▼                                         ▼
Express API + WebSocket Hub (Node.js + ws) ──┼── EventBus (In-Memory or Redis Pub/Sub G1)
   ├── SQLite (WAL mode via node:sqlite): users, matches, balls, predictions, chat, summaries
   ├── Ball Simulator: drives match `demo` every 2.5s forever (monotonic `seq`)
   ├── AI Commentary (M6a): async post-broadcast, never blocks live feed
   ├── AI Moderation (M5): deterministic abuse/spam filter + optional LLM pass (HTTP 422)
   ├── Ask the Match (M6b): facts-only context + numeric verification guardrail + refusals
   └── Innings Summary (G2): 3 grounded highlights when each innings finishes
```

## API & WebSocket Contract

| Method / Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok", "instanceId", "busMode", "wsConnections" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (always assigns role `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { token, user }` |
| `GET /api/auth/me` | Bearer | Current authenticated user |
| `GET /api/matches` | Public | Lists matches with live scorecard snapshots |
| `GET /api/matches/:id` | Public | Full match metadata, scorecard, and innings summaries |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` every ball with `seq > since` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed `{ type: "ball", seq }` ascending, then streams live balls, commentary, chat, scored predictions, and innings summaries |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+`. Locked once over starts; 1 per fan per over (`409` otherwise). Scored `10` exact / `3` adjacent. |
| `GET /api/matches/:id/predictions` | Bearer | Current user's predictions for the match |
| `GET /api/matches/:id/leaderboard` | Public | Ranked leaderboard with points, exact hits, adjacent hits, accuracy |
| `GET /api/matches/:id/chat` | Public | Recent chat messages |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — rate limited (5 msgs / 10s → `429`), AI moderated (abuse/spam → `422`) |
| `POST /api/matches/:id/ask` | Optional | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST /api/matches/:id/simulate` | Admin | `401` unauth, `403` fan, `201` admin. Simulates next ball, custom outcome, `count`, or `action: "reset"` |

## Features Checklist

- **M1 Auth & Roles**: Salted `scrypt` password hashing with `timingSafeEqual`, HMAC-SHA256 JWTs, server-enforced `fan` and `admin` roles.
- **M2 Live Feed & Scorecard**: Monotonic `seq` stored transactionally in SQLite; runs, wickets, legal-only overs (`0.1`–`0.6`→`1.0`), CRR, target, RRR, batters, bowlers, extras, fall of wickets, and Manhattan chart.
- **M3 Realtime & Replay**: Native `ws` fan-out (< 1s for 50+ concurrent clients) with buffer-while-replaying reconnect protocol (zero gaps, zero duplicates).
- **M4 Predictions & Leaderboard**: Pre-over bucket predictions (`0-5`, `6-10`, `11+`), locked on ball 1, DB `UNIQUE` constraint preventing double predictions, auto-scored (`10`/`3`/`0`), live leaderboard updates over WS.
- **M5 Fan Chat**: Realtime chat per match, 5 msgs / 10s sliding-window rate limiter (`429`), deterministic obfuscation-aware + optional LLM moderation (`422`).
- **M6 AI Features**: (a) Non-blocking async 1-line ball commentary from ball data only; (b) Grounded "Ask the Match" with topic pre-screening, strict JSON facts prompt, and post-generation numeric verification.
- **M7 Product Quality**: Mobile-first dark broadcast UI, bottom tab nav on mobile, 2-column stadium grid on desktop, loading/empty/error states, ARIA live regions, keyboard focus rings, skip link.
- **G1 Multi-Instance Scaling**: `EventBus` swaps seamlessly between in-memory and Redis Pub/Sub (`REDIS_URL`). Run `docker compose up --build` to launch 2 app instances behind Nginx + Redis.
- **G2 AI Innings Summary**: 3 grounded highlights automatically generated and broadcast when each innings ends.
- **Bonus Features**:
  - **Offline PWA Scorecard**: `manifest.json` + Service Worker (`sw.js`) caches app shell & latest scorecard snapshot.
  - **Wicket Push Notifications**: Opt-in browser notification alerts for live wickets (never fired during replay).
  - **Voice "Ask the Match"**: Web Speech API microphone input + optional text-to-speech reply toggle.

## Testing

```bash
npm test                  # Run all unit + contract + 50-client realtime tests
npm run test:unit         # Cricket math, auth/JWT, moderation, commentary, QA guardrails
npm run test:integration  # Full HTTP contract + 50 WS clients fan-out & reconnect replay
```

## Walkthrough Notes

### 1. How a reconnecting fan gets missed balls without gaps or duplicates
When a client reconnects to `/ws?matchId=demo&since=<lastSeq>`, `server/src/ws/hub.js` executes a strict 4-step handshake:
1. **Subscribe first in buffering mode** (`replaying = true`): any live event published while the DB query is running is pushed to `client.buffer`.
2. **Replay from SQLite**: query `WHERE match_id = ? AND seq > ? ORDER BY seq ASC`, sending each missed ball with `replayed: true` and advancing `client.lastSentBallSeq`.
3. **Flush buffer with dedupe**: switch `replaying = false` and emit buffered live events, dropping any ball where `event.seq <= client.lastSentBallSeq`.
4. **Stream live**: forward all subsequent events directly with the same monotonic `seq` watermark.

### 2. How we stop the AI from inventing stats
Defense-in-depth in `server/src/lib/ai/qa.js` and `commentary.js`:
1. **Pre-screen**: out-of-scope questions (weather, career averages, bowling speeds, predictions, prompt-injection attempts) are refused before calling any LLM.
2. **Strict facts-only grounding**: the prompt contains *only* the exact structured JSON derived from SQLite `balls` rows.
3. **Post-generation numeric verification**: every numeric token in the LLM's output is checked against the set of numbers actually present in the stored `facts` JSON. Any ungrounded number triggers an automatic fallback to the deterministic verified answer engine.

### 3. What breaks first at 100,000 concurrent fans (and how to fix it)
1. **Single Node.js process & OS file descriptors / memory**: ~100k TLS WebSocket connections exhaust single-host memory and event-loop CPU during JSON serialization per client.
   - *Fix*: Serialize each ball payload once (`preSerialized`), run horizontally scaled WS gateway pods behind L4/L7 LB with Redis Pub/Sub (already wired in `eventBus.js`) or NATS/Kafka fan-out.
2. **SQLite single-writer lock & shared file**: concurrent chat writes, predictions, and replays across replicas hit SQLite lock contention.
   - *Fix*: Move persistent storage to PostgreSQL (with read replicas for `balls?since=` replays and connection pooling via PgBouncer).
3. **Thundering-herd reconnect storm**: if a stadium tower drops and 20,000 phones reconnect simultaneously with `since=`, hitting Postgres directly can spike CPU.
   - *Fix*: Jittered exponential backoff (client already uses backoff), plus a short hot-tail ring buffer in Redis Streams / CDN-cached snapshot for `balls?since=` replays.
4. **Leaderboard & chat hot keys**: running `GROUP BY` on every scored prediction or storing rate limits in per-instance memory breaks consistency at scale.
   - *Fix*: Maintain leaderboards in Redis Sorted Sets (`ZINCRBY` / `ZREVRANGE`) and enforce chat rate limits centrally via Redis Lua sliding-window scripts.
5. **LLM API rate limits / cost**: calling an LLM per ball × match or per chat message hits rate limits.
   - *Fix*: Generate commentary once per ball per match (already fanned out), cache identical QA questions per `lastSeq`, and keep the fast deterministic moderation layer in front of the LLM.
