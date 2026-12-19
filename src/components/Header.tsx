import React from 'react';
import { Moon, RefreshCw, Sun, Wifi, WifiOff } from 'lucide-react';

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
    <header className="sg-header animate-header-in no-print sticky top-0 z-40 rounded-b-[20px] sm:rounded-b-3xl bg-gradient-to-b from-rose-700 via-rose-600 to-rose-600 dark:from-[#211016] dark:via-[#2b141c] dark:to-[#211016] text-white border-b border-x-0 border-white/25 dark:border-rose-900/50 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.28),inset_0_-1px_0_rgba(255,255,255,0.2)] dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55),inset_0_-1px_0_rgba(255,255,255,0.06)] transition-colors duration-300">
      <div className="relative max-w-6xl mx-auto px-14 sm:px-20 py-2.5 sm:py-3 flex items-center justify-center min-h-[54px] sm:min-h-[60px]">
        {/* Left: Subtle Low-Opacity Reload Control */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white opacity-60 hover:opacity-100 focus-visible:opacity-100 active:scale-90 transition-all duration-200 disabled:opacity-45 backdrop-blur-xs"
          title="গুগল শিট রিফ্রেশ করুন"
          aria-label="গুগল শিট রিফ্রেশ করুন"
        >
          <RefreshCw className={`w-3.5 h-3.5 transition-transform ${isSyncing ? 'animate-spin' : ''}`} />
        </button>

        {/* Centered Premium Shop Title & Subtitle */}
        <div className="min-w-0 text-center flex flex-col items-center">
          <h1 className="text-[18px] sm:text-[21px] font-extrabold tracking-tight text-white truncate max-w-full leading-tight drop-shadow-xs">
            {shopName || 'সুজন গার্মেন্টস'}
          </h1>
          <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[10.5px] sm:text-xs text-rose-100/85 font-medium tracking-wide truncate max-w-full">
            <span>পাইকারি মূল্য তালিকা</span>
            <span className="hidden sm:inline-flex items-center gap-1 text-rose-100/75 whitespace-nowrap">
              <span aria-hidden="true">·</span>
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? (lastSyncedText ? `সিঙ্ক ${lastSyncedText}` : 'অনলাইন') : 'অফলাইন'}
            </span>
          </div>
        </div>

        {/* Right: Subtle Low-Opacity Theme Toggle */}
        <button
          type="button"
          onClick={onToggleDark}
          className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white opacity-60 hover:opacity-100 focus-visible:opacity-100 active:scale-90 transition-all duration-200 backdrop-blur-xs"
          title={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
          aria-label={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
};
