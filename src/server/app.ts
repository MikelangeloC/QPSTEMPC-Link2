import crypto from 'node:crypto';
import compression from 'compression';
import express from 'express';
import type { Express } from 'express';
import type { AppConfig } from './config.ts';
import type { AppDb } from './db/connection.ts';
import { validateDatabaseReadiness } from './db/connection.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import { createRateLimiter, extractClientIp, requireAuth, requirePermission } from './middleware/auth.ts';
import {
  extractAuthToken,
  MEMBER_SESSION_COOKIE,
  STAFF_SESSION_COOKIE,
} from './security/sessionCookies.ts';
import { createAdminRouter } from './routes/admin.ts';
import { createApprovalsRouter } from './routes/approvals.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createBroadcastsRouter } from './routes/broadcasts.ts';
import { createCollaborationRouter } from './routes/collaboration.ts';
import { createDashboardRouter } from './routes/dashboard.ts';
import { createDepartmentsRouter } from './routes/departments.ts';
import { createDocumentsRouter } from './routes/documents.ts';
import { createDormitelRouter } from './routes/dormitel.ts';
import { createInquiriesRouter } from './routes/inquiries.ts';
import { createInternalMemberCommsRouter } from './routes/internalMemberComms.ts';
import { createKnowledgeRouter } from './routes/knowledge.ts';
import { createLoansRouter } from './routes/loans.ts';
import { createMeetingsRouter } from './routes/meetings.ts';
import { createOrgRouter } from './routes/org.ts';
import { createPortalMemberRouter } from './routes/portalMember.ts';
import { createPortalPublicAndAuthRouter } from './routes/portalPublicAndAuth.ts';
import { createProjectsRouter } from './routes/projects.ts';
import { createReportsRouter } from './routes/reports.ts';
import { createRequestsRouter } from './routes/requests.ts';
import { createResearchRouter } from './routes/research.ts';
import { createSeoDiscoveryRouter } from './routes/seoAndDiscovery.ts';
import { createServiceApplicationsRouter } from './routes/serviceApplications.ts';
import { createTasksRouter } from './routes/tasks.ts';

