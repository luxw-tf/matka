// Uses the browser's built-in WebCrypto API (window.crypto.subtle) — no Node import needed
import type {
  BackendRound,
  RevealResult,
  VerificationResult,
} from '../types/game';


// ─── Config ───────────────────────────────────────────────────────────────────

const BASE_URL = '/api'; // Vite proxy routes /api → http://localhost:3001/api
const HMAC_SECRET = import.meta.env.VITE_HMAC_SECRET ?? 'matka_dev_hmac_secret_change_in_prod_32chars_min';

// ─── HMAC Request Signing ─────────────────────────────────────────────────────

async function signBody(body: string): Promise<string> {
  // Use WebCrypto API (available in browser)
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(HMAC_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Request ID (replay prevention) ──────────────────────────────────────────

function generateRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Core Fetch Wrapper ───────────────────────────────────────────────────────

interface FetchOptions {
  method?: string;
  body?: Record<string, unknown>;
  token?: string | null;
}

async function apiFetch<T>(path: string, opts: FetchOptions = {}): Promise<T> {
  const { method = 'GET', body, token } = opts;
  const bodyStr = body ? JSON.stringify(body) : undefined;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Request-ID': generateRequestId(),
  };

  if (token) headers['Authorization'] = `Bearer ${token}`;

  // Sign the request body (HMAC) if body present
  if (bodyStr) {
    headers['X-Request-Sig'] = await signBody(bodyStr);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: bodyStr,
  });

  const data = await res.json();

  if (!res.ok) {
    const err = new Error(data?.error ?? `HTTP ${res.status}`);
    (err as Error & { code?: string }).code = data?.code;
    throw err;
  }

  return data as T;
}

// ─── Auth API ─────────────────────────────────────────────────────────────────

export async function fetchToken(walletPubkey: string): Promise<string> {
  const data = await apiFetch<{ token: string }>('/auth/token', {
    method: 'POST',
    body: { walletPubkey },
  });
  return data.token;
}

// ─── Game API ─────────────────────────────────────────────────────────────────

export async function apiStartRound(
  clientSeed: string,
  nonce: number,
  token: string
): Promise<BackendRound> {
  return apiFetch<BackendRound>('/game/start', {
    method: 'POST',
    body: { clientSeed, nonce },
    token,
  });
}

export async function apiLockRound(
  roundId: string,
  selectedCard: number,
  nonce: number,
  token: string
): Promise<{ roundId: string; status: string; locked: boolean }> {
  return apiFetch('/game/lock', {
    method: 'POST',
    body: { roundId, selectedCard, nonce },
    token,
  });
}

export async function apiReveal(
  roundId: string,
  nonce: number,
  token: string
): Promise<RevealResult> {
  return apiFetch<RevealResult>('/game/reveal', {
    method: 'POST',
    body: { roundId, nonce },
    token,
  });
}

export async function apiVerifyRound(roundId: string): Promise<VerificationResult> {
  return apiFetch<VerificationResult>(`/game/verify/${roundId}`);
}

export async function apiGetRound(roundId: string, token: string): Promise<BackendRound> {
  return apiFetch<BackendRound>(`/game/round/${roundId}`, { token });
}
