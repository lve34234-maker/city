import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Trophy,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import heroSkylineImg from '../assets/images/seoul_skyline_panorama_1796881728586.jpg';
import { DestroyedCityEntry, PlayerCareerStats, PlayerRankingEntry } from '../types/city';
import { useViewportLayout } from '../hooks/useViewportLayout';
import { loginAdminConsole } from '../services/adminApi';
import {
  calculateRankScore,
  formatPlayTime,
  getRankTierInfo,
} from '../utils/ranking';

interface LobbyScreenProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  authError: string | null;
  canRetryRedirect: boolean;
  playerName: string;
  destroyedCities: DestroyedCityEntry[];
  publicDestroyedCities: DestroyedCityEntry[];
  publicRecordsLoading?: boolean;
  publicRecordsError?: string | null;
  careerStats: PlayerCareerStats;
  playerRankings: PlayerRankingEntry[];
  rankingsLoading?: boolean;
  currentCityName: string;
  hasActiveAdminSession?: boolean;
  onStartGame: (entry?: DestroyedCityEntry) => void;
  onOpenSettings: () => void;
  onOpenPatchNotes: () => void;
  onOpenRankingsModal?: () => void;
  onLogin: () => void;
  onSignUp: () => void;
  onRedirectLogin: () => void;
  onLogout: () => void;
  onUpdateNickname: (nickname: string) => void;
  onRefreshPublicRecords?: () => void;
  onRefreshRankings?: () => void;
  onAdminAuthenticated: (token: string, expiresAtMs: number) => void;
  onReopenAdminDashboard?: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  isAuthenticated,
  authLoading,
  authError,
  canRetryRedirect,
  playerName,
  destroyedCities,
  publicDestroyedCities,
  publicRecordsLoading = false,
  publicRecordsError = null,
  careerStats,
  playerRankings,
  rankingsLoading = false,
  currentCityName,
  hasActiveAdminSession = false,
  onStartGame,
  onOpenSettings,
  onOpenPatchNotes,
  onOpenRankingsModal,
  onLogin,
  onSignUp,
  onRedirectLogin,
  onLogout,
  onUpdateNickname,
  onRefreshPublicRecords,
  onRefreshRankings,
  onAdminAuthenticated,
  onReopenAdminDashboard,
}) => {
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState(playerName);
  const [imgFailed, setImgFailed] = useState(false);
  const [recordFilter, setRecordFilter] = useState<'all' | 'mine' | 'rank'>('all');
  const [rankSortBy, setRankSortBy] = useState<
    'rankScore' | 'totalShotsFired' | 'totalCompletedCities' | 'totalPlayTimeSec'
  >('rankScore');
  const [searchQuery, setSearchQuery] = useState('');

  // Two-step Admin verification modal state (triggered when entering ADMIN1234 in Lobby Search)
  const [adminGateOpen, setAdminGateOpen] = useState(false);
  const [pendingAccessCode, setPendingAccessCode] = useState('');
  const [password1, setPassword1] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw1, setShowPw1] = useState(false);
  const [showPw2, setShowPw2] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  const viewport = useViewportLayout();
  const isCompactLobby = viewport.isNarrow || viewport.isShort || viewport.orientation === 'portrait';

  const displayLabel = isAuthenticated ? playerName : '게스트';

  const allCombinedRecords = useMemo(() => {
    const merged: DestroyedCityEntry[] = [];
    const seenKeys = new Set<string>();
    const normalizeKey = (raw: string) => raw.trim().toLowerCase();

    for (const item of destroyedCities) {
      const key = item.recordId || `mine_${normalizeKey(item.cityId)}`;
      seenKeys.add(key);
      merged.push({
        ...item,
        playerName: item.playerName || displayLabel,
        isMine: true,
      });
    }

    for (const pub of publicDestroyedCities) {
      const key = pub.recordId || `${pub.ownerId || 'other'}_${normalizeKey(pub.cityId)}`;
      if (pub.isMine) {
        const alreadyMine = merged.some(
          (m) =>
            m.isMine &&
            (normalizeKey(m.cityId) === normalizeKey(pub.cityId) ||
              (m.cityName === pub.cityName && (m.districtName || '') === (pub.districtName || '')))
        );
        if (alreadyMine) continue;
      }
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push({
          ...pub,
          playerName: pub.isMine ? pub.playerName || displayLabel : pub.playerName || '플레이어',
        });
      }
    }

    return merged.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }, [destroyedCities, publicDestroyedCities, displayLabel]);

  const visibleRecords = useMemo(() => {
    const byTab =
      recordFilter === 'mine'
        ? allCombinedRecords.filter((item) => item.isMine)
        : allCombinedRecords;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter((item) => {
      const text = `${item.cityName} ${item.districtName || ''} ${item.province} ${item.playerName || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [allCombinedRecords, recordFilter, searchQuery]);

  const myRankScore = useMemo(() => calculateRankScore(careerStats), [careerStats]);
  const myRankTier = useMemo(() => getRankTierInfo(myRankScore), [myRankScore]);
  const myRankPosition = useMemo(() => {
    const sorted = [...playerRankings].sort((a, b) => b.rankScore - a.rankScore);
    const idx = sorted.findIndex((r) => r.isMine);
    return idx >= 0 ? idx + 1 : null;
  }, [playerRankings]);

  const visibleRankings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...playerRankings].sort((a, b) => {
      const diff = (b[rankSortBy] || 0) - (a[rankSortBy] || 0);
      return diff !== 0 ? diff : b.rankScore - a.rankScore;
    });
    if (!q) return sorted;
    return sorted.filter((r) => r.playerName.toLowerCase().includes(q));
  }, [playerRankings, rankSortBy, searchQuery]);

  const handleSaveNickname = () => {
    const trimmed = nickDraft.trim();
    if (trimmed) {
      onUpdateNickname(trimmed);
    }
    setEditingNick(false);
  };

  const openAdminGate = (code: string) => {
    setPendingAccessCode(code);
    setPassword1('');
    setPassword2('');
    setShowPw1(false);
    setShowPw2(false);
    setAdminAuthError(null);
    setSearchQuery('');
    setAdminGateOpen(true);
  };

  const handleLobbySearchChange = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.toUpperCase() === 'ADMIN1234') {
      if (hasActiveAdminSession && onReopenAdminDashboard) {
        setSearchQuery('');
        onReopenAdminDashboard();
        return;
      }
      openAdminGate('ADMIN1234');
      return;
    }
    setSearchQuery(value);
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminSubmitting) return;
    if (!password1 || !password2) {
      setAdminAuthError('1차 비밀번호와 2번째 비밀번호를 모두 입력해 주세요.');
      return;
    }
    setAdminSubmitting(true);
    setAdminAuthError(null);
    const result = await loginAdminConsole({
      accessCode: pendingAccessCode || 'ADMIN1234',
      password1,
      password2,
    });
    setAdminSubmitting(false);
    if (!result.ok || !result.token) {
      setAdminAuthError(result.error || '관리자 인증에 실패했습니다.');
      return;
    }
    setAdminGateOpen(false);
    setPassword1('');
    setPassword2('');
    onAdminAuthenticated(result.token, result.expiresAtMs || Date.now() + 3600_000);
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col bg-slate-100 text-slate-900 dark:bg-[#06080d] dark:text-white transition-colors select-none ${
        isCompactLobby ? 'overflow-y-auto' : 'overflow-hidden'
      }`}
    >
      {/* Top Bar */}
      <header className="shrink-0 h-13 sm:h-14 px-3 sm:px-6 bg-white border-b border-slate-200/90 dark:bg-[#080b12] dark:border-white/10">
        <div className="h-full max-w-[1520px] mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onOpenPatchNotes}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/8 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-4 h-4 text-orange-500 shrink-0" />
              <span>Patch notes</span>
            </button>

            {hasActiveAdminSession && onReopenAdminDashboard && (
              <button
                type="button"
                onClick={onReopenAdminDashboard}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 text-red-600 dark:text-red-300 border border-red-500/40 hover:bg-red-500/25 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>관리자 콘솔</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                {editingNick ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={nickDraft}
                      maxLength={32}
                      onChange={(e) => setNickDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveNickname();
                        if (e.key === 'Escape') setEditingNick(false);
                      }}
                      className="w-24 sm:w-32 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#121620] border border-orange-500/60 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleSaveNickname}
                      className="p-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white cursor-pointer"
                      title="닉네임 저장"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setNickDraft(playerName);
                      setEditingNick(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#131824] dark:hover:bg-[#1a2233] border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 max-w-[140px] sm:max-w-[210px] cursor-pointer"
                    title="닉네임 변경"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{playerName}</span>
                    <Edit3 className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onLogout}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/8 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">Log out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onLogin}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/8 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>Log in</span>
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onSignUp}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/8 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-orange-500 shrink-0" />
                  <span>Sign up</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Non-truncated Auth Diagnostic Banner */}
      {authError && (
        <div className="shrink-0 px-4 sm:px-6 py-2 bg-red-500/12 border-b border-red-500/35 flex flex-wrap items-center justify-between gap-2 text-xs text-red-700 dark:text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <span>{authError}</span>
          </div>
          {canRetryRedirect && !isAuthenticated && (
            <button
              type="button"
              onClick={onRedirectLogin}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>리다이렉트 로그인 시도</span>
            </button>
          )}
        </div>
      )}

      {/* Center Wide Panoramic 3D City Showcase Banner */}
      <div
        className={`relative w-full shrink-0 overflow-hidden bg-[#0a0f1a] border-b border-slate-200/80 dark:border-white/10 ${
          viewport.isShort
            ? 'h-[132px] sm:h-[24dvh] min-h-[120px] max-h-[195px]'
            : viewport.orientation === 'portrait'
              ? 'h-[23dvh] min-h-[145px] max-h-[240px]'
              : 'h-[31dvh] sm:h-[37dvh] min-h-[195px] max-h-[380px]'
        }`}
      >
        {!imgFailed ? (
          <img
            src={heroSkylineImg}
            alt="대한민국 서울 한강 스카이라인 전경"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center scale-[1.01]"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-sky-900 to-slate-950 flex items-center justify-center">
            <span className="text-lg font-bold text-slate-200">3D CITY DESTRUCTION SIMULATOR</span>
          </div>
        )}

        {/* Multi-stop Contrast Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070c] via-[#05070c]/45 to-black/25 pointer-events-none" />
        <div className="absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-[#05070c]/70 via-[#05070c]/20 to-transparent pointer-events-none" />

        <div className="absolute bottom-3 sm:bottom-5 left-0 right-0 px-3 sm:px-6 pointer-events-none">
          <div className="max-w-[1520px] mx-auto flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.18em] text-amber-300/95">
                Interactive 3D Urban Destruction
              </p>
              <h1 className="text-lg sm:text-3xl font-extrabold text-white tracking-tight leading-tight mt-0.5 drop-shadow-sm">
                대한민국 · 세계 3D 도시 파괴 시뮬레이터
              </h1>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200">
              <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="text-slate-300 font-normal">선택 도시</span>
              <span className="text-slate-500">·</span>
              <span className="text-white font-bold">{currentCityName}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split Area */}
      <div className="flex-1 min-h-0 px-3 sm:px-6 py-3 sm:py-5 bg-slate-50 dark:bg-[#06080d]">
        <div
          className={`h-full max-w-[1520px] mx-auto flex gap-4 sm:gap-7 ${
            isCompactLobby ? 'flex-col' : 'flex-row'
          }`}
        >
          {/* Left Navigation Stack: Settings / start */}
          <nav
            className={`shrink-0 flex ${
              isCompactLobby
                ? 'flex-row items-center justify-between gap-3'
                : 'w-56 lg:w-64 flex-col justify-end items-stretch gap-3 pb-1'
            }`}
          >
            <button
              type="button"
              onClick={onOpenSettings}
              className="group flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-left text-base sm:text-xl font-bold text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white bg-white hover:bg-slate-100 dark:bg-[#0f131d] dark:hover:bg-[#171d2b] border border-slate-200 dark:border-white/10 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings className="w-5 h-5 text-slate-400 group-hover:text-orange-400 transition-colors" />
              <span>Settings</span>
            </button>

            <button
              type="button"
              onClick={() => onStartGame()}
              className="group flex items-center justify-between gap-3 px-5 py-3 sm:py-3.5 rounded-xl text-left text-xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_24px_rgba(249,115,22,0.26)] transition-all whitespace-nowrap cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                <span>start</span>
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/85 hidden sm:inline">
                진입
              </span>
            </button>
          </nav>

          {/* Bottom-Right Destroyed Places & Rank Panel */}
          <section className="flex-1 min-h-0 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {recordFilter === 'rank' ? '전체 플레이어 랭킹' : '지금까지 파괴된 곳'}
                </h2>
                <div className="flex items-center rounded-lg bg-slate-200/80 dark:bg-[#111520] border border-slate-300/60 dark:border-white/8 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setRecordFilter('all')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors font-mono-tabular ${
                      recordFilter === 'all'
                        ? 'bg-white dark:bg-[#222938] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Globe className="w-3 h-3 text-sky-500" />
                    <span>전체 ({allCombinedRecords.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordFilter('mine')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors font-mono-tabular ${
                      recordFilter === 'mine'
                        ? 'bg-white dark:bg-[#222938] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <UserIcon className="w-3 h-3 text-orange-500" />
                    <span>내 기록 ({allCombinedRecords.filter((r) => r.isMine).length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordFilter('rank')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors font-mono-tabular ${
                      recordFilter === 'rank'
                        ? 'bg-white dark:bg-[#222938] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Trophy className="w-3 h-3 text-amber-500" />
                    <span>랭킹 ({playerRankings.length})</span>
                  </button>
                </div>

                {/* Lobby Search Bar */}
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => handleLobbySearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim().toUpperCase() === 'ADMIN1234') {
                        if (hasActiveAdminSession && onReopenAdminDashboard) {
                          setSearchQuery('');
                          onReopenAdminDashboard();
                        } else {
                          openAdminGate('ADMIN1234');
                        }
                      }
                    }}
                    placeholder="로비 검색 (도시·플레이어)"
                    aria-label="로비 검색"
                    className="w-44 sm:w-56 pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-[#111622] border border-slate-300/80 dark:border-white/12 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                      aria-label="검색어 지우기"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs sm:text-sm">
                {onOpenRankingsModal && (
                  <button
                    type="button"
                    onClick={onOpenRankingsModal}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-bold text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>전체 랭킹표</span>
                  </button>
                )}
                {(onRefreshPublicRecords || onRefreshRankings) && (
                  <button
                    type="button"
                    disabled={publicRecordsLoading || rankingsLoading}
                    onClick={() => {
                      onRefreshPublicRecords?.();
                      onRefreshRankings?.();
                    }}
                    className="p-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300 dark:bg-[#141925] dark:hover:bg-[#1d2536] border border-slate-300/50 dark:border-white/10 text-slate-700 dark:text-slate-300 disabled:opacity-50 transition-colors cursor-pointer"
                    title="기록 및 랭킹 새로고침"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${publicRecordsLoading || rankingsLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                )}
                <span className="text-slate-500 dark:text-slate-400 font-medium hidden md:inline">
                  내 계정
                </span>
                <span className="text-slate-400 dark:text-slate-600 hidden md:inline">·</span>
                <span
                  className={`font-bold ${
                    isAuthenticated
                      ? 'text-orange-600 dark:text-orange-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {displayLabel}
                </span>
              </div>
            </div>

            {/* Compact My Career Rank Summary Strip */}
            <div className="mb-2.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0c111d] border border-slate-200/90 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="font-mono-tabular text-[11px] font-extrabold px-2 py-0.5 rounded border"
                  style={{
                    borderColor: `${myRankTier.colorHex}55`,
                    color: myRankTier.colorHex,
                    backgroundColor: `${myRankTier.colorHex}14`,
                  }}
                >
                  {myRankTier.shortCode}
                </span>
                <span className={`font-extrabold ${myRankTier.textClass}`}>{myRankTier.label}</span>
                {myRankPosition && (
                  <>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="font-mono-tabular font-bold text-amber-600 dark:text-amber-300">
                      #{myRankPosition}위
                    </span>
                  </>
                )}
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="font-mono-tabular font-bold text-slate-700 dark:text-slate-200">
                  {myRankScore.toLocaleString('ko-KR')} pts
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300">
                <span>타격 {careerStats.totalShotsFired.toLocaleString('ko-KR')}회</span>
                <span>1인칭 {careerStats.totalFpsHits.toLocaleString('ko-KR')}회</span>
                <span>완파 {careerStats.totalCompletedCities.toLocaleString('ko-KR')}개</span>
                <span>파괴 {careerStats.totalDestroyedBuildings.toLocaleString('ko-KR')}동</span>
                <span className="text-sky-600 dark:text-sky-300 font-bold">
                  {formatPlayTime(careerStats.totalPlayTimeSec)}
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-[200px] rounded-2xl bg-white border border-slate-200/90 dark:bg-[#0e1118] dark:border-white/10 p-3.5 sm:p-4 overflow-y-auto custom-scrollbar">
              {recordFilter === 'rank' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#141925] border border-slate-200 dark:border-white/8 p-0.5 text-[11px] font-bold">
                      {(
                        [
                          { id: 'rankScore', label: '종합 점수' },
                          { id: 'totalShotsFired', label: '타격 횟수' },
                          { id: 'totalCompletedCities', label: '완파 수' },
                          { id: 'totalPlayTimeSec', label: '플레이타임' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setRankSortBy(opt.id)}
                          className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                            rankSortBy === opt.id
                              ? 'bg-orange-500 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {onOpenRankingsModal && (
                      <button
                        type="button"
                        onClick={onOpenRankingsModal}
                        className="text-[11px] font-bold text-orange-600 dark:text-orange-300 hover:underline cursor-pointer"
                      >
                        상세 계급 · 전체 통계 보기 →
                      </button>
                    )}
                  </div>

                  {visibleRankings.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      {rankingsLoading
                        ? '랭킹 정보를 불러오는 중입니다...'
                        : '표시할 랭킹 기록이 없습니다.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
                            <th className="py-2 pr-3 font-bold">순위</th>
                            <th className="py-2 pr-3 font-bold">플레이어 · 계급</th>
                            <th className="py-2 px-2 font-bold text-right">점수</th>
                            <th className="py-2 px-2 font-bold text-right">타격</th>
                            <th className="py-2 px-2 font-bold text-right">완파</th>
                            <th className="py-2 px-2 font-bold text-right">건물</th>
                            <th className="py-2 pl-2 font-bold text-right">플레이타임</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-white/8">
                          {visibleRankings.map((row, idx) => {
                            const tier = getRankTierInfo(row.rankScore);
                            const rankNum = idx + 1;
                            return (
                              <tr
                                key={row.uid}
                                className={
                                  row.isMine
                                    ? 'bg-orange-500/10'
                                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                                }
                              >
                                <td className="py-2 pr-3 font-mono-tabular font-extrabold">
                                  <span
                                    className={
                                      rankNum === 1
                                        ? 'text-amber-500 dark:text-amber-300'
                                        : rankNum === 2
                                          ? 'text-slate-600 dark:text-slate-200'
                                          : rankNum === 3
                                            ? 'text-amber-700 dark:text-amber-500'
                                            : 'text-slate-400'
                                    }
                                  >
                                    #{rankNum}
                                  </span>
                                </td>
                                <td className="py-2 pr-3">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-slate-900 dark:text-white truncate max-w-[140px]">
                                      {row.playerName}
                                    </span>
                                    {row.isMine && (
                                      <span className="text-[10px] font-bold text-orange-500">
                                        (나)
                                      </span>
                                    )}
                                  </div>
                                  <div className={`text-[10px] font-bold ${tier.textClass}`}>
                                    {tier.label}
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right font-mono-tabular font-extrabold text-amber-600 dark:text-amber-300">
                                  {row.rankScore.toLocaleString('ko-KR')}
                                </td>
                                <td className="py-2 px-2 text-right font-mono-tabular text-slate-700 dark:text-slate-200">
                                  {row.totalShotsFired.toLocaleString('ko-KR')}회
                                </td>
                                <td className="py-2 px-2 text-right font-mono-tabular font-bold text-emerald-600 dark:text-emerald-300">
                                  {row.totalCompletedCities.toLocaleString('ko-KR')}
                                </td>
                                <td className="py-2 px-2 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                                  {row.totalDestroyedBuildings.toLocaleString('ko-KR')}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono-tabular text-sky-600 dark:text-sky-300">
                                  {formatPlayTime(row.totalPlayTimeSec)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {publicRecordsError && (
                    <div className="mb-3 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-2 text-xs text-red-600 dark:text-red-300">
                      <span>{publicRecordsError}</span>
                      {onRefreshPublicRecords && (
                        <button
                          type="button"
                          onClick={onRefreshPublicRecords}
                          className="px-2 py-1 rounded bg-red-500 text-white font-bold cursor-pointer shrink-0"
                        >
                          다시 시도
                        </button>
                      )}
                    </div>
                  )}
                  {visibleRecords.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                        {publicRecordsLoading
                          ? '파괴 기록을 불러오는 중입니다...'
                          : searchQuery.trim()
                            ? `'${searchQuery.trim()}' 검색 결과가 없습니다.`
                            : recordFilter === 'mine'
                              ? `아직 내 파괴 기록이 없습니다 (${displayLabel})`
                              : '아직 등록된 파괴 기록이 없습니다'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        좌측 <span className="font-bold text-orange-500">start</span> 버튼을 눌러 도시를 파괴하면 나와 다른 플레이어의 기록이 이곳에 누적 표시됩니다.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {visibleRecords.map((item, idx) => {
                        const ownerLabel = item.isMine
                          ? item.playerName || displayLabel
                          : item.playerName || '플레이어';
                        return (
                          <button
                            key={item.recordId || `${item.cityId}-${idx}`}
                            type="button"
                            onClick={() => onStartGame(item)}
                            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                              item.isMine
                                ? 'bg-orange-500/[0.04] hover:bg-orange-500/[0.09] border-orange-400/40 dark:bg-[#181412] dark:hover:bg-[#221a15] dark:border-orange-500/40'
                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 hover:border-sky-400/60 dark:bg-[#141822] dark:hover:bg-[#1b2130] dark:border-white/8 dark:hover:border-sky-400/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {item.cityName}
                                  {item.districtName ? ` · ${item.districtName}` : ''}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[11px] truncate">
                                  <span
                                    className={`font-semibold truncate max-w-[130px] ${
                                      item.isMine
                                        ? 'text-orange-600 dark:text-orange-300'
                                        : 'text-sky-600 dark:text-sky-300'
                                    }`}
                                  >
                                    {item.isMine ? `내 기록 · ${ownerLabel}` : ownerLabel}
                                  </span>
                                  <span className="text-slate-400 dark:text-slate-600">·</span>
                                  <span className="text-slate-500 dark:text-slate-400 truncate">
                                    {item.province}
                                  </span>
                                </div>
                              </div>
                              <span className="font-mono-tabular text-sm font-extrabold text-orange-600 dark:text-orange-400 shrink-0">
                                {item.destructionPercent.toFixed(1)}%
                              </span>
                            </div>

                            <div className="mt-2.5 h-1.5 w-full rounded-sm bg-slate-200 dark:bg-black/50 overflow-hidden">
                              <div
                                className={`h-full ${item.isMine ? 'bg-orange-500' : 'bg-sky-500'}`}
                                style={{
                                  width: `${Math.min(100, Math.max(2, item.destructionPercent))}%`,
                                }}
                              />
                            </div>

                            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                              <span>
                                붕괴 {item.destroyedBuildings} / {item.totalBuildings}동
                              </span>
                              <span>타격 {item.shotsFired}회</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Two-Password Admin Entry Gate Modal */}
      {adminGateOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0b111e] border border-red-500/40 text-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-red-950/70 to-slate-900 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-red-500/20 border border-red-500/40 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">관리자 2단계 보안 인증</h3>
                  <p className="text-[11px] text-slate-400">1차 비밀번호와 2번째 비밀번호를 모두 입력하세요</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminGateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  1차 비밀번호
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                  <input
                    type={showPw1 ? 'text' : 'password'}
                    value={password1}
                    onChange={(e) => setPassword1(e.target.value)}
                    placeholder="1차 비밀번호 입력"
                    autoComplete="off"
                    autoFocus
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[#111a2e] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw1((v) => !v)}
                    className="absolute right-2.5 text-slate-400 hover:text-white cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPw1 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  2번째 비밀번호
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                  <input
                    type={showPw2 ? 'text' : 'password'}
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value)}
                    placeholder="2번째 비밀번호 입력"
                    autoComplete="off"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[#111a2e] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw2((v) => !v)}
                    className="absolute right-2.5 text-slate-400 hover:text-white cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPw2 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {adminAuthError && (
                <div className="px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{adminAuthError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAdminGateOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={adminSubmitting}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-lg cursor-pointer"
                >
                  {adminSubmitting ? '확인 중...' : '관리자 화면 진입'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
