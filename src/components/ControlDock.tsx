import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Eye,
  Hand,
  Package,
} from 'lucide-react';
import { WEAPON_MAP, WEAPONS } from '../data/weapons';
import { useViewportLayout } from '../hooks/useViewportLayout';
import { CameraPreset, CreatureId, EternatusForm, InteractionMode, WeaponId } from '../types/city';
import { WEAPON_ICON_MAP } from './WeaponInventoryModal';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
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
  onEnterFpsMode: () => void;
  cityName: string;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  collapsed,
  onToggleCollapse,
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
  onEnterFpsMode,
  cityName,
}) => {
  const [eternatusMenuOpen, setEternatusMenuOpen] = useState(false);
  const eternatusPickerRef = useRef<HTMLDivElement | null>(null);
  const currentWeaponSpec = WEAPON_MAP[activeWeapon] ?? WEAPONS[0];
  const viewport = useViewportLayout();

  useEffect(() => {
    if (!eternatusMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        eternatusPickerRef.current &&
        !eternatusPickerRef.current.contains(e.target as Node)
      ) {
        setEternatusMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEternatusMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [eternatusMenuOpen]);

  return (
    <div
      className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center pointer-events-none"
      style={{ maxWidth: 'min(1040px, 95vw)', width: '100%' }}
    >
      {/* Collapse / Expand Toggle Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1.5 px-3 py-1 rounded-t-lg bg-[#0c1322]/92 border border-white/12 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        title="단축키 H"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            <span>무기 및 카메라 열기</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" />
            <span>컨트롤 숨기기</span>
          </>
        )}
      </button>

      {/* Main Dock Panel */}
      {!collapsed && (
        <div
          className={`pointer-events-auto w-full bg-[#0c1322]/94 border border-white/12 rounded-2xl shadow-2xl flex flex-col max-h-[42dvh] overflow-y-auto custom-scrollbar ${
            viewport.isShort || viewport.width < 1100 ? 'p-2.5 gap-2' : 'p-3 gap-2.5'
          }`}
        >
          {/* Row 1: 7 Customizable Hotbar Weapon Slots + Inventory Button */}
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {hotbarWeapons.map((weaponId, idx) => {
              const weapon = WEAPON_MAP[weaponId] ?? WEAPONS[0];
              const active = weapon.id === activeWeapon;
              return (
                <button
                  key={`${idx}-${weapon.id}`}
                  type="button"
                  onClick={() => onSelectWeapon(weapon.id)}
                  className={`flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#192338] text-white border-orange-500/80'
                      : 'bg-[#101829] text-slate-300 border-white/8 hover:bg-[#162138] hover:text-white'
                  }`}
                  title={`${idx + 1}번 핫바 · ${weapon.name}`}
                >
                  <span style={{ color: active ? weapon.accentHex : '#94a3b8' }}>
                    {WEAPON_ICON_MAP[weapon.id]}
                  </span>
                  <span className="truncate">{weapon.shortName}</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500 hidden md:inline">
                    {idx + 1}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onOpenInventory}
              className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 hover:text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
              title="무기 인벤토리 열기 (단축키 I)"
            >
              <Package className="w-4 h-4 text-emerald-300" />
              <span>인벤토리</span>
              <span className="font-mono-tabular text-[10px] text-emerald-300/70 hidden md:inline">
                I
              </span>
            </button>
          </div>

          {/* Row 2: Active Weapon Description + Interaction Mode + Camera Presets + City Stepper */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
            <p className="text-slate-300 truncate max-w-full md:max-w-[360px]">
              <span className="font-semibold text-white">{currentWeaponSpec.name}</span>
              <span className="mx-1.5 text-slate-500">·</span>
              <span className="text-slate-400">{currentWeaponSpec.description}</span>
            </p>

            <div className="flex items-center gap-2 ml-auto flex-wrap">
              {/* Attack vs Camera Orbit Mode */}
              <div className="flex items-center p-0.5 bg-[#080d18] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => onChangeMode('attack')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    interactionMode === 'attack'
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>타격 (좌클릭)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('orbit')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    interactionMode === 'orbit'
                      ? 'bg-sky-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>회전</span>
                </button>
              </div>

              {/* Camera Presets + 1st-Person GTA Eye Button */}
              <div className="flex items-center p-0.5 bg-[#080d18] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={onEnterFpsMode}
                  className="flex items-center gap-1 px-2 py-1 rounded-md text-amber-300 hover:text-white hover:bg-amber-500/20 font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  title="도시 속 사람 1인칭(GTA 모드)으로 들어가기"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>1인칭</span>
                </button>
                <div className="hidden sm:flex items-center border-l border-white/10 pl-0.5 ml-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectCameraPreset('aerial')}
                    className="px-2 py-1 text-slate-300 hover:text-white rounded-md hover:bg-white/5 whitespace-nowrap cursor-pointer"
                  >
                    항공뷰
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCameraPreset('low')}
                    className="px-2 py-1 text-slate-300 hover:text-white rounded-md hover:bg-white/5 whitespace-nowrap cursor-pointer"
                  >
                    저공뷰
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCameraPreset('landmark')}
                    className="px-2 py-1 text-slate-300 hover:text-white rounded-md hover:bg-white/5 whitespace-nowrap cursor-pointer"
                  >
                    랜드마크
                  </button>
                </div>
              </div>

              {/* Character Summon / Cancel Toggle Buttons */}
              <div className="flex items-center gap-1 p-0.5 bg-[#080d18] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => onToggleCreature('godzilla')}
                  aria-pressed={summonedCreatures.godzilla}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    summonedCreatures.godzilla
                      ? 'bg-sky-500/25 border-sky-400/75 text-sky-200'
                      : 'bg-transparent border-transparent text-sky-300/80 hover:text-white hover:bg-sky-500/15'
                  }`}
                  title={summonedCreatures.godzilla ? '클릭하여 고질라 소환 취소' : '클릭하여 고질라 소환'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      summonedCreatures.godzilla ? 'bg-sky-400' : 'bg-slate-600'
                    }`}
                  />
                  <span>고질라</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleCreature('dialga')}
                  aria-pressed={summonedCreatures.dialga}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    summonedCreatures.dialga
                      ? 'bg-indigo-500/25 border-indigo-400/75 text-indigo-200'
                      : 'bg-transparent border-transparent text-indigo-300/80 hover:text-white hover:bg-indigo-500/15'
                  }`}
                  title={summonedCreatures.dialga ? '클릭하여 디아루가 소환 취소' : '클릭하여 디아루가 소환'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      summonedCreatures.dialga ? 'bg-indigo-400' : 'bg-slate-600'
                    }`}
                  />
                  <span>디아루가</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleCreature('pikachu')}
                  aria-pressed={summonedCreatures.pikachu}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    summonedCreatures.pikachu
                      ? 'bg-amber-500/25 border-amber-400/75 text-amber-200'
                      : 'bg-transparent border-transparent text-amber-300/80 hover:text-white hover:bg-amber-500/15'
                  }`}
                  title={summonedCreatures.pikachu ? '클릭하여 피카츄 소환 취소' : '클릭하여 피카츄 소환'}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      summonedCreatures.pikachu ? 'bg-amber-400' : 'bg-slate-600'
                    }`}
                  />
                  <span>피카츄</span>
                </button>

                {/* Eternatus (무한다이노) + Form Selection Choice Menu */}
                <div className="relative" ref={eternatusPickerRef}>
                  <button
                    type="button"
                    onClick={() => setEternatusMenuOpen((prev) => !prev)}
                    aria-expanded={eternatusMenuOpen}
                    aria-pressed={summonedCreatures.eternatus}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      summonedCreatures.eternatus
                        ? 'bg-pink-500/25 border-pink-400/80 text-pink-200'
                        : eternatusMenuOpen
                          ? 'bg-pink-500/15 border-pink-400/50 text-white'
                          : 'bg-transparent border-transparent text-pink-300/85 hover:text-white hover:bg-pink-500/15'
                    }`}
                    title="무한다이노 모습 선택 및 소환"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        summonedCreatures.eternatus ? 'bg-pink-400' : 'bg-slate-600'
                      }`}
                    />
                    <span>
                      무한다이노
                      {summonedCreatures.eternatus
                        ? eternatusForm === 'eternamax'
                          ? ' · 무한다이맥스'
                          : ' · 일반'
                        : ''}
                    </span>
                  </button>

                  {eternatusMenuOpen && (
                    <div className="absolute bottom-full right-0 mb-2 w-56 bg-[#0b1221]/98 border border-pink-400/45 rounded-xl shadow-2xl p-2 flex flex-col gap-1.5 z-50">
                      <div className="px-2 py-0.5 text-[11px] font-semibold text-pink-200/90 border-b border-white/10">
                        무한다이노 모습 선택
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectEternatusForm('normal');
                          setEternatusMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                          summonedCreatures.eternatus && eternatusForm === 'normal'
                            ? 'bg-pink-500/25 border-pink-400 text-white'
                            : 'bg-[#121c33] border-white/10 text-slate-200 hover:bg-[#1a2847] hover:border-pink-400/60'
                        }`}
                      >
                        <div>
                          <div>일반 모습</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            날카로운 5뿔 두상 · 다이맥스포
                          </div>
                        </div>
                        {summonedCreatures.eternatus && eternatusForm === 'normal' && (
                          <span className="text-[10px] text-pink-300">소환 중</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectEternatusForm('eternamax');
                          setEternatusMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                          summonedCreatures.eternatus && eternatusForm === 'eternamax'
                            ? 'bg-rose-500/30 border-rose-400 text-white'
                            : 'bg-[#121c33] border-white/10 text-slate-200 hover:bg-[#1a2847] hover:border-rose-400/60'
                        }`}
                      >
                        <div>
                          <div>무한다이맥스 모습</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            초거대 손바닥 코어 · 무한다이빔
                          </div>
                        </div>
                        {summonedCreatures.eternatus && eternatusForm === 'eternamax' && (
                          <span className="text-[10px] text-rose-300">소환 중</span>
                        )}
                      </button>

                      {summonedCreatures.eternatus && (
                        <button
                          type="button"
                          onClick={() => {
                            onDismissEternatus();
                            setEternatusMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-red-500/25 border border-white/10 hover:border-red-400/50 text-[11px] font-semibold text-slate-300 hover:text-red-200 transition-colors cursor-pointer"
                        >
                          무한다이노 소환 취소
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Prev / Next City */}
              <div className="flex items-center bg-[#080d18] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={onPrevCity}
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="이전 도시"
                  title="이전 도시"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  {cityName.replace(/특별시|광역시|특별자치시|특례시|시/g, '')}
                </span>
                <button
                  type="button"
                  onClick={onNextCity}
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="다음 도시"
                  title="다음 도시"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
