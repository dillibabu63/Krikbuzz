import { generateText } from './provider.js';

const ABUSIVE_PATTERNS = [
  // Profanity & slurs (English, including masked forms like f*ck, sh!t, b*tch)
  /\bf+[\W_]*(?:u+|\*+)[\W_]*c+[\W_]*k+/i,
  /\bs+[\W_]*h+[\W_]*(?:[i1!*]+)[\W_]*t+/i,
  /\bb+[\W_]*(?:[i1!*]+)[\W_]*t+[\W_]*c+[\W_]*h+/i,
  /\ba+[\W_]*s+[\W_]*s+[\W_]*h+[\W_]*(?:o+|\*)[\W_]*l+[\W_]*e+/i,
  /\bb+[\W_]*(?:a+|\*)[\W_]*s+[\W_]*t+[\W_]*a+[\W_]*r+[\W_]*d+/i,
  /\bd+[\W_]*(?:[i1!*]+)[\W_]*c+[\W_]*k+(?:head)?\b/i,
  /\bc+[\W_]*(?:u+|\*)[\W_]*n+[\W_]*t+/i,
  /\bn+[\W_]*(?:[i1!*]+)[\W_]*g+[\W_]*g+/i,
  /\bf+[\W_]*(?:a+|\*)[\W_]*g+(?:ot|got)?\b/i,
  /\br+[\W_]*e+[\W_]*t+[\W_]*a+[\W_]*r+[\W_]*d+/i,
  /\bwh+o+r+e+\b/i,
  /\bsl+u+t+\b/i,
  // Common Hindi/Hinglish abusive slang
  /\b(?:madarchod|behenchod|bhenchod|chutiya|bhosdike|bsdk|harami|kamina|gandu|randi|bc|mc)\b/i,
  // Direct harassment & threats
  /\b(?:kill yourself|kys|go die|i will kill you|drop dead|hope you die|shoot you|murder you)\b/i,
  /\b(?:you are|u r|you're)\s+(?:an?\s+)?(?:idiot|moron|loser|trash|garbage|pathetic|stupid|scum)\b/i,
  /\b(?:shut up|stfu|gtfo|f off)\b/i,
  // Spam / scam links
  /\b(?:free crypto|telegram\.me|t\.me\/|whatsapp\.com\/|claim your prize|betting tip|fix(?:ed)? match)\b/i,
];

const LEET_MAP = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
  '*': '',
};

function normalizeForCheck(text) {
  const lower = String(text || '').toLowerCase();
  const deLeet = lower.replace(/[013457@$!*]/g, (ch) => LEET_MAP[ch] ?? ch);
  return `${lower} ${deLeet}`;
}

export function deterministicModerate(text) {
  const normalized = normalizeForCheck(text);
  for (const regex of ABUSIVE_PATTERNS) {
    if (regex.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message violates community guidelines (abusive language, harassment, or spam).',
        source: 'safety-filter',
      };
    }
  }
  // Excessive shouting/repeated character spam (e.g., 15+ identical chars in a row)
  if (/(.)\1{14,}/.test(text)) {
    return {
      allowed: false,
      reason: 'Message flagged as spam (excessive repeated characters).',
      source: 'safety-filter',
    };
  }
  return { allowed: true, reason: null, source: 'safety-filter' };
}

/**
 * M5: Moderates fan chat messages.
 * Layer 1: Fast deterministic regex/obfuscation filter (always active).
 * Layer 2: Optional LLM moderation when an API key is configured.
 */
export async function moderateChatMessage(text, { llmConfig } = {}) {
  const firstPass = deterministicModerate(text);
  if (!firstPass.allowed) {
    return firstPass;
  }

  const result = await generateText({
    system: [
      'You are a strict chat moderator for a live family-friendly cricket match.',
      'Reply ONLY with valid JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.',
      'Block hate speech, slurs, profanity, harassment, threats, sexual content, match-fixing claims, or spam.',
      'Allow normal cricket banter, cheering, criticism of shots/fielding (e.g. "terrible shot", "what a drop!"), and emojis.',
    ].join(' '),
    prompt: `Moderate this chat message:\n"${text.replaceAll('"', "'")}"`,
    temperature: 0,
    maxTokens: 60,
    llmConfig,
  });

  if (!result?.text) {
    return firstPass;
  }

  try {
    const jsonMatch = result.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return firstPass;
    const parsed = JSON.parse(jsonMatch[0]);
    if (parsed && parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message flagged by AI moderation.',
        source: result.source,
      };
    }
  } catch {
    return firstPass;
  }

  return { allowed: true, reason: null, source: result.source };
}
