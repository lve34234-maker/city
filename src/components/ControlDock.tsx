import React from 'react';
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
import { CameraPreset, CreatureId, InteractionMode, WeaponId } from '../types/city';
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
  onToggleCreature: (id: CreatureId) => void;
  onPrevCity: () => void;
  onNextCity: () => void;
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
  onToggleCreature,
  onPrevCity,
  onNextCity,
  cityName,
}) => {
  const currentWeaponSpec = WEAPON_MAP[activeWeapon] ?? WEAPONS[0];

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center pointer-events-none"
      style={{ maxWidth: 'min(1020px, 96vw)', width: '100%' }}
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
        <div className="pointer-events-auto w-full bg-[#0c1322]/94 border border-white/12 rounded-2xl shadow-2xl p-3 flex flex-col gap-2.5">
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

              {/* Camera Presets */}
              <div className="hidden sm:flex items-center p-0.5 bg-[#080d18] rounded-lg border border-white/10">
                <Eye className="w-3.5 h-3.5 text-slate-500 mx-1.5" />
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
