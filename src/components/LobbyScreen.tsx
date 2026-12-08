import React, { useState } from 'react';
import {
  Check,
  Edit3,
  FileText,
  LogIn,
  LogOut,
  Play,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react';
import { DestroyedCityEntry } from '../types/city';
import { CoopRoomState } from '../types/multiplayer';

interface LobbyScreenProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  authError: string | null;
  playerName: string;
  destroyedCities: DestroyedCityEntry[];
  onlineCount: number;
  incomingInviteCount: number;
  activeRoom: CoopRoomState | null;
  currentCityName: string;
  onStartGame: (entry?: DestroyedCityEntry) => void;
  onOpenSettings: () => void;
  onOpenPatchNotes: () => void;
  onOpenMultiplayer: () => void;
  onLogin: () => void;
  onSignUp: () => void;
  onLogout: () => void;
  onUpdateNickname: (nickname: string) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  isAuthenticated,
  authLoading,
  authError,
  playerName,
  destroyedCities,
  onlineCount,
  incomingInviteCount,
  activeRoom,
  currentCityName,
  onStartGame,
  onOpenSettings,
  onOpenPatchNotes,
  onOpenMultiplayer,
  onLogin,
  onSignUp,
  onLogout,
  onUpdateNickname,
}) => {
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState(playerName);
  const [imgFailed, setImgFailed] = useState(false);

  const displayLabel = isAuthenticated ? playerName : '게스트';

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
          {authError && (
            <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-[11px] font-semibold text-red-600 dark:text-red-300 max-w-[200px] sm:max-w-xs truncate">
              {authError}
            </span>
          )}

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

      {/* Center Wide Panoramic 3D City Showcase Banner */}
      <div className="relative h-[43vh] sm:h-[46vh] w-full shrink-0 overflow-hidden bg-slate-200 dark:bg-[#0d1320] border-b border-slate-200 dark:border-white/10">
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
            {activeRoom && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold shadow">
                협동 방 연결됨 · {activeRoom.members.length}명 ({activeRoom.cityName})
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-black/70 border border-white/15 text-xs font-semibold text-slate-100">
              선택 도시: {currentCityName}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Split Area matching Wireframe */}
      <div className="flex-1 min-h-0 px-4 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row gap-5 sm:gap-6 bg-slate-50 dark:bg-[#050608]">
        {/* Bottom-Left Navigation Stack: Settings / Multiplayer / start */}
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
            onClick={onOpenMultiplayer}
            className="group flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-left text-xl sm:text-2xl font-bold text-slate-800 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400 hover:bg-slate-200/70 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            <Users className="w-5 h-5 text-slate-500 group-hover:text-sky-500 transition-colors" />
            <span>Multiplayer</span>
            {incomingInviteCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-md bg-red-500 text-white text-[11px] font-bold">
                요청 {incomingInviteCount}
              </span>
            ) : (
              onlineCount > 1 && (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  {onlineCount}명
                </span>
              )
            )}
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

        {/* Bottom-Right Destroyed Places Record Panel */}
        <section className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2 px-1">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              지금까지 파괴된 곳
            </h2>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <span className="text-slate-500 dark:text-slate-400">기록 소유자:</span>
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
            {destroyedCities.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  아직 파괴 기록이 없습니다 ({displayLabel})
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  좌측 <span className="font-bold text-orange-500">start</span> 버튼을 눌러 도시를 파괴하면 이곳에 누적 기록이 저장됩니다.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {destroyedCities.map((item) => (
                  <button
                    key={item.cityId}
                    type="button"
                    onClick={() => onStartGame(item)}
                    className="text-left rounded-xl p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-orange-400/60 dark:bg-[#1f2127] dark:hover:bg-[#262a33] dark:border-white/10 dark:hover:border-orange-500/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {item.cityName}
                          {item.districtName ? ` · ${item.districtName}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.province} · 기록자 {displayLabel}
                        </div>
                      </div>
                      <span className="font-mono-tabular text-sm font-extrabold text-orange-600 dark:text-orange-400 shrink-0">
                        {item.destructionPercent.toFixed(1)}%
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full rounded-sm bg-slate-200 dark:bg-black/40 overflow-hidden">
                      <div
                        className="h-full bg-orange-500"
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
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
