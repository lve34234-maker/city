import React from 'react';
import { Monitor, Moon, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { GameSettings, GraphicsQuality, ThemeMode } from '../types/city';

interface SettingsModalProps {
  isOpen: boolean;
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string; desc: string }> = [
  { id: 'low', label: '낮음', desc: '그림자·후처리 끄기 (최대 FPS)' },
  { id: 'medium', label: '보통', desc: '균형 해상도 · 그림자·블룸 활성' },
  { id: 'high', label: '높음', desc: '고해상도 · 풀 그림자 · HDR 블룸' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onChange,
  onClose,
}) => {
  if (!isOpen) return null;

  const setTheme = (theme: ThemeMode) => onChange({ ...settings, theme });
  const setQuality = (graphicsQuality: GraphicsQuality) =>
    onChange({ ...settings, graphicsQuality });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0f1420] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">설정 (Settings)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              빛 반사, 소리, 화면 테마 및 3D 그래픽 품질을 조절합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto custom-scrollbar">
          {/* Light Reflection / Bloom */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>빛 반사</span>
              </label>
              <span className="font-mono-tabular text-xs font-bold text-orange-600 dark:text-orange-400">
                {Math.round(settings.reflectionIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={150}
              step={5}
              value={Math.round(settings.reflectionIntensity * 100)}
              onChange={(e) =>
                onChange({ ...settings, reflectionIntensity: Number(e.target.value) / 100 })
              }
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>반사 끄기 (0%)</span>
              <span>표준 (75%)</span>
              <span>선명함 (150%)</span>
            </div>
          </div>

          {/* Sound Volume & Mute */}
          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                {settings.soundMuted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-sky-500" />
                )}
                <span>소리</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold text-slate-600 dark:text-slate-300">
                  {settings.soundMuted ? '음소거' : `${Math.round(settings.soundVolume * 100)}%`}
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, soundMuted: !settings.soundMuted })}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                    settings.soundMuted
                      ? 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300'
                      : 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                  }`}
                >
                  {settings.soundMuted ? '음소거 해제' : '음소거'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={settings.soundMuted}
              value={Math.round(settings.soundVolume * 100)}
              onChange={(e) =>
                onChange({ ...settings, soundVolume: Number(e.target.value) / 100 })
              }
              className="w-full accent-sky-500 disabled:opacity-40 cursor-pointer"
            />
          </div>

          {/* Dark Mode / Light Mode */}
          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="text-sm font-bold">화면 테마 (다크모드 · 화이트모드)</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-[#1a2234] border-orange-500 text-white'
                    : 'bg-slate-50 dark:bg-[#141a28] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-4 h-4 text-sky-400" />
                <span>다크모드</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-orange-500 border-orange-500 text-white'
                    : 'bg-slate-50 dark:bg-[#141a28] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-4 h-4 text-amber-400" />
                <span>화이트모드</span>
              </button>
            </div>
          </div>

          {/* Graphics Quality */}
          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Monitor className="w-4 h-4 text-emerald-500" />
              <span>그래픽 품질</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((q) => {
                const active = settings.graphicsQuality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuality(q.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-[#141a28] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{q.label}</div>
                    <div className="text-[10px] opacity-80 mt-0.5 leading-snug">{q.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/10 flex justify-end bg-slate-50 dark:bg-[#0a0e18]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
          >
            적용 및 닫기
          </button>
        </div>
      </div>
    </div>
  );
};
