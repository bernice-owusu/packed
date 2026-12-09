/**
 * Shared security helpers for the serverless + Express API layer.
 *
 * These routes are reachable from the public internet, so every handler should:
 *  - apply security headers
 *  - reject disallowed cross-origin requests
 *  - apply a best-effort per-IP rate limit
 *  - validate and bound request bodies
 *  - verify admin JWTs on privileged routes
 *  - avoid leaking internal error details
 */

export type ApiRequest = {
  method?: string;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: any;
  socket?: { remoteAddress?: string };
};

export type ApiResponse = {
  statusCode: number;
  status?: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json?: (body: any) => void;
  end?: (body?: string) => void;
};

const DEFAULT_BODY_LIMIT_BYTES = 256 * 1024;
const MAX_RATE_BUCKETS = 10_000;

export function sendJson(res: ApiResponse, status: number, body: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const withStatus = res.status(status);
    withStatus.json!(body);
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.end === 'function') {
    res.end(JSON.stringify(body));
  }
}

export function endEmpty(res: ApiResponse, status: number): void {
  res.statusCode = status;
  if (typeof res.end === 'function') res.end();
}

export function applyBaseSecurityHeaders(res: ApiResponse, isApi = true): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (isApi) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  } else {
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
  }
}

function getAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS || '';
  return raw
    .split(',')
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function readHeader(req: ApiRequest, name: string): string {
  const val = req.headers[name];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

/**
 * Same-origin requests are always allowed. Cross-origin requests are only
 * allowed when the exact origin is present in ALLOWED_ORIGINS. Returns
 * 'handled' when the response has already been written (preflight / rejection).
 */
export function handleCors(req: ApiRequest, res: ApiResponse): 'continue' | 'handled' {
  const origin = readHeader(req, 'origin');
  const host = readHeader(req, 'host');
  // Only trust x-forwarded-host on managed Vercel edge where it is platform-set.
  const forwardedHost = process.env.VERCEL === '1' ? readHeader(req, 'x-forwarded-host') : '';

  let allowed = true;

  if (origin) {
    allowed = false;
    try {
      const originHost = new URL(origin).host;
      if ((host && originHost === host) || (forwardedHost && originHost === forwardedHost)) {
        allowed = true;
      }
    } catch {
      allowed = false;
    }
    if (!allowed && getAllowedOrigins().includes(origin.replace(/\/+$/, ''))) {
      allowed = true;
    }
  }

  if (allowed && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    if (!allowed) {
      sendJson(res, 403, { error: 'Origin not allowed' });
      return 'handled';
    }
    endEmpty(res, 204);
    return 'handled';
  }

  if (!allowed) {
    sendJson(res, 403, { error: 'Origin not allowed' });
    return 'handled';
  }

  return 'continue';
}

type Bucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, Bucket>();
let lastPrune = Date.now();

function pruneBuckets(now: number): void {
  if (now - lastPrune < 60_000 && rateBuckets.size < MAX_RATE_BUCKETS) return;
  lastPrune = now;
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(key);
  }
  // Hard cap to prevent memory exhaustion under spoofed key floods.
  while (rateBuckets.size >= MAX_RATE_BUCKETS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (!oldestKey) break;
    rateBuckets.delete(oldestKey);
  }
}

export function getClientIp(req: ApiRequest): string {
  // Prefer Express's trust-proxy-resolved IP or Vercel's platform-injected IP.
  if (process.env.VERCEL === '1') {
    const vercelIp = readHeader(req, 'x-real-ip') || readHeader(req, 'x-vercel-forwarded-for');
    if (vercelIp) return vercelIp.split(',')[0].trim();
  }
  if (req.ip) return req.ip;
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Best-effort in-memory rate limiter. In serverless deployments each instance
 * keeps its own counters, but this still meaningfully blunts abuse.
 * Returns true when the request is allowed.
 */
export function checkRateLimit(
  req: ApiRequest,
  route: string,
  limit: number,
  windowMs = 60_000
): boolean {
  const now = Date.now();
  pruneBuckets(now);
  const key = `${route}:${getClientIp(req)}`;
  const existing = rateBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= limit) return false;
  existing.count += 1;
  return true;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripUnsafeKeys(value: unknown, depth = 0): any {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => stripUnsafeKeys(item, depth + 1));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    out[k] = stripUnsafeKeys(v, depth + 1);
  }
  return out;
}

export function getJsonBody(req: ApiRequest, maxBytes = DEFAULT_BODY_LIMIT_BYTES): any {
  const body = req.body;
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') {
    if (body.length > maxBytes) throw new Error('Payload too large');
    try {
      return stripUnsafeKeys(JSON.parse(body));
    } catch {
      throw new Error('Invalid JSON body');
    }
  }
  if (typeof body === 'object') {
    try {
      if (JSON.stringify(body).length > maxBytes) throw new Error('Payload too large');
    } catch {
      throw new Error('Invalid request body');
    }
    return stripUnsafeKeys(body);
  }
  throw new Error('Invalid request body');
}

export function cleanString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLength);
}

export function isPlainReference(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{4,120}$/.test(value);
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies an admin Supabase Auth JWT sent in Authorization: Bearer <token>.
 * Fails closed when Supabase Auth is configured or when running in production.
 */
export async function verifyAdminRequest(
  req: ApiRequest
): Promise<{ authorized: boolean; status?: number; error?: string }> {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const apiKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl.startsWith('http') || !apiKey) {
    const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
    if (isProd || process.env.GEMINI_API_KEY) {
      return {
        authorized: false,
        status: 503,
        error: 'Admin authentication is not configured on the server.',
      };
    }
    // Local offline dev without Supabase or Gemini API key: allow deterministic local fallback.
    return { authorized: true };
  }

  const authHeader = readHeader(req, 'authorization');
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  if (!match) {
    return {
      authorized: false,
      status: 401,
      error: 'Admin authentication required. Please sign in again.',
    };
  }

  try {
    const resp = await fetchWithTimeout(
      `${supabaseUrl}/auth/v1/user`,
      {
        method: 'GET',
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${match[1]}`,
        },
      },
      8_000
    );

    if (!resp.ok) {
      return {
        authorized: false,
        status: 401,
        error: 'Invalid or expired admin session. Please sign in again.',
      };
    }

    const user = await resp.json().catch(() => null);
    if (!user?.id) {
      return {
        authorized: false,
        status: 401,
        error: 'Admin session could not be verified.',
      };
    }

    return { authorized: true };
  } catch {
    return {
      authorized: false,
      status: 502,
      error: 'Unable to verify admin session right now.',
    };
  }
}

/** Standard response used for all unexpected failures so internals never leak. */
export function serverError(res: ApiResponse, context: string, error: unknown): void {
  console.error(`[${context}]`, error instanceof Error ? error.message : error);
  sendJson(res, 500, { error: 'An unexpected error occurred. Please try again.' });
}
