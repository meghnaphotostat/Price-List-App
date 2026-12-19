import React, { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { PriceRow, StockStatus } from '../types/pricelist';
import { normalizeImageUrl } from '../utils/googleSheets';
import { convertToEnDigit, roundMoney } from '../utils/searchEngine';

interface EntryModalProps {
  isOpen: boolean;
  editingRow: PriceRow | null;
  existingMenus: string[];
  existingCategories: string[];
  existingQualities: string[];
  onClose: () => void;
  onSave: (row: PriceRow, isEdit: boolean, originalRow?: PriceRow) => Promise<void>;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  isOpen,
  editingRow,
  existingMenus,
  existingCategories,
  existingQualities,
  onClose,
  onSave,
}) => {
  const [menuGroup, setMenuGroup] = useState('গেঞ্জি');
  const [category, setCategory] = useState('মারজান');
  const [itemName, setItemName] = useState('');
  const [quality, setQuality] = useState('');
  const [size, setSize] = useState('');
  const [dozenStr, setDozenStr] = useState('');
  const [pieceStr, setPieceStr] = useState('');
  const [fabricNote, setFabricNote] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [stockStatus, setStockStatus] = useState<StockStatus>('available');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (editingRow) {
      setMenuGroup(editingRow.menuGroup || '');
      setCategory(editingRow.category);
      setItemName(editingRow.itemName);
      setQuality(editingRow.quality);
      setSize(editingRow.size);
      setDozenStr(String(editingRow.dozenPrice));
      setPieceStr(String(editingRow.piecePrice));
      setFabricNote(editingRow.fabricNote);
      setImageUrl(editingRow.imageUrl || '');
      setStockStatus(editingRow.stockStatus);
    } else {
      setMenuGroup(existingMenus[0] || 'গেঞ্জি');
      setCategory(existingCategories[0] || 'মারজান');
      setItemName('');
      setQuality('');
      setSize('');
      setDozenStr('');
      setPieceStr('');
      setFabricNote('');
      setImageUrl('');
      setStockStatus('available');
    }
  }, [isOpen, editingRow, existingMenus, existingCategories]);

  if (!isOpen) return null;

  const handleDozenChange = (val: string) => {
    const clean = convertToEnDigit(val).replace(/[^\d.]/g, '');
    setDozenStr(clean);
    const num = roundMoney(clean);
    if (num > 0) {
      setPieceStr(String(Math.round((num / 12) * 100) / 100));
    }
  };

  const handlePieceChange = (val: string) => {
    const clean = convertToEnDigit(val).replace(/[^\d.]/g, '');
    setPieceStr(clean);
    const num = roundMoney(clean);
    if (num > 0) {
      setDozenStr(String(Math.round(num * 12 * 100) / 100));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedCategory = category.trim();
    const trimmedName = itemName.trim();
    const trimmedSize = convertToEnDigit(size).trim();
    const dozenPrice = roundMoney(dozenStr);
    const piecePrice = roundMoney(pieceStr);

    if (!trimmedCategory) {
      setErrorMsg('কোম্পানি / প্রোডাক্টের নাম লিখুন');
      return;
    }
    if (dozenPrice <= 0 && piecePrice <= 0) {
      setErrorMsg('ডজন বা পিস দাম ০-এর বেশি হতে হবে');
      return;
    }

    setSaving(true);
    try {
      const row: PriceRow = {
        id: editingRow?.id || `PRC-${Date.now().toString(36).toUpperCase()}`,
        menuGroup: menuGroup.trim(),
        category: trimmedCategory,
        itemName: trimmedName,
        quality: quality.trim(),
        size: trimmedSize,
        dozenPrice: dozenPrice > 0 ? dozenPrice : Math.round(piecePrice * 12 * 100) / 100,
        piecePrice: piecePrice > 0 ? piecePrice : Math.round((dozenPrice / 12) * 100) / 100,
        fabricNote: fabricNote.trim(),
        imageUrl: normalizeImageUrl(imageUrl),
        stockStatus,
        updatedAt: 'এইমাত্র',
      };
      await onSave(row, Boolean(editingRow), editingRow ?? undefined);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'গুগল শিটে সেভ করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="animate-modal-pop bg-white dark:bg-[#262626] w-full max-w-md rounded-2xl p-5 shadow-2xl border border-slate-200 dark:border-zinc-700 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200 dark:border-zinc-700">
          <h2 id="entry-modal-title" className="text-lg font-bold text-rose-600">
            {editingRow ? 'মূল্য আপডেট করুন' : 'নতুন আইটেম ও দাম যোগ'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 flex items-center justify-center hover:bg-rose-600 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-semibold text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              মেনু / প্রধান গ্রুপ (যেমন: গেঞ্জি, প্যান্ট)
            </label>
            <input
              type="text"
              list="menu-suggestions"
              value={menuGroup}
              onChange={(e) => setMenuGroup(e.target.value)}
              placeholder="যেমন: গেঞ্জি"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
            <datalist id="menu-suggestions">
              {existingMenus.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              কোম্পানি / প্রোডাক্ট (যেমন: মারজান, কর্নেল গোল্ড, লন্ডন বয়) *
            </label>
            <input
              type="text"
              list="cat-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
            <datalist id="cat-suggestions">
              {existingCategories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              সাব-ক্যাটাগরি / সাবটাইটেল (প্রয়োজন হলে, না থাকলে ফাঁকা)
            </label>
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="যেমন: RN, RNS (অথবা ফাঁকা)"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                কোয়ালিটি (ঐচ্ছিক)
              </label>
              <input
                type="text"
                list="quality-suggestions"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                placeholder="যেমন: ১নং বা ফাঁকা"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
              <datalist id="quality-suggestions">
                {existingQualities.map((q) => (
                  <option key={q} value={q} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                সাইজ (ঐচ্ছিক)
              </label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="যেমন: 24 বা ফাঁকা"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                ডজন দাম (৳)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={dozenStr}
                onChange={(e) => handleDozenChange(e.target.value)}
                placeholder="যেমন: 1020"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                পিস দাম (৳)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={pieceStr}
                onChange={(e) => handlePieceChange(e.target.value)}
                placeholder="যেমন: 85"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm font-bold text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                স্টক অবস্থা
              </label>
              <select
                value={stockStatus}
                onChange={(e) => setStockStatus(e.target.value as StockStatus)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="available">স্টকে আছে</option>
                <option value="low">কম আছে</option>
                <option value="out">স্টক শেষ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                কাপড় / বিবরণ
              </label>
              <input
                type="text"
                value={fabricNote}
                onChange={(e) => setFabricNote(e.target.value)}
                placeholder="যেমন: ১০০% সুতি"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              ছবির লিংক / Google Drive Link (ঐচ্ছিক)
            </label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/.../view"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs sm:text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-bold"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'সেভ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
