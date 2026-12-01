import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { attachMessagingWebSocket } from '../src/server/realtime/wsHub.ts';
import {
  clearOfflineQueue,
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueue,
} from '../src/lib/offlineQueue.ts';

function connectAuthenticatedStaffSocket(
  port: number,
  token: string
): Promise<{ ws: WebSocket; events: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/messaging?scope=staff`);
    const events: Array<Record<string, unknown>> = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('WebSocket auth handshake timed out'));
    }, 5000);

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    });
    ws.on('message', (raw) => {
      const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
      events.push(parsed);
      if (parsed.type === 'connected') {
        clearTimeout(timer);
        resolve({ ws, events });
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitForEvent(
  events: Array<Record<string, unknown>>,
  predicate: (evt: Record<string, unknown>) => boolean,
  timeoutMs = 3000
): Promise<Record<string, unknown>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = events.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for WebSocket event. Received: ${JSON.stringify(events)}`);
}

describe('Phase 2: Real-Time Staff WebSocket Push, Bulk Tasks/Requests & Offline Queue', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let port: number;

  let adminToken: string;
  let staffBToken: string;
  let staffBId: number;
  let staffCToken: string;
  let staffCId: number;
  let loansDeptId: number;
  let misDeptId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-phase2-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'phase2.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    server = http.createServer(app);
    attachMessagingWebSocket(server, db);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Phase2 Admin',
        email: 'admin.p2@qpstempc.org',
        employeeCode: 'EMP-9201',
        password: 'AdminBootstrapPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roleMap = new Map<string, number>(
      rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id])
    );

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const deptMap = new Map<string, number>(
      deptsRes.body.departments.map((d: { code: string; id: number }) => [d.code, d.id])
    );
    loansDeptId = deptMap.get('LON')!;
    misDeptId = deptMap.get('MIS')!;

    // Staff B in Loans
    const bRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9202',
        fullName: 'Loans Officer B',
        email: 'staffb.p2@qpstempc.org',
        initialPassword: 'StaffUserPass!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    staffBId = bRes.body.id;

    const bLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staffb.p2@qpstempc.org', password: 'StaffUserPass!2026' })
      .expect(200);
    staffBToken = bLogin.body.token;

    // Staff C in MIS
    const cRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9203',
        fullName: 'MIS Analyst C',
        email: 'staffc.p2@qpstempc.org',
        initialPassword: 'StaffUserPass!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: misDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    staffCId = cRes.body.id;

    const cLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staffc.p2@qpstempc.org', password: 'StaffUserPass!2026' })
      .expect(200);
    staffCToken = cLogin.body.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('pushes real-time notification:created and direct channel:message events strictly to authorized staff sockets', async () => {
    const connB = await connectAuthenticatedStaffSocket(port, staffBToken);
    const connC = await connectAuthenticatedStaffSocket(port, staffCToken);

    try {
      // 1. Admin assigns a task to Staff B -> Staff B gets live notification:created push, Staff C does NOT
      await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Live Push Verification Task',
          description: 'Confirm real-time WS notification push.',
          taskScope: 'individual',
          departmentId: loansDeptId,
          assigneeId: staffBId,
          priority: 'high',
        })
        .expect(201);

      const notifEvt = await waitForEvent(
        connB.events,
        (e) => e.type === 'notification:created' && String((e.notification as { title?: string })?.title || '').includes('Task Assigned')
      );
      expect(typeof notifEvt.unreadCount).toBe('number');
      expect((notifEvt.unreadCount as number)).toBeGreaterThanOrEqual(1);

      // Wait briefly to confirm Staff C did NOT receive Staff B's notification
      await new Promise((r) => setTimeout(r, 100));
      const leakedNotif = connC.events.find(
        (e) => e.type === 'notification:created' && String((e.notification as { body?: string })?.body || '').includes('Live Push Verification Task')
      );
      expect(leakedNotif).toBeUndefined();

      // 2. Direct channel between Admin & Staff B -> message pushes to Staff B, strictly isolated from Staff C
      const chRes = await request(app)
        .post('/api/collab/channels')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Confidential Loans DM',
          channelType: 'direct',
          memberIds: [staffBId],
        })
        .expect(201);
      const dmChannelId = chRes.body.channel.id as number;

      await request(app)
        .post(`/api/collab/channels/${dmChannelId}/messages`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ body: 'Please review confidential member loan file #881.' })
        .expect(201);

      const msgEvt = await waitForEvent(
        connB.events,
        (e) => e.type === 'channel:message' && Number(e.channelId) === dmChannelId
      );
      expect((msgEvt.message as { body?: string })?.body).toContain('#881');

      await new Promise((r) => setTimeout(r, 100));
      const leakedDm = connC.events.find(
        (e) => e.type === 'channel:message' && Number(e.channelId) === dmChannelId
      );
      expect(leakedDm).toBeUndefined();
    } finally {
      connB.ws.close();
      connC.ws.close();
    }
  });

  it('executes atomic bulk updates on tasks (including recurring auto-spawn & transition guards) and interdepartmental requests', async () => {
    // Create 2 tasks: one recurring (in_progress), one todo (cannot jump directly to completed)
    const t1Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Bulk Recurring Task',
        departmentId: loansDeptId,
        assigneeId: staffBId,
        priority: 'medium',
        dueDate: '2026-06-01',
        isRecurring: true,
        recurrenceRule: 'weekly',
      })
      .expect(201);
    const t1Id = t1Res.body.task.id as number;

    await request(app)
      .patch(`/api/tasks/${t1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'in_progress' })
      .expect(200);

    const t2Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Bulk Todo Task',
        departmentId: loansDeptId,
        assigneeId: staffBId,
        priority: 'low',
      })
      .expect(201);
    const t2Id = t2Res.body.task.id as number;

    // Bulk complete: t1 succeeds & spawns next weekly occurrence; t2 skipped because todo -> completed is invalid
    const bulkTaskRes = await request(app)
      .post('/api/tasks/bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        taskIds: [t1Id, t2Id],
        status: 'completed',
        priority: 'high',
      })
      .expect(200);

    expect(bulkTaskRes.body.updatedIds).toEqual([t1Id]);
    expect(bulkTaskRes.body.skipped).toHaveLength(1);
    expect(bulkTaskRes.body.skipped[0].id).toBe(t2Id);
    expect(bulkTaskRes.body.spawnedRecurringIds).toHaveLength(1);

    const taskAudit = db
      .prepare(`SELECT action FROM audit_logs WHERE action = 'TASKS_BULK_UPDATED'`)
      .get();
    expect(taskAudit).toBeTruthy();

    // Create 2 requests from Loans (Staff B) -> MIS (Staff C's dept)
    const r1Res = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${staffBToken}`)
      .send({
        title: 'Bulk MIS Ticket Alpha',
        category: 'IT Support',
        receivingDepartmentId: misDeptId,
        priority: 'medium',
        description: 'Provision branch terminal access for teller desk.',
      })
      .expect(201);
    const r1Id = r1Res.body.request.id as number;

    const r2Res = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${staffBToken}`)
      .send({
        title: 'Bulk MIS Ticket Beta',
        category: 'IT Support',
        receivingDepartmentId: misDeptId,
        priority: 'high',
        description: 'Reset printer queue on lucena main office.',
      })
      .expect(201);
    const r2Id = r2Res.body.request.id as number;

    // Staff B (originating Loans dept) CANNOT bulk-accept MIS requests -> both skipped
    const forbiddenBulk = await request(app)
      .post('/api/requests/bulk')
      .set('Authorization', `Bearer ${staffBToken}`)
      .send({ requestIds: [r1Id, r2Id], action: 'accept' })
      .expect(200);
    expect(forbiddenBulk.body.updatedCount).toBe(0);
    expect(forbiddenBulk.body.skipped).toHaveLength(2);

    // Staff C (receiving MIS dept) CAN bulk-accept & assign to self
    const acceptedBulk = await request(app)
      .post('/api/requests/bulk')
      .set('Authorization', `Bearer ${staffCToken}`)
      .send({ requestIds: [r1Id, r2Id], action: 'accept', assignedToId: staffCId })
      .expect(200);
    expect(acceptedBulk.body.updatedCount).toBe(2);
    expect(acceptedBulk.body.skipped).toHaveLength(0);

    const reqAudit = db
      .prepare(`SELECT action FROM audit_logs WHERE action = 'REQUESTS_BULK_UPDATED'`)
      .get();
    expect(reqAudit).toBeTruthy();
  });

  it('queues offline mutations in FIFO order, preserves items on network drop, drops 4xx, and clears on logout', async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };

    try {
      clearOfflineQueue('test_scope');
      enqueueOfflineAction({ method: 'POST', path: '/api/a', body: { n: 1 }, label: 'Action 1' }, 'test_scope');
      enqueueOfflineAction({ method: 'PATCH', path: '/api/b', body: { n: 2 }, label: 'Action 2' }, 'test_scope');
      enqueueOfflineAction({ method: 'PUT', path: '/api/c', body: { n: 3 }, label: 'Action 3' }, 'test_scope');
      expect(getOfflineQueue('test_scope')).toHaveLength(3);

      // Flush where #1 succeeds, #2 throws TypeError (network down) -> #2 and #3 remain queued in FIFO order
      const executed: string[] = [];
      const res1 = await flushOfflineQueue(async (item) => {
        if (item.path === '/api/b') throw new TypeError('Failed to fetch');
        executed.push(item.path);
      }, 'test_scope');
      expect(executed).toEqual(['/api/a']);
      expect(res1).toEqual({ flushed: 1, dropped: 0, remaining: 2 });
      expect(getOfflineQueue('test_scope').map((i) => i.path)).toEqual(['/api/b', '/api/c']);

      // Next flush: #2 fails with permanent validation error (non-network), #3 succeeds -> queue empties
      const res2 = await flushOfflineQueue(async (item) => {
        if (item.path === '/api/b') throw new Error('Validation failed');
        executed.push(item.path);
      }, 'test_scope');
      expect(res2).toEqual({ flushed: 1, dropped: 1, remaining: 0 });
      expect(executed).toEqual(['/api/a', '/api/c']);

      // Clear on logout removes pending items
      enqueueOfflineAction({ method: 'POST', path: '/api/d', label: 'Private action' }, 'test_scope');
      expect(getOfflineQueue('test_scope')).toHaveLength(1);
      clearOfflineQueue('test_scope');
      expect(getOfflineQueue('test_scope')).toHaveLength(0);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
