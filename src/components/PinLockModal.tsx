import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert, X } from 'lucide-react';
import { PinVerificationResult, verifyAccessPin } from '../utils/pinAuth';
import { convertToBnDigit } from '../utils/searchEngine';

interface PinLockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUnlock: (result: PinVerificationResult) => void;
}

const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;
const LOCK_STATE_KEY = 'sujan_pin_lock_state_v1';

function readLockState(): { failed: number; cooldownUntil: number } {
  try {
    const raw = sessionStorage.getItem(LOCK_STATE_KEY);
    if (!raw) return { failed: 0, cooldownUntil: 0 };
    const parsed = JSON.parse(raw);
    return {
      failed: Number(parsed?.failed) || 0,
      cooldownUntil: Number(parsed?.cooldownUntil) || 0,
    };
  } catch {
    return { failed: 0, cooldownUntil: 0 };
  }
}

function writeLockState(failed: number, cooldownUntil: number): void {
  try {
    sessionStorage.setItem(LOCK_STATE_KEY, JSON.stringify({ failed, cooldownUntil }));
  } catch {
    // ignore
  }
}

export const PinLockModal: React.FC<PinLockModalProps> = ({
  isOpen,
  onClose,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedCount, setFailedCount] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const saved = readLockState();
    const remainSec = Math.max(0, Math.ceil((saved.cooldownUntil - Date.now()) / 1000));
    setFailedCount(remainSec > 0 ? 0 : saved.failed);
    setCooldownLeft(remainSec);
    setPin('');
    setShowPin(false);
    setErrorMsg('');
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      setCooldownLeft((prev) => {
        const next = prev <= 1 ? 0 : prev - 1;
        if (next === 0) writeLockState(0, 0);
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownLeft]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownLeft > 0) return;

    if (!pin.trim()) {
      setErrorMsg('অনুগ্রহ করে পিন নম্বর লিখুন');
      return;
    }

    const result = verifyAccessPin(pin);
    if (result.valid) {
      writeLockState(0, 0);
      setFailedCount(0);
      setErrorMsg('');
      setPin('');
      onUnlock(result);
      return;
    }

    const nextFailed = failedCount + 1;
    setPin('');
    if (nextFailed >= MAX_ATTEMPTS) {
      const until = Date.now() + COOLDOWN_SECONDS * 1000;
      writeLockState(0, until);
      setCooldownLeft(COOLDOWN_SECONDS);
      setFailedCount(0);
      setErrorMsg('');
    } else {
      writeLockState(nextFailed, 0);
      setFailedCount(nextFailed);
      setErrorMsg(
        `ভুল পিন! সঠিক পিন দিন (${convertToBnDigit(MAX_ATTEMPTS - nextFailed)} বার বাকি)`
      );
    }
    inputRef.current?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="animate-modal-pop w-full max-w-sm rounded-2xl bg-white dark:bg-[#262626] p-5 shadow-2xl border border-slate-200 dark:border-zinc-700">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="pin-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white leading-tight"
              >
                সেটিংস সুরক্ষিত আছে
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                শুধুমাত্র অনুমোদিত পিন দিয়ে প্রবেশ করুন
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="admin-pin-input"
              className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              সিকিউরিটি পিন
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="admin-pin-input"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                disabled={cooldownLeft > 0}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="পিন নম্বর লিখুন..."
                className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm sm:text-base font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? 'পিন লুকান' : 'পিন দেখুন'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-700 transition-colors"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {cooldownLeft > 0 && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-700 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                অনেকবার ভুল পিন দিয়েছেন। {convertToBnDigit(cooldownLeft)} সেকেন্ড পর আবার চেষ্টা করুন।
              </span>
            </div>
          )}

          {errorMsg && cooldownLeft === 0 && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {errorMsg}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 active:scale-[0.98] transition-all"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={cooldownLeft > 0}
              className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold active:scale-[0.98] transition-all disabled:opacity-50"
            >
              আনলক করুন
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
