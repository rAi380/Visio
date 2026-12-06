import { env } from './env.js';

// TTL-aware in-memory cache fallback when Upstash Redis is not configured
const memoryCache = new Map();
const MAX_MEMORY_ENTRIES = 500;

function pruneMemoryCache() {
  const now = Date.now();
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt && entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  if (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
}

async function upstashCommand(commandParts) {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  const url = `${env.UPSTASH_REDIS_REST_URL.replace(/\/$/, '')}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commandParts),
  });
  if (!response.ok) {
    throw new Error(`Upstash Redis error: ${response.status}`);
  }
  const data = await response.json();
  return data.result;
}

export async function getCache(key) {
  try {
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      const raw = await upstashCommand(['GET', key]);
      return raw ? JSON.parse(raw) : null;
    }
  } catch (err) {
    console.warn('[Redis] GET fallback to memory:', err.message);
  }

  pruneMemoryCache();
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

export async function setCache(key, value, ttlSeconds = 3600) {
  try {
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      await upstashCommand(['SET', key, JSON.stringify(value), 'EX', String(ttlSeconds)]);
      return true;
    }
  } catch (err) {
    console.warn('[Redis] SET fallback to memory:', err.message);
  }

  pruneMemoryCache();
  memoryCache.set(key, {
    value,
    expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
  });
  return true;
}

export async function delCache(key) {
  try {
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      await upstashCommand(['DEL', key]);
    }
  } catch (err) {
    console.warn('[Redis] DEL warning:', err.message);
  }
  memoryCache.delete(key);
}

export function isRedisConfigured() {
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}
