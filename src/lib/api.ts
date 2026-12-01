export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/* ------------------ CLIENT-SIDE GET CACHE & DEDUPLICATION ------------------ */

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const DEFAULT_CACHE_TTL_MS = 15_000; // 15s fresh window for instant back-navigation
const MAX_CACHE_ENTRIES = 200;

const staffCache = new Map<string, CacheEntry>();
const staffInFlight = new Map<string, Promise<unknown>>();
let staffCacheEpoch = 0;
const memberCache = new Map<string, CacheEntry>();
const memberInFlight = new Map<string, Promise<unknown>>();
let memberCacheEpoch = 0;

function cacheSet(store: Map<string, CacheEntry>, key: string, data: unknown, ttlMs: number) {
  if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) store.delete(oldestKey);
  }
  store.set(key, { data, expiresAt: Date.now() + ttlMs });
}

export function invalidateApiCache(prefix?: string): void {
  staffCacheEpoch += 1;
  if (!prefix) {
    staffCache.clear();
    staffInFlight.clear();
    return;
  }
  for (const key of staffCache.keys()) {
    if (key.startsWith(prefix)) staffCache.delete(key);
  }
  for (const key of staffInFlight.keys()) {
    if (key.startsWith(prefix)) staffInFlight.delete(key);
  }
}

export function invalidateMemberApiCache(prefix?: string): void {
  memberCacheEpoch += 1;
  if (!prefix) {
    memberCache.clear();
    memberInFlight.clear();
    return;
  }
  for (const key of memberCache.keys()) {
    if (key.startsWith(prefix)) memberCache.delete(key);
  }
  for (const key of memberInFlight.keys()) {
    if (key.startsWith(prefix)) memberInFlight.delete(key);
  }
}

function invalidateCrossNamespaceIfNeeded(path: string): void {
  if (
    path.startsWith('/api/internal/portal-admin/') ||
    path.startsWith('/api/portal/') ||
    path.startsWith('/api/dormitel/') ||
    path.startsWith('/api/loans/') ||
    path.startsWith('/api/applications/')
  ) {
    invalidateMemberApiCache();
  }
}

export interface ApiGetOptions {
  /** Bypass client cache and force a fresh network request */
  fresh?: boolean;
  /** Custom TTL in milliseconds (default 15,000ms) */
  ttlMs?: number;
}

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  if (memoryToken !== token) {
    invalidateApiCache();
  }
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const data = await res.json();
      throw new ApiError(res.status, data.error || 'Request failed', data.code || 'ERROR', data.details);
    }
    throw new ApiError(res.status, res.statusText || 'Request failed');
  }
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  return parseResponse<T>(res);
}

