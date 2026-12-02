import type { IncomingMessage } from 'node:http';
import type http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { AppDb } from '../db/connection.ts';
import { hashToken } from '../security/crypto.ts';
import {
  MEMBER_SESSION_COOKIE,
  parseCookies,
  STAFF_SESSION_COOKIE,
} from '../security/sessionCookies.ts';

export interface SocketClientMeta {
  kind: 'member' | 'staff';
  id: number;
  sessionId: number;
  displayName: string;
  roleCode?: string;
  departmentId?: number | null;
  permissions?: Set<string>;
}

interface ActiveTypingState {
  actorKind: 'member' | 'staff';
  actorId: number;
  actorName: string;
  isInternalNote: boolean;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

const MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KiB max frame size
const MAX_SOCKETS_PER_ACCOUNT = 10;
const AUTH_HANDSHAKE_TIMEOUT_MS = 5_000;
const MSG_RATE_WINDOW_MS = 10_000;
const MSG_RATE_MAX_PER_WINDOW = 40;

const memberSockets = new Map<number, Set<WebSocket>>();
const staffSockets = new Map<number, Set<WebSocket>>();
const socketMeta = new Map<WebSocket, SocketClientMeta>();

// Room tracking: conversationId -> Set of connected WebSockets viewing it
const conversationRooms = new Map<number, Set<WebSocket>>();
const socketJoinedConversations = new Map<WebSocket, Set<number>>();

// Typing tracking: `${convId}:${kind}:${id}` -> ActiveTypingState
const activeTypers = new Map<string, ActiveTypingState>();

// Active database reference for live socket authorization revalidation (QA-C-002)
let activeWsDb: AppDb | null = null;

function addSocket(map: Map<number, Set<WebSocket>>, id: number, ws: WebSocket) {
  let set = map.get(id);
  if (!set) {
    set = new Set();
    map.set(id, set);
  }
  if (set.size >= MAX_SOCKETS_PER_ACCOUNT) {
    // Evict oldest socket for this account to prevent connection exhaustion
    const oldest = set.values().next().value as WebSocket | undefined;
    if (oldest) {
      try {
        oldest.close(1008, 'Too many concurrent connections');
      } catch {
        // ignore
      }
      set.delete(oldest);
    }
  }
  set.add(ws);
}

function removeSocket(map: Map<number, Set<WebSocket>>, id: number, ws: WebSocket) {
  const set = map.get(id);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    map.delete(id);
  }
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!expectedHost) return true;
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

