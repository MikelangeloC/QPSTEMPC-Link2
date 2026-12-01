import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function attachBrowserGlobals(opts: {
  localStorage?: MemoryStorage;
  sessionStorage?: MemoryStorage;
} = {}) {
  const local = opts.localStorage ?? new MemoryStorage();
  const session = opts.sessionStorage ?? new MemoryStorage();
  const listeners = new Map<string, Set<EventListener>>();

  const mockWindow = {
    localStorage: local,
    sessionStorage: session,
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev: Event) => {
      for (const fn of listeners.get(ev.type) ?? []) {
        fn(ev);
      }
      return true;
    },
  };

  Object.defineProperty(globalThis, 'window', {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: local,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: session,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
    writable: true,
  });

  return { local, session, mockWindow };
}

describe('WP-1: Offline Queue AES-256-GCM Security, Persistence Across Reload & Replay Reliability (QA-FG-001)', () => {
  const originalWindow = globalThis.window;
  const originalLocal = globalThis.localStorage;
  const originalSession = globalThis.sessionStorage;
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
    }
    if (originalLocal === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', { value: originalLocal, configurable: true, writable: true });
    }
    if (originalSession === undefined) {
      delete (globalThis as Record<string, unknown>).sessionStorage;
    } else {
      Object.defineProperty(globalThis, 'sessionStorage', { value: originalSession, configurable: true, writable: true });
    }
    if (originalNavigator === undefined) {
      delete (globalThis as Record<string, unknown>).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true, writable: true });
    }
  });

  it('Scenario 1: encrypts queued mutations with AES-256-GCM (zero plaintext PII in storage) and replays cleanly', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:77');

    const item = oq.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Confidential Payroll Audit', memberMobile: '09171234567' },
      label: 'Create Confidential Task',
    });
    expect(item.idempotencyKey).toBeTruthy();
    await oq.waitForOfflineQueueSync('staff:77');

    const rawCipher = session.getItem('qpstempc_offline_queue:staff:77') ?? '';
    expect(rawCipher.startsWith('qps_aesgcm_v2:')).toBe(true);
    expect(rawCipher).not.toContain('Confidential Payroll Audit');
    expect(rawCipher).not.toContain('09171234567');
    expect(local.length).toBe(0); // Never persists sensitive payloads in localStorage

    const keyStored = session.getItem('qpstempc_offline_key_v2:staff:77');
    expect(keyStored).toBeTruthy();

    const replayedKeys: string[] = [];
    const result = await oq.flushOfflineQueue(async (queued) => {
      replayedKeys.push(queued.idempotencyKey);
    });
    expect(result.flushed).toBe(1);
    expect(result.dropped).toBe(0);
    expect(result.remaining).toBe(0);
    expect(replayedKeys).toEqual([item.idempotencyKey]);
    expect(oq.getOfflineQueue()).toHaveLength(0);
  });

  it('Scenario 2: survives full browser page refresh / module reload in the same tab without silent data loss', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq1 = await import('../src/lib/offlineQueue.ts');
    oq1.setActiveOfflineScope('member:501');

    const queuedA = oq1.enqueueOfflineAction({
      method: 'POST',
      path: '/api/portal/me/conversations/9/messages',
      body: { body: 'Submitted my DepEd payslip offline' },
      label: 'Reply to Loans Inquiry',
    });
    const queuedB = oq1.enqueueOfflineAction({
      method: 'PATCH',
      path: '/api/portal/me/profile',
      body: { preferredBranch: 'Lucena Main' },
      label: 'Update Preferred Branch',
    });
    await oq1.waitForOfflineQueueSync('member:501');

    // Simulate full browser page reload: reset module graph (in-memory cache wiped) while keeping sessionStorage
    vi.resetModules();
    attachBrowserGlobals({ localStorage: local, sessionStorage: session });
    const oq2 = await import('../src/lib/offlineQueue.ts');
    oq2.setActiveOfflineScope('member:501');

    const recovered = await oq2.hydrateOfflineQueue('member:501');
    expect(recovered).toHaveLength(2);
    expect(recovered.map((i) => i.id)).toEqual([queuedA.id, queuedB.id]);
    expect(recovered.map((i) => i.idempotencyKey)).toEqual([queuedA.idempotencyKey, queuedB.idempotencyKey]);
    expect(oq2.getOfflineQueue()).toHaveLength(2);

    const replayed: string[] = [];
    const flushRes = await oq2.flushOfflineQueue(async (it) => {
      replayed.push(it.label);
    });
    expect(flushRes.flushed).toBe(2);
    expect(replayed).toEqual(['Reply to Loans Inquiry', 'Update Preferred Branch']);
  });

  it('Scenario 3: enqueueing a new mutation immediately after page reload before explicit hydration preserves earlier persisted entries', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq1 = await import('../src/lib/offlineQueue.ts');
    oq1.setActiveOfflineScope('staff:88');
    oq1.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Pre-reload Task' },
      label: 'Pre-reload Task',
    });
    await oq1.waitForOfflineQueueSync('staff:88');

    // Simulate reload and immediate enqueue before hydrateOfflineQueue() resolves
    vi.resetModules();
    attachBrowserGlobals({ localStorage: local, sessionStorage: session });
    const oq2 = await import('../src/lib/offlineQueue.ts');
    oq2.setActiveOfflineScope('staff:88');

    oq2.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Post-reload Task' },
      label: 'Post-reload Task',
    });
    await oq2.waitForOfflineQueueSync('staff:88');

    const items = await oq2.getOfflineQueueAsync('staff:88');
    expect(items.map((i) => i.label)).toEqual(['Pre-reload Task', 'Post-reload Task']);
  });

  it('Scenario 4: browser tab closure clears session-scoped key and ciphertext (shared workstation safety)', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq1 = await import('../src/lib/offlineQueue.ts');
    oq1.setActiveOfflineScope('staff:42');
    oq1.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Shared PC Draft' },
      label: 'Shared PC Draft',
    });
    await oq1.waitForOfflineQueueSync('staff:42');
    expect(session.getItem('qpstempc_offline_queue:staff:42')).toBeTruthy();

    // Simulate browser tab close + new tab open: localStorage persists, sessionStorage is fresh empty
    vi.resetModules();
    attachBrowserGlobals({ localStorage: local, sessionStorage: new MemoryStorage() });
    const oq2 = await import('../src/lib/offlineQueue.ts');
    oq2.setActiveOfflineScope('staff:42');

    const items = await oq2.hydrateOfflineQueue('staff:42');
    expect(items).toHaveLength(0);
    expect(oq2.getOfflineQueueCorruptionError('staff:42')).toBeNull();
  });

  it('Scenario 5: logout destroys both ciphertext and AES-GCM key material so next user on same tab sees zero items', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:10');
    oq.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'User 10 Private Action' },
      label: 'User 10 Action',
    });
    await oq.waitForOfflineQueueSync('staff:10');

    expect(session.getItem('qpstempc_offline_queue:staff:10')).toBeTruthy();
    expect(session.getItem('qpstempc_offline_key_v2:staff:10')).toBeTruthy();

    oq.clearAllOfflineQueuesForPrefix('staff:');
    expect(session.getItem('qpstempc_offline_queue:staff:10')).toBeNull();
    expect(session.getItem('qpstempc_offline_key_v2:staff:10')).toBeNull();

    // Simulate reload + another user logging into the same tab
    vi.resetModules();
    attachBrowserGlobals({ localStorage: local, sessionStorage: session });
    const oqNext = await import('../src/lib/offlineQueue.ts');
    oqNext.setActiveOfflineScope('staff:10');
    expect(await oqNext.hydrateOfflineQueue('staff:10')).toHaveLength(0);
    oqNext.setActiveOfflineScope('staff:11');
    expect(await oqNext.hydrateOfflineQueue('staff:11')).toHaveLength(0);
  });

  it('Scenario 6: session expiration (401) pauses replay without consuming retry budget and succeeds after re-authentication', async () => {
    attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:19');

    const queued = oq.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Needs Fresh Session' },
      label: 'Auth-Paused Task',
    });
    await oq.waitForOfflineQueueSync('staff:19');

    const firstAttempt = await oq.flushOfflineQueue(async () => {
      throw Object.assign(new Error('Unauthorized'), { status: 401 });
    });
    expect(firstAttempt.authPaused).toBe(true);
    expect(firstAttempt.flushed).toBe(0);
    expect(firstAttempt.remaining).toBe(1);
    expect(oq.getOfflineQueue()[0].attempts).toBe(0); // Retry counter preserved

    // Re-authenticated replay succeeds with the exact same idempotencyKey
    const seenKeys: string[] = [];
    const secondAttempt = await oq.flushOfflineQueue(async (item) => {
      seenKeys.push(item.idempotencyKey);
    });
    expect(secondAttempt.authPaused).toBeFalsy();
    expect(secondAttempt.flushed).toBe(1);
    expect(secondAttempt.remaining).toBe(0);
    expect(seenKeys).toEqual([queued.idempotencyKey]);
  });

  it('Scenario 7: network interruption and transient 503/429 retain items in FIFO order up to retry cap without silent loss', async () => {
    attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:21');

    oq.enqueueOfflineAction({ method: 'POST', path: '/api/tasks', body: { n: 1 }, label: 'First Action' });
    oq.enqueueOfflineAction({ method: 'POST', path: '/api/tasks', body: { n: 2 }, label: 'Second Action' });
    await oq.waitForOfflineQueueSync('staff:21');

    // Attempt 1: network drop (TypeError)
    const r1 = await oq.flushOfflineQueue(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(r1.flushed).toBe(0);
    expect(r1.remaining).toBe(2);
    expect(oq.getOfflineQueue().map((i) => i.label)).toEqual(['First Action', 'Second Action']);

    // Attempt 2: HTTP 503 transient failure
    const r2 = await oq.flushOfflineQueue(async () => {
      throw Object.assign(new Error('Service Unavailable'), { status: 503 });
    });
    expect(r2.remaining).toBe(2);
    expect(oq.getOfflineQueue()[0].attempts).toBe(2);

    // Attempt 3: server recovers -> replays in exact FIFO order
    const order: string[] = [];
    const r3 = await oq.flushOfflineQueue(async (item) => {
      order.push(item.label);
    });
    expect(r3.flushed).toBe(2);
    expect(order).toEqual(['First Action', 'Second Action']);
  });

  it('Scenario 8: permanent validation (400) and revoked-permission (403) failures drop item with user-visible label', async () => {
    attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:22');

    oq.enqueueOfflineAction({ method: 'POST', path: '/api/tasks', body: { bad: true }, label: 'Invalid Payload Task' });
    oq.enqueueOfflineAction({ method: 'POST', path: '/api/departments/1/records', body: {}, label: 'Revoked Perm Record' });
    oq.enqueueOfflineAction({ method: 'POST', path: '/api/tasks', body: { ok: true }, label: 'Authorized Valid Task' });
    await oq.waitForOfflineQueueSync('staff:22');

    const succeeded: string[] = [];
    const res = await oq.flushOfflineQueue(async (item) => {
      if (item.label === 'Invalid Payload Task') {
        throw Object.assign(new Error('Validation error'), { status: 400 });
      }
      if (item.label === 'Revoked Perm Record') {
        throw Object.assign(new Error('Forbidden'), { status: 403 });
      }
      succeeded.push(item.label);
    });

    expect(res.flushed).toBe(1);
    expect(res.dropped).toBe(2);
    expect(oq.getLastDroppedOfflineLabels()).toEqual(['Invalid Payload Task', 'Revoked Perm Record']);
    expect(succeeded).toEqual(['Authorized Valid Task']);
    expect(oq.getOfflineQueue()).toHaveLength(0);
  });

  it('Scenario 9: concurrent flushOfflineQueue calls serialize via replay lock and prevent duplicate delivery', async () => {
    attachBrowserGlobals();
    const oq = await import('../src/lib/offlineQueue.ts');
    oq.setActiveOfflineScope('staff:23');

    oq.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Single Delivery Only' },
      label: 'Idempotent Mutation',
    });
    await oq.waitForOfflineQueueSync('staff:23');

    let deliveryCount = 0;
    const executor = async () => {
      await new Promise((r) => setTimeout(r, 25));
      deliveryCount += 1;
    };

    const [resA, resB] = await Promise.all([
      oq.flushOfflineQueue(executor),
      oq.flushOfflineQueue(executor),
    ]);

    expect(deliveryCount).toBe(1);
    expect(resA.flushed + resB.flushed).toBe(1);
    expect(oq.getOfflineQueue()).toHaveLength(0);
  });

  it('Scenario 10: corrupted or tampered AES-GCM ciphertext is detected, quarantined, and surfaced without silent loss', async () => {
    const { local, session } = attachBrowserGlobals();
    const oq1 = await import('../src/lib/offlineQueue.ts');
    oq1.setActiveOfflineScope('staff:24');

    oq1.enqueueOfflineAction({
      method: 'POST',
      path: '/api/tasks',
      body: { title: 'Integrity Protected Payload' },
      label: 'Tamper Check Task',
    });
    await oq1.waitForOfflineQueueSync('staff:24');

    // Tamper ciphertext bytes (flip characters in the GCM tag/ciphertext payload)
    const raw = session.getItem('qpstempc_offline_queue:staff:24')!;
    const [prefixAndIv, cipherB64] = raw.split('.');
    const flippedChar = cipherB64[cipherB64.length - 2] === 'A' ? 'B' : 'A';
    const tampered = `${prefixAndIv}.${cipherB64.slice(0, -2)}${flippedChar}${cipherB64.slice(-1)}`;
    session.setItem('qpstempc_offline_queue:staff:24', tampered);

    // Reload module and attempt hydration -> GCM auth tag MUST fail and quarantine payload
    vi.resetModules();
    attachBrowserGlobals({ localStorage: local, sessionStorage: session });
    const oq2 = await import('../src/lib/offlineQueue.ts');
    oq2.setActiveOfflineScope('staff:24');

    const recovered = await oq2.hydrateOfflineQueue('staff:24');
    expect(recovered).toHaveLength(0);
    const err = oq2.getOfflineQueueCorruptionError('staff:24');
    expect(err).not.toBeNull();
    expect(err?.reason).toContain('AES-GCM authentication failed');

    // Quarantined blob is preserved for inspection instead of silent deletion
    const quarantineRaw = session.getItem('qpstempc_offline_quarantine:staff:24');
    expect(quarantineRaw).toBeTruthy();
    expect(quarantineRaw).toContain('qps_aesgcm_v2:');

    oq2.dismissOfflineQueueCorruptionError('staff:24');
    expect(oq2.getOfflineQueueCorruptionError('staff:24')).toBeNull();
  });
});
