import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Ban,
  Eye,
  Home,
  LayoutPanelLeft,
  Map,
  Megaphone,
  Moon,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { ALL_CITIES, KOREA_CITIES } from './data/koreaCities';
import { DEFAULT_HOTBAR_IDS, WEAPON_MAP } from './data/weapons';
import { DEFAULT_FPS_HOTBAR_IDS, FPS_WEAPON_MAP } from './data/fpsWeapons';
import { CityDestructionEngine } from './engine/CityDestructionEngine';
import { soundEngine } from './engine/sound';
import {
  CameraPreset,
  CityDestructionStats,
  CreatureBattleHudState,
  CreatureId,
  DestroyedCityEntry,
  EternatusForm,
  FpsWeaponId,
  GameSettings,
  GtaBackroomsHudState,
  InteractionMode,
  KoreaCitySpec,
  PlayerCareerStats,
  PlayerRankingEntry,
  WeaponId,
  WeatherState,
} from './types/city';
import { KoreaGoogleMapModal } from './components/KoreaGoogleMapModal';
import { ControlDock } from './components/ControlDock';
import { CompactUiSidebar } from './components/CompactUiSidebar';
import { WeaponInventoryModal } from './components/WeaponInventoryModal';
import { FpsWeaponInventoryModal } from './components/FpsWeaponInventoryModal';
import { GtaBackroomsOverlay } from './components/GtaBackroomsOverlay';
import { LobbyScreen } from './components/LobbyScreen';
import { AdminDashboard } from './components/AdminDashboard';
import { RankingsModal } from './components/RankingsModal';
import { SettingsModal } from './components/SettingsModal';
import { PatchNotesModal } from './components/PatchNotesModal';
import {
  DEFAULT_WEATHER_STATE,
  WEATHER_OPTIONS,
  WeatherControlPanel,
  WeatherIcon,
} from './components/WeatherControlPanel';
import { useViewportLayout } from './hooks/useViewportLayout';
import {
  ActiveBanInfo,
  DirectNoticeItem,
  GlobalAnnouncementItem,
  MaintenanceState,
  getCachedPublicIp,
  getOrCreateDeviceId,
  getOrCreateRuntimeSessionId,
  isRealPublicIp,
  logoutAdminConsole,
  resolvePublicClientIp,
  sendSessionHeartbeat,
  sendSessionLeaveBeacon,
  subscribePublicIpResolved,
} from './services/adminApi';
import {
  deletePlayerRankingRecord,
  deletePublicDestructionRecord,
  ensureUserProfile,
  heartbeatUserPresenceInFirestore,
  loadAnnouncementsFromFirestore,
  loadGuestCareerStats,
  loadGuestDestroyedCities,
  loadLocalSettings,
  loadPublicDestroyedCities,
  loadPublicPlayerRankings,
  loadUserDestroyedCities,
  loadUserRankingStats,
  normalizeDocId,
  recordUserLoginMetadata,
  saveGuestCareerStats,
  saveGuestDestroyedCity,
  saveLocalSettings,
  syncNicknameToPublicRecords,
  syncNicknameToRanking,
  syncUserRecordsToPublic,
  updateUserNickname,
  updateUserSettings,
  upsertUserDestroyedCity,
  upsertUserRankingStats,
} from './services/userRecords';
import {
  buildLeaderboardEntries,
  calculateRankScore,
  mergeCareerStats,
  sanitizeCareerStats,
} from './utils/ranking';

const HOTBAR_STORAGE_KEY = 'k_city_hotbar_v1';
const FPS_HOTBAR_STORAGE_KEY = 'k_city_fps_hotbar_v1';

function resolveRecordCityId(entry: DestroyedCityEntry): string {
  const direct = ALL_CITIES.find((c) => c.id === entry.cityId);
  if (direct) return direct.id;
  if (entry.districtName) {
    const base = ALL_CITIES.find((c) => c.name === entry.cityName);
    const dist = base?.districts?.find((d) => d.name === entry.districtName);
    if (base && dist) {
      return `${base.id}_${dist.name}`;
    }
  }
  const byHash = ALL_CITIES.find((c) => normalizeDocId(c.id) === entry.cityId);
  return byHash ? byHash.id : entry.cityId;
}

function formatBanCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}일 ${hours}시간 ${mins}분`;
  if (hours > 0) return `${hours}시간 ${mins}분 ${secs}초`;
  if (mins > 0) return `${mins}분 ${secs}초`;
  return `${secs}초`;
}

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

function loadSavedFpsHotbar(): FpsWeaponId[] {
  try {
    const raw = localStorage.getItem(FPS_HOTBAR_STORAGE_KEY);
    if (!raw) return [...DEFAULT_FPS_HOTBAR_IDS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 6) {
      return [...DEFAULT_FPS_HOTBAR_IDS];
    }
    return parsed.map((id, idx) =>
      typeof id === 'string' && id in FPS_WEAPON_MAP
        ? (id as FpsWeaponId)
        : DEFAULT_FPS_HOTBAR_IDS[idx]
    );
  } catch {
    return [...DEFAULT_FPS_HOTBAR_IDS];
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

const INITIAL_HUD_STATE: GtaBackroomsHudState = {
  playMode: 'destruction',
  fpsWeapon: 'pistol',
  fpsAiming: false,
  fpsScopeZoom: 1,
  fpsRangeMeters: null,
  zombieCount: 0,
  gtaHits: 0,
  stamina: 100,
  fpsHp: 100,
  fpsMaxHp: 100,
  fpsDead: false,
  fpsDeathCause: null,
  fpsInfected: false,
  fpsBurning: false,
  fpsDamageFlash: false,
  hasSummonedVehicle: false,
  inVehicle: false,
  vehicleSpeedKmh: 0,
  vehicleRocketCooldown: 0,
  backroomsLevel: 0,
  noclipGlitch: false,
  noclipNotice: null,
  monsterDistance: 99,
  backroomsSurvivedSec: 0,
  crashFlash: false,
};

const INITIAL_BATTLE_STATE: CreatureBattleHudState = {
  active: false,
  fighters: [],
  winnerId: null,
  winnerName: null,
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

  const [showLobby, setShowLobby] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(loadLocalSettings);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [canRetryRedirect, setCanRetryRedirect] = useState(false);
  const [userNickname, setUserNickname] = useState('지휘관');
  const [destroyedRecords, setDestroyedRecords] = useState<DestroyedCityEntry[]>(
    loadGuestDestroyedCities
  );
  const [publicDestroyedRecords, setPublicDestroyedRecords] = useState<DestroyedCityEntry[]>([]);
  const [publicRecordsLoading, setPublicRecordsLoading] = useState(false);
  const [publicRecordsError, setPublicRecordsError] = useState<string | null>(null);
  const [careerStats, setCareerStats] = useState<PlayerCareerStats>(loadGuestCareerStats);
  const [publicRankings, setPublicRankings] = useState<PlayerRankingEntry[]>([]);
  const [rankingsLoading, setRankingsLoading] = useState(false);
  const [rankingsOpen, setRankingsOpen] = useState(false);

  const [currentCity, setCurrentCity] = useState<KoreaCitySpec>(KOREA_CITIES[0]);
  const [hotbarWeapons, setHotbarWeapons] = useState<WeaponId[]>(loadSavedHotbar);
  const [activeWeapon, setActiveWeapon] = useState<WeaponId>(() => loadSavedHotbar()[0]);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('attack');
  const [isNight, setIsNight] = useState(false);
  const [weather, setWeather] = useState<WeatherState>(DEFAULT_WEATHER_STATE);
  const [weatherPanelOpen, setWeatherPanelOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const viewport = useViewportLayout();
  const [summonedCreatures, setSummonedCreatures] = useState<Record<CreatureId, boolean>>({
    godzilla: false,
    dialga: false,
    pikachu: false,
    eternatus: false,
  });
  const [eternatusForm, setEternatusForm] = useState<EternatusForm>('normal');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [fpsHotbarWeapons, setFpsHotbarWeapons] = useState<FpsWeaponId[]>(loadSavedFpsHotbar);
  const [fpsInventoryOpen, setFpsInventoryOpen] = useState(false);
  const [stats, setStats] = useState<CityDestructionStats>(INITIAL_STATS);
  const [hudState, setHudState] = useState<GtaBackroomsHudState>(INITIAL_HUD_STATE);
  const [battleState, setBattleState] = useState<CreatureBattleHudState>(INITIAL_BATTLE_STATE);
  const [cityHistory, setCityHistory] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const item of loadGuestDestroyedCities()) {
      initial[item.cityId] = item.destructionPercent;
    }
    return initial;
  });
  const [landmarkNotice, setLandmarkNotice] = useState<string | null>(null);
  const [realWorldStatus, setRealWorldStatus] = useState<{
    loading: boolean;
    message: string | null;
  }>({ loading: false, message: null });
  const [webglError, setWebglError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [mapApiNotActivated, setMapApiNotActivated] = useState(false);

  const runtimeSessionIdRef = useRef<string>(getOrCreateRuntimeSessionId());
  const runtimeDeviceIdRef = useRef<string>(getOrCreateDeviceId());
  const lastFirestorePresenceRef = useRef<{
    uid: string;
    atMs: number;
    ip: string;
    city: string;
    playMode: string;
  } | null>(null);
  const [clientIp, setClientIp] = useState<string>(() => getCachedPublicIp() || 'unknown');
  const [adminSession, setAdminSession] = useState<{ token: string; expiresAtMs: number } | null>(
    null
  );
  const [showAdminDashboard, setShowAdminDashboard] = useState(false);
  const [activeBan, setActiveBan] = useState<ActiveBanInfo | null>(null);
  const [kickReason, setKickReason] = useState<string | null>(null);
  const [maintenanceState, setMaintenanceState] = useState<MaintenanceState | null>(null);
  const [globalAnnouncements, setGlobalAnnouncements] = useState<GlobalAnnouncementItem[]>([]);
  const [firestoreAnnouncements, setFirestoreAnnouncements] = useState<GlobalAnnouncementItem[]>([]);
  const [dismissedAnnIds, setDismissedAnnIds] = useState<Record<string, boolean>>({});
  const [directNotices, setDirectNotices] = useState<DirectNoticeItem[]>([]);
  const [dismissedDirectIds, setDismissedDirectIds] = useState<Record<string, boolean>>({});
  const [hiddenRecordIds, setHiddenRecordIds] = useState<string[]>([]);
  const [banClockMs, setBanClockMs] = useState(() => Date.now());

  const showLobbyRef = useRef(showLobby);
  showLobbyRef.current = showLobby;

  const playModeRef = useRef(hudState.playMode);
  playModeRef.current = hudState.playMode;

  const currentCityRef = useRef(currentCity);
  currentCityRef.current = currentCity;

  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;

  const userNicknameRef = useRef(userNickname);
  userNicknameRef.current = userNickname;

  const latestStatsRef = useRef(stats);
  latestStatsRef.current = stats;

  const careerStatsRef = useRef<PlayerCareerStats>(careerStats);
  careerStatsRef.current = careerStats;

  const prevRunStatsRef = useRef({
    cityKey: KOREA_CITIES[0].id,
    shotsFired: 0,
    destroyedBuildings: 0,
    completedThisRun: false,
  });
  const prevGtaHitsRef = useRef(0);
  const lastRankingSyncAtRef = useRef(0);
  const lastRankingSyncScoreRef = useRef(0);
  const lastFsAnnPollRef = useRef(0);

  const activeAuthUidRef = useRef<string | null>(null);
  const authTransitioningRef = useRef(false);
  const publicRefreshSeqRef = useRef(0);
  const rankingRefreshSeqRef = useRef(0);

  const landmarkTimerRef = useRef<number | null>(null);
  const recordSaveTimerRef = useRef<number | null>(null);
  const lastSavedStatsRef = useRef<Record<string, { pct: number; shots: number }>>({});
  const settingsSaveTimerRef = useRef<number | null>(null);

  // Sync Tailwind dark class + audio + engine visuals when settings change
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    soundEngine.setMuted(settings.soundMuted);
    soundEngine.setVolume(settings.soundVolume);
    soundEngine.setChannelVolumes(settings.soundChannels);
    engineRef.current?.applyVisualSettings({
      reflectionIntensity: settings.reflectionIntensity,
      graphicsQuality: settings.graphicsQuality,
    });
    saveLocalSettings(settings);
  }, [settings]);

  // Pause 3D OrbitControls / engine keys & release PointerLock whenever Lobby, Admin, Ban/Lock, or modal overlays are open
  useEffect(() => {
    const blockedByMaintenance = Boolean(maintenanceState?.enabled && !adminSession);
    const shouldReleasePointerLock =
      showLobby ||
      settingsOpen ||
      patchNotesOpen ||
      rankingsOpen ||
      showAdminDashboard ||
      Boolean(activeBan) ||
      Boolean(kickReason) ||
      blockedByMaintenance;

    engineRef.current?.setUiPaused(shouldReleasePointerLock);

    if (
      (showAdminDashboard || rankingsOpen || activeBan || kickReason || blockedByMaintenance) &&
      typeof document !== 'undefined' &&
      document.pointerLockElement
    ) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore pointer lock release errors
      }
    }
  }, [
    showLobby,
    settingsOpen,
    patchNotesOpen,
    rankingsOpen,
    showAdminDashboard,
    activeBan,
    kickReason,
    maintenanceState?.enabled,
    adminSession,
  ]);

  const refreshPlayerRankings = useCallback(async (uid?: string | null) => {
    const reqSeq = ++rankingRefreshSeqRef.current;
    const targetUid = uid !== undefined ? uid : authUserRef.current?.uid ?? null;
    setRankingsLoading(true);
    try {
      const list = await loadPublicPlayerRankings(targetUid);
      if (reqSeq !== rankingRefreshSeqRef.current) return;
      setPublicRankings(list);
    } catch (err) {
      console.warn('Failed to load rankings:', err);
    } finally {
      if (reqSeq === rankingRefreshSeqRef.current) {
        setRankingsLoading(false);
      }
    }
  }, []);

  const flushCareerStatsSync = useCallback(
    (force = false) => {
      if (authTransitioningRef.current) return;
      const cur = careerStatsRef.current;
      const user = authUserRef.current;
      if (!user) {
        saveGuestCareerStats(cur);
        return;
      }
      const targetUid = user.uid;
      const curScore = calculateRankScore(cur);
      const now = Date.now();
      if (
        !force &&
        now - lastRankingSyncAtRef.current < 8_000 &&
        Math.abs(curScore - lastRankingSyncScoreRef.current) < 40
      ) {
        return;
      }
      lastRankingSyncAtRef.current = now;
      lastRankingSyncScoreRef.current = curScore;
      const safeName = userNicknameRef.current || '지휘관';
      void upsertUserRankingStats(targetUid, safeName, cur)
        .then((merged) => {
          if (activeAuthUidRef.current !== targetUid) return;
          const combined = mergeCareerStats(careerStatsRef.current, merged);
          careerStatsRef.current = combined;
          setCareerStats(combined);
          if (force) {
            void refreshPlayerRankings(targetUid);
          }
        })
        .catch(() => {});
    },
    [refreshPlayerRankings]
  );

  const refreshPublicRecords = useCallback(async (uid?: string | null) => {
    const reqSeq = ++publicRefreshSeqRef.current;
    const targetUid = uid !== undefined ? uid : authUserRef.current?.uid ?? null;
    setPublicRecordsLoading(true);
    setPublicRecordsError(null);
    try {
      const rawPublic = await loadPublicDestroyedCities(targetUid);
      if (reqSeq !== publicRefreshSeqRef.current) return;
      const resolved = rawPublic.map((r) => ({
        ...r,
        cityId: resolveRecordCityId(r),
      }));
      setPublicDestroyedRecords(resolved);
    } catch (err) {
      if (reqSeq !== publicRefreshSeqRef.current) return;
      console.error('Failed to load shared destroyed cities:', err);
      setPublicRecordsError('전체 파괴 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      if (reqSeq === publicRefreshSeqRef.current) {
        setPublicRecordsLoading(false);
      }
    }
  }, []);

  // Load shared public destruction records & rankings immediately on startup
  useEffect(() => {
    void refreshPublicRecords(null);
    void refreshPlayerRankings(null);
  }, [refreshPublicRecords, refreshPlayerRankings]);

  // Firebase Auth subscriber & user profile / destroyed city records / ranking sync
  useEffect(() => {
    if (!auth) return;
    googleProvider?.setCustomParameters({ prompt: 'select_account' });

    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError('현재 도메인이 Firebase 승인 도메인에 등록되어 있지 않습니다.');
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError('Firebase 콘솔에서 Google 로그인 제공업체가 활성화되어 있지 않습니다.');
      } else if (code && code !== 'auth/popup-closed-by-user') {
        setAuthError(`Google 로그인 리다이렉트 처리 중 오류가 발생했습니다. (${code})`);
      }
    });

    const unsub = onAuthStateChanged(auth, async (user) => {
      const prevUid = activeAuthUidRef.current;
      const nextUid = user?.uid ?? null;
      authUserRef.current = user;
      activeAuthUidRef.current = nextUid;
      setAuthUser(user);

      if (recordSaveTimerRef.current) {
        window.clearTimeout(recordSaveTimerRef.current);
        recordSaveTimerRef.current = null;
      }

      // Reset in-memory city destruction when logging out or switching between accounts
      // so the previous user's city state can never be attributed to the next account.
      if (prevUid !== null && nextUid !== prevUid) {
        lastSavedStatsRef.current = {};
        setStats(INITIAL_STATS);
        latestStatsRef.current = INITIAL_STATS;
        setCityHistory({});
        prevRunStatsRef.current = {
          cityKey: currentCityRef.current.id,
          shotsFired: 0,
          destroyedBuildings: 0,
          completedThisRun: false,
        };
        prevGtaHitsRef.current = 0;
        if (engineRef.current) {
          void engineRef.current.loadCity(currentCityRef.current, true);
        }
      }

      if (!user) {
        authTransitioningRef.current = false;
        userNicknameRef.current = '게스트';
        setUserNickname('게스트');
        const guestRecords = loadGuestDestroyedCities();
        setDestroyedRecords(guestRecords);
        const hist: Record<string, number> = {};
        for (const r of guestRecords) hist[r.cityId] = r.destructionPercent;
        setCityHistory(hist);
        const guestCareer = loadGuestCareerStats();
        careerStatsRef.current = guestCareer;
        setCareerStats(guestCareer);
        void refreshPublicRecords(null);
        void refreshPlayerRankings(null);
        void sendSessionHeartbeat({
          sessionId: runtimeSessionIdRef.current,
          deviceId: runtimeDeviceIdRef.current,
          uid: null,
          email: null,
          playerName: '게스트',
          isAuthenticated: false,
          currentCity: currentCityRef.current.districtName
            ? `${currentCityRef.current.name} · ${currentCityRef.current.districtName}`
            : currentCityRef.current.name,
          playMode: playModeRef.current,
          event: 'login',
          statsSummary: {
            totalShotsFired: guestCareer.totalShotsFired,
            totalFpsHits: guestCareer.totalFpsHits,
            totalCompletedCities: guestCareer.totalCompletedCities,
            totalDestroyedBuildings: guestCareer.totalDestroyedBuildings,
            totalPlayTimeSec: guestCareer.totalPlayTimeSec,
            rankScore: calculateRankScore(guestCareer),
          },
        }).then((hb) => {
          if (!hb) return;
          if (hb.ip) {
            setClientIp((prev) =>
              isRealPublicIp(hb.ip) ? hb.ip : isRealPublicIp(prev) ? prev : hb.ip
            );
          }
          setActiveBan(hb.banned ? hb.banInfo : null);
          setMaintenanceState(hb.maintenance);
          setGlobalAnnouncements(hb.announcements || []);
          setDirectNotices(hb.directNotices || []);
          setHiddenRecordIds(hb.hiddenRecordIds || []);
        });
        return;
      }

      authTransitioningRef.current = true;
      lastSavedStatsRef.current = {};
      setDestroyedRecords([]);
      setCityHistory({});
      setAuthError(null);
      setCanRetryRedirect(false);
      const defaultNick =
        user.displayName?.trim() || user.email?.split('@')[0] || '지휘관';
      userNicknameRef.current = defaultNick;
      setUserNickname(defaultNick);

      try {
        const profile = await ensureUserProfile(user.uid, defaultNick, loadLocalSettings());
        if (activeAuthUidRef.current !== user.uid) return;
        userNicknameRef.current = profile.nickname;
        setUserNickname(profile.nickname);
        setSettings(profile.settings);

        const [rawRecords, remoteRankStats] = await Promise.all([
          loadUserDestroyedCities(user.uid, profile.nickname),
          loadUserRankingStats(user.uid),
        ]);
        if (activeAuthUidRef.current !== user.uid) return;
        const records = rawRecords.map((r) => ({
          ...r,
          cityId: resolveRecordCityId(r),
        }));
        setDestroyedRecords(records);
        const hist: Record<string, number> = {};
        for (const r of records) {
          hist[r.cityId] = r.destructionPercent;
        }
        setCityHistory(hist);
        if (records.length > 0) {
          await syncUserRecordsToPublic(user.uid, profile.nickname, rawRecords);
        }

        // Backfill career stats from user's historical destroyedCities if /playerRankings is newer/behind
        const backfillCareer = sanitizeCareerStats({
          totalShotsFired: rawRecords.reduce((acc, r) => acc + (r.shotsFired || 0), 0),
          totalFpsHits: 0,
          totalCompletedCities: rawRecords.filter(
            (r) => r.destructionPercent >= 99.5 || (r.totalBuildings > 0 && r.destroyedBuildings >= r.totalBuildings)
          ).length,
          totalDestroyedBuildings: rawRecords.reduce((acc, r) => acc + (r.destroyedBuildings || 0), 0),
          maxDestructionPercent: rawRecords.reduce(
            (mx, r) => Math.max(mx, r.destructionPercent || 0),
            0
          ),
          totalPlayTimeSec: 0,
        });
        const mergedUserCareer = remoteRankStats
          ? mergeCareerStats(remoteRankStats, backfillCareer)
          : backfillCareer;
        careerStatsRef.current = mergedUserCareer;
        setCareerStats(mergedUserCareer);
        lastRankingSyncAtRef.current = Date.now();
        lastRankingSyncScoreRef.current = calculateRankScore(mergedUserCareer);
        if (!remoteRankStats && (mergedUserCareer.totalShotsFired > 0 || records.length > 0)) {
          void upsertUserRankingStats(user.uid, profile.nickname, mergedUserCareer);
        }

        const cityLabel = currentCityRef.current.districtName
          ? `${currentCityRef.current.name} · ${currentCityRef.current.districtName}`
          : currentCityRef.current.name;
        const hb = await sendSessionHeartbeat({
          sessionId: runtimeSessionIdRef.current,
          deviceId: runtimeDeviceIdRef.current,
          uid: user.uid,
          email: user.email,
          playerName: profile.nickname,
          isAuthenticated: true,
          currentCity: cityLabel,
          playMode: playModeRef.current,
          event: 'login',
          statsSummary: {
            totalShotsFired: mergedUserCareer.totalShotsFired,
            totalFpsHits: mergedUserCareer.totalFpsHits,
            totalCompletedCities: mergedUserCareer.totalCompletedCities,
            totalDestroyedBuildings: mergedUserCareer.totalDestroyedBuildings,
            totalPlayTimeSec: mergedUserCareer.totalPlayTimeSec,
            rankScore: calculateRankScore(mergedUserCareer),
          },
        });
        const resolvedLoginIp = isRealPublicIp(hb?.ip)
          ? hb!.ip
          : getCachedPublicIp() || hb?.ip || 'unknown';
        if (hb) {
          setClientIp((prev) =>
            isRealPublicIp(resolvedLoginIp)
              ? resolvedLoginIp
              : isRealPublicIp(prev)
                ? prev
                : resolvedLoginIp
          );
          setActiveBan(hb.banned ? hb.banInfo : null);
          setMaintenanceState(hb.maintenance);
          setGlobalAnnouncements(hb.announcements || []);
          setDirectNotices(hb.directNotices || []);
          setHiddenRecordIds(hb.hiddenRecordIds || []);
        }
        if (user.emailVerified) {
          lastFirestorePresenceRef.current = {
            uid: user.uid,
            atMs: Date.now(),
            ip: resolvedLoginIp,
            city: cityLabel,
            playMode: playModeRef.current,
          };
          void recordUserLoginMetadata(user.uid, {
            ip: resolvedLoginIp,
            email: user.email,
            city: cityLabel,
            playMode: playModeRef.current,
          });
        }
        void refreshPublicRecords(user.uid);
        void refreshPlayerRankings(user.uid);
      } catch (err) {
        console.error('Failed to load authenticated profile:', err);
        setAuthError('계정 기록 동기화 중 오류가 발생했습니다.');
      } finally {
        if (activeAuthUidRef.current === user.uid) {
          authTransitioningRef.current = false;
        }
      }
    });
    return () => unsub();
  }, [refreshPublicRecords, refreshPlayerRankings]);

  // Real-time session heartbeat (captures client IP, checks bans/kicks, polls scheduled announcements)
  const syncRuntimeHeartbeat = useCallback(async (event: 'login' | 'ping' = 'ping') => {
    const user = authUserRef.current;
    const city = currentCityRef.current;
    const cityLabel = city.districtName ? `${city.name} · ${city.districtName}` : city.name;
    const curCareer = careerStatsRef.current;
    const resp = await sendSessionHeartbeat({
      sessionId: runtimeSessionIdRef.current,
      deviceId: runtimeDeviceIdRef.current,
      uid: user?.uid || null,
      email: user?.email || null,
      playerName: user ? userNicknameRef.current : '게스트',
      isAuthenticated: Boolean(user),
      currentCity: cityLabel,
      playMode: playModeRef.current,
      event,
      statsSummary: {
        totalShotsFired: curCareer.totalShotsFired,
        totalFpsHits: curCareer.totalFpsHits,
        totalCompletedCities: curCareer.totalCompletedCities,
        totalDestroyedBuildings: curCareer.totalDestroyedBuildings,
        totalPlayTimeSec: curCareer.totalPlayTimeSec,
        rankScore: calculateRankScore(curCareer),
      },
    });
    if (event === 'login' || Date.now() - lastFsAnnPollRef.current >= 15_000) {
      lastFsAnnPollRef.current = Date.now();
      void loadAnnouncementsFromFirestore(false)
        .then((items) => {
          setFirestoreAnnouncements((prev) =>
            JSON.stringify(prev) === JSON.stringify(items) ? prev : items
          );
        })
        .catch(() => {});
    }
    if (!resp) return;
    const effectiveIp = isRealPublicIp(resp.ip)
      ? resp.ip
      : getCachedPublicIp() || resp.ip;
    setClientIp((prev) => {
      if (isRealPublicIp(effectiveIp)) return prev === effectiveIp ? prev : effectiveIp;
      if (isRealPublicIp(prev)) return prev;
      return prev === effectiveIp ? prev : effectiveIp;
    });
    const nextBan = resp.banned ? resp.banInfo : null;
    setActiveBan((prev) =>
      JSON.stringify(prev) === JSON.stringify(nextBan) ? prev : nextBan
    );
    if (resp.kicked) {
      setKickReason(resp.kickReason || '관리자에 의해 접속이 강제 종료되었습니다.');
    }
    setMaintenanceState((prev) =>
      JSON.stringify(prev) === JSON.stringify(resp.maintenance) ? prev : resp.maintenance
    );
    const nextAnnouncements = resp.announcements || [];
    setGlobalAnnouncements((prev) =>
      JSON.stringify(prev) === JSON.stringify(nextAnnouncements) ? prev : nextAnnouncements
    );
    const nextDirectNotices = resp.directNotices || [];
    setDirectNotices((prev) =>
      JSON.stringify(prev) === JSON.stringify(nextDirectNotices) ? prev : nextDirectNotices
    );
    const nextHidden = resp.hiddenRecordIds || [];
    setHiddenRecordIds((prev) =>
      JSON.stringify(prev) === JSON.stringify(nextHidden) ? prev : nextHidden
    );

    if (user && user.emailVerified && !authTransitioningRef.current) {
      const now = Date.now();
      const prevSync = lastFirestorePresenceRef.current;
      const ipChangedToReal = isRealPublicIp(effectiveIp) && prevSync?.ip !== effectiveIp;
      const shouldSyncFirestore =
        !prevSync ||
        prevSync.uid !== user.uid ||
        now - prevSync.atMs >= 35_000 ||
        ipChangedToReal ||
        prevSync.city !== cityLabel ||
        prevSync.playMode !== playModeRef.current;

      if (shouldSyncFirestore) {
        lastFirestorePresenceRef.current = {
          uid: user.uid,
          atMs: now,
          ip: isRealPublicIp(effectiveIp) ? effectiveIp : prevSync?.ip || effectiveIp,
          city: cityLabel,
          playMode: playModeRef.current,
        };
        void heartbeatUserPresenceInFirestore(user.uid, {
          ip: effectiveIp,
          email: user.email,
          city: cityLabel,
          playMode: playModeRef.current,
          includeHistory: ipChangedToReal,
        });
      }
    }
  }, []);

  useEffect(() => {
    void resolvePublicClientIp().then((resolved) => {
      if (isRealPublicIp(resolved)) {
        setClientIp(resolved);
      }
    });
    const unsubIp = subscribePublicIpResolved((resolved) => {
      setClientIp(resolved);
      void syncRuntimeHeartbeat('ping');
    });
    void syncRuntimeHeartbeat('login');
    const intervalId = window.setInterval(() => {
      void syncRuntimeHeartbeat('ping');
    }, 6000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncRuntimeHeartbeat('ping');
      }
    };
    const onUnload = () => {
      flushCareerStatsSync(true);
      sendSessionLeaveBeacon(runtimeSessionIdRef.current);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      unsubIp();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
    };
  }, [syncRuntimeHeartbeat, flushCareerStatsSync]);

  // Active play time tracker (1s cadence when inside simulation)
  useEffect(() => {
    const blockedByMaintenance = Boolean(maintenanceState?.enabled && !adminSession);
    const isPlaying =
      !showLobby &&
      !showAdminDashboard &&
      !activeBan &&
      !kickReason &&
      !blockedByMaintenance &&
      !settingsOpen &&
      !patchNotesOpen &&
      !rankingsOpen;
    if (!isPlaying) return;

    let ticksSinceSave = 0;
    const id = window.setInterval(() => {
      const next: PlayerCareerStats = {
        ...careerStatsRef.current,
        totalPlayTimeSec: careerStatsRef.current.totalPlayTimeSec + 1,
      };
      careerStatsRef.current = next;
      setCareerStats(next);
      ticksSinceSave += 1;
      if (ticksSinceSave >= 5) {
        ticksSinceSave = 0;
        flushCareerStatsSync(false);
      }
    }, 1000);
    return () => {
      window.clearInterval(id);
      flushCareerStatsSync(false);
    };
  }, [
    showLobby,
    showAdminDashboard,
    activeBan,
    kickReason,
    maintenanceState?.enabled,
    adminSession,
    settingsOpen,
    patchNotesOpen,
    rankingsOpen,
    flushCareerStatsSync,
  ]);

  useEffect(() => {
    void syncRuntimeHeartbeat('ping');
  }, [currentCity.id, hudState.playMode, userNickname, syncRuntimeHeartbeat]);

  useEffect(() => {
    if (!activeBan?.expiresAtMs && !adminSession) return;
    const tick = window.setInterval(() => {
      const now = Date.now();
      setBanClockMs(now);
      if (adminSession && adminSession.expiresAtMs <= now) {
        setAdminSession(null);
        setShowAdminDashboard(false);
      }
      if (activeBan?.expiresAtMs && activeBan.expiresAtMs <= now) {
        void syncRuntimeHeartbeat('ping');
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [activeBan?.expiresAtMs, adminSession, syncRuntimeHeartbeat]);

  const persistCurrentDestruction = useCallback(
    (immediate = false) => {
      if (authTransitioningRef.current) return;
      const city = currentCityRef.current;
      const st = latestStatsRef.current;
      if (st.destructionPercent < 0.5 && st.destroyedBuildings === 0 && st.shotsFired === 0) {
        return;
      }

      const user = authUserRef.current;
      const currentName = user ? userNicknameRef.current : '게스트';

      const entry: DestroyedCityEntry = {
        cityId: city.id,
        cityName: city.name,
        districtName: city.districtName,
        province: city.province,
        playerName: currentName,
        isMine: true,
        destructionPercent: Number(st.destructionPercent.toFixed(1)),
        destroyedBuildings: st.destroyedBuildings,
        totalBuildings: st.totalBuildings,
        shotsFired: st.shotsFired,
        updatedAtMs: Date.now(),
      };

      if (!user) {
        const next = saveGuestDestroyedCity(entry);
        setDestroyedRecords(next);
        return;
      }

      const targetUid = user.uid;
      const normalizedKey = normalizeDocId(city.id);
      setDestroyedRecords((prev) => {
        const idx = prev.findIndex((item) => normalizeDocId(item.cityId) === normalizedKey);
        const merged: DestroyedCityEntry =
          idx >= 0
            ? {
                ...entry,
                destructionPercent: Math.max(prev[idx].destructionPercent, entry.destructionPercent),
                destroyedBuildings: Math.max(prev[idx].destroyedBuildings, entry.destroyedBuildings),
                shotsFired: Math.max(prev[idx].shotsFired, entry.shotsFired),
              }
            : entry;
        return [merged, ...prev.filter((item) => normalizeDocId(item.cityId) !== normalizedKey)];
      });

      const prevSaved = lastSavedStatsRef.current[normalizedKey];
      const deltaPct = prevSaved ? Math.abs(entry.destructionPercent - prevSaved.pct) : 999;
      const deltaShots = prevSaved ? Math.abs(entry.shotsFired - prevSaved.shots) : 999;
      if (!immediate && deltaPct < 1.2 && entry.destructionPercent < 99.9 && deltaShots < 10) {
        return;
      }

      const writeNow = () => {
        if (activeAuthUidRef.current !== targetUid || authTransitioningRef.current) {
          return;
        }
        const latestNick = userNicknameRef.current || currentName;
        lastSavedStatsRef.current[normalizedKey] = {
          pct: entry.destructionPercent,
          shots: entry.shotsFired,
        };
        void upsertUserDestroyedCity(targetUid, latestNick, {
          ...entry,
          playerName: latestNick,
        })
          .then(() => {
            if (activeAuthUidRef.current === targetUid) {
              return refreshPublicRecords(targetUid);
            }
          })
          .catch((err) => {
            console.error('Failed to persist destroyed city:', err);
          });
      };

      if (immediate) {
        if (recordSaveTimerRef.current) {
          window.clearTimeout(recordSaveTimerRef.current);
          recordSaveTimerRef.current = null;
        }
        writeNow();
      } else if (!recordSaveTimerRef.current) {
        recordSaveTimerRef.current = window.setTimeout(() => {
          recordSaveTimerRef.current = null;
          writeNow();
        }, 2400);
      }
    },
    [refreshPublicRecords]
  );

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    const onApiNotActivated = () => {
      setMapApiNotActivated(true);
      setQuotaExceeded(false);
    };
    const gWin = window as unknown as { gm_authFailure?: () => void };
    const prevAuthFailure = gWin.gm_authFailure;
    gWin.gm_authFailure = () => {
      setMapApiNotActivated(true);
      setQuotaExceeded(false);
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    window.addEventListener('gmp-api-not-activated', onApiNotActivated);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('gmp-api-not-activated', onApiNotActivated);
      gWin.gm_authFailure = prevAuthFailure;
    };
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new CityDestructionEngine(mount, {
        onStatsChange: (nextStats) => {
          const statsCityId = nextStats.cityId || currentCityRef.current.id;
          if (statsCityId !== currentCityRef.current.id) {
            return;
          }
          setStats(nextStats);
          latestStatsRef.current = nextStats;
          setCityHistory((prev) => ({
            ...prev,
            [statsCityId]: nextStats.destructionPercent,
          }));

          // Track cumulative career hits, destroyed buildings, complete demolitions, max %
          const prevRun = prevRunStatsRef.current;
          const isResetOrSwitch =
            prevRun.cityKey !== statsCityId ||
            nextStats.shotsFired < prevRun.shotsFired ||
            nextStats.destroyedBuildings < prevRun.destroyedBuildings;

          if (isResetOrSwitch) {
            prevRunStatsRef.current = {
              cityKey: statsCityId,
              shotsFired: nextStats.shotsFired,
              destroyedBuildings: nextStats.destroyedBuildings,
              completedThisRun: false,
            };
          } else {
            const deltaShots = Math.max(0, nextStats.shotsFired - prevRun.shotsFired);
            const deltaBuildings = Math.max(
              0,
              nextStats.destroyedBuildings - prevRun.destroyedBuildings
            );
            const isCompleteNow =
              nextStats.totalBuildings > 0 &&
              (nextStats.destroyedBuildings >= nextStats.totalBuildings ||
                nextStats.destructionPercent >= 99.5);
            const deltaComplete = isCompleteNow && !prevRun.completedThisRun ? 1 : 0;

            prevRunStatsRef.current = {
              cityKey: statsCityId,
              shotsFired: nextStats.shotsFired,
              destroyedBuildings: nextStats.destroyedBuildings,
              completedThisRun: prevRun.completedThisRun || isCompleteNow,
            };

            const curCareer = careerStatsRef.current;
            const nextMaxPct = Math.max(
              curCareer.maxDestructionPercent,
              Number(nextStats.destructionPercent.toFixed(1))
            );
            if (
              deltaShots > 0 ||
              deltaBuildings > 0 ||
              deltaComplete > 0 ||
              nextMaxPct > curCareer.maxDestructionPercent
            ) {
              const updatedCareer: PlayerCareerStats = {
                ...curCareer,
                totalShotsFired: curCareer.totalShotsFired + deltaShots,
                totalDestroyedBuildings: curCareer.totalDestroyedBuildings + deltaBuildings,
                totalCompletedCities: curCareer.totalCompletedCities + deltaComplete,
                maxDestructionPercent: nextMaxPct,
              };
              careerStatsRef.current = updatedCareer;
              setCareerStats(updatedCareer);
              flushCareerStatsSync(deltaComplete > 0);
            }
          }

          persistCurrentDestruction(false);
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
        onPlayModeChange: (nextHud) => {
          setHudState(nextHud);
          if (nextHud.playMode !== 'fps') {
            prevGtaHitsRef.current = 0;
          } else if (nextHud.gtaHits > prevGtaHitsRef.current) {
            const deltaHits = nextHud.gtaHits - prevGtaHitsRef.current;
            prevGtaHitsRef.current = nextHud.gtaHits;
            const updatedCareer: PlayerCareerStats = {
              ...careerStatsRef.current,
              totalFpsHits: careerStatsRef.current.totalFpsHits + deltaHits,
            };
            careerStatsRef.current = updatedCareer;
            setCareerStats(updatedCareer);
            flushCareerStatsSync(false);
          } else if (nextHud.gtaHits < prevGtaHitsRef.current) {
            prevGtaHitsRef.current = nextHud.gtaHits;
          }
        },
        onCreatureBattleChange: (nextBattle) => setBattleState(nextBattle),
      });

      void engine.loadCity(KOREA_CITIES[0], true);
      engine.setWeapon(loadSavedHotbar()[0]);
      engine.setFpsHotbar(loadSavedFpsHotbar());
      engine.setInteractionMode('attack');
      const initSettings = loadLocalSettings();
      engine.applyVisualSettings({
        reflectionIntensity: initSettings.reflectionIntensity,
        graphicsQuality: initSettings.graphicsQuality,
      });
      engine.setUiPaused(showLobbyRef.current);
      engineRef.current = engine;

      return () => {
        if (landmarkTimerRef.current) window.clearTimeout(landmarkTimerRef.current);
        if (recordSaveTimerRef.current) window.clearTimeout(recordSaveTimerRef.current);
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglError('이 브라우저 환경에서 WebGL 3D 가속을 초기화할 수 없습니다.');
    }
  }, [persistCurrentDestruction, flushCareerStatsSync]);

  useEffect(() => {
    engineRef.current?.setFpsHotbar(fpsHotbarWeapons);
  }, [fpsHotbarWeapons]);

  useEffect(() => {
    engineRef.current?.setFpsInventoryOpen(fpsInventoryOpen);
  }, [fpsInventoryOpen]);

  useEffect(() => {
    if (hudState.playMode !== 'fps' && fpsInventoryOpen) {
      setFpsInventoryOpen(false);
    }
  }, [hudState.playMode, fpsInventoryOpen]);

  const activeDisplayName = authUser ? userNickname : '게스트';

  const handleSelectCity = useCallback(
    (city: KoreaCitySpec) => {
      if (playModeRef.current !== 'destruction') return;
      persistCurrentDestruction(true);
      flushCareerStatsSync(true);
      prevRunStatsRef.current = {
        cityKey: city.id,
        shotsFired: 0,
        destroyedBuildings: 0,
        completedThisRun: false,
      };
      setCurrentCity(city);
      setLandmarkNotice(null);
      void engineRef.current?.loadCity(city, true);
    },
    [persistCurrentDestruction, flushCareerStatsSync]
  );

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

  const handleAssignFpsHotbarSlot = useCallback((slotIndex: number, weaponId: FpsWeaponId) => {
    setFpsHotbarWeapons((prev) => {
      const next = [...prev];
      const existingIdx = next.indexOf(weaponId);
      if (existingIdx !== -1 && existingIdx !== slotIndex) {
        next[existingIdx] = next[slotIndex];
      }
      next[slotIndex] = weaponId;
      try {
        localStorage.setItem(FPS_HOTBAR_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleResetFpsHotbar = useCallback(() => {
    const next = [...DEFAULT_FPS_HOTBAR_IDS];
    setFpsHotbarWeapons(next);
    engineRef.current?.fpsSelectWeapon(next[0]);
    try {
      localStorage.setItem(FPS_HOTBAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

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
    if (playModeRef.current !== 'destruction') return;
    persistCurrentDestruction(true);
    flushCareerStatsSync(true);
    prevRunStatsRef.current = {
      cityKey: currentCityRef.current.id,
      shotsFired: 0,
      destroyedBuildings: 0,
      completedThisRun: false,
    };
    setLandmarkNotice(null);
    engineRef.current?.resetCity();
  }, [persistCurrentDestruction, flushCareerStatsSync]);

  const handleToggleNight = useCallback(() => {
    if (playModeRef.current !== 'destruction') return;
    setIsNight((prev) => {
      const next = !prev;
      engineRef.current?.setNightMode(next);
      return next;
    });
  }, []);

  const handleSetNight = useCallback((night: boolean) => {
    if (playModeRef.current !== 'destruction') return;
    setIsNight(night);
    engineRef.current?.setNightMode(night);
  }, []);

  const handleChangeWeather = useCallback((nextWeather: WeatherState) => {
    setWeather(nextWeather);
    engineRef.current?.setWeather(nextWeather);
  }, []);

  const handleChangeSettings = useCallback((nextSettings: GameSettings) => {
    setSettings(nextSettings);
    const user = authUserRef.current;
    if (user) {
      if (settingsSaveTimerRef.current) window.clearTimeout(settingsSaveTimerRef.current);
      settingsSaveTimerRef.current = window.setTimeout(() => {
        void updateUserSettings(user.uid, nextSettings).catch((err) => {
          console.error('Failed to save settings:', err);
        });
      }, 900);
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    handleChangeSettings({ ...settings, soundMuted: !settings.soundMuted });
  }, [handleChangeSettings, settings]);

  const handleGoogleAuth = useCallback(async () => {
    if (!auth || !googleProvider) {
      setAuthError('Firebase 인증 설정이 연결되지 않아 게스트 모드로 실행 중입니다.');
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    setCanRetryRedirect(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const message = err instanceof Error ? err.message : '';
      if (code === 'auth/popup-closed-by-user' || message.includes('popup-closed-by-user')) {
        // user cancelled popup cleanly
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/cancelled-popup-request' ||
        message.includes('popup-blocked')
      ) {
        setCanRetryRedirect(true);
        setAuthError(
          '브라우저 또는 미리보기 창에서 팝업이 차단되었습니다. 우측 "리다이렉트 로그인 시도" 버튼을 눌러 로그인할 수 있습니다.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          '현재 접속 도메인이 Firebase 승인 도메인에 등록되지 않았습니다. Firebase Authentication 설정에서 도메인을 허용해 주세요.'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Firebase 프로젝트의 Google 로그인 제공업체가 비활성화 상태입니다. Firebase 콘솔에서 Google 로그인을 활성화해 주세요.'
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError('네트워크 연결 오류로 Google 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      } else {
        setAuthError(
          `Google 로그인 중 오류가 발생했습니다.${code ? ` (${code})` : ''}`
        );
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleRedirectAuth = useCallback(async () => {
    if (!auth || !googleProvider) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(
        `리다이렉트 로그인 전환에 실패했습니다.${code ? ` (${code})` : ''}`
      );
      setAuthLoading(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      setAuthError(null);
      setCanRetryRedirect(false);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  }, []);

  const handleUpdateNickname = useCallback(
    async (nextNick: string) => {
      const user = authUserRef.current;
      if (!user) return;
      try {
        const saved = await updateUserNickname(user.uid, nextNick);
        if (activeAuthUidRef.current !== user.uid) return;
        setUserNickname(saved);
        userNicknameRef.current = saved;
        setDestroyedRecords((prev) =>
          prev.map((item) => ({ ...item, playerName: saved }))
        );
        setPublicDestroyedRecords((prev) =>
          prev.map((item) => (item.ownerId === user.uid ? { ...item, playerName: saved } : item))
        );
        await syncNicknameToPublicRecords(user.uid, saved);
        await syncNicknameToRanking(user.uid, saved);
        persistCurrentDestruction(true);
        flushCareerStatsSync(true);
        void refreshPublicRecords(user.uid);
        void refreshPlayerRankings(user.uid);
      } catch (err) {
        console.error('Nickname update error:', err);
      }
    },
    [persistCurrentDestruction, flushCareerStatsSync, refreshPublicRecords, refreshPlayerRankings]
  );

  const handleStartGame = useCallback(
    (entry?: DestroyedCityEntry) => {
      if (entry) {
        let matched = ALL_CITIES.find(
          (c) => c.id === entry.cityId || normalizeDocId(c.id) === entry.cityId
        );
        if (!matched && entry.districtName) {
          const base = ALL_CITIES.find((c) => c.name === entry.cityName);
          const d = base?.districts?.find((dist) => dist.name === entry.districtName);
          if (base && d) {
            matched = {
              ...base,
              id: `${base.id}_${d.name}`,
              districtName: d.name,
              lat: d.lat,
              lng: d.lng,
              coordinates: `${Math.abs(d.lat).toFixed(4)}°${d.lat >= 0 ? 'N' : 'S'}, ${Math.abs(d.lng).toFixed(4)}°${d.lng >= 0 ? 'E' : 'W'}`,
              terrain: d.terrainOverride ?? base.terrain,
              waterDirection: d.waterDirection ?? base.waterDirection,
              density: Math.min(1.0, Math.max(0.65, base.density + (d.densityBoost ?? 0))),
              maxHeight: Math.max(11, base.maxHeight + (d.maxHeightBoost ?? 0)),
              hanokRatio: d.hanokRatio ?? base.hanokRatio,
              industrialRatio: d.industrialRatio ?? base.industrialRatio,
            };
          } else if (base) {
            matched = base;
          }
        }
        if (matched && matched.id !== currentCityRef.current.id) {
          handleSelectCity(matched);
        }
      }
      setShowLobby(false);
    },
    [handleSelectCity]
  );

  const handleReturnToLobby = useCallback(() => {
    if (playModeRef.current === 'fps') {
      engineRef.current?.exitFpsMode();
    } else if (
      playModeRef.current === 'backrooms' ||
      playModeRef.current === 'backrooms_dead'
    ) {
      engineRef.current?.finishBackroomsDeath();
    }
    persistCurrentDestruction(true);
    flushCareerStatsSync(true);
    void refreshPublicRecords(authUserRef.current?.uid ?? null);
    void refreshPlayerRankings(authUserRef.current?.uid ?? null);
    setMapModalOpen(false);
    setInventoryOpen(false);
    setFpsInventoryOpen(false);
    setWeatherPanelOpen(false);
    setShowLobby(true);
  }, [persistCurrentDestruction, flushCareerStatsSync, refreshPublicRecords, refreshPlayerRankings]);

  const handleEnterFpsMode = useCallback(() => {
    if (playModeRef.current !== 'destruction') return;
    setMapModalOpen(false);
    setInventoryOpen(false);
    setFpsInventoryOpen(false);
    setWeatherPanelOpen(false);
    engineRef.current?.enterFpsMode();
  }, []);

  const handleExitFpsMode = useCallback(() => {
    engineRef.current?.exitFpsMode();
  }, []);

  const handleJoystickChange = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualJoystick(x, y);
  }, []);

  const handleSprintChange = useCallback((sprinting: boolean) => {
    engineRef.current?.setVirtualSprint(sprinting);
  }, []);

  const handleSelectFpsWeapon = useCallback((weapon: FpsWeaponId) => {
    engineRef.current?.fpsSelectWeapon(weapon);
  }, []);

  const handleToggleAim = useCallback(() => {
    engineRef.current?.fpsToggleAim();
  }, []);

  const handleCycleScopeZoom = useCallback(() => {
    engineRef.current?.fpsCycleScopeZoom();
  }, []);

  const handleFireGun = useCallback(() => {
    engineRef.current?.fpsFireGun();
  }, []);

  const handlePunch = useCallback(() => {
    engineRef.current?.fpsPunch();
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.fpsJump();
  }, []);

  const handleSummonVehicle = useCallback(() => {
    engineRef.current?.fpsSummonVehicle();
  }, []);

  const handleToggleEnterVehicle = useCallback(() => {
    engineRef.current?.fpsToggleEnterVehicle();
  }, []);

  const handleFireVehicleRocket = useCallback(() => {
    engineRef.current?.fpsFireVehicleRocket();
  }, []);

  const handleRespawnFps = useCallback(() => {
    engineRef.current?.fpsRespawn();
  }, []);

  const handleCureInfection = useCallback(() => {
    engineRef.current?.fpsCureInfection();
  }, []);

  const handleFinishBackroomsDeath = useCallback(() => {
    engineRef.current?.finishBackroomsDeath();
  }, []);

  const handlePrevCity = useCallback(() => {
    if (playModeRef.current !== 'destruction') return;
    const idx = ALL_CITIES.findIndex(
      (c) => c.id === currentCity.id || currentCity.id.startsWith(`${c.id}_`)
    );
    const safeIdx = idx === -1 ? 0 : idx;
    const prevIdx = (safeIdx - 1 + ALL_CITIES.length) % ALL_CITIES.length;
    handleSelectCity(ALL_CITIES[prevIdx]);
  }, [currentCity.id, handleSelectCity]);

  const handleNextCity = useCallback(() => {
    if (playModeRef.current !== 'destruction') return;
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
      if (
        showLobbyRef.current ||
        settingsOpen ||
        patchNotesOpen ||
        showAdminDashboard ||
        Boolean(activeBan) ||
        Boolean(kickReason) ||
        Boolean(maintenanceState?.enabled && !adminSession)
      ) {
        if (e.key === 'Escape') {
          setSettingsOpen(false);
          setPatchNotesOpen(false);
        }
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (playModeRef.current === 'fps') {
        if (e.key === 'Escape' && fpsInventoryOpen) {
          e.preventDefault();
          setFpsInventoryOpen(false);
          return;
        }
        if (e.key.toLowerCase() === 'i') {
          e.preventDefault();
          setFpsInventoryOpen((prev) => !prev);
          return;
        }
        return;
      }

      if (playModeRef.current !== 'destruction') return;
      if (e.key === 'Escape') {
        if (inventoryOpen) {
          setInventoryOpen(false);
          return;
        }
        if (mapModalOpen) {
          setMapModalOpen(false);
          return;
        }
        if (weatherPanelOpen) {
          setWeatherPanelOpen(false);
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
    activeBan,
    adminSession,
    fpsInventoryOpen,
    handleChangeMode,
    handleResetCity,
    handleSelectWeapon,
    hotbarWeapons,
    interactionMode,
    inventoryOpen,
    kickReason,
    maintenanceState?.enabled,
    mapModalOpen,
    patchNotesOpen,
    settingsOpen,
    showAdminDashboard,
    weatherPanelOpen,
  ]);

  const currentCityLabel = useMemo(
    () =>
      currentCity.districtName
        ? `${currentCity.name} (${currentCity.districtName})`
        : currentCity.name,
    [currentCity.districtName, currentCity.name]
  );

  const visibleLobbyPublicRecords = useMemo(() => {
    if (hiddenRecordIds.length === 0) return publicDestroyedRecords;
    const hiddenSet = new Set(hiddenRecordIds);
    return publicDestroyedRecords.filter((rec, idx) => {
      const recId = rec.recordId || `${rec.cityId}_${idx}`;
      return !hiddenSet.has(recId);
    });
  }, [publicDestroyedRecords, hiddenRecordIds]);

  const visibleGlobalAnnouncements = useMemo(() => {
    const now = Date.now();
    const map = new globalThis.Map<string, GlobalAnnouncementItem>();
    for (const a of globalAnnouncements) {
      map.set(a.id, a);
    }
    for (const fa of firestoreAnnouncements) {
      if (
        fa.active &&
        fa.scheduledAtMs <= now &&
        (!fa.expiresAtMs || fa.expiresAtMs > now) &&
        !map.has(fa.id)
      ) {
        map.set(fa.id, fa);
      }
    }
    return Array.from(map.values()).filter((a) => !dismissedAnnIds[a.id]);
  }, [globalAnnouncements, firestoreAnnouncements, dismissedAnnIds]);

  const combinedLeaderboard = useMemo(
    () =>
      buildLeaderboardEntries({
        remoteRankings: publicRankings,
        publicRecords: visibleLobbyPublicRecords,
        currentUid: authUser?.uid ?? null,
        currentPlayerName: activeDisplayName,
        currentCareerStats: careerStats,
      }),
    [publicRankings, visibleLobbyPublicRecords, authUser?.uid, activeDisplayName, careerStats]
  );

  const visibleDirectNotices = useMemo(
    () => directNotices.filter((n) => !dismissedDirectIds[n.id]),
    [directNotices, dismissedDirectIds]
  );

  const isFirebaseAdminUser = Boolean(
    authUser && authUser.emailVerified && authUser.email === 'lve34234@gmail.com'
  );

  const handleHiddenRecordsUpdated = useCallback((ids: string[]) => {
    setHiddenRecordIds((prev) =>
      JSON.stringify(prev) === JSON.stringify(ids) ? prev : ids
    );
  }, []);

  const handleAdminActionSynced = useCallback(() => {
    void syncRuntimeHeartbeat('ping');
  }, [syncRuntimeHeartbeat]);

  const handleAdminAuthExpired = useCallback(() => {
    setAdminSession(null);
    setShowAdminDashboard(false);
    setShowLobby(true);
    setAuthError('관리자 인증 세션이 만료되었거나 무효화되었습니다. 다시 로그인해 주세요.');
  }, []);

  const handleDeleteFirestoreRecord = useCallback(async (recordId: string) => {
    await deletePublicDestructionRecord(recordId);
  }, []);

  const handleDeleteRankingRecord = useCallback(async (uid: string) => {
    await deletePlayerRankingRecord(uid);
  }, []);

  const handleRefreshAdminPublicRecords = useCallback(() => {
    void refreshPublicRecords(authUserRef.current?.uid ?? null);
  }, [refreshPublicRecords]);

  const handleRefreshRankings = useCallback(() => {
    void refreshPlayerRankings(authUserRef.current?.uid ?? null);
  }, [refreshPlayerRankings]);

  const handleExitAdminToLobby = useCallback(() => {
    setShowAdminDashboard(false);
  }, []);

  const handleLogoutAdmin = useCallback(() => {
    if (adminSession?.token) {
      void logoutAdminConsole(adminSession.token);
    }
    setAdminSession(null);
    setShowAdminDashboard(false);
  }, [adminSession?.token]);

  const appViewportContent = (
    <div className="relative w-full h-full overflow-hidden bg-slate-100 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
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

        {/* Destruction Mode UI (strictly hidden while in Lobby, 1st-person GTA & Backrooms) */}
        {!showLobby && hudState.playMode === 'destruction' && (
          <>
            {viewport.useSidebar ? (
              <CompactUiSidebar
                isOpen={sidebarOpen}
                onOpen={() => setSidebarOpen(true)}
                onClose={() => setSidebarOpen(false)}
                onSwitchToDock={() => {
                  setSidebarOpen(false);
                  viewport.setPreference('dock');
                }}
                currentCity={currentCity}
                stats={stats}
                zombieCount={hudState.zombieCount}
                battleState={battleState}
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
                onOpenMapModal={() => setMapModalOpen(true)}
                onResetCity={handleResetCity}
                isNight={isNight}
                onToggleNight={handleToggleNight}
                weather={weather}
                onChangeWeather={handleChangeWeather}
                onOpenWeatherPanel={() => setWeatherPanelOpen(true)}
                soundMuted={settings.soundMuted}
                onToggleMute={handleToggleMute}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenRankings={() => {
                  void refreshPlayerRankings(authUserRef.current?.uid ?? null);
                  setRankingsOpen(true);
                }}
                onReturnToLobby={handleReturnToLobby}
                onEnterFpsMode={handleEnterFpsMode}
              />
            ) : (
              <>
                {/* Top HUD Stack: Header + Landmark Toast + Creature Battle HUD (never overlaps on wrap) */}
                <div className="fixed top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 z-20 flex flex-col items-center gap-2.5 pointer-events-none">
                  <header className="w-full flex flex-wrap items-start justify-between gap-2.5 sm:gap-3 pointer-events-none">
                    <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-white/95 dark:bg-[#0c1322]/94 border border-slate-200 dark:border-white/12 rounded-xl px-3.5 py-2.5 shadow-xl max-w-full">
                      <button
                        type="button"
                        onClick={handleReturnToLobby}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                        title="타이틀 로비로 나가기"
                      >
                        <Home className="w-3.5 h-3.5 text-orange-500" />
                        <span>로비</span>
                      </button>

                      <div className="pr-2 border-r border-slate-200 dark:border-white/10">
                        <div className="flex items-center gap-2">
                          <h1 className="text-base font-bold text-slate-900 dark:text-white tracking-tight whitespace-nowrap">
                            {currentCity.name}
                          </h1>
                          <span className="text-xs text-orange-600 dark:text-orange-300 font-medium whitespace-nowrap">
                            {currentCity.districtName ?? currentCity.region}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[240px] lg:max-w-[340px]">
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
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                        title="도시 재건 (단축키 R)"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">재건</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleNight}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                        aria-label={isNight ? '주간 모드로 전환' : '야간 모드로 전환'}
                        title={isNight ? '주간 모드' : '야간 모드'}
                      >
                        {isNight ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-500 dark:text-sky-300" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setWeatherPanelOpen((prev) => !prev)}
                        aria-expanded={weatherPanelOpen}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          weatherPanelOpen || weather.condition !== 'clear'
                            ? 'bg-sky-500/18 border-sky-400/70 text-sky-700 dark:text-sky-200'
                            : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                        }`}
                        title="비·눈·안개·폭풍우 실시간 기상 제어 패널"
                      >
                        <WeatherIcon
                          condition={weather.condition}
                          className={`w-3.5 h-3.5 ${
                            WEATHER_OPTIONS.find((o) => o.id === weather.condition)?.accentClass ??
                            'text-amber-400'
                          }`}
                        />
                        <span>
                          {weather.condition === 'clear'
                            ? '날씨'
                            : WEATHER_OPTIONS.find((o) => o.id === weather.condition)?.label ?? '날씨'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleMute}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                        aria-label={settings.soundMuted ? '소리 켜기' : '음소거'}
                        title={settings.soundMuted ? '소리 켜기' : '음소거'}
                      >
                        {settings.soundMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-slate-700 dark:text-slate-200" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          viewport.setPreference('sidebar');
                          setSidebarOpen(true);
                        }}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                        title="사이드바 UI로 전환"
                      >
                        <LayoutPanelLeft className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void refreshPlayerRankings(authUserRef.current?.uid ?? null);
                          setRankingsOpen(true);
                        }}
                        className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/35 transition-colors cursor-pointer"
                        title="전체 플레이어 랭킹"
                      >
                        <Trophy className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#162035] dark:hover:bg-[#1e2c47] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
                        title="설정"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Top-Right Compact Destruction Counter */}
                    <div className="pointer-events-auto bg-white/95 dark:bg-[#0c1322]/94 border border-slate-200 dark:border-white/12 rounded-xl px-4 py-2.5 shadow-xl flex items-center gap-4">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">도시 파괴율</div>
                        <div className="font-mono-tabular text-base font-bold text-orange-600 dark:text-orange-400">
                          {stats.destructionPercent.toFixed(1)}%
                        </div>
                      </div>

                      <div className="h-7 w-px bg-slate-200 dark:bg-white/10" />

                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">붕괴 건물</div>
                        <div className="font-mono-tabular text-sm font-semibold text-slate-900 dark:text-white">
                          {stats.destroyedBuildings}
                          <span className="text-slate-400 dark:text-slate-500"> / {stats.totalBuildings}</span>
                        </div>
                      </div>

                      <div className="hidden lg:block h-7 w-px bg-slate-200 dark:bg-white/10" />

                      <div className="hidden lg:block">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">피해 추산</div>
                        <div className="font-mono-tabular text-sm font-semibold text-slate-700 dark:text-slate-200">
                          ₩{stats.estimatedLossTrillionKRW.toFixed(1)}조
                        </div>
                      </div>

                      {hudState.zombieCount > 0 && (
                        <>
                          <div className="h-7 w-px bg-slate-200 dark:bg-white/10" />
                          <div>
                            <div className="text-[11px] text-lime-700 dark:text-lime-300/80">좀비 감염</div>
                            <div className="font-mono-tabular text-sm font-bold text-lime-600 dark:text-lime-400">
                              {hudState.zombieCount}명
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </header>

                  {/* Landmark Destroyed Toast */}
                  {landmarkNotice && (
                    <div className="pointer-events-none">
                      <div className="px-4 py-2 rounded-lg bg-[#191215]/95 border border-red-500/50 text-xs font-semibold text-red-200 shadow-lg whitespace-nowrap">
                        랜드마크 완파 · {landmarkNotice}
                      </div>
                    </div>
                  )}

                  {/* Summoned Creature HP & 100% Destruction Battle Royale HUD */}
                  {battleState.fighters.length > 0 && (
                    <div className="pointer-events-none w-[min(92vw,540px)]">
                      <div className="bg-[#0b1222]/94 border border-amber-400/50 rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 shadow-2xl">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-extrabold text-amber-300 tracking-wide">
                            {battleState.active ? '도시 완파 · 괴수 배틀로얄' : '소환된 괴수 체력'}
                          </span>
                          {battleState.active ? (
                            battleState.winnerName ? (
                              <span className="text-xs font-extrabold text-emerald-300">
                                최후의 승자 · {battleState.winnerName}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-300">최후의 1체가 남을 때까지 격돌 중</span>
                            )
                          ) : (
                            <span className="text-[11px] text-slate-300 hidden sm:inline">무기·총기 공격 시 체력 감소</span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {battleState.fighters.map((f) => {
                            const pct = Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100));
                            return (
                              <div
                                key={f.id}
                                className={`rounded-xl px-2.5 py-1.5 border ${
                                  !f.alive
                                    ? 'bg-slate-900/70 border-white/5 opacity-55'
                                    : battleState.winnerId === f.id
                                      ? 'bg-amber-500/15 border-amber-400/70'
                                      : 'bg-[#111c33]/90 border-white/12'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                                  <span className="truncate text-white">{f.name}</span>
                                  <span className="font-mono-tabular text-[10px] text-slate-300">
                                    {f.alive ? f.hp : 'K.O.'}
                                  </span>
                                </div>
                                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full transition-all duration-150"
                                    style={{
                                      width: `${pct}%`,
                                      backgroundColor: f.alive ? f.accentHex : '#475569',
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Floating Eye Button -> Enter 1st-Person GTA City Mode (never overlaps ControlDock) */}
                {(viewport.canFitBottomRightEye || dockCollapsed) && (
                  <button
                    type="button"
                    onClick={handleEnterFpsMode}
                    className="fixed right-4 bottom-4 z-30 flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#0c1322]/94 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-400/50 hover:border-amber-200 shadow-2xl transition-colors cursor-pointer"
                    title="눈 아이콘 클릭: 부수는 중인 도시에 사람 1인칭(GTA)으로 들어가기"
                  >
                    <Eye className="w-5 h-5" />
                    <span className="text-xs font-bold whitespace-nowrap">1인칭 들어가기</span>
                  </button>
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
                  onEnterFpsMode={handleEnterFpsMode}
                  cityName={currentCity.districtName ? `${currentCity.name} (${currentCity.districtName})` : currentCity.name}
                />
              </>
            )}

            {/* Real-world 3D Geometry Loading Indicator */}
            {realWorldStatus.loading && (
              <div className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none px-4">
                <div className="px-5 py-3 rounded-xl bg-[#0c1322]/95 border border-orange-500/60 text-sm font-semibold text-white shadow-2xl text-center">
                  {realWorldStatus.message || '실제 건물 · 도로 3D 지형 불러오는 중...'}
                </div>
              </div>
            )}

            {/* Compact Sidebar Mode: Top Alerts Stacked Cleanly Below Sidebar Header */}
            {viewport.useSidebar && (landmarkNotice || battleState.fighters.length > 0) && (
              <div className="fixed top-[68px] left-3 right-3 z-20 flex flex-col items-center gap-2 pointer-events-none">
                {landmarkNotice && (
                  <div className="pointer-events-none">
                    <div className="px-4 py-2 rounded-lg bg-[#191215]/95 border border-red-500/50 text-xs font-semibold text-red-200 shadow-lg whitespace-nowrap">
                      랜드마크 완파 · {landmarkNotice}
                    </div>
                  </div>
                )}

                {battleState.fighters.length > 0 && (
                  <div className="pointer-events-none w-[min(92vw,540px)]">
                    <div className="bg-[#0b1222]/94 border border-amber-400/50 rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 shadow-2xl">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-extrabold text-amber-300 tracking-wide">
                          {battleState.active ? '도시 완파 · 괴수 배틀로얄' : '소환된 괴수 체력'}
                        </span>
                        {battleState.active ? (
                          battleState.winnerName ? (
                            <span className="text-xs font-extrabold text-emerald-300">
                              최후의 승자 · {battleState.winnerName}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-300">최후의 1체가 남을 때까지 격돌 중</span>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-300 hidden sm:inline">무기·총기 공격 시 체력 감소</span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {battleState.fighters.map((f) => {
                          const pct = Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100));
                          return (
                            <div
                              key={f.id}
                              className={`rounded-xl px-2.5 py-1.5 border ${
                                !f.alive
                                  ? 'bg-slate-900/70 border-white/5 opacity-55'
                                  : battleState.winnerId === f.id
                                    ? 'bg-amber-500/15 border-amber-400/70'
                                    : 'bg-[#111c33]/90 border-white/12'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                                <span className="truncate text-white">{f.name}</span>
                                <span className="font-mono-tabular text-[10px] text-slate-300">
                                  {f.alive ? f.hp : 'K.O.'}
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full transition-all duration-150"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: f.alive ? f.accentHex : '#475569',
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Real-Time Weather Control Panel */}
            <WeatherControlPanel
              isOpen={weatherPanelOpen}
              weather={weather}
              isNight={isNight}
              onChangeWeather={handleChangeWeather}
              onSetNight={handleSetNight}
              onClose={() => setWeatherPanelOpen(false)}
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
              hasMapsApiKey={Boolean(MAPS_API_KEY)}
              mapApiNotActivated={mapApiNotActivated}
              currentCity={currentCity}
              cityDestructionHistory={cityHistory}
              onSelectCity={handleSelectCity}
              onClose={() => setMapModalOpen(false)}
            />
          </>
        )}

        {/* 1st-Person GTA & Backrooms Survival Overlay */}
        {!showLobby && (
          <>
            {hudState.playMode === 'fps' && battleState.fighters.length > 0 && (
              <div className="fixed top-[86px] sm:top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none w-[min(92vw,460px)]">
                <div className="bg-[#0b1222]/88 border border-amber-400/40 rounded-xl px-3 py-2 shadow-xl">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {battleState.fighters.map((f) => {
                      const pct = Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100));
                      return (
                        <div key={f.id} className="rounded-lg bg-[#111c33]/90 px-2 py-1 border border-white/10">
                          <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                            <span className="truncate text-white">{f.name}</span>
                            <span className="font-mono-tabular text-slate-300">
                              {f.alive ? f.hp : 'K.O.'}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full transition-all duration-150"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: f.alive ? f.accentHex : '#475569',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            <GtaBackroomsOverlay
              hudState={hudState}
              hotbarWeapons={fpsHotbarWeapons}
              onOpenInventory={() => setFpsInventoryOpen(true)}
              onJoystickChange={handleJoystickChange}
              onSprintChange={handleSprintChange}
              onSelectFpsWeapon={handleSelectFpsWeapon}
              onToggleAim={handleToggleAim}
              onCycleScopeZoom={handleCycleScopeZoom}
              onFireGun={handleFireGun}
              onPunch={handlePunch}
              onJump={handleJump}
              onSummonVehicle={handleSummonVehicle}
              onToggleEnterVehicle={handleToggleEnterVehicle}
              onFireVehicleRocket={handleFireVehicleRocket}
              onRespawnFps={handleRespawnFps}
              onCureInfection={handleCureInfection}
              onExitFps={handleExitFpsMode}
              onFinishBackroomsDeath={handleFinishBackroomsDeath}
            />
          </>
        )}

        {/* 1st-Person GTA Weapon Inventory & 1-6 Hotbar Configurator Modal */}
        <FpsWeaponInventoryModal
          isOpen={!showLobby && hudState.playMode === 'fps' && fpsInventoryOpen}
          hotbarWeapons={fpsHotbarWeapons}
          activeWeapon={hudState.fpsWeapon}
          onAssignSlot={handleAssignFpsHotbarSlot}
          onSelectWeapon={handleSelectFpsWeapon}
          onResetHotbar={handleResetFpsHotbar}
          onClose={() => setFpsInventoryOpen(false)}
        />

        {/* Initial Title / Lobby Screen */}
        {showLobby && (
          <LobbyScreen
            isAuthenticated={Boolean(authUser)}
            authLoading={authLoading}
            authError={authError}
            canRetryRedirect={canRetryRedirect}
            playerName={activeDisplayName}
            destroyedCities={destroyedRecords}
            publicDestroyedCities={visibleLobbyPublicRecords}
            publicRecordsLoading={publicRecordsLoading}
            publicRecordsError={publicRecordsError}
            careerStats={careerStats}
            playerRankings={combinedLeaderboard}
            rankingsLoading={rankingsLoading}
            currentCityName={currentCityLabel}
            hasActiveAdminSession={Boolean(adminSession)}
            onStartGame={handleStartGame}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenPatchNotes={() => setPatchNotesOpen(true)}
            onOpenRankingsModal={() => {
              void refreshPlayerRankings(authUserRef.current?.uid ?? null);
              setRankingsOpen(true);
            }}
            onLogin={handleGoogleAuth}
            onSignUp={handleGoogleAuth}
            onRedirectLogin={handleRedirectAuth}
            onLogout={handleLogout}
            onUpdateNickname={handleUpdateNickname}
            onRefreshPublicRecords={() => void refreshPublicRecords(authUserRef.current?.uid ?? null)}
            onRefreshRankings={handleRefreshRankings}
            onAdminAuthenticated={(token, expiresAtMs) => {
              setAdminSession({ token, expiresAtMs });
              setShowAdminDashboard(true);
            }}
            onReopenAdminDashboard={() => setShowAdminDashboard(true)}
          />
        )}

        {/* Global Scheduled / Live Announcements & Targeted Admin Direct Notices */}
        {!showAdminDashboard &&
          (visibleGlobalAnnouncements.length > 0 || visibleDirectNotices.length > 0) && (
            <div className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-[45] w-[min(94vw,760px)] space-y-2 pointer-events-none">
              {visibleDirectNotices.map((dn) => (
                <div
                  key={dn.id}
                  className="pointer-events-auto rounded-xl bg-[#0d1f36]/95 border border-sky-400/60 px-4 py-2.5 text-xs text-sky-100 shadow-2xl flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-extrabold text-sky-300">운영자 개별 메시지: </span>
                      <span>{dn.message}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedDirectIds((prev) => ({ ...prev, [dn.id]: true }))}
                    className="text-sky-300 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}

              {visibleGlobalAnnouncements.slice(0, 2).map((ann) => (
                <div
                  key={ann.id}
                  className={`pointer-events-auto rounded-xl px-4 py-2.5 text-xs shadow-2xl border flex items-start justify-between gap-3 ${
                    ann.severity === 'critical'
                      ? 'bg-[#2a0b12]/96 border-red-500/75 text-red-100'
                      : ann.severity === 'warning'
                        ? 'bg-[#281b07]/96 border-amber-400/75 text-amber-100'
                        : 'bg-[#0b182e]/96 border-sky-400/60 text-sky-100'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Megaphone
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        ann.severity === 'critical'
                          ? 'text-red-400'
                          : ann.severity === 'warning'
                            ? 'text-amber-300'
                            : 'text-sky-300'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">{ann.title}</div>
                      <div className="opacity-95 whitespace-pre-wrap mt-0.5">{ann.message}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedAnnIds((prev) => ({ ...prev, [ann.id]: true }))}
                    className="opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                    aria-label="공지 닫기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

        {/* Active Ban Enforcement Screen (IP / Account / Temporary Ban) */}
        {activeBan && !adminSession && (
          <div className="fixed inset-0 z-[70] bg-[#05070d]/96 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#120b12] border border-red-500/50 p-6 text-center shadow-2xl space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center mx-auto">
                <Ban className="w-6 h-6 text-red-400" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-white">접속이 제한되었습니다</h2>
                <p className="text-xs text-red-300 font-bold mt-1">
                  제재 유형:{' '}
                  {activeBan.type === 'ip'
                    ? 'IP 차단 (영구)'
                    : activeBan.type === 'account'
                      ? '계정 차단 (영구)'
                      : '임시 이용 제한'}
                </p>
              </div>
              <div className="rounded-xl bg-black/40 border border-white/10 p-3.5 text-xs text-slate-200 space-y-1.5 text-left">
                <div>
                  <span className="text-slate-400">사유: </span>
                  <span className="font-semibold text-white">{activeBan.reason}</span>
                </div>
                <div className="font-mono-tabular">
                  <span className="text-slate-400">접속 IP: </span>
                  <span>{clientIp}</span>
                </div>
                {activeBan.expiresAtMs && (
                  <div className="font-mono-tabular text-amber-300 font-bold">
                    해제까지 남은 시간:{' '}
                    {formatBanCountdown(activeBan.expiresAtMs - banClockMs)} (
                    {new Date(activeBan.expiresAtMs).toLocaleString('ko-KR')})
                  </div>
                )}
              </div>
              {activeBan.type !== 'ip' && authUser && (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer transition-colors"
                >
                  다른 계정으로 전환 (로그아웃)
                </button>
              )}
            </div>
          </div>
        )}

        {/* Force-Kick Notice Screen */}
        {!activeBan && kickReason && !adminSession && (
          <div className="fixed inset-0 z-[65] bg-[#050811]/95 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#0e1525] border border-amber-500/45 p-6 text-center shadow-2xl space-y-4">
              <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
              <h2 className="text-lg font-extrabold text-white">접속이 종료되었습니다</h2>
              <p className="text-xs text-slate-300">{kickReason}</p>
              <button
                type="button"
                onClick={() => {
                  const newSid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
                  try {
                    sessionStorage.setItem('k_city_runtime_session_id_v1', newSid);
                  } catch {
                    // ignore
                  }
                  runtimeSessionIdRef.current = newSid;
                  setKickReason(null);
                  void syncRuntimeHeartbeat('login');
                }}
                className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-xs font-extrabold text-white cursor-pointer"
              >
                다시 연결하기
              </button>
            </div>
          </div>
        )}

        {/* Maintenance Mode Lockout Screen */}
        {!activeBan && !kickReason && maintenanceState?.enabled && !adminSession && (
          <div className="fixed inset-0 z-[60] bg-[#050811]/95 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#0d1527] border border-orange-500/45 p-6 text-center shadow-2xl space-y-3">
              <Wrench className="w-10 h-10 text-orange-400 mx-auto" />
              <h2 className="text-lg font-extrabold text-white">시스템 점검 중입니다</h2>
              <p className="text-xs text-slate-300 whitespace-pre-wrap">
                {maintenanceState.message}
              </p>
            </div>
          </div>
        )}

        {/* Admin Dashboard Screen */}
        {showAdminDashboard && adminSession && (
          <AdminDashboard
            adminToken={adminSession.token}
            adminUid={authUser?.uid ?? null}
            currentIp={clientIp}
            publicRecords={publicDestroyedRecords}
            rankings={combinedLeaderboard}
            canDeleteFirestorePublicRecords={isFirebaseAdminUser}
            onRequestAdminGoogleLogin={handleGoogleAuth}
            onDeleteFirestoreRecord={handleDeleteFirestoreRecord}
            onDeleteRankingRecord={handleDeleteRankingRecord}
            onRefreshRankings={handleRefreshRankings}
            onHiddenRecordsUpdated={handleHiddenRecordsUpdated}
            onAdminActionSynced={handleAdminActionSynced}
            onAuthExpired={handleAdminAuthExpired}
            onRefreshPublicRecords={handleRefreshAdminPublicRecords}
            onExitToLobby={handleExitAdminToLobby}
            onLogoutAdmin={handleLogoutAdmin}
          />
        )}

        {/* Global Modals (accessible from Lobby or In-Game) */}
        <RankingsModal
          isOpen={rankingsOpen}
          onClose={() => setRankingsOpen(false)}
          rankings={combinedLeaderboard}
          loading={rankingsLoading}
          myStats={careerStats}
          myName={activeDisplayName}
          myUid={authUser?.uid ?? null}
          isAuthenticated={Boolean(authUser)}
          onRefresh={handleRefreshRankings}
          onLogin={handleGoogleAuth}
        />

        <SettingsModal
          isOpen={settingsOpen}
          settings={settings}
          onChange={handleChangeSettings}
          onClose={() => setSettingsOpen(false)}
        />

        <PatchNotesModal
          isOpen={patchNotesOpen}
          onClose={() => setPatchNotesOpen(false)}
        />
      </div>
  );

  return (
    <AppErrorBoundary>
      {MAPS_API_KEY ? (
        <APIProvider
          apiKey={MAPS_API_KEY}
          language="ko"
          region="KR"
          libraries={['places', 'marker']}
        >
          {appViewportContent}
        </APIProvider>
      ) : (
        appViewportContent
      )}
    </AppErrorBoundary>
  );
}
