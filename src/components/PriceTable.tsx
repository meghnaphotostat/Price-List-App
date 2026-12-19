import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, Plus, ZoomIn } from 'lucide-react';
import { PriceRow, SearchHistoryEntry } from '../types/pricelist';
import { getImageFallbackUrls } from '../utils/googleSheets';
import {
  compareQualities,
  compareSizes,
  formatTaka,
  getProductGroupKey,
} from '../utils/searchEngine';

interface PriceTableProps {
  rows: PriceRow[];
  allRows?: PriceRow[];
  popularCounts?: Record<string, SearchHistoryEntry>;
  onAddToEstimate: (row: PriceRow, unit: 'dozen' | 'piece') => void;
}

interface CompanyCategorySection {
  key: string;
  subCategory: string;
  fabricNote: string;
  earliestIdx: number;
  rows: PriceRow[];
}

interface CompanyUnifiedTable {
  key: string;
  searchScore: number;
  searchCount: number;
  lastSearchedAt: number;
  earliestIdx: number;
  menuGroup: string;
  productName: string;
  hasImage: boolean;
  hasQuality: boolean;
  hasSize: boolean;
  sections: CompanyCategorySection[];
}

interface PreviewState {
  url: string;
  title: string;
  subtitle?: string;
}

interface ProductThumbnailProps {
  src: string;
  alt: string;
  onHoldStart: (resolvedUrl: string) => void;
  onHoldEnd: () => void;
}

