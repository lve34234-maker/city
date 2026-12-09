import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  FileText,
  Globe,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  Settings,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { DestroyedCityEntry } from '../types/city';

interface LobbyScreenProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  authError: string | null;
  canRetryRedirect: boolean;
  playerName: string;
  destroyedCities: DestroyedCityEntry[];
  publicDestroyedCities: DestroyedCityEntry[];
  currentCityName: string;
  onStartGame: (entry?: DestroyedCityEntry) => void;
  onOpenSettings: () => void;
  onOpenPatchNotes: () => void;
  onLogin: () => void;
  onSignUp: () => void;
  onRedirectLogin: () => void;
  onLogout: () => void;
  onUpdateNickname: (nickname: string) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  isAuthenticated,
  authLoading,
  authError,
  canRetryRedirect,
  playerName,
  destroyedCities,
  publicDestroyedCities,
  currentCityName,
  onStartGame,
  onOpenSettings,
  onOpenPatchNotes,
  onLogin,
  onSignUp,
  onRedirectLogin,
  onLogout,
  onUpdateNickname,
}) => {
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState(playerName);
  const [imgFailed, setImgFailed] = useState(false);
  const [recordFilter, setRecordFilter] = useState<'all' | 'mine'>('all');

  const displayLabel = isAuthenticated ? playerName : '게스트';

  // Merge my own records (authenticated or guest) with all players' public records
  const allCombinedRecords = useMemo(() => {
    const merged: DestroyedCityEntry[] = [];
    const seenKeys = new Set<string>();

    for (const item of destroyedCities) {
      const key = item.recordId || `mine_${item.cityId}`;
      seenKeys.add(key);
      merged.push({
        ...item,
        playerName: item.playerName || displayLabel,
        isMine: true,
      });
    }

    for (const pub of publicDestroyedCities) {
      const key = pub.recordId || `${pub.ownerId || 'other'}_${pub.cityId}`;
      if (pub.isMine) {
        // Avoid duplicating my own city already represented in destroyedCities
        const alreadyMine = merged.some(
          (m) => m.isMine && (m.cityId === pub.cityId || m.cityName === pub.cityName && m.districtName === pub.districtName)
        );
        if (alreadyMine) continue;
      }
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(pub);
      }
    }

    return merged.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }, [destroyedCities, publicDestroyedCities, displayLabel]);

  const visibleRecords =
    recordFilter === 'mine'
      ? allCombinedRecords.filter((item) => item.isMine)
      : allCombinedRecords;

  const handleSaveNickname = () => {
    const trimmed = nickDraft.trim();
    if (trimmed) {
      onUpdateNickname(trimmed);
    }
    setEditingNick(false);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-100 text-slate-900 dark:bg-[#050608] dark:text-white transition-colors select-none overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 h-14 px-4 sm:px-6 flex items-center justify-between bg-white border-b border-slate-200 dark:bg-[#050608] dark:border-white/10">
        <button
          type="button"
          onClick={onOpenPatchNotes}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm sm:text-base font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-100 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4 text-orange-500" />
          <span>Patch notes</span>
        </button>

        <div className="flex items-center gap-2 sm:gap-3">
          {isAuthenticated ? (
            <div className="flex items-center gap-2">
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
                    className="w-32 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#121620] border border-orange-500/60 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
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
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141923] dark:hover:bg-[#1c2331] border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
                  title="닉네임 변경"
                >
                  <span className="w-2 h-2 rounded-sm bg-emerald-500" />
                  <span>{playerName}</span>
                  <Edit3 className="w-3 h-3 text-slate-400" />
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                disabled={authLoading}
                onClick={onLogin}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm sm:text-base font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-100 dark:hover:text-white dark:hover:bg-white/10 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-sky-500" />
                <span>Log in</span>
              </button>
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignUp}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm sm:text-base font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-slate-100 dark:hover:text-white dark:hover:bg-white/10 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-orange-500" />
                <span>sign up</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Non-truncated Auth Diagnostic Banner (shown if popup/domain error occurs) */}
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
      <div className="relative h-[40vh] sm:h-[44vh] w-full shrink-0 overflow-hidden bg-slate-200 dark:bg-[#0d1320] border-b border-slate-200 dark:border-white/10">
        {!imgFailed ? (
          <img
            src="/assets/aistudio/image_eedae33c.png"
            alt="대한민국 3D 도시 파괴 시뮬레이터 전경"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-sky-900 to-slate-950 flex items-center justify-center">
            <span className="text-lg font-bold text-slate-200">3D CITY DESTRUCTION SIMULATOR</span>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/65 via-black/25 to-transparent pointer-events-none" />
        <div className="absolute bottom-3 left-4 sm:left-6 right-4 sm:right-6 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">
              3D City Destruction Simulator
            </p>
            <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight">
              대한민국 · 세계 3D 도시 파괴 시뮬레이터
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-black/70 border border-white/15 text-xs font-semibold text-slate-100">
              선택 도시: {currentCityName}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Split Area */}
      <div className="flex-1 min-h-0 px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row gap-5 sm:gap-6 bg-slate-50 dark:bg-[#050608]">
        {/* Bottom-Left Navigation Stack: Settings / start */}
        <nav className="sm:w-64 shrink-0 flex flex-row sm:flex-col justify-end items-start gap-2 sm:gap-2.5 pb-1">
          <button
            type="button"
            onClick={onOpenSettings}
            className="group flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-left text-xl sm:text-2xl font-bold text-slate-800 hover:text-orange-600 dark:text-slate-100 dark:hover:text-orange-400 hover:bg-slate-200/70 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            <Settings className="w-5 h-5 text-slate-500 group-hover:text-orange-500 transition-colors" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => onStartGame()}
            className="group flex items-center gap-2.5 px-4 py-2 rounded-xl text-left text-2xl sm:text-4xl font-extrabold tracking-tight bg-orange-500 hover:bg-orange-400 text-white shadow-lg shadow-orange-500/20 transition-colors cursor-pointer sm:mt-1"
          >
            <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
            <span>start</span>
          </button>
        </nav>

        {/* Bottom-Right Destroyed Places Record Panel (Me + All Players) */}
        <section className="flex-1 min-h-0 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                지금까지 파괴된 곳
              </h2>
              <div className="flex items-center rounded-lg bg-slate-200 dark:bg-[#14171f] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setRecordFilter('all')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                    recordFilter === 'all'
                      ? 'bg-white dark:bg-[#252b3b] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Globe className="w-3 h-3 text-sky-500" />
                  <span>전체 ({allCombinedRecords.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecordFilter('mine')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                    recordFilter === 'mine'
                      ? 'bg-white dark:bg-[#252b3b] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <UserIcon className="w-3 h-3 text-orange-500" />
                  <span>내 기록 ({allCombinedRecords.filter((r) => r.isMine).length})</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <span className="text-slate-500 dark:text-slate-400">내 계정:</span>
              <span
                className={`px-2.5 py-0.5 rounded-md border ${
                  isAuthenticated
                    ? 'bg-orange-500/15 border-orange-500/40 text-orange-700 dark:text-orange-300'
                    : 'bg-slate-200 border-slate-300 text-slate-700 dark:bg-[#1a1d24] dark:border-white/15 dark:text-slate-300'
                }`}
              >
                {displayLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 rounded-2xl bg-white border border-slate-200 dark:bg-[#16171a] dark:border-white/10 p-3.5 sm:p-4 overflow-y-auto custom-scrollbar shadow-inner">
            {visibleRecords.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {recordFilter === 'mine'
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
                  const ownerLabel = item.playerName || (item.isMine ? displayLabel : '플레이어');
                  return (
                    <button
                      key={item.recordId || `${item.cityId}-${idx}`}
                      type="button"
                      onClick={() => onStartGame(item)}
                      className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                        item.isMine
                          ? 'bg-orange-500/5 hover:bg-orange-500/10 border-orange-400/45 dark:bg-[#231d19] dark:hover:bg-[#2c231c] dark:border-orange-500/45'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 hover:border-sky-400/60 dark:bg-[#1f2127] dark:hover:bg-[#262a33] dark:border-white/10 dark:hover:border-sky-500/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {item.cityName}
                            {item.districtName ? ` · ${item.districtName}` : ''}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold truncate max-w-[120px] ${
                                item.isMine
                                  ? 'bg-orange-500/20 text-orange-700 dark:text-orange-300'
                                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {item.isMine ? `내 기록 · ${ownerLabel}` : ownerLabel}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {item.province}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-sm font-extrabold text-orange-600 dark:text-orange-400 shrink-0">
                          {item.destructionPercent.toFixed(1)}%
                        </span>
                      </div>

                      <div className="mt-2 h-1.5 w-full rounded-sm bg-slate-200 dark:bg-black/40 overflow-hidden">
                        <div
                          className={`h-full ${item.isMine ? 'bg-orange-500' : 'bg-sky-500'}`}
                          style={{ width: `${Math.min(100, Math.max(2, item.destructionPercent))}%` }}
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
          </div>
        </section>
      </div>
    </div>
  );
};
