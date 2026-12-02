import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import {
  DEFAULT_STAFF_THEME_ID,
  STAFF_THEMES,
  STAFF_THEME_IDS,
  isStaffThemeId,
  normalizeStaffThemeId,
} from '../src/lib/staffThemes.ts';

function buildTestConfig(tmpDir: string): AppConfig {
  return getConfig({
    nodeEnv: 'test',
    databasePath: path.join(tmpDir, 'staff-themes.sqlite'),
    storageRoot: path.join(tmpDir, 'uploads'),
    backupDir: path.join(tmpDir, 'backups'),
    requireExistingDatabase: false,
    disableAutoBackup: true,
  });
}

describe('Staff Workspace Themes — Migration v26 & Preferences Persistence', () => {
  let tmpDir: string;
  let db: AppDb;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let staffToken: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-themes-'));
    fs.mkdirSync(path.join(tmpDir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'backups'), { recursive: true });

    const config = buildTestConfig(tmpDir);
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Theme Admin',
        email: 'theme.admin@qpstempc.test',
        employeeCode: 'THM-ADM-01',
        password: 'ThemeAdminPassword!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const depts = db.prepare('SELECT id, code FROM departments').all() as Array<{ id: number; code: string }>;
    const roles = db.prepare('SELECT id, code FROM roles').all() as Array<{ id: number; code: string }>;
    const employeeRoleId = roles.find((r) => r.code === 'employee')!.id;
    const lonDeptId = depts.find((d) => d.code === 'LON')!.id;

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'THM-STF-01',
        fullName: 'Theme Loans Officer',
        email: 'theme.staff@qpstempc.test',
        initialPassword: 'ThemeStaffPassword!2026',
        roleId: employeeRoleId,
        primaryDepartmentId: lonDeptId,
        positionTitle: 'Loans Officer',
        mustChangePassword: false,
      })
      .expect(201);

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'theme.staff@qpstempc.test',
        password: 'ThemeStaffPassword!2026',
      })
      .expect(200);
    staffToken = staffLogin.body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('provisions migration v26 with user_preferences.theme column defaulting to cooperative-green', () => {
    const maxVersion = (
      db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v: number }
    ).v;
    expect(maxVersion).toBe(26);

    const cols = db.prepare('PRAGMA table_info(user_preferences)').all() as Array<{
      name: string;
      dflt_value: string | null;
    }>;
    const themeCol = cols.find((c) => c.name === 'theme');
    expect(themeCol).toBeDefined();
    expect(themeCol?.dflt_value).toContain(DEFAULT_STAFF_THEME_ID);
  });

  it('validates staff theme catalog helpers and includes light and dark presets', () => {
    expect(STAFF_THEMES.length).toBe(STAFF_THEME_IDS.length);
    expect(STAFF_THEMES.some((t) => t.mode === 'light')).toBe(true);
    expect(STAFF_THEMES.some((t) => t.mode === 'dark')).toBe(true);
    expect(isStaffThemeId('midnight-forest')).toBe(true);
    expect(isStaffThemeId('not-a-theme')).toBe(false);
    expect(normalizeStaffThemeId('obsidian-slate')).toBe('obsidian-slate');
    expect(normalizeStaffThemeId('invalid')).toBe(DEFAULT_STAFF_THEME_ID);
    expect(normalizeStaffThemeId(undefined)).toBe(DEFAULT_STAFF_THEME_ID);
  });

  it('returns default cooperative-green theme in GET /api/auth/me before customization', async () => {
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(me.body.preferences.theme).toBe(DEFAULT_STAFF_THEME_ID);
  });

  it('saves selected theme via PUT /api/auth/preferences without clobbering other preference fields', async () => {
    // First set non-theme preferences
    await request(app)
      .put('/api/auth/preferences')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        emailNotifications: false,
        inAppNotifications: true,
        digestFrequency: 'weekly',
        compactTables: true,
      })
      .expect(200);

    // Partial theme-only update from header quick picker
    const putRes = await request(app)
      .put('/api/auth/preferences')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theme: 'midnight-forest' })
      .expect(200);

    expect(putRes.body.success).toBe(true);
    expect(putRes.body.preferences.theme).toBe('midnight-forest');
    expect(putRes.body.preferences.email_notifications).toBe(0);
    expect(putRes.body.preferences.in_app_notifications).toBe(1);
    expect(putRes.body.preferences.digest_frequency).toBe('weekly');
    expect(putRes.body.preferences.compact_tables).toBe(1);

    // Confirm persistence on subsequent GET /api/auth/me
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(meRes.body.preferences.theme).toBe('midnight-forest');
    expect(meRes.body.preferences.digest_frequency).toBe('weekly');
    expect(meRes.body.preferences.compact_tables).toBe(1);
  });

  it('keeps theme selections isolated per staff account and rejects invalid theme IDs', async () => {
    // Second staff user picks a different theme
    await request(app)
      .put('/api/auth/preferences')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ theme: 'executive-slate' })
      .expect(200);

    // Reject unknown theme ID
    await request(app)
      .put('/api/auth/preferences')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ theme: 'neon-cyberpunk-99' })
      .expect(400);

    // Verify both staff users retain their independent themes
    const [adminMe, staffMe] = await Promise.all([
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${staffToken}`).expect(200),
    ]);

    expect(adminMe.body.preferences.theme).toBe('midnight-forest');
    expect(staffMe.body.preferences.theme).toBe('executive-slate');
  });
});
