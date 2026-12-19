import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, SearchX, WifiOff, X } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { EntryModal } from './components/EntryModal';
import { EstimateView } from './components/EstimateView';
import { Header } from './components/Header';
import { MenuDrawer } from './components/MenuDrawer';
import { PinLockModal, SettingsSessionAuth } from './components/PinLockModal';
import { PriceTable } from './components/PriceTable';
import { SearchFilterBar } from './components/SearchFilterBar';
import { SetupGuideModal } from './components/SetupGuideModal';
import { SheetSetupView } from './components/SheetSetupView';
import './hooks/usePWAInstall';
import { DEFAULT_PRICE_ROWS } from './data/defaultItems';
import {
  ActiveTab,
  EstimateLine,
  PriceRow,
  RemoteAppConfig,
  SearchHistoryEntry,
  SheetConfig,
  SheetSchemaInfo,
  ShopProfile,
} from './types/pricelist';
import {
  fetchGoogleSheetBundle,
  fetchRemoteAppConfigFast,
  inferSheetSchemaFromRows,
  mutateAppsScriptRow,
  saveRemoteAppConfigDetailed,
  verifyPinViaAppsScript,
} from './utils/googleSheets';
import {
  compareQualities,
  convertToBnDigit,
  getProductGroupKey,
  normalizeSearch,
  scoreRowMatch,
  scoreRowSimilarity,
} from './utils/searchEngine';
import {
  fetchPublishedStoreConfig,
  getShopStorageKey,
  loadShopProfiles,
  readAutoConnectConfigFromUrl,
  sanitizeShopId,
  saveShopProfiles,
} from './utils/storeConfig';
import {
  clearLocalPinCache,
  RemotePinAuth,
  setLiveAuthoritativePinAuth,
} from './utils/pinAuth';
import {
  isGitHubSyncConfigured,
  loadGitHubSyncSettings,
  publishStoreConfigToGitHub,
} from './utils/githubSync';
import { applyThemeToDocument } from './utils/themeEngine';
import { applyPwaBrandingToDocument } from './utils/pwaBranding';

const CONFIG_KEY = 'sujan_pricelist_config_v1';
const MAIN_CONFIG_BACKUP_KEY = 'sujan_pricelist_main_config_v1';
const DISCONNECTED_KEY = 'sujan_pricelist_disconnected_v1';
const SOURCE_NEEDS_SYNC_KEY = 'sujan_pricelist_source_needs_sync_v1';
const ROWS_CACHE_KEY = 'sujan_pricelist_rows_v5';
const ESTIMATE_KEY = 'sujan_pricelist_estimate_v1';
const POPULAR_KEY = 'sujan_pricelist_popular_v1';
const PENDING_SYNC_KEY = 'sujan_pricelist_pending_sync_v1';

const LEGACY_V1_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbw2mshfknelM4G2n4lVvgSCgY2qCi3ev4Z9oHXCylXwOP6mP8aHh8pyfzpRFE9UZgbjVQ/exec';

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxNpcMCS_9ruox2OEW-ofwUxoSE-MGLPordeUs_y0ZdAjdZTY8DCIuDstSkEmMIcx19JA/exec';

function isPublicAppsScriptUrl(url?: string): boolean {
  const u = (url || '').trim();
  if (!u) return false;
  return (
    /^https:\/\/script\.google(usercontent)?\.com\//i.test(u) &&
    !/\/dev(?:\/|$|\?)/i.test(u)
  );
}

export interface LiveServerStatus {
  reachable: boolean;
  scriptVersion: number;
  githubAutoSync: boolean;
  githubRepo: string;
}

interface PendingMutation {
  action: 'addPrice' | 'editPrice';
  row: PriceRow;
  originalRow?: PriceRow;
}