export function createApp(db: AppDb, config: AppConfig): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(compression({ threshold: 1024 }));
  const isProd = config.nodeEnv === 'production';

  app.use((req, res, next) => {
    const supplied = String(req.headers['x-request-id'] || '').trim();
    const requestId = /^[A-Za-z0-9_.:-]{8,128}$/.test(supplied)
      ? supplied
      : crypto.randomUUID();
    const startedAt = performance.now();
    res.setHeader('X-Request-ID', requestId);
    req.headers['x-request-id'] = requestId;
    if (isProd) {
      res.on('finish', () => {
        console.log(JSON.stringify({
          event: 'http_request',
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Number((performance.now() - startedAt).toFixed(2)),
          timestamp: new Date().toISOString(),
        }));
      });
    }
    next();
  });
  const cspDirectives = [
    "default-src 'self'",
    // Dev Vite injects module preamble scripts; production bundle needs no inline scripts
    isProd ? "script-src 'self'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "frame-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isProd ? ["frame-ancestors 'none'"] : []),
  ].join('; ');

  // Security headers (OWASP baseline)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', cspDirectives);
    if (isProd) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (req.secure || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    const p = req.path;
    const isPublicDiscoverable =
      p === '/' ||
      p === '/robots.txt' ||
      p === '/sitemap.xml' ||
      p === '/llms.txt' ||
      p === '/llms-full.txt' ||
      p === '/portal/help' ||
      p === '/portal/announcements' ||
      p === '/portal/privacy' ||
      p === '/portal/register' ||
      p === '/portal/login' ||
      p === '/portal/apply-membership' ||
      p === '/portal/dormitel' ||
      p === '/portal/loan-estimator' ||
      p.startsWith('/api/portal/public/') ||
      p.startsWith('/api/applications/public/') ||
      p === '/api/dormitel/rooms';
    if (!isPublicDiscoverable) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  // Lightweight public health check (avoid expensive PRAGMA integrity_check on public route)
  app.get('/api/health', (_req, res) => {
    try {
      const row = db.prepare('SELECT 1 as ok').get() as { ok: number } | undefined;
      const healthy = row?.ok === 1;
      res.status(healthy ? 200 : 503).json({
        service: 'QPSTEMPC LINK',
        status: healthy ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        service: 'QPSTEMPC LINK',
        status: 'degraded',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get('/api/health/live', (_req, res) => {
    res.json({
      service: 'QPSTEMPC LINK',
      status: 'live',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/ready', (_req, res) => {
    const readiness = validateDatabaseReadiness(db);
    res.status(readiness.ready ? 200 : 503).json({
      service: 'QPSTEMPC LINK',
      status: readiness.ready ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
      database: readiness,
    });
  });

  // Global API rate limiter (session-aware so staff/members behind shared branch NATs get independent buckets)
  const isTestEnv = config.nodeEnv === 'test';
  const sessionAwareRateLimitKey = (req: express.Request): string => {
    const staffToken = extractAuthToken(req, STAFF_SESSION_COOKIE);
    if (staffToken) {
      const digest = crypto.createHash('sha256').update(staffToken.token).digest('hex').slice(0, 16);
      return `staff:${digest}`;
    }
    const memberToken = extractAuthToken(req, MEMBER_SESSION_COOKIE);
    if (memberToken) {
      const digest = crypto.createHash('sha256').update(memberToken.token).digest('hex').slice(0, 16);
      return `member:${digest}`;
    }
    return `ip:${extractClientIp(req)}`;
  };
  const globalApiLimiter = createRateLimiter(60_000, isTestEnv ? 10_000 : 300, sessionAwareRateLimitKey);
  const heavyActionLimiter = createRateLimiter(60_000, isTestEnv ? 500 : 30, sessionAwareRateLimitKey);
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    globalApiLimiter(req, res, next);
  });
  app.post('/api/documents', heavyActionLimiter);
  app.post('/api/documents/:id/versions', heavyActionLimiter);
  app.post('/api/internal/member-comms/remittances/bulk-preview', heavyActionLimiter);
  app.post('/api/internal/member-comms/remittances/bulk-send', heavyActionLimiter);
  app.get('/api/reports/export', heavyActionLimiter);
  app.get('/api/portal/me/data-export', heavyActionLimiter);
  app.post('/api/applications/public/membership', heavyActionLimiter);
  app.post('/api/dormitel/bookings', heavyActionLimiter);

  // API Catalog Documentation endpoint (restricted to authenticated System Administrators)
  app.get('/api/docs', requireAuth(db), requirePermission('admin.system'), (_req, res) => {
    res.json({
      title: 'QPSTEMPC LINK Internal API',
      version: '1.0.0',
      authentication: 'HttpOnly session cookie or Authorization: Bearer <session_token>',
      endpoints: [
        { group: 'Auth & Security', base: '/api/auth', routes: ['GET /bootstrap-status', 'POST /bootstrap', 'POST /login', 'POST /mfa/verify', 'POST /logout', 'GET /me', 'POST /change-password', 'POST /mfa/setup', 'POST /mfa/enable', 'POST /mfa/disable', 'GET /sessions', 'DELETE /sessions/:id', 'POST /recovery/request', 'POST /recovery/reset'] },
        { group: 'Dashboard', base: '/api/dashboard', routes: ['GET /', 'POST /announcements'] },
        { group: 'Organization', base: '/api/org', routes: ['GET/POST /departments', 'PATCH /departments/:id', 'GET/POST /positions', 'GET /employees', 'GET /employees/:id', 'POST /employees/:id/assignments', 'GET /chart', 'GET /search'] },
        { group: 'Tasks & Workflows', base: '/api/tasks', routes: ['GET/POST /', 'POST /bulk', 'GET/PATCH/DELETE /:id', 'POST /:id/verify', 'POST /:id/escalate', 'POST /:id/checklists', 'PATCH /:id/checklists/:itemId', 'POST /:id/comments'] },
        { group: 'Departmental Workspaces', base: '/api/departments', routes: ['GET /:id/workspace', 'POST /:id/records', 'PATCH /:deptId/records/:recordId', 'POST /supplies/items', 'POST /supplies/movements', 'POST /mis/assets', 'PATCH /mis/assets/:assetId', 'POST /maintenance/equipment'] },
        { group: 'Interdepartmental Requests', base: '/api/requests', routes: ['GET/POST /', 'POST /bulk', 'GET /:id', 'POST /:id/transition', 'POST /:id/comments'] },
        { group: 'Research & Innovation', base: '/api/research', routes: ['GET/POST /', 'GET/PATCH /:id', 'POST /:id/surveys', 'POST /surveys/:surveyId/responses', 'POST /:id/surveys/:surveyId/materialize-dataset', 'POST /datasets/upload', 'POST /datasets/json'] },
        { group: 'Projects & Programs', base: '/api/projects', routes: ['GET/POST /', 'GET/PATCH /:id', 'POST /:id/milestones', 'PATCH /:id/milestones/:milestoneId', 'POST /:id/risks-issues'] },
        { group: 'Documents & Records', base: '/api/documents', routes: ['GET/POST /folders', 'GET/POST /', 'GET /:id', 'POST /:id/versions', 'GET /:id/download', 'PATCH /:id/status', 'POST /:id/grants'] },
        { group: 'Meetings', base: '/api/meetings', routes: ['GET/POST /', 'GET/PATCH /:id', 'POST /:id/rsvp', 'POST /:id/attendance', 'POST /:id/action-items'] },
        { group: 'Approval Engine', base: '/api/approvals', routes: ['GET/POST /routes', 'GET/POST /', 'POST /:id/act'] },
        { group: 'Reports & BI', base: '/api/reports', routes: ['GET /summary', 'GET /export'] },
        { group: 'Knowledge Center', base: '/api/knowledge', routes: ['GET/POST /', 'PATCH /:id'] },
        { group: 'Collaboration & Notifications', base: '/api/collab', routes: ['GET/POST /channels', 'GET/POST /channels/:id/messages', 'GET /notifications', 'PATCH /notifications/:id/read', 'POST /notifications/read-all'] },
        { group: 'Member Inquiries', base: '/api/inquiries', routes: ['GET/POST /', 'POST /import', 'GET/PATCH /:id'] },
        { group: 'Member Portal (Public & Auth)', base: '/api/portal', routes: ['GET /public/overview', 'GET /public/categories', 'GET /public/help', 'GET /public/announcements', 'GET /public/structured-data', 'POST /auth/register', 'POST /auth/otp/send', 'POST /auth/otp/verify', 'POST /auth/login', 'POST /auth/mfa/verify', 'POST /auth/recovery/request', 'POST /auth/recovery/reset', 'POST /auth/logout'] },
        { group: 'Member Portal (Authenticated Member)', base: '/api/portal/me', routes: ['GET /dashboard', 'GET/PATCH /profile', 'POST /membership-verification', 'GET /security', 'DELETE /sessions/:id', 'POST /change-password', 'POST /mfa/setup', 'POST /mfa/enable', 'POST /mfa/disable', 'GET /notifications', 'PUT /notification-preferences', 'GET/POST /conversations', 'GET /conversations/:id', 'POST /conversations/:id/messages', 'POST /conversations/:id/attachments', 'GET /attachments/:id', 'POST /conversations/:id/resolve-request', 'POST /conversations/:id/reopen', 'POST /loan-assessments/:id/decision', 'GET /data-export', 'GET/POST /privacy-requests'] },
        { group: 'Internal Member Communications & Governance', base: '/api/internal', routes: ['GET /member-comms/inbox', 'GET /member-comms/conversations/:id', 'POST /member-comms/conversations/:id/reply', 'POST /member-comms/conversations/:id/attachments', 'GET /member-comms/attachments/:id', 'POST /member-comms/conversations/:id/remittance-confirmation', 'GET /member-comms/remittances/member-search', 'POST /member-comms/remittances/bulk-preview', 'POST /member-comms/remittances/bulk-send', 'GET /member-comms/remittances/batches', 'POST /member-comms/conversations/:id/assign', 'POST /member-comms/conversations/:id/refer', 'POST /member-comms/conversations/:id/escalate', 'POST /member-comms/conversations/:id/status', 'GET /portal-admin/members', 'POST /portal-admin/members/:id/verify', 'POST /portal-admin/members/:id/status', 'GET/POST/PATCH /portal-admin/categories', 'GET/PUT /portal-admin/settings', 'GET /portal-admin/content', 'POST /portal-admin/help-articles', 'POST /portal-admin/announcements', 'GET /portal-admin/privacy-requests', 'PATCH /portal-admin/privacy-requests/:id'] },
        { group: 'Member Broadcasts & Targeted Campaigns', base: '/api/broadcasts', routes: ['GET /overview', 'POST /contacts/sync-portal', 'GET /contacts', 'GET /contacts/export', 'POST /contacts/import/preview', 'POST /contacts/import/commit', 'GET /imports', 'GET/POST /audiences', 'POST /audiences/preview', 'DELETE /audiences/:id', 'GET/POST /templates', 'GET/POST /campaigns', 'GET /campaigns/:id', 'POST /campaigns/:id/test-send', 'POST /campaigns/:id/submit', 'POST /campaigns/:id/approve', 'POST /campaigns/:id/reject', 'POST /campaigns/:id/send', 'GET/POST /status-notices', 'GET/POST /opt-outs', 'DELETE /opt-outs/:id', 'GET /reports', 'GET /reports/export'] },
        { group: 'Loan Calculator & Product Administration', base: '/api/loans', routes: ['GET /config', 'PUT /config/general-rules', 'POST /config/reset-defaults', 'POST /products', 'PATCH/DELETE /products/:productId', 'GET /members/search', 'GET/POST /assessments', 'GET /assessments/:id', 'POST /assessments/:id/post-to-chat'] },
        { group: 'Online Member Services & Co-Maker Approvals', base: '/api/applications', routes: ['POST /public/membership', 'POST /public/membership/track', 'GET /me/catalog', 'GET /me/comaker-lookup', 'GET /me', 'GET /me/comaker-requests', 'POST /me/comaker-requests/:comakerRowId/decide', 'POST /me/loan', 'POST /me/:id/comakers/:comakerRowId/replace', 'POST /me/withdrawal', 'POST /me/sukli', 'GET /me/:id', 'POST /me/:id/cancel', 'GET /me/attachments/:attId', 'GET /staff/overview', 'GET /staff/membership', 'GET/PATCH /staff/membership/:id', 'GET /staff/service', 'GET/PATCH /staff/service/:id', 'POST /staff/service/:id/dispatch-remittance', 'GET /staff/attachments/:attId'] },
        { group: 'QPSTEMPC Dormitel Bookings & Inventory', base: '/api/dormitel', routes: ['GET /rooms', 'POST /bookings', 'POST /bookings/track', 'GET /me/bookings', 'POST /me/bookings/:id/cancel', 'GET /staff/overview', 'GET/PATCH /staff/bookings/:id', 'PATCH /staff/rooms/:id'] },
        { group: 'Administration', base: '/api/admin', routes: ['GET/POST /users', 'PATCH /users/:id', 'POST /users/:id/reset-token', 'GET/POST /roles', 'PUT /roles/:id/permissions', 'GET /audit-logs', 'DELETE /sessions/:sessionId', 'GET/POST /backups', 'POST /backups/:id/verify-restore', 'GET /automation/status', 'POST /automation/run', 'GET/PATCH /integrations', 'POST /integrations/:id/test', 'GET /system-health', 'PUT /system-config'] },
      ],
    });
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/org', createOrgRouter(db));
  app.use('/api/dashboard', createDashboardRouter(db));
  app.use('/api/tasks', createTasksRouter(db));
  app.use('/api/departments', createDepartmentsRouter(db));
  app.use('/api/requests', createRequestsRouter(db));
  app.use('/api/research', createResearchRouter(db));
  app.use('/api/projects', createProjectsRouter(db));
  app.use('/api/documents', createDocumentsRouter(db, config));
  app.use('/api/meetings', createMeetingsRouter(db));
  app.use('/api/approvals', createApprovalsRouter(db));
  app.use('/api/reports', createReportsRouter(db));
  app.use('/api/knowledge', createKnowledgeRouter(db));
  app.use('/api/collab', createCollaborationRouter(db));
  app.use('/api/inquiries', createInquiriesRouter(db));
  app.use('/api/admin', createAdminRouter(db, config));
  app.use('/api/portal', createPortalPublicAndAuthRouter(db, config));
  app.use('/api/portal/me', createPortalMemberRouter(db, config));
  app.use('/api/internal', createInternalMemberCommsRouter(db, config));
  app.use('/api/broadcasts', createBroadcastsRouter(db));
  app.use('/api/loans', createLoansRouter(db));
  app.use('/api/applications', createServiceApplicationsRouter(db, config));
  app.use('/api/dormitel', createDormitelRouter(db, config));
  app.use(createSeoDiscoveryRouter(db, config));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  app.use(errorHandler);
  return app;
}
