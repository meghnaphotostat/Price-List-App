import React, { useEffect, useState } from 'react';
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

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isTextEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  estimateCount,
  menuOpen,
  onOpenMenu,
}) => {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const isMobileLike = () =>
      window.matchMedia('(max-width: 768px)').matches ||
      window.matchMedia('(pointer: coarse)').matches;

    let inputFocused = false;
    let baselineHeight = window.visualViewport?.height || window.innerHeight;
    let blurTimer: ReturnType<typeof setTimeout> | null = null;

    const updateState = () => {
      if (!isMobileLike()) {
        setKeyboardOpen(false);
        return;
      }
      const currentHeight = window.visualViewport?.height || window.innerHeight;
      if (currentHeight > baselineHeight) {
        baselineHeight = currentHeight;
      }
      const viewportShrunk = baselineHeight - currentHeight > 140;
      setKeyboardOpen(inputFocused || viewportShrunk);
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isMobileLike()) return;
      if (isTextEditableElement(e.target)) {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        inputFocused = true;
        updateState();
      }
    };

    const handleFocusOut = () => {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        inputFocused = isTextEditableElement(document.activeElement);
        updateState();
      }, 120);
    };

    const handleViewportResize = () => {
      updateState();
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    window.addEventListener('resize', handleViewportResize);

    return () => {
      if (blurTimer) clearTimeout(blurTimer);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('resize', handleViewportResize);
    };
  }, []);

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
      icon: <Tags className="w-4 h-4 shrink-0" />,
      active: !menuOpen && activeTab === 'pricelist',
      onClick: () => onChangeTab('pricelist'),
    },
    {
      id: 'estimate',
      label: 'দর হিসাব',
      icon: <Calculator className="w-4 h-4 shrink-0" />,
      badge: estimateCount,
      active: !menuOpen && activeTab === 'estimate',
      onClick: () => onChangeTab('estimate'),
    },
    {
      id: 'menu',
      label: 'মেনু',
      icon: <Menu className="w-4 h-4 shrink-0" />,
      active: menuOpen || activeTab === 'setup',
      onClick: onOpenMenu,
    },
  ];

  return (
    <nav
      aria-label="প্রধান নেভিগেশন"
      aria-hidden={keyboardOpen}
      className={`sg-bottom-nav no-print fixed -bottom-[2px] left-0 right-0 m-0 z-40 pb-[calc(env(safe-area-inset-bottom)+2px)] rounded-t-[20px] sm:rounded-t-3xl bg-rose-700 bg-gradient-to-t from-rose-700 via-rose-600 to-rose-600 dark:bg-[#1b0c12] dark:from-[#1b0c12] dark:via-[#251118] dark:to-[#2e151e] border-t border-x-0 border-b-0 border-white/25 dark:border-rose-900/50 shadow-[0_-6px_20px_-6px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.22)] dark:shadow-[0_-8px_24px_-4px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] transition-all duration-200 ${
        keyboardOpen
          ? 'translate-y-full opacity-0 pointer-events-none invisible'
          : 'translate-y-0 opacity-100 visible'
      }`}
    >
      <div className="max-w-xl mx-auto h-11 sm:h-12 px-2.5 grid grid-cols-3 items-center gap-1.5">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            aria-current={item.active ? 'page' : undefined}
            className={`relative h-8 sm:h-9 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-95 whitespace-nowrap ${
              item.active
                ? 'sg-nav-active bg-white text-rose-700 dark:bg-rose-600 dark:text-white font-bold shadow-[0_2px_10px_rgba(136,19,55,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.2)]'
                : 'text-rose-100/85 hover:text-white hover:bg-white/10 dark:text-rose-200/75 dark:hover:text-white dark:hover:bg-white/8 font-medium'
            }`}
          >
            {item.icon}
            <span className="text-[11px] sm:text-xs leading-none tracking-tight">
              {item.label}
            </span>
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`min-w-[16px] h-4 px-1 rounded-full text-[9.5px] font-extrabold flex items-center justify-center tabular-nums shadow-2xs ${
                  item.active
                    ? 'bg-rose-600 text-white dark:bg-white dark:text-rose-700'
                    : 'bg-amber-300 text-rose-950'
                }`}
              >
                {convertToBnDigit(item.badge)}
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
};
