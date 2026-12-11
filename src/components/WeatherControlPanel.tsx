import React from 'react';
import {
  CloudFog,
  CloudLightning,
  CloudRain,
  Droplets,
  Eye,
  Moon,
  RotateCcw,
  Snowflake,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import { WeatherCondition, WeatherState } from '../types/city';

export const DEFAULT_WEATHER_STATE: WeatherState = {
  condition: 'clear',
  intensity: 0.7,
  fogDensity: 0.1,
  windSpeed: 0.25,
};

export const WEATHER_OPTIONS: Array<{
  id: WeatherCondition;
  label: string;
  sublabel: string;
  accentClass: string;
  defaults: Omit<WeatherState, 'condition'>;
}> = [
  {
    id: 'clear',
    label: '맑음',
    sublabel: '쾌청한 시야',
    accentClass: 'text-amber-400',
    defaults: { intensity: 0.7, fogDensity: 0.08, windSpeed: 0.25 },
  },
  {
    id: 'rain',
    label: '비',
    sublabel: '빗줄기 · 물보라',
    accentClass: 'text-sky-400',
    defaults: { intensity: 0.75, fogDensity: 0.32, windSpeed: 0.45 },
  },
  {
    id: 'storm',
    label: '폭풍우',
    sublabel: '폭우 · 번개 · 천둥',
    accentClass: 'text-indigo-400',
    defaults: { intensity: 0.92, fogDensity: 0.48, windSpeed: 0.85 },
  },
  {
    id: 'snow',
    label: '눈',
    sublabel: '함박눈 · 한파',
    accentClass: 'text-cyan-300',
    defaults: { intensity: 0.74, fogDensity: 0.35, windSpeed: 0.32 },
  },
  {
    id: 'fog',
    label: '안개',
    sublabel: '짙은 해무 · 스모그',
    accentClass: 'text-slate-300',
    defaults: { intensity: 0.72, fogDensity: 0.82, windSpeed: 0.2 },
  },
];

export function WeatherIcon({
  condition,
  className = 'w-4 h-4',
}: {
  condition: WeatherCondition;
  className?: string;
}) {
  switch (condition) {
    case 'rain':
      return <CloudRain className={className} />;
    case 'storm':
      return <CloudLightning className={className} />;
    case 'snow':
      return <Snowflake className={className} />;
    case 'fog':
      return <CloudFog className={className} />;
    case 'clear':
    default:
      return <Sun className={className} />;
  }
}

interface WeatherControlPanelProps {
  isOpen: boolean;
  weather: WeatherState;
  isNight: boolean;
  onChangeWeather: (next: WeatherState) => void;
  onSetNight: (night: boolean) => void;
  onClose: () => void;
}

export const WeatherControlPanel: React.FC<WeatherControlPanelProps> = ({
  isOpen,
  weather,
  isNight,
  onChangeWeather,
  onSetNight,
  onClose,
}) => {
  if (!isOpen) return null;

  const activeMeta =
    WEATHER_OPTIONS.find((item) => item.id === weather.condition) ?? WEATHER_OPTIONS[0];

  const selectCondition = (condition: WeatherCondition) => {
    const preset = WEATHER_OPTIONS.find((item) => item.id === condition);
    if (!preset) return;
    onChangeWeather({
      condition,
      ...preset.defaults,
    });
  };

  return (
    <div
      className="fixed top-20 left-3 sm:left-4 z-30 w-[min(92vw,340px)] bg-white/96 dark:bg-[#0c1322]/96 border border-slate-200 dark:border-white/15 rounded-2xl shadow-2xl p-3.5 text-slate-900 dark:text-slate-100 pointer-events-auto"
      role="region"
      aria-label="실시간 기상 제어 패널"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/40 flex items-center justify-center shrink-0">
            <WeatherIcon
              condition={weather.condition}
              className={`w-4 h-4 ${activeMeta.accentClass}`}
            />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold tracking-tight truncate">
              실시간 기상 제어
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeMeta.label} · {isNight ? '야간' : '주간'} ({activeMeta.sublabel})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSetNight(!isNight)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#152036] dark:hover:bg-[#1e2d4a] border border-slate-200 dark:border-white/10 text-[11px] font-bold cursor-pointer transition-colors"
            title={isNight ? '주간으로 전환' : '야간으로 전환'}
          >
            {isNight ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>{isNight ? '주간' : '야간'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer transition-colors"
            aria-label="날씨 패널 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weather Condition Selector */}
      <div className="grid grid-cols-5 gap-1.5 mt-3">
        {WEATHER_OPTIONS.map((opt) => {
          const active = weather.condition === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => selectCondition(opt.id)}
              aria-pressed={active}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-500/20 border-sky-400 text-sky-700 dark:text-white shadow-sm'
                  : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#111a2d] dark:hover:bg-[#17233b] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
              title={`${opt.label} (${opt.sublabel})`}
            >
              <WeatherIcon
                condition={opt.id}
                className={`w-4 h-4 ${active ? opt.accentClass : 'text-slate-400'}`}
              />
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Real-Time Atmosphere Sliders */}
      <div className="mt-3.5 space-y-2.5 text-xs">
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <Droplets className="w-3.5 h-3.5 text-sky-400" />
              강수 · 기상 강도
            </span>
            <span className="font-mono-tabular font-bold text-sky-600 dark:text-sky-300">
              {Math.round(weather.intensity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            step={2}
            value={Math.round(weather.intensity * 100)}
            onChange={(e) =>
              onChangeWeather({
                ...weather,
                intensity: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-sky-500 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              안개 농도
            </span>
            <span className="font-mono-tabular font-bold text-slate-600 dark:text-slate-300">
              {Math.round(weather.fogDensity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={2}
            value={Math.round(weather.fogDensity * 100)}
            onChange={(e) =>
              onChangeWeather({
                ...weather,
                fogDensity: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-slate-400 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <Wind className="w-3.5 h-3.5 text-cyan-400" />
              바람 세기
            </span>
            <span className="font-mono-tabular font-bold text-cyan-600 dark:text-cyan-300">
              {Math.round(weather.windSpeed * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={2}
            value={Math.round(weather.windSpeed * 100)}
            onChange={(e) =>
              onChangeWeather({
                ...weather,
                windSpeed: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Quick Scene Combos */}
      <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/10">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            빠른 기상 프리셋
          </span>
          <button
            type="button"
            onClick={() => {
              onSetNight(false);
              onChangeWeather({ ...DEFAULT_WEATHER_STATE });
            }}
            className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>초기화</span>
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSetNight(true);
              onChangeWeather({ condition: 'rain', intensity: 0.8, fogDensity: 0.36, windSpeed: 0.5 });
            }}
            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#131d32] dark:hover:bg-[#1b2947] text-[11px] font-semibold text-left cursor-pointer transition-colors"
          >
            비 오는 네온 밤
          </button>
          <button
            type="button"
            onClick={() => {
              onSetNight(true);
              onChangeWeather({ condition: 'storm', intensity: 0.96, fogDensity: 0.52, windSpeed: 0.9 });
            }}
            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#131d32] dark:hover:bg-[#1b2947] text-[11px] font-semibold text-left cursor-pointer transition-colors"
          >
            심야 뇌우 · 폭풍
          </button>
          <button
            type="button"
            onClick={() => {
              onSetNight(false);
              onChangeWeather({ condition: 'snow', intensity: 0.85, fogDensity: 0.38, windSpeed: 0.65 });
            }}
            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#131d32] dark:hover:bg-[#1b2947] text-[11px] font-semibold text-left cursor-pointer transition-colors"
          >
            겨울 눈보라
          </button>
          <button
            type="button"
            onClick={() => {
              onSetNight(false);
              onChangeWeather({ condition: 'fog', intensity: 0.78, fogDensity: 0.9, windSpeed: 0.18 });
            }}
            className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#131d32] dark:hover:bg-[#1b2947] text-[11px] font-semibold text-left cursor-pointer transition-colors"
          >
            한강 짙은 안개
          </button>
        </div>
      </div>
    </div>
  );
};
