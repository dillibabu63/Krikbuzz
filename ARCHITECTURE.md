# Krikbuzz Live — Architecture

## System Diagram

```text
                       ┌─────────────────────────────────────────────┐
                       │      Mobile-First React + Vite PWA          │
                       │  Scoreboard · Ball Feed · Predictions       │
                       │  Leaderboard · Chat · Ask AI (Voice)        │
                       │  Service Worker (offline scorecard cache)   │
                       └───────────┬───────────────────┬─────────────┘
                                   │ HTTPS / REST      │ WSS (/ws?matchId=<id>&since=<seq>)
                                   │ (Bearer JWT)      │ (replay-before-live + fan-out)
                                   ▼                   ▼
                       ┌─────────────────────────────────────────────┐
                       │        Node.js + Express + ws Server        │
                       │                                             │
                       │  ┌──────────────┐   ┌────────────────────┐  │
                       │  │ Auth & RBAC  │   │   WebSocket Hub    │  │
                       │  │ scrypt + JWT │   │ buffer-then-replay │  │
                       │  └──────────────┘   └─────────▲──────────┘  │
                       │                               │             │
                       │  ┌──────────────┐   ┌─────────┴──────────┐  │
                       │  │ MatchService │──▶│     EventBus       │  │
                       │  │ & Simulator  │   │ Memory / Redis G1  │  │
                       │  └──────┬───────┘   └────────────────────┘  │
                       │         │                                   │
                       │         ├──▶ Async AI Commentary (M6a)      │
                       │         ├──▶ Async Innings Summary (G2)     │
                       │         ├──▶ Chat Moderation 422 (M5)       │
                       │         └──▶ Grounded Ask the Match (M6b)   │
                       └─────────┬───────────────────────────────────┘
                                 │ ACID transactions (WAL mode)
                                 ▼
                       ┌─────────────────────────────────────────────┐
                       │           SQLite (node:sqlite)              │
                       │  users · matches · balls · predictions      │
                       │  chat_messages · innings_summaries          │
                       └─────────────────────────────────────────────┘
```

### Multi-Instance Scaling Topology (G1 — `docker-compose.yml`)

```text
Clients ──▶ Nginx (least_conn, WS Upgrade) ──┬──▶ app-1 (simulator ON)  ──┐
                                             └──▶ app-2 (simulator OFF) ──┼──▶ Redis Pub/Sub
                                                                          │    (channel: match:<id>)
                                                                          └──▶ Shared DB / Volume
```

## Data Model (`server/src/db/schema.sql`)

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `users` | Registered fans and admins | `email UNIQUE COLLATE NOCASE`, `role CHECK IN ('fan','admin')` |
| `matches` | Match metadata, teams, active cycle/innings, monotonic `last_seq` | `status CHECK IN ('upcoming','live','innings_break','completed')` |
| `balls` | Append-only delivery log powering replay & scorecard math | `UNIQUE(match_id, seq)`, `idx_balls_match_seq`, `idx_balls_match_cycle_innings_over` |
| `predictions` | Over-by-over run bucket picks (`0-5`, `6-10`, `11+`) | `UNIQUE(match_id, cycle, user_id, innings, over_number)` (prevents double predictions) |
| `chat_messages` | Moderated live fan chat messages | `idx_chat_match_created` |
| `innings_summaries` | Generated 3-highlight wrap per innings | `UNIQUE(match_id, cycle, innings)` |

### Scorecard Calculation
All scoreboard figures (`runs`, `wickets`, `legalBalls`, `overs`, `runRate`, `target`, `requiredRunRate`, batter/bowler lines, extras, fall of wickets) are computed deterministically from the ordered `balls` rows for the active cycle — no denormalized counters can drift out of sync. Wides (`WD`) and no-balls (`NB`) add runs and extras without incrementing `legalBalls` or `overs`.

## Key Flows

### 1. Zero-Gap Reconnect Replay (`/ws?matchId=<id>&since=<seq>`)
1. Client reconnects with its last seen `seq` watermark.
2. Hub registers the socket on the `EventBus` channel **first** with `replaying = true` (live events go into a per-client `buffer`).
3. Hub queries SQLite `WHERE match_id = ? AND seq > ? ORDER BY seq ASC` and emits each missed ball (`replayed: true`), advancing `lastSentBallSeq`.
4. Hub switches `replaying = false` and flushes `buffer`, dropping any event with `seq <= lastSentBallSeq`.
5. All subsequent live events stream directly — guaranteeing **strict ordering, zero gaps, and zero duplicates**.

### 2. Async AI Commentary (Never Blocks Live Feed)
`matchService.recordBall()` commits the delivery, updates match state, scores completed over predictions, and publishes `{ type: "ball", seq }` immediately. Only *after* broadcasting does it invoke `generateBallCommentary()` asynchronously, persist the line, and publish `{ type: "commentary", seq }`.

### 3. Anti-Hallucination Guardrails ("Ask the Match")
1. **Topic pre-screen**: blocks unrecorded topics (weather, career stats, speeds, predictions, prompt-injection attempts) before any LLM call.
2. **Facts-only prompt**: sends only exact JSON computed from stored `balls`.
3. **Post-generation numeric verification**: verifies every number in an LLM reply exists in the facts JSON; any invented number falls back to the deterministic grounded engine.

### 4. Demo Match Continuous Looping
When `demo` finishes innings 2, `startNewCycle()` increments `current_cycle` while **`last_seq` never resets**. This keeps `seq` strictly monotonically increasing forever so reconnecting clients and tests never break on rollover.

## Key Trade-Offs

| Decision | Benefit | Trade-Off / Mitigation |
| --- | --- | --- |
| **Built-in `node:sqlite` (WAL)** | Zero external setup, ACID transactions, single-command run & test | Single-writer lock and ephemeral disk on free Render instances; swap to Postgres + read replicas for multi-region scale |
| **Native `ws` vs Socket.IO** | Lower overhead, direct contract match (`/ws?matchId=&since=`), fast 50+ client fan-out | Reconnection/backoff implemented explicitly in `useMatchSocket.ts` |
| **Deterministic AI fallback + optional LLM** | Zero hallucinations, works offline/without paid API keys, instant latency | Less conversational phrasing than frontier LLMs unless `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `OPENAI_API_KEY` is configured |
| **In-memory sliding-window rate limiter** | Fast, zero dependency for single instance | Not shared across replicas; move to Redis Lua script when scaling horizontally |
| **Render single-container deploy** | Serves frontend + API + WebSockets + simulator on one free HTTPS URL | Free tier sleeps after ~15m inactivity (~50s cold wake-up) |

## What Breaks First at 100,000 Fans

1. **Single-host WebSocket memory & JSON serialization**: Serialize payloads once per ball (`preSerialized`) and fan out across horizontally scaled WS gateways using Redis Pub/Sub / NATS.
2. **SQLite write lock**: Move persistent state to PostgreSQL with PgBouncer and read replicas.
3. **Reconnect storms**: Combine client jittered exponential backoff with a Redis Streams hot-tail buffer for `since=` replays.
4. **Hot leaderboard & rate-limit keys**: Move leaderboards to Redis Sorted Sets (`ZINCRBY` / `ZREVRANGE`) and rate limits to Redis.
5. **LLM quotas/cost**: Generate commentary once per ball per match (already done), cache identical QA questions per `lastSeq`, and keep fast deterministic moderation in front of LLM calls.
