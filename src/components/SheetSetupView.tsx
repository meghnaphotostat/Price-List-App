import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Lock,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { APPS_SCRIPT_BACKEND_CODE, buildSampleCsv } from '../data/appsScriptTemplate';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PriceRow, SheetConfig, SheetMode, StockStatus } from '../types/pricelist';
import { normalizeImageUrl } from '../utils/googleSheets';
import { buildCustomerShareUrl } from '../utils/storeConfig';
import {
  AccessGrant,
  addAccessGrant,
  changeMasterPin,
  getAccessGrants,
  revokeAccessGrant,
} from '../utils/pinAuth';
import {
  convertToBnDigit,
  convertToEnDigit,
  roundMoney,
  scoreRowMatch,
} from '../utils/searchEngine';

interface SheetSetupViewProps {
  config: SheetConfig;
  rowCount: number;
  lastError: string | null;
  isSyncing: boolean;
  rows: PriceRow[];
  unlockedLabel: string;
  isMasterAdmin: boolean;
  onSaveConfig: (next: SheetConfig) => Promise<void>;
  onDeleteConnection: () => void;
  onResetToDemo: () => void;
  onSaveRow: (row: PriceRow, isEdit: boolean) => Promise<void>;
  onEditRowModal: (row: PriceRow) => void;
  onLockSettings: () => void;
  onOpenSetupGuide: () => void;
  onNotify: (msg: string) => void;
}

interface RowDraftEdit {
  dozenStr: string;
  pieceStr: string;
  stockStatus: StockStatus;
}