const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  onHoldStart,
  onHoldEnd,
}) => {
  const candidates = useMemo(() => [src, ...getImageFallbackUrls(src)], [src]);
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const holdFiredRef = useRef(false);

  const activeUrl = candidates[attemptIdx] || src;

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handleError = () => {
    if (attemptIdx + 1 < candidates.length) {
      setAttemptIdx((i) => i + 1);
    } else {
      setFailed(true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearHoldTimer();
    holdFiredRef.current = false;
    startPointRef.current = { x: e.clientX, y: e.clientY };

    holdTimerRef.current = setTimeout(() => {
      holdFiredRef.current = true;
      onHoldStart(activeUrl);
    }, 180);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!holdTimerRef.current || !startPointRef.current) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;
    if (Math.hypot(dx, dy) > 8) {
      clearHoldTimer();
    }
  };

  const handlePointerEnd = () => {
    clearHoldTimer();
    startPointRef.current = null;
    if (holdFiredRef.current) {
      holdFiredRef.current = false;
      onHoldEnd();
    }
  };

  if (failed) {
    return (
      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-400 dark:text-zinc-500">
        <ImageOff className="w-3.5 h-3.5" />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${alt} — চাপ দিয়ে ধরে রাখলে বড় দেখাবে`}
      title="চাপ দিয়ে ধরে রাখলে বড় দেখাবে"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={() => {
        if (!holdFiredRef.current) clearHoldTimer();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="no-callout relative w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 overflow-hidden touch-pan-y cursor-pointer shadow-2xs shrink-0"
    >
      <img
        src={activeUrl}
        alt={alt}
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={handleError}
        className="w-full h-full object-cover pointer-events-none select-none"
      />
      <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded bg-black/55 text-white flex items-center justify-center pointer-events-none">
        <ZoomIn className="w-2.5 h-2.5" />
      </span>
    </div>
  );
};

export const PriceTable: React.FC<PriceTableProps> = ({
  rows,
  allRows,
  popularCounts = {},
  onAddToEstimate,
}) => {
  const [holdPreview, setHoldPreview] = useState<PreviewState | null>(null);

  // Release finger or mouse anywhere -> immediately minimize hold preview
  useEffect(() => {
    if (!holdPreview) return;
    const minimize = () => setHoldPreview(null);
    window.addEventListener('pointerup', minimize);
    window.addEventListener('pointercancel', minimize);
    window.addEventListener('touchend', minimize);
    window.addEventListener('touchcancel', minimize);
    window.addEventListener('blur', minimize);
    return () => {
      window.removeEventListener('pointerup', minimize);
      window.removeEventListener('pointercancel', minimize);
      window.removeEventListener('touchend', minimize);
      window.removeEventListener('touchcancel', minimize);
      window.removeEventListener('blur', minimize);
    };
  }, [holdPreview]);

  // Unified Company Tables: group ALL rows of the same company together cleanly
  // in Google Sheet serial order, showing only non-empty columns and compact thumbnails.
  const companyTables = useMemo<CompanyUnifiedTable[]>(() => {
    const sourceOrderRows = allRows && allRows.length > 0 ? allRows : rows;
    const sheetIdxMap = new Map<string, number>();
    const companyMenusMap = new Map<string, Set<string>>();

    sourceOrderRows.forEach((r, idx) => {
      sheetIdxMap.set(r.id, idx);
      const companyName = r.category.trim() || 'সাধারণ আইটেম';
      const menu = r.menuGroup.trim();
      if (menu) {
        let set = companyMenusMap.get(companyName);
        if (!set) {
          set = new Set<string>();
          companyMenusMap.set(companyName, set);
        }
        set.add(menu);
      }
    });

    const getIdx = (row: PriceRow, fallbackIdx: number) =>
      sheetIdxMap.get(row.id) ?? fallbackIdx;

    const resolveMenu = (row: PriceRow) => {
      const m = row.menuGroup.trim();
      if (m) return m;
      const companyName = row.category.trim() || 'সাধারণ আইটেম';
      const known = companyMenusMap.get(companyName);
      if (known && known.size === 1) {
        return Array.from(known)[0];
      }
      return '';
    };

    const bucketMap = new Map<
      string,
      {
        menuGroup: string;
        productName: string;
        subCategory: string;
        earliestIdx: number;
        searchCount: number;
        lastSearchedAt: number;
        allRows: Array<{ row: PriceRow; idx: number }>;
      }
    >();

    rows.forEach((row, i) => {
      const idx = getIdx(row, i);
      const menuGroup = resolveMenu(row);
      const productName = row.category.trim() || 'সাধারণ আইটেম';
      const rawSub = row.itemName.trim();
      const subCategory = rawSub && rawSub !== productName ? rawSub : '';
      const bucketKey = `${menuGroup}::${productName}::${subCategory}`;
      const popKey = getProductGroupKey(row);
      const hist = popularCounts[popKey];
      const rowCount = hist?.count || 0;
      const rowLastAt = hist?.lastAt || 0;

      const existing = bucketMap.get(bucketKey);
      if (existing) {
        existing.allRows.push({ row, idx });
        if (idx < existing.earliestIdx) existing.earliestIdx = idx;
        if (rowCount > existing.searchCount) existing.searchCount = rowCount;
        if (rowLastAt > existing.lastSearchedAt) existing.lastSearchedAt = rowLastAt;
      } else {
        bucketMap.set(bucketKey, {
          menuGroup,
          productName,
          subCategory,
          earliestIdx: idx,
          searchCount: rowCount,
          lastSearchedAt: rowLastAt,
          allRows: [{ row, idx }],
        });
      }
    });

    const nowMs = Date.now();
    const computeSearchScore = (count: number, lastAt: number) => {
      if (count <= 0 && lastAt <= 0) return 0;
      const ageHours = lastAt > 0 ? Math.max(0, (nowMs - lastAt) / 3_600_000) : 720;
      const recencyBoost = lastAt > 0 ? 3 / (1 + ageHours / 12) : 0;
      return count + recencyBoost;
    };

    const list: CompanyUnifiedTable[] = Array.from(bucketMap.entries()).map(
      ([bucketKey, bucket]) => {
        const hasImage = bucket.allRows.some(({ row }) =>
          Boolean((row.imageUrl || '').trim())
        );
        const hasQuality = bucket.allRows.some(({ row }) =>
          Boolean(row.quality.trim())
        );
        const hasSize = bucket.allRows.some(({ row }) =>
          Boolean(row.size.trim())
        );

        const sortedRows = [...bucket.allRows]
          .sort((a, b) => {
            const qCmp = compareQualities(a.row.quality, b.row.quality);
            if (qCmp !== 0) return qCmp;
            if (hasSize && (a.row.size.trim() || b.row.size.trim())) {
              const sCmp = compareSizes(a.row.size, b.row.size);
              if (sCmp !== 0) return sCmp;
            }
            return a.idx - b.idx;
          })
          .map((entry) => entry.row);

        return {
          key: bucketKey,
          searchScore: computeSearchScore(bucket.searchCount, bucket.lastSearchedAt),
          searchCount: bucket.searchCount,
          lastSearchedAt: bucket.lastSearchedAt,
          earliestIdx: bucket.earliestIdx,
          menuGroup: bucket.menuGroup,
          productName: bucket.productName,
          hasImage,
          hasQuality,
          hasSize,
          sections: [
            {
              key: bucketKey,
              subCategory: bucket.subCategory,
              fabricNote:
                sortedRows.map((r) => r.fabricNote.trim()).find(Boolean) || '',
              earliestIdx: bucket.earliestIdx,
              rows: sortedRows,
            },
          ],
        };
      }
    );

    list.sort((a, b) => {
      if (Math.abs(b.searchScore - a.searchScore) > 0.05) {
        return b.searchScore - a.searchScore;
      }
      if (b.lastSearchedAt !== a.lastSearchedAt) {
        return b.lastSearchedAt - a.lastSearchedAt;
      }
      if (b.searchCount !== a.searchCount) {
        return b.searchCount - a.searchCount;
      }
      return a.earliestIdx - b.earliestIdx;
    });

    return list;
  }, [rows, allRows, popularCounts]);

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3.5 items-start">
        {companyTables.map((company) => {
          const sizeCellFirst = !company.hasImage && !company.hasQuality;
          const section = company.sections[0];
          const categoryName = section?.subCategory || '';
          const fabricNote = section?.fabricNote || '';

          return (
            <section
              key={company.key}
              aria-label={`${company.productName}${categoryName ? ` ${categoryName}` : ''}`}
              className="animate-fade-up bg-white dark:bg-[#222222] rounded-xl border border-slate-300 dark:border-zinc-700 shadow-md shadow-slate-200/70 dark:shadow-black/30 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200 overflow-hidden"
            >
              {/* Structured Table Head: Company (item_name) + Category (main) + Menu */}
              <div className="sg-card-header px-4 py-2 sm:py-2.5 bg-gradient-to-r from-rose-600 to-rose-500 dark:from-rose-700 dark:to-rose-600 text-white border-b border-rose-700/40 dark:border-rose-800 space-y-0.5 sm:space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 sm:gap-x-2 gap-y-0.5">
                    <h2 className="text-[14px] sm:text-base font-extrabold text-white leading-snug break-words tracking-tight">
                      {company.productName}
                    </h2>
                    {categoryName && (
                      <span className="text-[11.5px] sm:text-[13px] font-bold text-amber-100 break-words">
                        · {categoryName}
                      </span>
                    )}
                  </div>

                  {company.menuGroup && (
                    <span className="shrink-0 pt-0.5 text-[10.5px] sm:text-[11px] font-semibold text-rose-100 whitespace-nowrap">
                      {company.menuGroup}
                    </span>
                  )}
                </div>

                {fabricNote && (
                  <div className="pt-1 border-t border-white/15 text-[10.5px] sm:text-[11px] font-medium text-rose-100/95 break-words">
                    {fabricNote}
                  </div>
                )}
              </div>

              {/* Compact Mobile-First Table Body */}
              <div className="w-full">
                <table className="w-full table-auto text-[11.5px] sm:text-[13px] border-collapse">
                  <thead>
                    <tr className="sg-table-head bg-slate-100 dark:bg-zinc-900 border-b border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 text-[10.5px] sm:text-xs font-bold">
                      {company.hasImage && (
                        <th className="py-1.5 pl-4 pr-2 text-left w-[1%] whitespace-nowrap">
                          ছবি
                        </th>
                      )}
                      {company.hasQuality && (
                        <th
                          className={`py-1.5 ${
                            company.hasImage ? 'px-2' : 'pl-4 pr-2'
                          } text-left`}
                        >
                          কোয়ালিটি
                        </th>
                      )}
                      {company.hasSize && (
                        <th
                          className={`py-1.5 ${
                            sizeCellFirst
                              ? 'w-[32%] pl-4 pr-2 text-center whitespace-nowrap'
                              : 'px-2 text-center whitespace-nowrap'
                          }`}
                        >
                          সাইজ
                        </th>
                      )}
                      <th
                        className={`py-1.5 px-2 text-center whitespace-nowrap ${
                          !company.hasQuality
                            ? company.hasSize
                              ? 'w-[34%]'
                              : 'w-1/2'
                            : ''
                        }`}
                      >
                        ডজন দাম
                      </th>
                      <th
                        className={`py-1.5 pl-2 pr-2.5 text-center whitespace-nowrap ${
                          !company.hasQuality
                            ? company.hasSize
                              ? 'w-[34%]'
                              : 'w-1/2'
                            : ''
                        }`}
                      >
                        পিস দাম
                      </th>
                      <th className="py-1.5 pl-4 sm:pl-6 pr-3.5 sm:pr-4 text-right w-[1%] whitespace-nowrap text-[10px] sm:text-[11px] font-semibold text-slate-400 dark:text-zinc-500">
                        হিসাব
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 dark:divide-zinc-700/80 tabular-nums">
                    {section.rows.map((row) => {
                      const rowImg = (row.imageUrl || '').trim();
                      const previewTitle = [
                        company.productName,
                        section.subCategory,
                        row.size ? `সাইজ ${row.size}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <tr
                          key={row.id}
                          className={`odd:bg-white even:bg-sky-50 dark:odd:bg-[#222222] dark:even:bg-[#2c313a] hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-colors ${
                            row.stockStatus === 'out' ? 'opacity-60' : ''
                          }`}
                        >
                          {company.hasImage && (
                            <td className="py-1.5 pl-4 pr-2 align-middle w-[1%] whitespace-nowrap">
                              {rowImg ? (
                                <ProductThumbnail
                                  src={rowImg}
                                  alt={previewTitle}
                                  onHoldStart={(resolvedUrl) =>
                                    setHoldPreview({
                                      url: resolvedUrl,
                                      title: previewTitle,
                                      subtitle: company.menuGroup || undefined,
                                    })
                                  }
                                  onHoldEnd={() => setHoldPreview(null)}
                                />
                              ) : null}
                            </td>
                          )}

                          {company.hasQuality && (
                            <td
                              className={`py-1.5 align-middle text-slate-800 dark:text-zinc-200 font-medium break-words ${
                                company.hasImage ? 'px-2' : 'pl-4 pr-2'
                              }`}
                            >
                              {row.quality}
                            </td>
                          )}

                          {company.hasSize && (
                            <td
                              className={`py-1.5 align-middle font-bold text-slate-900 dark:text-white whitespace-nowrap ${
                                sizeCellFirst
                                  ? 'w-[32%] pl-4 pr-2 text-center'
                                  : 'px-2 text-center'
                              }`}
                            >
                              <span>{row.size}</span>
                              {row.stockStatus === 'low' && (
                                <span className="text-[9.5px] font-medium text-amber-600 dark:text-amber-400 ml-1">
                                  · কম
                                </span>
                              )}
                              {row.stockStatus === 'out' && (
                                <span className="text-[9.5px] font-medium text-red-600 dark:text-red-400 ml-1">
                                  · শেষ
                                </span>
                              )}
                            </td>
                          )}

                          <td
                            className={`py-1.5 px-2 align-middle text-center font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap ${
                              !company.hasQuality
                                ? company.hasSize
                                  ? 'w-[34%]'
                                  : 'w-1/2'
                                : ''
                            }`}
                          >
                            {row.dozenPrice > 0 ? formatTaka(row.dozenPrice) : ''}
                          </td>

                          <td
                            className={`py-1.5 pl-2 pr-2.5 align-middle text-center font-semibold text-slate-800 dark:text-zinc-100 whitespace-nowrap ${
                              !company.hasQuality
                                ? company.hasSize
                                  ? 'w-[34%]'
                                  : 'w-1/2'
                                : ''
                            }`}
                          >
                            {row.piecePrice > 0 ? formatTaka(row.piecePrice) : ''}
                          </td>

                          <td className="py-1 pl-4 sm:pl-6 pr-3.5 sm:pr-4 align-middle text-right w-[1%] whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onAddToEstimate(row, 'dozen')}
                              title="দর হিসাবে যোগ করুন"
                              aria-label={`${previewTitle} হিসাবে যোগ করুন`}
                              className="inline-flex items-center justify-center w-6 h-6 rounded-full text-slate-400 dark:text-zinc-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 active:scale-90 transition-all"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* Hold-Only Image Preview Overlay (opens on long press, minimizes immediately on release) */}
      {holdPreview && (
        <div
          className="no-callout fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={holdPreview.title}
          onPointerUp={() => setHoldPreview(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div className="animate-modal-pop max-w-lg w-full bg-white dark:bg-[#222222] rounded-2xl overflow-hidden shadow-2xl border border-slate-700 pointer-events-none">
            <div className="px-4 py-2 bg-rose-600 text-white flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold truncate">{holdPreview.title}</span>
              {holdPreview.subtitle && (
                <span className="text-[11px] text-rose-100 shrink-0">
                  {holdPreview.subtitle}
                </span>
              )}
            </div>
            <div className="bg-black flex items-center justify-center max-h-[70vh]">
              <img
                src={holdPreview.url}
                alt={holdPreview.title}
                draggable={false}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain select-none"
              />
            </div>
            <div className="px-4 py-2 bg-slate-900 text-center text-[11px] font-semibold text-zinc-300">
              ছেড়ে দিলে ছবি ছোট হয়ে যাবে
            </div>
          </div>
        </div>
      )}
    </>
  );
};
