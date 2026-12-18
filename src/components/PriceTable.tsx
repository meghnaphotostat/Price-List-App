import React, { useMemo, useState } from 'react';
import { ImageOff, Plus, X, ZoomIn } from 'lucide-react';
import { PriceRow } from '../types/pricelist';
import { getImageFallbackUrls } from '../utils/googleSheets';
import {
  compareQualities,
  compareSizes,
  formatTaka,
  getProductGroupKey,
} from '../utils/searchEngine';

interface PriceTableProps {
  rows: PriceRow[];
  popularCounts?: Record<string, number>;
  onAddToEstimate: (row: PriceRow, unit: 'dozen' | 'piece') => void;
}

interface ProductSubTable {
  key: string;
  popularityKey: string;
  popularity: number;
  menuGroup: string;
  productName: string;
  subCategory: string;
  fabricNote: string;
  imageUrl: string;
  hasQuality: boolean;
  rows: PriceRow[];
}

interface ProductImageProps {
  src: string;
  alt: string;
  onZoom: (resolvedUrl: string) => void;
}

const ProductImage: React.FC<ProductImageProps> = ({ src, alt, onZoom }) => {
  const candidates = useMemo(() => [src, ...getImageFallbackUrls(src)], [src]);
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  const activeUrl = candidates[attemptIdx] || src;

  const handleError = () => {
    if (attemptIdx + 1 < candidates.length) {
      setAttemptIdx((i) => i + 1);
    } else {
      setFailed(true);
    }
  };

  if (failed) {
    return (
      <div className="w-full aspect-[4/3] bg-slate-100 dark:bg-zinc-900 flex flex-col items-center justify-center gap-1.5 text-slate-400 dark:text-zinc-500 p-4 text-center">
        <ImageOff className="w-7 h-7" />
        <span className="text-[11px] font-medium">
          ছবি লোড হয়নি (ড্রাইভ শেয়ারিং &quot;Anyone with the link&quot; চেক করুন)
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onZoom(activeUrl)}
      aria-label={`${alt} বড় করে দেখুন`}
      className="relative w-full aspect-[4/3] bg-slate-100 dark:bg-zinc-900 overflow-hidden block group cursor-zoom-in"
    >
      <img
        src={activeUrl}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={handleError}
        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
      />
      <span className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-black/55 text-white flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
        <ZoomIn className="w-3.5 h-3.5" />
      </span>
    </button>
  );
};

