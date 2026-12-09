import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { FPS_WEAPONS, FPS_WEAPON_MAP } from '../data/fpsWeapons';
import { FpsWeaponCategory, FpsWeaponId } from '../types/city';
import { FpsWeaponSilhouette } from './FpsWeaponSilhouette';

const CATEGORIES: Array<'전체' | FpsWeaponCategory> = [
  '전체',
  '권총/기관단총',
  '소총/저격',
  '중화기/폭발',
  '특수/에너지',
];

interface FpsWeaponInventoryModalProps {
  isOpen: boolean;
  hotbarWeapons: FpsWeaponId[];
  activeWeapon: FpsWeaponId;
  onAssignSlot: (slotIndex: number, weaponId: FpsWeaponId) => void;
  onSelectWeapon: (weaponId: FpsWeaponId) => void;
  onResetHotbar: () => void;
  onClose: () => void;
}

export const FpsWeaponInventoryModal: React.FC<FpsWeaponInventoryModalProps> = ({
  isOpen,
  hotbarWeapons,
  activeWeapon,
  onAssignSlot,
  onSelectWeapon,
  onResetHotbar,
  onClose,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [activeCategory, setActiveCategory] = useState<'전체' | FpsWeaponCategory>('전체');

  if (!isOpen) return null;

  const filteredWeapons =
    activeCategory === '전체'
      ? FPS_WEAPONS
      : FPS_WEAPONS.filter((w) => w.category === activeCategory);

  const selectedSlotWeapon = FPS_WEAPON_MAP[hotbarWeapons[selectedSlot]];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75"
      onPointerDown={(e) => e.stopPropagation()}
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
              <span>1인칭 무기 인벤토리 · 핫바 슬롯 편집</span>
              <span className="text-xs font-mono-tabular px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35">
                총 {FPS_WEAPONS.length}종
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              교체할 핫바 슬롯(1~6번)을 선택한 뒤 아래 총기를 클릭하면 슬롯에 장착되어 바로 사격할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetHotbar}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16223a] hover:bg-[#1e2d4d] border border-white/10 text-xs font-medium text-slate-200 cursor-pointer"
              title="1~6번 기본 총기 구성으로 복원"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">기본 1~6 초기화</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#16223a] hover:bg-red-500/20 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              aria-label="1인칭 인벤토리 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section 1: 1-6 Hotbar Slots */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#090f1c]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300">
              장착 중인 1인칭 핫바 슬롯 (단축키 1 ~ 6)
            </span>
            {selectedSlotWeapon && (
              <span className="text-xs text-amber-300 font-medium">
                {selectedSlot + 1}번 슬롯 선택됨 · 현재 [{selectedSlotWeapon.shortName}]
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {hotbarWeapons.map((wId, idx) => {
              const spec = FPS_WEAPON_MAP[wId] ?? FPS_WEAPONS[0];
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
                      ? 'bg-[#192844] border-amber-400 text-white'
                      : 'bg-[#10182a] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="w-full flex items-center justify-between">
                    <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-black/40 text-slate-200">
                      {idx + 1}번
                    </span>
                    <span style={{ color: spec.accentHex }}>
                      <FpsWeaponSilhouette id={spec.id} className="w-8 h-4" />
                    </span>
                  </div>
                  <div className="text-xs font-bold truncate w-full text-white mt-0.5">
                    {spec.shortName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate w-full">
                    {isEquippedActive ? '장착 사용 중' : spec.fireMode}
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
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#152038] text-slate-300 hover:bg-[#1c2b4a] hover:text-white'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Section 3: Full 12-Weapon Arsenal Grid */}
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
                    ? 'bg-[#172642] border-amber-400/90'
                    : isActive
                      ? 'bg-[#131f36] border-sky-400/60'
                      : 'bg-[#101829] border-white/10 hover:bg-[#152138] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="p-2 rounded-lg bg-black/35 border border-white/10 shrink-0 flex items-center justify-center"
                        style={{ color: weapon.accentHex }}
                      >
                        <FpsWeaponSilhouette id={weapon.id} className="w-9 h-5" />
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
                  <div className="flex items-center gap-2 text-slate-400 font-mono-tabular">
                    <span>화력 {weapon.damage}</span>
                    <span>·</span>
                    <span>{weapon.fireMode}</span>
                    <span>·</span>
                    <span className="text-sky-300">{weapon.rangeLabel}</span>
                  </div>
                  <span className="font-semibold text-amber-300 group-hover:text-amber-200 shrink-0 ml-2">
                    {selectedSlot + 1}번 장착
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
