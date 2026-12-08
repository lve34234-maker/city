import React from 'react';
import { Check, DoorOpen, Play, Send, UserCheck, Users, X } from 'lucide-react';
import { CoopInvite, CoopRoomState, OnlinePlayer } from '../types/multiplayer';

interface MultiplayerModalProps {
  isOpen: boolean;
  connected: boolean;
  selfId: string | null;
  playerName: string;
  players: OnlinePlayer[];
  incomingInvites: CoopInvite[];
  sentInviteToIds: string[];
  activeRoom: CoopRoomState | null;
  onSendInvite: (toId: string) => void;
  onRespondInvite: (inviteId: string, accept: boolean) => void;
  onLeaveRoom: () => void;
  onEnterCoopGame: () => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  isOpen,
  connected,
  selfId,
  playerName,
  players,
  incomingInvites,
  sentInviteToIds,
  activeRoom,
  onSendInvite,
  onRespondInvite,
  onLeaveRoom,
  onEnterCoopGame,
  onClose,
}) => {
  if (!isOpen) return null;

  const otherPlayers = players.filter((p) => p.id !== selfId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0f1420] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-sky-500" />
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">멀티플레이 (Multiplayer)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                플레이어 목록에서 같이하기 요청을 보내고 수락하면 같은 도시를 함께 파괴할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
          {/* Self & Server Connection Banner */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#141b2b] border border-slate-200 dark:border-white/10 px-4 py-2.5 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-sm ${
                  connected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span className="font-bold">내 닉네임: {playerName}</span>
            </div>
            <span className="text-slate-500 dark:text-slate-400 font-semibold">
              {connected ? `현재 접속자 ${players.length}명` : '서버 연결 중...'}
            </span>
          </div>

          {/* Active Co-op Room */}
          {activeRoom && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-400/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                    협동 파괴 세션 진행 중
                  </div>
                  <div className="text-sm font-extrabold mt-0.5">
                    대상 도시: {activeRoom.cityName}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onEnterCoopGame();
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>같이 파괴하기</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-700 dark:text-red-300 text-xs font-bold cursor-pointer"
                  >
                    <DoorOpen className="w-3.5 h-3.5" />
                    <span>나가기</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {activeRoom.members.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/80 dark:bg-black/30 border border-emerald-500/30 text-xs font-semibold"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{m.name}</span>
                    {m.id === activeRoom.hostId && (
                      <span className="text-[10px] text-orange-500 font-bold">방장</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Incoming Invites */}
          {incomingInvites.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-extrabold text-amber-600 dark:text-amber-300">
                받은 같이하기 요청 ({incomingInvites.length})
              </div>
              {incomingInvites.map((inv) => (
                <div
                  key={inv.inviteId}
                  className="rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-400/60 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">
                      {inv.fromName}님의 같이하기 요청
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      목표 도시: {inv.cityName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRespondInvite(inv.inviteId, true)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>수락</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondInvite(inv.inviteId, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/20 text-xs font-bold cursor-pointer"
                    >
                      거절
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Online Players List */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
              온라인 플레이어 목록 ({otherPlayers.length}명)
            </div>

            {otherPlayers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                현재 다른 접속 중인 플레이어가 없습니다. 새 브라우저 창/탭이나 공유 링크로 접속하면 목록에 즉시 표시됩니다.
              </div>
            ) : (
              <div className="space-y-2">
                {otherPlayers.map((p) => {
                  const alreadySent = sentInviteToIds.includes(p.id);
                  const sameRoom = Boolean(activeRoom && p.roomId === activeRoom.roomId);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl bg-slate-50 dark:bg-[#141b2b] border border-slate-200 dark:border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-sm bg-emerald-500 shrink-0" />
                          <span className="text-sm font-bold truncate">{p.name}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {p.isGuest ? '게스트' : '회원'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          현재 도시: {p.cityName}
                          {p.roomId ? ' · 협동 플레이 중' : ''}
                        </div>
                      </div>

                      {sameRoom ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold shrink-0">
                          같은 방
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={alreadySent}
                          onClick={() => onSendInvite(p.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                            alreadySent
                              ? 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400 cursor-default'
                              : 'bg-sky-600 hover:bg-sky-500 text-white'
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{alreadySent ? '요청 보냄' : '같이하기 요청'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
