import { Router } from 'express';
import { askTheMatch } from '../lib/ai/qa.js';

export function createAskRouter({ matchService, auth }) {
  const router = Router();

  router.post('/matches/:id/ask', auth.optionalAuth, async (req, res) => {
    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ error: 'Please provide a question.' });
    }
    if (question.length > 400) {
      return res.status(400).json({ error: 'Question must be 400 characters or fewer.' });
    }

    const matchData = matchService.getMatchFacts(req.params.id);
    if (!matchData) {
      return res.status(404).json({ error: 'Match not found.' });
    }

    const result = await askTheMatch(question, matchData.facts);
    return res.json({
      matchId: matchData.match.id,
      question,
      answer: result.answer,
      grounded: result.grounded,
      refused: Boolean(result.refused),
      source: result.source,
    });
  });

  return router;
}
