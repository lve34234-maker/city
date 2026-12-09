import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

type SplashPhase = 'init' | 'reveal' | 'exit';

export const IntroSplash: React.FC<IntroSplashProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<SplashPhase>('init');
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const triggerExit = useCallback(() => {
    if (completedRef.current) return;
    clearTimers();
    setPhase('exit');
    const exitId = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, 480);
    timersRef.current.push(exitId);
  }, [clearTimers]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let raf1 = 0;
    let raf2 = 0;
    let holdId = 0;

    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase((prev) => (prev === 'init' ? 'reveal' : prev));
        const holdDuration = prefersReduced ? 700 : 2400;
        holdId = window.setTimeout(() => {
          triggerExit();
        }, holdDuration);
        timersRef.current.push(holdId);
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      if (holdId) window.clearTimeout(holdId);
    };
  }, [triggerExit]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerExit]);

  const opacity = phase === 'reveal' ? 1 : 0;
  const durationMs = phase === 'exit' ? 450 : 1050;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="오프닝 로고 화면 (클릭하여 건너뛰기)"
      onClick={triggerExit}
      style={{
        opacity,
        transition: `opacity ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black cursor-pointer select-none px-6"
    >
      <div
        style={{
          transform: phase === 'reveal' ? 'scale(1)' : 'scale(0.92)',
          transition: `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }}
        className="flex flex-col items-center justify-center text-center"
      >
        <div className="relative flex flex-col items-center justify-center px-10 py-8 sm:px-14 sm:py-10 rounded-3xl border border-white/15 bg-white/[0.03] shadow-2xl">
          <div className="font-mono-tabular text-6xl sm:text-8xl font-black tracking-tighter text-white leading-none">
            6-3
          </div>

          <div className="my-4 flex items-center gap-2.5 w-32 sm:w-40">
            <span className="h-px flex-1 bg-white/25" />
            <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0" />
            <span className="h-px flex-1 bg-white/25" />
          </div>

          <p className="text-xl sm:text-3xl font-extrabold tracking-tight text-white whitespace-nowrap">
            김나윤선생님 사랑해요
          </p>
        </div>
      </div>

      <span className="mt-8 text-xs tracking-wider text-white/40">
        클릭하여 건너뛰기
      </span>
    </div>
  );
};
