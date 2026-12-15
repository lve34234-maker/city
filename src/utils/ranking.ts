import { DestroyedCityEntry, PlayerCareerStats, PlayerRankingEntry } from '../types/city';

export interface RankTierInfo {
  id: string;
  label: string;
  shortCode: string;
  colorHex: string;
  textClass: string;
  minScore: number;
  nextMinScore: number | null;
  progressPercent: number;
}

export const RANK_TIERS: Array<{
  id: string;
  label: string;
  shortCode: string;
  colorHex: string;
  textClass: string;
  minScore: number;
}> = [
  {
    id: 'recruit',
    label: '훈련병',
    shortCode: 'R-I',
    colorHex: '#94a3b8',
    textClass: 'text-slate-400',
    minScore: 0,
  },
  {
    id: 'bronze',
    label: '브론즈 파수꾼',
    shortCode: 'R-II',
    colorHex: '#cd7f32',
    textClass: 'text-amber-500',
    minScore: 1_000,
  },
  {
    id: 'silver',
    label: '실버 포격수',
    shortCode: 'R-III',
    colorHex: '#cbd5e1',
    textClass: 'text-slate-200',
    minScore: 5_000,
  },
  {
    id: 'gold',
    label: '골드 파괴자',
    shortCode: 'R-IV',
    colorHex: '#facc15',
    textClass: 'text-yellow-400',
    minScore: 15_000,
  },
  {
    id: 'platinum',
    label: '플래티넘 지휘관',
    shortCode: 'R-V',
    colorHex: '#2dd4bf',
    textClass: 'text-teal-300',
    minScore: 40_000,
  },
  {
    id: 'diamond',
    label: '다이아 대원수',
    shortCode: 'R-VI',
    colorHex: '#38bdf8',
    textClass: 'text-sky-300',
    minScore: 100_000,
  },
  {
    id: 'master',
    label: '마스터 재앙신',
    shortCode: 'R-VII',
    colorHex: '#f97316',
    textClass: 'text-orange-400',
    minScore: 250_000,
  },
  {
    id: 'legend',
    label: '레전드 초토화',
    shortCode: 'R-MAX',
    colorHex: '#ef4444',
    textClass: 'text-red-400',
    minScore: 600_000,
  },
];

export const EMPTY_CAREER_STATS: PlayerCareerStats = {
  totalShotsFired: 0,
  totalFpsHits: 0,
  totalCompletedCities: 0,
  totalDestroyedBuildings: 0,
  maxDestructionPercent: 0,
  totalPlayTimeSec: 0,
};

export function sanitizeCareerStats(raw: Partial<PlayerCareerStats> | null | undefined): PlayerCareerStats {
  const clampInt = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
  const pct =
    typeof raw?.maxDestructionPercent === 'number' && Number.isFinite(raw.maxDestructionPercent)
      ? Math.max(0, Math.min(100, Number(raw.maxDestructionPercent.toFixed(1))))
      : 0;
  return {
    totalShotsFired: clampInt(raw?.totalShotsFired, 100_000_000),
    totalFpsHits: clampInt(raw?.totalFpsHits, 100_000_000),
    totalCompletedCities: clampInt(raw?.totalCompletedCities, 1_000_000),
    totalDestroyedBuildings: clampInt(raw?.totalDestroyedBuildings, 100_000_000),
    maxDestructionPercent: pct,
    totalPlayTimeSec: clampInt(raw?.totalPlayTimeSec, 100_000_000),
  };
}

export function calculateRankScore(stats: PlayerCareerStats): number {
  const s = sanitizeCareerStats(stats);
  const raw =
    s.totalCompletedCities * 5000 +
    s.totalDestroyedBuildings * 12 +
    s.totalShotsFired * 8 +
    s.totalFpsHits * 15 +
    Math.floor(s.totalPlayTimeSec / 10) * 3 +
    Math.round(s.maxDestructionPercent * 10);
  return Math.max(0, Math.min(2_000_000_000, Math.round(raw)));
}

export function getRankTierInfo(score: number): RankTierInfo {
  const safeScore = Math.max(0, Math.round(score || 0));
  let idx = 0;
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safeScore >= RANK_TIERS[i].minScore) {
      idx = i;
      break;
    }
  }
  const current = RANK_TIERS[idx];
  const next = RANK_TIERS[idx + 1] || null;
  const progressPercent = next
    ? Math.max(
        0,
        Math.min(
          100,
          ((safeScore - current.minScore) / Math.max(1, next.minScore - current.minScore)) * 100
        )
      )
    : 100;

  return {
    ...current,
    nextMinScore: next ? next.minScore : null,
    progressPercent,
  };
}

export function formatPlayTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) return `${hours}시간 ${mins}분`;
  if (mins > 0) return `${mins}분 ${remSec}초`;
  return `${remSec}초`;
}