export async function apiGet<T>(path: string, opts?: ApiGetOptions): Promise<T> {
  const shouldCache =
    !opts?.fresh &&
    !path.includes('/jobs/') &&
    !path.includes('/api/auth/me');

  if (shouldCache) {
    const cached = staffCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existing = staffInFlight.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const startEpoch = staffCacheEpoch;
  const staleCached = shouldCache ? staffCache.get(path) : undefined;
  const reqPromise = apiRequest<T>(path, { method: 'GET' })
    .then((data) => {
      if (shouldCache && startEpoch === staffCacheEpoch) {
        cacheSet(staffCache, path, data, opts?.ttlMs ?? DEFAULT_CACHE_TTL_MS);
      }
      return data;
    })
    .catch((err) => {
      if (
        staleCached &&
        startEpoch === staffCacheEpoch &&
        ((typeof navigator !== 'undefined' && navigator.onLine === false) || err instanceof TypeError)
      ) {
        return staleCached.data as T;
      }
      throw err;
    })
    .finally(() => {
      if (staffInFlight.get(path) === reqPromise) {
        staffInFlight.delete(path);
      }
    });

  if (shouldCache) {
    staffInFlight.set(path, reqPromise);
  }
  return reqPromise;
}

export async function apiPost<T>(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const res = await apiRequest<T>(path, {
    method: 'POST',
    headers: extraHeaders,
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  // Keep read cache fresh after any state-changing POST (except read-only audience previews and passive recent-page logging)
  if (!path.includes('/preview') && path !== '/api/auth/recent-pages') {
    invalidateApiCache();
    invalidateCrossNamespaceIfNeeded(path);
  }
  return res;
}

export async function apiPatch<T>(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const res = await apiRequest<T>(path, {
    method: 'PATCH',
    headers: extraHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  invalidateApiCache();
  invalidateCrossNamespaceIfNeeded(path);
  return res;
}

export async function apiPut<T>(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const res = await apiRequest<T>(path, {
    method: 'PUT',
    headers: extraHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  invalidateApiCache();
  invalidateCrossNamespaceIfNeeded(path);
  return res;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await apiRequest<T>(path, { method: 'DELETE' });
  invalidateApiCache();
  invalidateCrossNamespaceIfNeeded(path);
  return res;
}

export async function apiDownloadBlob(path: string): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { method: 'GET', credentials: 'same-origin', headers });
  if (!res.ok) {
    await parseResponse(res);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  return {
    blob,
    filename: match ? match[1] : 'download',
    mimeType: res.headers.get('content-type') || blob.type,
  };
}

/* --------------------- ISOLATED MEMBER PORTAL API CLIENT -------------------- */

let memberMemoryToken: string | null = null;

export function setMemberAuthToken(token: string | null): void {
  if (memberMemoryToken !== token) {
    invalidateMemberApiCache();
  }
  memberMemoryToken = token;
}

export function getMemberAuthToken(): string | null {
  return memberMemoryToken;
}

export async function memberApiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memberMemoryToken) {
    headers.set('Authorization', `Bearer ${memberMemoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  return parseResponse<T>(res);
}

export function memberApiGet<T>(path: string, opts?: ApiGetOptions): Promise<T> {
  const shouldCache = !opts?.fresh && !path.includes('/auth/me');
  if (shouldCache) {
    const cached = memberCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.data as T);
    }
    const existing = memberInFlight.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const startEpoch = memberCacheEpoch;
  const reqPromise = memberApiRequest<T>(path, { method: 'GET' })
    .then((data) => {
      if (shouldCache && startEpoch === memberCacheEpoch) {
        cacheSet(memberCache, path, data, opts?.ttlMs ?? DEFAULT_CACHE_TTL_MS);
      }
      return data;
    })
    .finally(() => {
      if (memberInFlight.get(path) === reqPromise) {
        memberInFlight.delete(path);
      }
    });

  if (shouldCache) {
    memberInFlight.set(path, reqPromise);
  }
  return reqPromise;
}

export async function memberApiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await memberApiRequest<T>(path, {
    method: 'POST',
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  invalidateMemberApiCache();
  return res;
}

export async function memberApiPatch<T>(path: string, body?: unknown): Promise<T> {
  const res = await memberApiRequest<T>(path, {
    method: 'PATCH',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  invalidateMemberApiCache();
  return res;
}

export async function memberApiPut<T>(path: string, body?: unknown): Promise<T> {
  const res = await memberApiRequest<T>(path, {
    method: 'PUT',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  invalidateMemberApiCache();
  return res;
}

export async function memberApiDelete<T>(path: string): Promise<T> {
  const res = await memberApiRequest<T>(path, { method: 'DELETE' });
  invalidateMemberApiCache();
  return res;
}

export async function memberApiDownloadBlob(path: string): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memberMemoryToken) {
    headers.set('Authorization', `Bearer ${memberMemoryToken}`);
  }
  const res = await fetch(path, { method: 'GET', credentials: 'same-origin', headers });
  if (!res.ok) {
    await parseResponse(res);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  return {
    blob,
    filename: match ? match[1] : 'download',
    mimeType: res.headers.get('content-type') || blob.type,
  };
}
