import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Image as ImageIcon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Upload,
} from 'lucide-react';
import { PwaBrandConfig, SheetConfig, ThemeConfig } from '../types/pricelist';
import {
  GitHubSyncSettings,
  isGitHubSyncConfigured,
} from '../utils/githubSync';
import {
  buildWebManifestJson,
  downloadDataUrl,
  downloadTextFile,
  generatePwaIconsFromFile,
  generateSinglePwaIconFromFile,
  PWA_ICON_GUIDELINES,
} from '../utils/pwaBranding';
import {
  applyThemeToDocument,
  DEFAULT_THEME_COLORS,
  getContrastText,
  hasCustomTheme,
  THEME_PRESETS,
} from '../utils/themeEngine';

export interface ThemeSaveResult {
  ok: boolean;
  text: string;
}

interface ThemeCustomizerPanelProps {
  config: SheetConfig;
  darkMode?: boolean;
  isMainShop: boolean;
  isOnline: boolean;
  onSaveTheme: (theme: ThemeConfig | undefined) => Promise<ThemeSaveResult>;
  onNotify: (msg: string) => void;
}

export const ThemeCustomizerPanel: React.FC<ThemeCustomizerPanelProps> = ({
  config,
  darkMode = false,
  onSaveTheme,
}) => {
  const [open, setOpen] = useState(false);
  const [draftTheme, setDraftTheme] = useState<ThemeConfig>(config.theme || {});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<ThemeSaveResult | null>(null);

  useEffect(() => {
    setDraftTheme(config.theme || {});
  }, [config.theme]);

  // Live preview directly on the real app while this panel is open; revert on close if unsaved
  useEffect(() => {
    if (open) {
      applyThemeToDocument(hasCustomTheme(draftTheme) ? draftTheme : undefined, darkMode);
    } else {
      applyThemeToDocument(config.theme, darkMode);
    }
  }, [open, draftTheme, config.theme, darkMode]);

  // Always restore saved theme when leaving Settings
  useEffect(() => {
    return () => {
      applyThemeToDocument(config.theme, darkMode);
    };
  }, [config.theme, darkMode]);

  const effectivePrimary = draftTheme.primary || DEFAULT_THEME_COLORS.primary;
  const effectiveHeader = draftTheme.headerBg || effectivePrimary;
  const effectiveNav = draftTheme.bottomNavBg || effectivePrimary;
  const effectivePage = draftTheme.pageBg || DEFAULT_THEME_COLORS.pageBg;
  const effectiveTableHead = draftTheme.tableHeaderBg || DEFAULT_THEME_COLORS.tableHeaderBg;

  const headerText = getContrastText(effectiveHeader);
  const navText = getContrastText(effectiveNav);
  const primaryText = getContrastText(effectivePrimary);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const nextTheme = hasCustomTheme(draftTheme) ? draftTheme : undefined;
      const res = await onSaveTheme(nextTheme);
      setFeedback(res);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setFeedback(null);
    setDraftTheme({});
    try {
      const res = await onSaveTheme(undefined);
      setFeedback(res);
    } finally {
      setSaving(false);
    }
  };

  const colorFields: Array<{
    key: keyof ThemeConfig;
    label: string;
    value: string;
  }> = [
    { key: 'primary', label: 'মূল বাটন ও অ্যাক্সেন্ট', value: effectivePrimary },
    { key: 'headerBg', label: 'হেডার বার রঙ', value: effectiveHeader },
    { key: 'bottomNavBg', label: 'নিচের মেনু বার', value: effectiveNav },
    { key: 'pageBg', label: 'অ্যাপের ব্যাকগ্রাউন্ড', value: effectivePage },
    { key: 'tableHeaderBg', label: 'টেবিল হেডার রঙ', value: effectiveTableHead },
  ];

  return (
    <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              অ্যাপের রঙ ও থিম ডিজাইন (লাইভ প্রিভিউ)
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
              প্রিভিউ দেখে হেডার, ফুটার, বাটন ও ব্যাকগ্রাউন্ডের রঙ পরিবর্তন করুন
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
          <span>{open ? 'বন্ধ করুন' : 'খুলুন'}</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="animate-fade-up px-4 pb-5 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4">
          {/* Quick Presets */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-zinc-200">
              রেডি থিম প্রিসেট (এক ট্যাপে পরিবর্তন):
            </div>
            <div className="flex flex-wrap gap-2">
              {THEME_PRESETS.map((preset) => {
                const isSelected =
                  preset.id === 'default'
                    ? !hasCustomTheme(draftTheme)
                    : draftTheme.primary === preset.theme.primary &&
                      draftTheme.headerBg === preset.theme.headerBg;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraftTheme(preset.theme)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                      isSelected
                        ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    {preset.name}
                    {isSelected && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Color Pickers */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                আলাদা আলাদা অংশের রঙ বেছে নিন:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {colorFields.map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/80 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-zinc-100 truncate">
                        {field.label}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 uppercase">
                        {field.value}
                      </div>
                    </div>
                    <input
                      type="color"
                      value={field.value}
                      onChange={(e) =>
                        setDraftTheme((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="w-9 h-8 rounded-lg border border-slate-300 dark:border-zinc-600 cursor-pointer bg-transparent shrink-0"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold transition-colors disabled:opacity-55"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'সেভ হচ্ছে...' : 'রঙ সেভ ও প্রয়োগ করুন'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleReset()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 disabled:opacity-55"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  ডিফল্ট রঙ
                </button>
              </div>
              {feedback && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] font-semibold ${
                    feedback.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </div>

            {/* Live Mini Mobile Preview */}
            <div className="flex flex-col items-center">
              <div className="text-[11px] font-bold text-slate-500 dark:text-zinc-400 mb-2">
                লাইভ মোবাইল প্রিভিউ (সেভ করার আগেই দেখুন)
              </div>
              <div
                className="w-full max-w-[260px] rounded-[24px] border-4 border-slate-800 dark:border-zinc-700 overflow-hidden shadow-lg"
                style={{ backgroundColor: effectivePage }}
              >
                {/* Mini Header */}
                <div
                  className="px-3 py-2.5 text-center rounded-b-2xl shadow-sm"
                  style={{ backgroundColor: effectiveHeader, color: headerText }}
                >
                  <div className="text-xs font-extrabold truncate">
                    {config.shopName || 'সুজন গার্মেন্টস'}
                  </div>
                  <div className="text-[9px] opacity-85">পাইকারি মূল্য তালিকা</div>
                </div>

                {/* Mini Content */}
                <div className="p-2.5 space-y-2">
                  <div className="bg-white rounded-lg px-2.5 py-1.5 text-[10px] text-slate-400 border border-slate-200">
                    পণ্য খুঁজুন...
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div
                      className="px-2.5 py-1.5 text-[10px] font-bold text-slate-700 grid grid-cols-3 border-b border-slate-200"
                      style={{ backgroundColor: effectiveTableHead }}
                    >
                      <span>সাইজ</span>
                      <span className="text-right">ডজন</span>
                      <span className="text-right">পিছ</span>
                    </div>
                    <div className="px-2.5 py-1.5 text-[10px] text-slate-800 grid grid-cols-3 items-center border-b border-slate-100">
                      <span className="font-semibold">20/22</span>
                      <span className="text-right">৳৩৬০</span>
                      <span className="text-right font-bold">৳৩০</span>
                    </div>
                    <div className="px-2.5 py-1.5 text-[10px] text-slate-800 grid grid-cols-3 items-center bg-sky-50/60">
                      <span className="font-semibold">24/26</span>
                      <span className="text-right">৳৪২০</span>
                      <span className="text-right font-bold">৳৩৫</span>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <span
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-2xs"
                      style={{ backgroundColor: effectivePrimary, color: primaryText }}
                    >
                      + দর হিসাব
                    </span>
                  </div>
                </div>

                {/* Mini Bottom Nav */}
                <div
                  className="px-2 py-1.5 rounded-t-2xl grid grid-cols-3 gap-1 text-[9px] font-bold items-center text-center"
                  style={{ backgroundColor: effectiveNav, color: navText }}
                >
                  <span
                    className="py-1 rounded-lg bg-white"
                    style={{ color: effectiveNav }}
                  >
                    মূল্য তালিকা
                  </span>
                  <span className="opacity-85">দর হিসাব</span>
                  <span className="opacity-85">মেনু</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface PwaBrandPanelProps {
  config: SheetConfig;
  ghSettings: GitHubSyncSettings;
  isMainShop: boolean;
  isOnline: boolean;
  onSaveBrand: (brand: PwaBrandConfig) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PwaBrandPanel: React.FC<PwaBrandPanelProps> = ({
  config,
  ghSettings,
  isMainShop,
  isOnline,
  onSaveBrand,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [appName, setAppName] = useState(config.pwaBrand?.appName || config.shopName || '');
  const [shortName, setShortName] = useState(
    config.pwaBrand?.shortName || (config.shopName || '').slice(0, 12)
  );
  const [iconBg, setIconBg] = useState(
    config.pwaBrand?.iconBg || config.theme?.primary || DEFAULT_THEME_COLORS.primary
  );
  const [icons, setIcons] = useState<
    Pick<
      PwaBrandConfig,
      'icon192DataUrl' | 'icon512DataUrl' | 'iconMaskableDataUrl' | 'appleTouchDataUrl'
    >
  >({
    icon192DataUrl: config.pwaBrand?.icon192DataUrl,
    icon512DataUrl: config.pwaBrand?.icon512DataUrl,
    iconMaskableDataUrl: config.pwaBrand?.iconMaskableDataUrl,
    appleTouchDataUrl: config.pwaBrand?.appleTouchDataUrl,
  });
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [logoScale, setLogoScale] = useState<number>(100);
  const [processingImg, setProcessingImg] = useState(false);
  const [publishingGh, setPublishingGh] = useState(false);

  useEffect(() => {
    setAppName(config.pwaBrand?.appName || config.shopName || '');
    setShortName(config.pwaBrand?.shortName || (config.shopName || '').slice(0, 12));
    setIconBg(config.pwaBrand?.iconBg || config.theme?.primary || DEFAULT_THEME_COLORS.primary);
  }, [config.pwaBrand?.appName, config.pwaBrand?.shortName, config.pwaBrand?.iconBg, config.shopName, config.theme?.primary]);

  // Re-generate previews live when user adjusts logo size or background color after uploading a file
  useEffect(() => {
    if (!sourceFile) return;
    let cancelled = false;
    void (async () => {
      try {
        const resized = await generatePwaIconsFromFile(sourceFile, iconBg, logoScale);
        if (!cancelled) {
          setIcons({
            icon192DataUrl: resized.icon192DataUrl,
            icon512DataUrl: resized.icon512DataUrl,
            iconMaskableDataUrl: resized.iconMaskableDataUrl,
            appleTouchDataUrl: resized.appleTouchDataUrl,
          });
        }
      } catch {
        // ignore transient preview error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceFile, iconBg, logoScale]);

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingImg(true);
    try {
      setSourceFile(file);
      const resized = await generatePwaIconsFromFile(file, iconBg, logoScale);
      setIcons({
        icon192DataUrl: resized.icon192DataUrl,
        icon512DataUrl: resized.icon512DataUrl,
        iconMaskableDataUrl: resized.iconMaskableDataUrl,
        appleTouchDataUrl: resized.appleTouchDataUrl,
      });
      onNotify('সব সাইজের (192, 512, Maskable, 180) আইকন অটো তৈরি হয়েছে');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ছবি প্রসেস করা যায়নি');
    } finally {
      setProcessingImg(false);
      e.target.value = '';
    }
  };

  const handlePickSingleSlot = async (
    fileKey: 'pwa-192x192.png' | 'pwa-512x512.png' | 'pwa-maskable-512x512.png' | 'apple-touch-icon.png',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingImg(true);
    try {
      const slotMeta =
        fileKey === 'pwa-192x192.png'
          ? { size: 192, maskable: false, field: 'icon192DataUrl' as const, label: '192×192' }
          : fileKey === 'pwa-512x512.png'
            ? { size: 512, maskable: false, field: 'icon512DataUrl' as const, label: '512×512' }
            : fileKey === 'pwa-maskable-512x512.png'
              ? { size: 512, maskable: true, field: 'iconMaskableDataUrl' as const, label: 'Maskable 512×512' }
              : { size: 180, maskable: false, field: 'appleTouchDataUrl' as const, label: 'iPhone 180×180' };
      const dataUrl = await generateSinglePwaIconFromFile(
        file,
        slotMeta.size,
        iconBg,
        logoScale,
        slotMeta.maskable
      );
      setIcons((prev) => ({ ...prev, [slotMeta.field]: dataUrl }));
      onNotify(`${slotMeta.label} আইকন আপডেট হয়েছে`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি');
    } finally {
      setProcessingImg(false);
      e.target.value = '';
    }
  };

  const currentBrand: PwaBrandConfig = {
    appName: appName.trim() || config.shopName,
    shortName: (shortName.trim() || appName.trim() || config.shopName).slice(0, 14),
    iconBg,
    ...icons,
  };

  const handleSaveLocal = async () => {
    await onSaveBrand(currentBrand);
  };

  const handleDownloadAllFiles = () => {
    const manifestText = buildWebManifestJson(
      currentBrand,
      config.shopName,
      config.theme?.primary || iconBg
    );
    downloadTextFile(manifestText, 'manifest.webmanifest', 'application/manifest+json');
    if (icons.icon192DataUrl) downloadDataUrl(icons.icon192DataUrl, 'pwa-192x192.png');
    if (icons.icon512DataUrl) downloadDataUrl(icons.icon512DataUrl, 'pwa-512x512.png');
    if (icons.iconMaskableDataUrl)
      downloadDataUrl(icons.iconMaskableDataUrl, 'pwa-maskable-512x512.png');
    if (icons.appleTouchDataUrl) downloadDataUrl(icons.appleTouchDataUrl, 'apple-touch-icon.png');
    onNotify('manifest.webmanifest ও আইকনগুলো ডাউনলোড হয়েছে (GitHub docs/ ফোল্ডারে রাখুন)');
  };

  const handlePublishBrandToGitHub = async () => {
    if (!isGitHubSyncConfigured(ghSettings)) {
      onNotify('আগে পিন নিরাপত্তা সেকশনে GitHub Repo ও Token সেভ করুন');
      return;
    }
    setPublishingGh(true);
    try {
      await onSaveBrand(currentBrand);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'GitHub-এ পাবলিশ করা যায়নি');
    } finally {
      setPublishingGh(false);
    }
  };

  const previewImg = icons.icon192DataUrl || './pwa-192x192.png';

  return (
    <div className="bg-white dark:bg-[#262626] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/60 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/50 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              ইনস্টল অ্যাপের নাম ও আইকন পরিবর্তন (PWA)
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
              মোবাইল বা পিসিতে ইনস্টল করা অ্যাপের নাম ও ছবি সাইজ গাইডলাইন অনুযায়ী বদলান
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
          <span>{open ? 'বন্ধ করুন' : 'খুলুন'}</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="animate-fade-up px-4 pb-5 sm:px-6 sm:pb-6 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4">
          {/* App Name & Short Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                ইনস্টল অ্যাপের পুরো নাম (PC ও Splash)
              </label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="যেমন: Sujan Garments Price List"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                হোম স্ক্রিনের শর্ট নাম (সর্বোচ্চ ১৪ অক্ষর)
              </label>
              <input
                type="text"
                maxLength={14}
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="যেমন: সুজন প্রাইস"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Icon Upload + Auto-Resize */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                  যেকোনো লোগো বা ছবি আপলোড করুন (অটো সাইজ রিসাইজ হবে)
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-zinc-300">
                ব্যাকগ্রাউন্ড:
                <input
                  type="color"
                  value={iconBg}
                  onChange={(e) => setIconBg(e.target.value)}
                  className="w-7 h-6 rounded border border-slate-300 dark:border-zinc-600 cursor-pointer bg-transparent"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs font-bold cursor-pointer">
                <Upload className="w-4 h-4" />
                {processingImg ? 'রিসাইজ হচ্ছে...' : 'ছবি সিলেক্ট করুন (PNG/JPG/WebP)'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePickImage(e)}
                />
              </label>

              {/* Live Home Screen Previews */}
              <div className="flex items-center gap-4">
                <div className="flex flex-col items-center gap-1">
                  <img
                    src={previewImg}
                    alt="Android আইকন"
                    className="w-11 h-11 rounded-full object-cover border border-slate-300 dark:border-zinc-600 shadow-sm"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">Android</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <img
                    src={icons.appleTouchDataUrl || previewImg}
                    alt="iPhone আইকন"
                    className="w-11 h-11 rounded-[11px] object-cover border border-slate-300 dark:border-zinc-600 shadow-sm"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">iPhone</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <img
                    src={icons.icon512DataUrl || previewImg}
                    alt="PC আইকন"
                    className="w-11 h-11 rounded-lg object-cover border border-slate-300 dark:border-zinc-600 shadow-sm"
                  />
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">PC</span>
                </div>
              </div>
            </div>

            {/* Live Logo Scale / Padding Control */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-[11px] font-bold text-slate-700 dark:text-zinc-300">
                লোগোর সাইজ ({logoScale}%):
              </span>
              <input
                type="range"
                min={60}
                max={100}
                step={2}
                value={logoScale}
                onChange={(e) => setLogoScale(Number(e.target.value))}
                className="flex-1 min-w-[140px] accent-rose-600 cursor-pointer"
              />
              <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                ছোট করলে চারপাশে ব্যাকগ্রাউন্ড বর্ডার থাকবে
              </span>
            </div>

            {/* Official Size Guidelines + Per-Size Direct Upload */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
              {PWA_ICON_GUIDELINES.map((g) => {
                const fileKey = g.file as
                  | 'pwa-192x192.png'
                  | 'pwa-512x512.png'
                  | 'pwa-maskable-512x512.png'
                  | 'apple-touch-icon.png';
                return (
                  <div
                    key={g.file}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-700 dark:text-zinc-200">
                        {g.size}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                        {g.purpose}
                      </div>
                    </div>
                    <label className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-zinc-700 dark:hover:bg-zinc-600 text-slate-800 dark:text-zinc-100 text-[10px] font-bold cursor-pointer">
                      <Upload className="w-3 h-3" />
                      আপলোড
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handlePickSingleSlot(fileKey, e)}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSaveLocal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <Save className="w-4 h-4" />
              এই ডিভাইসে প্রয়োগ করুন
            </button>

            <button
              type="button"
              onClick={handleDownloadAllFiles}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-600 text-slate-800 dark:text-zinc-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-zinc-700"
            >
              <Download className="w-4 h-4" />
              আইকন ও manifest ডাউনলোড
            </button>

            {isMainShop && isGitHubSyncConfigured(ghSettings) && (
              <button
                type="button"
                disabled={publishingGh || !isOnline}
                onClick={() => void handlePublishBrandToGitHub()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold disabled:opacity-55"
              >
                <RefreshCw className={`w-4 h-4 ${publishingGh ? 'animate-spin' : ''}`} />
                {publishingGh ? 'পাবলিশ হচ্ছে...' : 'GitHub-এ সরাসরি পাবলিশ করুন'}
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
            সবার মোবাইল ও পিসিতে ইনস্টল করার সময় নতুন নাম ও আইকন পেতে <strong>GitHub-এ সরাসরি পাবলিশ করুন</strong> (অথবা ডাউনলোড করা ফাইলগুলো GitHub-এর <code>docs/</code> ফোল্ডারে আপলোড করুন)। ইতোমধ্যে ইনস্টল করা অ্যাপে নতুন আইকন দেখতে একবার আনইনস্টল করে পুনরায় ইনস্টল করুন।
          </p>
        </div>
      )}
    </div>
  );
};
