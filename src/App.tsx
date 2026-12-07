import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Map,
  Moon,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ALL_CITIES, KOREA_CITIES } from './data/koreaCities';
import { DEFAULT_HOTBAR_IDS, WEAPON_MAP } from './data/weapons';
import { CityDestructionEngine } from './engine/CityDestructionEngine';
import { soundEngine } from './engine/sound';
import {
  CameraPreset,
  CityDestructionStats,
  CreatureId,
  EternatusForm,
  InteractionMode,
  KoreaCitySpec,
  WeaponId,
} from './types/city';
import { KoreaGoogleMapModal } from './components/KoreaGoogleMapModal';
import { ControlDock } from './components/ControlDock';
import { WeaponInventoryModal } from './components/WeaponInventoryModal';

const HOTBAR_STORAGE_KEY = 'k_city_hotbar_v1';

function loadSavedHotbar(): WeaponId[] {
  try {
    const raw = localStorage.getItem(HOTBAR_STORAGE_KEY);
    if (!raw) return [...DEFAULT_HOTBAR_IDS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 7) {
      return [...DEFAULT_HOTBAR_IDS];
    }
    return parsed.map((id, idx) =>
      typeof id === 'string' && id in WEAPON_MAP ? (id as WeaponId) : DEFAULT_HOTBAR_IDS[idx]
    );
  } catch {
    return [...DEFAULT_HOTBAR_IDS];
  }
}

