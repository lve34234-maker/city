import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Hand,
  Home,
  LayoutPanelLeft,
  Map,
  Moon,
  Package,
  PanelBottom,
  RotateCcw,
  Settings,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { WEAPONS, WEAPON_MAP } from '../data/weapons';
import {
  CameraPreset,
  CityDestructionStats,
  CreatureBattleHudState,
  CreatureId,
  EternatusForm,
  InteractionMode,
  KoreaCitySpec,
  WeaponId,
  WeatherState,
} from '../types/city';
import { WEAPON_ICON_MAP } from './WeaponInventoryModal';
import { WEATHER_OPTIONS, WeatherIcon } from './WeatherControlPanel';

interface CompactUiSidebarProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSwitchToDock: () => void;
  currentCity: KoreaCitySpec;
  stats: CityDestructionStats;
  zombieCount: number;
  battleState: CreatureBattleHudState;
  hotbarWeapons: WeaponId[];
  activeWeapon: WeaponId;
  onSelectWeapon: (w: WeaponId) => void;
  onOpenInventory: () => void;
  interactionMode: InteractionMode;
  onChangeMode: (m: InteractionMode) => void;
  onSelectCameraPreset: (p: CameraPreset) => void;
  summonedCreatures: Record<CreatureId, boolean>;
  eternatusForm: EternatusForm;
  onToggleCreature: (id: CreatureId) => void;
  onSelectEternatusForm: (form: EternatusForm) => void;
  onDismissEternatus: () => void;
  onPrevCity: () => void;
  onNextCity: () => void;
  onOpenMapModal: () => void;
  onResetCity: () => void;
  isNight: boolean;
  onToggleNight: () => void;
  weather: WeatherState;
  onChangeWeather: (next: WeatherState) => void;
  onOpenWeatherPanel: () => void;
  soundMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenRankings?: () => void;
  onReturnToLobby: () => void;
  onEnterFpsMode: () => void;
}

