export interface QueuedOfflineAction {
  id: string;
  idempotencyKey: string;
  method: 'POST' | 'PATCH' | 'PUT';
  path: string;
  body?: unknown;
  label: string;
  queuedAt: string;
  attempts: number;
}

export interface FlushQueueResult {
  flushed: number;
  dropped: number;
  remaining: number;
  authPaused?: boolean;
}

export interface OfflineQueueCorruptionState {
  scope: string;
  detectedAt: string;
  reason: string;
}

const STORAGE_PREFIX = 'qpstempc_offline_queue:';
const KEY_STORAGE_PREFIX = 'qpstempc_offline_key_v2:';
const CORRUPT_QUARANTINE_PREFIX = 'qpstempc_offline_quarantine:';
const LOCK_PREFIX = 'qpstempc_offline_lock:';
const SEALED_PREFIX_V2 = 'qps_aesgcm_v2:';
const MAX_QUEUE_ITEMS = 50;
const MAX_RETRY_ATTEMPTS = 5;
const FLUSH_LOCK_TTL_MS = 15_000;

let activeScope = 'staff';
let lastDroppedLabels: string[] = [];
const tabInstanceId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * In-memory working cache per scope synchronized with Web Crypto AES-256-GCM
 * encrypted browser storage.
 *
 * SECURITY BOUNDARY (Honest Threat Model):
 * - Uses standard Web Crypto AES-256-GCM (256-bit random key + 96-bit random IV
 *   per write + scope-bound AAD) with key material stored in tab-scoped sessionStorage.
 * - Survives page refresh and JS module reloads within the active browser session.
 * - Automatically expires on tab closure (protecting shared cooperative workstations)
 *   and is explicitly purged (both ciphertext AND key) upon staff/member logout.
 * - Prevents casual plaintext PII inspection in raw storage, accidental telemetry
 *   dumps, cross-scope ciphertext transplant, and silent storage tampering (GCM tag).
 * - DOES NOT protect against malicious JavaScript (XSS) executing within the same
 *   application origin, because same-origin scripts can access sessionStorage and
 *   Web Crypto APIs. XSS prevention relies on CSP, safe React bindings, and HttpOnly cookies.
 */
const memoryQueueByScope = new Map<string, QueuedOfflineAction[]>();
const hydratedScopes = new Set<string>();
const corruptionByScope = new Map<string, OfflineQueueCorruptionState>();
const pendingOpByScope = new Map<string, Promise<void>>();
const importedKeyCache = new Map<string, { rawBase64: string; key: CryptoKey }>();

type QueueListener = () => void;
const listeners = new Set<QueueListener>();

function emitQueueChange() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore listener error
    }
  }
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  length?: number;
  key?: (index: number) => string | null;
}

/**
 * Uses tab-scoped sessionStorage in browsers (never persists sensitive payloads to localStorage).
 * Falls back to localStorage ONLY in headless test mocks that omit sessionStorage.
 */
function getPrimaryStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  if (window.sessionStorage) return window.sessionStorage;
  if (window.localStorage) return window.localStorage;
  return null;
}

function getLockStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  if (window.localStorage) return window.localStorage;
  if (window.sessionStorage) return window.sessionStorage;
  return null;
}

function purgeLegacyLocalStorageKey(key: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !window.sessionStorage) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage restrictions
  }
}

function resolveScope(scope?: string): string {
  const s = (scope ?? activeScope).trim();
  return s || 'staff';
}

function getStorageKey(scope?: string): string {
  return `${STORAGE_PREFIX}${resolveScope(scope)}`;
}

function getKeyStorageKey(scope?: string): string {
  return `${KEY_STORAGE_PREFIX}${resolveScope(scope)}`;
}

function getQuarantineKey(scope?: string): string {
  return `${CORRUPT_QUARANTINE_PREFIX}${resolveScope(scope)}`;
}

