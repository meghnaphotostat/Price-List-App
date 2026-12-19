import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Mic, Search, Sparkles, X } from 'lucide-react';
import { PriceRow } from '../types/pricelist';
import {
  getSimilarSuggestions,
  pickBestVoiceTranscript,
} from '../utils/searchEngine';

interface SearchFilterBarProps {
  query: string;
  onQueryChange: (val: string) => void;
  onSuggestionPicked?: (val: string) => void;
  allRows: PriceRow[];
  selectedMenu: string;
  selectedSubCategory: string;
  onClearFilter: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [altIdx: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  query,
  onQueryChange,
  onSuggestionPicked,
  allRows,
  selectedMenu,
  selectedSubCategory,
  onClearFilter,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'error'>('idle');
  const [voiceMsg, setVoiceMsg] = useState('');
  const [voiceAlts, setVoiceAlts] = useState<string[]>([]);
  const [isScrolled, setIsScrolled] = useState(false);
  const [introPopDone, setIntroPopDone] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setIntroPopDone(true), 620);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 64);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleScrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const similarSuggestions = useMemo(() => {
    if (!query.trim()) return [];
    return getSimilarSuggestions(allRows, query, 8);
  }, [allRows, query]);

  const handleVoiceSearch = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceState('error');
      setVoiceMsg('এই ব্রাউজারে ভয়েস সার্চ সাপোর্ট নেই');
      setTimeout(() => setVoiceState('idle'), 2600);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setVoiceState('idle');
      return;
    }

    const recognition = new SpeechRec();
    recognitionRef.current = recognition;
    recognition.lang = 'bn-BD';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 6;

    recognition.onstart = () => {
      setVoiceState('listening');
      setVoiceAlts([]);
      setVoiceMsg('শুনছি... বাংলা বা ইংরেজিতে যেকোনো নাম বলুন');
    };

    recognition.onresult = (event) => {
      const altTexts: string[] = [];
      let interimText = '';
      let isFinalAny = false;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          isFinalAny = true;
          for (let a = 0; a < res.length; a++) {
            const t = res[a]?.transcript?.trim();
            if (t && !altTexts.includes(t)) {
              altTexts.push(t);
            }
          }
        } else {
          const t = res[0]?.transcript?.trim();
          if (t) interimText += ` ${t}`;
        }
      }

      if (isFinalAny && altTexts.length > 0) {
        const chosen = pickBestVoiceTranscript(allRows, altTexts);
        onQueryChange(chosen);
        onSuggestionPicked?.(chosen);
        setVoiceAlts(
          altTexts.filter((a) => a.toLowerCase() !== chosen.toLowerCase()).slice(0, 3)
        );
        setVoiceMsg(`খুঁজছি: ${chosen}`);
      } else if (interimText.trim()) {
        const next = interimText.trim();
        onQueryChange(next);
        setVoiceMsg(`শুনছি: ${next}`);
      }
    };

    recognition.onerror = (e) => {
      setVoiceState('error');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setVoiceMsg('মাইক্রোফোনের অনুমতি দিন');
      } else if (e.error === 'no-speech') {
        setVoiceMsg('কিছু শোনা যায়নি, আবার বলুন');
      } else {
        setVoiceMsg('ভয়েস সার্চ করা যায়নি');
      }
      setTimeout(() => setVoiceState('idle'), 2500);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setTimeout(() => setVoiceState('idle'), 1400);
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceState('error');
      setVoiceMsg('ভয়েস সার্চ শুরু করা যায়নি');
    }
  };

  const inputRightPadding =
    query && isScrolled
      ? 'pr-32'
      : isScrolled
        ? 'pr-24'
        : query
          ? 'pr-22'
          : 'pr-13';

  return (
    <section
      aria-label="সার্চ"
      className={`sticky top-[66px] sm:top-[72px] z-30 space-y-2 transition-all duration-300 ease-out ${
        isScrolled ? 'pt-0.5' : ''
      }`}
    >
      {/* Crisp Full-Opacity Floating Search + Voice + Scroll-to-Top Up Arrow */}
      <div
        className={`relative rounded-xl transition-all duration-300 ease-out ${
          isScrolled
            ? 'animate-search-float shadow-lg shadow-slate-900/12 dark:shadow-black/50 ring-1 ring-rose-500/20 dark:ring-rose-400/20'
            : !introPopDone
              ? 'animate-ios-search-pop'
              : ''
        }`}
      >
        <Search className="w-4 h-4 text-slate-400 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            if (voiceAlts.length > 0) setVoiceAlts([]);
          }}
          placeholder="যেকোনো ভাষায় খুঁজুন: লন্ডন, cornel, মারজান, ট্রাউজার, 24..."
          aria-label="মূল্য তালিকা সার্চ"
          className={`w-full pl-10 ${inputRightPadding} py-3 text-sm sm:text-base rounded-xl border bg-white dark:bg-[#262626] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition-all duration-200 ${
            isScrolled
              ? 'border-slate-300 dark:border-zinc-600'
              : 'border-slate-200 dark:border-zinc-700 shadow-xs'
          } ${
            voiceState === 'listening' ? 'ring-2 ring-rose-500 border-rose-500' : ''
          }`}
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                setVoiceAlts([]);
                inputRef.current?.focus();
              }}
              title="সার্চ মুছুন"
              aria-label="সার্চ মুছুন"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-600 active:scale-90 transition-all duration-150"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleVoiceSearch}
            title="ভয়েস সার্চ"
            aria-label="ভয়েস সার্চ"
            className={`w-9 h-9 rounded-lg flex items-center justify-center active:scale-90 transition-all duration-200 ${
              voiceState === 'listening'
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50'
            }`}
          >
            <Mic className="w-4 h-4" />
          </button>

          {isScrolled && (
            <button
              type="button"
              onClick={handleScrollToTop}
              title="একদম উপরে যান"
              aria-label="একদম উপরে যান"
              className="animate-modal-pop w-9 h-9 rounded-lg flex items-center justify-center bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-rose-600 dark:hover:bg-rose-500 dark:hover:text-white active:scale-90 transition-all duration-200 shadow-xs"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {voiceState !== 'idle' && voiceMsg && (
        <div
          aria-live="polite"
          className={`animate-fade-up text-xs font-medium px-1 ${
            voiceState === 'error' ? 'text-red-600 dark:text-red-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {voiceMsg}
        </div>
      )}

      {/* Smart Similar & Related Suggestions shown alongside active search / voice search */}
      {query.trim().length > 0 && (similarSuggestions.length > 0 || voiceAlts.length > 0) && (
        <div className="animate-fade-up bg-white/95 dark:bg-[#242424]/95 backdrop-blur-md rounded-xl border border-slate-200/90 dark:border-zinc-800 px-3 py-2 space-y-1.5 shadow-md">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-zinc-400">
            <Sparkles className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>সম্পর্কিত ও কাছাকাছি সাজেশন:</span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {voiceAlts.map((alt) => (
              <button
                key={`alt-${alt}`}
                type="button"
                onClick={() => {
                  onQueryChange(alt);
                  onSuggestionPicked?.(alt);
                  setVoiceAlts([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:border-amber-400 whitespace-nowrap shrink-0 transition-colors"
              >
                {alt}
              </button>
            ))}

            {similarSuggestions.map((item) => (
              <button
                key={item.query}
                type="button"
                onClick={() => {
                  onQueryChange(item.query);
                  onSuggestionPicked?.(item.query);
                  setVoiceAlts([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300 text-slate-700 dark:text-zinc-200 hover:text-rose-700 dark:hover:text-rose-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!query.trim() && (selectedMenu !== 'ALL' || selectedSubCategory !== 'ALL') && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 text-xs">
          <span className="font-semibold text-rose-700 dark:text-rose-300 truncate">
            ফিল্টার:{' '}
            {[
              selectedMenu !== 'ALL' ? selectedMenu : '',
              selectedSubCategory !== 'ALL' ? selectedSubCategory : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <button
            type="button"
            onClick={onClearFilter}
            className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            সব দেখুন
          </button>
        </div>
      )}
    </section>
  );
};
