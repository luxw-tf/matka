import app from './app';
import http from 'http';
import { migrate } from './db/migrate';
import { closeRedis } from './redis/client';
import { setupWebSocket } from './websocket/handler';

const PORT = parseInt(process.env.PORT ?? '3001');

async function bootstrap(): Promise<void> {
  // Run DB migrations on startup
  await migrate();

  const server = http.createServer(app);
  
  // WebSockets (optional for local dev, won't work on Vercel)
  setupWebSocket(server);

  server.listen(PORT, () => {
    console.log(`\n🎴 Matka backend running on http://localhost:${PORT}`);
    console.log(`🔌 WebSocket ready on ws://localhost:${PORT}/ws`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received — shutting down gracefully…`);
    server.close(async () => {
      await closeRedis();
      console.log('✅ Server closed');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
