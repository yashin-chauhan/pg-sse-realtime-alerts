import { Router, type Request, type Response } from 'express';
import { onAlertSignal } from './alert-hub';

export const alertStreamRouter = Router();

const HEARTBEAT_MS = 25_000;
const MAX_STREAMS_PER_USER = 10;
const activeStreamsByUser = new Map<string, number>();

function sendSse(res: Response, event: string, data: Record<string, unknown> = {}) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

alertStreamRouter.get('/alerts/stream', (req: Request, res: Response) => {
  // Replace with your authenticated actor from session middleware
  const actor = res.locals.actor as { userId: string; expiresAt?: number } | undefined;
  if (!actor?.userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const currentCount = activeStreamsByUser.get(actor.userId) ?? 0;
  if (currentCount >= MAX_STREAMS_PER_USER) {
    res.status(429).json({ error: 'Too many active alert streams' });
    return;
  }
  activeStreamsByUser.set(actor.userId, currentCount + 1);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const unsubscribe = onAlertSignal((signal) => {
    if (signal.table === 'alert_reads' && signal.user !== actor.userId) {
      return;
    }
    sendSse(res, 'changed');
  });

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, HEARTBEAT_MS);

  const expiryMs = actor.expiresAt ? Math.max(0, actor.expiresAt - Date.now()) : null;
  const expiryTimer =
    expiryMs !== null
      ? setTimeout(() => {
          sendSse(res, 'unauthorized');
          res.end();
        }, expiryMs)
      : null;

  // Send ready only after listener subscription is registered
  sendSse(res, 'ready');

  req.on('close', () => {
    clearInterval(heartbeat);
    if (expiryTimer) clearTimeout(expiryTimer);
    unsubscribe();
    const count = activeStreamsByUser.get(actor.userId) ?? 1;
    if (count <= 1) activeStreamsByUser.delete(actor.userId);
    else activeStreamsByUser.set(actor.userId, count - 1);
  });
});
