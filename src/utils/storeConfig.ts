import { SheetConfig, SheetMode, ShopProfile } from '../types/pricelist';
import { exportRemotePinAuth, sanitizeRemotePinAuth } from './pinAuth';
import { sanitizeThemeConfig } from './themeEngine';

const SHOP_PROFILES_KEY = 'sujan_pricelist_shop_profiles_v1';

export function sanitizeShopId(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const cleaned = s.replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  return cleaned || 'main';
}

export function getShopStorageKey(baseKey: string, shopId?: string): string {
  const safeId = sanitizeShopId(shopId);
  return safeId === 'main' ? baseKey : `${baseKey}__shop_${safeId}`;
}

export function loadShopProfiles(): ShopProfile[] {
  try {
    const raw = localStorage.getItem(SHOP_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ShopProfile =>
        Boolean(p && typeof p.id === 'string' && p.id !== 'main' && typeof p.shopName === 'string')
    );
  } catch {
    return [];
  }
}

export function saveShopProfiles(profiles: ShopProfile[]): void {
  try {
    localStorage.setItem(SHOP_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage quota
  }
}

export function isAllowedAppsScriptUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'script.google.com' && host !== 'script.googleusercontent.com') {
      return false;
    }
    if (host === 'script.google.com' && /\/dev(?:\/|$)/i.test(parsed.pathname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAllowedGoogleSheetUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^[a-zA-Z0-9-_]{25,}$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname.toLowerCase() === 'docs.google.com';
  } catch {
    return false;
  }
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(encoded: string): string | null {
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function sanitizeRemoteConfig(
  raw: unknown,
  fallback: SheetConfig
): Partial<SheetConfig> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawMode = typeof obj.mode === 'string' ? obj.mode : '';
  const appsScriptUrl =
    typeof obj.appsScriptUrl === 'string' && isAllowedAppsScriptUrl(obj.appsScriptUrl)
      ? obj.appsScriptUrl.trim()
      : '';
  const sheetUrl =
    typeof obj.sheetUrl === 'string' && isAllowedGoogleSheetUrl(obj.sheetUrl)
      ? obj.sheetUrl.trim()
      : '';

  const shopIdRaw =
    typeof obj.shopId === 'string' ? sanitizeShopId(obj.shopId) : undefined;
  const isSecondaryShop = Boolean(shopIdRaw && shopIdRaw !== 'main');

  let mode: SheetMode = 'demo';
  if (rawMode === 'apps_script' && appsScriptUrl) {
    mode = 'apps_script';
  } else if (rawMode === 'sheet_csv' && sheetUrl) {
    mode = 'sheet_csv';
  } else if (appsScriptUrl) {
    mode = 'apps_script';
  } else if (sheetUrl) {
    mode = 'sheet_csv';
  }

  // Secondary shop permission links may intentionally start in 'demo' (blank sheet)
  // so the shop owner can connect their own Google Sheet after unlocking Settings.
  if (mode === 'demo' && !isSecondaryShop) return null;

  const autoRefreshSeconds =
    typeof obj.autoRefreshSeconds === 'number' && Number.isFinite(obj.autoRefreshSeconds)
      ? Math.max(0, Math.min(3600, Math.round(obj.autoRefreshSeconds)))
      : fallback.autoRefreshSeconds;

  const pinSalt =
    typeof obj.pinSalt === 'string' && /^[a-f0-9]{8,64}$/i.test(obj.pinSalt.trim())
      ? obj.pinSalt.trim()
      : undefined;
  const pinHash =
    typeof obj.pinHash === 'string' && /^[a-f0-9]{64}$/i.test(obj.pinHash.trim())
      ? obj.pinHash.trim()
      : undefined;

  const configUpdatedAt =
    typeof obj.configUpdatedAt === 'number' && Number.isFinite(obj.configUpdatedAt) && obj.configUpdatedAt > 0
      ? Math.round(obj.configUpdatedAt)
      : undefined;
  const pinAuth = sanitizeRemotePinAuth(obj.pinAuth);
  const theme = sanitizeThemeConfig(obj.theme);
  let pwaBrand: SheetConfig['pwaBrand'] = undefined;
  if (obj.pwaBrand && typeof obj.pwaBrand === 'object' && !Array.isArray(obj.pwaBrand)) {
    const b = obj.pwaBrand as Record<string, unknown>;
    const appName = typeof b.appName === 'string' && b.appName.trim() ? b.appName.trim().slice(0, 80) : undefined;
    const shortName = typeof b.shortName === 'string' && b.shortName.trim() ? b.shortName.trim().slice(0, 14) : undefined;
    const iconBg = typeof b.iconBg === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.iconBg.trim()) ? b.iconBg.trim().toLowerCase() : undefined;
    if (appName || shortName || iconBg) {
      pwaBrand = { ...(appName ? { appName } : {}), ...(shortName ? { shortName } : {}), ...(iconBg ? { iconBg } : {}) };
    }
  }

  return {
    mode,
    appsScriptUrl,
    sheetUrl,
    sheetTabName: typeof obj.sheetTabName === 'string' ? obj.sheetTabName.trim().slice(0, 60) : '',
    autoRefreshSeconds,
    shopName:
      typeof obj.shopName === 'string' && obj.shopName.trim()
        ? obj.shopName.trim().slice(0, 80)
        : fallback.shopName,
    shopOwner:
      typeof obj.shopOwner === 'string' && obj.shopOwner.trim()
        ? obj.shopOwner.trim().slice(0, 100)
        : fallback.shopOwner,
    shopAddress:
      typeof obj.shopAddress === 'string' && obj.shopAddress.trim()
        ? obj.shopAddress.trim().slice(0, 120)
        : fallback.shopAddress,
    ...(shopIdRaw ? { shopId: shopIdRaw } : {}),
    ...(isSecondaryShop && pinSalt && pinHash ? { pinSalt, pinHash } : {}),
    ...(configUpdatedAt ? { configUpdatedAt } : {}),
    ...(pinAuth ? { pinAuth } : {}),
    ...(theme ? { theme } : {}),
    ...(pwaBrand ? { pwaBrand } : {}),
  };
}

