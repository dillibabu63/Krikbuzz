import crypto from 'node:crypto';
import { Router } from 'express';
import { SlidingWindowRateLimiter } from '../lib/rateLimit.js';
import { moderateChatMessage } from '../lib/ai/moderation.js';

export function createChatRouter({ db, matchService, eventBus, auth }) {
  const router = Router();
  const rateLimiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 10_000 });

  const listMessagesStmt = db.prepare(`
    SELECT id, match_id, user_id, user_name, user_role, text, created_at
    FROM chat_messages
    WHERE match_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `);
  const insertMessageStmt = db.prepare(`
    INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  router.get('/matches/:id/chat', (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const rows = listMessagesStmt.all(match.id).reverse();
    res.json({
      matchId: match.id,
      messages: rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        text: r.text,
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/matches/:id/chat', auth.requireAuth, async (req, res) => {
    const match = matchService.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }

    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Chat message cannot be empty.' });
    }
    if (text.length > 300) {
      return res.status(400).json({ error: 'Chat message must be 300 characters or fewer.' });
    }

    // M5: Sliding-window rate limit (5 messages per 10 seconds per user)
    const rate = rateLimiter.check(`${match.id}:${req.user.id}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded. Max 5 messages per 10 seconds. Try again in ${rate.retryAfterSec}s.`,
        retryAfterSec: rate.retryAfterSec,
      });
    }

    // M5: AI moderation (blocks abuse with HTTP 422)
    const moderation = await moderateChatMessage(text);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: moderation.reason || 'Message blocked by AI moderation.',
        moderated: true,
        source: moderation.source,
      });
    }

    const message = {
      id: crypto.randomUUID(),
      matchId: match.id,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
      createdAt: new Date().toISOString(),
    };

    insertMessageStmt.run(
      message.id,
      message.matchId,
      message.userId,
      message.userName,
      message.userRole,
      message.text,
      message.createdAt
    );

    await eventBus.publish(matchService.channelFor(match.id), {
      type: 'chat',
      matchId: match.id,
      message,
      serverTs: Date.now(),
    });

    return res.status(201).json({
      message,
      remainingQuota: rate.remaining,
    });
  });

  return router;
}
