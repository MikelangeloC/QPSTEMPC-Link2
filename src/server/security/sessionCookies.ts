import type { Request, Response } from 'express';

export const STAFF_SESSION_COOKIE = 'qpstempc_staff_session';
export const MEMBER_SESSION_COOKIE = 'qpstempc_member_session';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function stripDefaultPort(host: string): string {
  const lower = host.trim().toLowerCase();
  if (lower.endsWith(':443')) return lower.slice(0, -4);
  if (lower.endsWith(':80')) return lower.slice(0, -3);
  return lower;
}

function isLoopbackHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const hostname = clean.split(':')[0];
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;

  // Behind TLS-terminating reverse proxies (e.g. Cloud Run + local Nginx), X-Forwarded-Proto
  // may be rewritten to http by the inner hop even though the browser is on HTTPS.
  const origin = String(req.headers.origin || '').trim().toLowerCase();
  if (origin.startsWith('https://')) return true;

  const referer = String(req.headers.referer || '').trim().toLowerCase();
  if (referer.startsWith('https://')) return true;

  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  if (forwardedHost && !isLoopbackHost(forwardedHost)) {
    return true;
  }

  return false;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  cookieName: string,
  token: string,
  ttlHours: number
): void {
  const maxAge = Math.max(60, Math.floor(ttlHours * 3600));
  const https = isHttpsRequest(req);
  const parts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response, cookieName: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${cookieName}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function extractAuthToken(
  req: Request,
  cookieName: string
): { token: string; source: 'bearer' | 'cookie' } | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: 'bearer' };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = (cookies[cookieName] || '').trim();
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  return null;
}

export function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  // Require custom X-Requested-With header for cookie-authenticated mutations
  const xrw = String(req.headers['x-requested-with'] || '').trim();
  if (!xrw) {
    return false;
  }

  // When Origin is present, verify host matches forwarded or direct Host header
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = stripDefaultPort(new URL(origin).host);
      const expectedHost = stripDefaultPort(
        String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]
      );
      if (expectedHost && originHost !== expectedHost) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}
