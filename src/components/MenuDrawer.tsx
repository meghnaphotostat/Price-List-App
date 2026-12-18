import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Lock,
  MessageCircle,
  Moon,
  PhoneCall,
  Settings,
  ShieldCheck,
  Sun,
  Tags,
  X,
} from 'lucide-react';
import { ActiveTab, PriceRow } from '../types/pricelist';
import { convertToBnDigit } from '../utils/searchEngine';

interface MenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  rows: PriceRow[];
  menuGroups: string[];
  selectedMenu: string;
  selectedSubCategory: string;
  onSelectFilter: (menu: string, subCategory: string) => void;
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  isSettingsUnlocked: boolean;
  onOpenProtectedSettings: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  isOpen,
  onClose,
  rows,
  menuGroups,
  selectedMenu,
  selectedSubCategory,
  onSelectFilter,
  activeTab,
  onChangeTab,
  isSettingsUnlocked,
  onOpenProtectedSettings,
  darkMode,
  onToggleDark,
}) => {
  const [expandedMenu, setExpandedMenu] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setExpandedMenu(null);
    }
  }, [isOpen]);

  // Build menu -> sub-categories (company names) map directly from sheet rows
  const subCategoriesByMenu = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const menu of menuGroups) {
      const subs = Array.from(
        new Set(
          rows
            .filter((r) => r.menuGroup.trim() === menu)
            .map((r) => r.category.trim())
            .filter(Boolean)
        )
      );
      map.set(menu, subs);
    }
    return map;
  }, [rows, menuGroups]);

  const flatSubCategories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category.trim()).filter(Boolean))),
    [rows]
  );

  if (!isOpen) return null;

  const handlePickAll = () => {
    onSelectFilter('ALL', 'ALL');
    onChangeTab('pricelist');
    onClose();
  };

  const handlePickMenu = (menu: string) => {
    onSelectFilter(menu, 'ALL');
    onChangeTab('pricelist');
    onClose();
  };

  const handlePickSub = (menu: string, sub: string) => {
    onSelectFilter(menu, sub);
    onChangeTab('pricelist');
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="অ্যাপ মেনু"
      onClick={onClose}
    >
      <aside
        className="animate-drawer-in w-full max-w-xs sm:max-w-sm h-full bg-white dark:bg-[#1f1f1f] shadow-2xl border-l border-slate-200 dark:border-zinc-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-4 py-3.5 bg-rose-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-bold leading-tight">মেনু ও সেটিংস</h2>
            <p className="text-[11px] text-rose-100">ক্যাটাগরি নির্বাচন ও অ্যাপ নিয়ন্ত্রণ</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="মেনু বন্ধ করুন"
            className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Categories & Sub-categories from Google Sheet */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-zinc-400">
              <FolderOpen className="w-3.5 h-3.5 text-rose-600" />
              <span>আইটেম মেনু ও সাব-ক্যাটাগরি</span>
            </div>

            {menuGroups.length > 0 ? (
              <div className="space-y-2">
                {menuGroups.map((menu) => {
                  const subs = subCategoriesByMenu.get(menu) || [];
                  const isExpanded = expandedMenu === menu;
                  const isMenuActive =
                    activeTab === 'pricelist' && selectedMenu === menu;

                  return (
                    <div
                      key={menu}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedMenu((prev) => (prev === menu ? null : menu))
                        }
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-bold transition-colors ${
                          isMenuActive
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span>{menu}</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              isMenuActive
                                ? 'text-rose-100'
                                : 'text-slate-400 dark:text-zinc-500'
                            }`}
                          >
                            {convertToBnDigit(subs.length)} টি
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="animate-fade-up border-t border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-[#242424] divide-y divide-slate-100 dark:divide-zinc-800">
                          <button
                            type="button"
                            onClick={() => handlePickMenu(menu)}
                            className={`w-full flex items-center justify-between px-4 py-2 text-xs font-bold transition-colors text-left ${
                              activeTab === 'pricelist' &&
                              selectedMenu === menu &&
                              selectedSubCategory === 'ALL'
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <span>সব {menu} দেখুন</span>
                            <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                          </button>

                          {subs.map((sub) => {
                            const isSubActive =
                              activeTab === 'pricelist' &&
                              selectedSubCategory === sub &&
                              (selectedMenu === menu || selectedMenu === 'ALL');
                            return (
                              <button
                                key={`${menu}-${sub}`}
                                type="button"
                                onClick={() => handlePickSub(menu, sub)}
                                className={`w-full flex items-center justify-between px-4 py-2 text-xs font-semibold transition-colors text-left ${
                                  isSubActive
                                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                    : 'text-slate-700 dark:text-zinc-200 hover:bg-rose-50/60 dark:hover:bg-zinc-800'
                                }`}
                              >
                                <span>{sub}</span>
                                <ChevronRight className="w-3.5 h-3.5 opacity-50" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              flatSubCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {flatSubCategories.map((sub) => {
                    const isSubActive =
                      activeTab === 'pricelist' && selectedSubCategory === sub;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => handlePickSub('ALL', sub)}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          isSubActive
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>
              )
            )}

            <button
              type="button"
              onClick={handlePickAll}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                activeTab === 'pricelist' &&
                selectedMenu === 'ALL' &&
                selectedSubCategory === 'ALL'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700'
              }`}
            >
              <span>সব আইটেম দেখুন</span>
              <ChevronRight className="w-4 h-4 opacity-75" />
            </button>
          </div>

          {/* Quick Tools & Locked Settings */}
          <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
            <p className="text-xs font-bold text-slate-500 dark:text-zinc-400">
              অন্যান্য অপশন
            </p>

            <button
              type="button"
              onClick={() => {
                onChangeTab('pricelist');
                onClose();
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Tags className="w-4 h-4 text-rose-600" />
                মূল্য তালিকা
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeTab('estimate');
                onClose();
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Calculator className="w-4 h-4 text-rose-600" />
                দর হিসাব ক্যালকুলেটর
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
                )}
                {darkMode ? 'লাইট মোড চালু করুন' : 'ডার্ক মোড চালু করুন'}
              </span>
            </button>

            {/* PIN-Protected Settings Button */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProtectedSettings();
              }}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100/80 dark:hover:bg-rose-950/60 transition-colors text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Settings className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    সেটিংস
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                    গুগল শিট, দোকানের তথ্য ও আইটেম সেটআপ
                  </div>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-md shrink-0 ${
                  isSettingsUnlocked
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-zinc-900 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900'
                }`}
              >
                {isSettingsUnlocked ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    খোলা
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    লক
                  </>
                )}
              </span>
            </button>

            {/* Helpline Card directly below Settings */}
            <div className="p-3.5 rounded-xl bg-emerald-50/85 dark:bg-emerald-950/30 border border-emerald-200/90 dark:border-emerald-900/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    হেল্পলাইন ও সাপোর্ট
                  </div>
                  <a
                    href="tel:+8801816311351"
                    className="text-sm font-extrabold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-300 tabular-nums"
                  >
                    +8801816311351
                  </a>
                </div>
                <PhoneCall className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>

              <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug">
                যেকোনো সমস্যা বা সেটআপ সহায়তার জন্য সরাসরি কল বা মেসেজ করুন।
              </p>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href="tel:+8801816311351"
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-white dark:bg-zinc-800 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100/60 transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  কল করুন
                </a>
                <a
                  href="https://wa.me/8801816311351"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