export function mergeCareerStats(
  a: Partial<PlayerCareerStats>,
  b: Partial<PlayerCareerStats>
): PlayerCareerStats {
  const sa = sanitizeCareerStats(a);
  const sb = sanitizeCareerStats(b);
  return {
    totalShotsFired: Math.max(sa.totalShotsFired, sb.totalShotsFired),
    totalFpsHits: Math.max(sa.totalFpsHits, sb.totalFpsHits),
    totalCompletedCities: Math.max(sa.totalCompletedCities, sb.totalCompletedCities),
    totalDestroyedBuildings: Math.max(sa.totalDestroyedBuildings, sb.totalDestroyedBuildings),
    maxDestructionPercent: Math.max(sa.maxDestructionPercent, sb.maxDestructionPercent),
    totalPlayTimeSec: Math.max(sa.totalPlayTimeSec, sb.totalPlayTimeSec),
  };
}

export function buildLeaderboardEntries(params: {
  remoteRankings: PlayerRankingEntry[];
  publicRecords: DestroyedCityEntry[];
  currentUid?: string | null;
  currentPlayerName: string;
  currentCareerStats: PlayerCareerStats;
}): PlayerRankingEntry[] {
  const byUid = new Map<string, PlayerRankingEntry>();

  for (const r of params.remoteRankings) {
    byUid.set(r.uid, {
      ...r,
      isMine: Boolean(params.currentUid && r.uid === params.currentUid),
    });
  }

  // Aggregate public destruction history for any players not yet in /playerRankings
  const fallbackAgg = new Map<
    string,
    {
      playerName: string;
      totalShotsFired: number;
      totalCompletedCities: number;
      totalDestroyedBuildings: number;
      maxDestructionPercent: number;
      updatedAtMs: number;
    }
  >();

  for (const rec of params.publicRecords) {
    if (!rec.ownerId) continue;
    const prev = fallbackAgg.get(rec.ownerId);
    const isComplete =
      rec.destructionPercent >= 99.5 ||
      (rec.totalBuildings > 0 && rec.destroyedBuildings >= rec.totalBuildings);
    if (!prev) {
      fallbackAgg.set(rec.ownerId, {
        playerName: rec.playerName || '플레이어',
        totalShotsFired: Math.max(0, Math.round(rec.shotsFired || 0)),
        totalCompletedCities: isComplete ? 1 : 0,
        totalDestroyedBuildings: Math.max(0, Math.round(rec.destroyedBuildings || 0)),
        maxDestructionPercent: Math.max(0, Math.min(100, Number(rec.destructionPercent || 0))),
        updatedAtMs: rec.updatedAtMs || 0,
      });
    } else {
      prev.playerName = rec.playerName || prev.playerName;
      prev.totalShotsFired += Math.max(0, Math.round(rec.shotsFired || 0));
      prev.totalCompletedCities += isComplete ? 1 : 0;
      prev.totalDestroyedBuildings += Math.max(0, Math.round(rec.destroyedBuildings || 0));
      prev.maxDestructionPercent = Math.max(
        prev.maxDestructionPercent,
        Number(rec.destructionPercent || 0)
      );
      prev.updatedAtMs = Math.max(prev.updatedAtMs, rec.updatedAtMs || 0);
    }
  }

  for (const [uid, agg] of fallbackAgg.entries()) {
    const existing = byUid.get(uid);
    if (existing) {
      const mergedStats = mergeCareerStats(existing, {
        totalShotsFired: agg.totalShotsFired,
        totalCompletedCities: agg.totalCompletedCities,
        totalDestroyedBuildings: agg.totalDestroyedBuildings,
        maxDestructionPercent: agg.maxDestructionPercent,
      });
      byUid.set(uid, {
        ...existing,
        ...mergedStats,
        rankScore: calculateRankScore(mergedStats),
      });
    } else {
      const stats: PlayerCareerStats = {
        totalShotsFired: agg.totalShotsFired,
        totalFpsHits: 0,
        totalCompletedCities: agg.totalCompletedCities,
        totalDestroyedBuildings: agg.totalDestroyedBuildings,
        maxDestructionPercent: Number(agg.maxDestructionPercent.toFixed(1)),
        totalPlayTimeSec: 0,
      };
      byUid.set(uid, {
        uid,
        playerName: agg.playerName,
        ...stats,
        rankScore: calculateRankScore(stats),
        updatedAtMs: agg.updatedAtMs,
        isMine: Boolean(params.currentUid && uid === params.currentUid),
        isFallback: true,
      });
    }
  }

  // Ensure current player (authenticated or guest) is reflected immediately with live stats
  const myKey = params.currentUid || 'local_guest';
  const existingMine = byUid.get(myKey);
  const liveMerged = existingMine
    ? mergeCareerStats(existingMine, params.currentCareerStats)
    : sanitizeCareerStats(params.currentCareerStats);
  byUid.set(myKey, {
    uid: myKey,
    playerName: params.currentPlayerName || '게스트',
    ...liveMerged,
    rankScore: calculateRankScore(liveMerged),
    updatedAtMs: Math.max(existingMine?.updatedAtMs || 0, Date.now()),
    isMine: true,
  });

  return Array.from(byUid.values()).sort((a, b) => b.rankScore - a.rankScore);
}
