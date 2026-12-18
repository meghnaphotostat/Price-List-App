import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Share2,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { EstimateLine, PriceRow, SheetConfig } from '../types/pricelist';
import { convertToBnDigit, formatTaka } from '../utils/searchEngine';

interface EstimateViewProps {
  lines: EstimateLine[];
  allRows: PriceRow[];
  config: SheetConfig;
  onUpdateLine: (lineId: string, patch: Partial<EstimateLine>) => void;
  onRemoveLine: (lineId: string) => void;
  onClearLines: () => void;
}

export const EstimateView: React.FC<EstimateViewProps> = ({
  lines,
  allRows,
  config,
  onUpdateLine,
  onRemoveLine,
  onClearLines,
}) => {
  const [copied, setCopied] = useState(false);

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

  const buildMemoText = () => {
    const headerLines = [
      `*${config.shopName || 'সুজন গার্মেন্টস'}*`,
      config.shopOwner ? config.shopOwner : '',
      config.shopAddress ? config.shopAddress : '',
      `তারিখ: ${todayBn}`,
      '━━━━━━━━━━━━━━',
      '📋 *ক্যাশ মেমো ও দর হিসাব*',
      '━━━━━━━━━━━━━━',
    ].filter(Boolean);

    const itemLines = lines.map((l, idx) => {
      const details = [l.quality ? l.quality : '', l.size ? `সাইজ ${l.size}` : '']
        .filter(Boolean)
        .join(', ');
      const unitLabel = l.unit === 'dozen' ? 'ডজন' : 'পিস';
      const lineTotal = Math.round(l.qty * l.unitPrice * 100) / 100;
      return [
        `${convertToBnDigit(idx + 1)}. *${l.itemName}*${details ? ` (${details})` : ''}`,
        `   ${convertToBnDigit(l.qty)} ${unitLabel} × ${formatTaka(l.unitPrice)} = *${formatTaka(lineTotal)}*`,
      ].join('\n');
    });

    const footerLines = [
      '━━━━━━━━━━━━━━',
      `মোট আইটেম: ${convertToBnDigit(lines.length)} টি (${convertToBnDigit(Math.round(totalPieces))} পিস)`,
      `*সর্বমোট বিল: ${formatTaka(netTotal)}*`,
      '━━━━━━━━━━━━━━',
    ];

    return [...headerLines, ...itemLines, ...footerLines].join('\n');
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to textarea copy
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
    const ok = await copyTextSafely(buildMemoText());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async () => {
    const text = buildMemoText();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${config.shopName || 'সুজন গার্মেন্টস'} - ক্যাশ মেমো`,
          text,
        });
        return;
      } catch (err) {
        // Ignore user cancel; fallback only if share actually failed
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const whatsappHref = useMemo(() => {
    if (lines.length === 0) return '#';
    return `https://wa.me/?text=${encodeURIComponent(buildMemoText())}`;
  }, [lines, config, todayBn, totalPieces, netTotal]);

  return (
    <section className="animate-fade-up space-y-3">
      {lines.length === 0 ? (
        <div className="bg-white dark:bg-[#242424] p-8 sm:p-10 rounded-2xl border border-slate-200 dark:border-zinc-800 text-center space-y-2.5 shadow-xs">
          <ShoppingBag className="w-10 h-10 text-rose-300 dark:text-zinc-600 mx-auto" />
          <h2 className="text-base font-bold text-slate-800 dark:text-zinc-100">
            ক্যাশ মেমো ও দর হিসাব খালি আছে
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
            মূল্য তালিকা থেকে যেকোনো প্রোডাক্টের সাইজের পাশে <strong>+</strong> বাটনে চাপ দিলে তা সরাসরি এই মেমোতে যোগ হয়ে যাবে।
          </p>
        </div>
      ) : (
        <div className="print-only-area bg-white dark:bg-[#222222] rounded-2xl border border-slate-300 dark:border-zinc-700 shadow-md shadow-slate-200/70 dark:shadow-black/30 overflow-hidden max-w-3xl mx-auto">
          {/* Top Memo Action Bar */}
          <div className="no-print px-3.5 sm:px-5 py-2.5 bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-600 dark:text-zinc-300">
              ক্যাশ মেমো ও দর হিসাব ({convertToBnDigit(lines.length)} টি আইটেম)
            </span>
            <button
              type="button"
              onClick={onClearLines}
              className="inline-flex items-center gap-1 text-xs font-bold text-red-600 dark:text-red-400 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              সব মুছুন
            </button>
          </div>

          {/* Authentic Shop Cash Memo Header */}
          <div className="px-4 sm:px-6 pt-4 pb-3.5 bg-gradient-to-b from-rose-50/90 to-white dark:from-rose-950/30 dark:to-[#222222] border-b-2 border-rose-600 text-center space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 tracking-tight">
              {config.shopName || 'সুজন গার্মেন্টস'}
            </h2>
            {config.shopOwner && (
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                {config.shopOwner}
              </p>
            )}
            {config.shopAddress && (
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {config.shopAddress}
              </p>
            )}
            <div className="pt-1.5 flex items-center justify-between text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-zinc-300 border-t border-rose-200/80 dark:border-zinc-800 mt-2">
              <span>ক্যাশ মেমো / দর হিসাব</span>
              <span className="tabular-nums">তারিখ: {todayBn}</span>
            </div>
          </div>

          {/* Memo Line Items Table */}
          <div className="divide-y divide-slate-200 dark:divide-zinc-700/80">
            {/* Column Headers */}
            <div className="hidden sm:grid sm:grid-cols-[28px_1fr_auto_auto_84px_32px] gap-2 px-5 py-2 bg-slate-100 dark:bg-zinc-900 text-[11px] font-bold text-slate-600 dark:text-zinc-400 border-b border-slate-200 dark:border-zinc-800">
              <span>নং</span>
              <span>আইটেমের বিবরণ</span>
              <span className="text-center w-24">ইউনিট</span>
              <span className="text-center w-24">পরিমাণ</span>
              <span className="text-right">মোট টাকা</span>
              <span className="no-print" />
            </div>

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
                  className="odd:bg-white even:bg-sky-50/75 dark:odd:bg-[#222222] dark:even:bg-[#2a2f37] px-3.5 sm:px-5 py-2.5 flex flex-col sm:grid sm:grid-cols-[28px_1fr_auto_auto_84px_32px] sm:items-center gap-2"
                >
                  {/* Item Description */}
                  <div className="hidden sm:block text-xs font-bold text-slate-500 dark:text-zinc-400 tabular-nums">
                    {convertToBnDigit(idx + 1)}.
                  </div>

                  <div className="min-w-0 flex items-start justify-between gap-2 sm:block">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                        <span className="sm:hidden text-rose-600 dark:text-rose-400 mr-1 tabular-nums">
                          {convertToBnDigit(idx + 1)}.
                        </span>
                        {line.itemName}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-600 dark:text-zinc-300 mt-0.5 break-words">
                        {subDetails}
                      </div>
                    </div>

                    {/* Mobile Remove button top-right */}
                    <button
                      type="button"
                      onClick={() => onRemoveLine(line.lineId)}
                      title="বাদ দিন"
                      aria-label="আইটেম বাদ দিন"
                      className="no-print sm:hidden w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Controls + Line Total */}
                  <div className="flex items-center justify-between sm:contents gap-2 pt-1 sm:pt-0">
                    {/* Dozen / Piece Switch */}
                    <div className="no-print flex items-center rounded-lg border border-slate-300 dark:border-zinc-700 overflow-hidden text-[11px] font-bold shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (!rowRef) return;
                          onUpdateLine(line.lineId, {
                            unit: 'dozen',
                            unitPrice: rowRef.dozenPrice,
                          });
                        }}
                        className={`px-2 py-1 transition-colors ${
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
                        className={`px-2 py-1 transition-colors ${
                          line.unit === 'piece'
                            ? 'bg-rose-600 text-white'
                            : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                        }`}
                      >
                        পিস
                      </button>
                    </div>

                    {/* Qty Stepper */}
                    <div className="no-print flex items-center gap-1 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-lg p-0.5 tabular-nums shrink-0">
                      <button
                        type="button"
                        aria-label="পরিমাণ কমান"
                        onClick={() =>
                          onUpdateLine(line.lineId, {
                            qty: Math.max(0.5, line.qty - (line.unit === 'dozen' ? 0.5 : 1)),
                          })
                        }
                        className="w-6.5 h-6.5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-bold text-slate-900 dark:text-white">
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
                        className="w-6.5 h-6.5 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Line Total */}
                    <div className="text-right tabular-nums ml-auto sm:ml-0">
                      <div className="text-sm font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {formatTaka(lineTotal)}
                      </div>
                      <div className="hidden print:block text-[10px] text-slate-500">
                        {convertToBnDigit(line.qty)} {line.unit === 'dozen' ? 'ডজন' : 'পিস'}
                      </div>
                    </div>

                    {/* Desktop Remove Button */}
                    <button
                      type="button"
                      onClick={() => onRemoveLine(line.lineId)}
                      title="বাদ দিন"
                      aria-label="আইটেম বাদ দিন"
                      className="no-print hidden sm:inline-flex w-8 h-8 rounded-lg items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Memo Total Summary Footer */}
          <div className="p-4 sm:px-6 bg-slate-50 dark:bg-zinc-900/90 border-t-2 border-slate-300 dark:border-zinc-700 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between text-xs sm:text-sm text-slate-600 dark:text-zinc-300">
              <span>মোট আইটেম ও পরিমাণ</span>
              <span className="font-semibold">
                {convertToBnDigit(lines.length)} টি ({convertToBnDigit(Math.round(totalPieces))} পিস)
              </span>
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-rose-600 text-white">
              <span className="text-sm sm:text-base font-bold">সর্বমোট হিসাব</span>
              <span className="text-lg sm:text-xl font-bold">{formatTaka(netTotal)}</span>
            </div>

            {/* Copy, WhatsApp, Share (Imo/Messenger/SMS), Print */}
            <div className="no-print pt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-100 text-xs sm:text-sm font-bold transition-colors"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copied ? 'কপি হয়েছে' : 'টেক্সট কপি'}
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                <Share2 className="w-4 h-4" />
                Imo / শেয়ার
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-zinc-700 hover:opacity-90 text-white text-xs sm:text-sm font-bold transition-opacity"
              >
                <Printer className="w-4 h-4" />
                প্রিন্ট / PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
