import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, SearchX, WifiOff } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { EntryModal } from './components/EntryModal';
import { EstimateView } from './components/EstimateView';
import { Header } from './components/Header';
import { MenuDrawer } from './components/MenuDrawer';
import { PinLockModal } from './components/PinLockModal';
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
  SearchHistoryEntry,
  SheetConfig,
  SheetSchemaInfo,
} from './types/pricelist';
import {
  fetchGoogleSheetBundle,
  inferSheetSchemaFromRows,
  mutateAppsScriptRow,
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
  readAutoConnectConfigFromUrl,
} from './utils/storeConfig';

const CONFIG_KEY = 'sujan_pricelist_config_v1';
const DISCONNECTED_KEY = 'sujan_pricelist_disconnected_v1';
const ROWS_CACHE_KEY = 'sujan_pricelist_rows_v5';
const ESTIMATE_KEY = 'sujan_pricelist_estimate_v1';
const POPULAR_KEY = 'sujan_pricelist_popular_v1';
const PENDING_SYNC_KEY = 'sujan_pricelist_pending_sync_v1';

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbw2mshfknelM4G2n4lVvgSCgY2qCi3ev4Z9oHXCylXwOP6mP8aHh8pyfzpRFE9UZgbjVQ/exec';

interface PendingMutation {
  action: 'addPrice' | 'editPrice';
  row: PriceRow;
  originalRow?: PriceRow;
}

function loadPendingMutations(): PendingMutation[] {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingMutations(items: PendingMutation[]) {
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_SYNC_KEY);
    } else {
      localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(items));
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
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function hasLocalSavedConfig(): boolean {
  try {
    return Boolean(localStorage.getItem(CONFIG_KEY)) || isManuallyDisconnected();
  } catch {
    return false;
  }
}

function loadSavedRows(): PriceRow[] {
  try {
    const raw = localStorage.getItem(ROWS_CACHE_KEY);
    if (!raw) return DEFAULT_PRICE_ROWS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PRICE_ROWS;
  } catch {
    return DEFAULT_PRICE_ROWS;
  }
}

