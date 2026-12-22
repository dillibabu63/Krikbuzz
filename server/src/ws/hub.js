import { WebSocketServer, WebSocket } from 'ws';

/**
 * High-performance WebSocket hub at /ws?matchId=<id>&since=<seq>.
 *
 * Zero-gap reconnect replay protocol:
 * 1. Subscribe client to the EventBus channel FIRST while `replaying = true`.
 * 2. Any live events arriving during the DB replay are queued in `buffer`.
 * 3. Query DB for every ball with `seq > since` ordered ASC and send them in order,
 *    updating `lastSentBallSeq`.
 * 4. Flush buffered live events, dropping any ball with `seq <= lastSentBallSeq`
 *    (zero duplicates, zero gaps, exact ascending order before live events).
 * 5. Switch to direct streaming mode.
 */
export function attachWebSocketHub({ server, matchService, eventBus }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const channelSubs = new Map(); // matchId -> { unsubscribe, clients: Set<clientCtx> }

  async function ensureChannel(matchId) {
    if (channelSubs.has(matchId)) return channelSubs.get(matchId);

    const entry = { clients: new Set(), unsubscribe: null };
    channelSubs.set(matchId, entry);

    entry.unsubscribe = await eventBus.subscribe(matchService.channelFor(matchId), (event) => {
      const payload = JSON.stringify(event);
      for (const client of entry.clients) {
        if (client.ws.readyState !== WebSocket.OPEN) continue;
        if (client.replaying) {
          client.buffer.push({ event, payload });
        } else {
          sendLiveEvent(client, event, payload);
        }
      }
    });

    return entry;
  }

  function sendLiveEvent(client, event, preSerialized = null) {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (event.type === 'ball') {
      if (event.seq <= client.lastSentBallSeq) return;
      client.lastSentBallSeq = event.seq;
    }
    const data = preSerialized || JSON.stringify(event);
    try {
      client.ws.send(data);
    } catch {
      // Socket closed during send; cleanup happens on close event
    }
  }

  function removeClient(matchId, client) {
    const entry = channelSubs.get(matchId);
    if (!entry) return;
    entry.clients.delete(client);
    if (entry.clients.size === 0) {
      entry.unsubscribe?.();
      channelSubs.delete(matchId);
    }
  }

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam !== null ? Math.max(0, Number.parseInt(sinceParam, 10) || 0) : 0;

    const match = matchService.getMatch(matchId);
    if (!match) {
      ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found` }));
      ws.close(1008, 'Match not found');
      return;
    }

    const client = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      buffer: [],
      lastSentBallSeq: since,
    };

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      removeClient(matchId, client);
    });

    ws.on('error', () => {
      removeClient(matchId, client);
    });

    // Optional client ping/resync message support
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    // 1. Register client on live channel FIRST (buffering mode)
    const entry = await ensureChannel(matchId);
    entry.clients.add(client);

    try {
      // 2. Send initial snapshot (scorecard + innings summaries)
      const scorecard = matchService.getScorecard(matchId);
      const summaries = matchService.getSummaries(matchId, match.currentCycle);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'init',
            matchId,
            match: {
              id: match.id,
              title: match.title,
              shortTitle: match.shortTitle,
              venue: match.venue,
              format: match.format,
              maxOvers: match.maxOvers,
              teamA: match.teamA,
              teamAShort: match.teamAShort,
              teamAColor: match.teamAColor,
              teamB: match.teamB,
              teamBShort: match.teamBShort,
              teamBColor: match.teamBColor,
              tossText: match.tossText,
            },
            scorecard,
            summaries,
            replayingFromSeq: since,
            serverTs: Date.now(),
          })
        );
      }

      // 3. Replay EVERY missed ball (seq > since) in strict ascending order
      const missedBalls = matchService.getBallsSince(matchId, since);
      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (ball.seq <= client.lastSentBallSeq) continue;
        client.lastSentBallSeq = ball.seq;
        ws.send(
          JSON.stringify({
            type: 'ball',
            matchId,
            seq: ball.seq,
            ball,
            replayed: true,
            scorecard: null,
            serverTs: Date.now(),
          })
        );
      }

      // 4. Flush buffered live events (deduplicating any seq already replayed)
      client.replaying = false;
      const queued = client.buffer.splice(0);
      for (const item of queued) {
        sendLiveEvent(client, item.event, item.payload);
      }
    } catch (err) {
      client.replaying = false;
      client.buffer.length = 0;
      console.error('[WS Hub] Replay error:', err.message);
    }
  });

  // Periodic heartbeat to terminate half-open connections cleanly
  const heartbeat = setInterval(() => {
    for (const entry of channelSubs.values()) {
      for (const client of entry.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 30_000);
  if (heartbeat.unref) heartbeat.unref();

  wss.on('close', () => {
    clearInterval(heartbeat);
    for (const entry of channelSubs.values()) {
      entry.unsubscribe?.();
    }
    channelSubs.clear();
  });

  return {
    wss,
    getStats() {
      let connections = 0;
      const byMatch = {};
      for (const [matchId, entry] of channelSubs.entries()) {
        byMatch[matchId] = entry.clients.size;
        connections += entry.clients.size;
      }
      return { connections, byMatch, busMode: eventBus.mode };
    },
  };
}
