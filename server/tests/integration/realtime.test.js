import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createAppServer } from '../../src/index.js';
import { createDatabase } from '../../src/db/index.js';

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const balls = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'ball') {
        balls.push({ seq: msg.seq, replayed: Boolean(msg.replayed), receivedAt: Date.now() });
      }
    });
    ws.once('open', () => resolve({ ws, balls }));
    ws.once('error', reject);
  });
}

async function waitFor(fn, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 15));
  }
  return false;
}

test('50 concurrent WebSocket clients receive every ball within 1s', async () => {
  const db = createDatabase(':memory:');
  const appServer = await createAppServer({ db, simulatorEnabled: false, nodeEnv: 'test' });
  const port = await appServer.start(0);
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo&since=0`;

  const clients = [];
  try {
    for (let i = 0; i < 50; i++) {
      clients.push(await connectClient(wsUrl));
    }

    const sendTs = Date.now();
    await appServer.matchService.recordBall('demo', { runs: 6 });

    const allGotBall1 = await waitFor(
      () => clients.every((c) => c.balls.some((b) => b.seq === 1)),
      1000
    );
    assert.equal(allGotBall1, true, 'All 50 clients must receive ball #1 within 1 second');

    for (const c of clients) {
      const b1 = c.balls.find((b) => b.seq === 1);
      assert.ok(b1.receivedAt - sendTs < 1000, `Fan-out latency was ${b1.receivedAt - sendTs}ms`);
    }

    // Second ball arrives in strict order
    await appServer.matchService.recordBall('demo', { runs: 4 });
    const allGotBall2 = await waitFor(
      () => clients.every((c) => c.balls.map((b) => b.seq).join(',') === '1,2'),
      1000
    );
    assert.equal(allGotBall2, true, 'All 50 clients must receive seq 1,2 in order');
  } finally {
    for (const c of clients) c.ws.close();
    await appServer.close();
  }
});

test('reconnecting client with since=seq receives every missed ball in order before live ones', async () => {
  const db = createDatabase(':memory:');
  const appServer = await createAppServer({ db, simulatorEnabled: false, nodeEnv: 'test' });
  const port = await appServer.start(0);

  // Bowl 6 balls before client reconnects
  for (let i = 0; i < 6; i++) {
    await appServer.matchService.recordBall('demo', { runs: 1 });
  }

  let client;
  try {
    // Client lost network after seq=2
    client = await connectClient(`ws://127.0.0.1:${port}/ws?matchId=demo&since=2`);

    const replayedOk = await waitFor(() => client.balls.length === 4, 1500);
    assert.equal(replayedOk, true, 'Should replay missed balls 3, 4, 5, 6');
    assert.deepEqual(
      client.balls.map((b) => b.seq),
      [3, 4, 5, 6]
    );
    assert.equal(client.balls.every((b) => b.replayed === true), true);

    // Now bowl live balls 7 and 8
    await appServer.matchService.recordBall('demo', { runs: 4 });
    await appServer.matchService.recordBall('demo', { runs: 6 });

    const liveOk = await waitFor(() => client.balls.length === 6, 1500);
    assert.equal(liveOk, true, 'Should receive live balls 7 and 8 after replay');
    assert.deepEqual(
      client.balls.map((b) => b.seq),
      [3, 4, 5, 6, 7, 8]
    );
    assert.equal(client.balls[4].replayed, false);
    assert.equal(client.balls[5].replayed, false);
  } finally {
    client?.ws.close();
    await appServer.close();
  }
});

test('auto-simulator bowls 80 consecutive deliveries across innings transitions and cycles with strictly increasing seq', async () => {
  const db = createDatabase(':memory:');
  const appServer = await createAppServer({ db, simulatorEnabled: false, nodeEnv: 'test' });
  const port = await appServer.start(0);
  try {
    let prevSeq = 0;
    for (let i = 0; i < 80; i++) {
      const { ball } = await appServer.matchService.recordBall('demo');
      assert.equal(ball.seq, prevSeq + 1, 'seq must strictly increase across overs, innings, and cycles');
      prevSeq = ball.seq;
    }
    const replay = await appServer.matchService.getBallsSince('demo', 0);
    assert.ok(replay.length > 0);
    const matches = await (await fetch(`http://127.0.0.1:${port}/api/matches`)).json();
    assert.ok(matches.matches[0].lastSeq === 80);
  } finally {
    await appServer.close();
  }
});
