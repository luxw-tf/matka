import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';
import { migrate } from './db/migrate';
import { closeRedis } from './redis/client';
import { setupWebSocket } from './websocket/handler';
import gameRouter from './routes/game';

const PORT = parseInt(process.env.PORT ?? '3001');

// ─── Bootstrap ────────────────────────────────────────────────────────────────

async function bootstrap(): Promise<void> {
  // Run DB migrations on startup
  migrate();

  // In-memory Redis initializes lazily on first use

  // ─── Express App ──────────────────────────────────────────────────────────
  const app = express();

  app.use(cors({
    origin: ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175', 'http://localhost:3000'],
    credentials: true,
  }));

  // Parse JSON bodies — must be before routes
  app.use(express.json());

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Mount game routes under /api
  app.use('/api', gameRouter);

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
  });

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  // ─── HTTP + WebSocket Server ──────────────────────────────────────────────
  const server = http.createServer(app);
  setupWebSocket(server);

  server.listen(PORT, () => {
    console.log(`\n🎴 Matka backend running on http://localhost:${PORT}`);
    console.log(`🔌 WebSocket ready on ws://localhost:${PORT}/ws`);
    console.log(`📊 Health: http://localhost:${PORT}/health\n`);
  });

  // ─── Graceful Shutdown ────────────────────────────────────────────────────
  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received — shutting down gracefully…`);
    server.close(async () => {
      await closeRedis();
      console.log('✅ Server closed');
      process.exit(0);
    });
    // Force exit after 10 seconds
    setTimeout(() => process.exit(1), 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