export const PriceTable: React.FC<PriceTableProps> = ({
  rows,
  popularCounts = {},
  onAddToEstimate,
}) => {
  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string } | null>(
    null
  );

  // Build product buckets; split into separate photo cards if a group has multiple distinct images
  // Most-searched groups float to the very top of the dashboard automatically
  const { photoTables, plainTables } = useMemo(() => {
    const baseGroups = new Map<string, PriceRow[]>();

    for (const row of rows) {
      const productName = row.category.trim() || 'সাধারণ আইটেম';
      const subCategory = row.itemName.trim();
      const baseKey = `${row.menuGroup.trim()}::${productName}::${subCategory}`;
      const list = baseGroups.get(baseKey);
      if (list) {
        list.push(row);
      } else {
        baseGroups.set(baseKey, [row]);
      }
    }

    const allBuckets: Array<ProductSubTable & { originalIdx: number }> = [];
    let bucketIdx = 0;

    for (const [baseKey, groupRows] of baseGroups.entries()) {
      const distinctImages = Array.from(
        new Set(groupRows.map((r) => (r.imageUrl || '').trim()).filter(Boolean))
      );

      if (distinctImages.length <= 1) {
        const sharedImg = distinctImages[0] || '';
        const first = groupRows[0];
        const productName = first.category.trim() || 'সাধারণ আইটেম';
        const subCategory = first.itemName.trim();
        const fabricNote =
          groupRows.map((r) => r.fabricNote.trim()).find(Boolean) || '';
        const hasQuality = groupRows.some((r) => Boolean(r.quality.trim()));
        const popKey = getProductGroupKey(first);
        const popularity = popularCounts[popKey] || 0;

        allBuckets.push({
          key: baseKey,
          popularityKey: popKey,
          popularity,
          originalIdx: bucketIdx++,
          menuGroup: first.menuGroup.trim(),
          productName,
          subCategory,
          fabricNote,
          imageUrl: sharedImg,
          hasQuality,
          rows: [...groupRows].sort((a, b) => {
            const qCmp = compareQualities(a.quality, b.quality);
            if (qCmp !== 0) return qCmp;
            return compareSizes(a.size, b.size);
          }),
        });
      } else {
        const subMap = new Map<string, PriceRow[]>();
        for (const row of groupRows) {
          const img = (row.imageUrl || '').trim();
          const subKey = `${baseKey}::${img}`;
          const list = subMap.get(subKey);
          if (list) list.push(row);
          else subMap.set(subKey, [row]);
        }

        for (const [subKey, subRows] of subMap.entries()) {
          const first = subRows[0];
          const productName = first.category.trim() || 'সাধারণ আইটেম';
          const subCategory = first.itemName.trim();
          const fabricNote =
            subRows.map((r) => r.fabricNote.trim()).find(Boolean) || '';
          const hasQuality = subRows.some((r) => Boolean(r.quality.trim()));
          const popKey = getProductGroupKey(first);
          const popularity = popularCounts[popKey] || 0;

          allBuckets.push({
            key: subKey,
            popularityKey: popKey,
            popularity,
            originalIdx: bucketIdx++,
            menuGroup: first.menuGroup.trim(),
            productName,
            subCategory,
            fabricNote,
            imageUrl: (first.imageUrl || '').trim(),
            hasQuality,
            rows: [...subRows].sort((a, b) => {
              const qCmp = compareQualities(a.quality, b.quality);
              if (qCmp !== 0) return qCmp;
              return compareSizes(a.size, b.size);
            }),
          });
        }
      }
    }

    const byPopularity = (
      a: ProductSubTable & { originalIdx: number },
      b: ProductSubTable & { originalIdx: number }
    ) => {
      if (b.popularity !== a.popularity) return b.popularity - a.popularity;
      return a.originalIdx - b.originalIdx;
    };

    return {
      photoTables: allBuckets.filter((t) => Boolean(t.imageUrl)).sort(byPopularity),
      plainTables: allBuckets.filter((t) => !t.imageUrl).sort(byPopularity),
    };
  }, [rows, popularCounts]);

  const renderPriceRowsTable = (table: ProductSubTable) => (
    <div className="w-full">
      <table className="w-full table-auto text-[12px] sm:text-[13px] border-collapse">
        <thead>
          <tr className="bg-slate-100 dark:bg-zinc-900 border-b border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 text-[11px] sm:text-xs font-bold">
            {table.hasQuality && (
              <th className="py-1.5 pl-3 pr-1.5 text-left">কোয়ালিটি</th>
            )}
            <th
              className={`py-1.5 ${
                table.hasQuality ? 'px-1.5 text-center' : 'pl-3 pr-1.5 text-left'
              }`}
            >
              সাইজ
            </th>
            <th className="py-1.5 px-2 text-right w-[1%] whitespace-nowrap">
              ডজন দাম
            </th>
            <th className="py-1.5 px-2 text-right w-[1%] whitespace-nowrap">
              পিস দাম
            </th>
            <th className="py-1.5 pl-1.5 pr-2.5 text-right w-[1%] whitespace-nowrap">
              হিসাব
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-zinc-700/80 tabular-nums">
          {table.rows.map((row) => (
            <tr
              key={row.id}
              className={`odd:bg-white even:bg-sky-50 dark:odd:bg-[#222222] dark:even:bg-[#2c313a] hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-colors ${
                row.stockStatus === 'out' ? 'opacity-60' : ''
              }`}
            >
              {table.hasQuality && (
                <td className="py-1.5 pl-3 pr-1.5 align-middle text-slate-800 dark:text-zinc-200 font-medium break-words">
                  {row.quality || '—'}
                </td>
              )}

              <td
                className={`py-1.5 align-middle font-bold text-slate-900 dark:text-white break-words ${
                  table.hasQuality ? 'px-1.5 text-center' : 'pl-3 pr-1.5 text-left'
                }`}
              >
                <span>{row.size}</span>
                {row.stockStatus === 'low' && (
                  <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 ml-1">
                    · কম
                  </span>
                )}
                {row.stockStatus === 'out' && (
                  <span className="text-[10px] font-medium text-red-600 dark:text-red-400 ml-1">
                    · শেষ
                  </span>
                )}
              </td>

              <td className="py-1.5 px-2 align-middle text-right font-bold text-rose-600 dark:text-rose-400 w-[1%] whitespace-nowrap">
                {formatTaka(row.dozenPrice)}
              </td>

              <td className="py-1.5 px-2 align-middle text-right font-semibold text-slate-800 dark:text-zinc-100 w-[1%] whitespace-nowrap">
                {formatTaka(row.piecePrice)}
              </td>

              <td className="py-1 pl-1.5 pr-2.5 align-middle text-right w-[1%] whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onAddToEstimate(row, 'dozen')}
                  title="দর হিসাবে যোগ করুন"
                  aria-label={`${table.productName} ${table.subCategory} সাইজ ${row.size} হিসাবে যোগ করুন`}
                  className="inline-flex items-center justify-center w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-lg bg-white dark:bg-zinc-800 border border-rose-300 dark:border-zinc-600 hover:bg-rose-600 hover:border-rose-600 hover:text-white text-rose-600 dark:text-rose-400 active:scale-95 transition-all shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="space-y-4">
        {/* Pictured Product Cards (auto-generated when image/Drive link is present in sheet) */}
        {photoTables.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            {photoTables.map((table) => (
              <article
                key={table.key}
                aria-label={`${table.productName} ${table.subCategory}`}
                className="animate-fade-up bg-white dark:bg-[#222222] rounded-xl border border-slate-300 dark:border-zinc-700 shadow-md shadow-slate-200/70 dark:shadow-black/30 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200 overflow-hidden"
              >
                <ProductImage
                  src={table.imageUrl}
                  alt={`${table.productName} ${table.subCategory}`.trim()}
                  onZoom={(resolvedUrl) =>
                    setZoomedImage({
                      url: resolvedUrl,
                      title: `${table.productName}${
                        table.subCategory && table.subCategory !== table.productName
                          ? ` · ${table.subCategory}`
                          : ''
                      }`,
                    })
                  }
                />

                {/* Product Name + Details right beneath the picture */}
                <div className="px-3.5 py-2.5 bg-rose-600 dark:bg-rose-700 text-white border-y border-rose-700/40 dark:border-rose-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <h2 className="text-[15px] sm:text-base font-bold text-white leading-snug break-words">
                        {table.productName}
                      </h2>
                      {table.subCategory && table.subCategory !== table.productName && (
                        <span className="text-xs font-semibold text-rose-100 break-words">
                          {table.subCategory}
                        </span>
                      )}
                    </div>
                    {table.popularity > 0 && (
                      <span className="text-[10px] font-bold text-amber-200 whitespace-nowrap shrink-0">
                        ★ বেশি খোঁজা
                      </span>
                    )}
                  </div>
                  {(table.fabricNote || table.menuGroup) && (
                    <p className="text-[11px] text-rose-100/90 mt-0.5 break-words">
                      {[table.menuGroup, table.fabricNote].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                {renderPriceRowsTable(table)}
              </article>
            ))}
          </div>
        )}

        {/* Standard Compact Price Tables (for items without pictures) */}
        {plainTables.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {plainTables.map((table) => (
              <section
                key={table.key}
                aria-label={`${table.productName} ${table.subCategory}`}
                className="animate-fade-up bg-white dark:bg-[#222222] rounded-xl border border-slate-300 dark:border-zinc-700 shadow-md shadow-slate-200/70 dark:shadow-black/30 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200 overflow-hidden"
              >
                <div className="px-3.5 py-2 bg-rose-600 dark:bg-rose-700 text-white border-b border-rose-700/40 dark:border-rose-800">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <h2 className="text-[15px] sm:text-base font-bold text-white leading-snug break-words">
                        {table.productName}
                      </h2>
                      {table.subCategory && table.subCategory !== table.productName && (
                        <span className="text-xs font-semibold text-rose-100 break-words">
                          {table.subCategory}
                        </span>
                      )}
                      {table.fabricNote && (
                        <span className="text-[11px] text-rose-100/85 break-words">
                          · {table.fabricNote}
                        </span>
                      )}
                    </div>
                    {table.popularity > 0 && (
                      <span className="text-[10px] font-bold text-amber-200 whitespace-nowrap shrink-0">
                        ★ বেশি খোঁজা
                      </span>
                    )}
                  </div>
                </div>

                {renderPriceRowsTable(table)}
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Full Image Zoom Lightbox */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={zoomedImage.title}
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="animate-modal-pop relative max-w-2xl w-full bg-white dark:bg-[#222222] rounded-2xl overflow-hidden shadow-2xl border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-rose-600 text-white flex items-center justify-between gap-2">
              <span className="text-sm font-bold truncate">{zoomedImage.title}</span>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                aria-label="ছবি বন্ধ করুন"
                className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <img
                src={zoomedImage.url}
                alt={zoomedImage.title}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
