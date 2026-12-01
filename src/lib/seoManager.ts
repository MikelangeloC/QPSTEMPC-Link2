interface RouteSeoSpec {
  title: string;
  description: string;
  indexable: boolean;
}

const PUBLIC_ROUTE_SEO: Record<string, RouteSeoSpec> = {
  '/': {
    title: 'QPSTEMPC LINK — Official Member Portal & Services',
    description:
      'Access QPSTEMPC cooperative services in Quezon Province: verify membership, message Loans, Savings, Dormitel, or WebTech, and view official notices.',
    indexable: true,
  },
  '/portal/help': {
    title: 'Help Center & Member FAQs — QPSTEMPC LINK',
    description:
      'Official QPSTEMPC answers and guides for loan inquiries, membership verification, savings support, dormitel reservations, and RA 10173 privacy.',
    indexable: true,
  },
  '/portal/announcements': {
    title: 'Official Announcements & Advisories — QPSTEMPC LINK',
    description:
      'Read verified public announcements, General Assembly schedules, loan windows, and branch advisories from QPSTEMPC in Quezon Province.',
    indexable: true,
  },
  '/portal/privacy': {
    title: 'Data Privacy Notice (RA 10173) — QPSTEMPC LINK',
    description:
      'Learn how QPSTEMPC protects member personal information under Republic Act No. 10173, including opt-out rights and data retention policies.',
    indexable: true,
  },
  '/portal/register': {
    title: 'Create Member Account — QPSTEMPC LINK Portal',
    description:
      'Register for the official QPSTEMPC LINK Member Portal to verify your cooperative membership and message departments directly online.',
    indexable: true,
  },
  '/portal/login': {
    title: 'Member Sign In — QPSTEMPC LINK Portal',
    description:
      'Sign in securely to your QPSTEMPC LINK Member Portal account to track departmental inquiries, upload documents, and receive official notices.',
    indexable: true,
  },
  '/portal/dormitel': {
    title: 'QPSTEMPC Dormitel Room Booking — Lucena City',
    description:
      'Check live room availability and book clean, air-conditioned accommodations at QPSTEMPC Dormitel in Lucena City with special rates for verified cooperative members.',
    indexable: true,
  },
  '/portal/apply-membership': {
    title: 'Apply for Cooperative Membership — QPSTEMPC LINK',
    description:
      'Submit your QPSTEMPC membership application online with the official 5-item documentary checklist, PMES scheduling, and application status tracker.',
    indexable: true,
  },
  '/portal/loan-estimator': {
    title: 'Cooperative Loan Amortization Estimator — QPSTEMPC LINK',
    description:
      'Estimate monthly payments, net cash proceeds, itemized deductions, and DepEd ₱5,000 net take-home pay compliance across QPSTEMPC cooperative loan facilities.',
    indexable: true,
  },
};

let cachedStructuredData: Record<string, unknown> | null = null;
let fetchInFlight: Promise<Record<string, unknown> | null> | null = null;

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(url: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function setDynamicJsonLd(data: Record<string, unknown> | null): void {
  const existing = document.getElementById('qpstempc-dynamic-jsonld');
  if (!data) {
    existing?.remove();
    return;
  }
  const script = existing || document.createElement('script');
  script.id = 'qpstempc-dynamic-jsonld';
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify(data);
  if (!existing) {
    document.head.appendChild(script);
  }
}

async function loadPublicStructuredData(): Promise<Record<string, unknown> | null> {
  if (cachedStructuredData) return cachedStructuredData;
  if (!fetchInFlight) {
    fetchInFlight = fetch('/api/portal/public/structured-data', {
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (payload && typeof payload === 'object' && 'jsonLd' in payload) {
          cachedStructuredData = (payload as { jsonLd: Record<string, unknown> }).jsonLd;
          return cachedStructuredData;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        fetchInFlight = null;
      });
  }
  return fetchInFlight;
}

export function applyRouteSeoMetadata(
  pathname: string,
  options: { isPublicPortalView: boolean; fallbackLabel: string }
): void {
  const cleanPath = pathname.split('?')[0] || '/';
  const publicSpec = options.isPublicPortalView ? PUBLIC_ROUTE_SEO[cleanPath] : undefined;

  const title = publicSpec
    ? publicSpec.title
    : `${options.fallbackLabel} — QPSTEMPC LINK`;
  const description = publicSpec
    ? publicSpec.description
    : 'Authenticated QPSTEMPC LINK cooperative workspace. Private internal operations and member records are protected from public indexing.';
  const indexable = Boolean(publicSpec?.indexable);
  const canonicalUrl = `${window.location.origin}${cleanPath}`;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', indexable ? 'index, follow' : 'noindex, nofollow');
  upsertCanonical(canonicalUrl);

  // OpenGraph & Twitter Cards
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', 'QPSTEMPC LINK');
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);

  if (indexable) {
    void loadPublicStructuredData().then((jsonLd) => {
      if (jsonLd) setDynamicJsonLd(jsonLd);
    });
  } else {
    setDynamicJsonLd(null);
  }
}
