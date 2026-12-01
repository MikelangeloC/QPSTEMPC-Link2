import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

describe('Public SEO, AEO (Structured FAQ Schema) & GEO (/llms.txt) Discovery + Private Route Shield', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-seo-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'seo.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves /robots.txt allowing public discovery while strictly disallowing private internal & member inbox paths', async () => {
    const res = await request(app).get('/robots.txt').expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('Allow: /portal/help');
    expect(res.text).toContain('Allow: /llms.txt');
    expect(res.text).toContain('Disallow: /api/');
    expect(res.text).toContain('Disallow: /internal');
    expect(res.text).toContain('Disallow: /admin');
    expect(res.text).toContain('Disallow: /broadcasts');
    expect(res.text).toContain('Disallow: /portal/conversations');
    expect(res.text).toContain('Sitemap:');
  });

  it('serves valid XML /sitemap.xml containing only public indexable portal pages', async () => {
    const res = await request(app).get('/sitemap.xml').expect(200);
    expect(res.headers['content-type']).toContain('application/xml');
    expect(res.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(res.text).toContain('/portal/help</loc>');
    expect(res.text).toContain('/portal/announcements</loc>');
    expect(res.text).toContain('/portal/privacy</loc>');
    expect(res.text).not.toContain('/admin');
    expect(res.text).not.toContain('/internal');
  });

  it('generates live GEO /llms.txt and /llms-full.txt from published public FAQs and categories with zero PII', async () => {
    const res = await request(app).get('/llms.txt').expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('QPSTEMPC LINK');
    expect(res.text).toContain('Official Member Service Channels & Response Targets');
    expect(res.text).toContain('Official Frequently Asked Questions (AEO Knowledge Base)');
    expect(res.text).toContain('Republic Act No. 10173');

    const fullRes = await request(app).get('/llms-full.txt').expect(200);
    expect(fullRes.text.length).toBeGreaterThanOrEqual(res.text.length);
  });

  it('serves live Schema.org JSON-LD (Organization, WebApplication, FAQPage) and sets X-Robots-Tag noindex on private endpoints', async () => {
    const res = await request(app).get('/api/portal/public/structured-data').expect(200);
    expect(res.body.jsonLd['@context']).toBe('https://schema.org');
    const graph = res.body.jsonLd['@graph'] as Array<{ '@type': string | string[] }>;
    expect(graph.some((n) => Array.isArray(n['@type']) && n['@type'].includes('Organization'))).toBe(true);
    expect(graph.some((n) => n['@type'] === 'WebApplication')).toBe(true);
    expect(graph.some((n) => n['@type'] === 'FAQPage')).toBe(true);
    expect(res.body.readiness.publishedFaqCount).toBeGreaterThan(0);
    expect(res.body.readiness.privateRoutesProtected).toBe(true);
    expect(res.headers['x-robots-tag']).toBeUndefined();

    // Private API routes must always carry X-Robots-Tag: noindex, nofollow
    const privRes = await request(app).get('/api/health').expect(200);
    expect(privRes.headers['x-robots-tag']).toBe('noindex, nofollow');
  });
});
