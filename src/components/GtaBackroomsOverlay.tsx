import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Backpack, Crosshair, Focus, LayoutPanelLeft, Lock, LogOut, Skull, X, Zap, ZoomIn } from 'lucide-react';
import { FPS_WEAPONS, FPS_WEAPON_MAP } from '../data/fpsWeapons';
import { useViewportLayout } from '../hooks/useViewportLayout';
import { FpsWeaponId, GtaBackroomsHudState } from '../types/city';
import { FpsWeaponSilhouette } from './FpsWeaponSilhouette';

interface GtaBackroomsOverlayProps {
  hudState: GtaBackroomsHudState;
  hotbarWeapons: FpsWeaponId[];
  onOpenInventory: () => void;
  onJoystickChange: (x: number, y: number) => void;
  onSprintChange: (sprinting: boolean) => void;
  onSelectFpsWeapon: (weapon: FpsWeaponId) => void;
  onToggleAim: () => void;
  onCycleScopeZoom: () => void;
  onFireGun: () => void;
  onPunch: () => void;
  onJump: () => void;
  onExitFps: () => void;
  onFinishBackroomsDeath: () => void;
}

const FistSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 12V7.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M9 11V6.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M12 11V6.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M15 11V8a1.5 1.5 0 0 1 3 0v5.5a5.5 5.5 0 0 1-5.5 5.5H10a4.5 4.5 0 0 1-4-2.5L4.5 13.5a1.6 1.6 0 0 1 2.7-1.6L8 13" />
  </svg>
);

const BulletSvg = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 20h8" />
    <path d="M9 17V9.5C9 6.5 12 3.5 12 3.5s3 3 3 6V17H9Z" fill="currentColor" fillOpacity="0.2" />
    <path d="M9 13h6" />
    <path d="M5 7l2 1.5M19 7l-2 1.5M4 12h2M18 12h2" />
  </svg>
);

