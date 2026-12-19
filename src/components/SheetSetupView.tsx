import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Store,
  Trash2,
} from 'lucide-react';
import { APPS_SCRIPT_BACKEND_CODE, buildSampleCsv } from '../data/appsScriptTemplate';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  PriceRow,
  PwaBrandConfig,
  RemoteAppConfig,
  SheetConfig,
  SheetMode,
  SheetSchemaInfo,
  ShopProfile,
  StockStatus,
  ThemeConfig,
} from '../types/pricelist';
import { SettingsSessionAuth } from './PinLockModal';
import { PwaBrandPanel, ThemeCustomizerPanel, ThemeSaveResult } from './ThemeAndBrandPanels';
import type { LiveServerStatus } from '../App';
import {
  clearGitHubBridgeViaAppsScript,
  normalizeImageUrl,
  saveGitHubBridgeViaAppsScript,
  saveRemoteAppConfigDetailed,
} from '../utils/googleSheets';
import {
  buildCustomerShareUrl,
  buildPublishedStoreConfigPayload,
} from '../utils/storeConfig';
import {
  clearGitHubSyncSettings,
  GitHubSyncSettings,
  isGitHubSyncConfigured,
  loadGitHubSyncSettings,
  normalizeGitHubRepo,
  publishPwaBrandingToGitHub,
  publishStoreConfigToGitHub,
  saveGitHubSyncSettings,
} from '../utils/githubSync';
import {
  changeMasterPin,
  disableTwoStepVerification,
  getLiveAuthoritativePinAuth,
  isTwoStepEnabled,
  RemotePinAuth,
  resetMasterPinWithRecovery,
  setLiveAuthoritativePinAuth,
  setTwoStepVerification,
} from '../utils/pinAuth';
import {
  convertToBnDigit,
  convertToEnDigit,
  formatTaka,
  roundMoney,
  scoreRowMatch,
} from '../utils/searchEngine';

interface SheetSetupViewProps {
  config: SheetConfig;
  rowCount: number;
  lastError: string | null;
  isSyncing: boolean;
  isOnline: boolean;
  darkMode?: boolean;
  lastSyncedText: string;
  rows: PriceRow[];
  sheetSchema: SheetSchemaInfo;
  unlockedLabel: string;
  isMasterAdmin: boolean;
  isMainShop: boolean;
  activeShopId: string;
  shopProfiles: ShopProfile[];
  sessionAuth?: SettingsSessionAuth | null;
  onUpdateSessionAuth?: (auth: SettingsSessionAuth | null) => void;
  serverStatus?: LiveServerStatus;
  onUpdateServerStatus?: (status: LiveServerStatus) => void;
  onSwitchShop: (shopId: string) => Promise<void>;
  onSaveShopProfile: (profile: ShopProfile) => void;
  onDeleteShopProfile: (shopId: string) => void;
  onSaveConfig: (next: SheetConfig, skipSync?: boolean) => Promise<void>;
  onVerifySheet: () => Promise<boolean>;
  onDeleteConnection: () => void;
  onResetToDemo: () => void;
  onSaveRow: (row: PriceRow, isEdit: boolean, originalRow?: PriceRow) => Promise<void>;
  onEditRowModal: (row: PriceRow) => void;
  onLockSettings: () => void;
  onOpenSetupGuide: () => void;
  onNotify: (msg: string) => void;
}

interface RowDraftEdit {
  size: string;
  quality: string;
  dozenStr: string;
  pieceStr: string;
  fabricNote: string;
  imageUrl: string;
  stockStatus: StockStatus;
}

type OptionalFieldKey = 'size' | 'quality' | 'note' | 'image' | 'stock';

