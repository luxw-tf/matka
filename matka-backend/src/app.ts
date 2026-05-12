import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import gameRouter from './routes/game';

const app = express();

app.use(cors({
  origin: '*', // For Vercel, we can start with * and narrow it down later
  credentials: true,
}));

app.use(express.json());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Mount game routes under /api
// Note: Vercel might already be routing /api to this function,
// so we might need to handle the prefix carefully.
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

export default app;
