import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env first, then fallback to workspace root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const runtimeJwtFallback = crypto.randomBytes(32).toString('hex');

export const env = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  APP_URL: process.env.APP_URL || 'http://localhost:3000',
  MONGODB_URI: (process.env.MONGODB_URI || '').trim(),
  JWT_SECRET: (process.env.JWT_SECRET || '').trim() || runtimeJwtFallback,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim(),
  GEMINI_MODEL: (process.env.GEMINI_MODEL || '').trim(),
  DEEPGRAM_API_KEY: (process.env.DEEPGRAM_API_KEY || '').trim(),
  UNSPLASH_ACCESS_KEY: (process.env.UNSPLASH_ACCESS_KEY || '').trim(),
  UPSTASH_REDIS_REST_URL: (process.env.UPSTASH_REDIS_REST_URL || '').trim(),
  UPSTASH_REDIS_REST_TOKEN: (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
  TURN_SERVER_URL: (process.env.TURN_SERVER_URL || '').trim(),
  TURN_USERNAME: (process.env.TURN_USERNAME || '').trim(),
  TURN_CREDENTIAL: (process.env.TURN_CREDENTIAL || '').trim(),
};

export function getIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];
  if (env.TURN_SERVER_URL) {
    servers.push({
      urls: env.TURN_SERVER_URL,
      username: env.TURN_USERNAME || undefined,
      credential: env.TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}