export const SheetSetupView: React.FC<SheetSetupViewProps> = ({
  config,
  rowCount,
  lastError,
  isSyncing,
  isOnline,
  darkMode = false,
  lastSyncedText,
  rows,
  sheetSchema,
  unlockedLabel,
  isMasterAdmin,
  isMainShop,
  activeShopId,
  shopProfiles,
  sessionAuth,
  onUpdateSessionAuth,
  serverStatus,
  onUpdateServerStatus,
  onSwitchShop,
  onSaveShopProfile,
  onDeleteShopProfile,
  onSaveConfig,
  onVerifySheet,
  onDeleteConnection,
  onResetToDemo,
  onSaveRow,
  onEditRowModal,
  onLockSettings,
  onOpenSetupGuide,
  onNotify,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showManualInstallHelp, setShowManualInstallHelp] = useState(false);
  const [draft, setDraft] = useState<SheetConfig>(config);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedCustomerLink, setCopiedCustomerLink] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);

  // Organized collapsible Settings panels (open on click / dropdown)
  const [openPriceEditor, setOpenPriceEditor] = useState(false);
  const [openAddProduct, setOpenAddProduct] = useState(false);
  const [openAppInfo, setOpenAppInfo] = useState(false);
  const [openSheetConnection, setOpenSheetConnection] = useState(false);

  // Sheet verification state for Edit & New Product panels
  const [isVerifyingSheet, setIsVerifyingSheet] = useState(false);
  const [verifiedAtLabel, setVerifiedAtLabel] = useState('');
  const verifiedOnceRef = useRef(false);

  const runSheetVerification = useCallback(async () => {
    if (config.mode === 'demo' || !isOnline) return;
    setIsVerifyingSheet(true);
    try {
      const ok = await onVerifySheet();
      if (ok) {
        const nowStr = new Date().toLocaleTimeString('bn-BD', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setVerifiedAtLabel(nowStr);
      }
    } finally {
      setIsVerifyingSheet(false);
    }
  }, [config.mode, isOnline, onVerifySheet]);

  // Auto-verify live sheet data the first time either product management section is opened
  useEffect(() => {
    if ((openPriceEditor || openAddProduct) && !verifiedOnceRef.current) {
      verifiedOnceRef.current = true;
      void runSheetVerification();
    }
  }, [openPriceEditor, openAddProduct, runSheetVerification]);

  // Sync draft when external config changes
  useEffect(() => {
    setDraft(config);
  }, [config]);

  // Inherit single-menu mapping for companies whose partial rows omit column A
  const companySingleMenuMap = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    for (const r of rows) {
      const comp = r.category.trim();
      const m = r.menuGroup.trim();
      if (!comp || !m) continue;
      let s = sets.get(comp);
      if (!s) {
        s = new Set<string>();
        sets.set(comp, s);
      }
      s.add(m);
    }
    const out = new Map<string, string>();
    for (const [comp, s] of sets.entries()) {
      if (s.size === 1) out.set(comp, Array.from(s)[0]);
    }
    return out;
  }, [rows]);

  const resolveRowMenu = useCallback(
    (r: PriceRow) =>
      r.menuGroup.trim() || companySingleMenuMap.get(r.category.trim()) || '',
    [companySingleMenuMap]
  );

  // Existing autocomplete lists based on live sheet/app data
  const existingMenus = useMemo(
    () => Array.from(new Set(rows.map((r) => resolveRowMenu(r)).filter(Boolean))),
    [rows, resolveRowMenu]
  );
  const existingCategories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category.trim()).filter(Boolean))),
    [rows]
  );
  const existingQualities = useMemo(
    () => Array.from(new Set(rows.map((r) => r.quality.trim()).filter(Boolean))),
    [rows]
  );

  // ── SECTION 1: Verified Section-wise Product & Price Revision ──
  const [priceSearch, setPriceSearch] = useState('');
  const [priceMenuFilter, setPriceMenuFilter] = useState('ALL');
  const [expandedCompanies, setExpandedCompanies] = useState<Record<string, boolean>>({});
  const [selectedSubByCompany, setSelectedSubByCompany] = useState<Record<string, string>>({});
  const [expandedRowExtras, setExpandedRowExtras] = useState<Record<string, boolean>>({});
  const [rowDrafts, setRowDrafts] = useState<Record<string, RowDraftEdit>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  // Group rows strictly by Menu -> Company -> Subtitle in Google Sheet serial order
  const groupedCompanies = useMemo(() => {
    const q = priceSearch.trim();
    const companyMap = new Map<
      string,
      {
        key: string;
        menuGroup: string;
        company: string;
        subtitlesMap: Map<
          string,
          {
            subtitle: string;
            label: string;
            rows: PriceRow[];
          }
        >;
        totalRows: number;
      }
    >();

    for (const row of rows) {
      const rowMenu = resolveRowMenu(row);
      if (priceMenuFilter !== 'ALL' && rowMenu !== priceMenuFilter) continue;
      if (q && scoreRowMatch(row, q) <= 0) continue;

      const company = row.category.trim() || 'সাধারণ আইটেম';
      const compKey = `${rowMenu}::${company}`;
      let compEntry = companyMap.get(compKey);
      if (!compEntry) {
        compEntry = {
          key: compKey,
          menuGroup: rowMenu,
          company,
          subtitlesMap: new Map(),
          totalRows: 0,
        };
        companyMap.set(compKey, compEntry);
      }

      const rawSub = row.itemName.trim();
      const subtitle = rawSub && rawSub !== company ? rawSub : '';
      const subLabel = subtitle || 'মূল তালিকা';

      let subEntry = compEntry.subtitlesMap.get(subtitle);
      if (!subEntry) {
        subEntry = {
          subtitle,
          label: subLabel,
          rows: [],
        };
        compEntry.subtitlesMap.set(subtitle, subEntry);
      }

      subEntry.rows.push(row);
      compEntry.totalRows += 1;
    }

    return Array.from(companyMap.values()).map((comp) => ({
      key: comp.key,
      menuGroup: comp.menuGroup,
      company: comp.company,
      totalRows: comp.totalRows,
      subtitles: Array.from(comp.subtitlesMap.values()),
    }));
  }, [rows, priceMenuFilter, priceSearch, resolveRowMenu]);

  const totalMatchedEditRows = useMemo(
    () => groupedCompanies.reduce((sum, g) => sum + g.totalRows, 0),
    [groupedCompanies]
  );

  const buildInitialRowDraft = (row: PriceRow): RowDraftEdit => ({
    size: row.size,
    quality: row.quality,
    dozenStr: String(row.dozenPrice),
    pieceStr: String(row.piecePrice),
    fabricNote: row.fabricNote,
    imageUrl: row.imageUrl || '',
    stockStatus: row.stockStatus,
  });

  const getRowDraft = (row: PriceRow): RowDraftEdit =>
    rowDrafts[row.id] || buildInitialRowDraft(row);

  const isRowDraftDirty = (row: PriceRow, d: RowDraftEdit): boolean => {
    if (!rowDrafts[row.id]) return false;
    return (
      convertToEnDigit(d.size).trim() !== row.size.trim() ||
      d.quality.trim() !== row.quality.trim() ||
      roundMoney(d.dozenStr) !== row.dozenPrice ||
      roundMoney(d.pieceStr) !== row.piecePrice ||
      d.fabricNote.trim() !== row.fabricNote.trim() ||
      d.imageUrl.trim() !== (row.imageUrl || '').trim() ||
      d.stockStatus !== row.stockStatus
    );
  };

  const updateRowDraftField = (
    row: PriceRow,
    field: keyof RowDraftEdit,
    value: string
  ) => {
    const curr = getRowDraft(row);
    if (field === 'dozenStr') {
      const clean = convertToEnDigit(value).replace(/[^\d.]/g, '');
      const num = roundMoney(clean);
      const nextPiece = num > 0 ? String(Math.round((num / 12) * 100) / 100) : curr.pieceStr;
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, dozenStr: clean, pieceStr: nextPiece },
      }));
    } else if (field === 'pieceStr') {
      const clean = convertToEnDigit(value).replace(/[^\d.]/g, '');
      const num = roundMoney(clean);
      const nextDozen = num > 0 ? String(Math.round(num * 12 * 100) / 100) : curr.dozenStr;
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, pieceStr: clean, dozenStr: nextDozen },
      }));
    } else if (field === 'stockStatus') {
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, stockStatus: value as StockStatus },
      }));
    } else {
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, [field]: value },
      }));
    }
  };

  const discardRowDraft = (rowId: string) => {
    setRowDrafts((prev) => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  };

  const handleSaveInlineRow = async (row: PriceRow) => {
    const d = getRowDraft(row);
    const dozenPrice = roundMoney(d.dozenStr);
    const piecePrice = roundMoney(d.pieceStr);
    if (dozenPrice <= 0 && piecePrice <= 0) {
      onNotify('ডজন বা পিস দাম অবশ্যই ০-এর বেশি হতে হবে');
      return;
    }

    setSavingRowId(row.id);
    try {
      const updated: PriceRow = {
        ...row,
        size: convertToEnDigit(d.size).trim(),
        quality: d.quality.trim(),
        dozenPrice: dozenPrice > 0 ? dozenPrice : Math.round(piecePrice * 12 * 100) / 100,
        piecePrice: piecePrice > 0 ? piecePrice : Math.round((dozenPrice / 12) * 100) / 100,
        fabricNote: d.fabricNote.trim(),
        imageUrl: normalizeImageUrl(d.imageUrl),
        stockStatus: d.stockStatus,
        updatedAt: 'এইমাত্র',
      };
      await onSaveRow(updated, true, row);
      discardRowDraft(row.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'গুগল শিটে সেভ করা যায়নি');
    } finally {
      setSavingRowId(null);
    }
  };

  // ── SECTION 2: Sheet-Section-Aware Add New Product ──
  const CUSTOM_NEW_SENTINEL = '__CUSTOM_NEW__';
  const NO_SUB_SENTINEL = '__NO_SUB__';

  const [newMenuChoice, setNewMenuChoice] = useState<string>(() => existingMenus[0] || '');
  const [newCustomMenu, setNewCustomMenu] = useState('');
  const [newCompanyChoice, setNewCompanyChoice] = useState<string>('');
  const [newCustomCompany, setNewCustomCompany] = useState('');
  const [newSubChoice, setNewSubChoice] = useState<string>('');
  const [newCustomSub, setNewCustomSub] = useState('');

  const [newSize, setNewSize] = useState('');
  const [newDozenStr, setNewDozenStr] = useState('');
  const [newPieceStr, setNewPieceStr] = useState('');
  const [newQuality, setNewQuality] = useState('');
  const [newStock, setNewStock] = useState<StockStatus>('available');
  const [newNote, setNewNote] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [fieldOverrides, setFieldOverrides] = useState<Partial<Record<OptionalFieldKey, boolean>>>({});
  const [addingNew, setAddingNew] = useState(false);

  const effectiveNewMenu =
    newMenuChoice === CUSTOM_NEW_SENTINEL ? newCustomMenu.trim() : newMenuChoice.trim();

  // Companies matching selected Menu
  const companiesForSelectedMenu = useMemo(() => {
    const scoped = effectiveNewMenu
      ? rows.filter((r) => resolveRowMenu(r) === effectiveNewMenu)
      : rows;
    const list = Array.from(new Set(scoped.map((r) => r.category.trim()).filter(Boolean)));
    return list.length > 0 ? list : existingCategories;
  }, [rows, effectiveNewMenu, resolveRowMenu, existingCategories]);

  // Initialize / keep valid company choice when menu changes
  useEffect(() => {
    if (
      newCompanyChoice !== CUSTOM_NEW_SENTINEL &&
      (!newCompanyChoice || !companiesForSelectedMenu.includes(newCompanyChoice))
    ) {
      setNewCompanyChoice(companiesForSelectedMenu[0] || CUSTOM_NEW_SENTINEL);
    }
  }, [companiesForSelectedMenu, newCompanyChoice]);

  const effectiveNewCompany =
    newCompanyChoice === CUSTOM_NEW_SENTINEL
      ? newCustomCompany.trim()
      : newCompanyChoice.trim();

  // Subtitles matching selected (Menu, Company)
  const subtitlesForSelectedCompany = useMemo(() => {
    if (!effectiveNewCompany) return { list: [] as string[], hasBlankSub: false };
    const matched = rows.filter((r) => {
      if (r.category.trim() !== effectiveNewCompany) return false;
      if (effectiveNewMenu && resolveRowMenu(r) !== effectiveNewMenu) return false;
      return true;
    });
    const set = new Set<string>();
    let hasBlankSub = false;
    for (const r of matched) {
      const s = r.itemName.trim();
      if (!s || s === effectiveNewCompany) {
        hasBlankSub = true;
      } else {
        set.add(s);
      }
    }
    return { list: Array.from(set), hasBlankSub };
  }, [rows, effectiveNewMenu, effectiveNewCompany, resolveRowMenu]);

  // Auto-select valid subtitle when company changes
  useEffect(() => {
    if (newCompanyChoice === CUSTOM_NEW_SENTINEL) {
      if (newSubChoice === '' && !subtitlesForSelectedCompany.hasBlankSub) {
        setNewSubChoice(CUSTOM_NEW_SENTINEL);
      }
      return;
    }
    const { list, hasBlankSub } = subtitlesForSelectedCompany;
    if (
      newSubChoice === CUSTOM_NEW_SENTINEL ||
      (newSubChoice === NO_SUB_SENTINEL && hasBlankSub) ||
      (newSubChoice && list.includes(newSubChoice))
    ) {
      return;
    }
    if (list.length > 0) {
      setNewSubChoice(list[0]);
    } else if (hasBlankSub) {
      setNewSubChoice(NO_SUB_SENTINEL);
    } else {
      setNewSubChoice(CUSTOM_NEW_SENTINEL);
    }
  }, [newCompanyChoice, subtitlesForSelectedCompany, newSubChoice]);

  const effectiveNewSub =
    newSubChoice === CUSTOM_NEW_SENTINEL
      ? newCustomSub.trim()
      : newSubChoice === NO_SUB_SENTINEL
        ? ''
        : newSubChoice.trim();

  // Existing rows in this exact section (or same company as template if new subtitle)
  const matchedSectionRows = useMemo(() => {
    if (!effectiveNewCompany) return [];
    const exactSection = rows.filter((r) => {
      if (r.category.trim() !== effectiveNewCompany) return false;
      if (effectiveNewMenu && resolveRowMenu(r) !== effectiveNewMenu) return false;
      const rSub = r.itemName.trim();
      return (rSub === effectiveNewCompany ? '' : rSub) === effectiveNewSub;
    });
    if (exactSection.length > 0) return exactSection;

    return rows.filter((r) => {
      if (r.category.trim() !== effectiveNewCompany) return false;
      if (effectiveNewMenu && resolveRowMenu(r) !== effectiveNewMenu) return false;
      return true;
    });
  }, [rows, effectiveNewMenu, effectiveNewCompany, effectiveNewSub, resolveRowMenu]);

  // Exact rows in this exact Menu+Company+Subtitle (for duplicate check & preview)
  const exactSectionRows = useMemo(() => {
    if (!effectiveNewCompany) return [];
    return rows.filter((r) => {
      if (r.category.trim() !== effectiveNewCompany) return false;
      if (effectiveNewMenu && resolveRowMenu(r) !== effectiveNewMenu) return false;
      const rSub = r.itemName.trim();
      return (rSub === effectiveNewCompany ? '' : rSub) === effectiveNewSub;
    });
  }, [rows, effectiveNewMenu, effectiveNewCompany, effectiveNewSub, resolveRowMenu]);

  // Detect active fields dynamically from the selected Sheet section & Sheet schema
  const sectionDefaultFields = useMemo<Record<OptionalFieldKey, boolean>>(() => {
    if (matchedSectionRows.length > 0) {
      return {
        size: matchedSectionRows.some((r) => Boolean(r.size.trim())),
        quality: matchedSectionRows.some((r) => Boolean(r.quality.trim())),
        note: matchedSectionRows.some((r) => Boolean(r.fabricNote.trim())),
        image: matchedSectionRows.some((r) => Boolean((r.imageUrl || '').trim())),
        stock: matchedSectionRows.some((r) => r.stockStatus !== 'available'),
      };
    }
    return {
      size: sheetSchema.hasSize,
      quality: sheetSchema.hasQuality,
      note: sheetSchema.hasNote,
      image: sheetSchema.hasImage,
      stock: sheetSchema.hasStock,
    };
  }, [matchedSectionRows, sheetSchema]);

  // Reset manual field overrides whenever the chosen section changes
  useEffect(() => {
    setFieldOverrides({});
  }, [effectiveNewMenu, effectiveNewCompany, effectiveNewSub]);

  const isNewFieldOpen = (k: OptionalFieldKey) =>
    fieldOverrides[k] !== undefined ? Boolean(fieldOverrides[k]) : sectionDefaultFields[k];

  const toggleNewField = (k: OptionalFieldKey) => {
    setFieldOverrides((prev) => ({
      ...prev,
      [k]: !isNewFieldOpen(k),
    }));
  };

  const duplicateInSection = useMemo(() => {
    if (!effectiveNewCompany) return null;
    const normSize = convertToEnDigit(newSize).trim().toLowerCase();
    const normQual = newQuality.trim().toLowerCase();
    return (
      exactSectionRows.find(
        (r) =>
          r.size.trim().toLowerCase() === normSize &&
          r.quality.trim().toLowerCase() === normQual
      ) || null
    );
  }, [exactSectionRows, effectiveNewCompany, newSize, newQuality]);

  const handleNewDozenChange = (val: string) => {
    const clean = convertToEnDigit(val).replace(/[^\d.]/g, '');
    setNewDozenStr(clean);
    const num = roundMoney(clean);
    if (num > 0) {
      setNewPieceStr(String(Math.round((num / 12) * 100) / 100));
    }
  };

  const handleNewPieceChange = (val: string) => {
    const clean = convertToEnDigit(val).replace(/[^\d.]/g, '');
    setNewPieceStr(clean);
    const num = roundMoney(clean);
    if (num > 0) {
      setNewDozenStr(String(Math.round(num * 12 * 100) / 100));
    }
  };

  const handleAddNewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCat = effectiveNewCompany;
    const trimmedSub = effectiveNewSub;
    const trimmedSize = isNewFieldOpen('size') ? convertToEnDigit(newSize).trim() : '';
    const dozenPrice = roundMoney(newDozenStr);
    const piecePrice = roundMoney(newPieceStr);

    if (!trimmedCat) {
      onNotify('কোম্পানি / প্রোডাক্টের নাম লিখুন বা নির্বাচন করুন');
      return;
    }
    if (dozenPrice <= 0 && piecePrice <= 0) {
      onNotify('ডজন বা পিস দাম লিখুন');
      return;
    }
    if (duplicateInSection) {
      onNotify(
        'এই সেকশনে একই সাইজ ইতোমধ্যে আছে — দাম বদলাতে উপরের সংশোধন সেকশন ব্যবহার করুন'
      );
      return;
    }

    setAddingNew(true);
    try {
      const row: PriceRow = {
        id: `PRC-${Date.now().toString(36).toUpperCase()}`,
        menuGroup: effectiveNewMenu,
        category: trimmedCat,
        itemName: trimmedSub,
        quality: isNewFieldOpen('quality') ? newQuality.trim() : '',
        size: trimmedSize,
        dozenPrice: dozenPrice > 0 ? dozenPrice : Math.round(piecePrice * 12 * 100) / 100,
        piecePrice: piecePrice > 0 ? piecePrice : Math.round((dozenPrice / 12) * 100) / 100,
        fabricNote: isNewFieldOpen('note') ? newNote.trim() : '',
        imageUrl: isNewFieldOpen('image') ? normalizeImageUrl(newImageUrl) : '',
        stockStatus: isNewFieldOpen('stock') ? newStock : 'available',
        updatedAt: 'এইমাত্র',
      };
      await onSaveRow(row, false);
      setNewSize('');
      setNewDozenStr('');
      setNewPieceStr('');
      setNewQuality('');
      setNewNote('');
      setNewImageUrl('');
      setNewStock('available');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'গুগল শিটে সেভ করা যায়নি');
    } finally {
      setAddingNew(false);
    }
  };

  // ── SECTION 3: Single Master Admin PIN & Recovery Reset ──
  const [currAdminPin, setCurrAdminPin] = useState('');
  const [nextAdminPin, setNextAdminPin] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [recoveryNewPinInput, setRecoveryNewPinInput] = useState('');
  const [recoveryFeedback, setRecoveryFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [ghSettings, setGhSettings] = useState<GitHubSyncSettings>(() => loadGitHubSyncSettings());

  // Auto-fill Repo field from live server status so the user never has to re-type it on every device
  useEffect(() => {
    const serverRepo = serverStatus?.githubRepo?.trim();
    if (!serverRepo) return;
    setGhSettings((prev) => (prev.repo ? prev : { ...prev, repo: serverRepo }));
  }, [serverStatus?.githubRepo]);
  const [ghSyncing, setGhSyncing] = useState(false);
  const [ghStatusMsg, setGhStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pinFeedback, setPinFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const pushGlobalSecurityAndConfig = async (
    targetConfig: SheetConfig,
    opts?: {
      currentPin?: string;
      currentTwoStepCode?: string;
      recoveryCode?: string;
      newPlainPin?: string;
      pinAuth?: RemotePinAuth;
      includeTheme?: boolean;
      includeBrand?: boolean;
      includeAppsScriptUrl?: boolean;
      targetAppsScriptUrl?: string;
      commitMessage?: string;
    }
  ): Promise<{
    appsScriptSynced: boolean;
    githubSynced: boolean;
    savedRemoteConfig?: RemoteAppConfig | null;
    notes: string[];
  }> => {
    const notes: string[] = [];
    let appsScriptSynced = false;
    let githubSynced = false;
    let savedRemoteConfig: RemoteAppConfig | null = null;

    const effectivePin = opts?.currentPin ?? sessionAuth?.pin ?? '';
    const effectiveTwoStep = opts?.currentTwoStepCode ?? sessionAuth?.twoStepCode;
    const prevLivePinAuth = getLiveAuthoritativePinAuth();
    const bridgeUrl = (opts?.targetAppsScriptUrl ?? targetConfig.appsScriptUrl).trim();

    if (
      isMainShop &&
      isOnline &&
      bridgeUrl &&
      (targetConfig.mode === 'apps_script' || Boolean(opts?.targetAppsScriptUrl)) &&
      (effectivePin || opts?.recoveryCode)
    ) {
      try {
        const lightweightBrand: PwaBrandConfig | null | undefined = opts?.includeBrand
          ? targetConfig.pwaBrand?.appName?.trim() ||
            targetConfig.pwaBrand?.shortName?.trim() ||
            targetConfig.pwaBrand?.iconBg
            ? {
                ...(targetConfig.pwaBrand.appName?.trim()
                  ? { appName: targetConfig.pwaBrand.appName.trim().slice(0, 80) }
                  : {}),
                ...(targetConfig.pwaBrand.shortName?.trim()
                  ? { shortName: targetConfig.pwaBrand.shortName.trim().slice(0, 14) }
                  : {}),
                ...(targetConfig.pwaBrand.iconBg
                  ? { iconBg: targetConfig.pwaBrand.iconBg }
                  : {}),
              }
            : null
          : undefined;

        const payload: RemoteAppConfig = {
          shopName: targetConfig.shopName.trim(),
          shopOwner: targetConfig.shopOwner.trim(),
          shopAddress: targetConfig.shopAddress.trim(),
          autoRefreshSeconds: targetConfig.autoRefreshSeconds,
          updatedAt: Date.now(),
          ...(opts?.includeAppsScriptUrl && targetConfig.appsScriptUrl.trim()
            ? { appsScriptUrl: targetConfig.appsScriptUrl.trim() }
            : {}),
          ...(opts?.pinAuth ? { pinAuth: opts.pinAuth } : {}),
          ...(opts?.includeTheme ? { theme: targetConfig.theme ?? null } : {}),
          ...(opts?.includeBrand ? { pwaBrand: lightweightBrand } : {}),
        };

        const detailed = await saveRemoteAppConfigDetailed(
          bridgeUrl,
          effectivePin,
          payload,
          effectiveTwoStep,
          opts?.recoveryCode,
          opts?.newPlainPin,
          opts?.commitMessage || `Update ${targetConfig.shopName} config`
        );
        savedRemoteConfig = detailed.appConfig;
        appsScriptSynced = true;

        if (savedRemoteConfig) {
          onUpdateServerStatus?.({
            reachable: true,
            scriptVersion: savedRemoteConfig.scriptVersion || 4,
            githubAutoSync: Boolean(savedRemoteConfig.githubAutoSync),
            githubRepo: savedRemoteConfig.githubRepo || '',
          });
        }

        if (detailed.githubSync?.ok) {
          githubSynced = true;
        } else if (detailed.githubSync && !detailed.githubSync.skipped && detailed.githubSync.message) {
          notes.push(detailed.githubSync.message);
        }
      } catch (err) {
        notes.push(err instanceof Error ? err.message : 'Apps Script-এ সিঙ্ক হয়নি');
      }
    }

    // Fallback: if server-side GitHub Auto-Sync isn't configured yet, push from browser token if present
    if (!githubSynced && isMainShop && isOnline && isGitHubSyncConfigured(ghSettings)) {
      try {
        if (opts?.pinAuth) {
          setLiveAuthoritativePinAuth(savedRemoteConfig?.pinAuth ?? opts.pinAuth);
        }
        await publishStoreConfigToGitHub(
          ghSettings,
          targetConfig,
          opts?.commitMessage || 'Update live store-config.json'
        );
        githubSynced = true;
      } catch (err) {
        if (opts?.pinAuth && !appsScriptSynced) {
          setLiveAuthoritativePinAuth(prevLivePinAuth);
        }
        notes.push(err instanceof Error ? err.message : 'GitHub-এ সেভ হয়নি');
      }
    }

    if (opts?.pinAuth && (appsScriptSynced || githubSynced)) {
      setLiveAuthoritativePinAuth(savedRemoteConfig?.pinAuth ?? opts.pinAuth);
    }

    return { appsScriptSynced, githubSynced, savedRemoteConfig, notes };
  };

  const handleRecoveryResetInSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      const msg = 'পিন রিসেট শুধুমাত্র অনলাইনে করা যাবে — ইন্টারনেট চালু করুন।';
      setRecoveryFeedback({ ok: false, text: msg });
      onNotify(msg);
      return;
    }
    const recCode = recoveryCodeInput.trim();
    const plainNewPin = recoveryNewPinInput.trim();
    const res = resetMasterPinWithRecovery(recCode, plainNewPin);
    if (!res.ok || !res.pinAuth) {
      setRecoveryFeedback({ ok: false, text: res.message });
      onNotify(res.message);
      return;
    }

    const syncRes = await pushGlobalSecurityAndConfig(draft, {
      recoveryCode: recCode,
      newPlainPin: plainNewPin,
      pinAuth: res.pinAuth,
      commitMessage: 'Reset Master PIN hash via recovery code',
    });

    if (syncRes.githubSynced || syncRes.appsScriptSynced) {
      setRecoveryCodeInput('');
      setRecoveryNewPinInput('');
      onUpdateSessionAuth?.({ pin: plainNewPin });
    }

    if (syncRes.githubSynced && syncRes.appsScriptSynced) {
      const msg = 'রিকভারিতে নতুন পিন Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে (সবার ফোনে সাথে সাথে কার্যকর)।';
      setRecoveryFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.appsScriptSynced) {
      const msg = 'রিকভারিতে নতুন পিন Google Sheet-এ রিয়েল-টাইম আপডেট হয়েছে (সব ফোনে পুরোনো পিন বন্ধ হয়ে গেছে)।';
      setRecoveryFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.githubSynced) {
      const msg = 'রিকভারিতে নতুন পিন GitHub-এর মূল ফাইলে আপডেট হয়েছে (৩০–৬০ সেকেন্ডে সবার ফোনে চালু হবে)।';
      setRecoveryFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.notes.length > 0) {
      const msg = `⚠️ সার্ভারে পিন রিসেট হয়নি: ${syncRes.notes[0]}`;
      setRecoveryFeedback({ ok: false, text: msg });
      onNotify(msg);
    } else {
      const msg = '⚠️ সব ফোনে রিয়েল-টাইম আপডেট করতে নতুন Apps Script (v5) কোডটি Google Sheet-এ Deploy করুন।';
      setRecoveryFeedback({ ok: false, text: msg });
      onNotify(msg);
    }
  };

  const handleSaveGitHubSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRepo = normalizeGitHubRepo(ghSettings.repo || serverStatus?.githubRepo || '');
    const cleanBranch = ghSettings.branch.trim() || 'main';
    const cleanToken = ghSettings.token.trim();
    const next: GitHubSyncSettings = {
      repo: cleanedRepo,
      branch: cleanBranch,
      token: cleanToken,
    };
    setGhSettings(next);

    if (!/^[^/\s]+\/[^/\s]+$/.test(cleanedRepo)) {
      setGhStatusMsg({
        ok: false,
        text: 'সঠিক GitHub Repo লিখুন (যেমন: meghnaphotostat/Price-List-App)।',
      });
      return;
    }

    if (cleanToken.length < 10) {
      setGhStatusMsg({
        ok: false,
        text: 'GitHub Personal Access Token দিন (Contents: Read and write অনুমতিসহ)।',
      });
      return;
    }

    const activeScriptUrl =
      draft.mode === 'apps_script' &&
      draft.appsScriptUrl.trim() &&
      !/\/dev(?:\/|$|\?)/i.test(draft.appsScriptUrl.trim())
        ? draft.appsScriptUrl.trim()
        : config.mode === 'apps_script'
          ? config.appsScriptUrl.trim()
          : '';

    // Primary path: store privately inside Apps Script v5 PropertiesService so ANY device updates GitHub automatically!
    if (isMainShop && isOnline && activeScriptUrl && sessionAuth?.pin) {
      setGhSyncing(true);
      setGhStatusMsg(null);
      try {
        const res = await saveGitHubBridgeViaAppsScript(
          activeScriptUrl,
          sessionAuth.pin,
          cleanedRepo,
          cleanBranch,
          cleanToken,
          sessionAuth.twoStepCode
        );
        if (res.appConfig) {
          onUpdateServerStatus?.({
            reachable: true,
            scriptVersion: res.appConfig.scriptVersion || 5,
            githubAutoSync: Boolean(res.appConfig.githubAutoSync),
            githubRepo: res.appConfig.githubRepo || cleanedRepo,
          });
        }
        if (res.githubSync?.ok) {
          // Clear plaintext token from browser localStorage now that the server holds it securely for ALL devices
          clearGitHubSyncSettings();
          setGhSettings({ repo: cleanedRepo, branch: cleanBranch, token: '' });
          const msg = `✅ সফল! সব ডিভাইসের জন্য চালু হয়েছে (${cleanedRepo})। এখন আর কোনো ফোনে বারবার Token বসাতে হবে না — যেকোনো ফোন থেকে কিছু বদলালেই মূল GitHub ওয়েবসাইট অটো আপডেট হবে।`;
          setGhStatusMsg({ ok: true, text: msg });
          onNotify('সব ডিভাইসের জন্য GitHub Auto-Sync চালু হয়েছে!');
          return;
        }
        const msg =
          res.githubSync?.message ||
          'GitHub-এ পুশ হয়নি — Token-এ Contents: Read and write অনুমতি চালু আছে কিনা দেখুন।';
        setGhStatusMsg({ ok: false, text: msg });
        onNotify(msg);
        return;
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Apps Script-এ সেভ হয়নি';
        const is403 = /403|401|Contents|অনুমতি/i.test(rawMsg);
        if (is403) {
          setGhStatusMsg({
            ok: false,
            text: 'GitHub Token-এ লেখার অনুমতি (Contents: Read and write) নেই! নিচের বাটনে চাপ দিয়ে Token-এ "Contents = Read and write" চালু করে আবার সেভ করুন।',
          });
          onNotify('GitHub Token-এ Read and write অনুমতি দিন');
          return;
        }
        // Fallback: save locally only if server endpoint is unreachable / older than v5
        saveGitHubSyncSettings(next);
        setGhStatusMsg({
          ok: false,
          text: `সার্ভারে সেভ করা যায়নি (${rawMsg})। নিশ্চিত করুন Google Sheet-এ Apps Script v5 ও /exec লিংক চালু আছে।`,
        });
        onNotify(rawMsg);
        return;
      } finally {
        setGhSyncing(false);
      }
    }

    // Offline or non-Apps-Script fallback
    saveGitHubSyncSettings(next);
    setGhStatusMsg({
      ok: true,
      text: 'GitHub কানেকশন এই ব্রাউজারে সেভ হয়েছে। সব ডিভাইসে অটো চালু করতে ইন্টারনেট ও Apps Script v5 চালু রাখুন।',
    });
    onNotify('GitHub সেটিংস সংরক্ষিত হয়েছে');
  };

  const handlePushNowToGitHub = async () => {
    setGhSyncing(true);
    setGhStatusMsg(null);
    try {
      // If server-side Auto-Sync is active, ANY device can push directly via Apps Script v5 without storing the token!
      if (isMainShop && isOnline && serverStatus?.githubAutoSync && sessionAuth?.pin) {
        const syncRes = await pushGlobalSecurityAndConfig(draft, {
          includeAppsScriptUrl: true,
          commitMessage: `Sync ${draft.shopName} settings & security from app`,
        });
        if (syncRes.githubSynced) {
          const msg =
            '✅ সফল! সার্ভার থেকে সরাসরি GitHub-এ আপডেট হয়েছে। ৩০–৬০ সেকেন্ডে সব ফোন ও পিসিতে নতুন তথ্য চলে যাবে।';
          setGhStatusMsg({ ok: true, text: msg });
          onNotify('GitHub-এ রিয়েল-টাইম আপডেট সফল হয়েছে!');
          return;
        }
        const failMsg =
          syncRes.notes[0] ||
          'সার্ভার থেকে GitHub-এ আপডেট হয়নি — Token-এ Contents: Read and write অনুমতি চেক করুন।';
        setGhStatusMsg({ ok: false, text: failMsg });
        onNotify(failMsg);
        return;
      }

      if (!isGitHubSyncConfigured(ghSettings)) {
        const msg = 'আগে GitHub Repo ও Token বসিয়ে "চালু ও সেভ করুন" চাপুন।';
        setGhStatusMsg({ ok: false, text: msg });
        onNotify(msg);
        return;
      }

      await onSaveConfig(draft);
      const { updatedFiles } = await publishStoreConfigToGitHub(
        ghSettings,
        draft,
        `Update ${draft.shopName} config & security hashes`
      );
      setGhStatusMsg({
        ok: true,
        text: `✅ সফল! ${updatedFiles.join(' ও ')} GitHub-এ আপডেট হয়েছে। ৩০–৬০ সেকেন্ডে সবার মোবাইলে নতুন তথ্য ও পিন কার্যকর হবে।`,
      });
      onNotify('GitHub-এ রিয়েল-টাইম আপডেট সফল হয়েছে');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub-এ আপডেট করা যায়নি';
      setGhStatusMsg({ ok: false, text: msg });
      onNotify(msg);
    } finally {
      setGhSyncing(false);
    }
  };

  const handleChangeMasterPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      const msg = 'পিন পরিবর্তন শুধুমাত্র অনলাইনে করা যাবে — ইন্টারনেট চালু করুন।';
      setPinFeedback({ ok: false, text: msg });
      onNotify(msg);
      return;
    }
    const oldPin = currAdminPin;
    const plainNewPin = nextAdminPin.trim();
    const res = changeMasterPin(oldPin, plainNewPin);
    if (!res.ok || !res.pinAuth) {
      setPinFeedback({ ok: false, text: res.message });
      onNotify(res.message);
      return;
    }

    const syncRes = await pushGlobalSecurityAndConfig(draft, {
      currentPin: oldPin,
      newPlainPin: plainNewPin,
      pinAuth: res.pinAuth,
      commitMessage: 'Update Master PIN hash in store-config.json',
    });

    if (syncRes.githubSynced || syncRes.appsScriptSynced) {
      setCurrAdminPin('');
      setNextAdminPin('');
      onUpdateSessionAuth?.({
        pin: plainNewPin,
        ...(sessionAuth?.twoStepCode ? { twoStepCode: sessionAuth.twoStepCode } : {}),
      });
    }

    if (syncRes.githubSynced && syncRes.appsScriptSynced) {
      const msg = 'নতুন পিন Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে (পুরোনো ফোনে পুরোনো পিন বন্ধ হয়ে গেছে)।';
      setPinFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.appsScriptSynced) {
      const msg = 'নতুন পিন Google Sheet-এ রিয়েল-টাইম আপডেট হয়েছে (সব ফোনে পুরোনো পিন সাথে সাথে বন্ধ হবে)।';
      setPinFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.githubSynced) {
      const msg = 'নতুন পিন সরাসরি GitHub-এর মূল ফাইলে আপডেট হয়েছে (৩০–৬০ সেকেন্ডে সবার ফোনে চালু হবে)।';
      setPinFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else if (syncRes.notes.length > 0) {
      const msg = `⚠️ সার্ভারে পিন আপডেট হয়নি: ${syncRes.notes[0]}`;
      setPinFeedback({ ok: false, text: msg });
      onNotify(msg);
    } else {
      const msg = '⚠️ সব ফোনে রিয়েল-টাইম আপডেট করতে নতুন Apps Script (v5) কোডটি Google Sheet-এ আপডেট করুন।';
      setPinFeedback({ ok: false, text: msg });
      onNotify(msg);
    }
  };

  // Two-Step Verification (2nd layer PIN) state
  const [twoStepOn, setTwoStepOn] = useState<boolean>(() => isTwoStepEnabled());
  const [twoStepMasterPin, setTwoStepMasterPin] = useState('');
  const [twoStepNewCode, setTwoStepNewCode] = useState('');
  const [twoStepCurrCode, setTwoStepCurrCode] = useState('');

  const handleEnableOrUpdateTwoStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify('টু-স্টেপ পরিবর্তন শুধুমাত্র অনলাইনে করা যাবে — ইন্টারনেট চালু করুন।');
      return;
    }
    const oldPin = twoStepMasterPin;
    const oldTwoStep = twoStepCurrCode || sessionAuth?.twoStepCode || '';
    const newTwoStep = twoStepNewCode.trim();
    const res = setTwoStepVerification(oldPin, newTwoStep);
    if (!res.ok || !res.pinAuth) {
      onNotify(res.message);
      return;
    }

    const syncRes = await pushGlobalSecurityAndConfig(draft, {
      currentPin: oldPin,
      currentTwoStepCode: oldTwoStep,
      pinAuth: res.pinAuth,
      commitMessage: 'Update 2-step verification hash in store-config.json',
    });

    if (syncRes.githubSynced || syncRes.appsScriptSynced) {
      setTwoStepOn(true);
      setTwoStepMasterPin('');
      setTwoStepNewCode('');
      onUpdateSessionAuth?.({ pin: oldPin, twoStepCode: newTwoStep });
      onNotify(
        `টু-স্টেপ চালু ও ${[
          syncRes.appsScriptSynced ? 'Google Sheet' : '',
          syncRes.githubSynced ? 'GitHub' : '',
        ]
          .filter(Boolean)
          .join(' + ')}-এ আপডেট হয়েছে`
      );
    } else if (syncRes.notes.length > 0) {
      onNotify(`⚠️ সার্ভারে সিঙ্ক হয়নি: ${syncRes.notes[0]}`);
    } else {
      onNotify('⚠️ সব ফোনে টু-স্টেপ আপডেট করতে নতুন Apps Script (v5) Deploy করুন বা GitHub কানেক্ট করুন');
    }
  };

  const handleDisableTwoStep = async () => {
    if (!isOnline) {
      onNotify('টু-স্টেপ বন্ধ শুধুমাত্র অনলাইনে করা যাবে — ইন্টারনেট চালু করুন।');
      return;
    }
    const oldPin = twoStepMasterPin;
    const oldTwoStep = twoStepCurrCode;
    const res = disableTwoStepVerification(oldPin, oldTwoStep);
    if (!res.ok || !res.pinAuth) {
      onNotify(res.message);
      return;
    }

    const syncRes = await pushGlobalSecurityAndConfig(draft, {
      currentPin: oldPin,
      currentTwoStepCode: oldTwoStep,
      pinAuth: res.pinAuth,
      commitMessage: 'Disable 2-step verification in store-config.json',
    });

    if (syncRes.githubSynced || syncRes.appsScriptSynced) {
      setTwoStepOn(false);
      setTwoStepMasterPin('');
      setTwoStepCurrCode('');
      onUpdateSessionAuth?.({ pin: oldPin });
      onNotify('টু-স্টেপ বন্ধ ও রিয়েল-টাইম আপডেট হয়েছে');
    } else if (syncRes.notes.length > 0) {
      onNotify(`⚠️ সার্ভারে টু-স্টেপ বন্ধ হয়নি: ${syncRes.notes[0]}`);
    } else {
      onNotify('⚠️ সব ফোনে টু-স্টেপ বন্ধ করতে নতুন Apps Script (v5) Deploy করুন বা GitHub কানেক্ট করুন');
    }
  };

  // Single-PIN global mode: multi-shop creation removed per owner preference.

  const handleModeChange = (mode: SheetMode) => {
    setDraft((prev) => ({ ...prev, mode }));
  };

  const handleSaveConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sourceChanged =
      draft.mode !== config.mode ||
      draft.appsScriptUrl.trim() !== config.appsScriptUrl.trim() ||
      draft.sheetUrl.trim() !== config.sheetUrl.trim() ||
      draft.sheetTabName.trim() !== config.sheetTabName.trim();

    if (
      draft.mode === 'apps_script' &&
      /\/dev(?:\/|$|\?)/i.test(draft.appsScriptUrl.trim())
    ) {
      onNotify(
        'এটি প্রাইভেট /dev টেস্ট লিংক — সব ডিভাইসে কাজ করবে না! Deploy → Web App থেকে /exec লিংকটি বসান।'
      );
      return;
    }

    if (sourceChanged) {
      // First push the NEW Apps Script URL through the current active bridge (v5 -> GitHub docs/store-config.json)
      if (isMainShop && isOnline && draft.mode === 'apps_script' && draft.appsScriptUrl.trim()) {
        const pushViaUrl =
          config.mode === 'apps_script' && config.appsScriptUrl.trim()
            ? config.appsScriptUrl.trim()
            : draft.appsScriptUrl.trim();
        const syncRes = await pushGlobalSecurityAndConfig(draft, {
          targetAppsScriptUrl: pushViaUrl,
          includeAppsScriptUrl: true,
          commitMessage: `Switch Apps Script URL for ${draft.shopName}`,
        });
        const serverTs = syncRes.savedRemoteConfig?.updatedAt || Date.now();
        await onSaveConfig({ ...draft, configUpdatedAt: serverTs }, false);
        if (syncRes.githubSynced) {
          onNotify(`নতুন Apps Script লিংক Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে`);
        } else if (syncRes.appsScriptSynced) {
          onNotify(`নতুন Apps Script লিংক Google Sheet-এ আপডেট হয়েছে`);
        } else if (syncRes.notes.length > 0) {
          onNotify(syncRes.notes[0]);
        }
        return;
      }

      await onSaveConfig({ ...draft, configUpdatedAt: Date.now() }, false);
      if (isMainShop && isOnline && isGitHubSyncConfigured(ghSettings)) {
        const syncRes = await pushGlobalSecurityAndConfig(draft, {
          commitMessage: `Update ${draft.shopName} store-config.json`,
        });
        if (syncRes.githubSynced) {
          onNotify(`${draft.shopName} — Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে`);
        } else if (syncRes.notes.length > 0) {
          onNotify(syncRes.notes[0]);
        }
      }
      return;
    }

    if (!isMainShop || !isOnline) {
      await onSaveConfig({ ...draft, configUpdatedAt: Date.now() }, false);
      return;
    }

    const syncRes = await pushGlobalSecurityAndConfig(draft, {
      commitMessage: `Update ${draft.shopName} store-config.json`,
    });
    const serverTs = syncRes.savedRemoteConfig?.updatedAt || Date.now();
    await onSaveConfig({ ...draft, configUpdatedAt: serverTs }, true);

    if (syncRes.appsScriptSynced && syncRes.githubSynced) {
      onNotify(`${draft.shopName} — Google Sheet ও GitHub-এ রিয়েল-টাইম আপডেট হয়েছে`);
    } else if (syncRes.appsScriptSynced) {
      onNotify(`${draft.shopName} — Google Sheet-এ রিয়েল-টাইম আপডেট হয়েছে (সব ফোনে বদলে যাবে)`);
    } else if (syncRes.githubSynced) {
      onNotify(`${draft.shopName} — GitHub-এ রিয়েল-টাইম আপডেট হয়েছে`);
    } else if (syncRes.notes.length > 0) {
      onNotify(`⚠️ সার্ভারে সেভ হয়নি: ${syncRes.notes[0]}`);
    } else {
      onNotify(`${draft.shopName} এই ডিভাইসে সেভ হয়েছে`);
    }
  };

  const handleDownloadSampleCsv = () => {
    const csv = buildSampleCsv();
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Sujan_Garments_PriceList_Template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentCsv = () => {
    const headers = [
      'menu',
      'item_name',
      'category',
      'size',
      'dozen_price',
      'piece_price',
      'quality',
      'note',
      'image',
      'stock',
      'id',
      'updated_at',
    ];
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const body = rows.map((r) =>
      [
        r.menuGroup,
        r.category,
        r.itemName,
        r.size,
        r.dozenPrice,
        r.piecePrice,
        r.quality,
        r.fabricNote,
        r.imageUrl || '',
        r.stockStatus,
        r.id,
        r.updatedAt,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...body].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Sujan_Garments_Live_Prices.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_BACKEND_CODE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <section className="space-y-5">
      {/* Top Security & Auto-Lock Status Bar */}
      <div className="animate-fade-up bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/70 rounded-2xl p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
              সেটিংস আনলক আছে ({unlockedLabel}) · অনলাইন-অনলি সিকিউর মোড
            </div>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
              কোনো ক্যাশ পিন ব্যবহার হয় না · বের হলে বা নেট গেলে অটো লক হবে (মূল্য তালিকা ও ছবি অফলাইনে চালু থাকে)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOpenAppInfo(true);
              setTimeout(() => {
                const el = document.getElementById('pin-change-section');
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  el.classList.add('ring-2', 'ring-rose-500');
                  setTimeout(() => el.classList.remove('ring-2', 'ring-rose-500'), 2000);
                }
              }, 150);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white active:scale-95 text-xs font-bold transition-all shadow-2xs"
          >
            <KeyRound className="w-3.5 h-3.5" />
            পিন পরিবর্তন করুন
          </button>
          <button
            type="button"
            onClick={onLockSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:bg-rose-50 dark:hover:bg-zinc-700 active:scale-95 text-xs font-bold transition-all shadow-2xs"
          >
            <Lock className="w-3.5 h-3.5 text-rose-600" />
            লক ও বের হন
          </button>
        </div>
      </div>

      {/* Live Server & GitHub Auto-Sync Diagnostics Card */}
      {isMainShop && config.mode === 'apps_script' && (
        <div
          className={`animate-fade-up rounded-2xl border p-3.5 sm:px-5 space-y-2.5 ${
            serverStatus && serverStatus.scriptVersion > 0 && serverStatus.scriptVersion < 5
              ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800'
              : serverStatus && serverStatus.scriptVersion >= 5 && serverStatus.githubAutoSync
                ? 'bg-sky-50/70 dark:bg-sky-950/25 border-sky-200 dark:border-sky-900/70'
                : 'bg-white dark:bg-[#262626] border-slate-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Database className="w-4 h-4 text-rose-600 shrink-0" />
              <span>লাইভ সার্ভার ও GitHub অটো-সিঙ্ক স্ট্যাটাস</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span
                className={`px-2 py-0.5 rounded-md ${
                  serverStatus && serverStatus.scriptVersion >= 5
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : serverStatus && serverStatus.scriptVersion >= 2
                      ? 'bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                      : serverStatus && serverStatus.scriptVersion === 1
                        ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                        : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                }`}
              >
                {serverStatus && serverStatus.scriptVersion >= 5
                  ? `Apps Script: চালু (v${serverStatus.scriptVersion})`
                  : serverStatus && serverStatus.scriptVersion >= 2
                    ? `Apps Script: পুরোনো (v${serverStatus.scriptVersion})`
                    : serverStatus && serverStatus.scriptVersion === 1
                      ? 'Apps Script: পুরোনো (v1)'
                      : 'Apps Script: যাচাই হচ্ছে...'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md ${
                  serverStatus?.githubAutoSync
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : isGitHubSyncConfigured(ghSettings)
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                }`}
              >
                {serverStatus?.githubAutoSync
                  ? `GitHub: সব ডিভাইসে চালু (${serverStatus.githubRepo || 'Connected'})`
                  : isGitHubSyncConfigured(ghSettings)
                    ? 'GitHub: শুধু এই ব্রাউজারে যুক্ত'
                    : 'GitHub Auto-Sync: যুক্ত নয়'}
              </span>
            </div>
          </div>

          {serverStatus &&
            serverStatus.reachable &&
            serverStatus.scriptVersion > 0 &&
            serverStatus.scriptVersion < 5 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              <span>
                <strong>⚠️ আপনার Google Sheet-এ এখনো পুরোনো স্ক্রিপ্ট চলছে।</strong> যেকোনো ফোন/পিসি থেকে পিন, রঙ, নাম ও Apps Script লিংক রিয়েল-টাইমে মূল GitHub ফাইল ও সব ডিভাইসে আপডেট করতে নতুন <strong>Apps Script v5</strong> পেস্ট করে <strong>setupSheet → Manage deployments → Edit → New version → Deploy</strong> করুন।
              </span>
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-700 text-white text-[11px] font-bold shrink-0 hover:opacity-90"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedScript ? 'v5 কপি হয়েছে' : 'Apps Script v5 কপি করুন'}
              </button>
            </div>
          )}

          {serverStatus && serverStatus.scriptVersion >= 5 && !serverStatus.githubAutoSync && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-zinc-300 leading-relaxed">
              <span>
                Apps Script v5 চালু আছে! এখন <strong>একবার</strong> আপনার GitHub Repo ও Token যুক্ত করলে যেকোনো ডিভাইস থেকে পিন, রঙ বা নাম বদলালেই GitHub-এর মূল ফাইল অটো আপডেট হবে।
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpenAppInfo(true);
                  setTimeout(() => {
                    const el = document.getElementById('github-sync-section');
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                  }, 150);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold shrink-0"
              >
                <Code2 className="w-3.5 h-3.5" />
                GitHub যুক্ত করুন
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Secondary Shop Notice */}
      {!isMainShop && (
        <div className="animate-fade-up bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/70 rounded-2xl p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 truncate">
              আলাদা দোকান মোড চালু: {config.shopName}
            </div>
            <p className="text-[11px] text-amber-800/85 dark:text-amber-300/90">
              এই দোকানের প্রোডাক্ট, দর হিসাব ও গুগল শিট মূল অ্যাপ থেকে সম্পূর্ণ আলাদা সংরক্ষিত থাকে।
            </p>
          </div>
          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => void onSwitchShop('main')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors shrink-0"
            >
              <Store className="w-3.5 h-3.5" />
              মূল দোকানে ফিরুন
            </button>
          )}
        </div>
      )}

      {/* Quick App Install (PWA) & New User Setup Guide Card */}
      <div className="animate-fade-up bg-white dark:bg-[#262626] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Smartphone className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                অ্যাপ ইনস্টল ও নতুন ইউজার গাইড
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                মোবাইল বা কম্পিউটারে সরাসরি অ্যাপ ইনস্টল করুন এবং সম্পূর্ণ সেটআপ নিয়ম দেখুন
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInstalled ? (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                <Check className="w-4 h-4" />
                অ্যাপ ইনস্টল করা আছে
              </span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  if (isInstallable) {
                    const accepted = await install();
                    if (accepted) {
                      onNotify('অ্যাপ ইনস্টল শুরু হয়েছে');
                    }
                  } else {
                    setShowManualInstallHelp((prev) => !prev);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold transition-colors shadow-xs"
              >
                <Download className="w-4 h-4" />
                অ্যাপ ইনস্টল করুন
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSetupGuide}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs sm:text-sm font-bold transition-opacity"
            >
              <BookOpen className="w-4 h-4" />
              নতুন ইউজার সেটআপ গাইড
            </button>
          </div>
        </div>

        {showManualInstallHelp && !isInstalled && (
          <div className="animate-fade-up p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-700 text-xs text-slate-700 dark:text-zinc-200 leading-relaxed space-y-2.5">
            {isIOS ? (
              <p>
                <strong>iPhone / iPad-এ ইনস্টল:</strong> নিচের <strong>Safari</strong> ব্রাউজারের{' '}
                <strong>Share</strong> বাটনে চাপ দিয়ে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
              </p>
            ) : (
              <div className="space-y-1">
                <p>
                  <strong>মোবাইল / পিসিতে সরাসরি ইনস্টল করতে:</strong>
                </p>
                <p>
                  • <strong>Android Chrome / Edge:</strong> উপরের ডান কোণার <strong>⋮ (মেনু)</strong> → <strong>Install app / Add to Home screen</strong> চাপুন।
                </p>
                <p>
                  • <strong>PC (Chrome / Edge):</strong> এড্রেস বারের ডান পাশের <strong>ইনস্টল আইকন (⊕ / 💻)</strong>-এ ক্লিক করুন।
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  * আপনি যদি WhatsApp/Facebook/Messenger-এর ভেতর থেকে খুলে থাকেন, তবে নিচে থেকে লিংক কপি করে <strong>Google Chrome / Edge</strong>-এ খুলুন — তখন সরাসরি ইনস্টল পপ-আপ আসবে।
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  onNotify('অ্যাপ লিংক কপি হয়েছে — Chrome/Safari-তে খুলে ইনস্টল করুন');
                } catch {
                  onNotify('লিংক কপি করা যায়নি');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-700 text-white text-[11px] font-bold hover:opacity-90"
            >
              <Copy className="w-3.5 h-3.5" />
              Chrome/Browser-এ খুলতে লিংক কপি করুন
            </button>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 1. TOP SECTION: Verified Section-wise Price & Data Revision   */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
        <button
          type="button"
          aria-expanded={openPriceEditor}
          onClick={() => setOpenPriceEditor((v) => !v)}
          className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                প্রোডাক্ট দাম ও ডাটা পরিবর্তন
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                শিট যাচাই করে সেকশন ও সাবটাইটেল অনুযায়ী যেকোনো ডাটা সরাসরি বদলান
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
            <span>{openPriceEditor ? 'বন্ধ করুন' : 'খুলুন'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                openPriceEditor ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {openPriceEditor && (
          <div className="animate-fade-up px-3.5 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-3.5">
            {/* Live Google Sheet Verification Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-700/80">
              <div className="flex items-center gap-2 min-w-0">
                {isVerifyingSheet || isSyncing ? (
                  <RefreshCw className="w-4 h-4 text-rose-600 animate-spin shrink-0" />
                ) : config.mode === 'apps_script' && isOnline && !lastError ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 dark:text-zinc-100 truncate">
                    {isVerifyingSheet || isSyncing
                      ? 'গুগল শিট থেকে ডাটা যাচাই হচ্ছে...'
                      : !isOnline
                        ? 'অফলাইন — সংরক্ষিত ডাটা দেখাচ্ছে (অনলাইনে সিঙ্ক হবে)'
                        : config.mode === 'apps_script'
                          ? `শিট যাচাইকৃত · ${convertToBnDigit(groupedCompanies.length)} সেকশন · ${convertToBnDigit(rowCount)} আইটেম`
                          : config.mode === 'sheet_csv'
                            ? 'CSV রিড-অনলি মোড (শিটে সরাসরি লিখতে Apps Script চালু করুন)'
                            : 'লোকাল / স্যাম্পল মোড'}
                  </div>
                  {(verifiedAtLabel || lastSyncedText) && config.mode !== 'demo' && (
                    <div className="text-[10px] text-slate-500 dark:text-zinc-400">
                      সর্বশেষ যাচাই: {verifiedAtLabel || lastSyncedText}
                    </div>
                  )}
                </div>
              </div>

              {config.mode !== 'demo' && (
                <button
                  type="button"
                  disabled={!isOnline || isVerifyingSheet || isSyncing}
                  onClick={() => void runSheetVerification()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:border-rose-400 disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${isVerifyingSheet ? 'animate-spin' : ''}`}
                  />
                  পুনরায় যাচাই
                </button>
              )}
            </div>

            {lastError && (
              <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {lastError}
              </div>
            )}

            {/* Menu Filter Chips */}
            {existingMenus.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPriceMenuFilter('ALL')}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                    priceMenuFilter === 'ALL'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  সব মেনু ({convertToBnDigit(rows.length)})
                </button>
                {existingMenus.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPriceMenuFilter(m)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                      priceMenuFilter === m
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            {/* Search within verified sections */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={priceSearch}
                onChange={(e) => setPriceSearch(e.target.value)}
                placeholder="কোম্পানি, সাবটাইটেল বা সাইজ খুঁজুন (যেমন: মারজান, RN, 24)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>

            {/* Structured Section / Subtitle Accordions (Never Jumbled) */}
            {groupedCompanies.length === 0 ? (
              <p className="text-center text-xs text-slate-500 dark:text-zinc-400 py-6">
                এই ফিল্টারে কোনো সেকশন বা প্রোডাক্ট পাওয়া যায়নি
              </p>
            ) : (
              <div className="space-y-2.5">
                {groupedCompanies.map((comp) => {
                  const hasSearch = Boolean(priceSearch.trim());
                  const isOpen =
                    hasSearch ||
                    groupedCompanies.length === 1 ||
                    Boolean(expandedCompanies[comp.key]);

                  const dirtyCount = comp.subtitles.reduce(
                    (acc, sub) =>
                      acc +
                      sub.rows.filter((r) => isRowDraftDirty(r, getRowDraft(r))).length,
                    0
                  );

                  const activeSubFilter =
                    selectedSubByCompany[comp.key] !== undefined
                      ? selectedSubByCompany[comp.key]
                      : comp.subtitles.length > 1
                        ? comp.subtitles[0].subtitle
                        : '__ALL__';

                  const visibleSubtitles =
                    hasSearch || activeSubFilter === '__ALL__'
                      ? comp.subtitles
                      : comp.subtitles.filter((s) => s.subtitle === activeSubFilter);

                  return (
                    <div
                      key={comp.key}
                      className="rounded-xl border border-slate-200 dark:border-zinc-700/80 bg-slate-50/50 dark:bg-zinc-900/40 overflow-hidden"
                    >
                      {/* Company / Section Header */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCompanies((prev) => ({
                            ...prev,
                            [comp.key]: !isOpen,
                          }))
                        }
                        className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left bg-white dark:bg-zinc-900/80 hover:bg-slate-50 dark:hover:bg-zinc-800/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {comp.menuGroup && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                {comp.menuGroup}
                              </span>
                            )}
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                              {comp.company}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                              ({convertToBnDigit(comp.totalRows)} টি)
                            </span>
                            {dirtyCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-[10px] font-bold">
                                {convertToBnDigit(dirtyCount)} টি পরিবর্তিত
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                            সাবটাইটেল: {comp.subtitles.map((s) => s.label).join(' · ')}
                          </p>
                        </div>

                        <ChevronDown
                          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-rose-600' : ''
                          }`}
                        />
                      </button>

                      {/* Expanded Subtitles & Inline Rows */}
                      {isOpen && (
                        <div className="p-2.5 sm:p-3.5 border-t border-slate-200/80 dark:border-zinc-800 space-y-3">
                          {/* Subtitle Tabs when company has > 1 subtitle */}
                          {!hasSearch && comp.subtitles.length > 1 && (
                            <div className="flex flex-wrap gap-1.5 pb-1">
                              {comp.subtitles.map((sub) => (
                                <button
                                  key={sub.subtitle || '__NONE__'}
                                  type="button"
                                  onClick={() =>
                                    setSelectedSubByCompany((prev) => ({
                                      ...prev,
                                      [comp.key]: sub.subtitle,
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                    activeSubFilter === sub.subtitle
                                      ? 'bg-slate-900 dark:bg-rose-600 text-white'
                                      : 'bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                                  }`}
                                >
                                  {sub.label} ({convertToBnDigit(sub.rows.length)})
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedSubByCompany((prev) => ({
                                    ...prev,
                                    [comp.key]: '__ALL__',
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  activeSubFilter === '__ALL__'
                                    ? 'bg-slate-900 dark:bg-rose-600 text-white'
                                    : 'bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                                }`}
                              >
                                সব দেখুন
                              </button>
                            </div>
                          )}

                          {/* Subtitle Blocks */}
                          {visibleSubtitles.map((sub) => {
                            const sectionUsesSize = sub.rows.some((r) => Boolean(r.size.trim()));
                            const sectionUsesQuality = sub.rows.some((r) => Boolean(r.quality.trim()));
                            const sectionUsesNote = sub.rows.some((r) => Boolean(r.fabricNote.trim()));
                            const sectionUsesImage = sub.rows.some((r) =>
                              Boolean((r.imageUrl || '').trim())
                            );

                            return (
                              <div
                                key={sub.subtitle || '__MAIN__'}
                                className="space-y-2"
                              >
                                <div className="flex items-center justify-between px-1">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-400">
                                    <FolderOpen className="w-3.5 h-3.5" />
                                    {sub.label} ({convertToBnDigit(sub.rows.length)} টি)
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  {sub.rows.map((row) => {
                                    const d = getRowDraft(row);
                                    const isDirty = isRowDraftDirty(row, d);
                                    const isRowSaving = savingRowId === row.id;
                                    const showMoreFields = Boolean(expandedRowExtras[row.id]);

                                    const showSizeInput =
                                      showMoreFields || sectionUsesSize || Boolean(d.size.trim());
                                    const showQualityInput =
                                      showMoreFields || sectionUsesQuality || Boolean(d.quality.trim());
                                    const showNoteInput =
                                      showMoreFields || sectionUsesNote || Boolean(d.fabricNote.trim());
                                    const showImageInput =
                                      showMoreFields || sectionUsesImage || Boolean(d.imageUrl.trim());

                                    return (
                                      <div
                                        key={row.id}
                                        className={`p-3 rounded-xl border transition-colors space-y-2.5 ${
                                          isDirty
                                            ? 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-300 dark:border-rose-700'
                                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700/80'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            {row.size ? (
                                              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-xs font-bold text-slate-800 dark:text-zinc-100">
                                                সাইজ: {row.size}
                                              </span>
                                            ) : (
                                              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                                                {comp.company}
                                                {sub.subtitle ? ` · ${sub.subtitle}` : ''}
                                              </span>
                                            )}
                                            {row.quality && (
                                              <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                                {row.quality}
                                              </span>
                                            )}
                                            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                                              ৳{formatTaka(row.dozenPrice)} / ৳{formatTaka(row.piecePrice)}
                                            </span>
                                          </div>

                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedRowExtras((prev) => ({
                                                  ...prev,
                                                  [row.id]: !showMoreFields,
                                                }))
                                              }
                                              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[10px] font-bold text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
                                            >
                                              {showMoreFields ? 'কম ফিল্ড' : '+ সব ফিল্ড'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => onEditRowModal(row)}
                                              className="px-2 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[10px] font-bold text-slate-700 dark:text-zinc-200 hover:border-rose-400"
                                            >
                                              পুরো এডিট
                                            </button>
                                          </div>
                                        </div>

                                        {/* Primary Editable Fields */}
                                        <div className="grid grid-cols-12 gap-2 items-end tabular-nums">
                                          {showSizeInput && (
                                            <div className="col-span-6 sm:col-span-3">
                                              <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                                সাইজ
                                              </label>
                                              <input
                                                type="text"
                                                value={d.size}
                                                onChange={(e) =>
                                                  updateRowDraftField(row, 'size', e.target.value)
                                                }
                                                placeholder="যেমন: 24/26"
                                                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs font-bold text-slate-900 dark:text-white"
                                              />
                                            </div>
                                          )}

                                          <div
                                            className={
                                              showSizeInput
                                                ? 'col-span-6 sm:col-span-3'
                                                : 'col-span-5 sm:col-span-4'
                                            }
                                          >
                                            <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                              ডজন দাম (৳)
                                            </label>
                                            <input
                                              type="text"
                                              inputMode="decimal"
                                              value={d.dozenStr}
                                              onChange={(e) =>
                                                updateRowDraftField(row, 'dozenStr', e.target.value)
                                              }
                                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400"
                                            />
                                          </div>

                                          <div
                                            className={
                                              showSizeInput
                                                ? 'col-span-6 sm:col-span-3'
                                                : 'col-span-4 sm:col-span-4'
                                            }
                                          >
                                            <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                              পিস দাম (৳)
                                            </label>
                                            <input
                                              type="text"
                                              inputMode="decimal"
                                              value={d.pieceStr}
                                              onChange={(e) =>
                                                updateRowDraftField(row, 'pieceStr', e.target.value)
                                              }
                                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-bold text-slate-900 dark:text-white"
                                            />
                                          </div>

                                          <div
                                            className={
                                              showSizeInput
                                                ? 'col-span-6 sm:col-span-3'
                                                : 'col-span-3 sm:col-span-4'
                                            }
                                          >
                                            <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                              স্টক
                                            </label>
                                            <select
                                              value={d.stockStatus}
                                              onChange={(e) =>
                                                updateRowDraftField(row, 'stockStatus', e.target.value)
                                              }
                                              className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[11px] font-semibold text-slate-800 dark:text-white"
                                            >
                                              <option value="available">আছে</option>
                                              <option value="low">কম</option>
                                              <option value="out">শেষ</option>
                                            </select>
                                          </div>
                                        </div>

                                        {/* Section-active Optional Fields (Quality / Note / Image) */}
                                        {(showQualityInput || showNoteInput || showImageInput) && (
                                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                            {showQualityInput && (
                                              <div>
                                                <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                                  কোয়ালিটি
                                                </label>
                                                <input
                                                  type="text"
                                                  list="setup-quality-list"
                                                  value={d.quality}
                                                  onChange={(e) =>
                                                    updateRowDraftField(row, 'quality', e.target.value)
                                                  }
                                                  placeholder="যেমন: ১নং"
                                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                                                />
                                              </div>
                                            )}

                                            {showNoteInput && (
                                              <div>
                                                <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                                  বিবরণ / কাপড়
                                                </label>
                                                <input
                                                  type="text"
                                                  value={d.fabricNote}
                                                  onChange={(e) =>
                                                    updateRowDraftField(
                                                      row,
                                                      'fabricNote',
                                                      e.target.value
                                                    )
                                                  }
                                                  placeholder="যেমন: ১০০% সুতি"
                                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                                                />
                                              </div>
                                            )}

                                            {showImageInput && (
                                              <div>
                                                <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                                                  ছবি লিংক (Drive / URL)
                                                </label>
                                                <input
                                                  type="url"
                                                  value={d.imageUrl}
                                                  onChange={(e) =>
                                                    updateRowDraftField(row, 'imageUrl', e.target.value)
                                                  }
                                                  placeholder="https://drive.google.com/..."
                                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                                                />
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        {/* Direct Save & Cancel Bar when modified */}
                                        {isDirty && (
                                          <div className="flex items-center justify-end gap-2 pt-1">
                                            <button
                                              type="button"
                                              disabled={isRowSaving}
                                              onClick={() => discardRowDraft(row.id)}
                                              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-xs font-bold text-slate-700 dark:text-zinc-300"
                                            >
                                              বাতিল
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isRowSaving}
                                              onClick={() => void handleSaveInlineRow(row)}
                                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs disabled:opacity-60"
                                            >
                                              <Save className="w-3.5 h-3.5" />
                                              {isRowSaving
                                                ? 'শিটে সেভ হচ্ছে...'
                                                : config.mode === 'apps_script'
                                                  ? 'শিটে সরাসরি সেভ করুন'
                                                  : 'সেভ করুন'}
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {totalMatchedEditRows > 0 && (
              <p className="text-[11px] text-center text-slate-500 dark:text-zinc-400">
                মোট {convertToBnDigit(groupedCompanies.length)} টি কোম্পানি ·{' '}
                {convertToBnDigit(totalMatchedEditRows)} টি আইটেম সেকশন অনুযায়ী সাজানো
              </p>
            )}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 2. SEPARATE SECTION: Dynamic Add New Product                */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
        <button
          type="button"
          aria-expanded={openAddProduct}
          onClick={() => setOpenAddProduct((v) => !v)}
          className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
              <PlusCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                নতুন প্রোডাক্ট যোগ করুন
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                শিটের সেকশন অনুযায়ী ফিল্ড খুলে সরাসরি গুগল শিটে নতুন আইটেম যোগ করুন
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
            <span>{openAddProduct ? 'বন্ধ করুন' : 'খুলুন'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                openAddProduct ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {openAddProduct && (
          <form
            onSubmit={handleAddNewSubmit}
            className="animate-fade-up px-3.5 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4"
          >
            {config.mode === 'sheet_csv' && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-[11px] sm:text-xs text-amber-800 dark:text-amber-200">
                বর্তমানে CSV রিড-অনলি মোড চলছে — সরাসরি গুগল শিটে সেভ করতে নিচের <strong>Apps Script URL</strong> সংযুক্ত রাখুন।
              </div>
            )}

            {/* Step 1: Cascading Section Picker grounded in verified Sheet sections */}
            <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-700/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                  ১. শিটের সেকশন ও সাবটাইটেল বেছে নিন
                </span>
                {config.mode !== 'demo' && (
                  <button
                    type="button"
                    disabled={!isOnline || isVerifyingSheet}
                    onClick={() => void runSheetVerification()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isVerifyingSheet ? 'animate-spin' : ''}`}
                    />
                    শিট রিফ্রেশ
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* 1A: Menu */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    মেনু (menu)
                  </label>
                  <select
                    value={newMenuChoice}
                    onChange={(e) => setNewMenuChoice(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="">ফাঁকা / মেনু ছাড়া</option>
                    {existingMenus.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value={CUSTOM_NEW_SENTINEL}>+ নতুন মেনু লিখুন</option>
                  </select>
                  {newMenuChoice === CUSTOM_NEW_SENTINEL && (
                    <input
                      type="text"
                      value={newCustomMenu}
                      onChange={(e) => setNewCustomMenu(e.target.value)}
                      placeholder="নতুন মেনুর নাম (যেমন: পাঞ্জাবী)"
                      className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                    />
                  )}
                </div>

                {/* 1B: Company */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    কোম্পানি / প্রোডাক্ট (item_name) *
                  </label>
                  <select
                    value={newCompanyChoice}
                    onChange={(e) => setNewCompanyChoice(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    {companiesForSelectedMenu.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value={CUSTOM_NEW_SENTINEL}>+ নতুন কোম্পানি লিখুন</option>
                  </select>
                  {newCompanyChoice === CUSTOM_NEW_SENTINEL && (
                    <input
                      type="text"
                      value={newCustomCompany}
                      onChange={(e) => setNewCustomCompany(e.target.value)}
                      placeholder="নতুন কোম্পানির নাম"
                      required
                      className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                    />
                  )}
                </div>

                {/* 1C: Subtitle / Sub-category */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    সাবটাইটেল / সাব-ক্যাটাগরি (category)
                  </label>
                  <select
                    value={newSubChoice}
                    onChange={(e) => setNewSubChoice(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    {subtitlesForSelectedCompany.list.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                    <option value={NO_SUB_SENTINEL}>সাবটাইটেল ছাড়া (ফাঁকা)</option>
                    <option value={CUSTOM_NEW_SENTINEL}>+ নতুন সাবটাইটেল লিখুন</option>
                  </select>
                  {newSubChoice === CUSTOM_NEW_SENTINEL && (
                    <input
                      type="text"
                      value={newCustomSub}
                      onChange={(e) => setNewCustomSub(e.target.value)}
                      placeholder="যেমন: RN, RNS, হাফ প্যান্ট"
                      className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                    />
                  )}
                </div>
              </div>

              {/* Preview of existing rows inside selected section */}
              {exactSectionRows.length > 0 && (
                <div className="pt-1 border-t border-slate-200/80 dark:border-zinc-700/70">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                    এই সেকশনে শিটে ইতোমধ্যে {convertToBnDigit(exactSectionRows.length)} টি আইটেম আছে:{' '}
                    <span className="font-normal text-slate-500 dark:text-zinc-400">
                      {exactSectionRows
                        .slice(0, 6)
                        .map((r) => `${r.size || 'আইটেম'} (৳${formatTaka(r.dozenPrice)})`)
                        .join(' · ')}
                      {exactSectionRows.length > 6 ? ' ...' : ''}
                    </span>
                  </p>
                </div>
              )}
            </div>

            {/* Step 2: Dynamic Section Fields Bar */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-zinc-200">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-rose-600" />
                  ২. সেকশন অনুযায়ী সক্রিয় ফিল্ড:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['size', 'সাইজ'],
                      ['quality', 'কোয়ালিটি'],
                      ['note', 'বিবরণ'],
                      ['image', 'ছবি'],
                      ['stock', 'স্টক'],
                    ] as Array<[OptionalFieldKey, string]>
                  ).map(([key, label]) => {
                    const active = isNewFieldOpen(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleNewField(key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          active
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Fields Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {isNewFieldOpen('size') && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      সাইজ (size)
                    </label>
                    <input
                      type="text"
                      value={newSize}
                      onChange={(e) => setNewSize(e.target.value)}
                      placeholder="যেমন: 24/26, ML (না থাকলে ফাঁকা)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    ডজন দাম (৳) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={newDozenStr}
                    onChange={(e) => handleNewDozenChange(e.target.value)}
                    placeholder="যেমন: 1020"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    পিস দাম (৳) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={newPieceStr}
                    onChange={(e) => handleNewPieceChange(e.target.value)}
                    placeholder="যেমন: 85"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm font-bold text-slate-900 dark:text-white tabular-nums"
                  />
                </div>

                {isNewFieldOpen('quality') && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      কোয়ালিটি (quality)
                    </label>
                    <input
                      type="text"
                      list="setup-quality-list"
                      value={newQuality}
                      onChange={(e) => setNewQuality(e.target.value)}
                      placeholder="যেমন: ১নং"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                {isNewFieldOpen('note') && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      বিবরণ / কাপড় (note)
                    </label>
                    <input
                      type="text"
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                      placeholder="যেমন: ১০০% সুতি"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                {isNewFieldOpen('stock') && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      স্টক অবস্থা (stock)
                    </label>
                    <select
                      value={newStock}
                      onChange={(e) => setNewStock(e.target.value as StockStatus)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="available">স্টকে আছে</option>
                      <option value="low">কম আছে</option>
                      <option value="out">স্টক শেষ</option>
                    </select>
                  </div>
                )}

                {isNewFieldOpen('image') && (
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      ছবি / ড্রাইভ লিংক (image)
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="url"
                        value={newImageUrl}
                        onChange={(e) => setNewImageUrl(e.target.value)}
                        placeholder="https://drive.google.com/file/d/.../view"
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
                      />
                      {normalizeImageUrl(newImageUrl) ? (
                        <img
                          src={normalizeImageUrl(newImageUrl)}
                          alt="প্রিভিউ"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-400 shrink-0">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <datalist id="setup-quality-list">
                {existingQualities.map((q) => (
                  <option key={q} value={q} />
                ))}
              </datalist>

              {duplicateInSection && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  এই সেকশনে "{duplicateInSection.size || effectiveNewCompany}" ইতোমধ্যে আছে (ডজন ৳
                  {formatTaka(duplicateInSection.dozenPrice)})। দাম বদলাতে উপরের{' '}
                  <strong>প্রোডাক্ট দাম ও ডাটা পরিবর্তন</strong> সেকশন ব্যবহার করুন।
                </div>
              )}

              <button
                type="submit"
                disabled={addingNew || Boolean(duplicateInSection)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors disabled:opacity-55"
              >
                <PlusCircle className="w-4 h-4" />
                {addingNew
                  ? 'শিটে সেভ হচ্ছে...'
                  : config.mode === 'apps_script'
                    ? 'গুগল শিটে নতুন প্রোডাক্ট সেভ করুন'
                    : 'নতুন প্রোডাক্ট যোগ করুন'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 3. APP INFO, DATA, NAME, MOBILE & PIN ACCESS CONTROL        */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
        <button
          type="button"
          aria-expanded={openAppInfo}
          onClick={() => setOpenAppInfo((v) => !v)}
          className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
              <Store className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                অ্যাপের তথ্য, ডাটা ও পিন নিরাপত্তা
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                দোকানের নাম, মোবাইল নম্বর, ঠিকানা, ব্যাকআপ এবং অনুমোদিত পিন নিয়ন্ত্রণ
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
            <span>{openAppInfo ? 'বন্ধ করুন' : 'খুলুন'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                openAppInfo ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {openAppInfo && (
          <div className="animate-fade-up px-4 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-5">

        {/* Shop Info Form */}
        <form onSubmit={handleSaveConfigSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                দোকান / অ্যাপের নাম
              </label>
              <input
                type="text"
                value={draft.shopName}
                onChange={(e) => setDraft({ ...draft, shopName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                অটো-সিঙ্ক সময়
              </label>
              <select
                value={draft.autoRefreshSeconds}
                onChange={(e) =>
                  setDraft({ ...draft, autoRefreshSeconds: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              >
                <option value={10}>প্রতি ১০ সেকেন্ড (রিয়েল-টাইম)</option>
                <option value={30}>প্রতি ৩০ সেকেন্ড</option>
                <option value={60}>প্রতি ১ মিনিট</option>
                <option value={0}>শুধু ম্যানুয়াল রিফ্রেশ</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                পরিচালনায় ও মোবাইল নম্বর
              </label>
              <input
                type="text"
                value={draft.shopOwner}
                onChange={(e) => setDraft({ ...draft, shopOwner: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                দোকানের ঠিকানা
              </label>
              <input
                type="text"
                value={draft.shopAddress}
                onChange={(e) => setDraft({ ...draft, shopAddress: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSyncing}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-slate-900 dark:bg-zinc-700 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            অ্যাপের তথ্য সেভ করুন
          </button>
        </form>

        {/* PIN Security & Access Management */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-700 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-rose-600 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              পিন নিরাপত্তা ও অ্যাক্সেস নিয়ন্ত্রণ
            </h3>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Change Master Admin PIN */}
              <div
                id="pin-change-section"
                className="space-y-2.5 p-2.5 -m-2.5 rounded-xl transition-all"
              >
                <p className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                  প্রধান অ্যাডমিন পিন পরিবর্তন করুন (পুরোনো পিন → নতুন পিন):
                </p>
                <form onSubmit={handleChangeMasterPin} className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={currAdminPin}
                    onChange={(e) => setCurrAdminPin(e.target.value)}
                    placeholder="বর্তমান প্রধান পিন"
                    className="flex-1 min-w-[120px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={nextAdminPin}
                    onChange={(e) => setNextAdminPin(e.target.value)}
                    placeholder="নতুন পিন (৪+)"
                    className="flex-1 min-w-[120px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs font-bold transition-opacity"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    পিন বদলান
                  </button>
                </form>
                {pinFeedback && (
                  <div
                    className={`p-2 rounded-lg border text-[11px] font-semibold ${
                      pinFeedback.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {pinFeedback.text}
                  </div>
                )}
              </div>

              {/* Forgotten PIN Reset via Recovery PIN */}
              <div className="space-y-2.5 p-2.5 -m-2.5 rounded-xl transition-all">
                <p className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                  রিকভারি পিন দিয়ে নতুন পিন রিসেট (পিন ভুলে গেলে):
                </p>
                <form onSubmit={handleRecoveryResetInSettings} className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={recoveryCodeInput}
                    onChange={(e) => setRecoveryCodeInput(e.target.value)}
                    placeholder="রিকভারি পিন লিখুন"
                    className="flex-1 min-w-[120px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={recoveryNewPinInput}
                    onChange={(e) => setRecoveryNewPinInput(e.target.value)}
                    placeholder="নতুন পিন (৪+)"
                    className="flex-1 min-w-[120px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    রিসেট করুন
                  </button>
                </form>
                {recoveryFeedback && (
                  <div
                    className={`p-2 rounded-lg border text-[11px] font-semibold ${
                      recoveryFeedback.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {recoveryFeedback.text}
                  </div>
                )}
              </div>

              {/* Two-Step Verification (2nd Layer Security Code) */}
              <div className="lg:col-span-2 pt-3 border-t border-slate-200/80 dark:border-zinc-700/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className={`w-4 h-4 shrink-0 ${
                        twoStepOn ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      টু-স্টেপ ভেরিফিকেশন (২য় ধাপের পিন নিরাপত্তা)
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      twoStepOn
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'
                    }`}
                  >
                    {twoStepOn ? 'চালু আছে' : 'বন্ধ আছে'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  এটি চালু থাকলে প্রধান অ্যাডমিন পিন দেওয়ার পরও সেটিংসে ঢুকতে ২য় ধাপের ভেরিফিকেশন কোড লাগবে।
                </p>

                <form
                  onSubmit={handleEnableOrUpdateTwoStep}
                  className="flex flex-wrap gap-2 items-center"
                >
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={twoStepMasterPin}
                    onChange={(e) => setTwoStepMasterPin(e.target.value)}
                    placeholder="বর্তমান অ্যাডমিন পিন"
                    className="flex-1 min-w-[130px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={twoStepNewCode}
                    onChange={(e) => setTwoStepNewCode(e.target.value)}
                    placeholder={
                      twoStepOn ? 'নতুন ২য় ধাপের কোড (৪+)' : '২য় ধাপের কোড সেট করুন (৪+)'
                    }
                    className="flex-1 min-w-[150px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {twoStepOn ? 'কোড আপডেট' : 'টু-স্টেপ চালু করুন'}
                  </button>
                </form>

                {twoStepOn && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="password"
                      autoComplete="off"
                      value={twoStepCurrCode}
                      onChange={(e) => setTwoStepCurrCode(e.target.value)}
                      placeholder="বন্ধ করতে বর্তমান ২য় কোড"
                      className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleDisableTwoStep()}
                      className="px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-100"
                    >
                      টু-স্টেপ বন্ধ করুন
                    </button>
                  </div>
                )}
              </div>

              {/* Real-Time GitHub Sync (Push Shop Name, Apps Script URL, PIN & 2FA directly to GitHub from ANY device via Apps Script v5) */}
              {isMainShop && (
                <div
                  id="github-sync-section"
                  className="lg:col-span-2 pt-3 border-t border-slate-200/80 dark:border-zinc-700/80 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                        একবার সেটআপ = সব ডিভাইসে অটো আপডেট (GitHub Auto-Sync)
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        serverStatus?.githubAutoSync
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : isGitHubSyncConfigured(ghSettings)
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      {serverStatus?.githubAutoSync
                        ? `সব ডিভাইসে চালু (${serverStatus.githubRepo || 'Connected'})`
                        : isGitHubSyncConfigured(ghSettings)
                          ? 'শুধু এই ব্রাউজারে যুক্ত'
                          : 'যুক্ত নয়'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                    <strong>যেকোনো এক ফোন বা পিসি</strong> থেকে নিচের ৩টি ঘর একবার পূরণ করে সেভ করুন — এটি গোপনে আপনার সার্ভারে সেভ হয়ে যাবে, তাই <strong>অন্য কোনো ফোনে বারবার Token বসাতে হবে না!</strong> এরপর যেকোনো জায়গা থেকে পিন, রঙ, নাম বা লিংক বদলালেই মূল GitHub ওয়েবসাইট অটো আপডেট হবে।
                  </p>

                  <form onSubmit={(e) => void handleSaveGitHubSettings(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label className="space-y-1 block">
                      <span className="block text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                        ১. GitHub Repo (বা .github.io লিংক)
                      </span>
                      <input
                        type="text"
                        value={ghSettings.repo}
                        onChange={(e) => setGhSettings((p) => ({ ...p, repo: e.target.value }))}
                        placeholder="meghnaphotostat/Price-List-App"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="block text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                        ২. Branch (সাধারণত main)
                      </span>
                      <input
                        type="text"
                        value={ghSettings.branch}
                        onChange={(e) => setGhSettings((p) => ({ ...p, branch: e.target.value }))}
                        placeholder="main"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="block text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                        ৩. GitHub Token (Contents: Read &amp; Write)
                      </span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={ghSettings.token}
                        onChange={(e) => setGhSettings((p) => ({ ...p, token: e.target.value }))}
                        placeholder={
                          serverStatus?.githubAutoSync
                            ? 'সার্ভারে সেভ আছে (বদলাতে নতুন দিন)'
                            : 'github_pat_... পেস্ট করুন'
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                      />
                    </label>
                    <div className="sm:col-span-3 flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="submit"
                        disabled={ghSyncing}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-zinc-700 text-white text-xs font-bold hover:opacity-90 disabled:opacity-55"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {ghSyncing
                          ? 'যাচাই ও সেভ হচ্ছে...'
                          : serverStatus?.githubAutoSync
                            ? 'নতুন Token / Repo আপডেট করুন'
                            : 'সেভ ও সব ডিভাইসে চালু করুন'}
                      </button>
                      {(isGitHubSyncConfigured(ghSettings) || serverStatus?.githubAutoSync) && (
                        <>
                          <button
                            type="button"
                            disabled={ghSyncing || !isOnline}
                            onClick={() => void handlePushNowToGitHub()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold disabled:opacity-55"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${ghSyncing ? 'animate-spin' : ''}`} />
                            {ghSyncing ? 'আপডেট হচ্ছে...' : 'এখনই সব জায়গায় Push করুন'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                clearGitHubSyncSettings();
                                setGhSettings({ repo: '', branch: 'main', token: '' });
                                if (
                                  serverStatus?.githubAutoSync &&
                                  config.mode === 'apps_script' &&
                                  config.appsScriptUrl.trim() &&
                                  sessionAuth?.pin
                                ) {
                                  try {
                                    const updatedRemote = await clearGitHubBridgeViaAppsScript(
                                      config.appsScriptUrl,
                                      sessionAuth.pin,
                                      sessionAuth.twoStepCode
                                    );
                                    onUpdateServerStatus?.({
                                      reachable: true,
                                      scriptVersion: updatedRemote?.scriptVersion || 5,
                                      githubAutoSync: false,
                                      githubRepo: '',
                                    });
                                  } catch {
                                    // ignore
                                  }
                                }
                                setGhStatusMsg(null);
                                onNotify('GitHub টোকেন ও Auto-Sync বন্ধ করা হয়েছে');
                              })();
                            }}
                            className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-zinc-600 text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            টোকেন মুছুন
                          </button>
                        </>
                      )}
                      <a
                        href="https://github.com/settings/personal-access-tokens"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[11px] font-bold hover:bg-sky-100 dark:hover:bg-sky-900/50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        GitHub Token তৈরি / Permission ঠিক করুন
                      </a>
                    </div>
                  </form>

                  {ghStatusMsg && (
                    <div
                      className={`p-2.5 rounded-lg border text-[11px] font-semibold leading-relaxed ${
                        ghStatusMsg.ok
                          ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                          : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {ghStatusMsg.text}
                    </div>
                  )}
                </div>
              )}
            </div>
        </div>

        {/* Data Backup & Reset Tools */}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={handleExportCurrentCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-600 text-slate-800 dark:text-zinc-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
          >
            <Download className="w-4 h-4" />
            বর্তমান মূল্য তালিকা ব্যাকআপ (.CSV)
          </button>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-zinc-700 text-white text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <Download className="w-4 h-4" />
            স্যাম্পল শিট টেমপ্লেট (.CSV)
          </button>
          <button
            type="button"
            onClick={onResetToDemo}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            স্যাম্পল ডাটা রিসেট
          </button>
        </div>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 3A. LIVE THEME / COLOR CUSTOMIZER & PWA ICON/NAME BRANDING  */}
      {/* ─────────────────────────────────────────────────────────── */}
      <ThemeCustomizerPanel
        config={config}
        darkMode={darkMode}
        isMainShop={isMainShop}
        isOnline={isOnline}
        onSaveTheme={async (nextTheme: ThemeConfig | undefined): Promise<ThemeSaveResult> => {
          const updated: SheetConfig = { ...config, theme: nextTheme };
          if (isMainShop && isOnline) {
            const syncRes = await pushGlobalSecurityAndConfig(updated, {
              includeTheme: true,
              commitMessage: 'Update live app theme colors',
            });
            const serverTs = syncRes.savedRemoteConfig?.updatedAt || Date.now();
            await onSaveConfig({ ...updated, configUpdatedAt: serverTs }, true);

            if (syncRes.appsScriptSynced && syncRes.githubSynced) {
              const text = 'রঙ Google Sheet ও GitHub-এ সেভ হয়েছে — সব ফোনে সাথে সাথে বদলে যাবে।';
              onNotify(text);
              return { ok: true, text };
            }
            if (syncRes.appsScriptSynced) {
              const text = 'রঙ Google Sheet-এ রিয়েল-টাইম সেভ হয়েছে — সব ফোনে সাথে সাথে বদলে যাবে।';
              onNotify(text);
              return { ok: true, text };
            }
            if (syncRes.githubSynced) {
              const text = 'রঙ GitHub-এর মূল ফাইলে আপডেট হয়েছে — সবার ফোনে বদলে যাবে।';
              onNotify(text);
              return { ok: true, text };
            }
            const errText =
              syncRes.notes.length > 0
                ? `রঙ এই ফোনে লেগেছে, কিন্তু সার্ভারে সেভ হয়নি: ${syncRes.notes[0]}`
                : 'রঙ এই ফোনে লেগেছে — সব ফোনে বদলাতে Apps Script (v5) কোডটি Google Sheet-এ Deploy করুন।';
            onNotify(errText);
            return { ok: false, text: errText };
          }

          await onSaveConfig({ ...updated, configUpdatedAt: Date.now() }, true);
          const localText = 'রঙ শুধু এই ডিভাইসে সেভ হয়েছে (সব ফোনে বদলাতে অনলাইনে থাকুন)।';
          onNotify(localText);
          return { ok: false, text: localText };
        }}
        onNotify={onNotify}
      />

      <PwaBrandPanel
        config={config}
        ghSettings={ghSettings}
        isMainShop={isMainShop}
        isOnline={isOnline}
        onSaveBrand={async (nextBrand: PwaBrandConfig) => {
          const updated: SheetConfig = { ...config, pwaBrand: nextBrand };
          if (isMainShop && isOnline) {
            const syncRes = await pushGlobalSecurityAndConfig(updated, {
              includeBrand: true,
              commitMessage: 'Update PWA app name in store-config.json',
            });
            const serverTs = syncRes.savedRemoteConfig?.updatedAt || Date.now();
            await onSaveConfig({ ...updated, configUpdatedAt: serverTs }, true);

            if (isGitHubSyncConfigured(ghSettings)) {
              try {
                await publishPwaBrandingToGitHub(
                  ghSettings,
                  nextBrand,
                  updated.shopName,
                  updated.theme?.primary || nextBrand.iconBg || '#e11d48'
                );
                onNotify('অ্যাপের নাম ও লোগো সরাসরি Google Sheet ও GitHub-এ আপডেট হয়েছে');
                return;
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'GitHub-এ আপডেট করা যায়নি');
                return;
              }
            }
            if (syncRes.appsScriptSynced) {
              onNotify('অ্যাপের নাম Google Sheet-এ রিয়েল-টাইম আপডেট হয়েছে (সবার ফোনে বদলে যাবে)');
            } else if (syncRes.notes.length > 0) {
              onNotify(`⚠️ সার্ভারে সেভ হয়নি: ${syncRes.notes[0]}`);
            } else {
              onNotify('অ্যাপের নাম এই ডিভাইসে সেভ হয়েছে (সব ফোনে নিতে Apps Script v5 Deploy করুন)');
            }
            return;
          }
          await onSaveConfig({ ...updated, configUpdatedAt: Date.now() }, true);
          onNotify('অ্যাপের নাম ও আইকন এই ডিভাইসে সেভ হয়েছে');
        }}
        onNotify={onNotify}
      />

      {/* Single-PIN global mode: Multi-shop manager removed */}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 4. BOTTOM SECTION: গুগল শিট লাইভ কানেকশন (Google Sheet Sync) */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
        <button
          type="button"
          aria-expanded={openSheetConnection}
          onClick={() => setOpenSheetConnection((v) => !v)}
          className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  গুগল শিট লাইভ কানেকশন
                </h2>
                {config.mode !== 'demo' ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    সংযুক্ত
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 text-[10px] font-bold">
                    বন্ধ
                  </span>
                )}
                {lastError && (
                  <span className="px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[10px] font-bold">
                    সতর্কতা
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                Apps Script URL, কাস্টমার শেয়ার লিংক, কলাম ও ডিলিট অপশন
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
            <span>{openSheetConnection ? 'বন্ধ করুন' : 'খুলুন'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                openSheetConnection ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {openSheetConnection && (
          <form
            onSubmit={handleSaveConfigSubmit}
            className="animate-fade-up px-4 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4"
          >
            {lastError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs sm:text-sm text-red-700 dark:text-red-300">
                {lastError}
              </div>
            )}

        {/* Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleModeChange('sheet_csv')}
            className={`p-3 rounded-xl border text-left transition-colors ${
              draft.mode === 'sheet_csv'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-rose-600 dark:text-rose-400">পদ্ধতি ১ (সবচেয়ে সহজ)</div>
            <div className="text-sm font-bold mt-0.5">গুগল শিট লিংক</div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
              কোনো কোড ছাড়াই সরাসরি গুগল শিট থেকে লাইভ ডাটা
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange('apps_script')}
            className={`p-3 rounded-xl border text-left transition-colors ${
              draft.mode === 'apps_script'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-rose-600 dark:text-rose-400">পদ্ধতি ২ (২-মুখী সিঙ্ক)</div>
            <div className="text-sm font-bold mt-0.5">Apps Script URL</div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
              অ্যাপ থেকেই নতুন দাম যোগ ও এডিট সরাসরি শিটে সেভ হবে
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange('demo')}
            className={`p-3 rounded-xl border text-left transition-colors ${
              draft.mode === 'demo'
                ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-500 dark:text-zinc-400">লোকাল / অফলাইন</div>
            <div className="text-sm font-bold mt-0.5">স্যাম্পল / লোকাল ডাটা</div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
              ব্রাউজারে সেভ করা আইটেম ও প্র্যাকটিস ডাটা
            </div>
          </button>
        </div>

        {draft.mode === 'sheet_csv' && (
          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-700">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1">
                Google Sheet URL বা Sheet ID
              </label>
              <input
                type="text"
                value={draft.sheetUrl}
                onChange={(e) => setDraft({ ...draft, sheetUrl: e.target.value })}
                placeholder="https://docs.google.com/spreadsheets/d/1ABC.../edit#gid=0"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                গুগল শিটের Share থেকে <strong>Anyone with the link → Viewer</strong> অন রাখুন।
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1">
                শিট ট্যাবের নাম (ঐচ্ছিক, যেমন: Products)
              </label>
              <input
                type="text"
                value={draft.sheetTabName}
                onChange={(e) => setDraft({ ...draft, sheetTabName: e.target.value })}
                placeholder="Products বা ফাঁকা রাখুন"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}

        {draft.mode === 'apps_script' && (
          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-700">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-200 mb-1">
                Google Apps Script Web App URL (SCRIPT_URL)
              </label>
              <input
                type="url"
                value={draft.appsScriptUrl}
                onChange={(e) => setDraft({ ...draft, appsScriptUrl: e.target.value })}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed space-y-1">
              <div className="font-bold">নতুন / পুরোনো Google Sheet ১-ক্লিকে অটো রেডি ও আপগ্রেড করুন (Apps Script v5):</div>
              <div>১. নিচ থেকে <strong>Apps Script v5 কোড কপি করুন</strong> এবং শিটের <strong>Extensions → Apps Script</strong>-এ পেস্ট করে Save করুন।</div>
              <div>২. ফাংশন লিস্ট থেকে <strong>setupSheet</strong> সিলেক্ট করে <strong>Run</strong> চাপুন — এতে <strong>Products</strong> হেডার ও <strong>AppSettings</strong> (নাম, ঠিকানা, রঙ/theme, অ্যাপের নাম, Apps Script লিংক ও অ্যাডমিন পিন — রিকভারি পিন ছাড়া) অটো তৈরি ও আপগ্রেড হবে।</div>
              <div>৩. <strong>Deploy → Manage deployments → Edit → New version → Deploy</strong> করে পাওয়া <strong>/exec</strong> লিংকটি ব্যবহার করুন (কখনো <strong>/dev</strong> লিংক বসাবেন না)।</div>
              <div>৪. এরপর <strong>AppSettings</strong> ট্যাবের <strong>githubRepo</strong> ঘরে <strong>username/repo-name</strong> (যেমন: meghnaphotostat/Price-List-App), <strong>githubBranch</strong> ঘরে <strong>main</strong> ও <strong>githubToken</strong> ঘরে একবার Token পেস্ট করুন — টোকেন গোপনে সেভ হয়ে ঘরটি অটো <strong>SAVED_SECURELY</strong> হবে এবং GitHub-এ অটো Push চালু হবে!</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyScript}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-zinc-700 text-white text-xs font-semibold"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedScript ? 'Apps Script v5 কোড কপি হয়েছে' : 'Apps Script v5 কোড কপি করুন'}
              </button>
              <button
                type="button"
                onClick={() => setShowScriptCode((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-600 text-xs font-semibold text-slate-700 dark:text-zinc-200"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showScriptCode ? 'কোড লুকান' : 'কোড দেখুন'}
              </button>
            </div>
            {showScriptCode && (
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] overflow-x-auto max-h-64 font-mono">
                {APPS_SCRIPT_BACKEND_CODE}
              </pre>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={isSyncing}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
          >
            {isSyncing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            কানেকশন সেভ ও লাইভ ডাটা আনুন
          </button>

          {(draft.appsScriptUrl.trim() || draft.sheetUrl.trim() || config.mode !== 'demo') && (
            <button
              type="button"
              onClick={() => {
                onDeleteConnection();
                setDraft((prev) => ({
                  ...prev,
                  mode: 'demo',
                  appsScriptUrl: '',
                  sheetUrl: '',
                  sheetTabName: '',
                }));
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 text-xs sm:text-sm font-bold transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              কানেকশন ডিলিট করুন
            </button>
          )}
        </div>

        {/* Customer Auto-Connect URL & Permanent Config Export */}
        {((draft.mode === 'apps_script' && draft.appsScriptUrl.trim()) ||
          (draft.mode === 'sheet_csv' && draft.sheetUrl.trim())) && (
          <div className="p-3.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-900/60 space-y-2.5">
            <div>
              <div className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                কাস্টমারের সরাসরি লিংক (কোনো সেটআপ ছাড়াই চলবে)
              </div>
              <p className="text-[11px] text-emerald-800/85 dark:text-emerald-300/85 mt-0.5 leading-relaxed">
                এই লিংকটি কাস্টমারকে দিলে লিংকে ঢুকেই সরাসরি আপনার গুগল শিটের সব দাম দেখাবে। আর মূল ওয়েবসাইটে স্থায়ীভাবে সেভ রাখতে{' '}
                <strong>store-config.json</strong> ডাউনলোড করে GitHub-এর{' '}
                <code className="px-1 rounded bg-white/70 dark:bg-zinc-800">docs/store-config.json</code>-এ আপলোড করুন।
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onSaveConfig(draft);
                    const shareUrl = buildCustomerShareUrl(draft);
                    await navigator.clipboard.writeText(shareUrl);
                    setCopiedCustomerLink(true);
                    onNotify('কাস্টমারের অটো-কানেক্ট লিংক কপি হয়েছে');
                    setTimeout(() => setCopiedCustomerLink(false), 2500);
                  } catch {
                    onNotify('লিংক কপি করা যায়নি');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                {copiedCustomerLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                {copiedCustomerLink ? 'লিংক কপি হয়েছে' : 'কাস্টমারের সরাসরি লিংক কপি করুন'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const exportPayload = buildPublishedStoreConfigPayload(draft, true);
                  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
                    type: 'application/json;charset=utf-8;',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'store-config.json';
                  a.click();
                  URL.revokeObjectURL(url);
                  onNotify('store-config.json ডাউনলোড হয়েছে (নিরাপদ পিন হ্যাশসহ)');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-zinc-700 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                স্থায়ী কনফিগ (store-config.json)
              </button>
            </div>
          </div>
        )}

        {/* Google Sheet Column Reference */}
        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-zinc-200">
            <Database className="w-4 h-4 text-rose-600" />
            <span>গুগল শিট (Products ট্যাব) কলাম ফরম্যাট</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse border border-slate-200 dark:border-zinc-700">
              <thead>
                <tr className="bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200">
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">menu (মেনু)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">item_name (কোম্পানি)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">category (সাব-ক্যাটাগরি)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">size (সাইজ)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-right">dozen_price (ডজন)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-right">piece_price (পিছ)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">note (বিবরণ)</th>
                  <th className="p-2 border border-slate-200 dark:border-zinc-700 text-left">image (ছবি)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="text-slate-600 dark:text-zinc-300 tabular-nums">
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">প্যান্ট</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">লন্ডন বয়</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">হাফ প্যান্ট</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">20/22</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700 text-right">1560</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700 text-right">130.00</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">ডেনিম ও টুইল</td>
                  <td className="p-2 border border-slate-200 dark:border-zinc-700">https://drive.google.com/file/d/.../view</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-900/50 text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
            <strong>ছবি যোগ করার নিয়ম:</strong> Google Drive-এ ছবি আপলোড করে <strong>Anyone with the link (Viewer)</strong> চালু করে লিংক কপি করুন এবং <strong>image (ছবি)</strong> ঘরে পেস্ট করুন।
          </div>
        </div>
          </form>
        )}
      </div>

      {/* GitHub Pages & Helpline Links */}
      <div className="bg-white dark:bg-[#262626] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            সাপোর্ট ও GitHub হোস্টিং সহায়তা
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            যেকোনো সমস্যা বা সেটআপের জন্য সরাসরি যোগাযোগ করুন (+8801816311351)
          </p>
        </div>

        <a
          href="https://wa.me/8801816311351"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          WhatsApp হেল্পলাইন
        </a>
      </div>
    </section>
  );
};
