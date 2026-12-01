import dns from 'node:dns/promises';
import net from 'node:net';
import nodemailer from 'nodemailer';

export type SmsProviderId = 'philsms' | 'm360' | 'webhook' | 'unconfigured';
export type EmailProviderId = 'resend' | 'smtp' | 'unconfigured';

export interface MessagingProviderStatus {
  sms: {
    configured: boolean;
    provider: SmsProviderId;
    providerLabel: string;
    senderId: string;
    summary: string;
  };
  email: {
    configured: boolean;
    provider: EmailProviderId;
    providerLabel: string;
    fromAddress: string;
    summary: string;
  };
}

export interface DispatchResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'provider_unconfigured';
  provider: string;
  providerMessageId?: string;
  error?: string;
}

export interface ConnectivityCheckResult {
  operational: boolean;
  status: 'active' | 'unconfigured' | 'unavailable';
  provider: string;
  message: string;
  balanceInfo?: string;
}

type FetchLike = typeof fetch;
let customFetchImpl: FetchLike | null = null;

export function setMessagingFetchForTesting(fn: FetchLike | null): void {
  customFetchImpl = fn;
}

function getFetch(override?: FetchLike): FetchLike {
  return override ?? customFetchImpl ?? globalThis.fetch;
}

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Normalizes Philippine mobile numbers to 12-digit E.164 without leading '+'
 * (e.g., 639171234567), which is the standard format required by PhilSMS and M360.
 */
