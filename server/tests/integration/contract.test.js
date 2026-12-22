import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../../src/index.js';
import { createDatabase } from '../../src/db/index.js';
import { config } from '../../src/config.js';

async function startTestServer() {
  const db = createDatabase(':memory:');
  const appServer = await createAppServer({
    db,
    simulatorEnabled: false,
    nodeEnv: 'test',
  });
  const port = await appServer.start(0);
  const baseUrl = `http://127.0.0.1:${port}`;
  return { appServer, baseUrl, port };
}

async function req(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

test('full HTTP contract: health, auth, roles, balls replay, predictions, chat, ask', async () => {
  const { appServer, baseUrl } = await startTestServer();
  try {
    // 1. Health
    const health = await req(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    // 2. Auth signup (cannot self-assign admin!)
    const signup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.com', password: 'Password123', name: 'Priya', role: 'admin' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');
    const fanToken = signup.data.token;

    // Duplicate email -> 409
    const dup = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.com', password: 'Password123', name: 'Priya 2' },
    });
    assert.equal(dup.status, 409);

    // Admin login
    const adminLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: config.admin.email, password: config.admin.password },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    const adminToken = adminLogin.data.token;

    // 3. Matches & RBAC on /simulate
    const matches = await req(baseUrl, '/api/matches');
    assert.equal(matches.status, 200);
    assert.ok(matches.data.matches.some((m) => m.id === 'demo'));

    const unauthSim = await req(baseUrl, '/api/matches/demo/simulate', { method: 'POST' });
    assert.equal(unauthSim.status, 401);

    const fanSim = await req(baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: fanToken });
    assert.equal(fanSim.status, 403);

    // 4. Predictions BEFORE over 1 starts -> allowed
    const pred1 = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.equal(pred1.status, 201);

    // Double prediction for same over -> 409
    const predDup = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(predDup.status, 409);

    // Second fan predicts adjacent bucket 11+
    const fan2 = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan2@test.com', password: 'Password123', name: 'Rohan' },
    });
    const fan2Token = fan2.data.token;
    const pred2 = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '11+' },
    });
    assert.equal(pred2.status, 201);

    // Admin simulates 1st ball (4 runs) -> Over 1 is now LOCKED
    const sim1 = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: 4 },
    });
    assert.equal(sim1.status, 201);
    assert.equal(sim1.data.ball.seq, 1);

    const fan3 = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan3@test.com', password: 'Password123', name: 'Late Fan' },
    });
    const lockedPred = await req(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      token: fan3.data.token,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.equal(lockedPred.status, 409);

    // Admin simulates remaining 5 balls of over 1 (1 run each = 4 + 5 = 9 total -> bucket '6-10')
    const simRest = await req(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: 1, count: 5 },
    });
    assert.equal(simRest.status, 201);
    assert.equal(simRest.data.scorecard.runs, 9);
    assert.equal(simRest.data.scorecard.overs, '1.0');

    // Leaderboard: fan1 exact (10 pts), fan2 adjacent (3 pts)
    const lb = await req(baseUrl, '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.data.leaderboard[0].name, 'Priya');
    assert.equal(lb.data.leaderboard[0].points, 10);
    assert.equal(lb.data.leaderboard[1].name, 'Rohan');
    assert.equal(lb.data.leaderboard[1].points, 3);

    // 5. Balls replay since seq=3 -> returns seq 4, 5, 6 in exact order
    const replay = await req(baseUrl, '/api/matches/demo/balls?since=3');
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.data.balls.map((b) => b.seq), [4, 5, 6]);

    // 6. Ask the Match (grounded + refusal)
    const askOk = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who is the top scorer?' },
    });
    assert.equal(askOk.status, 200);
    assert.ok(askOk.data.answer.length > 5);
    assert.equal(askOk.data.grounded, true);

    const askRefuse = await req(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the weather tomorrow?' },
    });
    assert.equal(askRefuse.status, 200);
    assert.equal(askRefuse.data.refused, true);

    // 7. Chat moderation (422) and rate limit (5 msgs / 10s -> 6th is 429)
    const badChat = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { text: 'You are an idiot!' },
    });
    assert.equal(badChat.status, 422);

    // Use a fresh fan account to test clean 5-message rate limit window
    const rlFan = await req(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'rl@test.com', password: 'Password123', name: 'Chatty Fan' },
    });
    for (let i = 1; i <= 5; i++) {
      const ok = await req(baseUrl, '/api/matches/demo/chat', {
        method: 'POST',
        token: rlFan.data.token,
        body: { text: `Go Mumbai! msg ${i}` },
      });
      assert.equal(ok.status, 201);
    }
    const rateLimited = await req(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: rlFan.data.token,
      body: { text: 'msg 6 should be rate limited' },
    });
    assert.equal(rateLimited.status, 429);
  } finally {
    await appServer.close();
  }
});
