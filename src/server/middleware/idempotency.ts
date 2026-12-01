import type { NextFunction, Request, Response } from 'express';
import type { AppDb } from '../db/connection.ts';

interface CachedResponse {
  status: number;
  body: unknown;
  expiresAt: number;
}

const TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 1000;
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;

/**
 * Optional idempotency middleware keyed by (actorScope, method, path, X-Idempotency-Key).
 * When `db` is provided, completed responses are persisted in SQLite (`idempotency_keys`)
 * so replay protection survives process restarts (QA-B-005).
 */
export function createIdempotencyGuard(db?: AppDb) {
  const completed = new Map<string, CachedResponse>();
  const inFlight = new Set<string>();
  let lastDbPruneAt = 0;

  function prune(now: number) {
    for (const [k, entry] of completed.entries()) {
      if (entry.expiresAt <= now) {
        completed.delete(k);
      }
    }
    while (completed.size > MAX_ENTRIES) {
      const oldest = completed.keys().next().value;
      if (!oldest) break;
      completed.delete(oldest);
    }
    if (db && now - lastDbPruneAt > 60_000) {
      lastDbPruneAt = now;
      try {
        db.prepare('DELETE FROM idempotency_keys WHERE expires_at <= ?').run(now);
      } catch {
        // Table may not exist in legacy test fixtures
      }
    }
  }

  function loadPersisted(compositeKey: string, now: number): CachedResponse | null {
    if (!db) return null;
    try {
      const row = db
        .prepare('SELECT status_code, body_json, expires_at FROM idempotency_keys WHERE composite_key = ?')
        .get(compositeKey) as { status_code: number; body_json: string; expires_at: number } | undefined;
      if (!row) return null;
      if (row.expires_at <= now) {
        db.prepare('DELETE FROM idempotency_keys WHERE composite_key = ?').run(compositeKey);
        return null;
      }
      return {
        status: row.status_code,
        body: JSON.parse(row.body_json),
        expiresAt: row.expires_at,
      };
    } catch {
      return null;
    }
  }

  function persistResponse(compositeKey: string, entry: CachedResponse) {
    if (!db) return;
    try {
      db.prepare(
        `INSERT INTO idempotency_keys (composite_key, status_code, body_json, expires_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(composite_key) DO UPDATE SET
           status_code = excluded.status_code,
           body_json = excluded.body_json,
           expires_at = excluded.expires_at`
      ).run(compositeKey, entry.status, JSON.stringify(entry.body), entry.expiresAt);
    } catch {
      // Non-fatal fallback to in-memory cache
    }
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const rawKey = String(req.header('x-idempotency-key') || '').trim();
    if (!rawKey) {
      next();
      return;
    }

    if (!KEY_PATTERN.test(rawKey)) {
      res.status(400).json({
        error: 'Invalid X-Idempotency-Key header format (8-128 alphanumeric, dash, dot, colon, or underscore characters).',
        code: 'INVALID_IDEMPOTENCY_KEY',
      });
      return;
    }

    const actorScope = req.user
      ? `staff:${req.user.id}`
      : req.member
        ? `member:${req.member.id}`
        : `ip:${req.clientIp || 'unknown'}`;
    const compositeKey = `${actorScope}:${req.method}:${req.baseUrl}${req.path}:${rawKey}`;

    const now = Date.now();
    prune(now);

    const existing = completed.get(compositeKey) ?? loadPersisted(compositeKey, now);
    if (existing && existing.expiresAt > now) {
      completed.set(compositeKey, existing);
      res.setHeader('X-Idempotency-Replayed', 'true');
      res.status(existing.status).json(existing.body);
      return;
    }

    if (inFlight.has(compositeKey)) {
      res.status(409).json({
        error: 'A request with this idempotency key is already being processed.',
        code: 'IDEMPOTENCY_IN_PROGRESS',
      });
      return;
    }

    inFlight.add(compositeKey);
    const originalJson = res.json.bind(res);
    let recorded = false;

    res.json = ((payload: unknown) => {
      if (!recorded) {
        recorded = true;
        inFlight.delete(compositeKey);
        if (res.statusCode >= 200 && res.statusCode < 500) {
          const entry: CachedResponse = {
            status: res.statusCode,
            body: payload,
            expiresAt: Date.now() + TTL_MS,
          };
          completed.set(compositeKey, entry);
          persistResponse(compositeKey, entry);
        }
      }
      return originalJson(payload);
    }) as Response['json'];

    res.on('close', () => {
      if (!recorded) {
        inFlight.delete(compositeKey);
      }
    });

    next();
  };
}