function getLockKey(scope?: string): string {
  return `${LOCK_PREFIX}${resolveScope(scope)}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    const out = new Uint8Array(new ArrayBuffer(buf.byteLength));
    out.set(buf);
    return out;
  }
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

async function getOrCreateScopeCryptoKey(scopeKey: string, createIfMissing: boolean): Promise<CryptoKey | null> {
  const subtle = getSubtleCrypto();
  const storage = getPrimaryStorage();
  if (!subtle || !storage) return null;

  const keySlot = getKeyStorageKey(scopeKey);
  const existingB64 = storage.getItem(keySlot);

  if (existingB64) {
    const cached = importedKeyCache.get(scopeKey);
    if (cached && cached.rawBase64 === existingB64) {
      return cached.key;
    }
    try {
      const rawBytes = base64ToBytes(existingB64);
      if (rawBytes.byteLength !== 32) return null;
      const key = await subtle.importKey('raw', rawBytes, { name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
      importedKeyCache.set(scopeKey, { rawBase64: existingB64, key });
      return key;
    } catch {
      return null;
    }
  }

  if (!createIfMissing) return null;

  const rawBytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(rawBytes);
  const rawB64 = bytesToBase64(rawBytes);
  const key = await subtle.importKey('raw', rawBytes, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  try {
    storage.setItem(keySlot, rawB64);
  } catch {
    // ignore quota errors
  }
  importedKeyCache.set(scopeKey, { rawBase64: rawB64, key });
  return key;
}

async function sealQueuePayloadAesGcm(plaintext: string, scopeKey: string): Promise<string | null> {
  const subtle = getSubtleCrypto();
  if (!subtle) return null;
  const key = await getOrCreateScopeCryptoKey(scopeKey, true);
  if (!key) return null;

  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const encoder = new TextEncoder();
  const aad = encoder.encode(`qpstempc-offline-v2:${scopeKey}`);
  const plainBytes = encoder.encode(plaintext);

  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plainBytes);
  const cipherBytes = new Uint8Array(cipherBuf);
  return `${SEALED_PREFIX_V2}${bytesToBase64(iv)}.${bytesToBase64(cipherBytes)}`;
}

async function unsealQueuePayloadAesGcm(
  raw: string,
  scopeKey: string
): Promise<{ ok: true; plaintext: string } | { ok: false; reason: string }> {
  if (!raw.startsWith(SEALED_PREFIX_V2)) {
    return { ok: false, reason: 'Unrecognized or legacy offline queue format (AES-GCM v2 required).' };
  }
  const rest = raw.slice(SEALED_PREFIX_V2.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) {
    return { ok: false, reason: 'Malformed encrypted offline queue envelope.' };
  }
  const subtle = getSubtleCrypto();
  if (!subtle) {
    return { ok: false, reason: 'Web Crypto API unavailable for decrypting offline queue.' };
  }
  const key = await getOrCreateScopeCryptoKey(scopeKey, false);
  if (!key) {
    return { ok: false, reason: 'Session encryption key missing or expired; stored offline entries could not be unlocked.' };
  }
  try {
    const iv = base64ToBytes(rest.slice(0, dotIdx));
    const cipherBytes = base64ToBytes(rest.slice(dotIdx + 1));
    if (iv.byteLength !== 12 || cipherBytes.byteLength < 16) {
      return { ok: false, reason: 'Invalid AES-GCM IV or truncated ciphertext.' };
    }
    const aad = new TextEncoder().encode(`qpstempc-offline-v2:${scopeKey}`);
    const plainBuf = await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, cipherBytes);
    return { ok: true, plaintext: new TextDecoder().decode(plainBuf) };
  } catch {
    return { ok: false, reason: 'AES-GCM authentication failed — offline queue entry is corrupted or tampered.' };
  }
}

function validateQueuedActionShape(value: unknown): value is QueuedOfflineAction {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    typeof v.idempotencyKey === 'string' &&
    v.idempotencyKey.length > 0 &&
    (v.method === 'POST' || v.method === 'PATCH' || v.method === 'PUT') &&
    typeof v.path === 'string' &&
    v.path.startsWith('/') &&
    typeof v.label === 'string' &&
    typeof v.queuedAt === 'string' &&
    typeof v.attempts === 'number' &&
    Number.isFinite(v.attempts)
  );
}

async function readStoredQueueInternal(scopeKey: string): Promise<{
  items: QueuedOfflineAction[];
  corrupted: boolean;
}> {
  const storage = getPrimaryStorage();
  if (!storage) return { items: [], corrupted: false };
  const key = getStorageKey(scopeKey);
  purgeLegacyLocalStorageKey(key);
  const raw = storage.getItem(key);
  if (!raw) {
    corruptionByScope.delete(scopeKey);
    return { items: [], corrupted: false };
  }

  const unsealed = await unsealQueuePayloadAesGcm(raw, scopeKey);
  if (!unsealed.ok) {
    // Quarantine unreadable payload instead of silently deleting it
    try {
      storage.setItem(getQuarantineKey(scopeKey), raw);
    } catch {
      // ignore storage quota errors
    }
    corruptionByScope.set(scopeKey, {
      scope: scopeKey,
      detectedAt: new Date().toISOString(),
      reason: unsealed.reason,
    });
    return { items: [], corrupted: true };
  }

  try {
    const parsed = JSON.parse(unsealed.plaintext);
    if (!Array.isArray(parsed)) {
      throw new Error('Offline queue payload is not an array.');
    }
    const validItems = parsed.filter(validateQueuedActionShape);
    if (validItems.length !== parsed.length) {
      corruptionByScope.set(scopeKey, {
        scope: scopeKey,
        detectedAt: new Date().toISOString(),
        reason: 'One or more queued offline items had an invalid structure and were excluded.',
      });
    } else {
      corruptionByScope.delete(scopeKey);
    }
    return { items: validItems, corrupted: validItems.length !== parsed.length };
  } catch {
    try {
      storage.setItem(getQuarantineKey(scopeKey), raw);
    } catch {
      // ignore
    }
    corruptionByScope.set(scopeKey, {
      scope: scopeKey,
      detectedAt: new Date().toISOString(),
      reason: 'Decrypted offline queue JSON could not be parsed.',
    });
    return { items: [], corrupted: true };
  }
}

async function writeStoredQueueInternal(scopeKey: string, items: QueuedOfflineAction[]): Promise<void> {
  const storage = getPrimaryStorage();
  if (!storage) return;
  const key = getStorageKey(scopeKey);
  purgeLegacyLocalStorageKey(key);
  try {
    if (items.length === 0) {
      storage.removeItem(key);
    } else {
      const trimmed = items.slice(-MAX_QUEUE_ITEMS);
      const sealed = await sealQueuePayloadAesGcm(JSON.stringify(trimmed), scopeKey);
      if (sealed) {
        storage.setItem(key, sealed);
      }
    }
  } catch {
    // ignore storage quota errors
  }
}

function enqueueSerializedOp(scopeKey: string, fn: () => Promise<void>): Promise<void> {
  const prev = pendingOpByScope.get(scopeKey) ?? Promise.resolve();
  const next = prev
    .catch(() => {
      // continue chain after prior failure
    })
    .then(fn);
  pendingOpByScope.set(scopeKey, next);
  void next.finally(() => {
    if (pendingOpByScope.get(scopeKey) === next) {
      pendingOpByScope.delete(scopeKey);
    }
  });
  return next;
}

function mergeActionLists(
  persisted: QueuedOfflineAction[],
  inMemory: QueuedOfflineAction[]
): QueuedOfflineAction[] {
  const seen = new Set<string>();
  const merged: QueuedOfflineAction[] = [];
  for (const item of persisted) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  for (const item of inMemory) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged.slice(-MAX_QUEUE_ITEMS);
}

/**
 * Awaits all in-flight asynchronous Web Crypto AES-GCM persistence writes for `scope`.
 */
export async function waitForOfflineQueueSync(scope?: string): Promise<void> {
  const scopeKey = resolveScope(scope);
  const pending = pendingOpByScope.get(scopeKey);
  if (pending) {
    await pending;
  }
}

/**
 * Hydrates and decrypts persisted AES-256-GCM queue entries from sessionStorage into memory.
 * Call on app boot / reload (also automatically invoked by `flushOfflineQueue` and `setActiveOfflineScope`).
 */
export async function hydrateOfflineQueue(scope?: string): Promise<QueuedOfflineAction[]> {
  const scopeKey = resolveScope(scope);
  await enqueueSerializedOp(scopeKey, async () => {
    const { items } = await readStoredQueueInternal(scopeKey);
    const existingMem = memoryQueueByScope.get(scopeKey) ?? [];
    const merged = hydratedScopes.has(scopeKey)
      ? existingMem
      : mergeActionLists(items, existingMem);
    hydratedScopes.add(scopeKey);
    memoryQueueByScope.set(scopeKey, merged);
    if (existingMem.length > 0 && merged.length !== items.length) {
      await writeStoredQueueInternal(scopeKey, merged);
    }
    emitQueueChange();
  });
  return [...(memoryQueueByScope.get(scopeKey) ?? [])];
}

/**
 * Async queue accessor guaranteed to decrypt & recover persisted items after page refresh
 * or complete application module reload.
 */
export async function getOfflineQueueAsync(scope?: string): Promise<QueuedOfflineAction[]> {
  const scopeKey = resolveScope(scope);
  await waitForOfflineQueueSync(scopeKey);
  if (!hydratedScopes.has(scopeKey)) {
    return hydrateOfflineQueue(scopeKey);
  }
  return [...(memoryQueueByScope.get(scopeKey) ?? [])];
}

export function getOfflineQueueCorruptionError(scope?: string): OfflineQueueCorruptionState | null {
  return corruptionByScope.get(resolveScope(scope)) ?? null;
}

export function dismissOfflineQueueCorruptionError(scope?: string): void {
  const scopeKey = resolveScope(scope);
  corruptionByScope.delete(scopeKey);
  const storage = getPrimaryStorage();
  if (storage) {
    try {
      storage.removeItem(getQuarantineKey(scopeKey));
    } catch {
      // ignore
    }
  }
  emitQueueChange();
}

export function setActiveOfflineScope(scope: string): void {
  const next = scope.trim() || 'staff';
  if (next !== activeScope) {
    activeScope = next;
    lastDroppedLabels = [];
    void hydrateOfflineQueue(next);
    emitQueueChange();
  }
}

export function getActiveOfflineScope(): string {
  return activeScope;
}

export function getLastDroppedOfflineLabels(): string[] {
  return lastDroppedLabels;
}

export function clearLastDroppedOfflineLabels(): void {
  if (lastDroppedLabels.length > 0) {
    lastDroppedLabels = [];
    emitQueueChange();
  }
}

export function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err && typeof err === 'object') {
    const name = String((err as { name?: unknown }).name || '');
    if (name === 'AbortError' || name === 'TimeoutError') {
      return true;
    }
    if ('message' in err) {
      const msg = String((err as { message?: unknown }).message || '').toLowerCase();
      if (
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('load failed') ||
        msg.includes('aborted')
      ) {
        return true;
      }
    }
  }
  return false;
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const status = (err as { status?: unknown }).status;
  return typeof status === 'number' && Number.isFinite(status) ? status : null;
}

/**
 * Classifies errors during offline queue replay (QA-C-007):
 * - 'retry': network offline, AbortError, 408, 429, 5xx (preserve item in FIFO order)
 * - 'auth_pause': 401 Unauthorized (preserve item safely until user re-authenticates; cleared on logout)
 * - 'drop': permanent 4xx validation/permission rejections (400, 403, 404, 409, 422, generic non-HTTP errors)
 */
export function classifyOfflineReplayError(err: unknown): 'retry' | 'auth_pause' | 'drop' {
  if (isNetworkOfflineError(err)) return 'retry';
  const status = extractHttpStatus(err);
  if (status === 401) return 'auth_pause';
  if (status === 408 || status === 429 || (status !== null && status >= 500 && status <= 599)) {
    return 'retry';
  }
  return 'drop';
}

/**
 * Synchronous queue reader for React state & UI badges.
 * If this module instance has not yet hydrated from AES-GCM storage, triggers background
 * hydration immediately so subscribers re-render with recovered entries as soon as Web Crypto resolves.
 */
export function getOfflineQueue(scope?: string): QueuedOfflineAction[] {
  const scopeKey = resolveScope(scope);
  if (!hydratedScopes.has(scopeKey)) {
    const storage = getPrimaryStorage();
    if (storage && storage.getItem(getStorageKey(scopeKey))) {
      void hydrateOfflineQueue(scopeKey);
    }
  }
  return [...(memoryQueueByScope.get(scopeKey) ?? [])];
}

export function enqueueOfflineAction(
  action: Omit<QueuedOfflineAction, 'id' | 'idempotencyKey' | 'queuedAt' | 'attempts'> & {
    idempotencyKey?: string;
  },
  scope?: string
): QueuedOfflineAction {
  const scopeKey = resolveScope(scope);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const item: QueuedOfflineAction = {
    ...action,
    id,
    idempotencyKey: action.idempotencyKey || `offline-${id}`,
    queuedAt: new Date().toISOString(),
    attempts: 0,
  };

  const currentMem = [...(memoryQueueByScope.get(scopeKey) ?? []), item].slice(-MAX_QUEUE_ITEMS);
  memoryQueueByScope.set(scopeKey, currentMem);
  emitQueueChange();

  void enqueueSerializedOp(scopeKey, async () => {
    let base: QueuedOfflineAction[];
    if (!hydratedScopes.has(scopeKey)) {
      const { items } = await readStoredQueueInternal(scopeKey);
      hydratedScopes.add(scopeKey);
      base = mergeActionLists(items, memoryQueueByScope.get(scopeKey) ?? []);
    } else {
      base = [...(memoryQueueByScope.get(scopeKey) ?? [])];
    }
    memoryQueueByScope.set(scopeKey, base);
    await writeStoredQueueInternal(scopeKey, base);
    emitQueueChange();
  });

  return item;
}

export function removeOfflineAction(id: string, scope?: string): void {
  const scopeKey = resolveScope(scope);
  const next = (memoryQueueByScope.get(scopeKey) ?? []).filter((item) => item.id !== id);
  memoryQueueByScope.set(scopeKey, next);
  emitQueueChange();

  void enqueueSerializedOp(scopeKey, async () => {
    if (!hydratedScopes.has(scopeKey)) {
      const { items } = await readStoredQueueInternal(scopeKey);
      hydratedScopes.add(scopeKey);
      const filtered = mergeActionLists(items, memoryQueueByScope.get(scopeKey) ?? []).filter(
        (item) => item.id !== id
      );
      memoryQueueByScope.set(scopeKey, filtered);
      await writeStoredQueueInternal(scopeKey, filtered);
    } else {
      await writeStoredQueueInternal(scopeKey, memoryQueueByScope.get(scopeKey) ?? []);
    }
    emitQueueChange();
  });
}

export function clearOfflineQueue(scope?: string): void {
  const scopeKey = resolveScope(scope);
  const key = getStorageKey(scopeKey);
  const keySlot = getKeyStorageKey(scopeKey);
  const quarantineSlot = getQuarantineKey(scopeKey);
  purgeLegacyLocalStorageKey(key);
  purgeLegacyLocalStorageKey(keySlot);

  memoryQueueByScope.set(scopeKey, []);
  hydratedScopes.add(scopeKey);
  corruptionByScope.delete(scopeKey);
  importedKeyCache.delete(scopeKey);

  const storage = getPrimaryStorage();
  if (storage) {
    try {
      storage.removeItem(key);
      storage.removeItem(keySlot);
      storage.removeItem(quarantineSlot);
    } catch {
      // ignore
    }
  }
  emitQueueChange();

  void enqueueSerializedOp(scopeKey, async () => {
    const s = getPrimaryStorage();
    if (s) {
      try {
        s.removeItem(key);
        s.removeItem(keySlot);
        s.removeItem(quarantineSlot);
      } catch {
        // ignore
      }
    }
  });
}

/**
 * Clears all offline queue ciphertexts, AES-GCM keys, and quarantined payloads matching a prefix
 * (e.g., on member or staff logout).
 */
export function clearAllOfflineQueuesForPrefix(scopePrefix: string): void {
  const prefixes = [
    `${STORAGE_PREFIX}${scopePrefix}`,
    `${KEY_STORAGE_PREFIX}${scopePrefix}`,
    `${CORRUPT_QUARANTINE_PREFIX}${scopePrefix}`,
  ];

  for (const k of Array.from(memoryQueueByScope.keys())) {
    if (k === scopePrefix || k.startsWith(`${scopePrefix}:`) || k.startsWith(scopePrefix)) {
      memoryQueueByScope.delete(k);
      hydratedScopes.delete(k);
      corruptionByScope.delete(k);
      importedKeyCache.delete(k);
    }
  }

  if (typeof window !== 'undefined') {
    for (const store of [window.sessionStorage, window.localStorage]) {
      if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') continue;
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (
            k &&
            prefixes.some(
              (fullPrefix) =>
                k === fullPrefix || k.startsWith(`${fullPrefix}:`) || k.startsWith(fullPrefix)
            )
          ) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          store.removeItem(k);
        }
      } catch {
        // ignore storage restrictions
      }
    }
  }
  lastDroppedLabels = [];
  emitQueueChange();
}

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function tryAcquireCrossTabLock(scope?: string): boolean {
  const lockStore = getLockStorage();
  if (!lockStore) return true;
  const lockKey = getLockKey(scope);
  const now = Date.now();
  try {
    const existingRaw = lockStore.getItem(lockKey);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as { owner?: string; expiresAt?: number };
      if (parsed.owner && parsed.owner !== tabInstanceId && (parsed.expiresAt ?? 0) > now) {
        return false;
      }
    }
    lockStore.setItem(
      lockKey,
      JSON.stringify({ owner: tabInstanceId, expiresAt: now + FLUSH_LOCK_TTL_MS })
    );
    const verifyRaw = lockStore.getItem(lockKey);
    if (!verifyRaw) return true;
    const verified = JSON.parse(verifyRaw) as { owner?: string };
    return verified.owner === tabInstanceId;
  } catch {
    return true;
  }
}

function releaseCrossTabLock(scope?: string): void {
  const lockStore = getLockStorage();
  if (!lockStore) return;
  const lockKey = getLockKey(scope);
  try {
    const existingRaw = lockStore.getItem(lockKey);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as { owner?: string };
      if (parsed.owner === tabInstanceId) {
        lockStore.removeItem(lockKey);
      }
    }
  } catch {
    // ignore
  }
}

const activeFlushesByScope = new Set<string>();

export async function flushOfflineQueue(
  executor: (item: QueuedOfflineAction) => Promise<void>,
  scope?: string
): Promise<FlushQueueResult> {
  const scopeKey = resolveScope(scope);
  if (activeFlushesByScope.has(scopeKey)) {
    return { flushed: 0, dropped: 0, remaining: getOfflineQueue(scopeKey).length };
  }
  activeFlushesByScope.add(scopeKey);

  let crossTabLockAcquired = false;
  let flushed = 0;
  let dropped = 0;
  let authPaused = false;
  const droppedLabels: string[] = [];
  const removedIds = new Set<string>();
  const updatedAttempts = new Map<string, number>();

  try {
    // Always hydrate & settle any pending async encryption writes before reading FIFO queue
    const initial = await getOfflineQueueAsync(scopeKey);
    if (initial.length === 0) {
      return { flushed: 0, dropped: 0, remaining: 0 };
    }
    if (!tryAcquireCrossTabLock(scopeKey)) {
      return { flushed: 0, dropped: 0, remaining: initial.length };
    }
    crossTabLockAcquired = true;
    for (let i = 0; i < initial.length; i++) {
      const item = initial[i];
      try {
        await executor(item);
        flushed += 1;
        removedIds.add(item.id);
      } catch (err) {
        const classification = classifyOfflineReplayError(err);
        if (classification === 'auth_pause') {
          authPaused = true;
          // Pause replay without dropping or consuming retry budget until re-authenticated
          break;
        }
        if (classification === 'retry') {
          const nextAttempts = item.attempts + 1;
          if (nextAttempts >= MAX_RETRY_ATTEMPTS) {
            dropped += 1;
            removedIds.add(item.id);
            droppedLabels.push(item.label || `${item.method} ${item.path}`);
          } else {
            updatedAttempts.set(item.id, nextAttempts);
          }
          // Stop replaying and preserve FIFO order until connectivity/server stabilizes
          break;
        }
        // Permanent 4xx validation/permission rejection — drop after recording label for user feedback
        dropped += 1;
        removedIds.add(item.id);
        droppedLabels.push(item.label || `${item.method} ${item.path}`);
      }
    }

    if (droppedLabels.length > 0) {
      lastDroppedLabels = [...lastDroppedLabels, ...droppedLabels].slice(-10);
    }

    // Wait for any mid-flush enqueue persistence ops, then merge atomically so mid-flush items are never lost
    await waitForOfflineQueueSync(scopeKey);
    let finalRemaining = 0;
    await enqueueSerializedOp(scopeKey, async () => {
      const latest = memoryQueueByScope.get(scopeKey) ?? [];
      const merged: QueuedOfflineAction[] = [];
      for (const item of latest) {
        if (removedIds.has(item.id)) continue;
        const bumped = updatedAttempts.get(item.id);
        merged.push(bumped !== undefined ? { ...item, attempts: bumped } : item);
      }
      memoryQueueByScope.set(scopeKey, merged);
      await writeStoredQueueInternal(scopeKey, merged);
      finalRemaining = merged.length;
      emitQueueChange();
    });

    return authPaused
      ? { flushed, dropped, remaining: finalRemaining, authPaused: true }
      : { flushed, dropped, remaining: finalRemaining };
  } finally {
    activeFlushesByScope.delete(scopeKey);
    if (crossTabLockAcquired) {
      releaseCrossTabLock(scopeKey);
    }
  }
}
