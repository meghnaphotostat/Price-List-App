import React, { useState } from 'react';
import { Download, Moon, RefreshCw, Store, Sun, Wifi, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface HeaderProps {
  shopName: string;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedText: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onRefresh: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  shopName,
  isOnline,
  isSyncing,
  lastSyncedText,
  darkMode,
  onToggleDark,
  onRefresh,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      <header className="no-print sticky top-0 z-40 bg-gradient-to-b from-rose-700 via-rose-600 to-rose-600 dark:from-[#241218] dark:via-[#2c151d] dark:to-[#241218] text-white shadow-md shadow-rose-950/12 dark:shadow-black/35">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-3 sm:py-3.5 flex items-center justify-between gap-3">
          {/* Brand Emblem + Shop Name */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/16 backdrop-blur-xs flex items-center justify-center shadow-sm shadow-rose-950/15 shrink-0">
              <Store className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-white" />
            </div>

            <div className="min-w-0">
              <h1 className="text-[18px] sm:text-[21px] font-bold tracking-tight text-white truncate leading-tight">
                {shopName || 'সুজন গার্মেন্টস'}
              </h1>
              <div className="flex items-center gap-2 text-[11px] sm:text-xs text-rose-100/85 font-medium truncate mt-0.5">
                <span>পাইকারি মূল্য তালিকা</span>
                <span className="hidden sm:inline-flex items-center gap-1 text-rose-100/75 whitespace-nowrap">
                  <span aria-hidden="true">·</span>
                  {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {isOnline ? (lastSyncedText ? `সিঙ্ক ${lastSyncedText}` : 'অনলাইন') : 'অফলাইন'}
                </span>
              </div>
            </div>
          </div>

          {/* Subtle Borderless Action Icons (light/semi-hidden with zero borders) */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/14 hover:bg-white/24 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 min-h-[36px] mr-1"
                title="অ্যাপ ইনস্টল করুন"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ইনস্টল</span>
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/14 hover:bg-white/24 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 min-h-[36px] mr-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ইনস্টল</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={isSyncing}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border-0 bg-transparent text-white/35 hover:text-white/95 hover:bg-white/10 focus-visible:text-white active:scale-95 transition-all disabled:opacity-50 shrink-0"
              title="গুগল শিট রিফ্রেশ করুন"
              aria-label="গুগল শিট রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-white/90' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border-0 bg-transparent text-white/35 hover:text-white/95 hover:bg-white/10 focus-visible:text-white active:scale-95 transition-all shrink-0"
              title={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
              aria-label={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#262626] p-5 shadow-xl border border-slate-200 dark:border-zinc-700">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                iPhone / iPad-এ ইনস্টল করুন
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              ১. Safari নিচের <strong>Share</strong> বাটনে ট্যাপ করুন।<br />
              ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl bg-rose-600 text-white py-2.5 text-sm font-semibold hover:bg-rose-700 transition-colors"
            >
              ঠিক আছে
            </button>
          </div>
        </div>
      )}
    </>
  );
};
