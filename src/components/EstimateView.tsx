import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Minus,
  Plus,
  Printer,
  Share2,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { EstimateLine, PriceRow, SheetConfig } from '../types/pricelist';
import { generateMemoPdfFile, PaperSize } from '../utils/memoPdf';
import { convertToBnDigit, formatTaka } from '../utils/searchEngine';

interface EstimateViewProps {
  lines: EstimateLine[];
  allRows: PriceRow[];
  config: SheetConfig;
  onUpdateLine: (lineId: string, patch: Partial<EstimateLine>) => void;
  onRemoveLine: (lineId: string) => void;
  onClearLines: () => void;
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const PAPER_SIZE_OPTIONS: Array<{
  id: PaperSize;
  title: string;
  desc: string;
}> = [
  { id: 'a4', title: 'A4', desc: 'স্ট্যান্ডার্ড ফুল পেজ' },
  { id: 'a5', title: 'A5', desc: 'মাঝারি মেমো পেজ' },
  { id: 'pos80', title: '80mm POS', desc: 'থার্মাল রশিদ' },
];

export const EstimateView: React.FC<EstimateViewProps> = ({
  lines,
  allRows,
  config,
  onUpdateLine,
  onRemoveLine,
  onClearLines,
}) => {
  const [copied, setCopied] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>('a4');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<'share' | 'download' | null>(null);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);

  const netTotal = useMemo(
    () =>
      lines.reduce(
        (acc, line) => acc + Math.round(line.qty * line.unitPrice * 100) / 100,
        0
      ),
    [lines]
  );

  const totalPieces = useMemo(
    () =>
      lines.reduce(
        (acc, line) => acc + (line.unit === 'dozen' ? line.qty * 12 : line.qty),
        0
      ),
    [lines]
  );

