import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  broadcastUpdate,
  cleanupExpiredOrders,
  createApp,
  loadDatabase,
  saveDatabase,
  syncToGoogleSheet,
} from './src/server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

async function startServer() {
  const app = createApp();

  // Periodically auto-clean orders that passed 7 days after Admin Received
  setInterval(() => {
    const db = loadDatabase();
    if (cleanupExpiredOrders(db)) {
      saveDatabase(db);
      broadcastUpdate('db_updated');
      void syncToGoogleSheet(db, '7-day auto-cleanup');
    }
  }, 60 * 60 * 1000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sara Repeat Model Requirements running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
