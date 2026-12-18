import React from 'react';
import { Calculator, Menu, Tags } from 'lucide-react';
import { ActiveTab } from '../types/pricelist';
import { convertToBnDigit } from '../utils/searchEngine';

interface BottomNavProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  estimateCount: number;
  menuOpen: boolean;
  onOpenMenu: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  estimateCount,
  menuOpen,
  onOpenMenu,
}) => {
  const items: Array<{
    id: 'pricelist' | 'estimate' | 'menu';
    label: string;
    icon: React.ReactNode;
    badge?: number;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'pricelist',
      label: 'মূল্য তালিকা',
      icon: <Tags className="w-5 h-5" />,
      active: !menuOpen && activeTab === 'pricelist',
      onClick: () => onChangeTab('pricelist'),
    },
    {
      id: 'estimate',
      label: 'দর হিসাব',
      icon: <Calculator className="w-5 h-5" />,
      badge: estimateCount,
      active: !menuOpen && activeTab === 'estimate',
      onClick: () => onChangeTab('estimate'),
    },
    {
      id: 'menu',
      label: 'মেনু',
      icon: <Menu className="w-5 h-5" />,
      active: menuOpen || activeTab === 'setup',
      onClick: onOpenMenu,
    },
  ];

  return (
    <nav
      aria-label="প্রধান নেভিগেশন"
      className="no-print fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#1f1f1f]/95 backdrop-blur-md border-t border-slate-200 dark:border-zinc-800 shadow-lg"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-3 h-16">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            aria-current={item.active ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-95 whitespace-nowrap ${
              item.active
                ? 'text-rose-600 dark:text-rose-400 font-bold'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 font-medium'
            }`}
          >
            {item.active && (
              <span className="animate-fade-up absolute top-0 w-9 h-0.5 rounded-full bg-rose-600 dark:bg-rose-400" />
            )}
            <div className="relative">
              {item.icon}
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {convertToBnDigit(item.badge)}
                </span>
              )}
            </div>
            <span className="text-[11px] leading-none">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};
