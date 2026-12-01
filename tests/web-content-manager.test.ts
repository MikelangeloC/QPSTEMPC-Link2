import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SITE_CONTENT } from '../src/lib/siteContent.ts';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

describe('Web Content Manager (CMS) E2E & RBAC', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let employeeToken: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-cms-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'cms.sqlite'),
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
        fullName: 'CMS SysAdmin',
        email: 'cms.admin@qpstempc.org',
        employeeCode: 'EMP-CMS1',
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
        employeeCode: 'EMP-CMS2',
        fullName: 'Standard Staff',
        email: 'staff.cms@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: empRole.id,
        primaryDepartmentId: deptsRes.body.departments[0].id,
        mustChangePassword: false,
      })
      .expect(201);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff.cms@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    employeeToken = login.body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('blocks unauthorized staff from viewing or editing web content', async () => {
    await request(app)
      .get('/api/internal/portal-admin/content')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app)
      .put('/api/internal/portal-admin/site-content')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send(DEFAULT_SITE_CONTENT)
      .expect(403);
  });

  it('persists live homepage content edits to /api/portal/public/overview and supports clean reset', async () => {
    const updatedPayload = {
      ...DEFAULT_SITE_CONTENT,
      hero: {
        ...DEFAULT_SITE_CONTENT.hero,
        headline: 'Empowering Quezon Teachers Since 1991.',
        tagline: '“Serbisyong Kooperatiba para sa Guro.”',
      },
      directory: {
        ...DEFAULT_SITE_CONTENT.directory,
        satelliteOffices: [
          ...DEFAULT_SITE_CONTENT.directory.satelliteOffices,
          { name: 'Infanta Satellite Desk', area: 'Northern Quezon Districts' },
        ],
      },
    };

    const putRes = await request(app)
      .put('/api/internal/portal-admin/site-content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(updatedPayload)
      .expect(200);

    expect(putRes.body.siteContent.hero.headline).toBe('Empowering Quezon Teachers Since 1991.');
    expect(putRes.body.siteContent.directory.satelliteOffices).toHaveLength(4);

    // Public homepage overview immediately reflects the published changes
    const pub = await request(app).get('/api/portal/public/overview').expect(200);
    expect(pub.body.siteContent.hero.headline).toBe('Empowering Quezon Teachers Since 1991.');
    expect(pub.body.siteContent.directory.satelliteOffices[3].name).toBe('Infanta Satellite Desk');

    // Reset restores defaults
    await request(app)
      .post('/api/internal/portal-admin/site-content/reset')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const pubAfterReset = await request(app).get('/api/portal/public/overview').expect(200);
    expect(pubAfterReset.body.siteContent.hero.headline).toBe(DEFAULT_SITE_CONTENT.hero.headline);
    expect(pubAfterReset.body.siteContent.directory.satelliteOffices).toHaveLength(3);
  });

  it('supports create, edit, unpublish, and delete for Announcements and Help Center FAQs', async () => {
    // 1. Announcement CRUD
    const createdAnn = await request(app)
      .post('/api/internal/portal-admin/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Annual General Assembly 2026',
        summary: 'Registration opens next Monday.',
        body: 'All active cooperative members are invited to pre-register online.',
        priority: 'important',
        isPinned: true,
        approvalStatus: 'published',
      })
      .expect(201);
    const annId = createdAnn.body.announcement.id;

    // Edit & unpublish (archive)
    const patchedAnn = await request(app)
      .patch(`/api/internal/portal-admin/announcements/${annId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Annual General Assembly 2026 (Updated)',
        approvalStatus: 'archived',
      })
      .expect(200);
    expect(patchedAnn.body.announcement.title).toBe('Annual General Assembly 2026 (Updated)');
    expect(patchedAnn.body.announcement.approval_status).toBe('archived');

    // Archived announcement must not appear in public overview
    const pubOverview = await request(app).get('/api/portal/public/overview').expect(200);
    expect(
      pubOverview.body.announcements.some((a: { id: number }) => a.id === annId)
    ).toBe(false);

    // Delete announcement
    await request(app)
      .delete(`/api/internal/portal-admin/announcements/${annId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 2. Help Center FAQ CRUD
    const createdHelp = await request(app)
      .post('/api/internal/portal-admin/help-articles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'How to Book QPSTEMPC Dormitel Online',
        category: 'Dormitel',
        articleType: 'guide',
        summary: 'Check live room availability and reserve online.',
        contentMarkdown: 'Visit /portal/dormitel, choose your dates, and select your preferred room category.',
        isPublic: true,
        approvalStatus: 'published',
        sortOrder: 1,
      })
      .expect(201);
    const helpId = createdHelp.body.article.id;

    const patchedHelp = await request(app)
      .patch(`/api/internal/portal-admin/help-articles/${helpId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Updated Dormitel Booking Guide',
        approvalStatus: 'draft',
      })
      .expect(200);
    expect(patchedHelp.body.article.title).toBe('Updated Dormitel Booking Guide');
    expect(patchedHelp.body.article.approval_status).toBe('draft');

    // Draft FAQ must not appear in public overview
    const pubAfterDraft = await request(app).get('/api/portal/public/overview').expect(200);
    expect(
      pubAfterDraft.body.helpArticles.some((h: { id: number }) => h.id === helpId)
    ).toBe(false);

    // Delete FAQ
    await request(app)
      .delete(`/api/internal/portal-admin/help-articles/${helpId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
