import { ThemeConfig } from '../types/pricelist';

export interface ThemePreset {
  id: string;
  name: string;
  swatch: string;
  theme: ThemeConfig;
}

export const DEFAULT_THEME_COLORS = {
  primary: '#e11d48',
  headerBg: '#e11d48',
  bottomNavBg: '#e11d48',
  pageBg: '#f4f7f6',
  tableHeaderBg: '#f1f5f9',
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default',
    name: 'ডিফল্ট রোজ',
    swatch: '#e11d48',
    theme: {},
  },
  {
    id: 'royal-blue',
    name: 'রয়্যাল ব্লু',
    swatch: '#2563eb',
    theme: {
      primary: '#2563eb',
      headerBg: '#1d4ed8',
      bottomNavBg: '#1e40af',
      pageBg: '#f2f6fb',
      tableHeaderBg: '#e8f0fe',
    },
  },
  {
    id: 'emerald',
    name: 'এমারেল্ড গ্রিন',
    swatch: '#059669',
    theme: {
      primary: '#059669',
      headerBg: '#047857',
      bottomNavBg: '#065f46',
      pageBg: '#f2f8f5',
      tableHeaderBg: '#e6f4ee',
    },
  },
  {
    id: 'teal',
    name: 'টিল ওশান',
    swatch: '#0d9488',
    theme: {
      primary: '#0d9488',
      headerBg: '#0f766e',
      bottomNavBg: '#115e59',
      pageBg: '#f1f8f7',
      tableHeaderBg: '#e4f3f1',
    },
  },
  {
    id: 'purple',
    name: 'ডিপ পার্পল',
    swatch: '#7c3aed',
    theme: {
      primary: '#7c3aed',
      headerBg: '#6d28d9',
      bottomNavBg: '#5b21b6',
      pageBg: '#f6f3fb',
      tableHeaderBg: '#efe8fd',
    },
  },
  {
    id: 'amber',
    name: 'ওয়ার্ম অ্যাম্বার',
    swatch: '#d97706',
    theme: {
      primary: '#d97706',
      headerBg: '#b45309',
      bottomNavBg: '#92400e',
      pageBg: '#faf7f1',
      tableHeaderBg: '#f8ecd4',
    },
  },
];

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function sanitizeThemeConfig(raw: unknown): ThemeConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: ThemeConfig = {};
  if (isValidHexColor(obj.primary)) out.primary = obj.primary.trim().toLowerCase();
  if (isValidHexColor(obj.headerBg)) out.headerBg = obj.headerBg.trim().toLowerCase();
  if (isValidHexColor(obj.bottomNavBg)) out.bottomNavBg = obj.bottomNavBg.trim().toLowerCase();
  if (isValidHexColor(obj.pageBg)) out.pageBg = obj.pageBg.trim().toLowerCase();
  if (isValidHexColor(obj.tableHeaderBg)) out.tableHeaderBg = obj.tableHeaderBg.trim().toLowerCase();
  return Object.keys(out).length > 0 ? out : undefined;
}

export function hasCustomTheme(theme?: ThemeConfig | null): boolean {
  if (!theme) return false;
  return Boolean(
    isValidHexColor(theme.primary) ||
      isValidHexColor(theme.headerBg) ||
      isValidHexColor(theme.bottomNavBg) ||
      isValidHexColor(theme.pageBg) ||
      isValidHexColor(theme.tableHeaderBg)
  );
}

function adjustHexBrightness(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + delta));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function getContrastText(hex: string): '#ffffff' | '#0f172a' {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? '#0f172a' : '#ffffff';
}

export function applyThemeToDocument(theme?: ThemeConfig | null, darkMode = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const metaTheme = document.querySelector('meta[name="theme-color"]');

  if (!hasCustomTheme(theme)) {
    root.removeAttribute('data-custom-theme');
    root.removeAttribute('data-has-primary');
    root.removeAttribute('data-has-header');
    root.removeAttribute('data-has-nav');
    root.removeAttribute('data-has-page-bg');
    root.removeAttribute('data-has-table-head');
    [
      '--sg-primary',
      '--sg-primary-dark',
      '--sg-primary-text',
      '--sg-header-bg',
      '--sg-header-bg-end',
      '--sg-header-text',
      '--sg-nav-bg',
      '--sg-nav-bg-end',
      '--sg-nav-text',
      '--sg-page-bg',
      '--sg-table-head-bg',
    ].forEach((prop) => root.style.removeProperty(prop));
    if (metaTheme) metaTheme.setAttribute('content', darkMode ? '#1a1a1a' : '#e11d48');
    return;
  }

  root.setAttribute('data-custom-theme', '1');

  if (isValidHexColor(theme?.primary)) {
    root.setAttribute('data-has-primary', '1');
    root.style.setProperty('--sg-primary', theme.primary);
    root.style.setProperty('--sg-primary-dark', adjustHexBrightness(theme.primary, -22));
    root.style.setProperty('--sg-primary-text', getContrastText(theme.primary));
  } else {
    root.removeAttribute('data-has-primary');
    root.style.removeProperty('--sg-primary');
    root.style.removeProperty('--sg-primary-dark');
    root.style.removeProperty('--sg-primary-text');
  }

  const effectiveHeader = isValidHexColor(theme?.headerBg)
    ? theme.headerBg
    : isValidHexColor(theme?.primary)
      ? theme.primary
      : null;

  if (effectiveHeader) {
    root.setAttribute('data-has-header', '1');
    root.style.setProperty('--sg-header-bg', effectiveHeader);
    root.style.setProperty('--sg-header-bg-end', adjustHexBrightness(effectiveHeader, -26));
    root.style.setProperty('--sg-header-text', getContrastText(effectiveHeader));
    if (metaTheme) metaTheme.setAttribute('content', darkMode ? '#1a1a1a' : effectiveHeader);
  } else {
    root.removeAttribute('data-has-header');
    root.style.removeProperty('--sg-header-bg');
    root.style.removeProperty('--sg-header-bg-end');
    root.style.removeProperty('--sg-header-text');
    if (metaTheme) {
      metaTheme.setAttribute('content', darkMode ? '#1a1a1a' : '#e11d48');
    }
  }

  const effectiveNav = isValidHexColor(theme?.bottomNavBg)
    ? theme.bottomNavBg
    : isValidHexColor(theme?.primary)
      ? theme.primary
      : null;

  if (effectiveNav) {
    root.setAttribute('data-has-nav', '1');
    root.style.setProperty('--sg-nav-bg', effectiveNav);
    root.style.setProperty('--sg-nav-bg-end', adjustHexBrightness(effectiveNav, -26));
    root.style.setProperty('--sg-nav-text', getContrastText(effectiveNav));
  } else {
    root.removeAttribute('data-has-nav');
    root.style.removeProperty('--sg-nav-bg');
    root.style.removeProperty('--sg-nav-bg-end');
    root.style.removeProperty('--sg-nav-text');
  }

  if (isValidHexColor(theme?.pageBg)) {
    root.setAttribute('data-has-page-bg', '1');
    root.style.setProperty('--sg-page-bg', theme.pageBg);
  } else {
    root.removeAttribute('data-has-page-bg');
    root.style.removeProperty('--sg-page-bg');
  }

  if (isValidHexColor(theme?.tableHeaderBg)) {
    root.setAttribute('data-has-table-head', '1');
    root.style.setProperty('--sg-table-head-bg', theme.tableHeaderBg);
  } else {
    root.removeAttribute('data-has-table-head');
    root.style.removeProperty('--sg-table-head-bg');
  }
}
