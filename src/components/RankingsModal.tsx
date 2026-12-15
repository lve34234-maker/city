import React, { useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Crosshair,
  Flame,
  LogIn,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { PlayerCareerStats, PlayerRankingEntry } from '../types/city';
import {
  RANK_TIERS,
  calculateRankScore,
  formatPlayTime,
  getRankTierInfo,
} from '../utils/ranking';

export type RankSortKey =
  | 'rankScore'
  | 'totalShotsFired'
  | 'totalCompletedCities'
  | 'totalDestroyedBuildings'
  | 'totalPlayTimeSec';

interface RankingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  rankings: PlayerRankingEntry[];
  loading: boolean;
  myStats: PlayerCareerStats;
  myName: string;
  myUid: string | null;
  isAuthenticated: boolean;
  onRefresh: () => void;
  onLogin?: () => void;
}

const SORT_TABS: Array<{ id: RankSortKey; label: string }> = [
  { id: 'rankScore', label: '종합 점수' },
  { id: 'totalShotsFired', label: '타격 횟수' },
  { id: 'totalCompletedCities', label: '완파 수' },
  { id: 'totalDestroyedBuildings', label: '파괴 건물' },
  { id: 'totalPlayTimeSec', label: '플레이타임' },
];

export const RankingsModal: React.FC<RankingsModalProps> = ({
  isOpen,
  onClose,
  rankings,
  loading,
  myStats,
  myName,
  myUid,
  isAuthenticated,
  onRefresh,
  onLogin,
}) => {
  const [sortBy, setSortBy] = useState<RankSortKey>('rankScore');
  const [queryText, setQueryText] = useState('');

  const myScore = useMemo(() => calculateRankScore(myStats), [myStats]);
  const myTier = useMemo(() => getRankTierInfo(myScore), [myScore]);

  const sortedByScore = useMemo(() => {
    return [...rankings].sort((a, b) => b.rankScore - a.rankScore);
  }, [rankings]);

  const myOverallRank = useMemo(() => {
    const key = myUid || 'local_guest';
    const idx = sortedByScore.findIndex((r) => r.uid === key || r.isMine);
    return idx >= 0 ? idx + 1 : null;
  }, [sortedByScore, myUid]);

  const visibleRows = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const sorted = [...rankings].sort((a, b) => {
      const diff = (b[sortBy] || 0) - (a[sortBy] || 0);
      if (diff !== 0) return diff;
      return b.rankScore - a.rankScore;
    });
    if (!q) return sorted;
    return sorted.filter((r) => r.playerName.toLowerCase().includes(q));
  }, [rankings, sortBy, queryText]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[#090d16] border border-white/12 text-slate-100 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 bg-[#0d1322] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                전체 플레이어 랭킹 & 전투 통계
              </h2>
              <p className="text-[11px] text-slate-400">
                타격 횟수 · 1인칭 타격 · 완파 수 · 파괴 건물 · 플레이타임 종합 산정
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-bold text-slate-200 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
              aria-label="랭킹 창 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">
          {/* My Career Rank Card */}
          <div className="rounded-2xl bg-[#0e1526] border border-white/10 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center font-mono-tabular text-xs font-extrabold border shrink-0"
                  style={{
                    borderColor: `${myTier.colorHex}66`,
                    backgroundColor: `${myTier.colorHex}18`,
                    color: myTier.colorHex,
                  }}
                >
                  {myTier.shortCode}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm sm:text-base font-extrabold text-white truncate">
                      {myName}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className={`text-xs sm:text-sm font-extrabold ${myTier.textClass}`}>
                      {myTier.label}
                    </span>
                    {myOverallRank && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono-tabular text-xs font-bold text-amber-300">
                          전체 #{myOverallRank}위
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    종합 점수 {myScore.toLocaleString('ko-KR')} pts
                    {myTier.nextMinScore !== null
                      ? ` · 다음 계급까지 ${(myTier.nextMinScore - myScore).toLocaleString('ko-KR')} pts`
                      : ' · 최고 계급 달성'}
                  </div>
                </div>
              </div>

              {!isAuthenticated && onLogin && (
                <button
                  type="button"
                  onClick={onLogin}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-extrabold text-white cursor-pointer shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Google 로그인으로 랭킹 영구 등록</span>
                </button>
              )}
            </div>

            {/* Tier Progress Bar */}
            <div className="space-y-1">
              <div className="h-2 w-full rounded-sm bg-black/50 overflow-hidden border border-white/5">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${Math.max(2, myTier.progressPercent)}%`,
                    backgroundColor: myTier.colorHex,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono-tabular">
                {RANK_TIERS.map((t) => (
                  <span
                    key={t.id}
                    className={
                      t.id === myTier.id
                        ? 'text-white font-extrabold'
                        : myScore >= t.minScore
                          ? 'text-slate-300'
                          : 'text-slate-600'
                    }
                  >
                    {t.label.split(' ')[0]}
                  </span>
                ))}
              </div>
            </div>

            {/* 6 Career Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Crosshair className="w-3 h-3 text-orange-400" />
                  <span>총 타격 횟수</span>
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-white mt-0.5">
                  {myStats.totalShotsFired.toLocaleString('ko-KR')}회
                </div>
              </div>
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-red-400" />
                  <span>1인칭 타격</span>
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-white mt-0.5">
                  {myStats.totalFpsHits.toLocaleString('ko-KR')}회
                </div>
              </div>
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Award className="w-3 h-3 text-amber-400" />
                  <span>도시 완파 수</span>
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-amber-300 mt-0.5">
                  {myStats.totalCompletedCities.toLocaleString('ko-KR')}개
                </div>
              </div>
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">총 파괴 건물</div>
                <div className="font-mono-tabular text-sm font-extrabold text-white mt-0.5">
                  {myStats.totalDestroyedBuildings.toLocaleString('ko-KR')}동
                </div>
              </div>
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400">최고 파괴율</div>
                <div className="font-mono-tabular text-sm font-extrabold text-orange-400 mt-0.5">
                  {myStats.maxDestructionPercent.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl bg-[#090f1d] border border-white/8 px-3 py-2">
                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-sky-400" />
                  <span>총 플레이타임</span>
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-sky-300 mt-0.5">
                  {formatPlayTime(myStats.totalPlayTimeSec)}
                </div>
              </div>
            </div>
          </div>

          {/* Filter / Sort Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#0e1526] border border-white/10 p-1 text-xs font-bold">
              {SORT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortBy(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                    sortBy === tab.id
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="플레이어 닉네임 검색"
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#0e1526] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Leaderboard Table */}
          <div className="rounded-2xl bg-[#0e1526] border border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#131c31] text-slate-300 border-b border-white/10 text-[11px]">
                    <th className="px-3.5 py-2.5 font-bold w-12">순위</th>
                    <th className="px-3.5 py-2.5 font-bold">플레이어 · 계급</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">종합 점수</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">타격 횟수</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">완파 수</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">파괴 건물</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">최고 파괴율</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">플레이타임</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {loading && visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        전체 랭킹 데이터를 불러오는 중입니다...
                      </td>
                    </tr>
                  ) : visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        조건에 맞는 랭킹 기록이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row, idx) => {
                      const tier = getRankTierInfo(row.rankScore);
                      const rankNum = idx + 1;
                      return (
                        <tr
                          key={row.uid}
                          className={
                            row.isMine
                              ? 'bg-orange-500/12 hover:bg-orange-500/18'
                              : 'hover:bg-white/[0.03]'
                          }
                        >
                          <td className="px-3.5 py-2.5 font-mono-tabular font-extrabold">
                            <span
                              className={
                                rankNum === 1
                                  ? 'text-amber-300'
                                  : rankNum === 2
                                    ? 'text-slate-200'
                                    : rankNum === 3
                                      ? 'text-amber-600'
                                      : 'text-slate-400'
                              }
                            >
                              #{rankNum}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-extrabold text-white truncate max-w-[160px]">
                                {row.playerName}
                              </span>
                              {row.isMine && (
                                <span className="text-[10px] font-extrabold text-orange-400">
                                  (나)
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] mt-0.5 flex items-center gap-1.5">
                              <span className={`font-bold ${tier.textClass}`}>{tier.label}</span>
                              <span className="text-slate-600">·</span>
                              <span className="font-mono-tabular text-slate-400">
                                {tier.shortCode}
                              </span>
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular font-extrabold text-amber-300">
                            {row.rankScore.toLocaleString('ko-KR')}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular text-slate-200">
                            <div>{row.totalShotsFired.toLocaleString('ko-KR')}회</div>
                            {row.totalFpsHits > 0 && (
                              <div className="text-[10px] text-slate-400">
                                FPS {row.totalFpsHits.toLocaleString('ko-KR')}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular font-bold text-emerald-300">
                            {row.totalCompletedCities.toLocaleString('ko-KR')}개
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular text-slate-200">
                            {row.totalDestroyedBuildings.toLocaleString('ko-KR')}동
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular text-orange-400 font-bold">
                            {row.maxDestructionPercent.toFixed(1)}%
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono-tabular text-sky-300">
                            {formatPlayTime(row.totalPlayTimeSec)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