function authenticateToken(
  db: AppDb,
  scope: 'member' | 'staff',
  token: string
): SocketClientMeta | null {
  const clean = token.trim();
  if (!clean) return null;
  const tokenHash = hashToken(clean);

  if (scope === 'member') {
    const sess = db
      .prepare(
        `SELECT s.id as session_id, s.member_id, s.expires_at, s.revoked_at, m.account_status, m.full_name
         FROM member_sessions s
         JOIN member_accounts m ON m.id = s.member_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          session_id: number;
          member_id: number;
          expires_at: string;
          revoked_at: string | null;
          account_status: string;
          full_name: string;
        }
      | undefined;

    if (
      !sess ||
      sess.revoked_at ||
      new Date(sess.expires_at).getTime() <= Date.now() ||
      sess.account_status === 'suspended'
    ) {
      return null;
    }

    return {
      kind: 'member',
      id: sess.member_id,
      sessionId: sess.session_id,
      displayName: sess.full_name,
    };
  }

  const sess = db
    .prepare(
      `SELECT s.id as session_id, s.user_id, s.expires_at, s.revoked_at, u.status, u.full_name, u.role_id,
              u.primary_department_id, u.must_change_password, r.code as role_code
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        session_id: number;
        user_id: number;
        expires_at: string;
        revoked_at: string | null;
        status: string;
        full_name: string;
        role_id: number;
        primary_department_id: number | null;
        must_change_password: number;
        role_code: string;
      }
    | undefined;

  if (
    !sess ||
    sess.revoked_at ||
    new Date(sess.expires_at).getTime() <= Date.now() ||
    sess.status !== 'active' ||
    Boolean(sess.must_change_password)
  ) {
    return null;
  }

  const perms = db
    .prepare(
      `SELECT p.code FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = ?`
    )
    .all(sess.role_id) as Array<{ code: string }>;

  return {
    kind: 'staff',
    id: sess.user_id,
    sessionId: sess.session_id,
    displayName: sess.full_name,
    roleCode: sess.role_code,
    departmentId: sess.primary_department_id,
    permissions: new Set(perms.map((p) => p.code)),
  };
}

function isGlobalStaff(meta: SocketClientMeta): boolean {
  if (meta.roleCode === 'auditor') return false;
  return Boolean(
    meta.roleCode === 'sys_admin' ||
      meta.roleCode === 'management' ||
      meta.permissions?.has('portal.admin') ||
      meta.permissions?.has('admin.system')
  );
}

/**
 * Re-queries authoritative staff session, status, role, department, and permissions from SQLite.
 * Returns null if the session was revoked/expired or the user is no longer active.
 */
function loadLiveStaffMeta(db: AppDb, userId: number, sessionId: number): SocketClientMeta | null {
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, s.revoked_at,
              u.id as user_id, u.status, u.full_name, u.role_id,
              u.primary_department_id, u.must_change_password, r.code as role_code
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.id = ? AND s.user_id = ?`
    )
    .get(sessionId, userId) as
    | {
        session_id: number;
        expires_at: string;
        revoked_at: string | null;
        user_id: number;
        status: string;
        full_name: string;
        role_id: number;
        primary_department_id: number | null;
        must_change_password: number;
        role_code: string;
      }
    | undefined;

  if (
    !row ||
    row.revoked_at ||
    new Date(row.expires_at).getTime() <= Date.now() ||
    row.status !== 'active' ||
    Boolean(row.must_change_password)
  ) {
    return null;
  }

  const perms = db
    .prepare(
      `SELECT p.code FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = ?`
    )
    .all(row.role_id) as Array<{ code: string }>;

  return {
    kind: 'staff',
    id: row.user_id,
    sessionId: row.session_id,
    displayName: row.full_name,
    roleCode: row.role_code,
    departmentId: row.primary_department_id,
    permissions: new Set(perms.map((p) => p.code)),
  };
}

function loadLiveMemberActive(db: AppDb, memberId: number, sessionId: number): boolean {
  const row = db
    .prepare(
      `SELECT s.expires_at, s.revoked_at, m.account_status
       FROM member_sessions s
       JOIN member_accounts m ON m.id = s.member_id
       WHERE s.id = ? AND s.member_id = ?`
    )
    .get(sessionId, memberId) as
    | { expires_at: string; revoked_at: string | null; account_status: string }
    | undefined;
  return Boolean(
    row &&
      !row.revoked_at &&
      new Date(row.expires_at).getTime() > Date.now() &&
      row.account_status !== 'suspended'
  );
}

function syncOrCloseSocketMeta(db: AppDb | null, ws: WebSocket, meta: SocketClientMeta): SocketClientMeta | null {
  if (!db) return meta;
  if (meta.kind === 'member') {
    if (!loadLiveMemberActive(db, meta.id, meta.sessionId)) {
      try {
        ws.close(4001, 'Session revoked');
      } catch {
        // ignore
      }
      return null;
    }
    return meta;
  }

  const fresh = loadLiveStaffMeta(db, meta.id, meta.sessionId);
  if (!fresh) {
    try {
      ws.close(4001, 'Authorization revoked');
    } catch {
      // ignore
    }
    return null;
  }

  // Detect role/department/permission drift and evict unauthorized rooms immediately.
  const previousPermissions = Array.from(meta.permissions || []).sort();
  const freshPermissions = Array.from(fresh.permissions || []).sort();
  const permissionsChanged =
    previousPermissions.length !== freshPermissions.length ||
    previousPermissions.some((permission, index) => permission !== freshPermissions[index]);
  const roleOrDeptChanged =
    fresh.roleCode !== meta.roleCode ||
    fresh.departmentId !== meta.departmentId ||
    permissionsChanged;
  socketMeta.set(ws, fresh);

  if (roleOrDeptChanged) {
    const joined = socketJoinedConversations.get(ws);
    if (joined) {
      for (const convId of Array.from(joined)) {
        if (!canJoinConversation(db, fresh, convId).ok) {
          leaveRoom(db, ws, convId);
        }
      }
    }
  }
  return fresh;
}

function canJoinConversation(
  db: AppDb,
  meta: SocketClientMeta,
  conversationId: number
): { ok: true; memberId: number; departmentId: number | null; assignedEmployeeId: number | null } | { ok: false } {
  const conv = db
    .prepare(
      'SELECT id, member_id, assigned_department_id, assigned_employee_id FROM member_conversations WHERE id = ?'
    )
    .get(conversationId) as
    | { id: number; member_id: number; assigned_department_id: number | null; assigned_employee_id: number | null }
    | undefined;

  if (!conv) return { ok: false };

  if (meta.kind === 'member') {
    if (conv.member_id !== meta.id) return { ok: false };
    return {
      ok: true,
      memberId: conv.member_id,
      departmentId: conv.assigned_department_id,
      assignedEmployeeId: conv.assigned_employee_id,
    };
  }

  if (!meta.permissions?.has('portal.inbox.read')) return { ok: false };
  if (
    isGlobalStaff(meta) ||
    conv.assigned_employee_id === meta.id ||
    (conv.assigned_department_id && meta.departmentId === conv.assigned_department_id)
  ) {
    return {
      ok: true,
      memberId: conv.member_id,
      departmentId: conv.assigned_department_id,
      assignedEmployeeId: conv.assigned_employee_id,
    };
  }

  return { ok: false };
}

function broadcastRoomPresence(db: AppDb, conversationId: number) {
  const room = conversationRooms.get(conversationId);
  if (!room || room.size === 0) return;

  const conv = db
    .prepare('SELECT member_id FROM member_conversations WHERE id = ?')
    .get(conversationId) as { member_id: number } | undefined;
  if (!conv) return;

  const memberOnline = Boolean(memberSockets.get(conv.member_id)?.size);
  const staffMap = new Map<number, { id: number; name: string }>();
  let memberViewing = false;

  for (const ws of room) {
    const meta = socketMeta.get(ws);
    if (!meta) continue;
    if (meta.kind === 'staff') {
      staffMap.set(meta.id, { id: meta.id, name: meta.displayName });
    } else if (meta.kind === 'member' && meta.id === conv.member_id) {
      memberViewing = true;
    }
  }

  const staffViewers = Array.from(staffMap.values());

  // Collect active typers for this conversation
  const now = Date.now();
  const staffTypersPublic: Array<{ id: number; name: string }> = [];
  const staffTypersAll: Array<{ id: number; name: string; isInternalNote: boolean }> = [];
  let memberTyping: { id: number; name: string } | null = null;

  for (const [key, state] of activeTypers.entries()) {
    if (!key.startsWith(`${conversationId}:`) || state.expiresAt <= now) continue;
    if (state.actorKind === 'member') {
      memberTyping = { id: state.actorId, name: state.actorName };
    } else {
      staffTypersAll.push({
        id: state.actorId,
        name: state.actorName,
        isInternalNote: state.isInternalNote,
      });
      if (!state.isInternalNote) {
        staffTypersPublic.push({ id: state.actorId, name: state.actorName });
      }
    }
  }

  for (const ws of room) {
    const meta = socketMeta.get(ws);
    if (!meta) continue;
    if (meta.kind === 'staff') {
      sendJson(ws, {
        type: 'presence:state',
        conversationId,
        memberOnline,
        memberViewing,
        staffViewers: staffViewers.filter((s) => s.id !== meta.id),
        memberTyping,
        staffTyping: staffTypersAll.filter((s) => s.id !== meta.id),
      });
    } else {
      // Strict privacy wall: NEVER expose internal_note typing or staff roster details to member
      sendJson(ws, {
        type: 'presence:state',
        conversationId,
        staffOnline: staffViewers.length > 0,
        staffTyping: staffTypersPublic,
      });
    }
  }
}

function joinRoom(db: AppDb, ws: WebSocket, conversationId: number) {
  let room = conversationRooms.get(conversationId);
  if (!room) {
    room = new Set();
    conversationRooms.set(conversationId, room);
  }
  room.add(ws);

  let joined = socketJoinedConversations.get(ws);
  if (!joined) {
    joined = new Set();
    socketJoinedConversations.set(ws, joined);
  }
  joined.add(conversationId);

  broadcastRoomPresence(db, conversationId);
}

function leaveRoom(db: AppDb, ws: WebSocket, conversationId: number) {
  const room = conversationRooms.get(conversationId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      conversationRooms.delete(conversationId);
    }
  }

  const joined = socketJoinedConversations.get(ws);
  if (joined) {
    joined.delete(conversationId);
  }

  const meta = socketMeta.get(ws);
  if (meta) {
    const typingKey = `${conversationId}:${meta.kind}:${meta.id}`;
    const existing = activeTypers.get(typingKey);
    if (existing) {
      clearTimeout(existing.timer);
      activeTypers.delete(typingKey);
    }
  }

  broadcastRoomPresence(db, conversationId);
}

function setTyping(
  db: AppDb,
  meta: SocketClientMeta,
  conversationId: number,
  isTyping: boolean,
  isInternalNote = false
) {
  const typingKey = `${conversationId}:${meta.kind}:${meta.id}`;
  const existing = activeTypers.get(typingKey);
  if (existing) {
    clearTimeout(existing.timer);
    activeTypers.delete(typingKey);
  }

  if (isTyping) {
    const timer = setTimeout(() => {
      activeTypers.delete(typingKey);
      broadcastRoomPresence(db, conversationId);
    }, 6000);
    activeTypers.set(typingKey, {
      actorKind: meta.kind,
      actorId: meta.id,
      actorName: meta.displayName,
      isInternalNote: meta.kind === 'staff' ? Boolean(isInternalNote) : false,
      expiresAt: Date.now() + 6000,
      timer,
    });
  }

  broadcastRoomPresence(db, conversationId);
}

export function disconnectSocketsByAccount(
  kind: 'member' | 'staff',
  accountId: number,
  exceptSessionId?: number
): void {
  const map = kind === 'member' ? memberSockets : staffSockets;
  const set = map.get(accountId);
  if (!set) return;
  for (const ws of Array.from(set)) {
    const meta = socketMeta.get(ws);
    if (exceptSessionId !== undefined && meta?.sessionId === exceptSessionId) {
      continue;
    }
    try {
      ws.close(4001, 'Session revoked');
    } catch {
      // ignore
    }
  }
}

export function disconnectSocketsBySession(
  kind: 'member' | 'staff',
  accountId: number,
  sessionId: number
): void {
  const map = kind === 'member' ? memberSockets : staffSockets;
  const set = map.get(accountId);
  if (!set) return;
  for (const ws of Array.from(set)) {
    const meta = socketMeta.get(ws);
    if (meta && meta.sessionId === sessionId) {
      try {
        ws.close(4001, 'Session ended');
      } catch {
        // ignore
      }
    }
  }
}

export function revalidateOrDisconnectStaffSockets(
  db: AppDb,
  userId: number,
  forceDisconnect = false
): void {
  const set = staffSockets.get(userId);
  if (!set) return;
  for (const ws of Array.from(set)) {
    const meta = socketMeta.get(ws);
    if (!meta || meta.kind !== 'staff') continue;
    if (forceDisconnect) {
      const joined = socketJoinedConversations.get(ws);
      if (joined) {
        for (const convId of Array.from(joined)) {
          leaveRoom(db, ws, convId);
        }
      }
      try {
        ws.close(4003, 'Authorization changed; re-authentication required');
      } catch {
        // ignore
      }
      continue;
    }
    const fresh = syncOrCloseSocketMeta(db, ws, meta);
    if (!fresh) continue;
    const joined = socketJoinedConversations.get(ws);
    if (joined) {
      for (const convId of Array.from(joined)) {
        if (!canJoinConversation(db, fresh, convId).ok) {
          leaveRoom(db, ws, convId);
        }
      }
    }
  }
}

export function revokeSocketsForRole(db: AppDb, roleId: number): void {
  const rows = db.prepare('SELECT id FROM users WHERE role_id = ?').all(roleId) as Array<{ id: number }>;
  for (const row of rows) {
    revalidateOrDisconnectStaffSockets(db, row.id, true);
  }
}

export function emitToMember(memberId: number, event: Record<string, unknown>): void {
  const set = memberSockets.get(memberId);
  if (!set) return;
  for (const ws of Array.from(set)) {
    const meta = socketMeta.get(ws);
    if (meta && !syncOrCloseSocketMeta(activeWsDb, ws, meta)) continue;
    sendJson(ws, event);
  }
}

export function emitToStaffUser(userId: number, event: Record<string, unknown>): void {
  const set = staffSockets.get(userId);
  if (!set) return;
  for (const ws of Array.from(set)) {
    const meta = socketMeta.get(ws);
    if (!meta) continue;
    const fresh = syncOrCloseSocketMeta(activeWsDb, ws, meta);
    if (!fresh) continue;
    sendJson(ws, event);
  }
}

export function emitToStaffUsers(userIds: Iterable<number>, event: Record<string, unknown>): void {
  const seen = new Set<number>();
  for (const userId of userIds) {
    if (seen.has(userId)) continue;
    seen.add(userId);
    emitToStaffUser(userId, event);
  }
}

export function emitToAllCollabStaff(event: Record<string, unknown>): void {
  for (const set of staffSockets.values()) {
    for (const ws of Array.from(set)) {
      const meta = socketMeta.get(ws);
      if (!meta || meta.kind !== 'staff') continue;
      const fresh = syncOrCloseSocketMeta(activeWsDb, ws, meta);
      if (fresh && fresh.permissions?.has('collab.use')) {
        sendJson(ws, event);
      }
    }
  }
}

export function emitToStaffConversationWatchers(
  departmentId: number | null,
  assignedEmployeeId: number | null,
  event: Record<string, unknown>
): void {
  for (const [staffId, set] of staffSockets.entries()) {
    for (const ws of Array.from(set)) {
      const meta = socketMeta.get(ws);
      if (!meta || meta.kind !== 'staff') continue;
      const fresh = syncOrCloseSocketMeta(activeWsDb, ws, meta);
      if (!fresh || !fresh.permissions?.has('portal.inbox.read')) continue;
      if (
        isGlobalStaff(fresh) ||
        assignedEmployeeId === staffId ||
        (departmentId && fresh.departmentId === departmentId)
      ) {
        sendJson(ws, event);
      }
    }
  }
}

export function broadcastConversationUpdate(params: {
  memberId: number;
  departmentId: number | null;
  assignedEmployeeId: number | null;
  type: string;
  conversationId: number;
  visibility?: 'public' | 'internal_note';
  payload?: Record<string, unknown>;
}): void {
  const event = {
    type: params.type,
    conversationId: params.conversationId,
    timestamp: new Date().toISOString(),
    ...params.payload,
  };

  // Strict privacy wall: internal staff notes MUST NEVER reach member sockets
  if (params.visibility !== 'internal_note') {
    emitToMember(params.memberId, event);
  }

  emitToStaffConversationWatchers(params.departmentId, params.assignedEmployeeId, {
    ...event,
    visibility: params.visibility ?? 'public',
  });
}

export function attachMessagingWebSocket(server: http.Server, db: AppDb): WebSocketServer {
  activeWsDb = db;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      if (parsed.pathname !== '/ws/messaging') {
        return;
      }

      // Cross-Site WebSocket Hijacking protection
      if (!isOriginAllowed(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      // Never accept session tokens in URL query strings (prevents log/referrer leaks)
      if (parsed.searchParams.has('token')) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const scope: 'member' | 'staff' =
        parsed.searchParams.get('scope') === 'staff' ? 'staff' : 'member';
      const cookies = parseCookies(req.headers.cookie);
      const cookieToken = (
        scope === 'staff' ? cookies[STAFF_SESSION_COOKIE] : cookies[MEMBER_SESSION_COOKIE]
      )?.trim();

      let preAuthMeta: SocketClientMeta | null = null;
      if (cookieToken) {
        preAuthMeta = authenticateToken(db, scope, cookieToken);
        if (!preAuthMeta) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        let clientMeta: SocketClientMeta | null = preAuthMeta;
        let authTimer: NodeJS.Timeout | null = null;
        const frameTimestamps: number[] = [];

        const registerAuthenticated = (meta: SocketClientMeta) => {
          clientMeta = meta;
          if (authTimer) {
            clearTimeout(authTimer);
            authTimer = null;
          }
          socketMeta.set(ws, meta);
          if (meta.kind === 'member') {
            addSocket(memberSockets, meta.id, ws);
          } else {
            addSocket(staffSockets, meta.id, ws);
          }

          sendJson(ws, {
            type: 'connected',
            scope: meta.kind,
            id: meta.id,
            displayName: meta.displayName,
          });
        };

        if (clientMeta) {
          registerAuthenticated(clientMeta);
        } else {
          // Wait up to 5s for a first-frame { type: 'auth', token } handshake
          authTimer = setTimeout(() => {
            if (!clientMeta) {
              try {
                ws.close(4001, 'Authentication timeout');
              } catch {
                // ignore
              }
            }
          }, AUTH_HANDSHAKE_TIMEOUT_MS);
        }

        ws.on('message', (raw) => {
          // Per-socket sliding-window frame rate limit
          const now = Date.now();
          while (frameTimestamps.length > 0 && now - frameTimestamps[0] > MSG_RATE_WINDOW_MS) {
            frameTimestamps.shift();
          }
          if (frameTimestamps.length >= MSG_RATE_MAX_PER_WINDOW) {
            sendJson(ws, { type: 'error', code: 'RATE_LIMITED' });
            return;
          }
          frameTimestamps.push(now);

          try {
            const msg = JSON.parse(String(raw)) as {
              type?: string;
              token?: string;
              conversationId?: number;
              isInternalNote?: boolean;
            };

            if (!clientMeta) {
              if (msg.type === 'auth' && typeof msg.token === 'string') {
                const authed = authenticateToken(db, scope, msg.token);
                if (!authed) {
                  ws.close(4001, 'Unauthorized');
                  return;
                }
                registerAuthenticated(authed);
              } else {
                ws.close(4001, 'Authentication required');
              }
              return;
            }

            if (msg.type === 'ping') {
              const live = syncOrCloseSocketMeta(db, ws, clientMeta);
              if (!live) return;
              clientMeta = live;
              sendJson(ws, { type: 'pong', timestamp: new Date().toISOString() });
              return;
            }

            const liveMeta = syncOrCloseSocketMeta(db, ws, clientMeta);
            if (!liveMeta) return;
            clientMeta = liveMeta;

            const convId = Number(msg.conversationId);
            if (!Number.isInteger(convId) || convId <= 0) return;

            if (msg.type === 'conversation:join') {
              if (canJoinConversation(db, liveMeta, convId).ok) {
                joinRoom(db, ws, convId);
              } else {
                sendJson(ws, { type: 'error', code: 'FORBIDDEN', conversationId: convId });
              }
              return;
            }

            if (msg.type === 'conversation:leave') {
              leaveRoom(db, ws, convId);
              return;
            }

            if (msg.type === 'typing:start') {
              if (canJoinConversation(db, liveMeta, convId).ok) {
                setTyping(db, liveMeta, convId, true, Boolean(msg.isInternalNote));
              }
              return;
            }

            if (msg.type === 'typing:stop') {
              if (canJoinConversation(db, liveMeta, convId).ok) {
                setTyping(db, liveMeta, convId, false);
              }
            }
          } catch {
            // ignore malformed client frames
          }
        });

        ws.on('close', () => {
          if (authTimer) {
            clearTimeout(authTimer);
            authTimer = null;
          }
          const joined = socketJoinedConversations.get(ws);
          if (joined) {
            for (const convId of Array.from(joined)) {
              leaveRoom(db, ws, convId);
            }
            socketJoinedConversations.delete(ws);
          }

          if (clientMeta) {
            if (clientMeta.kind === 'member') {
              removeSocket(memberSockets, clientMeta.id, ws);
            } else {
              removeSocket(staffSockets, clientMeta.id, ws);
            }
          }
          socketMeta.delete(ws);
        });
      });
    } catch {
      socket.destroy();
    }
  });

  return wss;
}