  const todayBn = useMemo(
    () =>
      new Date().toLocaleDateString('bn-BD', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    []
  );

  const flashStatus = (msg: string) => {
    setPdfStatus(msg);
    setTimeout(() => {
      setPdfStatus((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  // Pure, clean plain-text bill (zero icons, zero markdown symbols, zero clutter)
  const buildPlainMemoText = () => {
    const headerLines = [
      config.shopName?.trim() || 'সুজন গার্মেন্টস',
      `তারিখ: ${todayBn}`,
    ];

    const itemLines = lines.map((l, idx) => {
      const details = [l.quality ? l.quality : '', l.size ? `সাইজ ${l.size}` : '']
        .filter(Boolean)
        .join(', ');
      const unitLabel = l.unit === 'dozen' ? 'ডজন' : 'পিস';
      const lineTotal = Math.round(l.qty * l.unitPrice * 100) / 100;
      const itemLabel = details ? `${l.itemName} (${details})` : l.itemName;
      return `${convertToBnDigit(idx + 1)}. ${itemLabel} - ${convertToBnDigit(l.qty)} ${unitLabel} × ${formatTaka(l.unitPrice)} = ${formatTaka(lineTotal)}`;
    });

    const footerLines = [
      `মোট আইটেম: ${convertToBnDigit(lines.length)} টি (${convertToBnDigit(Math.round(totalPieces))} পিস)`,
      `সর্বমোট বিল: ${formatTaka(netTotal)}`,
    ];

    return [...headerLines, '', ...itemLines, '', ...footerLines].join('\n');
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopy = async () => {
    const ok = await copyTextSafely(buildPlainMemoText());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSharePdf = async () => {
    if (lines.length === 0 || pdfBusy) return;
    setPdfBusy('share');
    try {
      const { file, blob, fileName } = await generateMemoPdfFile(lines, config, paperSize);
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        try {
          await nav.share({
            files: [file],
            title: `${config.shopName || 'সুজন গার্মেন্টস'} - ক্যাশ মেমো`,
          });
          flashStatus('PDF শেয়ার সম্পন্ন হয়েছে');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      triggerBlobDownload(blob, fileName);
      flashStatus('PDF ডাউনলোড হয়েছে — পছন্দের অ্যাপে পাঠান');
    } catch {
      flashStatus('PDF তৈরি করা যায়নি');
    } finally {
      setPdfBusy(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (lines.length === 0 || pdfBusy) return;
    setPdfBusy('download');
    try {
      const { blob, fileName } = await generateMemoPdfFile(lines, config, paperSize);
      triggerBlobDownload(blob, fileName);
      setPdfModalOpen(false);
      flashStatus(`${paperSize.toUpperCase()} PDF ডাউনলোড হয়েছে`);
    } catch {
      flashStatus('PDF ডাউনলোড করা যায়নি');
    } finally {
      setPdfBusy(null);
    }
  };

  const handlePrintWithSize = () => {
    const styleId = 'sujan-dynamic-page-size';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    const pageCss =
      paperSize === 'a5'
        ? '@page { size: A5 portrait; margin: 8mm; }'
        : paperSize === 'pos80'
        ? '@page { size: 80mm auto; margin: 3mm; }'
        : '@page { size: A4 portrait; margin: 10mm; }';

    styleEl.textContent = pageCss;
    setPdfModalOpen(false);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const ownerAddressLine = [config.shopOwner, config.shopAddress]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="animate-fade-up space-y-2.5">
      {lines.length === 0 ? (
        <div className="bg-white dark:bg-[#242424] p-7 sm:p-9 rounded-2xl border border-slate-200 dark:border-zinc-800 text-center space-y-2 shadow-xs max-w-xl mx-auto">
          <ShoppingBag className="w-9 h-9 text-rose-300 dark:text-zinc-600 mx-auto" />
          <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-zinc-100">
            দর হিসাব ও ক্যাশ মেমো খালি আছে
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
            মূল্য তালিকা থেকে যেকোনো পণ্যের ডান পাশে <strong>+</strong> বাটনে চাপ দিলে তা এখানে যোগ হবে।
          </p>
        </div>
      ) : (
        <div className="print-only-area bg-white dark:bg-[#222222] rounded-xl border border-slate-300 dark:border-zinc-700 shadow-md shadow-slate-200/70 dark:shadow-black/30 overflow-hidden max-w-2xl mx-auto">
          {/* Compact Top Action & Summary Strip */}
          <div className="no-print px-3 py-1.5 bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-slate-600 dark:text-zinc-300 tabular-nums truncate">
              {convertToBnDigit(lines.length)} টি আইটেম · {convertToBnDigit(Math.round(totalPieces))} পিস · {todayBn}
            </span>
            <button
              type="button"
              onClick={onClearLines}
              className="inline-flex items-center gap-1 font-bold text-red-600 dark:text-red-400 hover:underline shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              সব মুছুন
            </button>
          </div>

          {/* Compact Shop Memo Title */}
          <div className="px-3 py-2 bg-gradient-to-b from-rose-50/80 to-white dark:from-rose-950/25 dark:to-[#222222] border-b border-rose-500/70 text-center">
            <h2 className="text-base sm:text-lg font-extrabold text-rose-600 dark:text-rose-400 tracking-tight leading-tight">
              {config.shopName || 'সুজন গার্মেন্টস'}
            </h2>
            {ownerAddressLine && (
              <p className="text-[10px] sm:text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                {ownerAddressLine}
              </p>
            )}
          </div>

          {/* Compact Scroll-Friendly Item List */}
          <div className="divide-y divide-slate-200 dark:divide-zinc-700/80">
            {lines.map((line, idx) => {
              const rowRef = allRows.find((r) => r.id === line.rowId);
              const lineTotal = Math.round(line.qty * line.unitPrice * 100) / 100;
              const subDetails = [
                line.quality ? line.quality : '',
                line.size ? `সাইজ ${line.size}` : '',
                `${formatTaka(line.unitPrice)}/${line.unit === 'dozen' ? 'ডজন' : 'পিস'}`,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div
                  key={line.lineId}
                  className="odd:bg-white even:bg-sky-50/70 dark:odd:bg-[#222222] dark:even:bg-[#2a2f37] px-3 sm:px-4 py-1.5 sm:py-2 space-y-1"
                >
                  {/* Line 1: Serial + Name + Delete */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[12.5px] sm:text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                        <span className="text-rose-600 dark:text-rose-400 mr-1 tabular-nums">
                          {convertToBnDigit(idx + 1)}.
                        </span>
                        {line.itemName}
                      </div>
                      <div className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-zinc-400 leading-tight mt-0.5 break-words">
                        {subDetails}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveLine(line.lineId)}
                      title="বাদ দিন"
                      aria-label="আইটেম বাদ দিন"
                      className="no-print w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Line 2: Compact Unit + Qty Stepper + Total */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <div className="no-print flex items-center rounded-md border border-slate-300 dark:border-zinc-700 overflow-hidden text-[10.5px] font-bold shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (!rowRef) return;
                            onUpdateLine(line.lineId, {
                              unit: 'dozen',
                              unitPrice: rowRef.dozenPrice,
                            });
                          }}
                          className={`px-1.5 py-0.5 transition-colors ${
                            line.unit === 'dozen'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                          }`}
                        >
                          ডজন
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!rowRef) return;
                            onUpdateLine(line.lineId, {
                              unit: 'piece',
                              unitPrice: rowRef.piecePrice,
                            });
                          }}
                          className={`px-1.5 py-0.5 transition-colors ${
                            line.unit === 'piece'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                          }`}
                        >
                          পিস
                        </button>
                      </div>

                      <div className="no-print flex items-center gap-0.5 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md p-0.5 tabular-nums shrink-0">
                        <button
                          type="button"
                          aria-label="পরিমাণ কমান"
                          onClick={() =>
                            onUpdateLine(line.lineId, {
                              qty: Math.max(0.5, line.qty - (line.unit === 'dozen' ? 0.5 : 1)),
                            })
                          }
                          className="w-5.5 h-5.5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-7 text-center text-[11px] font-bold text-slate-900 dark:text-white">
                          {convertToBnDigit(line.qty)}
                        </span>
                        <button
                          type="button"
                          aria-label="পরিমাণ বাড়ান"
                          onClick={() =>
                            onUpdateLine(line.lineId, {
                              qty: line.qty + (line.unit === 'dozen' ? 0.5 : 1),
                            })
                          }
                          className="w-5.5 h-5.5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <span className="hidden print:inline text-[10px] text-slate-600">
                        {convertToBnDigit(line.qty)} {line.unit === 'dozen' ? 'ডজন' : 'পিস'}
                      </span>
                    </div>

                    <div className="text-[13px] sm:text-sm font-extrabold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                      {formatTaka(lineTotal)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Compact Total & 3 Clean Actions */}
          <div className="p-2.5 sm:px-4 sm:py-3 bg-slate-50 dark:bg-zinc-900/90 border-t border-slate-300 dark:border-zinc-700 space-y-2 tabular-nums">
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-rose-600 text-white">
              <span className="text-xs sm:text-sm font-bold">সর্বমোট বিল</span>
              <span className="text-base sm:text-lg font-extrabold">{formatTaka(netTotal)}</span>
            </div>

            {pdfStatus && (
              <div className="no-print text-center text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {pdfStatus}
              </div>
            )}

            <div className="no-print grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={handleSharePdf}
                disabled={pdfBusy !== null}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap"
              >
                {pdfBusy === 'share' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                PDF শেয়ার
              </button>

              <button
                type="button"
                onClick={() => setPdfModalOpen(true)}
                disabled={pdfBusy !== null}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-slate-900 dark:bg-zinc-700 hover:opacity-90 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold transition-opacity whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                ডাউনলোড / প্রিন্ট
              </button>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-100 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? 'কপি হয়েছে' : 'টেক্সট কপি'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paper Size Selection + PDF Download / Print Modal */}
      {pdfModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="পেপার সাইজ ও PDF অপশন"
          onClick={() => setPdfModalOpen(false)}
        >
          <div
            className="animate-modal-pop w-full max-w-sm bg-white dark:bg-[#222222] rounded-2xl border border-slate-200 dark:border-zinc-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-rose-600 text-white flex items-center justify-between">
              <span className="text-sm font-bold">পেপার সাইজ ও প্রিন্ট / PDF</span>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                aria-label="বন্ধ করুন"
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-600 dark:text-zinc-300">
                  পেপার সাইজ নির্বাচন করুন:
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {PAPER_SIZE_OPTIONS.map((opt) => {
                    const active = paperSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaperSize(opt.id)}
                        className={`p-2 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-600 text-rose-700 dark:text-rose-300 shadow-xs'
                            : 'bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.title}</div>
                        <div className="text-[10px] opacity-80 mt-0.5 leading-tight">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={pdfBusy !== null}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                >
                  {pdfBusy === 'download' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  PDF ডাউনলোড
                </button>

                <button
                  type="button"
                  onClick={handlePrintWithSize}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs font-bold transition-opacity"
                >
                  <Printer className="w-4 h-4" />
                  প্রিন্ট করুন
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
