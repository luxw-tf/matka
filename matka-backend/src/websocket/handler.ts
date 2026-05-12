import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import { setWsSession, removeWsSession } from '../redis/locks';
import type { WsEvent } from '../types';

// ─── Session Registry ─────────────────────────────────────────────────────────
// Maps userId → Set of active WebSocket connections for that user.
const sessions = new Map<string, Set<WebSocket>>();

// ─── Setup ────────────────────────────────────────────────────────────────────

export function setupWebSocket(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req) => {
    // Extract userId from query string: ws://host/ws?userId=<pubkey>
    const url = new URL(req.url ?? '', `http://${req.headers.host}`);
    const userId = url.searchParams.get('userId') ?? 'anonymous';

    // Register session
    if (!sessions.has(userId)) sessions.set(userId, new Set());
    sessions.get(userId)!.add(ws);

    // Track in Redis (last active socket per user)
    const socketId = `${userId}:${Date.now()}`;
    setWsSession(userId, socketId).catch(() => {});

    console.log(`🔌 WS connected: ${userId} (${sessions.get(userId)!.size} connections)`);

    // Send a welcome ping
    send(ws, { type: 'round_created', payload: { connected: true, userId }, timestamp: Date.now() });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        // Clients can send a ping to keep the connection alive
        if (msg.type === 'ping') {
          send(ws, { type: 'round_created', payload: { pong: true }, timestamp: Date.now() });
        }
      } catch {
        // ignore malformed messages
      }
    });

    ws.on('close', () => {
      const set = sessions.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          sessions.delete(userId);
          removeWsSession(userId).catch(() => {});
        }
      }
      console.log(`🔌 WS disconnected: ${userId}`);
    });

    ws.on('error', (err) => {
      console.error(`WS error for ${userId}:`, err.message);
    });
  });

  return wss;
}

// ─── Send helpers ─────────────────────────────────────────────────────────────

function send(ws: WebSocket, event: WsEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

/**
 * Broadcast an event to all WebSocket connections for a given userId.
 * Safe to call even if the user has no active connections.
 */
export function broadcast(userId: string, event: WsEvent): void {
  const set = sessions.get(userId);
  if (!set || set.size === 0) return;
  const payload = JSON.stringify(event);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

/**
 * Broadcast an event to ALL connected clients (admin / house events).
 */
export function broadcastAll(wss: WebSocketServer, event: WsEvent): void {
  const payload = JSON.stringify(event);
  wss.clients.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(payload);
  });
}
