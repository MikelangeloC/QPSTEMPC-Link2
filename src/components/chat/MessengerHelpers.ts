/**
 * Shared Messenger-style formatting and UX helpers for QPSTEMPC LINK
 * (used by both Staff Communications Center and Member Portal Messaging).
 */

export function parseIsoUtc(value?: string | null): Date | null {
  if (!value) return null;
  const normalized = value.includes('T')
    ? value.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(value)
      ? value
      : `${value}Z`
    : `${value.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatRelativeTime(value?: string | null): string {
  const d = parseIsoUtc(value);
  if (!d) return '';
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m`;
  if (diffSec < 86400 && d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (diffSec < 6 * 86400) {
    return d.toLocaleDateString([], { weekday: 'short' });
  }
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: '2-digit' } : {}),
  });
}

export function formatTimeOnly(value?: string | null): string {
  const d = parseIsoUtc(value);
  if (!d) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDayDivider(value?: string | null): string {
  const d = parseIsoUtc(value);
  if (!d) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], {
    month: 'long',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function getDayKey(value?: string | null): string {
  const d = parseIsoUtc(value);
  if (!d) return '';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function getAvatarInitials(name?: string | null, fallback = 'M'): string {
  if (!name) return fallback;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
  return initials || fallback;
}

const AVATAR_TONES = [
  'bg-[#E6F4EA] text-link-deep',
  'bg-[#E8F0FE] text-link-info',
  'bg-link-warning-bg text-link-warning',
  'bg-[#F1F5F9] text-link-text',
  'bg-[#ECFDF5] text-link-success',
  'bg-link-info-bg text-link-info',
];

export function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function humanizeStaffStatus(status: string): string {
  const map: Record<string, string> = {
    new: 'New',
    pending_assignment: 'Pending Assignment',
    assigned: 'Assigned',
    in_progress: 'In Progress',
    waiting_for_member: 'Waiting for Member',
    waiting_for_department: 'Waiting for Dept',
    resolved: 'Resolved',
    closed: 'Closed',
    reopened: 'Reopened',
  };
  return map[status] || status.replace(/_/g, ' ');
}

export function humanizeMemberStatus(status: string): { label: string; toneClass: string } {
  switch (status) {
    case 'waiting_for_member':
      return { label: 'Reply needed', toneClass: 'text-link-warning' };
    case 'resolved':
      return { label: 'Resolved', toneClass: 'text-link-deep' };
    case 'closed':
      return { label: 'Closed', toneClass: 'text-link-text-muted' };
    case 'reopened':
      return { label: 'Reopened', toneClass: 'text-link-info' };
    default:
      return { label: 'Active', toneClass: 'text-link-deep' };
  }
}

export function isNearScrollBottom(el: HTMLElement | null, thresholdPx = 140): boolean {
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight <= thresholdPx;
}
