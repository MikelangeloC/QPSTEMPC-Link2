import { useEffect, useRef, useState } from 'react';

export type RealtimeScope = 'member' | 'staff';

export interface RealtimeEvent {
  type: string;
  conversationId?: number;
  visibility?: string;
  [key: string]: unknown;
}

type Listener = (event: RealtimeEvent) => void;

class ScopedRealtimeConnection {
  private scope: RealtimeScope;
  private active = false;
  private token: string | null = null;
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private listeners = new Set<Listener>();
  private joinedRooms = new Map<number, number>(); // convId -> ref count

  constructor(scope: RealtimeScope) {
    this.scope = scope;
  }

  connect(token: string | null) {
    this.token = token;
    if (this.active) {
      // If socket is already open or connecting, keep it alive
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
        return;
      }
    }
    this.active = true;
    this.openSocket();
  }

  disconnect() {
    this.active = false;
    this.token = null;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private clearTimers() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private authenticated = false;

  private openSocket() {
    if (!this.active || typeof window === 'undefined') return;
    this.clearTimers();
    this.authenticated = false;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({ scope: this.scope });
    // Session token is NEVER passed in URL query strings; same-origin HttpOnly cookie
    // authenticates automatically on upgrade, with first-frame auth fallback for Bearer contexts.
    const url = `${proto}//${window.location.host}/ws/messaging?${qs.toString()}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    const rejoinRooms = () => {
      for (const convId of this.joinedRooms.keys()) {
        this.send({ type: 'conversation:join', conversationId: convId });
      }
    };

    ws.onopen = () => {
      if (this.token) {
        // Send first-frame auth when memory token is used (ignored harmlessly if cookie already authed? No: only needed if not yet connected)
        // Wait briefly? Better: send auth frame immediately only if cookie isn't used; server only consumes 'auth' while unauthenticated.
        ws.send(JSON.stringify({ type: 'auth', token: this.token }));
      }
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN && this.authenticated) {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    };

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(String(evt.data)) as RealtimeEvent;
        if (data.type === 'connected') {
          this.authenticated = true;
          rejoinRooms();
        }
        for (const fn of Array.from(this.listeners)) {
          fn(data);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = (evt) => {
      this.authenticated = false;
      this.clearTimers();
      if (this.ws === ws) {
        this.ws = null;
      }
      // Do not loop reconnect if server explicitly rejected revoked/unauthorized session
      if (this.active && evt.code !== 4001) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 3000);
      }
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  joinConversation(conversationId: number): () => void {
    const next = (this.joinedRooms.get(conversationId) || 0) + 1;
    this.joinedRooms.set(conversationId, next);
    if (next === 1) {
      this.send({ type: 'conversation:join', conversationId });
    }
    return () => {
      const curr = this.joinedRooms.get(conversationId) || 0;
      if (curr <= 1) {
        this.joinedRooms.delete(conversationId);
        this.send({ type: 'conversation:leave', conversationId });
      } else {
        this.joinedRooms.set(conversationId, curr - 1);
      }
    };
  }
}

const clients: Record<RealtimeScope, ScopedRealtimeConnection> = {
  member: new ScopedRealtimeConnection('member'),
  staff: new ScopedRealtimeConnection('staff'),
};

export function ensureRealtimeConnected(scope: RealtimeScope, token: string | null) {
  clients[scope].connect(token);
}

export function disconnectRealtime(scope: RealtimeScope) {
  clients[scope].disconnect();
}

export function sendRealtimeEvent(scope: RealtimeScope, payload: Record<string, unknown>) {
  clients[scope].send(payload);
}

export function subscribeRealtime(scope: RealtimeScope, listener: Listener): () => void {
  return clients[scope].subscribe(listener);
}

export function useRealtimeSubscription(
  scope: RealtimeScope,
  enabled: boolean,
  onEvent: (event: RealtimeEvent) => void
) {
  const ref = useRef(onEvent);
  ref.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    return clients[scope].subscribe((evt) => ref.current(evt));
  }, [scope, enabled]);
}

export interface ConversationPresenceState {
  // Staff-side fields
  memberOnline: boolean;
  memberViewing: boolean;
  staffViewers: Array<{ id: number; name: string }>;
  memberTyping: { id: number; name: string } | null;
  staffTyping: Array<{ id: number; name: string; isInternalNote?: boolean }>;
  // Member-side fields
  staffOnline: boolean;
}

const EMPTY_PRESENCE: ConversationPresenceState = {
  memberOnline: false,
  memberViewing: false,
  staffViewers: [],
  memberTyping: null,
  staffTyping: [],
  staffOnline: false,
};

export function useConversationPresence(
  scope: RealtimeScope,
  conversationId: number | null,
  enabled: boolean
) {
  const [presence, setPresence] = useState<ConversationPresenceState>(EMPTY_PRESENCE);
  const lastTypingSentRef = useRef<number>(0);
  const stopTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPresence(EMPTY_PRESENCE);
    if (!enabled || !conversationId) return;

    const leave = clients[scope].joinConversation(conversationId);
    const unsub = clients[scope].subscribe((evt) => {
      if (evt.type === 'presence:state' && Number(evt.conversationId) === conversationId) {
        setPresence({
          memberOnline: Boolean(evt.memberOnline),
          memberViewing: Boolean(evt.memberViewing),
          staffViewers: Array.isArray(evt.staffViewers)
            ? (evt.staffViewers as Array<{ id: number; name: string }>)
            : [],
          memberTyping: (evt.memberTyping as { id: number; name: string } | null) || null,
          staffTyping: Array.isArray(evt.staffTyping)
            ? (evt.staffTyping as Array<{ id: number; name: string; isInternalNote?: boolean }>)
            : [],
          staffOnline: Boolean(evt.staffOnline),
        });
      }
    });

    return () => {
      if (stopTimerRef.current !== null) {
        window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
      unsub();
      leave();
    };
  }, [scope, conversationId, enabled]);

  const notifyTyping = (isInternalNote = false) => {
    if (!enabled || !conversationId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now;
      clients[scope].send({
        type: 'typing:start',
        conversationId,
        isInternalNote,
      });
    }
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
    }
    stopTimerRef.current = window.setTimeout(() => {
      stopTimerRef.current = null;
      lastTypingSentRef.current = 0;
      clients[scope].send({ type: 'typing:stop', conversationId });
    }, 3200);
  };

  const stopTyping = () => {
    if (!enabled || !conversationId) return;
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    lastTypingSentRef.current = 0;
    clients[scope].send({ type: 'typing:stop', conversationId });
  };

  return { presence, notifyTyping, stopTyping };
}