const INITIAL_STATS: CityDestructionStats = {
  totalSegments: 0,
  destroyedSegments: 0,
  totalBuildings: 0,
  destroyedBuildings: 0,
  destructionPercent: 0,
  estimatedLossTrillionKRW: 0,
  shotsFired: 0,
};

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || '알 수 없는 오류' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AppErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#090d16] text-slate-100 p-6">
          <div className="max-w-md w-full bg-[#101829] border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
            <h1 className="text-lg font-bold text-white">화면을 불러오는 중 문제가 발생했습니다</h1>
            <p className="text-xs text-slate-400 mt-2 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-semibold cursor-pointer"
            >
              새로고침
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CityDestructionEngine | null>(null);

  const [currentCity, setCurrentCity] = useState<KoreaCitySpec>(KOREA_CITIES[0]);
  const [hotbarWeapons, setHotbarWeapons] = useState<WeaponId[]>(loadSavedHotbar);
  const [activeWeapon, setActiveWeapon] = useState<WeaponId>(() => loadSavedHotbar()[0]);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('attack');
  const [isNight, setIsNight] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [summonedCreatures, setSummonedCreatures] = useState<Record<CreatureId, boolean>>({
    godzilla: false,
    dialga: false,
    pikachu: false,
    eternatus: false,
  });
  const [eternatusForm, setEternatusForm] = useState<EternatusForm>('normal');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [stats, setStats] = useState<CityDestructionStats>(INITIAL_STATS);
  const [cityHistory, setCityHistory] = useState<Record<string, number>>({});
  const [landmarkNotice, setLandmarkNotice] = useState<string | null>(null);
  const [realWorldStatus, setRealWorldStatus] = useState<{
    loading: boolean;
    message: string | null;
  }>({ loading: false, message: null });
  const [webglError, setWebglError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const currentCityIdRef = useRef(currentCity.id);
  currentCityIdRef.current = currentCity.id;

  const landmarkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new CityDestructionEngine(mount, {
        onStatsChange: (nextStats) => {
          setStats(nextStats);
          setCityHistory((prev) => ({
            ...prev,
            [currentCityIdRef.current]: nextStats.destructionPercent,
          }));
        },
        onLandmarkDestroyed: (name) => {
          setLandmarkNotice(name);
          if (landmarkTimerRef.current) window.clearTimeout(landmarkTimerRef.current);
          landmarkTimerRef.current = window.setTimeout(() => {
            setLandmarkNotice(null);
          }, 3200);
        },
        onWebGLContextError: (msg) => setWebglError(msg),
        onRealWorldStatus: (status) => setRealWorldStatus(status),
      });

      void engine.loadCity(KOREA_CITIES[0], true);
      engine.setWeapon(loadSavedHotbar()[0]);
      engine.setInteractionMode('attack');
      engineRef.current = engine;

      return () => {
        if (landmarkTimerRef.current) window.clearTimeout(landmarkTimerRef.current);
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglError('이 브라우저 환경에서 WebGL 3D 가속을 초기화할 수 없습니다.');
    }
  }, []);

  const handleSelectCity = useCallback((city: KoreaCitySpec) => {
    setCurrentCity(city);
    setLandmarkNotice(null);
    void engineRef.current?.loadCity(city, true);
  }, []);

  const handleSelectWeapon = useCallback((weapon: WeaponId) => {
    setActiveWeapon(weapon);
    engineRef.current?.setWeapon(weapon);
    setInteractionMode('attack');
    engineRef.current?.setInteractionMode('attack');
  }, []);

  const handleAssignHotbarSlot = useCallback((slotIndex: number, weaponId: WeaponId) => {
    setHotbarWeapons((prev) => {
      const next = [...prev];
      const existingIdx = next.indexOf(weaponId);
      if (existingIdx !== -1 && existingIdx !== slotIndex) {
        next[existingIdx] = next[slotIndex];
      }
      next[slotIndex] = weaponId;
      try {
        localStorage.setItem(HOTBAR_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleResetHotbar = useCallback(() => {
    const next = [...DEFAULT_HOTBAR_IDS];
    setHotbarWeapons(next);
    handleSelectWeapon(next[0]);
    try {
      localStorage.setItem(HOTBAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, [handleSelectWeapon]);

  const handleChangeMode = useCallback((mode: InteractionMode) => {
    setInteractionMode(mode);
    engineRef.current?.setInteractionMode(mode);
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleToggleCreature = useCallback((id: CreatureId) => {
    const next = engineRef.current?.toggleCreatureSummon(id);
    if (typeof next === 'boolean') {
      setSummonedCreatures((prev) => ({ ...prev, [id]: next }));
    }
  }, []);

  const handleSelectEternatusForm = useCallback((form: EternatusForm) => {
    setEternatusForm(form);
    setSummonedCreatures((prev) => ({ ...prev, eternatus: true }));
    engineRef.current?.summonEternatus(form);
  }, []);

  const handleDismissEternatus = useCallback(() => {
    setSummonedCreatures((prev) => ({ ...prev, eternatus: false }));
    engineRef.current?.dismissEternatus();
  }, []);

  const handleResetCity = useCallback(() => {
    setLandmarkNotice(null);
    engineRef.current?.resetCity();
  }, []);

  const handleToggleNight = useCallback(() => {
    setIsNight((prev) => {
      const next = !prev;
      engineRef.current?.setNightMode(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handlePrevCity = useCallback(() => {
    const idx = ALL_CITIES.findIndex(
      (c) => c.id === currentCity.id || currentCity.id.startsWith(`${c.id}_`)
    );
    const safeIdx = idx === -1 ? 0 : idx;
    const prevIdx = (safeIdx - 1 + ALL_CITIES.length) % ALL_CITIES.length;
    handleSelectCity(ALL_CITIES[prevIdx]);
  }, [currentCity.id, handleSelectCity]);

  const handleNextCity = useCallback(() => {
    const idx = ALL_CITIES.findIndex(
      (c) => c.id === currentCity.id || currentCity.id.startsWith(`${c.id}_`)
    );
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx = (safeIdx + 1) % ALL_CITIES.length;
    handleSelectCity(ALL_CITIES[nextIdx]);
  }, [currentCity.id, handleSelectCity]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'Escape') {
        if (inventoryOpen) {
          setInventoryOpen(false);
          return;
        }
        if (mapModalOpen) {
          setMapModalOpen(false);
          return;
        }
      }
      if (e.key.toLowerCase() === 'i' && !mapModalOpen) {
        setInventoryOpen((prev) => !prev);
        return;
      }
      if (mapModalOpen || inventoryOpen) return;

      const slotNum = Number(e.key);
      if (slotNum >= 1 && slotNum <= 7) {
        const slotWeapon = hotbarWeapons[slotNum - 1];
        if (slotWeapon) {
          handleSelectWeapon(slotWeapon);
          return;
        }
      }
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key.toLowerCase() === 'm') {
        setMapModalOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'r') {
        handleResetCity();
      } else if (e.key === ' ') {
        e.preventDefault();
        handleChangeMode(interactionMode === 'attack' ? 'orbit' : 'attack');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleChangeMode,
    handleResetCity,
    handleSelectWeapon,
    hotbarWeapons,
    interactionMode,
    inventoryOpen,
    mapModalOpen,
  ]);

  return (
    <AppErrorBoundary>
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="ko"
        libraries={['places', 'marker']}
      >
      <div className="relative w-full h-full overflow-hidden bg-[#090d16]">
        {/* Demo Key Quota Banner (top-level state, persists cleanly) */}
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Isolated 3D WebGL Viewport */}
        <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

        {/* Graceful WebGL Error Fallback */}
        {webglError && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#090d16] p-6">
            <div className="max-w-md w-full bg-[#101829] border border-white/15 rounded-2xl p-6 text-center">
              <h1 className="text-lg font-bold text-white">3D 렌더링 오류</h1>
              <p className="text-sm text-slate-300 mt-2">{webglError}</p>
            </div>
          </div>
        )}

        {/* Top-Left Compact City & Primary Actions Bar */}
        <header className="fixed top-4 left-4 right-4 z-20 flex flex-wrap items-start justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[#0c1322]/92 border border-white/12 rounded-xl px-3.5 py-2.5 shadow-xl">
            <div className="pr-2 border-r border-white/10">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-white tracking-tight whitespace-nowrap">
                  {currentCity.name}
                </h1>
                <span className="text-xs text-orange-300 font-medium whitespace-nowrap">
                  {currentCity.districtName ?? currentCity.region}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[270px] sm:max-w-[380px]">
                {realWorldStatus.message && !realWorldStatus.loading
                  ? `${currentCity.province} · ${realWorldStatus.message}`
                  : `${currentCity.province} · ${currentCity.coordinates}`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setMapModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>한국·세계 지도 선택</span>
            </button>

            <button
              type="button"
              onClick={handleResetCity}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#162035] hover:bg-[#1e2c47] text-slate-200 border border-white/10 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
              title="도시 재건 (단축키 R)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">재건</span>
            </button>

            <button
              type="button"
              onClick={handleToggleNight}
              className="p-1.5 rounded-lg bg-[#162035] hover:bg-[#1e2c47] text-slate-200 border border-white/10 transition-colors cursor-pointer"
              aria-label={isNight ? '주간 모드로 전환' : '야간 모드로 전환'}
              title={isNight ? '주간 모드' : '야간 모드'}
            >
              {isNight ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-sky-300" />}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="p-1.5 rounded-lg bg-[#162035] hover:bg-[#1e2c47] text-slate-200 border border-white/10 transition-colors cursor-pointer"
              aria-label={isMuted ? '소리 켜기' : '음소거'}
              title={isMuted ? '소리 켜기' : '음소거'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-slate-200" />}
            </button>
          </div>

          {/* Top-Right Compact Destruction Counter */}
          <div className="pointer-events-auto bg-[#0c1322]/92 border border-white/12 rounded-xl px-4 py-2.5 shadow-xl flex items-center gap-4">
            <div>
              <div className="text-[11px] text-slate-400">도시 파괴율</div>
              <div className="font-mono-tabular text-base font-bold text-orange-400">
                {stats.destructionPercent.toFixed(1)}%
              </div>
            </div>

            <div className="h-7 w-px bg-white/10" />

            <div>
              <div className="text-[11px] text-slate-400">붕괴 건물</div>
              <div className="font-mono-tabular text-sm font-semibold text-white">
                {stats.destroyedBuildings}
                <span className="text-slate-500"> / {stats.totalBuildings}</span>
              </div>
            </div>

            <div className="hidden sm:block h-7 w-px bg-white/10" />

            <div className="hidden sm:block">
              <div className="text-[11px] text-slate-400">피해 추산</div>
              <div className="font-mono-tabular text-sm font-semibold text-slate-200">
                ₩{stats.estimatedLossTrillionKRW.toFixed(1)}조
              </div>
            </div>
          </div>
        </header>

        {/* Real-world 3D Geometry Loading Indicator */}
        {realWorldStatus.loading && (
          <div className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none">
            <div className="px-5 py-3 rounded-xl bg-[#0c1322]/95 border border-orange-500/60 text-sm font-semibold text-white shadow-2xl">
              {realWorldStatus.message || '실제 건물 · 도로 3D 지형 불러오는 중...'}
            </div>
          </div>
        )}

        {/* Landmark Destroyed Toast */}
        {landmarkNotice && (
          <div className="fixed top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
            <div className="px-4 py-2 rounded-lg bg-[#191215]/95 border border-red-500/50 text-xs font-semibold text-red-200 shadow-lg whitespace-nowrap">
              랜드마크 완파 · {landmarkNotice}
            </div>
          </div>
        )}

        {/* Subtle Bottom-Corner Controls Hint when Dock Collapsed */}
        {dockCollapsed && (
          <div className="fixed bottom-4 right-4 z-20 pointer-events-none hidden md:block">
            <span className="text-[11px] text-slate-400 bg-[#0c1322]/85 border border-white/10 px-2.5 py-1 rounded-lg">
              좌클릭: 무기 발사 · 우클릭 드래그: 회전 · H: 컨트롤 열기
            </span>
          </div>
        )}

        {/* Collapsible Bottom Control Dock */}
        <ControlDock
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((p) => !p)}
          hotbarWeapons={hotbarWeapons}
          activeWeapon={activeWeapon}
          onSelectWeapon={handleSelectWeapon}
          onOpenInventory={() => setInventoryOpen(true)}
          interactionMode={interactionMode}
          onChangeMode={handleChangeMode}
          onSelectCameraPreset={handleCameraPreset}
          summonedCreatures={summonedCreatures}
          eternatusForm={eternatusForm}
          onToggleCreature={handleToggleCreature}
          onSelectEternatusForm={handleSelectEternatusForm}
          onDismissEternatus={handleDismissEternatus}
          onPrevCity={handlePrevCity}
          onNextCity={handleNextCity}
          cityName={currentCity.districtName ? `${currentCity.name} (${currentCity.districtName})` : currentCity.name}
        />

        {/* Weapon Inventory & 1-7 Hotbar Configurator Modal */}
        <WeaponInventoryModal
          isOpen={inventoryOpen}
          hotbarWeapons={hotbarWeapons}
          activeWeapon={activeWeapon}
          onAssignSlot={handleAssignHotbarSlot}
          onSelectWeapon={handleSelectWeapon}
          onResetHotbar={handleResetHotbar}
          onClose={() => setInventoryOpen(false)}
        />

        {/* Google Maps South Korea 도·시·구 Precision Selector Modal */}
        <KoreaGoogleMapModal
          isOpen={mapModalOpen}
          currentCity={currentCity}
          cityDestructionHistory={cityHistory}
          onSelectCity={handleSelectCity}
          onClose={() => setMapModalOpen(false)}
        />
      </div>
      </APIProvider>
    </AppErrorBoundary>
  );
}
