import React from 'react';
import {
  Car,
  Crosshair,
  Flame,
  LayoutPanelLeft,
  Monitor,
  Moon,
  PanelBottom,
  Play,
  Skull,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../engine/sound';
import { UiLayoutPreference, useViewportLayout } from '../hooks/useViewportLayout';
import {
  GameSettings,
  GraphicsQuality,
  SoundChannelId,
  SoundChannelSettings,
  ThemeMode,
} from '../types/city';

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

const SOUND_CHANNELS: Array<{
  id: SoundChannelId;
  label: string;
  desc: string;
  accent: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'explosion',
    label: '폭발 · 건물 붕괴음',
    desc: '미사일, 핵폭탄, 운석, 화산, 건물 붕괴',
    accent: 'accent-orange-500',
    icon: <Flame className="w-3.5 h-3.5 text-orange-500" />,
  },
  {
    id: 'laser',
    label: '레이저 · 에너지음',
    desc: '궤도 이온 레이저, 레일건, 플라즈마, EMP',
    accent: 'accent-cyan-500',
    icon: <Zap className="w-3.5 h-3.5 text-cyan-500" />,
  },
  {
    id: 'gunfire',
    label: '총기 · 근접 타격음',
    desc: '1인칭 권총, 저격총, 샷건, 미니건, 주먹',
    accent: 'accent-amber-500',
    icon: <Crosshair className="w-3.5 h-3.5 text-amber-500" />,
  },
  {
    id: 'creature',
    label: '좀비 · 괴수음',
    desc: '좀비 감염·신음, 고질라·무한다이노 포효, 백룸 괴물',
    accent: 'accent-lime-500',
    icon: <Skull className="w-3.5 h-3.5 text-lime-500" />,
  },
  {
    id: 'vehicle',
    label: '자동차 · 자연재해음',
    desc: '자동차 경적·주행·충돌, 지진·태풍·쓰나미',
    accent: 'accent-sky-500',
    icon: <Car className="w-3.5 h-3.5 text-sky-500" />,
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onChange,
  onClose,
}) => {
  const viewport = useViewportLayout();

  if (!isOpen) return null;

  const setTheme = (theme: ThemeMode) => onChange({ ...settings, theme });
  const setQuality = (graphicsQuality: GraphicsQuality) =>
    onChange({ ...settings, graphicsQuality });

  const updateChannel = (channel: SoundChannelId, val: number) => {
    const nextChannels: SoundChannelSettings = {
      ...settings.soundChannels,
      [channel]: Math.max(0, Math.min(1, val)),
    };
    onChange({ ...settings, soundChannels: nextChannels });
  };

  const layoutOptions: Array<{
    id: UiLayoutPreference;
    label: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'auto',
      label: '화면 비율 자동 맞춤',
      desc: '창이 좁거나 낮으면 자동으로 사이드바 UI 전환',
      icon: <Monitor className="w-4 h-4 text-sky-400" />,
    },
    {
      id: 'sidebar',
      label: '항상 사이드바 UI',
      desc: '왼쪽 서랍형 사이드바로 모든 조작 정리',
      icon: <LayoutPanelLeft className="w-4 h-4 text-orange-400" />,
    },
    {
      id: 'dock',
      label: '항상 하단 도크 UI',
      desc: '하단 중앙 가로형 컨트롤 패널 유지',
      icon: <PanelBottom className="w-4 h-4 text-emerald-400" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl bg-white dark:bg-[#0f1420] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">설정 (Settings)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              빛 반사, 세부 효과음(폭발·레이저·좀비·자동차), 화면 테마 및 3D 그래픽 품질을 조절합니다.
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

        <div className="p-4 sm:p-5 space-y-5 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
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

          {/* Sound Master & Category Channels */}
          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                {settings.soundMuted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-sky-500" />
                )}
                <span>전체 소리</span>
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
                  {settings.soundMuted ? '음소거 해제' : '전체 음소거'}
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

            {/* Per-category Sound Mixer */}
            <div className="rounded-xl bg-slate-50 dark:bg-[#141a28] border border-slate-200 dark:border-white/10 p-3 space-y-3">
              <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                카테고리별 세부 소리 조절
              </div>
              {SOUND_CHANNELS.map((ch) => {
                const value = settings.soundChannels?.[ch.id] ?? 1;
                const pct = Math.round(value * 100);
                const disabled = settings.soundMuted;
                return (
                  <div key={ch.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                          {ch.icon}
                          <span>{ch.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {ch.desc}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono-tabular text-[11px] font-bold w-9 text-right text-slate-600 dark:text-slate-300">
                          {pct === 0 ? '끔' : `${pct}%`}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => updateChannel(ch.id, pct > 0 ? 0 : 1)}
                          className="p-1 rounded-md bg-white dark:bg-[#1c2436] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 cursor-pointer"
                          title={pct > 0 ? `${ch.label} 끄기` : `${ch.label} 켜기`}
                        >
                          {pct === 0 ? (
                            <VolumeX className="w-3.5 h-3.5 text-red-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={disabled || pct === 0}
                          onClick={() => soundEngine.playChannelPreview(ch.id)}
                          className="flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-white dark:bg-[#1c2436] border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:border-orange-400 disabled:opacity-40 cursor-pointer"
                          title="소리 미리듣기"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>테스트</span>
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={disabled}
                      value={pct}
                      onChange={(e) => updateChannel(ch.id, Number(e.target.value) / 100)}
                      className={`w-full h-1.5 ${ch.accent} disabled:opacity-40 cursor-pointer`}
                    />
                  </div>
                );
              })}
            </div>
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
          {/* Responsive UI Layout Mode */}
          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <LayoutPanelLeft className="w-4 h-4 text-orange-500" />
                <span>화면 비율 · UI 안정화 모드</span>
              </div>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {viewport.width}×{viewport.height} · {viewport.useSidebar ? '사이드바 활성' : '하단 UI 활성'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {layoutOptions.map((opt) => {
                const active = viewport.preference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => viewport.setPreference(opt.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-orange-500/12 border-orange-500 text-slate-900 dark:text-white'
                        : 'bg-slate-50 dark:bg-[#141a28] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      {opt.icon}
                      <span>{opt.label}</span>
                    </div>
                    <div className="text-[10px] opacity-75 mt-1 leading-snug">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-white/10 flex justify-end bg-slate-50 dark:bg-[#0a0e18] shrink-0">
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