export const GtaBackroomsOverlay: React.FC<GtaBackroomsOverlayProps> = ({
  hudState,
  hotbarWeapons,
  onOpenInventory,
  onJoystickChange,
  onSprintChange,
  onSelectFpsWeapon,
  onToggleAim,
  onCycleScopeZoom,
  onFireGun,
  onPunch,
  onJump,
  onExitFps,
  onFinishBackroomsDeath,
}) => {
  const {
    playMode,
    fpsWeapon,
    fpsAiming,
    fpsScopeZoom,
    fpsRangeMeters,
    zombieCount,
    gtaHits,
    stamina,
    monsterDistance,
    backroomsSurvivedSec,
    crashFlash,
  } = hudState;

  const isSniperClass = fpsWeapon === 'sniper' || fpsWeapon === 'railgun_fps';
  const isScoped = playMode === 'fps' && fpsAiming && isSniperClass;

  const joyContainerRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const fireTimerRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);
  const [fpsDrawerOpen, setFpsDrawerOpen] = useState(false);
  const viewport = useViewportLayout();
  const compactFps = viewport.width < 1160 || viewport.height < 580;

  const stopRapidFire = () => {
    if (fireTimerRef.current !== null) {
      window.clearInterval(fireTimerRef.current);
      fireTimerRef.current = null;
    }
  };

  useEffect(() => {
    setKnobOffset({ x: 0, y: 0 });
    onJoystickChange(0, 0);
    setSprintLocked(false);
    onSprintChange(false);
    setFpsDrawerOpen(false);
    stopRapidFire();
    return () => {
      stopRapidFire();
    };
  }, [playMode, onJoystickChange, onSprintChange]);

  if (playMode === 'destruction') return null;

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const el = joyContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxRadius = rect.width * 0.36;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: kx, y: ky });
    const normX = kx / maxRadius;
    const normY = -ky / maxRadius;
    onJoystickChange(normX, normY);
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickChange(0, 0);
  };

  const handleToggleSprint = (e: React.PointerEvent) => {
    e.stopPropagation();
    const next = !sprintLocked;
    setSprintLocked(next);
    onSprintChange(next);
  };

  const handleGunPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onFireGun();
    stopRapidFire();
    fireTimerRef.current = window.setInterval(() => {
      onFireGun();
    }, 60);
  };

  const handleGunPointerEnd = (e: React.PointerEvent) => {
    e.stopPropagation();
    stopRapidFire();
  };

  const proximityDanger =
    playMode === 'backrooms' ? Math.max(0, Math.min(1, 1 - monsterDistance / 15)) : 0;

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Backrooms proximity & level-0 atmosphere vignette */}
      {playMode === 'backrooms' && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            background: `radial-gradient(circle at center, rgba(0,0,0,0) ${58 - proximityDanger * 28}%, rgba(${Math.round(
              40 + proximityDanger * 165
            )}, ${Math.round(32 - proximityDanger * 24)}, 6, ${0.42 + proximityDanger * 0.45}) 100%)`,
          }}
        />
      )}

      {/* Initial crash transition flash */}
      {playMode === 'backrooms' && crashFlash && (
        <div className="fixed inset-0 z-40 pointer-events-none bg-amber-100/80 flex items-center justify-center px-6">
          <div className="bg-[#120e05]/95 border border-amber-400/70 rounded-2xl px-6 py-4 text-center shadow-2xl">
            <div className="text-base font-extrabold text-amber-300 tracking-wide">
              차량 충돌! 시공간 붕괴
            </div>
            <div className="text-xs text-amber-100/90 mt-1">
              백룸(The Backrooms · Level 0)으로 추락했습니다
            </div>
          </div>
        </div>
      )}

      {/* Sniper Scope Optical Overlay (AWP & Electromagnetic Railgun) */}
      {isScoped && (
        <div className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,0,0,0) 24%, rgba(5,10,18,0.62) 34%, rgba(2,6,14,0.95) 48%, rgba(2,4,9,0.985) 100%)',
            }}
          />
          <svg
            viewBox="-240 -240 480 480"
            className="relative w-[min(86vw,86vh)] h-[min(86vw,86vh)] drop-shadow"
          >
            {/* Outer & Inner Optical Bezel */}
            <circle
              cx="0"
              cy="0"
              r="212"
              fill="none"
              stroke={fpsWeapon === 'railgun_fps' ? '#38bdf8' : '#22d3ee'}
              strokeOpacity="0.45"
              strokeWidth="2.5"
            />
            <circle
              cx="0"
              cy="0"
              r="198"
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <circle
              cx="0"
              cy="0"
              r="62"
              fill="none"
              stroke={fpsWeapon === 'railgun_fps' ? '#38bdf8' : '#e2e8f0'}
              strokeOpacity="0.28"
              strokeWidth="0.9"
              strokeDasharray="4 6"
            />

            {/* Thick Outer Crosshair Stadia Bars */}
            <line x1="-200" y1="0" x2="-92" y2="0" stroke="#0f172a" strokeWidth="4.2" />
            <line x1="92" y1="0" x2="200" y2="0" stroke="#0f172a" strokeWidth="4.2" />
            <line x1="0" y1="92" x2="0" y2="200" stroke="#0f172a" strokeWidth="4.2" />
            <line x1="0" y1="-200" x2="0" y2="-92" stroke="#0f172a" strokeWidth="3.2" />

            {/* Fine Center Mil-Dot Crosshair */}
            <line x1="-198" y1="0" x2="-6" y2="0" stroke="#e2e8f0" strokeOpacity="0.88" strokeWidth="1.2" />
            <line x1="6" y1="0" x2="198" y2="0" stroke="#e2e8f0" strokeOpacity="0.88" strokeWidth="1.2" />
            <line x1="0" y1="-198" x2="0" y2="-6" stroke="#e2e8f0" strokeOpacity="0.88" strokeWidth="1.2" />
            <line x1="0" y1="6" x2="0" y2="198" stroke="#e2e8f0" strokeOpacity="0.88" strokeWidth="1.2" />

            {/* Mil-Dot Ticks along axes */}
            {[-75, -50, -25, 25, 50, 75].map((offset) => (
              <React.Fragment key={offset}>
                <line
                  x1={offset}
                  y1="-4"
                  x2={offset}
                  y2="4"
                  stroke={fpsWeapon === 'railgun_fps' ? '#38bdf8' : '#67e8f9'}
                  strokeWidth="1.3"
                />
                <line
                  x1="-4"
                  y1={offset}
                  x2="4"
                  y2={offset}
                  stroke={fpsWeapon === 'railgun_fps' ? '#38bdf8' : '#67e8f9'}
                  strokeWidth="1.3"
                />
              </React.Fragment>
            ))}

            {/* Illuminated Center Dot */}
            <circle
              cx="0"
              cy="0"
              r="2.4"
              fill={fpsWeapon === 'railgun_fps' ? '#38bdf8' : '#ef4444'}
            />
          </svg>

          {/* Scope Telemetry Strip */}
          <div className="absolute bottom-[19%] sm:bottom-[17%] left-1/2 -translate-x-1/2 flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#080f1d]/90 border border-cyan-400/35 text-[11px] font-mono-tabular text-cyan-100 shadow-lg">
            <span className="font-bold text-cyan-300">
              {fpsWeapon === 'railgun_fps' ? 'EM-SCOPE' : 'AWP OPTIC'} · {fpsScopeZoom.toFixed(1)}x
            </span>
            <span className="text-white/25">|</span>
            <span>
              거리{' '}
              <strong className="text-amber-300">
                {fpsRangeMeters !== null ? `${fpsRangeMeters.toFixed(1)}m` : '---.-m'}
              </strong>
            </span>
            <span className="hidden sm:inline text-white/25">|</span>
            <span className="hidden sm:inline text-slate-300">
              휠/Z 배율 · 우클릭/Q 해제
            </span>
          </div>
        </div>
      )}

      {/* Center Crosshair (FPS GTA mode, hidden when full sniper scope is open) */}
      {playMode === 'fps' && !isScoped && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div
            className={`relative flex items-center justify-center transition-all duration-100 ${
              fpsAiming ? 'w-4 h-4' : 'w-6 h-6'
            }`}
          >
            <span
              className={`absolute w-1 h-1 rounded-full shadow ${
                fpsAiming ? 'bg-cyan-300' : 'bg-amber-300'
              }`}
            />
            <span className="absolute top-0 w-0.5 h-1.5 bg-white/85" />
            <span className="absolute bottom-0 w-0.5 h-1.5 bg-white/85" />
            <span className="absolute left-0 h-0.5 w-1.5 bg-white/85" />
            <span className="absolute right-0 h-0.5 w-1.5 bg-white/85" />
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      <div className="fixed top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 z-30 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        {playMode === 'fps' ? (
          <>
            <div
              className={`pointer-events-auto bg-[#0b1221]/92 border border-white/15 rounded-xl px-3 sm:px-3.5 py-2 sm:py-2.5 shadow-xl flex items-center gap-2.5 sm:gap-3 ${
                compactFps ? 'max-w-[calc(100vw-130px)]' : 'max-w-[calc(100vw-215px)]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-xs font-bold text-amber-300 tracking-tight">
                    1인칭 GTA
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-200">
                    제압 {gtaHits}
                  </span>
                  {zombieCount > 0 && (
                    <span className="text-[11px] font-mono-tabular text-lime-300 font-semibold">
                      좀비 {zombieCount}
                    </span>
                  )}
                </div>
                {!compactFps && (
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    WASD 이동 · 1-6 총기 · I 인벤토리 · 우클릭/Q 조준 · 우클릭 드래그 회전 · 좌클릭/G 발사
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 pl-2 border-l border-white/10 shrink-0">
                <span className="text-[10px] text-slate-400">체력</span>
                <div className="w-12 sm:w-16 h-2 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.max(0, Math.min(100, stamina))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onExitFps();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0c1322]/94 hover:bg-orange-500 border border-white/15 hover:border-orange-400 text-xs font-semibold text-white shadow-xl whitespace-nowrap transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{compactFps ? '복귀' : '파괴 모드로 복귀 (ESC)'}</span>
              </button>

              {compactFps && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setFpsDrawerOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0c1322]/94 hover:bg-[#172542] border border-amber-400/45 text-[11px] font-bold text-amber-200 shadow-xl whitespace-nowrap cursor-pointer"
                >
                  <LayoutPanelLeft className="w-3.5 h-3.5" />
                  <span>총기 ({FPS_WEAPON_MAP[fpsWeapon]?.shortName ?? '선택'})</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="pointer-events-auto bg-[#171307]/94 border border-amber-400/40 rounded-xl px-4 py-2.5 shadow-xl flex flex-wrap items-center gap-4">
              <div>
                <div className="text-xs font-bold text-amber-300 tracking-wide">
                  THE BACKROOMS · LEVEL 0
                </div>
                <div className="text-[11px] text-amber-100/75 mt-0.5">
                  괴물로부터 도망치세요 · WASD / 조이스틱 · 우클릭 드래그 시점 회전
                </div>
              </div>

              <div className="h-7 w-px bg-amber-300/20" />

              <div>
                <div className="text-[10px] text-amber-200/70">괴물 거리</div>
                <div
                  className={`font-mono-tabular text-sm font-bold ${
                    monsterDistance < 9 ? 'text-red-400' : 'text-amber-200'
                  }`}
                >
                  {monsterDistance.toFixed(1)}m
                </div>
              </div>

              <div>
                <div className="text-[10px] text-amber-200/70">생존 시간</div>
                <div className="font-mono-tabular text-sm font-semibold text-white">
                  {backroomsSurvivedSec.toFixed(1)}초
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-amber-200/70">체력</span>
                <div className="w-16 h-2 rounded-full bg-black/50 overflow-hidden border border-amber-300/25">
                  <div
                    className={`h-full transition-all duration-100 ${
                      stamina < 25 ? 'bg-red-400' : 'bg-amber-300'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, stamina))}%` }}
                  />
                </div>
              </div>
            </div>

            <div
              className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1a0c0e]/94 border border-red-500/45 text-xs font-semibold text-red-200 shadow-xl"
              title="괴물에게 죽기 전까지 파괴 모드로 돌아갈 수 없습니다"
            >
              <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span>탈출 불가 · 괴물에게 죽어야 파괴 모드 복귀</span>
            </div>
          </>
        )}
      </div>

      {/* Bottom-Left Virtual Joystick + Sprint Control */}
      {playMode !== 'backrooms_dead' && (
        <div
          className={`fixed z-30 flex items-end pointer-events-auto ${
            compactFps ? 'bottom-3 left-3 gap-2' : 'bottom-6 left-5 gap-3'
          }`}
        >
          <div
            ref={joyContainerRef}
            onPointerDown={(e) => {
              e.stopPropagation();
              joyPointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateJoystickFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (joyPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              updateJoystickFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (joyPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              resetJoystick();
            }}
            onPointerCancel={(e) => {
              if (joyPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              resetJoystick();
            }}
            className={`relative rounded-full border-2 shadow-2xl touch-none flex items-center justify-center cursor-grab active:cursor-grabbing ${
              compactFps ? 'w-24 h-24' : 'w-32 h-32'
            } ${
              playMode === 'backrooms'
                ? 'bg-[#1a1507]/85 border-amber-400/45'
                : 'bg-[#0b1220]/85 border-white/25'
            }`}
            title="조이스틱으로 이동"
          >
            <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
            <div className="absolute top-1.5 text-[9px] font-bold text-white/40 pointer-events-none">W</div>
            <div className="absolute bottom-1.5 text-[9px] font-bold text-white/40 pointer-events-none">S</div>
            <div className="absolute left-2 text-[9px] font-bold text-white/40 pointer-events-none">A</div>
            <div className="absolute right-2 text-[9px] font-bold text-white/40 pointer-events-none">D</div>

            <div
              className={`rounded-full border-2 shadow-lg pointer-events-none transition-transform duration-75 ${
                compactFps ? 'w-9 h-9' : 'w-12 h-12'
              } ${
                playMode === 'backrooms'
                  ? 'bg-amber-400/85 border-amber-100'
                  : 'bg-slate-200/90 border-white'
              }`}
              style={{
                transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              }}
            />
          </div>

          <button
            type="button"
            onPointerDown={handleToggleSprint}
            className={`flex flex-col items-center justify-center rounded-2xl border font-bold shadow-xl transition-colors cursor-pointer ${
              compactFps ? 'w-11 h-11 text-[10px]' : 'w-14 h-14 text-[11px]'
            } ${
              sprintLocked
                ? 'bg-amber-500 text-slate-950 border-amber-200'
                : 'bg-[#0c1322]/90 text-slate-200 border-white/20 hover:bg-[#162138]'
            }`}
            title="달리기 전환 (Shift)"
          >
            <Zap className="w-4 h-4 mb-0.5" />
            <span>달리기</span>
          </button>
        </div>
      )}

      {/* GTA 1-6 Firearms Hotbar + Inventory Button (desktop wide bottom-center, compact uses slide-out sidebar) */}
      {playMode === 'fps' && !compactFps && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
          <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-lg bg-[#0b1220]/85 border border-white/10 text-[11px] text-slate-300">
            <Crosshair className="w-3.5 h-3.5 text-amber-300" />
            <span>달리는 자동차에 치이면 백룸으로 추락합니다</span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#0b1221]/92 border border-white/15 shadow-2xl">
            {hotbarWeapons.map((wId, idx) => {
              const spec = FPS_WEAPON_MAP[wId] ?? FPS_WEAPONS[0];
              const active = fpsWeapon === wId;
              const slotKey = String(idx + 1);
              return (
                <button
                  key={`${idx}-${wId}`}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectFpsWeapon(wId);
                  }}
                  className={`relative flex flex-col items-center justify-center w-14 sm:w-16 h-14 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                      : 'bg-[#111a2e]/85 border-white/10 text-slate-300 hover:bg-[#192642] hover:text-white'
                  }`}
                  title={`${slotKey}. ${spec.name} (${spec.fireMode})`}
                >
                  <span
                    className={`absolute top-1 left-1.5 text-[9px] font-mono-tabular font-bold ${
                      active ? 'text-amber-300' : 'text-slate-500'
                    }`}
                  >
                    {slotKey}
                  </span>
                  <span style={{ color: active ? spec.accentHex : undefined }}>
                    <FpsWeaponSilhouette id={spec.id} className="w-8 sm:w-9 h-5" />
                  </span>
                  <span className="text-[10px] font-bold leading-tight mt-0.5 truncate max-w-[54px]">
                    {spec.shortName}
                  </span>
                </button>
              );
            })}

            <div className="w-px h-10 bg-white/12 mx-0.5" />

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onOpenInventory();
              }}
              className="relative flex flex-col items-center justify-center w-14 sm:w-16 h-14 rounded-xl border border-sky-400/45 bg-[#122038] hover:bg-[#1a2e52] text-sky-200 hover:text-white transition-colors cursor-pointer"
              title="1인칭 무기 인벤토리 열기 (단축키 I · 총 12종)"
            >
              <span className="absolute top-1 left-1.5 text-[9px] font-mono-tabular font-bold text-sky-300">
                I
              </span>
              <Backpack className="w-4 h-4 mb-0.5" />
              <span className="text-[10px] font-bold leading-tight">인벤토리</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact FPS Weapon Sidebar Drawer (portrait / narrow / short screens) */}
      {playMode === 'fps' && compactFps && fpsDrawerOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/55 pointer-events-auto"
          onPointerDown={(e) => {
            e.stopPropagation();
            setFpsDrawerOpen(false);
          }}
        >
          <aside
            className="h-full w-[min(300px,82vw)] bg-[#0b1221] border-l border-white/15 shadow-2xl flex flex-col text-white"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#0f192d]">
              <span className="text-xs font-extrabold text-amber-300">1인칭 총기 선택 (1~6)</span>
              <button
                type="button"
                onClick={() => setFpsDrawerOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-red-500/25 cursor-pointer"
                aria-label="총기 사이드바 닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              {hotbarWeapons.map((wId, idx) => {
                const spec = FPS_WEAPON_MAP[wId] ?? FPS_WEAPONS[0];
                const active = fpsWeapon === wId;
                return (
                  <button
                    key={`${idx}-${wId}`}
                    type="button"
                    onClick={() => {
                      onSelectFpsWeapon(wId);
                      setFpsDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#111b31] border-white/10 text-slate-200 hover:bg-[#182542]'
                    }`}
                  >
                    <span className="font-mono-tabular text-xs font-bold opacity-70">{idx + 1}</span>
                    <span style={{ color: spec.accentHex }}>
                      <FpsWeaponSilhouette id={spec.id} className="w-9 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{spec.name}</div>
                      <div className="text-[10px] text-slate-400">{spec.fireMode}</div>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setFpsDrawerOpen(false);
                  onOpenInventory();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-sky-500/20 border border-sky-400/50 text-sky-200 text-xs font-bold cursor-pointer mt-2"
              >
                <Backpack className="w-4 h-4" />
                <span>전체 12종 총기 인벤토리</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right-Side GTA Combat Action Buttons */}
      {playMode === 'fps' && (
        <div
          className={`fixed z-30 flex items-end pointer-events-auto ${
            compactFps ? 'bottom-3 right-3 gap-1.5' : 'bottom-6 right-5 gap-2.5 sm:gap-3'
          }`}
        >
          <div className="flex flex-col items-center gap-1.5">
            {isScoped && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onCycleScopeZoom();
                }}
                className="px-2 py-1 rounded-lg bg-[#0c182c]/95 hover:bg-cyan-500 border border-cyan-400/60 text-cyan-200 hover:text-slate-950 font-mono-tabular text-[11px] font-bold shadow-xl transition-colors cursor-pointer flex items-center gap-1"
                title="저격 배율 전환 (휠 또는 Z)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>{fpsScopeZoom}x</span>
              </button>
            )}

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onToggleAim();
              }}
              className={`rounded-full border-2 flex flex-col items-center justify-center shadow-2xl transition-all cursor-pointer ${
                compactFps ? 'w-11 h-11' : 'w-14 h-14'
              } ${
                fpsAiming
                  ? 'bg-cyan-400 text-slate-950 border-cyan-100 scale-95'
                  : isSniperClass
                    ? 'bg-[#0e2038]/94 hover:bg-[#163154] border-cyan-400/70 text-cyan-200'
                    : 'bg-[#0c1322]/92 hover:bg-[#17233b] border-white/30 text-slate-200'
              }`}
              title={
                isSniperClass
                  ? '저격 조준경 켜기/끄기 (우클릭 또는 Q)'
                  : '정밀 조준 켜기/끄기 (우클릭 또는 Q)'
              }
            >
              <Focus className={compactFps ? 'w-4 h-4' : 'w-5 h-5'} />
              <span className="text-[9px] font-bold">{isSniperClass ? '스코프' : '조준'}</span>
            </button>
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onJump();
            }}
            className={`rounded-full bg-[#0c1322]/92 hover:bg-[#17233b] active:scale-95 border-2 border-sky-400/50 text-sky-200 flex flex-col items-center justify-center shadow-2xl transition-transform cursor-pointer ${
              compactFps ? 'w-11 h-11' : 'w-14 h-14'
            }`}
            title="점프 (Space)"
          >
            <ArrowUp className={compactFps ? 'w-4 h-4' : 'w-5 h-5'} />
            <span className="text-[9px] font-bold">점프</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onPunch();
            }}
            className={`rounded-full bg-rose-600/92 hover:bg-rose-500 active:scale-92 border-2 border-rose-200/75 text-white flex flex-col items-center justify-center shadow-2xl transition-transform cursor-pointer ${
              compactFps ? 'w-12 h-12' : 'w-16 h-16'
            }`}
            title="주먹질 (E)"
          >
            <FistSvg />
            <span className="text-[10px] font-bold mt-0.5">주먹</span>
          </button>

          <button
            type="button"
            onPointerDown={handleGunPointerDown}
            onPointerUp={handleGunPointerEnd}
            onPointerCancel={handleGunPointerEnd}
            onPointerLeave={handleGunPointerEnd}
            className={`rounded-full bg-amber-500 hover:bg-amber-400 active:scale-92 border-2 border-amber-100 text-slate-950 flex flex-col items-center justify-center shadow-2xl transition-transform cursor-pointer ${
              compactFps ? 'w-14 h-14' : 'w-20 h-20'
            }`}
            title="발사 (좌클릭 / G 또는 길게 누르기)"
          >
            <BulletSvg />
            <span className="text-[11px] font-extrabold mt-0.5">발사</span>
          </button>
        </div>
      )}

      {/* Monster Death / Jumpscare Screen before Returning to Destruction Mode */}
      {playMode === 'backrooms_dead' && (
        <div className="fixed inset-0 z-50 bg-red-950/78 flex items-center justify-center p-6 pointer-events-auto">
          <div className="max-w-sm w-full bg-[#130608]/96 border border-red-500/65 rounded-2xl p-6 text-center shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-full bg-red-500/20 border border-red-400/50 flex items-center justify-center text-red-400 mb-3">
              <Skull className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-extrabold text-red-200">괴물에게 잡혔습니다</h2>
            <p className="text-xs text-slate-300 mt-1.5">
              백룸 생존 시간{' '}
              <span className="font-mono-tabular font-bold text-amber-300">
                {backroomsSurvivedSec.toFixed(1)}초
              </span>
              <br />
              잠시 후 도시 파괴 모드로 복귀합니다
            </p>
            <button
              type="button"
              onClick={onFinishBackroomsDeath}
              className="mt-4 w-full py-2.5 rounded-xl bg-red-500 hover:bg-red-400 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              파괴 모드로 복귀하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