export function buildPublishedStoreConfigPayload(
  config: SheetConfig,
  includePinAuth = true
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    mode: config.mode,
    sheetUrl: config.mode === 'sheet_csv' ? config.sheetUrl.trim() : '',
    sheetTabName: config.sheetTabName.trim(),
    appsScriptUrl: config.mode === 'apps_script' ? config.appsScriptUrl.trim() : '',
    autoRefreshSeconds: config.autoRefreshSeconds,
    shopName: config.shopName.trim(),
    shopOwner: config.shopOwner.trim(),
    shopAddress: config.shopAddress.trim(),
    configUpdatedAt: Date.now(),
  };
  const theme = sanitizeThemeConfig(config.theme);
  if (theme) {
    payload.theme = theme;
  }
  if (config.pwaBrand?.appName?.trim() || config.pwaBrand?.shortName?.trim() || config.pwaBrand?.iconBg) {
    payload.pwaBrand = {
      ...(config.pwaBrand.appName?.trim() ? { appName: config.pwaBrand.appName.trim().slice(0, 80) } : {}),
      ...(config.pwaBrand.shortName?.trim() ? { shortName: config.pwaBrand.shortName.trim().slice(0, 14) } : {}),
      ...(config.pwaBrand.iconBg ? { iconBg: config.pwaBrand.iconBg } : {}),
    };
  }
  if (includePinAuth) {
    const pinAuth = exportRemotePinAuth();
    if (pinAuth.masterPinHash || pinAuth.twoStepEnabled || pinAuth.updatedAt) {
      payload.pinAuth = pinAuth;
    }
  }
  return payload;
}

export function readAutoConnectConfigFromUrl(fallback: SheetConfig): Partial<SheetConfig> | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const cfgParam = url.searchParams.get('cfg');
    const scriptParam = url.searchParams.get('script');
    const sheetParam = url.searchParams.get('sheet');
    const tabParam = url.searchParams.get('tab');

    let parsedPatch: Partial<SheetConfig> | null = null;

    if (cfgParam) {
      const jsonText = decodeBase64Url(cfgParam);
      if (jsonText) {
        parsedPatch = sanitizeRemoteConfig(JSON.parse(jsonText), fallback);
      }
    } else if (scriptParam && isAllowedAppsScriptUrl(scriptParam)) {
      parsedPatch = {
        mode: 'apps_script',
        appsScriptUrl: scriptParam.trim(),
      };
    } else if (sheetParam && isAllowedGoogleSheetUrl(sheetParam)) {
      parsedPatch = {
        mode: 'sheet_csv',
        sheetUrl: sheetParam.trim(),
        sheetTabName: tabParam ? tabParam.trim().slice(0, 60) : '',
      };
    }

    if (cfgParam || scriptParam || sheetParam || tabParam) {
      url.searchParams.delete('cfg');
      url.searchParams.delete('script');
      url.searchParams.delete('sheet');
      url.searchParams.delete('tab');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }

    return parsedPatch;
  } catch {
    return null;
  }
}

export function buildCustomerShareUrl(config: SheetConfig): string {
  const base = new URL(window.location.href);
  base.search = '';
  base.hash = '';

  const safeShopId = sanitizeShopId(config.shopId);
  const compact: Record<string, unknown> = {
    mode: config.mode,
    appsScriptUrl: config.mode === 'apps_script' ? config.appsScriptUrl.trim() : '',
    sheetUrl: config.mode === 'sheet_csv' ? config.sheetUrl.trim() : '',
    sheetTabName: config.sheetTabName.trim(),
    autoRefreshSeconds: config.autoRefreshSeconds,
    shopName: config.shopName.trim(),
    shopOwner: config.shopOwner.trim(),
    shopAddress: config.shopAddress.trim(),
    ...(safeShopId !== 'main' ? { shopId: safeShopId } : {}),
  };

  const encoded = encodeBase64Url(JSON.stringify(compact));
  base.searchParams.set('cfg', encoded);
  return base.toString();
}

export function buildShopPermissionShareUrl(profile: ShopProfile): string {
  const base = new URL(window.location.href);
  base.search = '';
  base.hash = '';

  const compact: Record<string, unknown> = {
    shopId: sanitizeShopId(profile.id),
    mode: profile.mode,
    appsScriptUrl: profile.mode === 'apps_script' ? profile.appsScriptUrl.trim() : '',
    sheetUrl: profile.mode === 'sheet_csv' ? profile.sheetUrl.trim() : '',
    sheetTabName: profile.sheetTabName.trim(),
    autoRefreshSeconds: profile.autoRefreshSeconds,
    shopName: profile.shopName.trim(),
    shopOwner: profile.shopOwner.trim(),
    shopAddress: profile.shopAddress.trim(),
    ...(profile.pinSalt && profile.pinHash
      ? { pinSalt: profile.pinSalt, pinHash: profile.pinHash }
      : {}),
  };

  const encoded = encodeBase64Url(JSON.stringify(compact));
  base.searchParams.set('cfg', encoded);
  return base.toString();
}

export async function fetchPublishedStoreConfig(
  fallback: SheetConfig
): Promise<Partial<SheetConfig> | null> {
  try {
    const res = await fetch(`./store-config.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return sanitizeRemoteConfig(json, fallback);
  } catch {
    return null;
  }
}
