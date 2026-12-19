import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import {
  isTwoStepEnabled,
  PinVerificationResult,
  RemotePinAuth,
  resetMasterPinWithRecovery,
  verifyAccessPin,
  verifyTwoStepCode,
} from '../utils/pinAuth';
import { convertToBnDigit } from '../utils/searchEngine';

export interface ServerPinCheckResult {
  supported: boolean;
  valid: boolean;
  twoStepRequired?: boolean;
  message?: string;
}

export interface SettingsSessionAuth {
  pin: string;
  twoStepCode?: string;
}

interface PinLockModalProps {
  isOpen: boolean;
  isOnline?: boolean;
  isCheckingOnline?: boolean;
  onlineError?: string | null;
  shopPinAuth?: { salt: string; hash: string; label?: string } | null;
  onClose: () => void;
  onRetryOnlineCheck?: () => void;
  onVerifyServerPin?: (
    pin: string,
    twoStepCode?: string,
    checkTwoStep?: boolean
  ) => Promise<ServerPinCheckResult>;
  onUnlock: (result: PinVerificationResult, sessionAuth?: SettingsSessionAuth) => void;
  onRecoveryReset?: (
    recoveryCode: string,
    newPlainPin: string,
    pinAuth: RemotePinAuth
  ) => Promise<boolean>;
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
  isOnline = true,
  isCheckingOnline = false,
  onlineError = null,
  shopPinAuth,
  onClose,
  onRetryOnlineCheck,
  onVerifyServerPin,
  onUnlock,
  onRecoveryReset,
}) => {
  const [mode, setMode] = useState<'login' | 'recovery'>('login');
  const [step, setStep] = useState<1 | 2>(1);
  const [pendingPin, setPendingPin] = useState<string>('');
  const [pendingResult, setPendingResult] = useState<PinVerificationResult | null>(null);
  const [twoStepRequired, setTwoStepRequired] = useState(false);

  const [pin, setPin] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPin, setNewPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    setMode('login');
    setStep(1);
    setPendingPin('');
    setPendingResult(null);
    setTwoStepRequired(isTwoStepEnabled());
    setPin('');
    setRecoveryCode('');
    setNewPin('');
    setIsSubmitting(false);
    setShowPin(false);
    setErrorMsg('');
  }, [isOpen]);

  // Refresh 2FA indicator once live online check finishes
  useEffect(() => {
    if (isOpen && !isCheckingOnline && step === 1) {
      setTwoStepRequired(isTwoStepEnabled());
      if (!onlineError && isOnline) {
        const timer = setTimeout(() => inputRef.current?.focus(), 60);
        return () => clearTimeout(timer);
      }
    }
  }, [isOpen, isCheckingOnline, onlineError, isOnline, step]);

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

  const isLockedOut = !isOnline || isCheckingOnline || Boolean(onlineError);

  const registerFailure = (label: string, serverMessage?: string) => {
    const nextFailed = failedCount + 1;
    if (mode === 'login') setPin('');
    else setRecoveryCode('');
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
        serverMessage
          ? `${serverMessage} (${convertToBnDigit(MAX_ATTEMPTS - nextFailed)} বার বাকি)`
          : `ভুল ${label}! সঠিক কোড দিন (${convertToBnDigit(MAX_ATTEMPTS - nextFailed)} বার বাকি)`
      );
    }
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setErrorMsg('সেটিংস শুধুমাত্র অনলাইনে খোলা যাবে — ইন্টারনেট চালু করুন');
      return;
    }
    if (isCheckingOnline || onlineError) return;
    if (cooldownLeft > 0 || isSubmitting) return;

    if (mode === 'recovery') {
      if (!recoveryCode.trim()) {
        setErrorMsg('রিকভারি পিন লিখুন');
        return;
      }
      if (newPin.trim().length < 4) {
        setErrorMsg('নতুন অ্যাডমিন পিন কমপক্ষে ৪ অক্ষরের হতে হবে');
        return;
      }
      setIsSubmitting(true);
      try {
        const res = resetMasterPinWithRecovery(recoveryCode, newPin);
        if (!res.ok || !res.pinAuth) {
          registerFailure('রিকভারি পিন');
          return;
        }
        writeLockState(0, 0);
        setFailedCount(0);
        setErrorMsg('');
        const usedCode = recoveryCode.trim();
        const plainNewPin = newPin.trim();
        if (onRecoveryReset) {
          const ok = await onRecoveryReset(usedCode, plainNewPin, res.pinAuth);
          if (!ok) {
            setErrorMsg('সার্ভারে নতুন পিন সেভ হয়নি — ইন্টারনেট বা নতুন Apps Script (v4) চেক করে আবার চেষ্টা করুন');
            return;
          }
        }
        setRecoveryCode('');
        setNewPin('');
        onUnlock(
          { valid: true, isMaster: true, label: 'প্রধান অ্যাডমিন' },
          { pin: plainNewPin }
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!pin.trim()) {
      setErrorMsg(
        step === 1 ? 'অনুগ্রহ করে প্রধান অ্যাডমিন পিন লিখুন' : '২য় ধাপের ভেরিফিকেশন কোড লিখুন'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (step === 1) {
        const enteredPin = pin;
        // 1) Prefer live server-side verification (Apps Script v3) so old cached PINs ALWAYS fail!
        if (onVerifyServerPin) {
          const srv = await onVerifyServerPin(enteredPin, undefined, false);
          if (srv.supported) {
            if (!srv.valid) {
              registerFailure('পিন', srv.message);
              return;
            }
            writeLockState(0, 0);
            setFailedCount(0);
            setErrorMsg('');
            setPin('');
            if (srv.twoStepRequired) {
              setTwoStepRequired(true);
              setPendingPin(enteredPin);
              setPendingResult({ valid: true, isMaster: true, label: 'প্রধান অ্যাডমিন' });
              setStep(2);
              setShowPin(false);
              setTimeout(() => inputRef.current?.focus(), 60);
              return;
            }
            onUnlock(
              { valid: true, isMaster: true, label: 'প্রধান অ্যাডমিন' },
              { pin: enteredPin }
            );
            return;
          }
        }

        // 2) Fallback: check against freshly fetched live GitHub / Apps Script hash
        const result = verifyAccessPin(enteredPin, shopPinAuth);
        if (result.valid) {
          writeLockState(0, 0);
          setFailedCount(0);
          setErrorMsg('');
          setPin('');
          if (twoStepRequired && result.isMaster) {
            setPendingPin(enteredPin);
            setPendingResult(result);
            setStep(2);
            setShowPin(false);
            setTimeout(() => inputRef.current?.focus(), 60);
            return;
          }
          onUnlock(result, { pin: enteredPin });
          return;
        }
        registerFailure('পিন');
        return;
      }

      // Step 2: verify 2nd layer security code
      const enteredCode = pin;
      const verifiedMasterPin = pendingPin;
      if (onVerifyServerPin && verifiedMasterPin) {
        const srv = await onVerifyServerPin(verifiedMasterPin, enteredCode, true);
        if (srv.supported) {
          if (!srv.valid) {
            registerFailure('ভেরিফিকেশন কোড', srv.message);
            return;
          }
          writeLockState(0, 0);
          setFailedCount(0);
          setErrorMsg('');
          setPin('');
          setPendingPin('');
          setPendingResult(null);
          setStep(1);
          onUnlock(
            { valid: true, isMaster: true, label: 'প্রধান অ্যাডমিন' },
            { pin: verifiedMasterPin, twoStepCode: enteredCode }
          );
          return;
        }
      }

      if (verifyTwoStepCode(enteredCode) && pendingResult) {
        writeLockState(0, 0);
        setFailedCount(0);
        setErrorMsg('');
        setPin('');
        const finalResult = pendingResult;
        setPendingPin('');
        setPendingResult(null);
        setStep(1);
        onUnlock(finalResult, { pin: verifiedMasterPin, twoStepCode: enteredCode });
        return;
      }

      registerFailure('ভেরিফিকেশন কোড');
    } finally {
      setIsSubmitting(false);
    }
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
              {mode === 'recovery' ? (
                <KeyRound className="w-5 h-5" />
              ) : step === 2 ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2
                id="pin-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white leading-tight"
              >
                {mode === 'recovery'
                  ? 'রিকভারি দিয়ে পিন রিসেট'
                  : step === 2
                    ? '২য় ধাপের ভেরিফিকেশন'
                    : 'সেটিংস সুরক্ষিত আছে'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {mode === 'recovery'
                  ? 'রিকভারি পিন যাচাই করে নতুন অ্যাডমিন পিন সেট করুন'
                  : step === 2
                    ? 'অ্যাডমিন নিশ্চিত করতে ২য় নিরাপত্তা কোড দিন'
                    : twoStepRequired
                      ? 'অনলাইন-অনলি ও টু-স্টেপ চালু আছে · ধাপ ১/২'
                      : 'শুধুমাত্র অনলাইনে প্রধান অ্যাডমিন পিন দিয়ে খুলবে'}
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

        {/* Live Online Security Status */}
        {isCheckingOnline && (
          <div className="mb-3.5 flex items-center gap-2 p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-xs font-semibold text-sky-800 dark:text-sky-200">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>লাইভ সার্ভার থেকে পিন নিরাপত্তা যাচাই হচ্ছে...</span>
          </div>
        )}

        {!isOnline && (
          <div className="mb-3.5 flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>সেটিংস শুধুমাত্র অনলাইনে কাজ করে। ইন্টারনেট চালু করে আবার চেষ্টা করুন।</span>
          </div>
        )}

        {isOnline && !isCheckingOnline && onlineError && (
          <div className="mb-3.5 space-y-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{onlineError}</span>
            </div>
            {onRetryOnlineCheck && (
              <button
                type="button"
                onClick={onRetryOnlineCheck}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                আবার যাচাই করুন
              </button>
            )}
          </div>
        )}

        {mode === 'login' && twoStepRequired && (
          <div className="flex items-center gap-2 mb-3.5 text-[11px] font-bold">
            <span
              className={`flex-1 py-1 px-2.5 rounded-lg text-center ${
                step === 1
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {step === 2 ? '✓ ধাপ ১: পিন সঠিক' : 'ধাপ ১: সিকিউরিটি পিন'}
            </span>
            <span
              className={`flex-1 py-1 px-2.5 rounded-lg text-center ${
                step === 2
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
              }`}
            >
              ধাপ ২: ভেরিফাই কোড
            </span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {mode === 'login' ? (
            <div>
              <label
                htmlFor="admin-pin-input"
                className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                {step === 2 ? '২য় ধাপের ভেরিফিকেশন কোড' : 'প্রধান অ্যাডমিন পিন'}
              </label>
              <div className="relative">
                <input
                  ref={inputRef}
                  id="admin-pin-input"
                  type={showPin ? 'text' : 'password'}
                  inputMode={step === 2 ? 'text' : 'numeric'}
                  autoComplete="off"
                  value={pin}
                  disabled={isLockedOut || cooldownLeft > 0 || isSubmitting}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={step === 2 ? 'ভেরিফিকেশন কোড লিখুন...' : 'পিন নম্বর লিখুন...'}
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm sm:text-base font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'কোড লুকান' : 'কোড দেখুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-700 transition-colors"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="recovery-pin-input"
                  className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  রিকভারি পিন
                </label>
                <div className="relative">
                  <input
                    ref={inputRef}
                    id="recovery-pin-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="off"
                    value={recoveryCode}
                    disabled={isLockedOut || cooldownLeft > 0 || isSubmitting}
                    onChange={(e) => {
                      setRecoveryCode(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="রিকভারি পিন লিখুন..."
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'কোড লুকান' : 'কোড দেখুন'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-700 transition-colors"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="recovery-new-pin-input"
                  className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  নতুন প্রধান অ্যাডমিন পিন (কমপক্ষে ৪ অক্ষর)
                </label>
                <input
                  id="recovery-new-pin-input"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={newPin}
                  disabled={isLockedOut || cooldownLeft > 0 || isSubmitting}
                  onChange={(e) => {
                    setNewPin(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="নতুন পিন দিন..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm font-semibold tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 disabled:opacity-60"
                />
              </div>
            </div>
          )}

          {cooldownLeft > 0 && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-700 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                অনেকবার ভুল চেষ্টা করেছেন। {convertToBnDigit(cooldownLeft)} সেকেন্ড পর আবার চেষ্টা করুন।
              </span>
            </div>
          )}

          {errorMsg && cooldownLeft === 0 && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{errorMsg}</p>
          )}

          <div className="flex gap-2 pt-1">
            {mode === 'recovery' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setStep(1);
                  setRecoveryCode('');
                  setNewPin('');
                  setErrorMsg('');
                  setTimeout(() => inputRef.current?.focus(), 60);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 active:scale-[0.98] transition-all"
              >
                <ArrowLeft className="w-4 h-4" />
                পিছনে
              </button>
            ) : step === 2 ? (
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setPendingPin('');
                  setPendingResult(null);
                  setPin('');
                  setErrorMsg('');
                  setTimeout(() => inputRef.current?.focus(), 60);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 active:scale-[0.98] transition-all"
              >
                <ArrowLeft className="w-4 h-4" />
                পিছনে
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-sm font-bold hover:bg-slate-200 dark:hover:bg-zinc-700 active:scale-[0.98] transition-all"
              >
                বাতিল
              </button>
            )}
            <button
              type="submit"
              disabled={isLockedOut || cooldownLeft > 0 || isSubmitting}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold active:scale-[0.98] transition-all disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'recovery'
                ? isSubmitting
                  ? 'রিসেট হচ্ছে...'
                  : 'রিসেট ও আনলক'
                : step === 2
                  ? isSubmitting
                    ? 'যাচাই হচ্ছে...'
                    : 'যাচাই ও আনলক'
                  : isSubmitting
                    ? 'যাচাই হচ্ছে...'
                    : twoStepRequired
                      ? 'পরবর্তী ধাপ'
                      : 'আনলক করুন'}
            </button>
          </div>

          {mode === 'login' && step === 1 && (
            <button
              type="button"
              disabled={isLockedOut}
              onClick={() => {
                setMode('recovery');
                setPin('');
                setErrorMsg('');
                setShowPin(false);
                setTimeout(() => inputRef.current?.focus(), 60);
              }}
              className="w-full pt-1 text-center text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-50"
            >
              পিন ভুলে গেছেন? রিকভারি দিয়ে রিসেট করুন
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
