export interface MembershipRequirementItem {
  title: string;
  detail: string;
}

export interface SatelliteOfficeItem {
  name: string;
  area: string;
}

export interface SiteContentConfig {
  hero: {
    eyebrow: string;
    headline: string;
    tagline: string;
    subtitle: string;
    officeBadge: string;
    officeAddress: string;
    serviceCoverage: string;
  };
  services: {
    sectionEyebrow: string;
    sectionTitle: string;
    loansTitle: string;
    loansDescription: string;
    loansMeta: string;
    savingsTitle: string;
    savingsDescription: string;
    savingsMeta: string;
    dormitelTitle: string;
    dormitelDescription: string;
    dormitelMeta: string;
    pmesTitle: string;
    pmesDescription: string;
    membershipRequirements: MembershipRequirementItem[];
  };
  about: {
    eyebrow: string;
    title: string;
    vision: string;
    mission: string[];
  };
  directory: {
    mainOfficeLabel: string;
    mainOfficeAddress: string;
    mainOfficePhone: string;
    officeHours: string;
    coverageNote: string;
    satelliteOffices: SatelliteOfficeItem[];
  };
  media: {
    heroImageUrl: string;
    dormitelImageUrl: string;
    communityImageUrl: string;
  };
}

export const DEFAULT_SITE_CONTENT: SiteContentConfig = {
  hero: {
    eyebrow:
      'Quezon Public School Teachers and Employees Multipurpose Cooperative · Est. 1991 · CDA-Registered',
    headline: 'Trusted cooperative finance and member services for Quezon educators.',
    tagline: '“Basta sa QP, Laging Happy...”',
    subtitle:
      'Apply for cooperative membership online, submit DepEd APDS or VSATM loan applications with digital co-maker approvals, request savings withdrawals or Sukli refunds, and message QPSTEMPC departments directly.',
    officeBadge: 'Main Office · Lucena City, Quezon',
    officeAddress: 'QPSTA Building, M.L. Tagarao St. cor. Elias St., Brgy. 5',
    serviceCoverage:
      'Serving DepEd Quezon, Lucena, Tayabas, Gumaca, Candelaria & San Pablo City',
  },
  services: {
    sectionEyebrow: 'Products & Cooperative Services',
    sectionTitle: 'Built around the financial and daily needs of public school educators',
    loansTitle: 'APDS & VSATM Loan Facilities with Digital Co-Makers',
    loansDescription:
      'Providential, regular, emergency, and livelihood loan programs structured for permanent DepEd teachers and personnel under APDS and VSATM payment schemes. Verified members can nominate co-makers and track approvals directly inside QPSTEMPC LINK.',
    loansMeta: 'DepEd APDS & VSATM · Verified Members · Loans Department',
    savingsTitle: 'Share Capital, Savings & Member Benefits',
    savingsDescription:
      'Grow cooperative equity through Share Capital, Fixed Deposits, and Members’ Welfare Savings—earning annual dividends and patronage refunds, with online Savings Withdrawal and Excess Payment Refund (Sukli) tracking.',
    savingsMeta: 'Dividends · Withdrawals · Sukli Refunds',
    dormitelTitle: 'QPSTEMPC Dormitel',
    dormitelDescription:
      'Clean, comfortable cooperative accommodation in Lucena City for visiting DepEd teachers, seminar delegates, and cooperative members.',
    dormitelMeta: 'Lucena Main Complex',
    pmesTitle: 'New Member Requirements Checklist',
    pmesDescription:
      'Complete your Pre-Membership Education Seminar (PMES) and prepare digital copies of these official QPSTEMPC requirements:',
    membershipRequirements: [
      {
        title: 'Original Service Record (OSR)',
        detail: 'Official DepEd or employer service record',
      },
      {
        title: 'Official Payroll Slip',
        detail: '3 consecutive months for APDS, or latest payslip for VSATM',
      },
      {
        title: 'DepEd ID and PRC ID',
        detail: 'Clear photo or scanned copy of valid identification',
      },
      {
        title: '2×2 ID Picture',
        detail: 'Recent formal photo on clean light background',
      },
      {
        title: 'LandBank Statement of Account',
        detail: 'Required for applicants choosing the VSATM payment scheme',
      },
    ],
  },
  about: {
    eyebrow: 'About QPSTEMPC · Established 1991',
    title: 'Cooperative Purpose & Governance',
    vision:
      '“The leading teachers’ cooperative committed to improving the economic life of its members and in improving the social and economic well-being of the people; a conscious and well-informed member.”',
    mission: [
      'Provide responsive, quality financial services designed for public school teachers and cooperative members.',
      'Partner in uplifting members’ economic well-being through fair credit facilities, savings programs, and cooperative benefits.',
      'Develop management and officers into self-driven, competent, impartial, and accountable stewards.',
      'Uphold cooperative autonomy, member education, and active democratic participation in cooperative affairs.',
    ],
  },
  directory: {
    mainOfficeLabel: 'Lucena Main Office',
    mainOfficeAddress:
      'QPSTA Building, M.L. Tagarao St. cor. Elias St., Barangay 5, Lucena City, Quezon Province',
    mainOfficePhone: '(042) 373-0066 · 0920-976-2291',
    officeHours: 'Monday – Friday · 8:00 AM – 5:00 PM (PHT)',
    coverageNote:
      'Serving permanent DepEd teachers and employees across Quezon Province, Lucena City, Tayabas City, and expanding satellite areas.',
    satelliteOffices: [
      { name: 'Gumaca Satellite Office', area: 'Eastern Quezon Districts' },
      { name: 'Candelaria Satellite Office', area: 'Western Quezon Districts' },
      { name: 'San Pablo City Satellite Office', area: 'Laguna & Border Divisions' },
    ],
  },
  media: {
    heroImageUrl: '',
    dormitelImageUrl: '',
    communityImageUrl: '',
  },
};