export const SheetSetupView: React.FC<SheetSetupViewProps> = ({
  config,
  rowCount,
  lastError,
  isSyncing,
  rows,
  unlockedLabel,
  isMasterAdmin,
  onSaveConfig,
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

  // Sync draft when external config changes
  useEffect(() => {
    setDraft(config);
  }, [config]);

  // Existing autocomplete lists based on live sheet/app data
  const existingMenus = useMemo(
    () => Array.from(new Set(rows.map((r) => r.menuGroup.trim()).filter(Boolean))),
    [rows]
  );
  const existingCategories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category.trim()).filter(Boolean))),
    [rows]
  );
  const existingQualities = useMemo(
    () => Array.from(new Set(rows.map((r) => r.quality.trim()).filter(Boolean))),
    [rows]
  );

  // ── SECTION 1: Quick Product Price Change state ──
  const [priceSearch, setPriceSearch] = useState('');
  const [priceCatFilter, setPriceCatFilter] = useState('ALL');
  const [showAllRows, setShowAllRows] = useState(false);
  const [rowDrafts, setRowDrafts] = useState<Record<string, RowDraftEdit>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  const filteredPriceRows = useMemo(() => {
    return rows.filter((row) => {
      if (priceCatFilter !== 'ALL' && row.category.trim() !== priceCatFilter) return false;
      if (priceSearch.trim() && scoreRowMatch(row, priceSearch) <= 0) return false;
      return true;
    });
  }, [rows, priceCatFilter, priceSearch]);

  const displayedPriceRows = showAllRows
    ? filteredPriceRows
    : filteredPriceRows.slice(0, 12);

  const getRowDraft = (row: PriceRow): RowDraftEdit => {
    return (
      rowDrafts[row.id] || {
        dozenStr: String(row.dozenPrice),
        pieceStr: String(row.piecePrice),
        stockStatus: row.stockStatus,
      }
    );
  };

  const updateRowDraft = (
    row: PriceRow,
    field: 'dozen' | 'piece' | 'stock',
    value: string
  ) => {
    const curr = getRowDraft(row);
    if (field === 'dozen') {
      const clean = convertToEnDigit(value).replace(/[^\d.]/g, '');
      const num = roundMoney(clean);
      const nextPiece = num > 0 ? String(Math.round((num / 12) * 100) / 100) : curr.pieceStr;
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, dozenStr: clean, pieceStr: nextPiece },
      }));
    } else if (field === 'piece') {
      const clean = convertToEnDigit(value).replace(/[^\d.]/g, '');
      const num = roundMoney(clean);
      const nextDozen = num > 0 ? String(Math.round(num * 12 * 100) / 100) : curr.dozenStr;
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, pieceStr: clean, dozenStr: nextDozen },
      }));
    } else {
      setRowDrafts((prev) => ({
        ...prev,
        [row.id]: { ...curr, stockStatus: value as StockStatus },
      }));
    }
  };

  const handleSaveQuickRow = async (row: PriceRow) => {
    const d = getRowDraft(row);
    const dozenPrice = roundMoney(d.dozenStr);
    const piecePrice = roundMoney(d.pieceStr);
    if (dozenPrice <= 0 && piecePrice <= 0) {
      onNotify('দাম অবশ্যই ০-এর বেশি হতে হবে');
      return;
    }
    setSavingRowId(row.id);
    try {
      const updated: PriceRow = {
        ...row,
        dozenPrice: dozenPrice > 0 ? dozenPrice : Math.round(piecePrice * 12 * 100) / 100,
        piecePrice: piecePrice > 0 ? piecePrice : Math.round((dozenPrice / 12) * 100) / 100,
        stockStatus: d.stockStatus,
        updatedAt: 'এইমাত্র',
      };
      await onSaveRow(updated, true);
      setRowDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'দাম সেভ করা যায়নি');
    } finally {
      setSavingRowId(null);
    }
  };

  // ── SECTION 2: Dedicated Add New Product inline form ──
  const [newMenu, setNewMenu] = useState(existingMenus[0] || 'গেঞ্জি');
  const [newCategory, setNewCategory] = useState(existingCategories[0] || 'মারজান');
  const [newItemName, setNewItemName] = useState('');
  const [newSize, setNewSize] = useState('');
  const [newDozenStr, setNewDozenStr] = useState('');
  const [newPieceStr, setNewPieceStr] = useState('');
  const [newQuality, setNewQuality] = useState('');
  const [newStock, setNewStock] = useState<StockStatus>('available');
  const [newNote, setNewNote] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [addingNew, setAddingNew] = useState(false);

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
    const trimmedSub = newItemName.trim();
    const trimmedCat = newCategory.trim();
    const trimmedSize = convertToEnDigit(newSize).trim() || 'ফ্রি সাইজ';
    const dozenPrice = roundMoney(newDozenStr);
    const piecePrice = roundMoney(newPieceStr);

    if (!trimmedCat || !trimmedSub) {
      onNotify('কোম্পানি ও সাব-ক্যাটাগরির নাম লিখুন');
      return;
    }
    if (dozenPrice <= 0 && piecePrice <= 0) {
      onNotify('ডজন বা পিস দাম লিখুন');
      return;
    }

    setAddingNew(true);
    try {
      const row: PriceRow = {
        id: `PRC-${Date.now().toString(36).toUpperCase()}`,
        menuGroup: newMenu.trim(),
        category: trimmedCat,
        itemName: trimmedSub,
        quality: newQuality.trim(),
        size: trimmedSize,
        dozenPrice: dozenPrice > 0 ? dozenPrice : Math.round(piecePrice * 12 * 100) / 100,
        piecePrice: piecePrice > 0 ? piecePrice : Math.round((dozenPrice / 12) * 100) / 100,
        fabricNote: newNote.trim(),
        imageUrl: normalizeImageUrl(newImageUrl),
        stockStatus: newStock,
        updatedAt: 'এইমাত্র',
      };
      await onSaveRow(row, false);
      setNewSize('');
      setNewDozenStr('');
      setNewPieceStr('');
      setNewNote('');
      setNewImageUrl('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'নতুন আইটেম যোগ করা যায়নি');
    } finally {
      setAddingNew(false);
    }
  };

  // ── SECTION 3: PIN Security & Access Grants ──
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>(() => getAccessGrants());
  const [grantLabel, setGrantLabel] = useState('');
  const [grantPin, setGrantPin] = useState('');
  const [currAdminPin, setCurrAdminPin] = useState('');
  const [nextAdminPin, setNextAdminPin] = useState('');

  const handleGrantAccess = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addAccessGrant(grantLabel, grantPin);
    onNotify(res.message);
    if (res.ok) {
      setAccessGrants(res.grants);
      setGrantLabel('');
      setGrantPin('');
    }
  };

  const handleRevokeGrant = (id: string, label: string) => {
    const next = revokeAccessGrant(id);
    setAccessGrants(next);
    onNotify(`${label}-এর অ্যাক্সেস বাতিল হয়েছে`);
  };

  const handleChangeMasterPin = (e: React.FormEvent) => {
    e.preventDefault();
    const res = changeMasterPin(currAdminPin, nextAdminPin);
    onNotify(res.message);
    if (res.ok) {
      setCurrAdminPin('');
      setNextAdminPin('');
    }
  };

  const handleModeChange = (mode: SheetMode) => {
    setDraft((prev) => ({ ...prev, mode }));
  };

  const handleSaveConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig(draft);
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
              সেটিংস আনলক আছে ({unlockedLabel})
            </div>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
              নিরাপত্তার জন্য বের হলে বা ব্যাক করলে অটোমেটিক আবার লক হয়ে যাবে
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLockSettings}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:bg-rose-50 dark:hover:bg-zinc-700 active:scale-95 text-xs font-bold transition-all shadow-2xs"
        >
          <Lock className="w-3.5 h-3.5 text-rose-600" />
          লক ও বের হন
        </button>
      </div>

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
          <div className="animate-fade-up p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-700 text-xs text-slate-700 dark:text-zinc-200 leading-relaxed">
            {isIOS ? (
              <p>
                <strong>iPhone / iPad-এ ইনস্টল:</strong> নিচের ব্রাউজারের{' '}
                <strong>Share</strong> বাটনে চাপ দিন এবং{' '}
                <strong>Add to Home Screen</strong> নির্বাচন করুন।
              </p>
            ) : (
              <p>
                <strong>সরাসরি ইনস্টল নির্দেশিকা:</strong> ব্রাউজারের ডান কোণার{' '}
                <strong>⋮ (মেনু)</strong> বা এড্রেস বারের{' '}
                <strong>Install / Add to Home screen</strong> অপশনে চাপ দিন। (HTTPS বা লাইভ সাইটে সরাসরি ইনস্টল পপ-আপ চলে আসে)
              </p>
            )}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 1. TOP SECTION: Product Price Change (প্রোডাক্ট দাম পরিবর্তন) */}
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
                মোট {convertToBnDigit(rowCount)} টি আইটেমের ডজন, পিস ও স্টক আপডেট করুন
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
          <div className="animate-fade-up px-4 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4">
            {config.mode === 'sheet_csv' && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-[11px] sm:text-xs text-amber-800 dark:text-amber-200">
                বর্তমানে CSV রিড-অনলি মোড চলছে — এখানে পরিবর্তন করলে ডিভাইসে দেখাবে; সরাসরি গুগল শিটে সেভ করতে নিচে <strong>Apps Script URL</strong> চালু করুন।
              </div>
            )}

        {/* Filter controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={priceSearch}
              onChange={(e) => {
                setPriceSearch(e.target.value);
                setShowAllRows(false);
              }}
              placeholder="দাম বদলাতে নাম বা সাইজ খুঁজুন (যেমন: মারজান, RN, 24)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={priceCatFilter}
            onChange={(e) => {
              setPriceCatFilter(e.target.value);
              setShowAllRows(false);
            }}
            aria-label="কোম্পানি ফিল্টার"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-white"
          >
            <option value="ALL">সব কোম্পানি ({convertToBnDigit(rows.length)})</option>
            {existingCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Editable row list */}
        <div className="space-y-2.5">
          {displayedPriceRows.length === 0 ? (
            <p className="text-center text-xs text-slate-500 dark:text-zinc-400 py-6">
              কোনো প্রোডাক্ট পাওয়া যায়নি
            </p>
          ) : (
            displayedPriceRows.map((row) => {
              const d = getRowDraft(row);
              const isDirty = Boolean(rowDrafts[row.id]);
              const isRowSaving = savingRowId === row.id;

              return (
                <div
                  key={row.id}
                  className={`p-3 rounded-xl border transition-colors space-y-2.5 ${
                    isDirty
                      ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                      : 'bg-slate-50/80 dark:bg-zinc-900/50 border-slate-200 dark:border-zinc-700/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {row.category}
                        </span>
                        <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {row.itemName}
                        </span>
                        <span className="text-xs font-bold text-slate-600 dark:text-zinc-300">
                          · সাইজ {row.size}
                        </span>
                      </div>
                      {(row.menuGroup || row.quality || row.fabricNote) && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {[row.menuGroup, row.quality, row.fabricNote]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditRowModal(row)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:border-rose-400 whitespace-nowrap shrink-0"
                    >
                      পুরো এডিট
                    </button>
                  </div>

                  <div className="grid grid-cols-12 gap-2 items-end tabular-nums">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                        ডজন (৳)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={d.dozenStr}
                        onChange={(e) => updateRowDraft(row, 'dozen', e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400"
                      />
                    </div>

                    <div className="col-span-3">
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                        পিস (৳)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={d.pieceStr}
                        onChange={(e) => updateRowDraft(row, 'piece', e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm font-bold text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="col-span-3">
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-zinc-400 mb-0.5">
                        স্টক
                      </label>
                      <select
                        value={d.stockStatus}
                        onChange={(e) => updateRowDraft(row, 'stock', e.target.value)}
                        className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[11px] font-semibold text-slate-800 dark:text-white"
                      >
                        <option value="available">আছে</option>
                        <option value="low">কম</option>
                        <option value="out">শেষ</option>
                      </select>
                    </div>

                    <div className="col-span-2">
                      <button
                        type="button"
                        disabled={!isDirty || isRowSaving}
                        onClick={() => void handleSaveQuickRow(row)}
                        className={`w-full py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          isDirty
                            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                            : 'bg-slate-200 dark:bg-zinc-700 text-slate-400 dark:text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        {isRowSaving ? '...' : 'সেভ'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {filteredPriceRows.length > 12 && (
          <button
            type="button"
            onClick={() => setShowAllRows((v) => !v)}
            className="w-full py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 transition-colors"
          >
            {showAllRows
              ? 'সংক্ষিপ্ত তালিকা দেখুন'
              : `আরও দেখুন (মোট ${convertToBnDigit(filteredPriceRows.length)} টি)`}
          </button>
        )}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* 2. SEPARATE SECTION: Add New Product (নতুন প্রোডাক্ট যোগ)     */}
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
                বর্তমান শিটের সব ফিল্ড অনুযায়ী সরাসরি নতুন আইটেম ও দাম যোগ করুন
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
            className="animate-fade-up px-4 pb-4 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4"
          >

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              মেনু (menu)
            </label>
            <input
              type="text"
              list="setup-menu-list"
              value={newMenu}
              onChange={(e) => setNewMenu(e.target.value)}
              placeholder="যেমন: গেঞ্জি, প্যান্ট"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
            <datalist id="setup-menu-list">
              {existingMenus.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              কোম্পানি / প্রোডাক্ট (item_name) *
            </label>
            <input
              type="text"
              list="setup-cat-list"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="যেমন: মারজান, লন্ডন বয়"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
            <datalist id="setup-cat-list">
              {existingCategories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              সাব-ক্যাটাগরি (category) *
            </label>
            <input
              type="text"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="যেমন: RN, RNS, রং, ট্রাউজার"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              সাইজ (size) *
            </label>
            <input
              type="text"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value)}
              placeholder="যেমন: 24/26, ML"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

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

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              কোয়ালিটি (quality)
            </label>
            <input
              type="text"
              list="setup-quality-list"
              value={newQuality}
              onChange={(e) => setNewQuality(e.target.value)}
              placeholder="ঐচ্ছিক (যেমন: ১নং)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
            <datalist id="setup-quality-list">
              {existingQualities.map((q) => (
                <option key={q} value={q} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              বিবরণ / কাপড় (note)
            </label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="ঐচ্ছিক (যেমন: ১০০% সুতি)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              ছবি / ড্রাইভ লিংক (image)
            </label>
            <input
              type="url"
              value={newImageUrl}
              onChange={(e) => setNewImageUrl(e.target.value)}
              placeholder="ঐচ্ছিক (Google Drive Link)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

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
        </div>

        <button
          type="submit"
          disabled={addingNew}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
        >
          <PlusCircle className="w-4 h-4" />
          {addingNew ? 'যোগ হচ্ছে...' : 'নতুন প্রোডাক্ট যোগ করুন'}
        </button>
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

          {!isMasterAdmin ? (
            <p className="text-xs text-slate-600 dark:text-zinc-300">
              পিন পরিবর্তন ও নতুন অ্যাক্সেস তৈরি বা বাতিল করার ক্ষমতা শুধুমাত্র প্রধান অ্যাডমিনের কাছে সংরক্ষিত।
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Named Access Grants */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                  অন্য কাউকে সেটিংস অ্যাক্সেস দিন (শুধু যাদের পিন দেবেন তারাই ঢুকতে পারবে):
                </p>
                <form onSubmit={handleGrantAccess} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={grantLabel}
                    onChange={(e) => setGrantLabel(e.target.value)}
                    placeholder="নাম/পদবি (যেমন: ম্যানেজার)"
                    className="flex-1 min-w-[120px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={grantPin}
                    onChange={(e) => setGrantPin(e.target.value)}
                    placeholder="৪+ সংখ্যার পিন"
                    className="w-32 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    অ্যাক্সেস দিন
                  </button>
                </form>

                {accessGrants.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {accessGrants.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-slate-800 dark:text-zinc-100">
                            {g.label}
                          </span>
                          <span className="text-[10px] text-slate-400 ml-2">
                            ({g.createdAt})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeGrant(g.id, g.label)}
                          aria-label={`${g.label} অ্যাক্সেস বাতিল করুন`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          বাতিল
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Change Master Admin PIN */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                  প্রধান অ্যাডমিন পিন পরিবর্তন করুন:
                </p>
                <form onSubmit={handleChangeMasterPin} className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    value={currAdminPin}
                    onChange={(e) => setCurrAdminPin(e.target.value)}
                    placeholder="বর্তমান পিন"
                    className="flex-1 min-w-[110px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={nextAdminPin}
                    onChange={(e) => setNextAdminPin(e.target.value)}
                    placeholder="নতুন পিন (৪+)"
                    className="flex-1 min-w-[110px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs font-bold transition-opacity"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    পিন বদলান
                  </button>
                </form>
              </div>
            </div>
          )}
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
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyScript}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-zinc-700 text-white text-xs font-semibold"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedScript ? 'Apps Script কোড কপি হয়েছে' : 'Apps Script কোড কপি করুন'}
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
                  const exportPayload = {
                    mode: draft.mode,
                    sheetUrl: draft.mode === 'sheet_csv' ? draft.sheetUrl.trim() : '',
                    sheetTabName: draft.sheetTabName.trim(),
                    appsScriptUrl: draft.mode === 'apps_script' ? draft.appsScriptUrl.trim() : '',
                    autoRefreshSeconds: draft.autoRefreshSeconds,
                    shopName: draft.shopName.trim(),
                    shopOwner: draft.shopOwner.trim(),
                    shopAddress: draft.shopAddress.trim(),
                  };
                  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
                    type: 'application/json;charset=utf-8;',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'store-config.json';
                  a.click();
                  URL.revokeObjectURL(url);
                  onNotify('store-config.json ডাউনলোড হয়েছে');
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
