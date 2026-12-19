import React, { useEffect } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  PhoneCall,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';

interface SetupGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenSettings,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="নতুন ইউজার সম্পূর্ণ সেটআপ গাইড"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-2xl max-h-[90vh] bg-white dark:bg-[#222222] rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="sg-card-header px-4 sm:px-5 py-3.5 bg-gradient-to-r from-rose-600 to-rose-500 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                নতুন ইউজার সম্পূর্ণ সেটআপ গাইড
              </h2>
              <p className="text-[11px] text-rose-100 truncate">
                গুগল শিট, ছবি, অফলাইন ও অ্যাপ ইনস্টল করার সহজ ধাপসমূহ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="গাইড বন্ধ করুন"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Steps */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-200 leading-relaxed">
          {/* Step 1 */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center shrink-0">
                ১
              </span>
              <FileSpreadsheet className="w-4 h-4 text-rose-600 shrink-0" />
              <span>গুগল শিট তৈরি ও কলাম সাজানো</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-zinc-300 pl-1">
              <li>
                Google Sheets-এ একটি নতুন শিট খুলে নিচের ট্যাবের নাম দিন{' '}
                <strong className="text-slate-900 dark:text-white">Products</strong>।
              </li>
              <li>
                প্রথম সারিতে কলামগুলোর নাম লিখুন:{' '}
                <code className="px-1 py-0.5 rounded bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px]">
                  menu, item_name, category, size, dozen_price, piece_price, quality, note, image, stock
                </code>
              </li>
              <li>
                সেটিংস থেকে <strong>স্যাম্পল শিট টেমপ্লেট (.CSV)</strong> ডাউনলোড করে সরাসরি Google Sheets-এ Import করলেও সব কলাম অটো তৈরি হয়ে যাবে।
              </li>
              <li>
                শিটের ডানদিকে <strong>Share → General access → Anyone with the link (Viewer)</strong> চালু রাখুন।
              </li>
            </ul>
          </div>

          {/* Step 2 */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center shrink-0">
                ২
              </span>
              <ImageIcon className="w-4 h-4 text-rose-600 shrink-0" />
              <span>প্রোডাক্টের ছবি (Google Drive) যোগ করা</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-zinc-300 pl-1">
              <li>Google Drive-এ প্রোডাক্টের ছবি আপলোড করে Share থেকে <strong>Anyone with the link → Viewer</strong> দিন।</li>
              <li>ছবির লিংকটি কপি করে শিটের <strong>image</strong> কলামে বা অ্যাপের নতুন প্রোডাক্ট ফর্মে পেস্ট করুন।</li>
              <li>যেসব আইটেমে ছবির লিংক থাকবে, সেগুলো অটোমেটিক ছবিসহ সুন্দর কার্ড আকারে দাম দেখাবে।</li>
            </ul>
          </div>

          {/* Step 3 */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center shrink-0">
                ৩
              </span>
              <RefreshCw className="w-4 h-4 text-rose-600 shrink-0" />
              <span>শিটের সাথে অ্যাপ কানেক্ট করা (২টি পদ্ধতি)</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-zinc-300 pl-1">
              <li>
                <strong>পদ্ধতি ১ (সহজ শিট লিংক):</strong> শুধু Google Sheet-এর লিংক সেটিংসে বসিয়ে <em>কানেকশন সেভ ও লাইভ ডাটা আনুন</em> চাপুন। শিট বদলালেই অ্যাপে লাইভ আপডেট হবে।
              </li>
              <li>
                <strong>পদ্ধতি ২ (Apps Script ২-মুখী সিঙ্ক):</strong> Google Sheet-এর <em>Extensions → Apps Script</em>-এ গিয়ে সেটিংস থেকে কপি করা কোড পেস্ট করুন, <em>Deploy → Web app (Who has access: Anyone)</em> দিন এবং পাওয়া URL-টি সেটিংসে সেভ করুন। এতে অ্যাপ থেকেই দাম বদলানো ও নতুন প্রোডাক্ট যোগ করলে সরাসরি শিটে সেভ হবে।
              </li>
            </ul>
          </div>

          {/* Step 4 */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center shrink-0">
                ৪
              </span>
              <WifiOff className="w-4 h-4 text-rose-600 shrink-0" />
              <span>অফলাইন ব্যবহার, অটো-আপডেট ও মোবাইল অ্যাপ ইনস্টল</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-zinc-300 pl-1">
              <li>একবার লোড হওয়ার পর ইন্টারনেট না থাকলেও আপনি ও আপনার ক্রেতারা অফলাইনে সব দাম, ছবি ও দর হিসাব ব্যবহার করতে পারবেন।</li>
              <li>মোবাইল বা পিসি পুনরায় <strong>অনলাইনে (Online)</strong> এলেই গুগল শিট থেকে নতুন দাম অটোমেটিক আপডেট হয়ে যাবে।</li>
              <li>
                <strong>অ্যাপ ইনস্টল:</strong> সেটিংসের ভেতরে থাকা <Download className="w-3 h-3 inline text-rose-600" /> <strong>অ্যাপ ইনস্টল করুন</strong> বাটনে চাপলেই মোবাইলের হোম স্ক্রিনে মূল অ্যাপের মতো ইনস্টল হয়ে যাবে।
              </li>
            </ul>
          </div>

          {/* Step 5 */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-slate-200 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center shrink-0">
                ৫
              </span>
              <Lock className="w-4 h-4 text-rose-600 shrink-0" />
              <span>পিন নিরাপত্তা ও টিম অ্যাক্সেস</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-300 pl-1">
              সেটিংস পেজ পিন দিয়ে সুরক্ষিত। সেটিংস থেকে বের হলে বা ব্যাক করলে অটো লক হয়ে যায়। প্রধান অ্যাডমিন চাইলে সেটিংসের ভেতর থেকে স্টাফ বা ম্যানেজারের জন্য আলাদা পিন তৈরি বা বাতিল করতে পারবেন এবং নিজের অ্যাডমিন পিন পরিবর্তন করতে পারবেন।
            </p>
          </div>

          {/* Helpline Callout */}
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                সেটআপ বা যেকোনো সমস্যায় সরাসরি যোগাযোগ করুন
              </div>
              <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                হেল্পলাইন: +8801816311351
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="tel:+8801816311351"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100/70 transition-colors"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                কল করুন
              </a>
              <a
                href="https://wa.me/8801816311351"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-zinc-900/70 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-end gap-2 shrink-0">
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
            >
              সেটিংস খুলুন
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 text-xs font-bold transition-colors"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
};