const SAFE_CMS_MEDIA_URL_RE = /^\/api\/portal\/public\/cms-media\/cms-[a-f0-9]{24}\.(jpg|png|webp)$/;

function sanitizeCmsMediaUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return SAFE_CMS_MEDIA_URL_RE.test(trimmed) ? trimmed : '';
}

export function mergeSiteContent(raw: unknown): SiteContentConfig {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<SiteContentConfig>;
  const hero = (input.hero && typeof input.hero === 'object' ? input.hero : {}) as Partial<SiteContentConfig['hero']>;
  const services = (input.services && typeof input.services === 'object' ? input.services : {}) as Partial<SiteContentConfig['services']>;
  const about = (input.about && typeof input.about === 'object' ? input.about : {}) as Partial<SiteContentConfig['about']>;
  const directory = (input.directory && typeof input.directory === 'object' ? input.directory : {}) as Partial<SiteContentConfig['directory']>;
  const media = (input.media && typeof input.media === 'object' ? input.media : {}) as Partial<SiteContentConfig['media']>;

  return {
    hero: {
      eyebrow: typeof hero.eyebrow === 'string' && hero.eyebrow.trim() ? hero.eyebrow : DEFAULT_SITE_CONTENT.hero.eyebrow,
      headline: typeof hero.headline === 'string' && hero.headline.trim() ? hero.headline : DEFAULT_SITE_CONTENT.hero.headline,
      tagline: typeof hero.tagline === 'string' ? hero.tagline : DEFAULT_SITE_CONTENT.hero.tagline,
      subtitle: typeof hero.subtitle === 'string' && hero.subtitle.trim() ? hero.subtitle : DEFAULT_SITE_CONTENT.hero.subtitle,
      officeBadge: typeof hero.officeBadge === 'string' && hero.officeBadge.trim() ? hero.officeBadge : DEFAULT_SITE_CONTENT.hero.officeBadge,
      officeAddress: typeof hero.officeAddress === 'string' && hero.officeAddress.trim() ? hero.officeAddress : DEFAULT_SITE_CONTENT.hero.officeAddress,
      serviceCoverage: typeof hero.serviceCoverage === 'string' ? hero.serviceCoverage : DEFAULT_SITE_CONTENT.hero.serviceCoverage,
    },
    services: {
      sectionEyebrow: typeof services.sectionEyebrow === 'string' && services.sectionEyebrow.trim() ? services.sectionEyebrow : DEFAULT_SITE_CONTENT.services.sectionEyebrow,
      sectionTitle: typeof services.sectionTitle === 'string' && services.sectionTitle.trim() ? services.sectionTitle : DEFAULT_SITE_CONTENT.services.sectionTitle,
      loansTitle: typeof services.loansTitle === 'string' && services.loansTitle.trim() ? services.loansTitle : DEFAULT_SITE_CONTENT.services.loansTitle,
      loansDescription: typeof services.loansDescription === 'string' && services.loansDescription.trim() ? services.loansDescription : DEFAULT_SITE_CONTENT.services.loansDescription,
      loansMeta: typeof services.loansMeta === 'string' ? services.loansMeta : DEFAULT_SITE_CONTENT.services.loansMeta,
      savingsTitle: typeof services.savingsTitle === 'string' && services.savingsTitle.trim() ? services.savingsTitle : DEFAULT_SITE_CONTENT.services.savingsTitle,
      savingsDescription: typeof services.savingsDescription === 'string' && services.savingsDescription.trim() ? services.savingsDescription : DEFAULT_SITE_CONTENT.services.savingsDescription,
      savingsMeta: typeof services.savingsMeta === 'string' ? services.savingsMeta : DEFAULT_SITE_CONTENT.services.savingsMeta,
      dormitelTitle: typeof services.dormitelTitle === 'string' && services.dormitelTitle.trim() ? services.dormitelTitle : DEFAULT_SITE_CONTENT.services.dormitelTitle,
      dormitelDescription: typeof services.dormitelDescription === 'string' && services.dormitelDescription.trim() ? services.dormitelDescription : DEFAULT_SITE_CONTENT.services.dormitelDescription,
      dormitelMeta: typeof services.dormitelMeta === 'string' ? services.dormitelMeta : DEFAULT_SITE_CONTENT.services.dormitelMeta,
      pmesTitle: typeof services.pmesTitle === 'string' && services.pmesTitle.trim() ? services.pmesTitle : DEFAULT_SITE_CONTENT.services.pmesTitle,
      pmesDescription: typeof services.pmesDescription === 'string' && services.pmesDescription.trim() ? services.pmesDescription : DEFAULT_SITE_CONTENT.services.pmesDescription,
      membershipRequirements:
        Array.isArray(services.membershipRequirements) && services.membershipRequirements.length > 0
          ? services.membershipRequirements
              .filter((r) => r && typeof r.title === 'string' && r.title.trim())
              .map((r) => ({ title: r.title.trim(), detail: typeof r.detail === 'string' ? r.detail.trim() : '' }))
          : DEFAULT_SITE_CONTENT.services.membershipRequirements,
    },
    about: {
      eyebrow: typeof about.eyebrow === 'string' && about.eyebrow.trim() ? about.eyebrow : DEFAULT_SITE_CONTENT.about.eyebrow,
      title: typeof about.title === 'string' && about.title.trim() ? about.title : DEFAULT_SITE_CONTENT.about.title,
      vision: typeof about.vision === 'string' && about.vision.trim() ? about.vision : DEFAULT_SITE_CONTENT.about.vision,
      mission:
        Array.isArray(about.mission) && about.mission.length > 0
          ? about.mission.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim())
          : DEFAULT_SITE_CONTENT.about.mission,
    },
    directory: {
      mainOfficeLabel: typeof directory.mainOfficeLabel === 'string' && directory.mainOfficeLabel.trim() ? directory.mainOfficeLabel : DEFAULT_SITE_CONTENT.directory.mainOfficeLabel,
      mainOfficeAddress: typeof directory.mainOfficeAddress === 'string' && directory.mainOfficeAddress.trim() ? directory.mainOfficeAddress : DEFAULT_SITE_CONTENT.directory.mainOfficeAddress,
      mainOfficePhone: typeof directory.mainOfficePhone === 'string' && directory.mainOfficePhone.trim() ? directory.mainOfficePhone : DEFAULT_SITE_CONTENT.directory.mainOfficePhone,
      officeHours: typeof directory.officeHours === 'string' && directory.officeHours.trim() ? directory.officeHours : DEFAULT_SITE_CONTENT.directory.officeHours,
      coverageNote: typeof directory.coverageNote === 'string' ? directory.coverageNote : DEFAULT_SITE_CONTENT.directory.coverageNote,
      satelliteOffices:
        Array.isArray(directory.satelliteOffices)
          ? directory.satelliteOffices
              .filter((s) => s && typeof s.name === 'string' && s.name.trim())
              .map((s) => ({ name: s.name.trim(), area: typeof s.area === 'string' ? s.area.trim() : '' }))
          : DEFAULT_SITE_CONTENT.directory.satelliteOffices,
    },
    media: {
      heroImageUrl: sanitizeCmsMediaUrl(media.heroImageUrl),
      dormitelImageUrl: sanitizeCmsMediaUrl(media.dormitelImageUrl),
      communityImageUrl: sanitizeCmsMediaUrl(media.communityImageUrl),
    },
  };
}
