import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createExpressApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { setupSocketIO } from './sockets/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  await connectDatabase();

  const app = createExpressApp();
  const httpServer = http.createServer(app);
  const io = setupSocketIO(httpServer);
  app.set('io', io);

  if (env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, '../frontend/dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(`[VisioMeet AI] Backend server running on http://0.0.0.0:${env.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[VisioMeet AI] Fatal startup error:', err);
  process.exit(1);
});
