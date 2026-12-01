import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateLoanAssessment,
  getProductRateForTerm,
  getTodayIsoDate,
  selectDefaultTermForProduct,
} from '../src/lib/loanCalculatorEngine.ts';
import { DEFAULT_SITE_CONTENT } from '../src/lib/siteContent.ts';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

// Minimal valid 1x1 PNG binary (magic bytes 89 50 4E 47 0D 0A 1A 0A + IHDR + IDAT + IEND)
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489' +
    '0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

describe('Priority 3 — CMS Media Uploads & Public Loan Estimator', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let employeeToken: string;
  let uploadedAssetId: number;
  let uploadedAssetUrl: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-p3-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'p3.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'P3 SysAdmin',
        email: 'p3.admin@qpstempc.org',
        employeeCode: 'EMP-P3A',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const empRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee');

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-P3E',
        fullName: 'Standard Staff P3',
        email: 'staff.p3@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: empRole.id,
        primaryDepartmentId: deptsRes.body.departments[0].id,
        mustChangePassword: false,
      })
      .expect(201);

    const login = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'staff.p3@qpstempc.org',
        password: 'StaffPassword!2026',
      })
      .expect(200);
    employeeToken = login.body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves active cooperative loan products publicly and computes valid assessments', async () => {
    const res = await request(app).get('/api/portal/public/loan-config').expect(200);
    const loanConfig = res.body.config;
    expect(loanConfig).toBeTruthy();
    expect(Array.isArray(loanConfig.products)).toBe(true);
    expect(loanConfig.products.length).toBeGreaterThan(3);
    expect(loanConfig.generalRules).toBeTruthy();

    const apdsProduct = loanConfig.products.find((p: { isApds?: boolean }) => p.isApds);
    expect(apdsProduct).toBeTruthy();

    const term = selectDefaultTermForProduct(apdsProduct, 35, 'Member', 100000);
    const rate = getProductRateForTerm(apdsProduct, term, 100000, 20000);
    const assessment = calculateLoanAssessment(
      {
        memberName: 'Public Visitor',
        borrowerAge: 35,
        borrowerCategory: 'Member',
        productId: apdsProduct.productId,
        grossAmount: 100000,
        termMonths: term,
        annualInterestRatePercent: rate,
        monthlyNetPay: 25000,
        existingShareCapital: 20000,
        outstandingLoanBalance: 0,
        startDate: getTodayIsoDate(),
      },
      loanConfig
    );

    expect(assessment.totalMonthlyPayment).toBeGreaterThan(0);
    expect(assessment.netProceeds).toBeGreaterThan(0);
    expect(assessment.netProceeds).toBeLessThanOrEqual(100000);
  });

  it('exposes /portal/loan-estimator in robots.txt, sitemap.xml, and llms.txt', async () => {
    const robots = await request(app).get('/robots.txt').expect(200);
    expect(robots.text).toContain('Allow: /portal/loan-estimator');

    const sitemap = await request(app).get('/sitemap.xml').expect(200);
    expect(sitemap.text).toContain('/portal/loan-estimator');

    const llms = await request(app).get('/llms.txt').expect(200);
    expect(llms.text).toContain('/portal/loan-estimator');
  });

  it('blocks unauthorized staff from uploading CMS media and rejects spoofed SVG/script payloads', async () => {
    await request(app)
      .post('/api/internal/portal-admin/cms/media')
      .set('Authorization', `Bearer ${employeeToken}`)
      .attach('image', VALID_PNG_BYTES, { filename: 'banner.png', contentType: 'image/png' })
      .expect(403);

    const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const rejected = await request(app)
      .post('/api/internal/portal-admin/cms/media')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', fakeSvg, { filename: 'spoofed.jpg', contentType: 'image/jpeg' })
      .expect(400);
    expect(rejected.body.code).toBe('INVALID_IMAGE_FORMAT');
  });

  it('uploads a verified PNG, serves it publicly with nosniff, publishes it to homepage, and cleans up on delete', async () => {
    const uploadRes = await request(app)
      .post('/api/internal/portal-admin/cms/media')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('slotHint', 'hero')
      .field('altText', 'QPSTEMPC Headquarters Banner')
      .attach('image', VALID_PNG_BYTES, { filename: 'campus-hero.png', contentType: 'image/png' })
      .expect(201);

    expect(uploadRes.body.media.id).toBeGreaterThan(0);
    expect(uploadRes.body.media.url).toMatch(/^\/api\/portal\/public\/cms-media\/cms-[a-f0-9]{24}\.png$/);
    uploadedAssetId = uploadRes.body.media.id;
    uploadedAssetUrl = uploadRes.body.media.url;

    // Public image serving verifies safe Content-Type and nosniff header
    const imgRes = await request(app).get(uploadedAssetUrl).expect(200);
    expect(imgRes.headers['content-type']).toContain('image/png');
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(imgRes.body, VALID_PNG_BYTES)).toBe(0);

    // Reject arbitrary external URLs in siteContent.media
    await request(app)
      .put('/api/internal/portal-admin/site-content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...DEFAULT_SITE_CONTENT,
        media: {
          ...DEFAULT_SITE_CONTENT.media,
          heroImageUrl: 'https://evil.example/tracker.png',
        },
      })
      .expect(400);

    // Save uploaded CMS media URL into homepage siteContent.media.heroImageUrl
    const saveRes = await request(app)
      .put('/api/internal/portal-admin/site-content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...DEFAULT_SITE_CONTENT,
        media: {
          ...DEFAULT_SITE_CONTENT.media,
          heroImageUrl: uploadedAssetUrl,
        },
      })
      .expect(200);
    expect(saveRes.body.siteContent.media.heroImageUrl).toBe(uploadedAssetUrl);

    // Confirm public overview publishes the custom CMS image
    const publicOverview = await request(app).get('/api/portal/public/overview').expect(200);
    expect(publicOverview.body.siteContent.media.heroImageUrl).toBe(uploadedAssetUrl);

    // Delete the media asset -> automatically clears homepage slot & returns 404 on public URL
    const delRes = await request(app)
      .delete(`/api/internal/portal-admin/cms/media/${uploadedAssetId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);
    expect(delRes.body.clearedSiteContent).toBe(true);

    await request(app).get(uploadedAssetUrl).expect(404);

    const overviewAfterDelete = await request(app).get('/api/portal/public/overview').expect(200);
    expect(overviewAfterDelete.body.siteContent.media.heroImageUrl).toBe('');
  });
});
