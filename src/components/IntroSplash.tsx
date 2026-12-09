import React, { useCallback, useEffect, useRef, useState } from 'react';

interface IntroSplashProps {
  onComplete: () => void;
}

type SplashPhase = 'init' | 'reveal' | 'exit';

export const IntroSplash: React.FC<IntroSplashProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<SplashPhase>('init');
  const [imgReady, setImgReady] = useState(false);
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
    const fallback = window.setTimeout(() => setImgReady(true), 350);
    return () => window.clearTimeout(fallback);
  }, []);

  useEffect(() => {
    if (!imgReady) return;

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
  }, [imgReady, triggerExit]);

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
        className="relative w-[min(58vw,270px)] h-[min(58vw,270px)] rounded-full overflow-hidden bg-black shadow-2xl"
      >
        <img
          src="/assets/aistudio/image_78f64ff1.png"
          alt="6·3 도시 파괴 시뮬레이터 로고"
          referrerPolicy="no-referrer"
          onLoad={() => setImgReady(true)}
          onError={() => setImgReady(true)}
          className="w-full h-full object-cover scale-[1.03] pointer-events-none"
        />
      </div>

      <span className="mt-8 text-xs tracking-wider text-white/45">
        클릭하여 건너뛰기
      </span>
    </div>
  );
};
