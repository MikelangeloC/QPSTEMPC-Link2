import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig } from '../src/server/config.ts';
import { openDatabase } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import {
  getMessagingProviderStatus,
  isSafeExternalUrl,
  normalizePhMsisdn,
  sendEmail,
  sendSms,
  setMessagingFetchForTesting,
} from '../src/server/services/messagingService.ts';

const MESSAGING_ENV_KEYS = [
  'SMS_PROVIDER',
  'PHILSMS_API_TOKEN',
  'PHILSMS_SENDER_ID',
  'M360_APP_KEY',
  'M360_APP_SECRET',
  'M360_SHORTCODE_MASK',
  'SMS_GATEWAY_WEBHOOK_URL',
  'EMAIL_PROVIDER',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
] as const;

describe('Phase 2: Multi-Gateway SMS (PhilSMS / M360), Email (Resend / SMTP), SSRF, Backups & Idempotency', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let tmpDir: string;
  let db: ReturnType<typeof openDatabase>;
  let app: ReturnType<typeof createApp>;
  let config: ReturnType<typeof getConfig>;

  beforeEach(() => {
    for (const key of MESSAGING_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    setMessagingFetchForTesting(null);

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-phase2-'));
    config = getConfig({
      nodeEnv: 'test',
      databasePath: path.join(tmpDir, 'test.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);
  });

  afterEach(() => {
    setMessagingFetchForTesting(null);
    for (const key of MESSAGING_ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function loginAdmin(): Promise<string> {
    const claim = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Phase2 Admin',
        email: 'admin.p2@qpstempc.org',
        employeeCode: 'EMP-P200',
        password: 'AdminPassword123!',
      })
      .expect(201);
    return claim.body.token as string;
  }

  it('normalizes PH numbers and dispatches real PhilSMS v3 and M360 payloads cleanly', async () => {
    expect(normalizePhMsisdn('0917-123-4567')).toBe('639171234567');
    expect(normalizePhMsisdn('+63 917 123 4567')).toBe('639171234567');

    // 1. PhilSMS v3 (Recommended PH default)
    process.env.PHILSMS_API_TOKEN = 'test-philsms-token';
    process.env.PHILSMS_SENDER_ID = 'QPSTEMPC';

    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    setMessagingFetchForTesting(async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({ status: 'success', data: { uid: 'philsms-msg-001' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const philsmsRes = await sendSms({
      to: '09171234567',
      message: 'Your QPSTEMPC verification code is 123456',
      purpose: 'otp',
    });
    expect(philsmsRes.ok).toBe(true);
    expect(philsmsRes.provider).toBe('philsms');
    expect(philsmsRes.providerMessageId).toBe('philsms-msg-001');
    expect(calls[0].url).toBe('https://app.philsms.com/api/v3/sms/send');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer test-philsms-token');
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({
      recipient: '639171234567',
      sender_id: 'QPSTEMPC',
      type: 'plain',
    });

    // 2. M360 Globe Business (Enterprise PH alternative)
    delete process.env.PHILSMS_API_TOKEN;
    process.env.M360_APP_KEY = 'm360-key';
    process.env.M360_APP_SECRET = 'm360-secret';
    process.env.M360_SHORTCODE_MASK = 'QPSTEMPC';

    calls.length = 0;
    setMessagingFetchForTesting(async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({ code: 201, name: 'Created', messageId: 'M360-MSG-999' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const m360Res = await sendSms({
      to: '+639178889999',
      message: 'QPSTEMPC Loan Update',
      purpose: 'notice',
    });
    expect(m360Res.ok).toBe(true);
    expect(m360Res.provider).toBe('m360');
    expect(m360Res.providerMessageId).toBe('M360-MSG-999');
    expect(calls[0].url).toBe('https://api.m360.com.ph/v3/api/broadcast');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      app_key: 'm360-key',
      app_secret: 'm360-secret',
      msisdn: '639178889999',
      content: 'QPSTEMPC Loan Update',
      shortcode_mask: 'QPSTEMPC',
      is_intl: false,
    });
  });

  it('dispatches Member Portal OTP via PhilSMS and Staff Recovery email via Resend without leaking sandbox codes', async () => {
    const adminToken = await loginAdmin();

    process.env.PHILSMS_API_TOKEN = 'philsms-live-token';
    process.env.PHILSMS_SENDER_ID = 'QPSTEMPC';
    process.env.RESEND_API_KEY = 're_test_live_key';
    process.env.EMAIL_FROM = 'QPSTEMPC LINK <no-reply@qpstempc.org>';

    const capturedUrls: string[] = [];
    setMessagingFetchForTesting(async (input) => {
      const url = String(input);
      capturedUrls.push(url);
      if (url.includes('philsms.com/api/v3/balance')) {
        return new Response(
          JSON.stringify({ status: 'success', data: { remaining_balance: '1250.00' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('philsms.com/api/v3/sms/send')) {
        return new Response(
          JSON.stringify({ status: 'success', data: { uid: 'otp-uid-123' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('resend.com/emails')) {
        return new Response(
          JSON.stringify({ id: 'email-id-456' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    // Member registration sends OTP via PhilSMS and does NOT return sandboxVerificationCode
    const regRes = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Maria Santos',
        mobileNumber: '09171234567',
        email: 'maria@example.com',
        password: 'MemberPassword123',
        confirmPassword: 'MemberPassword123',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);

    expect(regRes.body.otpChallenge.deliveryStatus).toBe('sent');
    expect(regRes.body.otpChallenge.provider).toBe('philsms');
    expect(regRes.body.otpChallenge.sandboxVerificationCode).toBeUndefined();
    expect(capturedUrls.some((u) => u.includes('app.philsms.com/api/v3/sms/send'))).toBe(true);

    // Staff recovery sends real email via Resend
    const recRes = await request(app)
      .post('/api/auth/recovery/request')
      .send({ email: 'admin.p2@qpstempc.org' })
      .expect(200);
    expect(recRes.body.accepted).toBe(true);
    expect(recRes.body.emailConfigured).toBe(true);
    expect(recRes.body.emailProvider).toBe('resend');
    expect(capturedUrls.some((u) => u.includes('api.resend.com/emails'))).toBe(true);

    // Admin integration check verifies live PhilSMS balance
    const integList = await request(app)
      .get('/api/admin/integrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const smsInteg = integList.body.integrations.find((i: { code: string }) => i.code === 'sms_gateway');
    expect(smsInteg.status).toBe('active');

    const testCheck = await request(app)
      .post(`/api/admin/integrations/${smsInteg.id}/test`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(testCheck.body.operational).toBe(true);
    expect(testCheck.body.message).toContain('1250.00');

    // Admin live test-send works for both SMS and Email
    const testSms = await request(app)
      .post('/api/admin/integrations/messaging/test-send')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ channel: 'sms', recipient: '09171234567' })
      .expect(200);
    expect(testSms.body.ok).toBe(true);
    expect(testSms.body.provider).toBe('philsms');

    const emailRes = await sendEmail({
      to: 'admin.p2@qpstempc.org',
      subject: 'Test',
      text: 'Hello',
    });
    expect(emailRes.ok).toBe(true);
    expect(getMessagingProviderStatus().sms.provider).toBe('philsms');
  });

  it('blocks SSRF private/metadata URLs, verifies checksummed backup download, and enforces X-Idempotency-Key', async () => {
    const adminToken = await loginAdmin();

    // 1. SSRF URL guard unit + route checks
    expect(isSafeExternalUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1:8080/internal').ok).toBe(false);
    expect(isSafeExternalUrl('http://192.168.1.50/hook').ok).toBe(false);
    expect(isSafeExternalUrl('https://bridge.qpstempc.org/api').ok).toBe(true);

    const integList = await request(app)
      .get('/api/admin/integrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const firstIntegId = integList.body.integrations[0].id as number;

    await request(app)
      .patch(`/api/admin/integrations/${firstIntegId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ endpointUrl: 'http://169.254.169.254/latest/meta-data/' })
      .expect(400);

    await request(app)
      .patch(`/api/admin/integrations/${firstIntegId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ endpointUrl: 'https://bridge.qpstempc.org/api' })
      .expect(200);

    // 2. Idempotency on backup creation + checksum-verified download
    const b1 = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', 'backup-key-0001')
      .expect(201);

    const b2 = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', 'backup-key-0001')
      .expect(201);

    expect(b2.headers['x-idempotency-replayed']).toBe('true');
    expect(b2.body.backup.id).toBe(b1.body.backup.id);

    const dlRes = await request(app)
      .get(`/api/admin/backups/${b1.body.backup.id}/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(String(dlRes.headers['content-disposition'])).toContain('attachment;');
    const dlHash = crypto.createHash('sha256').update(dlRes.body).digest('hex');
    expect(dlHash).toBe(b1.body.backup.sha256_hash);

    // Tamper backup file on disk and ensure download refuses with 422 CHECKSUM_MISMATCH
    const backupFilePath = path.join(config.backupDir, b1.body.backup.backup_filename);
    fs.appendFileSync(backupFilePath, 'corrupted');
    await request(app)
      .get(`/api/admin/backups/${b1.body.backup.id}/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(422);

    // 3. Idempotency on POST /api/loans/assessments
    const loanPayload = {
      productId: 'LEGACY-REGULAR-APDS',
      borrowerCategory: 'Member',
      memberName: 'Juan Dela Cruz',
      borrowerAge: 38,
      grossAmount: 100000,
      termMonths: 36,
      annualInterestRatePercent: 9.66,
      monthlyNetPay: 22000,
      existingShareCapital: 15000,
    };

    const a1 = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', 'loan-assess-key-9999')
      .send(loanPayload)
      .expect(201);

    const a2 = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', 'loan-assess-key-9999')
      .send(loanPayload)
      .expect(201);

    expect(a2.headers['x-idempotency-replayed']).toBe('true');
    expect(a1.body.id).toBeGreaterThan(0);
    expect(a2.body.id).toBe(a1.body.id);

    // Malformed idempotency key rejected with 400
    await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', 'bad key!')
      .send(loanPayload)
      .expect(400);
  });
});
