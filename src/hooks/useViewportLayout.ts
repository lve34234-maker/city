import { useCallback, useEffect, useState } from 'react';

export type UiLayoutPreference = 'auto' | 'sidebar' | 'dock';
export type ViewportOrientation = 'portrait' | 'square' | 'landscape' | 'ultrawide';

export interface ViewportLayoutState {
  width: number;
  height: number;
  aspectRatio: number;
  orientation: ViewportOrientation;
  isNarrow: boolean;
  isShort: boolean;
  isVerySmall: boolean;
  shouldAutoSidebar: boolean;
  useSidebar: boolean;
  canFitBottomRightEye: boolean;
  preference: UiLayoutPreference;
  setPreference: (pref: UiLayoutPreference) => void;
}

const LAYOUT_PREF_KEY = 'k_city_ui_layout_pref_v1';
const LAYOUT_CHANGE_EVENT = 'k-city-ui-layout-pref-change';

function readStoredPreference(): UiLayoutPreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(LAYOUT_PREF_KEY);
    if (raw === 'auto' || raw === 'sidebar' || raw === 'dock') return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  const vv = window.visualViewport;
  const width = Math.max(320, Math.round(vv?.width ?? window.innerWidth));
  const height = Math.max(320, Math.round(vv?.height ?? window.innerHeight));
  return { width, height };
}

function classifyOrientation(aspectRatio: number): ViewportOrientation {
  if (aspectRatio < 0.92) return 'portrait';
  if (aspectRatio < 1.25) return 'square';
  if (aspectRatio > 2.05) return 'ultrawide';
  return 'landscape';
}

export function useViewportLayout(): ViewportLayoutState {
  const [size, setSize] = useState(readViewportSize);
  const [preference, setPreferenceState] = useState<UiLayoutPreference>(readStoredPreference);

  useEffect(() => {
    let rafId = 0;

    const handleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const next = readViewportSize();
        setSize((prev) =>
          prev.width === next.width && prev.height === next.height ? prev : next
        );
      });
    };

    const handlePrefEvent = (e: Event) => {
      const custom = e as CustomEvent<UiLayoutPreference>;
      if (custom.detail === 'auto' || custom.detail === 'sidebar' || custom.detail === 'dock') {
        setPreferenceState(custom.detail);
      } else {
        setPreferenceState(readStoredPreference());
      }
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.addEventListener(LAYOUT_CHANGE_EVENT, handlePrefEvent);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.removeEventListener(LAYOUT_CHANGE_EVENT, handlePrefEvent);
    };
  }, []);

  const setPreference = useCallback((nextPref: UiLayoutPreference) => {
    setPreferenceState(nextPref);
    try {
      window.localStorage.setItem(LAYOUT_PREF_KEY, nextPref);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent<UiLayoutPreference>(LAYOUT_CHANGE_EVENT, { detail: nextPref }));
  }, []);

  const aspectRatio = size.width / Math.max(1, size.height);
  const orientation = classifyOrientation(aspectRatio);
  const isNarrow = size.width < 960;
  const isShort = size.height < 640;
  const isVerySmall = size.width < 520 || size.height < 480;
  const shouldAutoSidebar = isNarrow || size.height < 610 || aspectRatio < 1.02;

  const useSidebar =
    preference === 'sidebar' ? true : preference === 'dock' ? false : shouldAutoSidebar;

  const canFitBottomRightEye = !useSidebar && size.width >= 1400;

  return {
    width: size.width,
    height: size.height,
    aspectRatio,
    orientation,
    isNarrow,
    isShort,
    isVerySmall,
    shouldAutoSidebar,
    useSidebar,
    canFitBottomRightEye,
    preference,
    setPreference,
  };
}
