import React, { useState } from 'react';
import {
  Activity,
  Atom,
  Biohazard,
  Bomb,
  CloudLightning,
  CloudRain,
  Cpu,
  Crosshair,
  Disc,
  Drill,
  Flame,
  FlameKindling,
  Mountain,
  Orbit,
  Radiation,
  RotateCcw,
  Rocket,
  Snowflake,
  Sparkles,
  Sun,
  Target,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { WEAPONS, WEAPON_MAP } from '../data/weapons';
import { WeaponCategory, WeaponId } from '../types/city';

export const WEAPON_ICON_MAP: Record<WeaponId, React.ReactNode> = {
  missile: <Rocket className="w-4 h-4" />,
  meteor: <Flame className="w-4 h-4" />,
  laser: <Zap className="w-4 h-4" />,
  nuke: <Radiation className="w-4 h-4" />,
  earthquake: <Activity className="w-4 h-4" />,
  tornado: <Wind className="w-4 h-4" />,
  virus: <Biohazard className="w-4 h-4" />,
  blackhole: <Orbit className="w-4 h-4" />,
  blizzard: <Snowflake className="w-4 h-4" />,
  railgun: <Crosshair className="w-4 h-4" />,
  carpet_bomb: <Bomb className="w-4 h-4" />,
  lightning_storm: <CloudLightning className="w-4 h-4" />,
  antigravity: <Atom className="w-4 h-4" />,
  volcano: <Mountain className="w-4 h-4" />,
  cluster_bomb: <Sparkles className="w-4 h-4" />,
  sonic_boom: <Waves className="w-4 h-4" />,
  solar_flare: <Sun className="w-4 h-4" />,
  emp_storm: <Cpu className="w-4 h-4" />,
  orbital_cannon: <Target className="w-4 h-4" />,
  tsunami: <Waves className="w-4 h-4" />,
  acid_rain: <CloudRain className="w-4 h-4" />,
  hyper_drill: <Drill className="w-4 h-4" />,
  plasma_nova: <Disc className="w-4 h-4" />,
  napalm_strike: <FlameKindling className="w-4 h-4" />,
};

const CATEGORIES: Array<'전체' | WeaponCategory> = [
  '전체',
  '폭격/화력',
  '에너지/중력',
  '자연/재해',
  '특수/융해',
];

interface WeaponInventoryModalProps {
  isOpen: boolean;
  hotbarWeapons: WeaponId[];
  activeWeapon: WeaponId;
  onAssignSlot: (slotIndex: number, weaponId: WeaponId) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onResetHotbar: () => void;
  onClose: () => void;
}

export const WeaponInventoryModal: React.FC<WeaponInventoryModalProps> = ({
  isOpen,
  hotbarWeapons,
  activeWeapon,
  onAssignSlot,
  onSelectWeapon,
  onResetHotbar,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number>(6);
  const [activeCategory, setActiveCategory] = useState<'전체' | WeaponCategory>('전체');

  if (!isOpen) return null;

  const filteredWeapons =
    activeCategory === '전체'
      ? WEAPONS
      : WEAPONS.filter((w) => w.category === activeCategory);

  const selectedSlotWeapon = WEAPON_MAP[hotbarWeapons[selectedSlot]];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] bg-[#0c1322] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#10192e]">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <span>무기 인벤토리 · 핫바 슬롯 편집</span>
              <span className="text-xs font-mono-tabular px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-500/35">
                총 {WEAPONS.length}종
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              먼저 교체할 핫바 슬롯(1~7번)을 고른 뒤 아래 무기를 클릭하면 슬롯에 저장되어 바로 사용할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetHotbar}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16223a] hover:bg-[#1e2d4d] border border-white/10 text-xs font-medium text-slate-200 cursor-pointer"
              title="1~7번 기본 무기 구성으로 복원"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">기본 1~7 초기화</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#16223a] hover:bg-red-500/20 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              aria-label="인벤토리 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section 1: 1-7 Hotbar Slots */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#090f1c]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300">
              장착 중인 핫바 슬롯 (단축키 1 ~ 7)
            </span>
            {selectedSlotWeapon && (
              <span className="text-xs text-orange-300 font-medium">
                {selectedSlot + 1}번 슬롯 선택됨 · 현재 [{selectedSlotWeapon.shortName}]
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {hotbarWeapons.map((wId, idx) => {
              const spec = WEAPON_MAP[wId] ?? WEAPONS[0];
              const isTargetSlot = idx === selectedSlot;
              const isEquippedActive = wId === activeWeapon;
              return (
                <button
                  key={`${idx}-${wId}`}
                  type="button"
                  onClick={() => {
                    setSelectedSlot(idx);
                    onSelectWeapon(wId);
                  }}
                  className={`flex flex-col items-start gap-1 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    isTargetSlot
                      ? 'bg-[#192844] border-orange-400 text-white'
                      : 'bg-[#10182a] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="w-full flex items-center justify-between">
                    <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-black/40 text-slate-200">
                      {idx + 1}번
                    </span>
                    <span style={{ color: spec.accentHex }}>{WEAPON_ICON_MAP[spec.id]}</span>
                  </div>
                  <div className="text-xs font-bold truncate w-full text-white mt-0.5">
                    {spec.shortName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate w-full">
                    {isEquippedActive ? '사용 중' : spec.category}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Category Tabs */}
        <div className="px-5 py-2.5 border-b border-white/10 bg-[#0d1526] flex items-center gap-1.5 overflow-x-auto">
          {CATEGORIES.map((cat) => {
            const active = cat === activeCategory;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-500 text-white'
                    : 'bg-[#152038] text-slate-300 hover:bg-[#1c2b4a] hover:text-white'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Section 3: Full Arsenal Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-[#090e1a]">
          {filteredWeapons.map((weapon) => {
            const hotbarSlotIdx = hotbarWeapons.indexOf(weapon.id);
            const isInSelectedSlot = hotbarSlotIdx === selectedSlot;
            const isActive = weapon.id === activeWeapon;

            return (
              <div
                key={weapon.id}
                onClick={() => {
                  onAssignSlot(selectedSlot, weapon.id);
                  onSelectWeapon(weapon.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onAssignSlot(selectedSlot, weapon.id);
                    onSelectWeapon(weapon.id);
                  }
                }}
                className={`group flex flex-col justify-between p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  isInSelectedSlot
                    ? 'bg-[#172642] border-orange-400/90'
                    : isActive
                      ? 'bg-[#131f36] border-sky-400/60'
                      : 'bg-[#101829] border-white/10 hover:bg-[#152138] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="p-2 rounded-lg bg-black/35 border border-white/10 shrink-0"
                        style={{ color: weapon.accentHex }}
                      >
                        {WEAPON_ICON_MAP[weapon.id]}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {weapon.name}
                        </div>
                        <div className="text-[11px] text-slate-400">{weapon.category}</div>
                      </div>
                    </div>

                    {hotbarSlotIdx !== -1 && (
                      <span className="shrink-0 font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                        {hotbarSlotIdx + 1}번 장착
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">
                    {weapon.description}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-white/8 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2.5 text-slate-400 font-mono-tabular">
                    <span>위력 {weapon.damage}</span>
                    <span>범위 {weapon.blastRadius}m</span>
                    <span className="text-emerald-300">무쿨타임</span>
                  </div>
                  <span className="font-semibold text-orange-300 group-hover:text-orange-200">
                    {selectedSlot + 1}번에 장착
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
