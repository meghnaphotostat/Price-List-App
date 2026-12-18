import React from 'react';
import { Moon, RefreshCw, Store, Sun, Wifi, WifiOff } from 'lucide-react';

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
  return (
    <header className="no-print sticky top-0 z-40 bg-gradient-to-b from-rose-700 via-rose-600 to-rose-600 dark:from-[#241218] dark:via-[#2c151d] dark:to-[#241218] text-white shadow-md shadow-rose-950/12 dark:shadow-black/35 transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-3 sm:py-3.5 flex items-center justify-between gap-3">
        {/* Brand Emblem + Shop Name */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/16 backdrop-blur-xs flex items-center justify-center shadow-sm shadow-rose-950/15 shrink-0 transition-transform duration-200 hover:scale-105">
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

        {/* Subtle Borderless Action Icons (App Install lives strictly inside PIN-locked Settings) */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border-0 bg-transparent text-white/35 hover:text-white/95 hover:bg-white/10 focus-visible:text-white active:scale-90 transition-all duration-200 disabled:opacity-50 shrink-0"
            title="গুগল শিট রিফ্রেশ করুন"
            aria-label="গুগল শিট রিফ্রেশ করুন"
          >
            <RefreshCw className={`w-4 h-4 transition-transform ${isSyncing ? 'animate-spin text-white/90' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border-0 bg-transparent text-white/35 hover:text-white/95 hover:bg-white/10 focus-visible:text-white active:scale-90 transition-all duration-200 shrink-0"
            title={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
            aria-label={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
