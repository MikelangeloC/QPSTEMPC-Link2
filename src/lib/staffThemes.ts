export const STAFF_THEME_IDS = [
  'cooperative-green',
  'executive-slate',
  'warm-parchment',
  'civic-plum',
  'midnight-forest',
  'obsidian-slate',
] as const;

export type StaffThemeId = (typeof STAFF_THEME_IDS)[number];

export const DEFAULT_STAFF_THEME_ID: StaffThemeId = 'cooperative-green';

export interface StaffThemeDefinition {
  id: StaffThemeId;
  name: string;
  tagline: string;
  mode: 'light' | 'dark';
  metaThemeColor: string;
  preview: {
    canvas: string;
    sidebar: string;
    surface: string;
    border: string;
    accent: string;
    accentBright: string;
    tint: string;
    textStrong: string;
    textMuted: string;
  };
}

export const STAFF_THEMES: readonly StaffThemeDefinition[] = [
  {
    id: 'cooperative-green',
    name: 'Cooperative Green',
    tagline: 'Official QPSTEMPC forest green on crisp neutral surfaces',
    mode: 'light',
    metaThemeColor: '#2E7D32',
    preview: {
      canvas: '#F5F5F5',
      sidebar: '#FAFAFA',
      surface: '#FFFFFF',
      border: '#E2E5E2',
      accent: '#2E7D32',
      accentBright: '#6DBE45',
      tint: '#F1F7EE',
      textStrong: '#1E241E',
      textMuted: '#5B635B',
    },
  },
  {
    id: 'executive-slate',
    name: 'Executive Slate',
    tagline: 'Cool boardroom neutrals paired with deep institutional blue',
    mode: 'light',
    metaThemeColor: '#1D4ED8',
    preview: {
      canvas: '#F1F5F9',
      sidebar: '#F8FAFC',
      surface: '#FFFFFF',
      border: '#DCE3EC',
      accent: '#1D4ED8',
      accentBright: '#3B82F6',
      tint: '#EFF6FF',
      textStrong: '#0F172A',
      textMuted: '#526071',
    },
  },
  {
    id: 'warm-parchment',
    name: 'Ledger Parchment',
    tagline: 'Low-glare warm paper canvas with botanical teal accents',
    mode: 'light',
    metaThemeColor: '#0F6B5E',
    preview: {
      canvas: '#F4F1EA',
      sidebar: '#F8F5EE',
      surface: '#FDFCF9',
      border: '#E4DDD0',
      accent: '#0F6B5E',
      accentBright: '#1D9A89',
      tint: '#ECF7F4',
      textStrong: '#1F2421',
      textMuted: '#646159',
    },
  },
  {
    id: 'civic-plum',
    name: 'Civic Burgundy',
    tagline: 'Distinguished academic plum on clean warm-gray workspaces',
    mode: 'light',
    metaThemeColor: '#7C2D52',
    preview: {
      canvas: '#F6F4F6',
      sidebar: '#FAF8FA',
      surface: '#FFFFFF',
      border: '#E5DFE6',
      accent: '#7C2D52',
      accentBright: '#A84A76',
      tint: '#FAF0F5',
      textStrong: '#231A20',
      textMuted: '#6B5E66',
    },
  },
  {
    id: 'midnight-forest',
    name: 'Midnight Forest',
    tagline: 'Deep charcoal-pine dark workspace with emerald highlights',
    mode: 'dark',
    metaThemeColor: '#151D19',
    preview: {
      canvas: '#0E1411',
      sidebar: '#121A16',
      surface: '#16201B',
      border: '#26352D',
      accent: '#277B3E',
      accentBright: '#78D456',
      tint: '#1A2F22',
      textStrong: '#F1F5F2',
      textMuted: '#98A99D',
    },
  },
  {
    id: 'obsidian-slate',
    name: 'Obsidian Slate',
    tagline: 'Low-glare dark slate console with crisp sky-blue accents',
    mode: 'dark',
    metaThemeColor: '#121B29',
    preview: {
      canvas: '#0B111B',
      sidebar: '#0F1724',
      surface: '#131D2D',
      border: '#243247',
      accent: '#2563EB',
      accentBright: '#60A5FA',
      tint: '#172640',
      textStrong: '#F1F5F9',
      textMuted: '#94A3B8',
    },
  },
] as const;

export function isStaffThemeId(value: unknown): value is StaffThemeId {
  return typeof value === 'string' && (STAFF_THEME_IDS as readonly string[]).includes(value);
}

export function normalizeStaffThemeId(value: unknown): StaffThemeId {
  return isStaffThemeId(value) ? value : DEFAULT_STAFF_THEME_ID;
}

export function getStaffTheme(themeId: StaffThemeId): StaffThemeDefinition {
  return STAFF_THEMES.find((t) => t.id === themeId) || STAFF_THEMES[0];
}

const THEME_STORAGE_PREFIX = 'qpstempc_staff_theme:';

export function getCachedStaffTheme(userId?: number | null): StaffThemeId | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${THEME_STORAGE_PREFIX}${userId}`);
    return isStaffThemeId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setCachedStaffTheme(userId: number | null | undefined, themeId: StaffThemeId): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${THEME_STORAGE_PREFIX}${userId}`, themeId);
  } catch {
    // Ignore storage quota restrictions
  }
}

/**
 * Applies the selected staff workspace theme to <html>, or clears it back to
 * the default institutional theme (used on public / Member Portal routes).
 */
export function applyStaffThemeToDocument(themeId: StaffThemeId | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  if (!themeId || themeId === DEFAULT_STAFF_THEME_ID) {
    if (themeId === DEFAULT_STAFF_THEME_ID) {
      root.dataset.staffTheme = DEFAULT_STAFF_THEME_ID;
    } else {
      delete root.dataset.staffTheme;
    }
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
    if (metaTheme) metaTheme.content = '#2E7D32';
    return;
  }

  const def = getStaffTheme(themeId);
  root.dataset.staffTheme = def.id;
  if (def.mode === 'dark') {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  }
  if (metaTheme) metaTheme.content = def.metaThemeColor;
}