export function normalizePhMsisdn(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (/^09\d{9}$/.test(digits)) {
    return `63${digits.slice(1)}`;
  }
  if (/^9\d{9}$/.test(digits)) {
    return `63${digits}`;
  }
  if (/^639\d{9}$/.test(digits)) {
    return digits;
  }
  return digits;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local / cloud metadata (169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast / reserved / broadcast
  return false;
}

/**
 * Expands any valid IPv6 address (including WHATWG-normalized IPv4-mapped hex forms such as
 * `::ffff:7f00:1` or `::ffff:a9fe:a9fe` and dotted forms such as `::ffff:127.0.0.1`)
 * into 8 16-bit numeric hextets, or returns null if malformed.
 */
function expandIpv6ToHextets(rawIp: string): number[] | null {
  const withoutZone = rawIp.toLowerCase().split('%')[0];
  let work = withoutZone;

  const lastColon = work.lastIndexOf(':');
  if (lastColon !== -1 && work.slice(lastColon + 1).includes('.')) {
    const v4Part = work.slice(lastColon + 1);
    if (!net.isIPv4(v4Part)) return null;
    const octets = v4Part.split('.').map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    work = `${work.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = work.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];

  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }

  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  if (nums.length !== 8 || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) {
    return null;
  }
  return nums;
}

function hextetsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrReservedIpv6(ip: string): boolean {
  const hextets = expandIpv6ToHextets(ip);
  if (!hextets) return true;

  if (hextets.every((h) => h === 0)) return true; // ::
  if (hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1) return true; // ::1

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96)
  if (hextets.slice(0, 5).every((h) => h === 0) && (hextets[5] === 0xffff || hextets[5] === 0x0000)) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(hextets[6], hextets[7]));
  }

  // IPv4-translated (::ffff:0:0:0/96)
  if (
    hextets[0] === 0 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0xffff &&
    hextets[5] === 0
  ) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(hextets[6], hextets[7]));
  }

  // NAT64 well-known prefix (64:ff9b::/96)
  if (hextets[0] === 0x0064 && hextets[1] === 0xff9b && hextets.slice(2, 6).every((h) => h === 0)) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(hextets[6], hextets[7]));
  }

  // 6to4 (2002::/16)
  if (hextets[0] === 0x2002) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(hextets[1], hextets[2]));
  }

  if ((hextets[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((hextets[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((hextets[0] & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (hextets[0] === 0x2001 && hextets[1] === 0x0db8) return true; // documentation

  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, '');
  if (net.isIPv4(clean)) return isPrivateOrReservedIpv4(clean);
  if (net.isIPv6(clean)) return isPrivateOrReservedIpv6(clean);
  return true;
}

const BLOCKED_WILDCARD_DNS_SUFFIXES = [
  '.nip.io',
  '.sslip.io',
  '.xip.io',
  '.localtest.me',
  '.lvh.me',
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
];

/**
 * Validates external integration / webhook URLs against SSRF vectors
 * (blocks non-HTTP(S) schemes, credentials, localhost, RFC1918/reserved IPv4 & IPv6,
 * WHATWG-normalized IPv4-mapped IPv6 hex literals, cloud metadata hostnames, and wildcard loopback DNS).
 */
export function isSafeExternalUrl(rawUrl: string): { ok: boolean; reason?: string; parsed?: URL } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    return { ok: false, reason: 'Only HTTP/HTTPS endpoints are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded credentials in endpoint URLs are not permitted.' };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata' ||
    hostname === 'instance-data' ||
    hostname === '0.0.0.0' ||
    BLOCKED_WILDCARD_DNS_SUFFIXES.some((sfx) => hostname.endsWith(sfx))
  ) {
    return { ok: false, reason: 'Loopback, internal, wildcard-DNS, and cloud metadata hostnames are blocked.' };
  }
  if (net.isIPv4(hostname) && isPrivateOrReservedIpv4(hostname)) {
    return { ok: false, reason: 'Private, loopback, or link-local IPv4 addresses are blocked.' };
  }
  if (net.isIPv6(hostname) && isPrivateOrReservedIpv6(hostname)) {
    return { ok: false, reason: 'Private, loopback, or IPv4-mapped reserved IPv6 addresses are blocked.' };
  }
  return { ok: true, parsed };
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family?: number }>>;

/**
 * Asynchronous SSRF validation with live DNS resolution verification (QA-C-005).
 * Blocks any hostname that resolves to a private, loopback, link-local, or reserved IPv4/IPv6 address.
 */
export async function validateSafeExternalUrlWithDns(
  rawUrl: string,
  options?: { requireResolvable?: boolean; lookupFn?: DnsLookupFn }
): Promise<{ ok: boolean; reason?: string; parsed?: URL; resolvedAddresses?: string[] }> {
  const staticCheck = isSafeExternalUrl(rawUrl);
  if (!staticCheck.ok || !staticCheck.parsed) {
    return staticCheck;
  }

  const hostname = staticCheck.parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (net.isIPv4(hostname) || net.isIPv6(hostname)) {
    return { ok: true, parsed: staticCheck.parsed, resolvedAddresses: [hostname] };
  }

  const lookupFn: DnsLookupFn =
    options?.lookupFn ??
    (async (host: string) => {
      const records = await dns.lookup(host, { all: true, verbatim: true });
      return records.map((r) => ({ address: r.address, family: r.family }));
    });

  try {
    const records = await lookupFn(hostname);
    if (!records || records.length === 0) {
      if (options?.requireResolvable !== false) {
        return { ok: false, reason: 'External hostname did not resolve to any IP address.' };
      }
      return { ok: true, parsed: staticCheck.parsed, resolvedAddresses: [] };
    }

    const addresses: string[] = [];
    for (const rec of records) {
      const addr = String(rec.address || '').trim();
      if (!addr || isPrivateOrReservedIp(addr)) {
        return {
          ok: false,
          reason: `Resolved IP address (${addr || 'unknown'}) is in a blocked private, loopback, or reserved range.`,
        };
      }
      addresses.push(addr);
    }

    return { ok: true, parsed: staticCheck.parsed, resolvedAddresses: addresses };
  } catch {
    if (options?.requireResolvable !== false) {
      return { ok: false, reason: 'Unable to verify DNS resolution for external webhook hostname.' };
    }
    return { ok: true, parsed: staticCheck.parsed, resolvedAddresses: [] };
  }
}

export function resolveSmsProvider(): {
  provider: SmsProviderId;
  label: string;
  senderId: string;
  configured: boolean;
} {
  const forced = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
  const hasPhilsms = Boolean(process.env.PHILSMS_API_TOKEN?.trim());
  const hasM360 = Boolean(process.env.M360_APP_KEY?.trim() && process.env.M360_APP_SECRET?.trim());
  const hasWebhook = Boolean(process.env.SMS_GATEWAY_WEBHOOK_URL?.trim());

  const pick = (id: SmsProviderId) => {
    if (id === 'philsms') {
      return {
        provider: 'philsms' as const,
        label: 'PhilSMS REST API v3 (Philippines)',
        senderId: (process.env.PHILSMS_SENDER_ID || 'QPSTEMPC').trim(),
        configured: hasPhilsms,
      };
    }
    if (id === 'm360') {
      return {
        provider: 'm360' as const,
        label: 'M360 Globe Business SMS (Philippines)',
        senderId: (process.env.M360_SHORTCODE_MASK || 'QPSTEMPC').trim(),
        configured: hasM360,
      };
    }
    if (id === 'webhook') {
      return {
        provider: 'webhook' as const,
        label: 'Custom Cooperative SMS Webhook',
        senderId: (process.env.PHILSMS_SENDER_ID || 'QPSTEMPC').trim(),
        configured: hasWebhook,
      };
    }
    return {
      provider: 'unconfigured' as const,
      label: 'SMS Gateway Ready (PhilSMS / M360)',
      senderId: (process.env.PHILSMS_SENDER_ID || 'QPSTEMPC').trim(),
      configured: false,
    };
  };

  if (forced === 'philsms' || forced === 'm360' || forced === 'webhook') {
    return pick(forced);
  }
  if (hasPhilsms) return pick('philsms');
  if (hasM360) return pick('m360');
  if (hasWebhook) return pick('webhook');
  return pick('unconfigured');
}

export function resolveEmailProvider(): {
  provider: EmailProviderId;
  label: string;
  fromAddress: string;
  configured: boolean;
} {
  const forced = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(process.env.SMTP_HOST?.trim());
  const fromAddress = (
    process.env.EMAIL_FROM ||
    process.env.SMTP_FROM ||
    'QPSTEMPC LINK <no-reply@qpstempc.org>'
  ).trim();

  if (forced === 'resend') {
    return {
      provider: 'resend',
      label: 'Resend Transactional Email API',
      fromAddress,
      configured: hasResend,
    };
  }
  if (forced === 'smtp') {
    return {
      provider: 'smtp',
      label: 'Organizational SMTP Email Relay',
      fromAddress,
      configured: hasSmtp,
    };
  }
  if (hasResend) {
    return {
      provider: 'resend',
      label: 'Resend Transactional Email API',
      fromAddress,
      configured: true,
    };
  }
  if (hasSmtp) {
    return {
      provider: 'smtp',
      label: 'Organizational SMTP Email Relay',
      fromAddress,
      configured: true,
    };
  }
  return {
    provider: 'unconfigured',
    label: 'Email Delivery Ready (Resend API / SMTP)',
    fromAddress,
    configured: false,
  };
}

export function getMessagingProviderStatus(): MessagingProviderStatus {
  const sms = resolveSmsProvider();
  const email = resolveEmailProvider();

  return {
    sms: {
      configured: sms.configured,
      provider: sms.provider,
      providerLabel: sms.label,
      senderId: sms.senderId,
      summary: sms.configured
        ? `${sms.label} connected (Sender ID: ${sms.senderId}).`
        : 'No SMS gateway configured. Set PHILSMS_API_TOKEN (recommended PH gateway) or M360_APP_KEY + M360_APP_SECRET to enable live SMS.',
    },
    email: {
      configured: email.configured,
      provider: email.provider,
      providerLabel: email.label,
      fromAddress: email.fromAddress,
      summary: email.configured
        ? `${email.label} connected (From: ${email.fromAddress}).`
        : 'No email transport configured. Set RESEND_API_KEY (recommended) or SMTP_HOST to enable live email delivery.',
    },
  };
}

export async function sendSms(params: {
  to: string;
  message: string;
  purpose?: 'otp' | 'broadcast' | 'notice' | 'test';
  fetchImpl?: FetchLike;
}): Promise<DispatchResult> {
  const resolved = resolveSmsProvider();
  if (!resolved.configured || resolved.provider === 'unconfigured') {
    return {
      ok: false,
      status: 'provider_unconfigured',
      provider: 'unconfigured',
      error: 'SMS gateway not configured (set PHILSMS_API_TOKEN or M360_APP_KEY/M360_APP_SECRET).',
    };
  }

  const msisdn = normalizePhMsisdn(params.to);
  if (!/^639\d{9}$/.test(msisdn)) {
    return {
      ok: false,
      status: 'failed',
      provider: resolved.provider,
      error: 'Invalid Philippine mobile number format.',
    };
  }

  const fetchFn = getFetch(params.fetchImpl);

  try {
    if (resolved.provider === 'philsms') {
      const token = process.env.PHILSMS_API_TOKEN!.trim();
      const resp = await fetchFn('https://app.philsms.com/api/v3/sms/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          recipient: msisdn,
          sender_id: resolved.senderId,
          type: 'plain',
          message: params.message,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { uid?: string; id?: string };
      };

      if (!resp.ok || payload.status === 'error') {
        return {
          ok: false,
          status: 'failed',
          provider: 'philsms',
          error: payload.message || `PhilSMS returned HTTP ${resp.status}`,
        };
      }

      return {
        ok: true,
        status: 'sent',
        provider: 'philsms',
        providerMessageId: payload.data?.uid || payload.data?.id || undefined,
      };
    }

    if (resolved.provider === 'm360') {
      const resp = await fetchFn('https://api.m360.com.ph/v3/api/broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          app_key: process.env.M360_APP_KEY!.trim(),
          app_secret: process.env.M360_APP_SECRET!.trim(),
          msisdn,
          content: params.message,
          shortcode_mask: resolved.senderId,
          is_intl: false,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        code?: number;
        messageId?: string;
        message?: string;
        name?: string;
      };

      if (!resp.ok || (payload.code && payload.code >= 400)) {
        return {
          ok: false,
          status: 'failed',
          provider: 'm360',
          error: payload.message || payload.name || `M360 returned HTTP ${resp.status}`,
        };
      }

      return {
        ok: true,
        status: 'sent',
        provider: 'm360',
        providerMessageId: payload.messageId || undefined,
      };
    }

    if (resolved.provider === 'webhook') {
      const rawUrl = process.env.SMS_GATEWAY_WEBHOOK_URL!.trim();
      const urlCheck = await validateSafeExternalUrlWithDns(rawUrl, { requireResolvable: true });
      if (!urlCheck.ok) {
        return {
          ok: false,
          status: 'failed',
          provider: 'webhook',
          error: `Blocked SMS webhook URL: ${urlCheck.reason}`,
        };
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (process.env.SMS_GATEWAY_WEBHOOK_SECRET?.trim()) {
        headers.Authorization = `Bearer ${process.env.SMS_GATEWAY_WEBHOOK_SECRET.trim()}`;
      }
      const resp = await fetchFn(rawUrl, {
        method: 'POST',
        headers,
        redirect: 'manual',
        body: JSON.stringify({
          recipient: msisdn,
          senderId: resolved.senderId,
          purpose: params.purpose || 'notice',
          message: params.message,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (resp.status >= 300 && resp.status < 400) {
        return {
          ok: false,
          status: 'failed',
          provider: 'webhook',
          error: `Blocked SMS webhook redirect (HTTP ${resp.status}). Redirects are disabled to prevent SSRF bypass.`,
        };
      }
      if (!resp.ok) {
        return {
          ok: false,
          status: 'failed',
          provider: 'webhook',
          error: `SMS webhook returned HTTP ${resp.status}`,
        };
      }
      return { ok: true, status: 'sent', provider: 'webhook' };
    }

    return {
      ok: false,
      status: 'provider_unconfigured',
      provider: 'unconfigured',
      error: 'No SMS provider configured.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      provider: resolved.provider,
      error: err instanceof Error ? err.message : 'SMS dispatch network error',
    };
  }
}

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  fetchImpl?: FetchLike;
}): Promise<DispatchResult> {
  const resolved = resolveEmailProvider();
  if (!resolved.configured || resolved.provider === 'unconfigured') {
    return {
      ok: false,
      status: 'provider_unconfigured',
      provider: 'unconfigured',
      error: 'Email provider not configured (set RESEND_API_KEY or SMTP_HOST).',
    };
  }

  const recipient = String(params.to || '').trim();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return {
      ok: false,
      status: 'failed',
      provider: resolved.provider,
      error: 'Invalid recipient email address.',
    };
  }

  const fetchFn = getFetch(params.fetchImpl);

  try {
    if (resolved.provider === 'resend') {
      const resp = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          from: resolved.fromAddress,
          to: [recipient],
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };

      if (!resp.ok) {
        return {
          ok: false,
          status: 'failed',
          provider: 'resend',
          error: payload.message || payload.name || `Resend returned HTTP ${resp.status}`,
        };
      }

      return {
        ok: true,
        status: 'sent',
        provider: 'resend',
        providerMessageId: payload.id || undefined,
      };
    }

    if (resolved.provider === 'smtp') {
      const transporter = createSmtpTransporter();
      const info = await transporter.sendMail({
        from: resolved.fromAddress,
        to: recipient,
        subject: params.subject,
        text: params.text,
        ...(params.html ? { html: params.html } : {}),
      });
      return {
        ok: true,
        status: 'sent',
        provider: 'smtp',
        providerMessageId: info.messageId || undefined,
      };
    }

    return {
      ok: false,
      status: 'provider_unconfigured',
      provider: 'unconfigured',
      error: 'No email provider configured.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      provider: resolved.provider,
      error: err instanceof Error ? err.message : 'Email dispatch error',
    };
  }
}

export async function verifySmsProviderConnectivity(
  fetchImpl?: FetchLike
): Promise<ConnectivityCheckResult> {
  const resolved = resolveSmsProvider();
  if (!resolved.configured || resolved.provider === 'unconfigured') {
    return {
      operational: false,
      status: 'unconfigured',
      provider: 'unconfigured',
      message:
        'SMS gateway is not configured. Set PHILSMS_API_TOKEN (recommended PH provider) or M360_APP_KEY + M360_APP_SECRET in server environment variables.',
    };
  }

  const fetchFn = getFetch(fetchImpl);

  try {
    if (resolved.provider === 'philsms') {
      const resp = await fetchFn('https://app.philsms.com/api/v3/balance', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${process.env.PHILSMS_API_TOKEN!.trim()}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6_000),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { remaining_balance?: string | number };
      };
      if (!resp.ok || payload.status === 'error') {
        return {
          operational: false,
          status: 'unavailable',
          provider: 'philsms',
          message: `PhilSMS authentication/connectivity check failed: ${payload.message || `HTTP ${resp.status}`}`,
        };
      }
      const balance = payload.data?.remaining_balance;
      return {
        operational: true,
        status: 'active',
        provider: 'philsms',
        balanceInfo: balance !== undefined ? String(balance) : undefined,
        message: `PhilSMS REST API v3 connected (Sender ID: ${resolved.senderId}${balance !== undefined ? `, Balance: ${balance}` : ''}).`,
      };
    }

    if (resolved.provider === 'm360') {
      // M360 v3 does not expose a free read-only ping endpoint without consuming SMS credits;
      // verify credentials + sender ID presence cleanly and instruct admin to use Test Send if desired.
      return {
        operational: true,
        status: 'active',
        provider: 'm360',
        message: `M360 Globe Business credentials verified in server environment (Shortcode Mask: ${resolved.senderId}). Use Send Test SMS to verify live handset delivery.`,
      };
    }

    if (resolved.provider === 'webhook') {
      const check = isSafeExternalUrl(process.env.SMS_GATEWAY_WEBHOOK_URL!.trim());
      if (!check.ok) {
        return {
          operational: false,
          status: 'unavailable',
          provider: 'webhook',
          message: `Configured SMS webhook URL rejected: ${check.reason}`,
        };
      }
      return {
        operational: true,
        status: 'active',
        provider: 'webhook',
        message: `Custom SMS webhook URL validated (${check.parsed!.origin}). Use Send Test SMS to verify endpoint acceptance.`,
      };
    }
  } catch (err) {
    return {
      operational: false,
      status: 'unavailable',
      provider: resolved.provider,
      message: `SMS connectivity check error: ${err instanceof Error ? err.message : 'Network failure'}`,
    };
  }

  return {
    operational: false,
    status: 'unconfigured',
    provider: 'unconfigured',
    message: 'SMS gateway is not configured.',
  };
}

export async function verifyEmailProviderConnectivity(
  fetchImpl?: FetchLike
): Promise<ConnectivityCheckResult> {
  const resolved = resolveEmailProvider();
  if (!resolved.configured || resolved.provider === 'unconfigured') {
    return {
      operational: false,
      status: 'unconfigured',
      provider: 'unconfigured',
      message:
        'Email delivery is not configured. Set RESEND_API_KEY (recommended) or SMTP_HOST in server environment variables.',
    };
  }

  const fetchFn = getFetch(fetchImpl);

  try {
    if (resolved.provider === 'resend') {
      const resp = await fetchFn('https://api.resend.com/domains', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6_000),
      });
      if (!resp.ok) {
        const payload = (await resp.json().catch(() => ({}))) as { message?: string };
        return {
          operational: false,
          status: 'unavailable',
          provider: 'resend',
          message: `Resend API check failed: ${payload.message || `HTTP ${resp.status}`}`,
        };
      }
      return {
        operational: true,
        status: 'active',
        provider: 'resend',
        message: `Resend Email API connected (From: ${resolved.fromAddress}).`,
      };
    }

    if (resolved.provider === 'smtp') {
      const transporter = createSmtpTransporter();
      await transporter.verify();
      return {
        operational: true,
        status: 'active',
        provider: 'smtp',
        message: `SMTP relay verified (${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}, From: ${resolved.fromAddress}).`,
      };
    }
  } catch (err) {
    return {
      operational: false,
      status: 'unavailable',
      provider: resolved.provider,
      message: `Email connectivity check failed: ${err instanceof Error ? err.message : 'Network error'}`,
    };
  }

  return {
    operational: false,
    status: 'unconfigured',
    provider: 'unconfigured',
    message: 'Email provider is not configured.',
  };
}
