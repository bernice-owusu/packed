import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  aiReportHandler,
  verifyPaystackHandler,
  placeOrderHandler,
} from './api/_lib/handlers';
import { applyBaseSecurityHeaders, sendJson } from './api/_lib/security';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
// Trust a single reverse-proxy hop instead of arbitrary client X-Forwarded-For chains.
app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

// Apply baseline security headers to every response (stricter CSP for /api/*).
app.use((req, res, next) => {
  applyBaseSecurityHeaders(res as any, req.path.startsWith('/api/'));
  next();
});

// Handle malformed or oversized JSON payloads cleanly without leaking stack traces.
app.use((err: any, _req: any, res: any, next: any) => {
  if (!err) return next();
  if (err.type === 'entity.too.large') {
    sendJson(res, 413, { error: 'Request payload is too large.' });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    sendJson(res, 400, { error: 'Invalid JSON payload.' });
    return;
  }
  sendJson(res, 500, { error: 'An unexpected error occurred.' });
});

// API Routes (shared with the Vercel serverless functions).
// Use app.all so OPTIONS preflights and disallowed methods receive 204/405 JSON instead of SPA HTML.
app.all('/api/ai-report', (req, res) => {
  void aiReportHandler(req as any, res as any);
});
app.all('/api/verify-paystack', (req, res) => {
  void verifyPaystackHandler(req as any, res as any);
});
app.all('/api/place-order', (req, res) => {
  void placeOrderHandler(req as any, res as any);
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Packed by Dolyn server running at http://0.0.0.0:${port}`);
  });
}

startServer();
