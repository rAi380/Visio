import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

let mongoConnected = false;

function ensureResolvableDnsForSrv(uri) {
  if (!uri.startsWith('mongodb+srv://')) return;
  const current = dns.getServers();
  const isLoopbackOnly =
    current.length === 0 ||
    current.every((s) => s === '127.0.0.1' || s === '::1');
  if (isLoopbackOnly) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
}

export async function connectDatabase() {
  if (!env.MONGODB_URI) {
    console.log('[DB] MONGODB_URI not provided. Using persistent local document store (.data/visiomeet-store.json).');
    mongoConnected = false;
    return false;
  }

  try {
    ensureResolvableDnsForSrv(env.MONGODB_URI);
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 6000,
    });
    mongoConnected = true;
    console.log('[DB] Connected to MongoDB via Mongoose.');
    return true;
  } catch (err) {
    if (
      env.MONGODB_URI.startsWith('mongodb+srv://') &&
      /querySrv|ECONNREFUSED|ETIMEOUT|ENOTFOUND/i.test(err.message)
    ) {
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(env.MONGODB_URI, {
          serverSelectionTimeoutMS: 6000,
        });
        mongoConnected = true;
        console.log('[DB] Connected to MongoDB via Mongoose (fallback DNS).');
        return true;
      } catch (retryErr) {
        console.warn('[DB] MongoDB connection failed, falling back to local document store:', retryErr.message);
        mongoConnected = false;
        return false;
      }
    }
    console.warn('[DB] MongoDB connection failed, falling back to local document store:', err.message);
    mongoConnected = false;
    return false;
  }
}

export function isMongoConnected() {
  return mongoConnected && mongoose.connection.readyState === 1;
}
