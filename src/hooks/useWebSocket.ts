import { useEffect, useRef, useCallback, useState } from 'react';
import type { WsEvent, WsEventType, WsRevealCompletedPayload } from '../types/game';

const WS_URL = (() => {
  const loc = window.location;
  const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  // In dev, Vite proxies /ws → ws://localhost:3001/ws
  return `${protocol}//${loc.host}/ws`;
})();

interface UseWebSocketOptions {
  userId: string | null;
  onRoundCreated?: (payload: unknown) => void;
  onRoundLocked?: (payload: unknown) => void;
  onRevealStarted?: (payload: unknown) => void;
  onRevealCompleted?: (payload: WsRevealCompletedPayload) => void;
}

/**
 * Manages a WebSocket connection to the Matka backend.
 * Automatically reconnects on disconnect (up to 5 attempts).
 */
export function useWebSocket(opts: UseWebSocketOptions) {
  const { userId, onRoundCreated, onRoundLocked, onRevealStarted, onRevealCompleted } = opts;
  const wsRef = useRef<WebSocket | null>(null);
  const retryCount = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [connected, setConnected] = useState(false);

  const handleMessage = useCallback((event: MessageEvent) => {
    try {
      const msg = JSON.parse(event.data) as WsEvent;
      const { type, payload } = msg;

      switch (type as WsEventType) {
        case 'round_created':
          onRoundCreated?.(payload);
          break;
        case 'round_locked':
          onRoundLocked?.(payload);
          break;
        case 'reveal_started':
          onRevealStarted?.(payload);
          break;
        case 'reveal_completed':
          onRevealCompleted?.(payload as WsRevealCompletedPayload);
          break;
        default:
          break;
      }
    } catch {
      // ignore malformed messages
    }
  }, [onRoundCreated, onRoundLocked, onRevealStarted, onRevealCompleted]);

  const connect = useCallback(() => {
    if (!userId) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const url = `${WS_URL}?userId=${encodeURIComponent(userId)}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      retryCount.current = 0;
      console.log('🔌 WS connected');
    };

    ws.onmessage = handleMessage;

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      // Exponential backoff reconnect (up to 5 attempts)
      if (retryCount.current < 5) {
        const delay = Math.min(1000 * 2 ** retryCount.current, 30_000);
        retryCount.current += 1;
        retryTimer.current = setTimeout(connect, delay);
      }
    };

    ws.onerror = (err) => {
      console.warn('WS error:', err);
    };
  }, [userId, handleMessage]);

  useEffect(() => {
    connect();
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  /** Send a ping to keep the connection alive. */
  const ping = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ping' }));
    }
  }, []);

  return { connected, ping };
}