function loadSavedEstimate(): EstimateLine[] {
  try {
    const raw = localStorage.getItem(ESTIMATE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedPopular(): Record<string, SearchHistoryEntry> {
  try {
    const raw = localStorage.getItem(POPULAR_KEY);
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

export default function App() {
  const [config, setConfig] = useState<SheetConfig>(loadSavedConfig);
  const [rows, setRows] = useState<PriceRow[]>(loadSavedRows);
  const [sheetSchema, setSheetSchema] = useState<SheetSchemaInfo>(() =>
    inferSheetSchemaFromRows(loadSavedRows())
  );
  const [estimateLines, setEstimateLines] = useState<EstimateLine[]>(loadSavedEstimate);
  const [popularCounts, setPopularCounts] = useState<Record<string, SearchHistoryEntry>>(loadSavedPopular);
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
    () => loadPendingMutations().length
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
  const [unlockedRole, setUnlockedRole] = useState<{ isMaster: boolean; label: string }>({
    isMaster: false,
    label: '',
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);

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

  useEffect(() => {
    try {
      localStorage.setItem(ROWS_CACHE_KEY, JSON.stringify(rows));
    } catch {
      // ignore storage quota
    }
  }, [rows]);

  useEffect(() => {
    try {
      localStorage.setItem(ESTIMATE_KEY, JSON.stringify(estimateLines));
    } catch {
      // ignore
    }
  }, [estimateLines]);

  useEffect(() => {
    try {
      localStorage.setItem(POPULAR_KEY, JSON.stringify(popularCounts));
    } catch {
      // ignore
    }
  }, [popularCounts]);

  const flushPendingMutations = useCallback(async (targetConfig: SheetConfig) => {
    if (
      targetConfig.mode !== 'apps_script' ||
      !targetConfig.appsScriptUrl.trim() ||
      !navigator.onLine
    ) {
      return 0;
    }
    const queue = loadPendingMutations();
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
    savePendingMutations(remaining);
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
        const { rows: fetched, schema } = await fetchGoogleSheetBundle(targetConfig);
        setRows(fetched);
        setSheetSchema(schema);
        setLastError(null);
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

  // Automatic sync when device regains internet connection or user returns to app online
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (configRef.current.mode !== 'demo') {
        void syncLiveSheet(
          configRef.current,
          false,
          'অনলাইন হয়েছে — গুগল শিট থেকে অটো আপডেট হয়েছে'
        );
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      showToast('অফলাইন মোড — সংরক্ষিত সব ডাটা দেখা যাচ্ছে');
    };
    const handleFocusSync = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        configRef.current.mode !== 'demo'
      ) {
        void syncLiveSheet(configRef.current, true);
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
  }, [syncLiveSheet, showToast]);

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
        const merged: SheetConfig = { ...config, ...urlPatch };
        if (!active) return;
        setConfig(merged);
        try {
          localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        await syncLiveSheet(merged, false, 'লাইভ গুগল শিট স্বয়ংক্রিয়ভাবে সংযুক্ত হয়েছে');
        return;
      }

      if (!hasLocalSavedConfig()) {
        const publishedPatch = await fetchPublishedStoreConfig(DEFAULT_CONFIG);
        if (publishedPatch && active) {
          const merged: SheetConfig = { ...DEFAULT_CONFIG, ...publishedPatch };
          setConfig(merged);
          try {
            localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
          await syncLiveSheet(merged, true);
          return;
        }
      }

      if (config.mode !== 'demo') {
        await syncLiveSheet(config, true);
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

  const openProtectedSettings = () => {
    if (isSettingsUnlocked && activeTab === 'setup') {
      return;
    }
    setPinModalOpen(true);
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

    if (isAppsScript) {
      if (!navigator.onLine) {
        const queue = loadPendingMutations();
        queue.push({ action, row, originalRow });
        savePendingMutations(queue);
        setPendingSyncCount(queue.length);
        savedOffline = true;
      } else {
        try {
          await mutateAppsScriptRow(config.appsScriptUrl, action, row, originalRow);
        } catch (err) {
          if (!navigator.onLine) {
            const queue = loadPendingMutations();
            queue.push({ action, row, originalRow });
            savePendingMutations(queue);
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

  const handleSaveConfig = async (nextConfig: SheetConfig) => {
    setConfig(nextConfig);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextConfig));
      if (nextConfig.mode === 'demo' && !nextConfig.appsScriptUrl && !nextConfig.sheetUrl) {
        localStorage.setItem(DISCONNECTED_KEY, '1');
      } else {
        localStorage.removeItem(DISCONNECTED_KEY);
      }
    } catch {
      // ignore
    }
    await syncLiveSheet(nextConfig, false);
  };

  const handleResetToDemo = () => {
    const nextConfig: SheetConfig = { ...config, mode: 'demo' };
    setConfig(nextConfig);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(nextConfig));
      localStorage.setItem(DISCONNECTED_KEY, '1');
    } catch {
      // ignore
    }
    setRows(DEFAULT_PRICE_ROWS);
    setSelectedMenu('ALL');
    setSelectedSubCategory('ALL');
    setLastError(null);
    showToast('স্যাম্পল মূল্য তালিকা রিসেট হয়েছে');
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
      localStorage.setItem(DISCONNECTED_KEY, '1');
    } catch {
      // ignore
    }
    setLastError(null);
    showToast('গুগল শিট ও Apps Script কানেকশন ডিলিট করা হয়েছে');
  };

  return (
    <div className="min-h-screen bg-[#f4f7f6] dark:bg-[#1a1a1a] text-slate-900 dark:text-zinc-100 pb-24 transition-colors">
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
            lastSyncedText={lastSyncedText}
            rows={rows}
            sheetSchema={sheetSchema}
            unlockedLabel={unlockedRole.label || 'অ্যাডমিন'}
            isMasterAdmin={unlockedRole.isMaster}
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
        onClose={() => setPinModalOpen(false)}
        onUnlock={(result) => {
          setUnlockedRole({ isMaster: result.isMaster, label: result.label });
          setIsSettingsUnlocked(true);
          setPinModalOpen(false);
          setActiveTab('setup');
          try {
            window.history.pushState({ sgView: 'setup' }, '');
          } catch {
            // ignore
          }
          showToast(`সেটিংস আনলক হয়েছে (${result.label})`);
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