export const CompactUiSidebar: React.FC<CompactUiSidebarProps> = ({
  isOpen,
  onOpen,
  onClose,
  onSwitchToDock,
  currentCity,
  stats,
  zombieCount,
  battleState,
  hotbarWeapons,
  activeWeapon,
  onSelectWeapon,
  onOpenInventory,
  interactionMode,
  onChangeMode,
  onSelectCameraPreset,
  summonedCreatures,
  eternatusForm,
  onToggleCreature,
  onSelectEternatusForm,
  onDismissEternatus,
  onPrevCity,
  onNextCity,
  onOpenMapModal,
  onResetCity,
  isNight,
  onToggleNight,
  weather,
  onChangeWeather,
  onOpenWeatherPanel,
  soundMuted,
  onToggleMute,
  onOpenSettings,
  onOpenRankings,
  onReturnToLobby,
  onEnterFpsMode,
}) => {
  const [eternatusChoicesOpen, setEternatusChoicesOpen] = useState(false);
  const currentWeaponSpec = WEAPON_MAP[activeWeapon] ?? WEAPONS[0];

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const getFighter = (id: CreatureId) => battleState.fighters.find((f) => f.id === id);

  return (
    <>
      {/* Minimal Top Bar for Small / Narrow / Portrait Aspect Ratios */}
      <header className="fixed top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 bg-white/95 dark:bg-[#0c1322]/94 border border-slate-200 dark:border-white/15 rounded-xl px-2 py-1.5 shadow-xl max-w-[calc(100vw-88px)]">
          <button
            type="button"
            onClick={onOpen}
            className="flex items-center gap-1.5 px-2.5 py-2 min-h-[38px] rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer shrink-0"
            title="컨트롤 사이드바 열기"
          >
            <LayoutPanelLeft className="w-4 h-4" />
            <span>메뉴</span>
          </button>

          <div className="min-w-0 px-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white truncate">
              <span className="truncate">{currentCity.name}</span>
              <span className="text-slate-400 dark:text-slate-500">·</span>
              <span className="font-mono-tabular text-orange-600 dark:text-orange-400 shrink-0">
                {stats.destructionPercent.toFixed(1)}%
              </span>
            </div>
            <div className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
              붕괴 {stats.destroyedBuildings}/{stats.totalBuildings}
              {zombieCount > 0 ? ` · 좀비 ${zombieCount}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeMode(interactionMode === 'attack' ? 'orbit' : 'attack')}
            className={`flex items-center gap-1 px-2.5 py-2 min-h-[38px] rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              interactionMode === 'attack'
                ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/40'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/40'
            }`}
            title="타격 모드 / 화면 회전 전환 (Space)"
          >
            {interactionMode === 'attack' ? (
              <Crosshair className="w-3.5 h-3.5" />
            ) : (
              <Hand className="w-3.5 h-3.5" />
            )}
            <span>{interactionMode === 'attack' ? '타격' : '회전'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onEnterFpsMode}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-xl bg-[#0c1322]/94 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-400/50 shadow-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0"
          title="1인칭 GTA 도시 모드로 들어가기"
        >
          <Eye className="w-4 h-4" />
          <span className="hidden sm:inline">1인칭</span>
        </button>
      </header>

      {/* Bottom-Left Floating Active Weapon Quick Chip (when sidebar is closed) */}
      {!isOpen && (
        <div className="fixed bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <button
            type="button"
            onClick={onOpen}
            className="pointer-events-auto flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-xl bg-[#0c1322]/92 hover:bg-[#141f36] border border-white/15 text-white shadow-xl transition-colors cursor-pointer max-w-[68vw]"
            title="클릭하여 무기 및 컨트롤 사이드바 열기"
          >
            <span style={{ color: currentWeaponSpec.accentHex }} className="shrink-0">
              {WEAPON_ICON_MAP[currentWeaponSpec.id]}
            </span>
            <span className="text-xs font-bold truncate">{currentWeaponSpec.shortName}</span>
            <span className="text-[10px] text-slate-400 whitespace-nowrap">· 무기 변경</span>
          </button>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenMapModal}
              className="flex items-center gap-1 px-2.5 py-2 min-h-[44px] rounded-xl bg-[#0c1322]/92 hover:bg-orange-500 border border-white/15 text-xs font-bold text-slate-100 shadow-xl whitespace-nowrap transition-colors cursor-pointer"
              title="지도 선택"
            >
              <Map className="w-3.5 h-3.5 text-orange-400" />
              <span>지도</span>
            </button>
            <button
              type="button"
              onClick={onResetCity}
              className="flex items-center justify-center p-2.5 min-h-[44px] min-w-[44px] rounded-xl bg-[#0c1322]/92 hover:bg-[#192642] border border-white/15 text-slate-200 shadow-xl transition-colors cursor-pointer"
              title="도시 재건"
              aria-label="도시 재건"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Slide-Over Compact Sidebar Drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/65"
          onClick={onClose}
        >
          <aside
            className="h-full w-[min(340px,86vw)] bg-white dark:bg-[#0b1120] border-r border-slate-200 dark:border-white/15 shadow-2xl flex flex-col text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sidebar Header */}
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#0f172a]">
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight truncate">
                  사이드바 컨트롤
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {currentCity.name} · {currentCity.districtName ?? currentCity.province}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onSwitchToDock}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-[#17233b] dark:hover:bg-[#1f3052] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="하단 기본 컨트롤 UI로 전환"
                >
                  <PanelBottom className="w-3.5 h-3.5" />
                  <span>하단 UI</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg bg-slate-200/80 hover:bg-red-500/20 dark:bg-[#17233b] text-slate-600 dark:text-slate-300 cursor-pointer"
                  aria-label="사이드바 닫기"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sidebar Scroll Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-slate-200 dark:divide-white/10">
              {/* Section 1: City Info & Destruction Metrics */}
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    도시 및 파괴 현황
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onPrevCity}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-slate-700 dark:text-slate-200 cursor-pointer"
                      aria-label="이전 도시"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onNextCity}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-slate-700 dark:text-slate-200 cursor-pointer"
                      aria-label="다음 도시"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-[#10182b] border border-slate-200 dark:border-white/10 rounded-xl p-2.5">
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">파괴율</div>
                    <div className="font-mono-tabular text-sm font-extrabold text-orange-600 dark:text-orange-400">
                      {stats.destructionPercent.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">붕괴</div>
                    <div className="font-mono-tabular text-xs font-bold mt-0.5">
                      {stats.destroyedBuildings}/{stats.totalBuildings}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">피해</div>
                    <div className="font-mono-tabular text-xs font-bold mt-0.5">
                      ₩{stats.estimatedLossTrillionKRW.toFixed(1)}조
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMapModal();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
                  >
                    <Map className="w-3.5 h-3.5" />
                    <span>한국·세계 지도</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetCity();
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#152036] dark:hover:bg-[#1d2c4a] border border-slate-200 dark:border-white/10 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>도시 재건</span>
                  </button>
                </div>
              </section>

              {/* Section 2: Weapons Hotbar (1-7) & Inventory */}
              <section className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    무기 선택 (1~7)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInventory();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>24종 인벤토리</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {hotbarWeapons.map((weaponId, idx) => {
                    const weapon = WEAPON_MAP[weaponId] ?? WEAPONS[0];
                    const active = weapon.id === activeWeapon;
                    return (
                      <button
                        key={`${idx}-${weapon.id}`}
                        type="button"
                        onClick={() => {
                          onSelectWeapon(weapon.id);
                          onChangeMode('attack');
                        }}
                        className={`flex items-center gap-2 px-2.5 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-orange-500/15 dark:bg-[#192338] border-orange-500 text-orange-700 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#101829] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span style={{ color: active ? weapon.accentHex : '#64748b' }}>
                          {WEAPON_ICON_MAP[weapon.id]}
                        </span>
                        <span className="truncate flex-1 text-left">{weapon.shortName}</span>
                        <span className="font-mono-tabular text-[10px] opacity-60">{idx + 1}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  <strong className="text-slate-700 dark:text-slate-200">
                    {currentWeaponSpec.name}
                  </strong>{' '}
                  · {currentWeaponSpec.description}
                </p>
              </section>

              {/* Section 3: Interaction Mode, Camera & 1st-Person */}
              <section className="p-4 space-y-2.5">
                <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  조작 및 카메라
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeMode('attack')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      interactionMode === 'attack'
                        ? 'bg-orange-500 border-orange-500 text-white'
                        : 'bg-slate-50 dark:bg-[#101829] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>타격 모드</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeMode('orbit')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      interactionMode === 'orbit'
                        ? 'bg-sky-500 border-sky-500 text-white'
                        : 'bg-slate-50 dark:bg-[#101829] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>화면 회전</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCameraPreset('aerial');
                      onClose();
                    }}
                    className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-xs font-semibold cursor-pointer"
                  >
                    항공뷰
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCameraPreset('low');
                      onClose();
                    }}
                    className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-xs font-semibold cursor-pointer"
                  >
                    저공뷰
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCameraPreset('landmark');
                      onClose();
                    }}
                    className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-xs font-semibold cursor-pointer"
                  >
                    랜드마크
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEnterFpsMode();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>1인칭 GTA 도시로 들어가기</span>
                </button>
              </section>

              {/* Section 4: Summonable Monsters */}
              <section className="p-4 space-y-2.5">
                <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  거대 괴수 소환
                </span>

                <div className="grid grid-cols-2 gap-1.5">
                  {(['godzilla', 'dialga', 'pikachu'] as const).map((id) => {
                    const labels = { godzilla: '고질라', dialga: '디아루가', pikachu: '피카츄' };
                    const active = summonedCreatures[id];
                    const fighter = getFighter(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onToggleCreature(id)}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-sky-500/15 border-sky-500 text-sky-700 dark:text-sky-200'
                            : 'bg-slate-50 dark:bg-[#101829] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{labels[id]}</span>
                        <span className="font-mono-tabular text-[10px] opacity-80">
                          {fighter ? (fighter.alive ? `HP ${fighter.hp}` : 'K.O.') : active ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setEternatusChoicesOpen((prev) => !prev)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      summonedCreatures.eternatus
                        ? 'bg-pink-500/15 border-pink-500 text-pink-700 dark:text-pink-200'
                        : 'bg-slate-50 dark:bg-[#101829] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>무한다이노</span>
                    <span className="font-mono-tabular text-[10px] opacity-80">
                      {getFighter('eternatus')
                        ? getFighter('eternatus')!.alive
                          ? `HP ${getFighter('eternatus')!.hp}`
                          : 'K.O.'
                        : summonedCreatures.eternatus
                          ? eternatusForm === 'eternamax'
                            ? '맥스'
                            : '일반'
                          : '선택'}
                    </span>
                  </button>
                </div>

                {eternatusChoicesOpen && (
                  <div className="p-2 rounded-xl bg-slate-100 dark:bg-[#121c33] border border-pink-400/40 space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectEternatusForm('normal');
                          setEternatusChoicesOpen(false);
                        }}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          summonedCreatures.eternatus && eternatusForm === 'normal'
                            ? 'bg-pink-500 text-white border-pink-400'
                            : 'bg-white dark:bg-[#0d1527] border-slate-200 dark:border-white/10'
                        }`}
                      >
                        일반 모습 소환
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectEternatusForm('eternamax');
                          setEternatusChoicesOpen(false);
                        }}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          summonedCreatures.eternatus && eternatusForm === 'eternamax'
                            ? 'bg-rose-500 text-white border-rose-400'
                            : 'bg-white dark:bg-[#0d1527] border-slate-200 dark:border-white/10'
                        }`}
                      >
                        무한다이맥스
                      </button>
                    </div>
                    {summonedCreatures.eternatus && (
                      <button
                        type="button"
                        onClick={() => {
                          onDismissEternatus();
                          setEternatusChoicesOpen(false);
                        }}
                        className="w-full py-1.5 rounded-lg bg-red-500/15 text-red-600 dark:text-red-300 text-[11px] font-bold cursor-pointer"
                      >
                        무한다이노 소환 해제
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Section 5: Real-Time Weather, Theme, Sound, Settings & Lobby */}
              <section className="p-4 space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      실시간 기상 상태
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWeatherPanel();
                      }}
                      className="text-[11px] font-bold text-sky-500 hover:text-sky-400 cursor-pointer"
                    >
                      세부 조절
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {WEATHER_OPTIONS.map((opt) => {
                      const active = weather.condition === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeWeather({
                              condition: opt.id,
                              ...opt.defaults,
                            })
                          }
                          className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            active
                              ? 'bg-sky-500/20 border-sky-400 text-sky-600 dark:text-white'
                              : 'bg-slate-100 dark:bg-[#141e33] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <WeatherIcon
                            condition={opt.id}
                            className={`w-3.5 h-3.5 ${active ? opt.accentClass : 'text-slate-400'}`}
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleNight}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-[11px] font-bold cursor-pointer"
                  >
                    {isNight ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4 text-sky-500" />
                    )}
                    <span>{isNight ? '주간' : '야간'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-[11px] font-bold cursor-pointer"
                  >
                    {soundMuted ? (
                      <VolumeX className="w-4 h-4 text-red-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-sky-500" />
                    )}
                    <span>{soundMuted ? '소리 켜기' : '음소거'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#141e33] dark:hover:bg-[#1d2b47] text-[11px] font-bold cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                    <span>설정</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {onOpenRankings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRankings();
                      }}
                      className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-600 dark:text-amber-300 text-xs font-bold cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>전체 랭킹</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReturnToLobby();
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#152036] dark:hover:bg-[#1d2c4a] border border-slate-200 dark:border-white/10 text-xs font-bold cursor-pointer ${
                      onOpenRankings ? '' : 'col-span-2'
                    }`}
                  >
                    <Home className="w-3.5 h-3.5 text-orange-500" />
                    <span>타이틀 로비</span>
                  </button>
                </div>
              </section>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
