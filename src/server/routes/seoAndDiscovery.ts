import { Router } from 'express';
import type { Request } from 'express';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';

const VALID_HOST_REGEX = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i;

function resolveBaseUrl(req: Request, config: AppConfig): { baseUrl: string; fromConfig: boolean } {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'http://localhost:3000') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { baseUrl: parsed.origin, fromConfig: true };
      }
    } catch {
      // Fall through to validated host fallback
    }
  }

  const rawProto = (config.nodeEnv === 'production' ? 'https' : req.protocol || 'http')
    .toLowerCase()
    .trim();
  const proto = rawProto === 'https' ? 'https' : 'http';

  // Never trust unvalidated X-Forwarded-Host in production (prevents cache poisoning / sitemap hijacking)
  const candidateHost = String(req.headers.host || `localhost:${config.port}`)
    .split(',')[0]
    .trim();
  const safeHost = VALID_HOST_REGEX.test(candidateHost) ? candidateHost : `localhost:${config.port}`;
  return { baseUrl: `${proto}://${safeHost}`.replace(/\/+$/, ''), fromConfig: false };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripMarkdown(md: string): string {
  return (md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface PublicCategoryRow {
  slug: string;
  name: string;
  description: string;
  sla_first_response_hours: number;
  sla_resolution_hours: number;
  department_name: string;
}

interface PublicHelpRow {
  id: number;
  slug: string;
  title: string;
  category: string;
  article_type: string;
  summary: string;
  content_markdown: string;
  updated_at: string | null;
}

interface PublicAnnouncementRow {
  id: number;
  title: string;
  summary: string;
  body: string;
  priority: string;
  published_at: string | null;
}

function fetchPublicDiscoveryData(db: AppDb) {
  const categories = db
    .prepare(
      `SELECT c.slug, c.name, c.description, c.sla_first_response_hours, c.sla_resolution_hours,
              d.name as department_name
       FROM portal_inquiry_categories c
       JOIN departments d ON d.id = c.default_department_id
       WHERE c.is_active = 1
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as unknown as PublicCategoryRow[];

  const helpArticles = db
    .prepare(
      `SELECT id, slug, title, category, article_type, summary, content_markdown, updated_at
       FROM portal_help_articles
       WHERE approval_status = 'published' AND is_public = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as unknown as PublicHelpRow[];

  const announcements = db
    .prepare(
      `SELECT id, title, summary, body, priority, published_at
       FROM portal_announcements
       WHERE approval_status = 'published'
         AND audience = 'all'
         AND (expires_at IS NULL OR expires_at > datetime('now'))
       ORDER BY is_pinned DESC, published_at DESC
       LIMIT 10`
    )
    .all() as unknown as PublicAnnouncementRow[];

  return { categories, helpArticles, announcements };
}

export function createSeoDiscoveryRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();

  /* ------------------------- ROBOTS.TXT ------------------------- */
  router.get('/robots.txt', (req, res) => {
    const { baseUrl, fromConfig } = resolveBaseUrl(req, config);
    const lines = [
      '# QPSTEMPC LINK — Public Member Portal Crawler Policy',
      '# Public Help Center, Announcements, and Privacy Policy are open for search & AI discovery.',
      '# All internal cooperative operations, APIs, and authenticated member records are strictly private.',
      'User-agent: *',
      'Allow: /$',
      'Allow: /portal/dormitel',
      'Allow: /portal/loan-estimator',
      'Allow: /portal/apply-membership',
      'Allow: /portal/help',
      'Allow: /portal/announcements',
      'Allow: /portal/privacy',
      'Allow: /llms.txt',
      'Allow: /llms-full.txt',
      'Allow: /sitemap.xml',
      'Disallow: /api/',
      'Disallow: /internal',
      'Disallow: /admin',
      'Disallow: /tasks',
      'Disallow: /requests',
      'Disallow: /approvals',
      'Disallow: /departments',
      'Disallow: /member-comms',
      'Disallow: /member-applications',
      'Disallow: /loan-calculator',
      'Disallow: /dormitel-bookings',
      'Disallow: /broadcasts',
      'Disallow: /portal-admin',
      'Disallow: /employees',
      'Disallow: /org-chart',
      'Disallow: /research',
      'Disallow: /projects',
      'Disallow: /documents',
      'Disallow: /meetings',
      'Disallow: /communication',
      'Disallow: /inquiries',
      'Disallow: /reports',
      'Disallow: /knowledge',
      'Disallow: /notifications',
      'Disallow: /profile',
      'Disallow: /portal/services',
      'Disallow: /portal/conversations',
      'Disallow: /portal/profile',
      'Disallow: /portal/security',
      'Disallow: /portal/notifications',
      'Disallow: /portal/verify-contact',
      'Disallow: /portal/verify-membership',
      'Disallow: /portal/recover',
      'Disallow: /portal/home',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', fromConfig ? 'public, max-age=300' : 'private, max-age=300');
    res.send(lines.join('\n') + '\n');
  });

  /* ------------------------- SITEMAP.XML ------------------------- */
  router.get(
    '/sitemap.xml',
    asyncHandler((req, res) => {
      const { baseUrl, fromConfig } = resolveBaseUrl(req, config);
      const { helpArticles, announcements } = fetchPublicDiscoveryData(db);

      const latestHelpDate =
        helpArticles
          .map((h) => h.updated_at || '')
          .filter(Boolean)
          .sort()
          .pop()
          ?.slice(0, 10) || new Date().toISOString().slice(0, 10);

      const latestAnnDate =
        announcements
          .map((a) => a.published_at || '')
          .filter(Boolean)
          .sort()
          .pop()
          ?.slice(0, 10) || new Date().toISOString().slice(0, 10);

      const today = new Date().toISOString().slice(0, 10);

      const urls = [
        { loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
        { loc: `${baseUrl}/portal/dormitel`, lastmod: today, changefreq: 'daily', priority: '0.9' },
        { loc: `${baseUrl}/portal/loan-estimator`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
        { loc: `${baseUrl}/portal/apply-membership`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
        { loc: `${baseUrl}/portal/help`, lastmod: latestHelpDate, changefreq: 'weekly', priority: '0.9' },
        { loc: `${baseUrl}/portal/announcements`, lastmod: latestAnnDate, changefreq: 'daily', priority: '0.9' },
        { loc: `${baseUrl}/portal/privacy`, lastmod: today, changefreq: 'monthly', priority: '0.6' },
        { loc: `${baseUrl}/portal/register`, lastmod: today, changefreq: 'monthly', priority: '0.7' },
        { loc: `${baseUrl}/portal/login`, lastmod: today, changefreq: 'monthly', priority: '0.6' },
      ];

      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map(
          (u) =>
            `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
        ),
        '</urlset>',
      ].join('\n');

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', fromConfig ? 'public, max-age=300' : 'private, max-age=300');
      res.send(xml);
    })
  );

  /* ------------------------- LLMS.TXT & LLMS-FULL.TXT (GEO) ------------------------- */
  const renderLlmsTxt = (baseUrl: string, full: boolean): string => {
    const { categories, helpArticles, announcements } = fetchPublicDiscoveryData(db);

    const sections: string[] = [
      '# QPSTEMPC LINK — Quezon Public School Teachers and Employees Multi-Purpose Cooperative',
      '',
      '> Official digital Member Portal and cooperative service platform for QPSTEMPC members across Quezon Province, Philippines (Main Office: Lucena City; Satellite Offices: Gumaca, Candelaria, San Pablo City, Tayabas, Sariaya, Pagbilao).',
      '',
      '## Key Public Resources',
      `- [Official Member Portal Home](${baseUrl}/): Register, verify cooperative membership, and access direct departmental support.`,
      `- [QPSTEMPC Dormitel Room Booking](${baseUrl}/portal/dormitel): Check live room availability and reserve accommodations in Lucena City with verified Member Rates.`,
      `- [QPSTEMPC Loan Amortization Estimator](${baseUrl}/portal/loan-estimator): Estimate monthly amortizations, net cash proceeds, and repayment schedules for DepEd APDS and VSATM cooperative loans.`,
      `- [Online Membership Application](${baseUrl}/portal/apply-membership): Submit a new cooperative membership application with documentary checklist and PMES scheduling.`,
      `- [Help Center & Official FAQs](${baseUrl}/portal/help): Step-by-step guides on Loans, Collection, Membership Verification, Dormitel, and Portal Security.`,
      `- [Public Cooperative Announcements](${baseUrl}/portal/announcements): Official General Assembly notices, schedules, and advisories.`,
      `- [Data Privacy & RA 10173 Notice](${baseUrl}/portal/privacy): Cooperative data privacy rights, retention policies, and RA 10173 compliance.`,
      `- [Member Registration](${baseUrl}/portal/register): Guided 5-step onboarding for verified cooperative members.`,
      '',
      '## Official Member Service Channels & Response Targets',
      ...categories.map(
        (c) =>
          `- **${c.name}** (${c.department_name}): ${c.description} Target first response: ${c.sla_first_response_hours} hours; target resolution: ${c.sla_resolution_hours} hours.`
      ),
      '',
      '## Official Frequently Asked Questions (AEO Knowledge Base)',
      ...helpArticles.map((h) => {
        const answer = full
          ? stripMarkdown(h.content_markdown || h.summary)
          : stripMarkdown(h.summary || h.content_markdown).slice(0, 320);
        return `### ${h.title} (${h.category})\n${answer}\n`;
      }),
    ];

    if (announcements.length > 0) {
      sections.push('## Latest Official Public Announcements');
      for (const a of announcements) {
        const pubDate = (a.published_at || '').slice(0, 10);
        const text = full ? stripMarkdown(a.body || a.summary) : stripMarkdown(a.summary || a.body).slice(0, 280);
        sections.push(`- **${a.title}** (${pubDate || 'Published'}): ${text}`);
      }
      sections.push('');
    }

    sections.push(
      '## Privacy & Security Boundaries',
      '- QPSTEMPC LINK complies with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).',
      '- QPSTEMPC never asks members for ATM PINs, passwords, or OTP codes via public announcements or bulk broadcasts.',
      '- Private member conversations, personal account details, and internal staff operations are authenticated and strictly excluded from indexing.'
    );

    return sections.join('\n') + '\n';
  };

  router.get(
    '/llms.txt',
    asyncHandler((req, res) => {
      const { baseUrl, fromConfig } = resolveBaseUrl(req, config);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', fromConfig ? 'public, max-age=300' : 'private, max-age=300');
      res.send(renderLlmsTxt(baseUrl, false));
    })
  );

  router.get(
    '/llms-full.txt',
    asyncHandler((req, res) => {
      const { baseUrl, fromConfig } = resolveBaseUrl(req, config);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', fromConfig ? 'public, max-age=300' : 'private, max-age=300');
      res.send(renderLlmsTxt(baseUrl, true));
    })
  );

  /* ------------------------- LIVE SCHEMA.ORG JSON-LD (AEO + GEO) ------------------------- */
  router.get(
    '/api/portal/public/structured-data',
    asyncHandler((req, res) => {
      const { baseUrl, fromConfig } = resolveBaseUrl(req, config);
      const { categories, helpArticles, announcements } = fetchPublicDiscoveryData(db);

      const organizationNode = {
        '@type': ['Organization', 'CreditUnion'],
        '@id': `${baseUrl}/#organization`,
        name: 'Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)',
        alternateName: 'QPSTEMPC',
        url: baseUrl,
        logo: `${baseUrl}/icon.svg`,
        description:
          'Official multi-purpose cooperative serving public school teachers and employees across Quezon Province, Philippines with loans, savings, membership services, and dormitel facilities.',
        areaServed: {
          '@type': 'AdministrativeArea',
          name: 'Quezon Province, Philippines',
        },
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Lucena City',
          addressRegion: 'Quezon',
          addressCountry: 'PH',
        },
        contactPoint: categories.map((c) => ({
          '@type': 'ContactPoint',
          contactType: `${c.name} (${c.department_name})`,
          availableLanguage: ['English', 'Filipino'],
          areaServed: 'PH',
        })),
      };

      const webAppNode = {
        '@type': 'WebApplication',
        '@id': `${baseUrl}/#webapp`,
        name: 'QPSTEMPC LINK Member Portal',
        url: baseUrl,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        publisher: { '@id': `${baseUrl}/#organization` },
        description:
          'Official QPSTEMPC digital member portal for direct two-way departmental messaging, membership verification, official announcements, and RA 10173 privacy controls.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'PHP',
        },
      };

      const faqPageNode = {
        '@type': 'FAQPage',
        '@id': `${baseUrl}/portal/help#faq`,
        url: `${baseUrl}/portal/help`,
        name: 'QPSTEMPC Member Portal Frequently Asked Questions',
        publisher: { '@id': `${baseUrl}/#organization` },
        mainEntity: helpArticles.map((h) => ({
          '@type': 'Question',
          name: h.title,
          acceptedAnswer: {
            '@type': 'Answer',
            text: stripMarkdown(h.content_markdown || h.summary),
          },
        })),
      };

      const announcementsNode = {
        '@type': 'ItemList',
        '@id': `${baseUrl}/portal/announcements#list`,
        name: 'QPSTEMPC Official Public Announcements',
        itemListElement: announcements.map((a, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Announcement',
            name: a.title,
            text: stripMarkdown(a.summary || a.body),
            datePosted: a.published_at || undefined,
            publisher: { '@id': `${baseUrl}/#organization` },
          },
        })),
      };

      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [organizationNode, webAppNode, faqPageNode, announcementsNode],
      };

      res.setHeader('Cache-Control', fromConfig ? 'public, max-age=300' : 'private, max-age=300');
      res.json({
        jsonLd,
        discoveryEndpoints: {
          robotsTxt: `${baseUrl}/robots.txt`,
          sitemapXml: `${baseUrl}/sitemap.xml`,
          llmsTxt: `${baseUrl}/llms.txt`,
          llmsFullTxt: `${baseUrl}/llms-full.txt`,
        },
        readiness: {
          publishedFaqCount: helpArticles.length,
          publishedAnnouncementCount: announcements.length,
          activeCategoryCount: categories.length,
          privateRoutesProtected: true,
        },
      });
    })
  );

  return router;
}
