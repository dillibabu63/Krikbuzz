import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });

const toInt = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  port: toInt(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  dbPath: process.env.DB_PATH
    ? path.resolve(rootDir, process.env.DB_PATH)
    : path.join(rootDir, 'data', 'krikbuzz.db'),
  jwtSecret: process.env.JWT_SECRET || 'krikbuzz-dev-secret-change-me-in-production-9f8e7d6c5b4a',
  jwtExpiresInSec: toInt(process.env.JWT_EXPIRES_IN_SEC, 60 * 60 * 24 * 7),
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Math.max(500, toInt(process.env.SIMULATOR_INTERVAL_MS, 2500)),
  instanceId: process.env.INSTANCE_ID || `instance-${process.pid}`,
  admin: {
    email: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Admin@1234',
    name: process.env.ADMIN_NAME || 'Match Admin',
  },
  redisUrl: process.env.REDIS_URL || '',
  llm: {
    timeoutMs: Math.max(1000, toInt(process.env.LLM_TIMEOUT_MS, 5000)),
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },
  webDistDir: path.join(rootDir, 'web', 'dist'),
};