function loadPendingMutations(shopId?: string): PendingMutation[] {
  try {
    const raw = localStorage.getItem(getShopStorageKey(PENDING_SYNC_KEY, shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingMutations(items: PendingMutation[], shopId?: string) {
  try {
    const key = getShopStorageKey(PENDING_SYNC_KEY, shopId);
    if (items.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota
  }
}

const DEFAULT_CONFIG: SheetConfig = {
  mode: 'apps_script',
  sheetUrl: '',
  sheetTabName: '',
  appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
  autoRefreshSeconds: 15,
  shopName: 'সুজন গার্মেন্টস',
  shopOwner: 'পরিচালনায়ঃ সুজন | মোবাইল: 019122-88470',
  shopAddress: 'বাগানবাড়ি রোড, ভৈরব বাজার',
};

function isManuallyDisconnected(): boolean {
  try {
    return localStorage.getItem(DISCONNECTED_KEY) === '1';
  } catch {
    return false;
  }
}

function loadSavedConfig(): SheetConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SheetConfig>;
    // Upgrade legacy unconfigured demo storage automatically unless owner explicitly deleted connection
    if (
      !isManuallyDisconnected() &&
      parsed.mode === 'demo' &&
      !parsed.appsScriptUrl &&
      !parsed.sheetUrl
    ) {
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        mode: 'apps_script',
        appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
      };
    }
    // Auto-migrate devices still pointing to the retired v1 Apps Script URL
    // OR accidentally poisoned with a private /dev test URL back to live /exec v5
    if (
      !isManuallyDisconnected() &&
      parsed.mode === 'apps_script' &&
      (parsed.appsScriptUrl?.trim() === LEGACY_V1_APPS_SCRIPT_URL ||
        /\/dev(?:\/|$|\?)/i.test(parsed.appsScriptUrl?.trim() || ''))
    ) {
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
      };
    }
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function isSourcePendingSync(): boolean {
  try {
    return localStorage.getItem(SOURCE_NEEDS_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

function setSourcePendingSync(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(SOURCE_NEEDS_SYNC_KEY, '1');
    else localStorage.removeItem(SOURCE_NEEDS_SYNC_KEY);
  } catch {
    // ignore
  }
}

function isDataSourceChanged(a: SheetConfig, b: SheetConfig): boolean {
  return (
    a.mode !== b.mode ||
    a.appsScriptUrl.trim() !== b.appsScriptUrl.trim() ||
    a.sheetUrl.trim() !== b.sheetUrl.trim() ||
    a.sheetTabName.trim() !== b.sheetTabName.trim()
  );
}

function loadSavedRows(shopId?: string): PriceRow[] {
  const safeId = sanitizeShopId(shopId);
  try {
    const raw = localStorage.getItem(getShopStorageKey(ROWS_CACHE_KEY, safeId));
    if (!raw) return safeId === 'main' ? DEFAULT_PRICE_ROWS : [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.length > 0 ? parsed : safeId === 'main' ? DEFAULT_PRICE_ROWS : [];
    }
    return safeId === 'main' ? DEFAULT_PRICE_ROWS : [];
  } catch {
    return safeId === 'main' ? DEFAULT_PRICE_ROWS : [];
  }
}

function loadSavedEstimate(shopId?: string): EstimateLine[] {
  try {
    const raw = localStorage.getItem(getShopStorageKey(ESTIMATE_KEY, shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedPopular(shopId?: string): Record<string, SearchHistoryEntry> {
  try {
    const raw = localStorage.getItem(getShopStorageKey(POPULAR_KEY, shopId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const normalized: Record<string, SearchHistoryEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        normalized[k] = { count: v, lastAt: 0 };
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const entry = v as Partial<SearchHistoryEntry>;
        const count = typeof entry.count === 'number' && entry.count > 0 ? entry.count : 0;
        const lastAt = typeof entry.lastAt === 'number' && entry.lastAt > 0 ? entry.lastAt : 0;
        if (count > 0 || lastAt > 0) {
          normalized[k] = { count, lastAt };
        }
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

function loadMainConfigBackup(): SheetConfig {
  try {
    const raw = localStorage.getItem(MAIN_CONFIG_BACKUP_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SheetConfig>;
    return { ...DEFAULT_CONFIG, ...parsed, shopId: 'main' };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const [config, setConfig] = useState<SheetConfig>(loadSavedConfig);
  const initialShopId = sanitizeShopId(loadSavedConfig().shopId);
  const activeShopId = sanitizeShopId(config.shopId);
  const isMainShop = activeShopId === 'main';

  const [shopProfiles, setShopProfiles] = useState<ShopProfile[]>(loadShopProfiles);
  const [rows, setRows] = useState<PriceRow[]>(() => loadSavedRows(initialShopId));
  const [sheetSchema, setSheetSchema] = useState<SheetSchemaInfo>(() =>
    inferSheetSchemaFromRows(loadSavedRows(initialShopId))
  );
  const [estimateLines, setEstimateLines] = useState<EstimateLine[]>(() =>
    loadSavedEstimate(initialShopId)
  );
  const [popularCounts, setPopularCounts] = useState<Record<string, SearchHistoryEntry>>(() =>
    loadSavedPopular(initialShopId)
  );
  const lastRecordedQueryRef = useRef<string>('');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('pricelist');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineAlertDismissed, setOfflineAlertDismissed] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedText, setLastSyncedText] = useState('');
  const [lastError, setLastError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedMenu, setSelectedMenu] = useState('ALL');
  const [selectedSubCategory, setSelectedSubCategory] = useState('ALL');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<PriceRow | null>(null);

  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const [setupGuideOpen, setSetupGuideOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadPendingMutations(initialShopId).length
  );
  const configRef = useRef<SheetConfig>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);
  const rowsRef = useRef<PriceRow[]>(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const [isSettingsUnlocked, setIsSettingsUnlocked] = useState(false);
  const [sessionAuth, setSessionAuth] = useState<SettingsSessionAuth | null>(null);
  const [unlockedRole, setUnlockedRole] = useState<{ isMaster: boolean; label: string }>({
    isMaster: false,
    label: '',
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [settingsCheckingOnline, setSettingsCheckingOnline] = useState(false);
  const [settingsOnlineError, setSettingsOnlineError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<LiveServerStatus>({
    reachable: false,
    scriptVersion: 0,
    githubAutoSync: false,
    githubRepo: '',
  });
  const settingsFetchSeqRef = useRef(0);

  // Immediately wipe any legacy localStorage PIN caches from older app versions on every device
  useEffect(() => {
    clearLocalPinCache();
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  // Keep browser tab / mobile PWA header title in sync with current shop name
  useEffect(() => {
    const name = config.pwaBrand?.appName?.trim() || config.shopName.trim();
    if (name) {
      document.title = `${name} মূল্য তালিকা`;
    }
  }, [config.shopName, config.pwaBrand?.appName]);

  // Apply custom live theme colors (no-op when default)
  useEffect(() => {
    applyThemeToDocument(config.theme, darkMode);
  }, [config.theme, darkMode]);

  // Apply custom PWA installed app title & icons (no-op when default)
  useEffect(() => {
    applyPwaBrandingToDocument(config.pwaBrand);
  }, [config.pwaBrand]);

  useEffect(() => {
    try {
      localStorage.setItem(getShopStorageKey(ROWS_CACHE_KEY, activeShopId), JSON.stringify(rows));
    } catch {
      // ignore storage quota
    }
  }, [rows, activeShopId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        getShopStorageKey(ESTIMATE_KEY, activeShopId),
        JSON.stringify(estimateLines)
      );
    } catch {
      // ignore
    }
  }, [estimateLines, activeShopId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        getShopStorageKey(POPULAR_KEY, activeShopId),
        JSON.stringify(popularCounts)
      );
    } catch {
      // ignore
    }
  }, [popularCounts, activeShopId]);

  const flushPendingMutations = useCallback(async (targetConfig: SheetConfig) => {
    if (
      targetConfig.mode !== 'apps_script' ||
      !targetConfig.appsScriptUrl.trim() ||
      !navigator.onLine
    ) {
      return 0;
    }
    const targetShopId = sanitizeShopId(targetConfig.shopId);
    const queue = loadPendingMutations(targetShopId);
    if (queue.length === 0) return 0;

    const remaining: PendingMutation[] = [];
    let syncedCount = 0;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await mutateAppsScriptRow(
          targetConfig.appsScriptUrl,
          item.action,
          item.row,
          item.originalRow
        );
        syncedCount++;
      } catch {
        remaining.push(...queue.slice(i));
        break;
      }
    }
    savePendingMutations(remaining, targetShopId);
    setPendingSyncCount(remaining.length);
    return syncedCount;
  }, []);

  const syncLiveSheet = useCallback(
    async (
      targetConfig: SheetConfig = configRef.current,
      silent = false,
      customOnlineToast?: string
    ): Promise<boolean> => {
      if (targetConfig.mode === 'demo') {
        setLastError(null);
        setSheetSchema(inferSheetSchemaFromRows(rowsRef.current));
        if (!silent) showToast('লোকাল ডাটা প্রস্তুত আছে');
        return true;
      }
      if (!navigator.onLine) {
        if (!silent) showToast('অফলাইন — সংরক্ষিত সব ডাটা দেখানো হচ্ছে');
        return false;
      }

      setIsSyncing(true);
      try {
        const uploaded = await flushPendingMutations(targetConfig);
        const {
          rows: fetched,
          schema,
          remoteAppConfig,
        } = await fetchGoogleSheetBundle(targetConfig);
        const makeRowsSig = (list: PriceRow[]) =>
          list
            .map(
              (r) =>
                `${r.id}|${r.menuGroup}|${r.category}|${r.itemName}|${r.size}|${r.dozenPrice}|${r.piecePrice}|${r.quality}|${r.fabricNote}|${r.imageUrl || ''}|${r.stockStatus}`
            )
            .join('\n');
        if (makeRowsSig(fetched) !== makeRowsSig(rowsRef.current)) {
          setRows(fetched);
          setSheetSchema(schema);
        }
        setSourcePendingSync(false);
        setLastError(null);

        // Track live Apps Script version & server-side GitHub auto-sync status
        if (targetConfig.mode === 'apps_script' && sanitizeShopId(targetConfig.shopId) === 'main') {
          if (remoteAppConfig) {
            setServerStatus({
              reachable: true,
              scriptVersion: remoteAppConfig.scriptVersion || 4,
              githubAutoSync: Boolean(remoteAppConfig.githubAutoSync),
              githubRepo: remoteAppConfig.githubRepo || '',
            });
          } else {
            setServerStatus((prev) => ({
              reachable: true,
              scriptVersion: prev.scriptVersion >= 2 ? prev.scriptVersion : 1,
              githubAutoSync: prev.scriptVersion >= 5 ? prev.githubAutoSync : false,
              githubRepo: prev.scriptVersion >= 5 ? prev.githubRepo : '',
            }));
          }
        }

        // Apply real-time global shop info, theme, PWA brand, Apps Script URL & salted PIN/2-step hashes from Apps Script v5
        if (remoteAppConfig && sanitizeShopId(targetConfig.shopId) === 'main') {
          setLiveAuthoritativePinAuth(remoteAppConfig.pinAuth ?? null);
          const remoteTs = remoteAppConfig.updatedAt || 0;
          const localTs = targetConfig.configUpdatedAt || 0;
          if (remoteTs > localTs) {
            const nextPwaBrand =
              remoteAppConfig.pwaBrand === null
                ? undefined
                : remoteAppConfig.pwaBrand
                  ? { ...targetConfig.pwaBrand, ...remoteAppConfig.pwaBrand }
                  : targetConfig.pwaBrand;
            const nextTheme =
              remoteAppConfig.theme === null
                ? undefined
                : remoteAppConfig.theme !== undefined
                  ? remoteAppConfig.theme
                  : targetConfig.theme;
            const remoteScriptUrl = remoteAppConfig.appsScriptUrl?.trim() || '';
            const validRemoteScriptUrl = isPublicAppsScriptUrl(remoteScriptUrl)
              ? remoteScriptUrl
              : '';
            const updatedCfg: SheetConfig = {
              ...targetConfig,
              ...(validRemoteScriptUrl ? { appsScriptUrl: validRemoteScriptUrl } : {}),
              ...(remoteAppConfig.shopName ? { shopName: remoteAppConfig.shopName } : {}),
              ...(remoteAppConfig.shopOwner !== undefined
                ? { shopOwner: remoteAppConfig.shopOwner }
                : {}),
              ...(remoteAppConfig.shopAddress !== undefined
                ? { shopAddress: remoteAppConfig.shopAddress }
                : {}),
              ...(remoteAppConfig.autoRefreshSeconds !== undefined
                ? { autoRefreshSeconds: remoteAppConfig.autoRefreshSeconds }
                : {}),
              theme: nextTheme,
              pwaBrand: nextPwaBrand,
              configUpdatedAt: remoteTs,
            };
            configRef.current = updatedCfg;
            setConfig(updatedCfg);
            try {
              localStorage.setItem(CONFIG_KEY, JSON.stringify(updatedCfg));
              localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(updatedCfg));
            } catch {
              // ignore
            }
          }
        }

        const nowStr = new Date().toLocaleTimeString('bn-BD', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setLastSyncedText(nowStr);
        if (!silent) {
          if (uploaded > 0) {
            showToast(
              `অফলাইনের ${convertToBnDigit(uploaded)} টি পরিবর্তন ও ${convertToBnDigit(fetched.length)} টি দাম শিটে সিঙ্ক হয়েছে`
            );
          } else {
            showToast(
              customOnlineToast ||
                `গুগল শিট থেকে ${convertToBnDigit(fetched.length)} টি দাম আপডেট হয়েছে`
            );
          }
        }
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'গুগল শিট থেকে ডাটা আনা যায়নি';
        setLastError(message);
        if (!silent) showToast(message);
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [flushPendingMutations, showToast]
  );

  // Pulls published GitHub store-config.json when online so all mobile users receive
  // real-time shop name, Apps Script URL, Master PIN hash, and 2-step updates automatically.
  const checkPublishedGitHubConfig = useCallback(
    async (silent = true): Promise<SheetConfig | null> => {
      if (!navigator.onLine) return null;
      const current = configRef.current;
      if (sanitizeShopId(current.shopId) !== 'main') return null;

      const publishedPatch = await fetchPublishedStoreConfig(DEFAULT_CONFIG);
      if (!publishedPatch) return null;

      const pubTs = publishedPatch.configUpdatedAt || 0;
      const localTs = current.configUpdatedAt || 0;

      // Always keep live server PIN/2-step hashes authoritative in RAM (zero localStorage cache)
      if (publishedPatch.pinAuth) {
        setLiveAuthoritativePinAuth(publishedPatch.pinAuth);
      }

      const shouldApplyConfig =
        !localStorage.getItem(CONFIG_KEY) ||
        (pubTs > 0 && pubTs > localTs);

      if (!shouldApplyConfig) return null;

      const nextCfg: SheetConfig = {
        ...DEFAULT_CONFIG,
        ...current,
        ...publishedPatch,
        shopId: 'main',
        configUpdatedAt: pubTs || 0,
        theme: publishedPatch.theme !== undefined ? publishedPatch.theme : current.theme,
        pwaBrand: publishedPatch.pwaBrand
          ? { ...current.pwaBrand, ...publishedPatch.pwaBrand }
          : current.pwaBrand,
      };
      const sourceChanged = isDataSourceChanged(current, nextCfg);

      configRef.current = nextCfg;
      setConfig(nextCfg);
      try {
        localStorage.setItem(CONFIG_KEY, JSON.stringify(nextCfg));
        localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(nextCfg));
        localStorage.removeItem(DISCONNECTED_KEY);
      } catch {
        // ignore
      }

      // Silently ask installed PWA service worker to pull updated manifest/icons/build
      try {
        navigator.serviceWorker?.getRegistration().then((reg) => {
          void reg?.update();
        });
      } catch {
        // ignore
      }

      if (sourceChanged) {
        savePendingMutations([], 'main');
        setPendingSyncCount(0);
        setRows([]);
        setSelectedMenu('ALL');
        setSelectedSubCategory('ALL');
        setQuery('');
        setSourcePendingSync(true);
        if (!silent) {
          showToast(`নতুন কনফিগ পাওয়া গেছে — ${nextCfg.shopName} লোড হচ্ছে`);
        }
      }
      return nextCfg;
    },
    [showToast]
  );

  // Automatic sync when device regains internet connection or user returns to app online
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setOfflineAlertDismissed(false);
      void (async () => {
        const updatedFromGitHub = await checkPublishedGitHubConfig(false);
        const activeCfg = updatedFromGitHub || configRef.current;
        if (activeCfg.mode !== 'demo') {
          const hadPendingSource = isSourcePendingSync();
          await syncLiveSheet(
            activeCfg,
            false,
            hadPendingSource
              ? `অনলাইন হয়েছে — নতুন শিট (${activeCfg.shopName}) লোড হয়েছে`
              : 'অনলাইন হয়েছে — গুগল শিট থেকে অটো আপডেট হয়েছে'
          );
        }
      })();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setOfflineAlertDismissed(false);
      setPinModalOpen(false);
      setIsSettingsUnlocked(false);
      setSessionAuth(null);
      setUnlockedRole({ isMaster: false, label: '' });
      setSetupGuideOpen(false);
      setEntryModalOpen(false);
      setEditingRow(null);
      setActiveTab((prev) => (prev === 'setup' ? 'pricelist' : prev));
      showToast('অফলাইন মোড — সেটিংস লক হয়েছে; মূল্য তালিকা ও ছবি অফলাইনে চালু আছে');
    };
    const handleFocusSync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void (async () => {
          const updatedFromGitHub = await checkPublishedGitHubConfig(true);
          const activeCfg = updatedFromGitHub || configRef.current;
          if (activeCfg.mode !== 'demo') {
            await syncLiveSheet(activeCfg, true);
          }
        })();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleFocusSync);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [checkPublishedGitHubConfig, syncLiveSheet, showToast]);

  const preloadedImagesRef = useRef<Set<string>>(new Set());

  // Silently warm browser/Service Worker cache for product images while online so they open offline
  useEffect(() => {
    if (!isOnline || rows.length === 0) return;
    const toPreload: string[] = [];
    for (const r of rows) {
      const u = (r.imageUrl || '').trim();
      if (!u || !/^https?:\/\//i.test(u)) continue;
      if (preloadedImagesRef.current.has(u)) continue;
      toPreload.push(u);
      if (toPreload.length >= 60) break;
    }
    if (toPreload.length === 0) return;

    let cancelled = false;
    let idx = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loadNext = () => {
      if (cancelled || idx >= toPreload.length || !navigator.onLine) return;
      const url = toPreload[idx++];
      preloadedImagesRef.current.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      if (idx < toPreload.length) {
        timer = setTimeout(loadNext, 120);
      }
    };

    timer = setTimeout(loadNext, 500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [rows, isOnline]);

  useEffect(() => {
    let active = true;

    const initStoreConfig = async () => {
      const urlPatch = readAutoConnectConfigFromUrl(DEFAULT_CONFIG);
      if (urlPatch) {
        const incomingShopId = sanitizeShopId(urlPatch.shopId);
        // Save main shop config backup before switching to a secondary shop link
        if (incomingShopId !== 'main' && sanitizeShopId(config.shopId) === 'main') {
          try {
            localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(config));
          } catch {
            // ignore
          }
        }
        const merged: SheetConfig =
          incomingShopId !== 'main'
            ? {
                mode: 'demo',
                sheetUrl: '',
                sheetTabName: '',
                appsScriptUrl: '',
                autoRefreshSeconds: 15,
                shopName: 'নতুন দোকান',
                shopOwner: '',
                shopAddress: '',
                ...urlPatch,
                shopId: incomingShopId,
              }
            : { ...config, ...urlPatch, shopId: 'main' };

        if (!active) return;
        setConfig(merged);
        setRows(loadSavedRows(incomingShopId));
        setEstimateLines(loadSavedEstimate(incomingShopId));
        setPopularCounts(loadSavedPopular(incomingShopId));
        setPendingSyncCount(loadPendingMutations(incomingShopId).length);
        try {
          localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
          if (incomingShopId === 'main') {
            localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(merged));
          }
        } catch {
          // ignore
        }
        if (merged.mode !== 'demo') {
          await syncLiveSheet(merged, false, 'লাইভ গুগল শিট স্বয়ংক্রিয়ভাবে সংযুক্ত হয়েছে');
        } else {
          showToast(`${merged.shopName} লোড হয়েছে — সেটিংসে গিয়ে নিজের শিট যুক্ত করুন`);
        }
        return;
      }

      const updatedFromGitHub = await checkPublishedGitHubConfig(true);
      if (!active) return;
      const activeCfg = updatedFromGitHub || configRef.current;

      if (activeCfg.mode !== 'demo') {
        await syncLiveSheet(activeCfg, !isSourcePendingSync());
      }
    };

    void initStoreConfig();
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (config.mode === 'demo' || config.autoRefreshSeconds <= 0) return;
    const ms = Math.max(10, config.autoRefreshSeconds) * 1000;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine && !isSyncing) {
        void syncLiveSheet(config, true);
      }
    }, ms);
    return () => clearInterval(timer);
  }, [config, isSyncing, syncLiveSheet]);

  // Auto-generated Menu Bar values from Column A
  const menuGroups = useMemo(
    () => Array.from(new Set(rows.map((r) => r.menuGroup.trim()).filter(Boolean))),
    [rows]
  );

  const categories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category.trim()).filter(Boolean))),
    [rows]
  );

  const qualities = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.quality.trim()).filter(Boolean))).sort(compareQualities),
    [rows]
  );

  const handleSelectFilter = (menu: string, subCategory: string) => {
    setQuery('');
    setSelectedMenu(menu);
    setSelectedSubCategory(subCategory);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }
  };

  const lockSettingsNow = useCallback(
    (silent = false) => {
      setIsSettingsUnlocked(false);
      setSessionAuth(null);
      setUnlockedRole({ isMaster: false, label: '' });
      setSetupGuideOpen(false);
      setEntryModalOpen(false);
      setEditingRow(null);
      setActiveTab((prev) => (prev === 'setup' ? 'pricelist' : prev));
      if (!silent) showToast('নিরাপত্তার জন্য সেটিংস লক করা হয়েছে');
    },
    [showToast]
  );

  const handleChangeTab = useCallback(
    (nextTab: ActiveTab) => {
      if (nextTab !== 'setup' && isSettingsUnlocked) {
        setIsSettingsUnlocked(false);
        setSessionAuth(null);
        setUnlockedRole({ isMaster: false, label: '' });
        setSetupGuideOpen(false);
        setEntryModalOpen(false);
        setEditingRow(null);
        showToast('সেটিংস থেকে বের হওয়ায় অটো লক হয়েছে');
      }
      setActiveTab(nextTab);
    },
    [isSettingsUnlocked, showToast]
  );

  // Guarantee Settings can never remain unlocked outside the 'setup' view
  useEffect(() => {
    if (activeTab !== 'setup' && isSettingsUnlocked) {
      setIsSettingsUnlocked(false);
      setSessionAuth(null);
      setUnlockedRole({ isMaster: false, label: '' });
      setSetupGuideOpen(false);
    }
  }, [activeTab, isSettingsUnlocked]);

  // Auto-lock Settings on browser/phone Back button (popstate) or when app goes to background
  useEffect(() => {
    if (!isSettingsUnlocked && activeTab !== 'setup') return;

    const handlePopState = () => {
      lockSettingsNow(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lockSettingsNow(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isSettingsUnlocked, activeTab, lockSettingsNow]);

  const runLiveSettingsSecurityCheck = useCallback(async () => {
    const seq = ++settingsFetchSeqRef.current;
    if (!navigator.onLine) {
      setSettingsCheckingOnline(false);
      setSettingsOnlineError('সেটিংস শুধুমাত্র অনলাইনে খোলা যাবে — ইন্টারনেট চালু করুন');
      return;
    }

    setSettingsCheckingOnline(true);
    setSettingsOnlineError(null);

    const current = configRef.current;
    const hasScript = current.mode === 'apps_script' && Boolean(current.appsScriptUrl.trim());
    let liveReached = false;
    let freshestPinAuth: RemotePinAuth | null = null;
    const pickNewer = (candidate?: RemotePinAuth | null) => {
      if (!candidate) return;
      const candTs = candidate.updatedAt || 0;
      const prevTs = freshestPinAuth?.updatedAt || 0;
      if (!freshestPinAuth || candTs >= prevTs) {
        freshestPinAuth = candidate;
      }
    };

    try {
      const [ghPatch, scriptCfg] = await Promise.all([
        fetchPublishedStoreConfig(DEFAULT_CONFIG),
        hasScript ? fetchRemoteAppConfigFast(current.appsScriptUrl, 9000) : Promise.resolve(null),
      ]);
      if (seq !== settingsFetchSeqRef.current) return;

      if (ghPatch) liveReached = true;
      if (scriptCfg) liveReached = true;

      pickNewer(ghPatch?.pinAuth);
      pickNewer(scriptCfg?.pinAuth);

      // Force-mirror live server PIN state in RAM (including clearing if server has none)
      if (liveReached) {
        setLiveAuthoritativePinAuth(freshestPinAuth);
      }

      // Update live server version & GitHub auto-sync status badge
      if (sanitizeShopId(current.shopId) === 'main') {
        if (scriptCfg) {
          setServerStatus({
            reachable: true,
            scriptVersion: scriptCfg.scriptVersion || 4,
            githubAutoSync: Boolean(scriptCfg.githubAutoSync),
            githubRepo: scriptCfg.githubRepo || '',
          });
        } else if (hasScript && liveReached) {
          setServerStatus((prev) => ({
            reachable: prev.reachable,
            scriptVersion: prev.scriptVersion || 0,
            githubAutoSync: prev.githubAutoSync,
            githubRepo: prev.githubRepo,
          }));
        }
      }

      // Immediately reflect freshest Apps Script v5 shop info, colors, app name & Apps Script URL when opening Settings
      if (scriptCfg && sanitizeShopId(current.shopId) === 'main') {
        const scriptTs = scriptCfg.updatedAt || 0;
        const localTs = current.configUpdatedAt || 0;
        if (scriptTs > localTs) {
          const remoteScriptUrl = scriptCfg.appsScriptUrl?.trim() || '';
          const validRemoteScriptUrl = isPublicAppsScriptUrl(remoteScriptUrl)
            ? remoteScriptUrl
            : '';
          const mergedScriptCfg: SheetConfig = {
            ...current,
            ...(validRemoteScriptUrl ? { appsScriptUrl: validRemoteScriptUrl } : {}),
            ...(scriptCfg.shopName ? { shopName: scriptCfg.shopName } : {}),
            ...(scriptCfg.shopOwner !== undefined ? { shopOwner: scriptCfg.shopOwner } : {}),
            ...(scriptCfg.shopAddress !== undefined ? { shopAddress: scriptCfg.shopAddress } : {}),
            ...(scriptCfg.autoRefreshSeconds !== undefined
              ? { autoRefreshSeconds: scriptCfg.autoRefreshSeconds }
              : {}),
            theme:
              scriptCfg.theme === null
                ? undefined
                : scriptCfg.theme !== undefined
                  ? scriptCfg.theme
                  : current.theme,
            pwaBrand:
              scriptCfg.pwaBrand === null
                ? undefined
                : scriptCfg.pwaBrand
                  ? { ...current.pwaBrand, ...scriptCfg.pwaBrand }
                  : current.pwaBrand,
            configUpdatedAt: scriptTs,
          };
          configRef.current = mergedScriptCfg;
          setConfig(mergedScriptCfg);
          try {
            localStorage.setItem(CONFIG_KEY, JSON.stringify(mergedScriptCfg));
            localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(mergedScriptCfg));
          } catch {
            // ignore
          }
        }
      }

      if (!navigator.onLine || !liveReached) {
        setSettingsOnlineError(
          'অনলাইন নিরাপত্তা সার্ভারের সাথে যোগাযোগ করা যায়নি — ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।'
        );
      }
    } catch {
      if (seq !== settingsFetchSeqRef.current) return;
      setSettingsOnlineError('অনলাইন যাচাই ব্যর্থ হয়েছে — আবার চেষ্টা করুন।');
    } finally {
      if (seq === settingsFetchSeqRef.current) {
        setSettingsCheckingOnline(false);
      }
    }
  }, []);

  const openProtectedSettings = () => {
    if (isSettingsUnlocked && activeTab === 'setup') {
      return;
    }
    if (!navigator.onLine) {
      showToast('সেটিংস শুধুমাত্র অনলাইনে খোলা যাবে — ইন্টারনেট চালু করুন');
      return;
    }
    // Open modal IMMEDIATELY (zero glitch/delay) and check live server inside it
    setPinModalOpen(true);
    void runLiveSettingsSecurityCheck();
  };

  const handleVerifyServerPin = async (
    pin: string,
    twoStepCode?: string,
    checkTwoStep = false
  ) => {
    const cfg = configRef.current;
    if (cfg.mode !== 'apps_script' || !cfg.appsScriptUrl.trim()) {
      return { supported: false, valid: false };
    }
    const res = await verifyPinViaAppsScript(cfg.appsScriptUrl, pin, twoStepCode, checkTwoStep);
    if (res.appConfig?.pinAuth) {
      setLiveAuthoritativePinAuth(res.appConfig.pinAuth);
    }
    return {
      supported: res.supported,
      valid: res.valid,
      twoStepRequired: res.twoStepRequired,
      message: res.message,
    };
  };

  const handleRecoveryPinReset = async (
    recoveryCode: string,
    newPlainPin: string,
    pinAuth: RemotePinAuth
  ): Promise<boolean> => {
    const cfg = configRef.current;
    const ghSettings = loadGitHubSyncSettings();
    let appsScriptSynced = false;
    let githubSynced = false;
    let committedPinAuth: RemotePinAuth = pinAuth;

    if (navigator.onLine && cfg.mode === 'apps_script' && cfg.appsScriptUrl.trim()) {
      try {
        const { appConfig: saved, githubSync } = await saveRemoteAppConfigDetailed(
          cfg.appsScriptUrl,
          '',
          {
            shopName: cfg.shopName.trim(),
            shopOwner: cfg.shopOwner.trim(),
            shopAddress: cfg.shopAddress.trim(),
            autoRefreshSeconds: cfg.autoRefreshSeconds,
            updatedAt: Date.now(),
            pinAuth,
          },
          undefined,
          recoveryCode,
          newPlainPin,
          'Reset Master PIN hash via recovery code'
        );
        if (saved?.pinAuth) {
          committedPinAuth = saved.pinAuth;
        }
        if (saved) {
          setServerStatus({
            reachable: true,
            scriptVersion: saved.scriptVersion || 4,
            githubAutoSync: Boolean(saved.githubAutoSync),
            githubRepo: saved.githubRepo || '',
          });
        }
        appsScriptSynced = true;
        if (githubSync?.ok) {
          githubSynced = true;
        }
      } catch {
        // ignore if older Apps Script version deployed
      }
    }

    if (!githubSynced && navigator.onLine && isGitHubSyncConfigured(ghSettings)) {
      try {
        // Temporarily ensure RAM holds new hash only if Apps Script accepted OR GitHub is the sole target
        setLiveAuthoritativePinAuth(committedPinAuth);
        await publishStoreConfigToGitHub(
          ghSettings,
          cfg,
          'Reset Master PIN hash via recovery code'
        );
        githubSynced = true;
      } catch {
        if (!appsScriptSynced) {
          // Do not leave unpersisted PIN in RAM
          setLiveAuthoritativePinAuth(null);
        }
      }
    }

    if (appsScriptSynced || githubSynced) {
      setLiveAuthoritativePinAuth(committedPinAuth);
    }

    if (githubSynced && appsScriptSynced) {
      showToast('রিকভারিতে নতুন পিন Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে');
      return true;
    }
    if (appsScriptSynced) {
      showToast('রিকভারিতে নতুন পিন Google Sheet-এ রিয়েল-টাইম আপডেট হয়েছে');
      return true;
    }
    if (githubSynced) {
      showToast('রিকভারিতে নতুন পিন GitHub-এর মূল ফাইলে আপডেট হয়েছে');
      return true;
    }
    showToast('সার্ভারে নতুন পিন সেভ হয়নি — নতুন Apps Script (v5) Deploy করুন বা GitHub কানেক্ট করুন');
    return false;
  };

  const handleLockSettings = () => {
    lockSettingsNow(false);
  };

  // Global Smart Search across ALL sheet rows when query is typed/spoken;
  // menu/sub-category filters apply when browsing without a search query.
  const { filteredRows, isSimilarFallback } = useMemo(() => {
    if (!query.trim()) {
      const companySingleMenu = new Map<string, string>();
      const companyMenuSet = new Map<string, Set<string>>();
      for (const r of rows) {
        const comp = r.category.trim();
        const m = r.menuGroup.trim();
        if (comp && m) {
          let s = companyMenuSet.get(comp);
          if (!s) {
            s = new Set<string>();
            companyMenuSet.set(comp, s);
          }
          s.add(m);
        }
      }
      for (const [comp, s] of companyMenuSet.entries()) {
        if (s.size === 1) companySingleMenu.set(comp, Array.from(s)[0]);
      }

      const scoped = rows.filter((r) => {
        const rowMenu = r.menuGroup.trim() || companySingleMenu.get(r.category.trim()) || '';
        if (selectedMenu !== 'ALL' && rowMenu !== selectedMenu) return false;
        if (selectedSubCategory !== 'ALL' && r.category.trim() !== selectedSubCategory) return false;
        return true;
      });
      return { filteredRows: scoped, isSimilarFallback: false };
    }

    const scored: Array<{ row: PriceRow; score: number; sheetIdx: number }> = [];
    rows.forEach((row, sheetIdx) => {
      const s = scoreRowMatch(row, query);
      if (s > 0) {
        scored.push({ row, score: s, sheetIdx });
      }
    });

    if (scored.length > 0) {
      scored.sort((a, b) => {
        if (Math.abs(b.score - a.score) > 0.04) return b.score - a.score;
        return a.sheetIdx - b.sheetIdx;
      });
      return { filteredRows: scored.map((item) => item.row), isSimilarFallback: false };
    }

    // Relaxed similarity search across entire sheet so typos / voice mistakes show closest tables
    const similar: Array<{ row: PriceRow; score: number }> = [];
    for (const row of rows) {
      const sim = scoreRowSimilarity(row, query);
      if (sim >= 0.38) {
        similar.push({ row, score: sim });
      }
    }
    similar.sort((a, b) => b.score - a.score);
    return {
      filteredRows: similar.map((item) => item.row),
      isSimilarFallback: similar.length > 0,
    };
  }, [rows, selectedMenu, selectedSubCategory, query]);

  const recordSearchPopularity = useCallback((matchedRows: PriceRow[], weight = 1) => {
    const keys = Array.from(new Set(matchedRows.map((r) => getProductGroupKey(r)))).slice(0, 6);
    if (keys.length === 0) return;
    const now = Date.now();
    setPopularCounts((prev) => {
      const next = { ...prev };
      for (const k of keys) {
        const cur = next[k];
        next[k] = {
          count: (cur?.count || 0) + weight,
          lastAt: now,
        };
      }
      return next;
    });
  }, []);

  // Debounced tracking: once a user settles on a search query, promote those matched items toward top
  useEffect(() => {
    const qNorm = normalizeSearch(query);
    if (!qNorm || qNorm.length < 2) {
      lastRecordedQueryRef.current = '';
      return;
    }
    if (activeTab !== 'pricelist' || filteredRows.length === 0) return;
    if (lastRecordedQueryRef.current === qNorm) return;

    const timer = setTimeout(() => {
      lastRecordedQueryRef.current = qNorm;
      recordSearchPopularity(filteredRows, 1);
    }, 850);

    return () => clearTimeout(timer);
  }, [query, activeTab, filteredRows, recordSearchPopularity]);

  const handleAddToEstimate = (row: PriceRow, unit: 'dozen' | 'piece', qty = 1) => {
    const unitPrice = unit === 'dozen' ? row.dozenPrice : row.piecePrice;
    if (query.trim()) {
      recordSearchPopularity([row], 1);
    }
    setEstimateLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.rowId === row.id && l.unit === unit);
      if (existingIdx !== -1) {
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...l, qty: l.qty + qty } : l
        );
      }
      return [
        ...prev,
        {
          lineId: `${row.id}-${unit}-${Date.now()}`,
          rowId: row.id,
          category: row.category,
          itemName: row.itemName ? `${row.category} · ${row.itemName}` : row.category,
          quality: row.quality,
          size: row.size,
          unit,
          qty,
          unitPrice,
        },
      ];
    });
    const toastDesc = [row.category, row.itemName, row.size ? `সাইজ ${row.size}` : '']
      .filter(Boolean)
      .join(' ');
    showToast(`${toastDesc} দর হিসাবে যোগ হয়েছে`);
  };

  const handleSaveEntry = async (
    row: PriceRow,
    isEdit: boolean,
    originalRow?: PriceRow
  ) => {
    const action = isEdit ? 'editPrice' : 'addPrice';
    let savedOffline = false;
    const isAppsScript =
      config.mode === 'apps_script' && Boolean(config.appsScriptUrl.trim());

    const targetShopId = sanitizeShopId(config.shopId);
    if (isAppsScript) {
      if (!navigator.onLine) {
        const queue = loadPendingMutations(targetShopId);
        queue.push({ action, row, originalRow });
        savePendingMutations(queue, targetShopId);
        setPendingSyncCount(queue.length);
        savedOffline = true;
      } else {
        try {
          await mutateAppsScriptRow(config.appsScriptUrl, action, row, originalRow);
        } catch (err) {
          if (!navigator.onLine) {
            const queue = loadPendingMutations(targetShopId);
            queue.push({ action, row, originalRow });
            savePendingMutations(queue, targetShopId);
            setPendingSyncCount(queue.length);
            savedOffline = true;
          } else {
            throw err;
          }
        }
      }
    }

    const matchId = originalRow?.id || row.id;
    setRows((prev) => {
      if (isEdit) {
        return prev.map((r) => (r.id === matchId ? row : r));
      }
      return [row, ...prev];
    });

    if (savedOffline) {
      showToast('অফলাইনে সেভ হয়েছে — অনলাইনে গেলে শিটে অটো আপডেট হবে');
    } else if (isAppsScript) {
      // Immediately verify live sheet after write so local rows match Google Sheet 100%
      const verified = await syncLiveSheet(configRef.current, true);
      showToast(
        verified
          ? isEdit
            ? 'গুগল শিটে সরাসরি পরিবর্তন ও যাচাই হয়েছে'
            : 'গুগল শিটে নতুন প্রোডাক্ট সেভ ও যাচাই হয়েছে'
          : isEdit
            ? 'গুগল শিটে আপডেট হয়েছে'
            : 'গুগল শিটে নতুন আইটেম যোগ হয়েছে'
      );
    } else {
      showToast(
        isEdit
          ? 'লোকাল ডাটায় আপডেট হয়েছে (CSV রিড-অনলি মোড)'
          : 'লোকাল ডাটায় যোগ হয়েছে (CSV রিড-অনলি মোড)'
      );
    }
  };

  const handleSaveConfig = async (nextConfig: SheetConfig, skipSync = false) => {
    const prevConfig = configRef.current;
    const safeShopId = sanitizeShopId(nextConfig.shopId ?? prevConfig.shopId);
    const sourceChanged = isDataSourceChanged(prevConfig, nextConfig);
    const normalized: SheetConfig = {
      ...nextConfig,
      shopId: safeShopId,
      pinSalt: nextConfig.pinSalt ?? prevConfig.pinSalt,
      pinHash: nextConfig.pinHash ?? prevConfig.pinHash,
      configUpdatedAt: nextConfig.configUpdatedAt || Date.now(),
    };
    configRef.current = normalized;
    setConfig(normalized);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(normalized));
      if (safeShopId === 'main') {
        localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(normalized));
      } else {
        // Keep matching shop profile updated if it exists on this device
        setShopProfiles((prev) => {
          const exists = prev.some((p) => p.id === safeShopId);
          if (!exists) return prev;
          const updated = prev.map((p) =>
            p.id === safeShopId
              ? {
                  ...p,
                  shopName: normalized.shopName,
                  shopOwner: normalized.shopOwner,
                  shopAddress: normalized.shopAddress,
                  mode: normalized.mode,
                  sheetUrl: normalized.sheetUrl,
                  sheetTabName: normalized.sheetTabName,
                  appsScriptUrl: normalized.appsScriptUrl,
                  autoRefreshSeconds: normalized.autoRefreshSeconds,
                }
              : p
          );
          saveShopProfiles(updated);
          return updated;
        });
      }
      if (
        safeShopId === 'main' &&
        normalized.mode === 'demo' &&
        !normalized.appsScriptUrl &&
        !normalized.sheetUrl
      ) {
        localStorage.setItem(DISCONNECTED_KEY, '1');
      } else {
        localStorage.removeItem(DISCONNECTED_KEY);
      }
    } catch {
      // ignore
    }

    if (sourceChanged) {
      // Clear stale queue & filters so the old shop's data never mixes into the new shop
      savePendingMutations([], safeShopId);
      setPendingSyncCount(0);
      setSelectedMenu('ALL');
      setSelectedSubCategory('ALL');
      setQuery('');
      setLastError(null);
      if (normalized.mode !== 'demo') {
        setRows([]);
        setSourcePendingSync(true);
      }
      if (!navigator.onLine && normalized.mode !== 'demo') {
        showToast(
          'নতুন শিট লিংক সেভ হয়েছে — অনলাইনে গেলে অটো নতুন দোকানের সব ডাটা চলে আসবে'
        );
        return;
      }
    }

    if (skipSync && !sourceChanged) {
      return;
    }

    await syncLiveSheet(
      normalized,
      false,
      sourceChanged ? `${normalized.shopName}-এর নতুন শিট ডাটা লোড হয়েছে` : undefined
    );
  };

  const handleSaveShopProfile = (profile: ShopProfile) => {
    setShopProfiles((prev) => {
      const idx = prev.findIndex((p) => p.id === profile.id);
      const next =
        idx >= 0 ? prev.map((p, i) => (i === idx ? profile : p)) : [profile, ...prev];
      saveShopProfiles(next);
      return next;
    });
    showToast(`${profile.shopName} প্রোফাইল সেভ হয়েছে`);
  };

  const handleDeleteShopProfile = (shopId: string) => {
    setShopProfiles((prev) => {
      const next = prev.filter((p) => p.id !== shopId);
      saveShopProfiles(next);
      return next;
    });
    try {
      localStorage.removeItem(getShopStorageKey(ROWS_CACHE_KEY, shopId));
      localStorage.removeItem(getShopStorageKey(ESTIMATE_KEY, shopId));
      localStorage.removeItem(getShopStorageKey(POPULAR_KEY, shopId));
      localStorage.removeItem(getShopStorageKey(PENDING_SYNC_KEY, shopId));
    } catch {
      // ignore
    }
    if (activeShopId === shopId) {
      void handleSwitchShop('main');
    }
    showToast('দোকানের প্রোফাইল ডিলিট করা হয়েছে');
  };

  const handleSwitchShop = async (targetShopId: string) => {
    const safeId = sanitizeShopId(targetShopId);
    if (safeId === activeShopId) return;

    // Backup main config whenever switching away from main
    if (activeShopId === 'main') {
      try {
        localStorage.setItem(MAIN_CONFIG_BACKUP_KEY, JSON.stringify(configRef.current));
      } catch {
        // ignore
      }
    }

    let nextCfg: SheetConfig;
    if (safeId === 'main') {
      nextCfg = loadMainConfigBackup();
    } else {
      const found = shopProfiles.find((p) => p.id === safeId);
      if (!found) {
        showToast('দোকানের প্রোফাইল পাওয়া যায়নি');
        return;
      }
      nextCfg = {
        shopId: found.id,
        mode: found.mode,
        sheetUrl: found.sheetUrl,
        sheetTabName: found.sheetTabName,
        appsScriptUrl: found.appsScriptUrl,
        autoRefreshSeconds: found.autoRefreshSeconds,
        shopName: found.shopName,
        shopOwner: found.shopOwner,
        shopAddress: found.shopAddress,
        pinSalt: found.pinSalt,
        pinHash: found.pinHash,
      };
    }

    const loadedRows = loadSavedRows(safeId);
    setConfig(nextCfg);
    setRows(loadedRows);
    setSheetSchema(inferSheetSchemaFromRows(loadedRows));
    setEstimateLines(loadSavedEstimate(safeId));
    setPopularCounts(loadSavedPopular(safeId));
    setPendingSyncCount(loadPendingMutations(safeId).length);
    setQuery('');
    setSelectedMenu('ALL');
    setSelectedSubCategory('ALL');
    setLastError(null);
    setLastSyncedText('');
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextCfg));
    } catch {
      // ignore
    }
    if (nextCfg.mode !== 'demo') {
      await syncLiveSheet(nextCfg, false, `${nextCfg.shopName} চালু হয়েছে`);
    } else {
      showToast(`${nextCfg.shopName} চালু হয়েছে`);
    }
  };

  const handleResetToDemo = () => {
    const nextConfig: SheetConfig = { ...config, mode: 'demo' };
    setConfig(nextConfig);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextConfig));
      if (isMainShop) localStorage.setItem(DISCONNECTED_KEY, '1');
    } catch {
      // ignore
    }
    setRows(isMainShop ? DEFAULT_PRICE_ROWS : []);
    setSelectedMenu('ALL');
    setSelectedSubCategory('ALL');
    setLastError(null);
    showToast(
      isMainShop
        ? 'স্যাম্পল মূল্য তালিকা রিসেট হয়েছে'
        : 'নতুন দোকানের ডাটা রিসেট হয়েছে'
    );
  };

  const handleDeleteConnection = () => {
    const nextConfig: SheetConfig = {
      ...config,
      mode: 'demo',
      appsScriptUrl: '',
      sheetUrl: '',
      sheetTabName: '',
    };
    setConfig(nextConfig);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextConfig));
      if (isMainShop) localStorage.setItem(DISCONNECTED_KEY, '1');
    } catch {
      // ignore
    }
    setLastError(null);
    showToast('গুগল শিট ও Apps Script কানেকশন ডিলিট করা হয়েছে');
  };

  return (
    <div className="sg-page-bg min-h-screen bg-[#f4f7f6] dark:bg-[#1a1a1a] text-slate-900 dark:text-zinc-100 pb-24 transition-colors">
      <Header
        shopName={config.shopName}
        isOnline={isOnline}
        isSyncing={isSyncing}
        lastSyncedText={lastSyncedText}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onRefresh={() => void syncLiveSheet(config, false)}
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="no-print animate-toast-in fixed top-16 right-3 sm:right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-semibold shadow-lg"
        >
          {toastMsg}
        </div>
      )}

      {/* Animated Floating Sweet Alert when Offline */}
      {!isOnline && !offlineAlertDismissed && (
        <div
          role="alert"
          aria-live="assertive"
          className="no-print animate-sweet-float fixed bottom-[calc(env(safe-area-inset-bottom)+60px)] left-1/2 z-40 w-[calc(100%-24px)] max-w-sm px-3.5 py-2.5 rounded-2xl bg-slate-900/95 dark:bg-zinc-900/95 text-white border border-amber-400/40 shadow-[0_12px_28px_-8px_rgba(15,23,42,0.5)] backdrop-blur-md flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
              <WifiOff className="w-4 h-4 text-amber-400" />
              <span className="animate-soft-pulse absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-slate-900" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-bold text-amber-300 truncate">
                আপনি এখন অফলাইনে আছেন
              </div>
              <div className="text-[11px] text-slate-200 truncate">
                সংরক্ষিত তালিকা চালু আছে
                {pendingSyncCount > 0 ? ` · ${convertToBnDigit(pendingSyncCount)} সিঙ্ক বাকি` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOfflineAlertDismissed(true)}
            aria-label="অফলাইন বার্তা বন্ধ করুন"
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 active:scale-90 transition-all"
          >
            <X className="w-3.5 h-3.5 text-slate-200" />
          </button>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-2.5 sm:px-5 pt-3 space-y-3">
        {!isOnline && (
          <div className="no-print animate-fade-up flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-2 font-semibold">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              অফলাইন মোড — সংরক্ষিত সব ডাটা দেখানো হচ্ছে। অনলাইনে এলে গুগল শিট থেকে অটো আপডেট হবে।
            </span>
            {pendingSyncCount > 0 && (
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                ({convertToBnDigit(pendingSyncCount)} টি পরিবর্তন সিঙ্কের অপেক্ষায়)
              </span>
            )}
          </div>
        )}

        {activeTab === 'pricelist' && (
          <>
            {config.mode === 'demo' && (
              <div className="animate-fade-up flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#262626] border border-slate-200 dark:border-zinc-800 text-xs">
                <span className="text-slate-600 dark:text-zinc-300">
                  এখন স্যাম্পল ডাটা চলছে — গুগল শিটের লাইভ দাম দেখতে মেনু → সেটিংস ব্যবহার করুন।
                </span>
                <button
                  type="button"
                  onClick={openProtectedSettings}
                  className="inline-flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  গুগল শিট সেটআপ
                </button>
              </div>
            )}

            <SearchFilterBar
              query={query}
              onQueryChange={setQuery}
              onSuggestionPicked={(val) => {
                const norm = normalizeSearch(val);
                if (!norm) return;
                const matched = rows.filter((r) => scoreRowMatch(r, val) > 0);
                if (matched.length > 0) {
                  lastRecordedQueryRef.current = norm;
                  recordSearchPopularity(matched, 1);
                }
              }}
              allRows={rows}
              selectedMenu={selectedMenu}
              selectedSubCategory={selectedSubCategory}
              onClearFilter={() => handleSelectFilter('ALL', 'ALL')}
            />

            {isSimilarFallback && (
              <div className="animate-fade-up px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 text-xs font-semibold text-amber-800 dark:text-amber-200">
                হুবহু মিল না থাকায় কাছাকাছি ও সিমিলার টেবিল দেখানো হচ্ছে
              </div>
            )}

            {filteredRows.length === 0 ? (
              <div className="animate-fade-up bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 p-10 text-center space-y-2.5">
                <SearchX className="w-10 h-10 text-slate-300 dark:text-zinc-600 mx-auto" />
                <p className="text-base font-bold text-slate-800 dark:text-zinc-200">
                  কোনো আইটেম পাওয়া যায়নি
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  অন্য নাম (যেমন: london boy, cornel, রঙ, মারজান, ট্রাউজার) লিখে খুঁজুন।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedMenu('ALL');
                    setSelectedSubCategory('ALL');
                  }}
                  className="mt-2 inline-flex items-center px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors"
                >
                  সব আইটেম দেখুন
                </button>
              </div>
            ) : (
              <PriceTable
                rows={filteredRows}
                allRows={rows}
                popularCounts={popularCounts}
                onAddToEstimate={(row, unit) => handleAddToEstimate(row, unit, 1)}
              />
            )}
          </>
        )}

        {activeTab === 'estimate' && (
          <EstimateView
            lines={estimateLines}
            allRows={rows}
            config={config}
            onUpdateLine={(lineId, patch) =>
              setEstimateLines((prev) =>
                prev.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l))
              )
            }
            onRemoveLine={(lineId) =>
              setEstimateLines((prev) => prev.filter((l) => l.lineId !== lineId))
            }
            onClearLines={() => setEstimateLines([])}
          />
        )}

        {activeTab === 'setup' && isSettingsUnlocked && (
          <SheetSetupView
            config={config}
            rowCount={rows.length}
            lastError={lastError}
            isSyncing={isSyncing}
            isOnline={isOnline}
            darkMode={darkMode}
            lastSyncedText={lastSyncedText}
            rows={rows}
            sheetSchema={sheetSchema}
            unlockedLabel={unlockedRole.label || 'অ্যাডমিন'}
            isMasterAdmin={unlockedRole.isMaster}
            isMainShop={isMainShop}
            activeShopId={activeShopId}
            shopProfiles={shopProfiles}
            sessionAuth={sessionAuth}
            onUpdateSessionAuth={setSessionAuth}
            serverStatus={serverStatus}
            onUpdateServerStatus={setServerStatus}
            onSwitchShop={handleSwitchShop}
            onSaveShopProfile={handleSaveShopProfile}
            onDeleteShopProfile={handleDeleteShopProfile}
            onSaveConfig={handleSaveConfig}
            onVerifySheet={() => syncLiveSheet(configRef.current, true)}
            onDeleteConnection={handleDeleteConnection}
            onResetToDemo={handleResetToDemo}
            onSaveRow={handleSaveEntry}
            onEditRowModal={(row) => {
              setEditingRow(row);
              setEntryModalOpen(true);
            }}
            onLockSettings={handleLockSettings}
            onOpenSetupGuide={() => setSetupGuideOpen(true)}
            onNotify={showToast}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        estimateCount={estimateLines.length}
        menuOpen={menuDrawerOpen}
        onOpenMenu={() => setMenuDrawerOpen(true)}
      />

      <MenuDrawer
        isOpen={menuDrawerOpen}
        onClose={() => setMenuDrawerOpen(false)}
        rows={rows}
        menuGroups={menuGroups}
        selectedMenu={selectedMenu}
        selectedSubCategory={selectedSubCategory}
        onSelectFilter={handleSelectFilter}
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        isSettingsUnlocked={isSettingsUnlocked}
        onOpenProtectedSettings={openProtectedSettings}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
      />

      <PinLockModal
        isOpen={pinModalOpen}
        isOnline={isOnline}
        isCheckingOnline={settingsCheckingOnline}
        onlineError={settingsOnlineError}
        onClose={() => {
          settingsFetchSeqRef.current++;
          setPinModalOpen(false);
          setSettingsCheckingOnline(false);
          setSettingsOnlineError(null);
        }}
        onRetryOnlineCheck={() => void runLiveSettingsSecurityCheck()}
        onVerifyServerPin={handleVerifyServerPin}
        onRecoveryReset={handleRecoveryPinReset}
        onUnlock={(result, auth) => {
          setSessionAuth(auth ?? null);
          setUnlockedRole({ isMaster: true, label: result.label || 'প্রধান অ্যাডমিন' });
          setIsSettingsUnlocked(true);
          setPinModalOpen(false);
          setActiveTab('setup');
          try {
            window.history.pushState({ sgView: 'setup' }, '');
          } catch {
            // ignore
          }
          showToast(`সেটিংস আনলক হয়েছে (${result.label || 'প্রধান অ্যাডমিন'})`);
        }}
      />

      <SetupGuideModal
        isOpen={setupGuideOpen && isSettingsUnlocked && activeTab === 'setup'}
        onClose={() => setSetupGuideOpen(false)}
      />

      <EntryModal
        isOpen={entryModalOpen}
        editingRow={editingRow}
        existingMenus={menuGroups}
        existingCategories={categories}
        existingQualities={qualities}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingRow(null);
        }}
        onSave={handleSaveEntry}
      />
    </div>
  );
}
