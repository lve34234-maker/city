import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Globe,
  History,
  LogOut,
  Megaphone,
  MessageSquare,
  Power,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
  Users,
  Wifi,
  Wrench,
} from 'lucide-react';
import { DestroyedCityEntry } from '../types/city';
import {
  AdminOverviewData,
  BanType,
  NoticeSeverity,
  UserHistoryEntry,
  createAdminAnnouncement,
  createAdminBan,
  deleteAdminAnnouncement,
  deleteAdminBanRecord,
  fetchAdminOverview,
  kickLiveSession,
  moderatePublicRecordVisibility,
  revokeAdminBan,
  sendDirectSessionNotice,
  updateAdminAnnouncement,
  updateMaintenanceMode,
} from '../services/adminApi';
import { FirestoreAdminUserSummary, loadAllUsersForAdmin } from '../services/userRecords';

interface AdminDashboardProps {
  adminToken: string;
  currentIp: string;
  publicRecords: DestroyedCityEntry[];
  canDeleteFirestorePublicRecords: boolean;
  onDeleteFirestoreRecord?: (recordId: string) => Promise<void>;
  onHiddenRecordsUpdated?: (hiddenIds: string[]) => void;
  onAdminActionSynced?: () => void;
  onAuthExpired?: () => void;
  onRefreshPublicRecords?: () => void;
  onExitToLobby: () => void;
  onLogoutAdmin: () => void;
}

type AdminTab = 'live' | 'history' | 'bans' | 'announcements' | 'system';

function formatDateTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '-';
  return new Date(ms).toLocaleString('ko-KR', {
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRemaining(targetMs: number | null | undefined, nowMs: number): string {
  if (!targetMs) return '영구';
  const diff = targetMs - nowMs;
  if (diff <= 0) return '만료됨';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}일 ${hours}시간`;
  if (hours > 0) return `${hours}시간 ${mins}분`;
  if (mins > 0) return `${mins}분 ${secs}초`;
  return `${secs}초`;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminToken,
  currentIp,
  publicRecords,
  canDeleteFirestorePublicRecords,
  onDeleteFirestoreRecord,
  onHiddenRecordsUpdated,
  onAdminActionSynced,
  onAuthExpired,
  onRefreshPublicRecords,
  onExitToLobby,
  onLogoutAdmin,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('live');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [firestoreUsers, setFirestoreUsers] = useState<FirestoreAdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'online' | 'auth' | 'guest' | 'banned'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Stable refs so callback prop identity changes NEVER cause infinite re-fetch loops
  const onHiddenRecordsUpdatedRef = useRef(onHiddenRecordsUpdated);
  onHiddenRecordsUpdatedRef.current = onHiddenRecordsUpdated;
  const onAdminActionSyncedRef = useRef(onAdminActionSynced);
  onAdminActionSyncedRef.current = onAdminActionSynced;
  const onAuthExpiredRef = useRef(onAuthExpired);
  onAuthExpiredRef.current = onAuthExpired;
  const maintInitRef = useRef(false);
  const lastHiddenJsonRef = useRef('[]');

  // Ban form state
  const [banType, setBanType] = useState<BanType>('temp');
  const [banTargetIp, setBanTargetIp] = useState('');
  const [banTargetUid, setBanTargetUid] = useState('');
  const [banTargetName, setBanTargetName] = useState('');
  const [banReason, setBanReason] = useState('운영 정책 위반');
  const [tempDurationMode, setTempDurationMode] = useState<'duration' | 'until'>('duration');
  const [tempDays, setTempDays] = useState('0');
  const [tempHours, setTempHours] = useState('1');
  const [tempMins, setTempMins] = useState('0');
  const [tempUntilLocal, setTempUntilLocal] = useState(() =>
    toDatetimeLocalValue(Date.now() + 60 * 60 * 1000)
  );
  const [banSubmitting, setBanSubmitting] = useState(false);

  // Direct notice modal state
  const [directTarget, setDirectTarget] = useState<{
    sessionId?: string | null;
    uid?: string | null;
    ip?: string | null;
    name: string;
  } | null>(null);
  const [directText, setDirectText] = useState('');

  // Announcement form state ("몇시에 전체공지")
  const [annTitle, setAnnTitle] = useState('운영자 전체 공지');
  const [annMessage, setAnnMessage] = useState('');
  const [annSeverity, setAnnSeverity] = useState<NoticeSeverity>('info');
  const [annMode, setAnnMode] = useState<'now' | 'scheduled'>('now');
  const [annScheduledLocal, setAnnScheduledLocal] = useState(() =>
    toDatetimeLocalValue(Date.now() + 10 * 60 * 1000)
  );
  const [annDurationMins, setAnnDurationMins] = useState<number>(60);
  const [annSubmitting, setAnnSubmitting] = useState(false);

  // Maintenance state
  const [maintDraftMsg, setMaintDraftMsg] = useState(
    '현재 시스템 점검 및 업데이트가 진행 중입니다. 잠시 후 다시 접속해 주세요.'
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await fetchAdminOverview(adminToken);
        setOverview(data);
        setError(null);
        if (!maintInitRef.current && data.maintenance?.message) {
          setMaintDraftMsg(data.maintenance.message);
          maintInitRef.current = true;
        }
        const nextHidden = data.hiddenRecordIds || [];
        const nextJson = JSON.stringify(nextHidden);
        if (nextJson !== lastHiddenJsonRef.current) {
          lastHiddenJsonRef.current = nextJson;
          onHiddenRecordsUpdatedRef.current?.(nextHidden);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '관리자 데이터를 불러오지 못했습니다.';
        if (msg.includes('401') || msg.includes('만료') || msg.includes('유효하지 않습니다')) {
          onAuthExpiredRef.current?.();
          return;
        }
        setError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [adminToken]
  );

  useEffect(() => {
    if (!canDeleteFirestorePublicRecords) return;
    void loadAllUsersForAdmin().then(setFirestoreUsers);
  }, [canDeleteFirestorePublicRecords]);

  useEffect(() => {
    void loadOverview(false);
    const refreshId = window.setInterval(() => {
      void loadOverview(true);
    }, 4500);
    const tickId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(refreshId);
      window.clearInterval(tickId);
    };
  }, [loadOverview]);

  const handleCopyText = (val: string) => {
    if (!val) return;
    void navigator.clipboard?.writeText(val);
    showToast(`복사됨: ${val}`);
  };

  const prefillBanTarget = (opts: {
    type: BanType;
    ip?: string | null;
    uid?: string | null;
    name?: string | null;
  }) => {
    setBanType(opts.type);
    const safeIp =
      opts.ip && opts.ip !== 'unknown' && opts.ip !== 'local-client' ? opts.ip : '';
    setBanTargetIp(safeIp);
    setBanTargetUid(opts.uid || '');
    setBanTargetName(opts.name || '');
    setTempUntilLocal(toDatetimeLocalValue(Date.now() + 60 * 60 * 1000));
    setActiveTab('bans');
  };

  const totalTempMinutes = useMemo(() => {
    const d = Math.max(0, Number(tempDays) || 0);
    const h = Math.max(0, Number(tempHours) || 0);
    const m = Math.max(0, Number(tempMins) || 0);
    return d * 1440 + h * 60 + m;
  }, [tempDays, tempHours, tempMins]);

  const handleCreateBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (banSubmitting) return;

    let durationMinutes: number | undefined;
    let expiresAtMs: number | undefined;
    if (banType === 'temp') {
      if (tempDurationMode === 'until') {
        const parsed = new Date(tempUntilLocal).getTime();
        if (!Number.isFinite(parsed) || parsed <= Date.now() + 30_000) {
          setError('임시 밴 종료 일시는 현재 시각보다 이후로 설정해 주세요.');
          return;
        }
        expiresAtMs = parsed;
      } else {
        if (totalTempMinutes < 1) {
          setError('임시 밴 시간은 최소 1분 이상으로 설정해 주세요.');
          return;
        }
        durationMinutes = totalTempMinutes;
      }
    }

    setBanSubmitting(true);
    try {
      await createAdminBan(adminToken, {
        type: banType,
        targetIp: banTargetIp.trim() || null,
        targetUid: banTargetUid.trim() || null,
        targetName: banTargetName.trim() || null,
        reason: banReason.trim() || '운영 정책 위반',
        durationMinutes,
        expiresAtMs,
      });
      showToast(
        banType === 'ip'
          ? `IP 차단 완료 (${banTargetIp})`
          : banType === 'account'
            ? `계정 영구 차단 완료 (${banTargetName || banTargetUid})`
            : tempDurationMode === 'until'
              ? `임시 차단 완료 (${formatDateTime(expiresAtMs)}까지)`
              : `임시 차단 완료 (${totalTempMinutes}분)`
      );
      setBanTargetIp('');
      setBanTargetUid('');
      setBanTargetName('');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '차단 등록에 실패했습니다.');
    } finally {
      setBanSubmitting(false);
    }
  };

  const handleQuickBan = async (opts: {
    type: BanType;
    ip?: string | null;
    uid?: string | null;
    name?: string | null;
    durationMinutes?: number;
  }) => {
    try {
      await createAdminBan(adminToken, {
        type: opts.type,
        targetIp: opts.ip || null,
        targetUid: opts.uid || null,
        targetName: opts.name || null,
        reason:
          opts.type === 'ip'
            ? '관리자 즉시 IP 차단'
            : opts.type === 'account'
              ? '관리자 계정 영구 차단'
              : `관리자 ${opts.durationMinutes || 60}분 임시 차단`,
        durationMinutes: opts.durationMinutes,
      });
      showToast(`${opts.name || opts.ip || opts.uid} 제재 적용 완료`);
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '제재 적용 실패');
    }
  };

  const handleUnban = async (banId: string) => {
    try {
      await revokeAdminBan(adminToken, banId);
      showToast('차단이 해제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '차단 해제 실패');
    }
  };

  const handleDeleteBan = async (banId: string) => {
    try {
      await deleteAdminBanRecord(adminToken, banId);
      showToast('차단 기록이 삭제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '차단 기록 삭제 실패');
    }
  };

  const handleKickSession = async (sessionId: string, name: string) => {
    try {
      await kickLiveSession(adminToken, sessionId, '관리자에 의해 실시간 접속이 강제 종료되었습니다.');
      showToast(`${name} 세션을 강제 퇴장시켰습니다.`);
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '강제 퇴장 실패');
    }
  };

  const handleSendDirectNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directTarget || !directText.trim()) return;
    try {
      await sendDirectSessionNotice(adminToken, {
        targetSessionId: directTarget.sessionId || null,
        targetUid: directTarget.uid || null,
        targetIp: directTarget.ip || null,
        message: directText.trim(),
      });
      showToast(`${directTarget.name}에게 개별 알림을 보냈습니다.`);
      setDirectTarget(null);
      setDirectText('');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '알림 전송 실패');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (annSubmitting || !annMessage.trim()) return;

    let scheduledAtMs = Date.now();
    if (annMode === 'scheduled') {
      const parsed = new Date(annScheduledLocal).getTime();
      if (!Number.isFinite(parsed)) {
        setError('올바른 예약 날짜와 시간을 선택해 주세요.');
        return;
      }
      scheduledAtMs = parsed;
    }

    setAnnSubmitting(true);
    try {
      await createAdminAnnouncement(adminToken, {
        title: annTitle.trim() || '전체 공지',
        message: annMessage.trim(),
        severity: annSeverity,
        scheduledAtMs,
        durationMinutes: annDurationMins > 0 ? annDurationMins : undefined,
      });
      setAnnMessage('');
      showToast(
        annMode === 'scheduled' && scheduledAtMs > Date.now() + 5000
          ? `${formatDateTime(scheduledAtMs)} 예약 공지가 등록되었습니다.`
          : '전체 공지가 즉시 발송되었습니다.'
      );
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '공지 등록 실패');
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleToggleMaintenance = async () => {
    if (!overview) return;
    const nextEnabled = !overview.maintenance.enabled;
    try {
      await updateMaintenanceMode(adminToken, {
        enabled: nextEnabled,
        message: maintDraftMsg.trim() || overview.maintenance.message,
      });
      showToast(nextEnabled ? '점검 모드가 활성화되었습니다.' : '점검 모드가 해제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '점검 모드 변경 실패');
    }
  };

  const mergedUserHistory = useMemo(() => {
    const base: UserHistoryEntry[] = [...(overview?.userHistory || [])];
    const seenUids = new Set(base.map((u) => u.uid).filter(Boolean));
    for (const fu of firestoreUsers) {
      if (seenUids.has(fu.uid)) continue;
      seenUids.add(fu.uid);
      const matchingBan =
        (overview?.bans || []).find(
          (b) =>
            b.active &&
            (!b.expiresAtMs || b.expiresAtMs > nowMs) &&
            ((b.targetUid && b.targetUid === fu.uid) ||
              (b.targetIp && fu.lastIp !== 'unknown' && b.targetIp === fu.lastIp))
        ) || null;
      base.push({
        accountKey: `uid_${fu.uid}`,
        uid: fu.uid,
        playerName: fu.nickname,
        email: null,
        isAuthenticated: true,
        lastIp: fu.lastIp,
        ipHistory: fu.lastIp !== 'unknown' ? [fu.lastIp] : [],
        loginCount: fu.loginCount,
        firstLoginAtMs: fu.createdAtMs || fu.lastLoginAtMs,
        lastLoginAtMs: fu.lastLoginAtMs,
        lastSeenAtMs: fu.lastLoginAtMs,
        lastCity: '-',
        lastPlayMode: 'destruction',
        isOnlineNow: false,
        activeBan: matchingBan
          ? {
              id: matchingBan.id,
              type: matchingBan.type,
              reason: matchingBan.reason,
              expiresAtMs: matchingBan.expiresAtMs,
            }
          : null,
      });
    }
    return base.sort((a, b) => (b.lastSeenAtMs || 0) - (a.lastSeenAtMs || 0));
  }, [overview?.userHistory, overview?.bans, firestoreUsers, nowMs]);

  const q = searchTerm.trim().toLowerCase();

  const filteredLiveSessions = useMemo(() => {
    const list = overview?.liveSessions || [];
    if (!q) return list;
    return list.filter((s) =>
      `${s.playerName} ${s.email || ''} ${s.uid || ''} ${s.ip} ${s.currentCity}`.toLowerCase().includes(q)
    );
  }, [overview?.liveSessions, q]);

  const filteredUserHistory = useMemo(() => {
    return mergedUserHistory.filter((u) => {
      if (historyFilter === 'online' && !u.isOnlineNow) return false;
      if (historyFilter === 'auth' && !u.isAuthenticated) return false;
      if (historyFilter === 'guest' && u.isAuthenticated) return false;
      if (historyFilter === 'banned' && !u.activeBan) return false;
      if (!q) return true;
      return `${u.playerName} ${u.email || ''} ${u.uid || ''} ${u.lastIp} ${u.ipHistory.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [mergedUserHistory, historyFilter, q]);

  const activeBansCount = useMemo(
    () => (overview?.bans || []).filter((b) => b.active).length,
    [overview?.bans]
  );

  const scheduledOrActiveAnnCount = useMemo(
    () =>
      (overview?.announcements || []).filter(
        (a) => a.active && (!a.expiresAtMs || a.expiresAtMs > nowMs)
      ).length,
    [overview?.announcements, nowMs]
  );

  const hiddenRecordSet = useMemo(
    () => new Set(overview?.hiddenRecordIds || []),
    [overview?.hiddenRecordIds]
  );

  const scheduledTimePreview = useMemo(() => {
    if (annMode !== 'scheduled') return '';
    const ms = new Date(annScheduledLocal).getTime();
    if (!Number.isFinite(ms)) return '올바른 일시를 선택하세요.';
    if (ms <= nowMs) return '지정 시각이 현재와 같거나 이전이므로 등록 즉시 발송됩니다.';
    return `예약 발송까지 약 ${formatRemaining(ms, nowMs)} 남음`;
  }, [annMode, annScheduledLocal, nowMs]);

  return (
    <div className="fixed inset-0 z-50 bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Admin Header */}
      <header className="shrink-0 px-4 sm:px-6 py-3 bg-[#090f1d] border-b border-red-500/25 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-orange-500 flex items-center justify-center shadow-lg">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                관리자 통합 통제 센터
              </h1>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                LIVE · {currentIp}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              실시간 접속자 IP 모니터링 · 누적 로그인 기록 · IP/계정/임시 밴 · 예약 전체공지 · 시스템 제어
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadOverview(false);
              if (canDeleteFirestorePublicRecords) {
                void loadAllUsersForAdmin().then(setFirestoreUsers);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>
          <button
            type="button"
            onClick={onExitToLobby}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-xs font-bold text-sky-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>로비로 이동</span>
          </button>
          <button
            type="button"
            onClick={onLogoutAdmin}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-500/45 text-xs font-bold text-red-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>관리자 로그아웃</span>
          </button>
        </div>
      </header>

      {/* KPI Cards + Global Search */}
      <div className="shrink-0 px-4 sm:px-6 py-3 bg-[#070b16] border-b border-white/8">
        <div className="max-w-[1560px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-1">
            <div className="rounded-xl bg-[#0d1527] border border-emerald-500/25 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>실시간 접속자</span>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-lg font-extrabold text-emerald-300 font-mono-tabular mt-0.5">
                {overview?.liveSessions.length ?? 0}명
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1527] border border-sky-500/25 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>누적 로그인</span>
                <Users className="w-3.5 h-3.5 text-sky-400" />
              </div>
              <div className="text-lg font-extrabold text-sky-300 font-mono-tabular mt-0.5">
                {mergedUserHistory.length}계정
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1527] border border-red-500/25 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>활성 제재/밴</span>
                <Ban className="w-3.5 h-3.5 text-red-400" />
              </div>
              <div className="text-lg font-extrabold text-red-300 font-mono-tabular mt-0.5">
                {activeBansCount}건
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1527] border border-amber-500/25 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>전체/예약 공지</span>
                <Megaphone className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-lg font-extrabold text-amber-300 font-mono-tabular mt-0.5">
                {scheduledOrActiveAnnCount}건
              </div>
            </div>

            <div className="rounded-xl bg-[#0d1527] border border-white/12 px-3 py-2 col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>점검 잠금 모드</span>
                <Wrench className="w-3.5 h-3.5 text-slate-300" />
              </div>
              <div
                className={`text-sm font-extrabold mt-1 ${
                  overview?.maintenance.enabled ? 'text-red-400' : 'text-slate-300'
                }`}
              >
                {overview?.maintenance.enabled ? '점검 잠금 ON' : '정상 운영 중'}
              </div>
            </div>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="닉네임 · 이메일 · UID · IP 검색"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0d1527] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-400"
            />
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="shrink-0 px-4 sm:px-6 bg-[#080d1a] border-b border-white/10 overflow-x-auto">
        <div className="max-w-[1560px] mx-auto flex items-center gap-1 py-2">
          {[
            { id: 'live' as const, label: '실시간 접속자 · IP', icon: Activity },
            { id: 'history' as const, label: '지금까지 로그인한 사람들', icon: History },
            { id: 'bans' as const, label: 'IP밴 · 계정밴 · 임시밴', icon: Ban },
            { id: 'announcements' as const, label: '몇시에 전체공지 · 방송', icon: Megaphone },
            { id: 'system' as const, label: '기록 관리 · 시스템 제어', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-white/8'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Alerts / Toast */}
      {(error || toastMsg) && (
        <div className="shrink-0 px-4 sm:px-6 pt-3 max-w-[1560px] w-full mx-auto space-y-2">
          {error && (
            <div className="px-4 py-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-red-300 hover:text-white text-xs font-bold cursor-pointer"
              >
                닫기
              </button>
            </div>
          )}
          {toastMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 custom-scrollbar">
        <div className="max-w-[1560px] mx-auto space-y-5">
          {/* TAB 1: LIVE SESSIONS */}
          {activeTab === 'live' && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-emerald-400" />
                  <span>실시간 접속 중인 사용자 ({filteredLiveSessions.length}명)</span>
                </h2>
                <span className="text-[11px] text-slate-400">4.5초마다 자동 갱신</span>
              </div>

              {filteredLiveSessions.length === 0 ? (
                <div className="rounded-2xl bg-[#0c1322] border border-white/10 p-8 text-center text-xs text-slate-400">
                  현재 조건에 해당하는 실시간 접속자가 없습니다.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {filteredLiveSessions.map((sess) => {
                    const secAgo = Math.max(0, Math.floor((nowMs - sess.lastSeenAtMs) / 1000));
                    const canIpBan = Boolean(sess.ip && sess.ip !== 'unknown' && sess.ip !== 'local-client');
                    return (
                      <div
                        key={sess.sessionId}
                        className="rounded-2xl bg-[#0c1322] border border-white/12 p-4 flex flex-col gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                              <span className="text-sm font-extrabold text-white truncate">
                                {sess.playerName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  sess.isAuthenticated
                                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                                    : 'bg-slate-700/60 text-slate-300 border border-white/10'
                                }`}
                              >
                                {sess.isAuthenticated ? 'Google 로그인' : '게스트'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1 space-y-0.5">
                              {sess.email && <div>이메일: {sess.email}</div>}
                              {sess.uid && (
                                <div className="font-mono-tabular truncate">UID: {sess.uid}</div>
                              )}
                              <div>
                                현재 위치: <span className="text-amber-300 font-semibold">{sess.currentCity}</span> ·{' '}
                                <span className="text-slate-200">{sess.playMode}</span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyText(sess.ip)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#152038] hover:bg-[#1e2d4d] border border-emerald-500/35 text-xs font-bold text-emerald-300 font-mono-tabular cursor-pointer"
                              title="IP 복사"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>{sess.ip}</span>
                              <Copy className="w-3 h-3 opacity-70" />
                            </button>
                            <div className="text-[10px] text-slate-400 mt-1 font-mono-tabular">
                              응답 {secAgo}초 전
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/8">
                          <button
                            type="button"
                            disabled={!canIpBan}
                            onClick={() =>
                              void handleQuickBan({
                                type: 'ip',
                                ip: sess.ip,
                                name: sess.playerName,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 disabled:opacity-40 border border-red-500/40 text-[11px] font-bold text-red-200 cursor-pointer"
                          >
                            즉시 IP 밴
                          </button>
                          {sess.uid && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleQuickBan({
                                  type: 'account',
                                  uid: sess.uid,
                                  name: sess.playerName,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-[11px] font-bold text-rose-200 cursor-pointer"
                            >
                              계정 영구 밴
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              prefillBanTarget({
                                type: 'temp',
                                ip: sess.ip,
                                uid: sess.uid,
                                name: sess.playerName,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-[11px] font-bold text-amber-200 cursor-pointer"
                          >
                            임시 밴 (시간설정)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDirectTarget({
                                sessionId: sess.sessionId,
                                uid: sess.uid,
                                ip: sess.ip,
                                name: sess.playerName,
                              });
                              setDirectText('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-[11px] font-bold text-sky-200 cursor-pointer flex items-center gap-1"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>개별 알림</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleKickSession(sess.sessionId, sess.playerName)}
                            className="ml-auto px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer flex items-center gap-1"
                          >
                            <UserX className="w-3 h-3" />
                            <span>강제 퇴장</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: ALL HISTORICAL LOGGED-IN USERS + IPS */}
          {activeTab === 'history' && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-400" />
                  <span>지금까지 로그인한 전체 사용자 및 IP 이력 ({filteredUserHistory.length}건)</span>
                </h2>
                <div className="flex items-center gap-1 rounded-xl bg-[#0c1322] border border-white/10 p-1 text-[11px] font-bold">
                  {[
                    { id: 'all' as const, label: '전체' },
                    { id: 'online' as const, label: '접속 중' },
                    { id: 'auth' as const, label: 'Google 계정' },
                    { id: 'guest' as const, label: '게스트' },
                    { id: 'banned' as const, label: '차단됨' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                        historyFilter === f.id
                          ? 'bg-orange-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-[#0c1322] border border-white/12 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#111b30] text-slate-300 border-b border-white/10 text-[11px]">
                        <th className="px-4 py-3 font-bold">사용자 / 계정</th>
                        <th className="px-4 py-3 font-bold">최근 IP · 전체 IP 이력</th>
                        <th className="px-4 py-3 font-bold">로그인 · 최근 활동</th>
                        <th className="px-4 py-3 font-bold">상태</th>
                        <th className="px-4 py-3 font-bold text-right">관리 조치</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {filteredUserHistory.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            조건에 맞는 로그인 기록이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        filteredUserHistory.map((user) => {
                          const canIpBan = Boolean(
                            user.lastIp && user.lastIp !== 'unknown' && user.lastIp !== 'local-client'
                          );
                          return (
                            <tr key={user.accountKey} className="hover:bg-white/[0.03]">
                              <td className="px-4 py-3 align-top">
                                <div className="flex items-center gap-2">
                                  <span className="font-extrabold text-white">{user.playerName}</span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      user.isAuthenticated
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : 'bg-slate-700 text-slate-300'
                                    }`}
                                  >
                                    {user.isAuthenticated ? 'Google' : '게스트'}
                                  </span>
                                </div>
                                {user.email && (
                                  <div className="text-[11px] text-slate-300 mt-0.5">{user.email}</div>
                                )}
                                {user.uid && (
                                  <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                                    UID: {user.uid}
                                  </div>
                                )}
                              </td>

                              <td className="px-4 py-3 align-top">
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(user.lastIp)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono-tabular font-bold cursor-pointer"
                                >
                                  <span>{user.lastIp}</span>
                                  <Copy className="w-3 h-3 opacity-70" />
                                </button>
                                {user.ipHistory.length > 1 && (
                                  <div className="flex flex-wrap gap-1 mt-1.5">
                                    {user.ipHistory.map((ipItem) => (
                                      <span
                                        key={ipItem}
                                        className="px-1.5 py-0.5 rounded bg-white/6 text-[10px] font-mono-tabular text-slate-300"
                                      >
                                        {ipItem}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>

                              <td className="px-4 py-3 align-top text-[11px] text-slate-300 space-y-0.5">
                                <div>
                                  로그인 <span className="font-bold text-white">{user.loginCount}회</span> ·{' '}
                                  {user.lastCity}
                                </div>
                                <div className="text-slate-400">
                                  최근: {formatDateTime(user.lastSeenAtMs)}
                                </div>
                                <div className="text-slate-500">
                                  최초: {formatDateTime(user.firstLoginAtMs)}
                                </div>
                              </td>

                              <td className="px-4 py-3 align-top">
                                <div className="flex flex-col gap-1 items-start">
                                  {user.isOnlineNow ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                                      실시간 접속 중
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-slate-400">
                                      오프라인
                                    </span>
                                  )}
                                  {user.activeBan && (
                                    <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-[10px] font-bold text-red-300">
                                      {user.activeBan.type === 'ip'
                                        ? 'IP 밴'
                                        : user.activeBan.type === 'account'
                                          ? '계정 밴'
                                          : `임시 밴 (${formatRemaining(user.activeBan.expiresAtMs, nowMs)})`}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-4 py-3 align-top text-right">
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  {user.activeBan ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleUnban(user.activeBan!.id)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-[11px] font-bold text-emerald-200 cursor-pointer"
                                    >
                                      차단 해제
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        disabled={!canIpBan}
                                        onClick={() =>
                                          prefillBanTarget({
                                            type: 'ip',
                                            ip: user.lastIp,
                                            uid: user.uid,
                                            name: user.playerName,
                                          })
                                        }
                                        className="px-2 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/35 disabled:opacity-40 border border-red-500/40 text-[11px] font-bold text-red-200 cursor-pointer"
                                      >
                                        IP 밴
                                      </button>
                                      {user.uid && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            prefillBanTarget({
                                              type: 'account',
                                              ip: user.lastIp,
                                              uid: user.uid,
                                              name: user.playerName,
                                            })
                                          }
                                          className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-[11px] font-bold text-rose-200 cursor-pointer"
                                        >
                                          계정 밴
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          prefillBanTarget({
                                            type: 'temp',
                                            ip: user.lastIp,
                                            uid: user.uid,
                                            name: user.playerName,
                                          })
                                        }
                                        className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-[11px] font-bold text-amber-200 cursor-pointer"
                                      >
                                        임시 밴
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: IP BAN / ACCOUNT BAN / TEMP BAN WITH DURATION CONFIG */}
          {activeTab === 'bans' && (
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Create Ban Form */}
              <form
                onSubmit={handleCreateBan}
                className="xl:col-span-5 rounded-2xl bg-[#0c1322] border border-red-500/30 p-5 space-y-4 self-start"
              >
                <div className="flex items-center gap-2">
                  <Ban className="w-5 h-5 text-red-400" />
                  <h2 className="text-sm font-extrabold text-white">제재 · 차단 등록</h2>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'ip' as const, label: 'IP 밴' },
                    { id: 'account' as const, label: '계정 밴' },
                    { id: 'temp' as const, label: '임시 밴 (시간)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBanType(opt.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                        banType === opt.id
                          ? 'bg-red-600 text-white border-red-400'
                          : 'bg-[#111b30] text-slate-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {(banType === 'ip' || banType === 'temp') && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      대상 IP 주소 {banType === 'temp' && '(선택 사항 · UID와 함께 가능)'}
                    </label>
                    <input
                      type="text"
                      value={banTargetIp}
                      onChange={(e) => setBanTargetIp(e.target.value)}
                      placeholder="예: 123.45.67.89"
                      className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white font-mono-tabular focus:outline-none focus:border-red-400"
                    />
                  </div>
                )}

                {(banType === 'account' || banType === 'temp') && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      대상 계정 UID {banType === 'temp' && '(선택 사항)'}
                    </label>
                    <input
                      type="text"
                      value={banTargetUid}
                      onChange={(e) => setBanTargetUid(e.target.value)}
                      placeholder="사용자 UID 입력"
                      className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white font-mono-tabular focus:outline-none focus:border-red-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    대상 닉네임 (표시용)
                  </label>
                  <input
                    type="text"
                    value={banTargetName}
                    onChange={(e) => setBanTargetName(e.target.value)}
                    placeholder="닉네임 또는 식별 메모"
                    className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white focus:outline-none focus:border-red-400"
                  />
                </div>

                {banType === 'temp' && (
                  <div className="rounded-xl bg-[#111b30] border border-amber-500/35 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>임시 밴 시간 설정</span>
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-300">
                        {tempDurationMode === 'duration' ? `총 ${totalTempMinutes}분` : '종료 일시 지정'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTempDurationMode('duration')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                          tempDurationMode === 'duration'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#090f1d] text-slate-300 border border-white/10'
                        }`}
                      >
                        기간 설정 (분·시간·일)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTempDurationMode('until');
                          const cur = new Date(tempUntilLocal).getTime();
                          if (!Number.isFinite(cur) || cur <= Date.now()) {
                            setTempUntilLocal(toDatetimeLocalValue(Date.now() + 60 * 60 * 1000));
                          }
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                          tempDurationMode === 'until'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#090f1d] text-slate-300 border border-white/10'
                        }`}
                      >
                        종료 시각 직접 지정
                      </button>
                    </div>

                    {tempDurationMode === 'duration' ? (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { label: '10분', d: '0', h: '0', m: '10' },
                            { label: '30분', d: '0', h: '0', m: '30' },
                            { label: '1시간', d: '0', h: '1', m: '0' },
                            { label: '6시간', d: '0', h: '6', m: '0' },
                            { label: '24시간', d: '1', h: '0', m: '0' },
                            { label: '3일', d: '3', h: '0', m: '0' },
                            { label: '7일', d: '7', h: '0', m: '0' },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setTempDays(preset.d);
                                setTempHours(preset.h);
                                setTempMins(preset.m);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/30 text-[11px] font-bold text-amber-200 cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">일</label>
                            <input
                              type="number"
                              min={0}
                              max={365}
                              value={tempDays}
                              onChange={(e) => setTempDays(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#090f1d] border border-white/15 text-xs text-white font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">시간</label>
                            <input
                              type="number"
                              min={0}
                              max={23}
                              value={tempHours}
                              onChange={(e) => setTempHours(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#090f1d] border border-white/15 text-xs text-white font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">분</label>
                            <input
                              type="number"
                              min={0}
                              max={59}
                              value={tempMins}
                              onChange={(e) => setTempMins(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#090f1d] border border-white/15 text-xs text-white font-mono-tabular"
                            />
                          </div>
                        </div>
                      </>
                    ) : (
                      <input
                        type="datetime-local"
                        value={tempUntilLocal}
                        onChange={(e) => setTempUntilLocal(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#090f1d] border border-amber-400/40 text-xs text-white font-mono-tabular"
                      />
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">차단 사유</label>
                  <input
                    type="text"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="차단 사유를 입력하세요"
                    className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white focus:outline-none focus:border-red-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={banSubmitting}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-lg cursor-pointer"
                >
                  {banSubmitting ? '제재 적용 중...' : '차단 즉시 실행'}
                </button>
              </form>

              {/* Ban List */}
              <div className="xl:col-span-7 space-y-3">
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <ShieldOff className="w-4 h-4 text-red-400" />
                  <span>차단 및 제재 목록 ({overview?.bans.length ?? 0}건)</span>
                </h2>

                {(overview?.bans || []).length === 0 ? (
                  <div className="rounded-2xl bg-[#0c1322] border border-white/10 p-8 text-center text-xs text-slate-400">
                    등록된 IP/계정/임시 차단 내역이 없습니다.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(overview?.bans || []).map((ban) => (
                      <div
                        key={ban.id}
                        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          ban.active
                            ? 'bg-[#170f16] border-red-500/40'
                            : 'bg-[#0c1322]/70 border-white/8 opacity-65'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                ban.type === 'ip'
                                  ? 'bg-red-500/25 text-red-300'
                                  : ban.type === 'account'
                                    ? 'bg-rose-500/25 text-rose-300'
                                    : 'bg-amber-500/25 text-amber-300'
                              }`}
                            >
                              {ban.type === 'ip'
                                ? 'IP 밴'
                                : ban.type === 'account'
                                  ? '계정 밴'
                                  : '임시 밴'}
                            </span>
                            <span className="text-sm font-bold text-white truncate">
                              {ban.targetName || ban.targetIp || ban.targetUid || '대상'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                ban.active
                                  ? 'bg-red-600 text-white'
                                  : 'bg-slate-700 text-slate-300'
                              }`}
                            >
                              {ban.active
                                ? ban.expiresAtMs
                                  ? `남은 시간: ${formatRemaining(ban.expiresAtMs, nowMs)}`
                                  : '영구 차단 중'
                                : '해제/만료됨'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300">사유: {ban.reason}</div>
                          <div className="text-[10px] text-slate-400 font-mono-tabular flex flex-wrap gap-3">
                            {ban.targetIp && <span>IP: {ban.targetIp}</span>}
                            {ban.targetUid && <span>UID: {ban.targetUid}</span>}
                            <span>등록: {formatDateTime(ban.createdAtMs)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {ban.active && (
                            <button
                              type="button"
                              onClick={() => void handleUnban(ban.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-xs font-bold text-emerald-200 cursor-pointer flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>차단 해제</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteBan(ban.id)}
                            className="p-1.5 rounded-lg bg-white/8 hover:bg-red-500/25 text-slate-300 hover:text-red-200 cursor-pointer"
                            title="이력 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 4: SCHEDULED & INSTANT GLOBAL ANNOUNCEMENTS ("몇시에 전체공지") */}
          {activeTab === 'announcements' && (
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <form
                onSubmit={handleCreateAnnouncement}
                className="xl:col-span-5 rounded-2xl bg-[#0c1322] border border-amber-500/30 p-5 space-y-4 self-start"
              >
                <div className="flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-amber-400" />
                  <h2 className="text-sm font-extrabold text-white">전체 공지 · 예약 방송</h2>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">공지 제목</label>
                  <input
                    type="text"
                    value={annTitle}
                    maxLength={80}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="예: 긴급 서버 공지"
                    className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">공지 내용</label>
                  <textarea
                    rows={3}
                    value={annMessage}
                    maxLength={400}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    placeholder="모든 접속자에게 실시간으로 표시할 공지 내용을 입력하세요..."
                    className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'info' as const, label: '일반 안내' },
                    { id: 'warning' as const, label: '주의/이벤트' },
                    { id: 'critical' as const, label: '긴급 경고' },
                  ].map((sev) => (
                    <button
                      key={sev.id}
                      type="button"
                      onClick={() => setAnnSeverity(sev.id)}
                      className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        annSeverity === sev.id
                          ? sev.id === 'critical'
                            ? 'bg-red-600 text-white border-red-400'
                            : sev.id === 'warning'
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : 'bg-sky-500 text-white border-sky-300'
                          : 'bg-[#111b30] text-slate-300 border-white/10'
                      }`}
                    >
                      {sev.label}
                    </button>
                  ))}
                </div>

                <div className="rounded-xl bg-[#111b30] border border-white/12 p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAnnMode('now')}
                      className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                        annMode === 'now'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#090f1d] text-slate-300 border border-white/10'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>즉시 발송</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAnnMode('scheduled');
                        const cur = new Date(annScheduledLocal).getTime();
                        if (!Number.isFinite(cur) || cur <= Date.now()) {
                          setAnnScheduledLocal(toDatetimeLocalValue(Date.now() + 5 * 60_000));
                        }
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                        annMode === 'scheduled'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#090f1d] text-slate-300 border border-white/10'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>몇시에 예약 공지</span>
                    </button>
                  </div>

                  {annMode === 'scheduled' && (
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold text-amber-300">
                        예약 발송 일시 지정
                      </label>
                      <input
                        type="datetime-local"
                        value={annScheduledLocal}
                        onChange={(e) => setAnnScheduledLocal(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#090f1d] border border-amber-400/40 text-xs text-white font-mono-tabular"
                      />
                      <p className="text-[11px] text-amber-200/90">{scheduledTimePreview}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: '+1분 뒤', addMs: 60_000 },
                          { label: '+5분 뒤', addMs: 5 * 60_000 },
                          { label: '+30분 뒤', addMs: 30 * 60_000 },
                          { label: '+1시간 뒤', addMs: 60 * 60_000 },
                        ].map((qTime) => (
                          <button
                            key={qTime.label}
                            type="button"
                            onClick={() =>
                              setAnnScheduledLocal(toDatetimeLocalValue(Date.now() + qTime.addMs))
                            }
                            className="px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-[10px] font-bold text-slate-200 cursor-pointer"
                          >
                            {qTime.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      공지 노출 유지 시간
                    </label>
                    <select
                      value={annDurationMins}
                      onChange={(e) => setAnnDurationMins(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#090f1d] border border-white/15 text-xs text-white"
                    >
                      <option value={5}>5분 동안 노출</option>
                      <option value={15}>15분 동안 노출</option>
                      <option value={60}>1시간 동안 노출</option>
                      <option value={360}>6시간 동안 노출</option>
                      <option value={1440}>24시간 동안 노출</option>
                      <option value={0}>수동 종료 전까지 계속 노출</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={annSubmitting || !annMessage.trim()}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-xs font-extrabold text-slate-950 shadow-lg cursor-pointer"
                >
                  {annMode === 'scheduled' ? '예약 전체 공지 등록' : '지금 바로 전체 공지 발송'}
                </button>
              </form>

              <div className="xl:col-span-7 space-y-3">
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-400" />
                  <span>예약 및 송출 중인 전체 공지 ({overview?.announcements.length ?? 0}건)</span>
                </h2>

                {(overview?.announcements || []).length === 0 ? (
                  <div className="rounded-2xl bg-[#0c1322] border border-white/10 p-8 text-center text-xs text-slate-400">
                    등록된 전체 공지가 없습니다.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(overview?.announcements || []).map((ann) => {
                      const isScheduledFuture = ann.active && ann.scheduledAtMs > nowMs;
                      const isExpired = Boolean(ann.expiresAtMs && ann.expiresAtMs <= nowMs);
                      const isLiveNow = ann.active && !isScheduledFuture && !isExpired;

                      return (
                        <div
                          key={ann.id}
                          className="rounded-2xl bg-[#0c1322] border border-white/12 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                  isLiveNow
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                    : isScheduledFuture
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                                      : 'bg-slate-700 text-slate-300'
                                }`}
                              >
                                {isLiveNow
                                  ? '송출 중'
                                  : isScheduledFuture
                                    ? `예약 대기 · ${formatRemaining(ann.scheduledAtMs, nowMs)} 후 발송`
                                    : isExpired
                                      ? '만료됨'
                                      : '일시 중지'}
                              </span>
                              <span className="text-sm font-extrabold text-white">{ann.title}</span>
                            </div>
                            <p className="text-xs text-slate-200 whitespace-pre-wrap">{ann.message}</p>
                            <div className="text-[10px] text-slate-400 font-mono-tabular flex flex-wrap gap-3">
                              <span>발송 시각: {formatDateTime(ann.scheduledAtMs)}</span>
                              {ann.expiresAtMs && (
                                <span>종료 시각: {formatDateTime(ann.expiresAtMs)}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void updateAdminAnnouncement(adminToken, ann.id, {
                                  active: !ann.active,
                                }).then(() => {
                                  void loadOverview(true);
                                  onAdminActionSyncedRef.current?.();
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-[11px] font-bold text-slate-200 cursor-pointer"
                            >
                              {ann.active ? '중지' : '재개'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteAdminAnnouncement(adminToken, ann.id).then(() => {
                                  void loadOverview(true);
                                  onAdminActionSyncedRef.current?.();
                                })
                              }
                              className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/30 text-red-300 cursor-pointer"
                              title="공지 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 5: PUBLIC RECORDS MODERATION + MAINTENANCE + AUDIT LOGS */}
          {activeTab === 'system' && (
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left: Maintenance & Audit */}
              <div className="xl:col-span-5 space-y-4">
                <div className="rounded-2xl bg-[#0c1322] border border-white/12 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Power className="w-4 h-4 text-orange-400" />
                      <span>서버 점검 · 접속 잠금 제어</span>
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        overview?.maintenance.enabled
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {overview?.maintenance.enabled ? '점검 중' : '정상'}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={maintDraftMsg}
                    onChange={(e) => setMaintDraftMsg(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white resize-none"
                    placeholder="점검 중 사용자에게 표시할 안내 문구"
                  />
                  <button
                    type="button"
                    onClick={() => void handleToggleMaintenance()}
                    className={`w-full py-2.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      overview?.maintenance.enabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-red-600 hover:bg-red-500 text-white'
                    }`}
                  >
                    {overview?.maintenance.enabled
                      ? '점검 모드 해제 (정상 서비스 재개)'
                      : '점검 모드 활성화 (일반 사용자 접속 차단)'}
                  </button>
                </div>

                <div className="rounded-2xl bg-[#0c1322] border border-white/12 p-5 space-y-3">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-sky-400" />
                    <span>최근 관리자 감사 로그</span>
                  </h2>
                  <div className="max-h-72 overflow-y-auto space-y-2 custom-scrollbar pr-1">
                    {(overview?.auditLogs || []).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-[#111b30] border border-white/8 px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-amber-300">{log.action}</span>
                          <span className="font-mono-tabular text-[10px] text-slate-400">
                            {formatDateTime(log.createdAtMs)}
                          </span>
                        </div>
                        <div className="text-slate-200 mt-0.5">{log.detail}</div>
                        <div className="text-[10px] text-slate-500 font-mono-tabular">
                          IP: {log.actorIp}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Public Destruction Feed Moderation */}
              <div className="xl:col-span-7 rounded-2xl bg-[#0c1322] border border-white/12 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <Database className="w-4 h-4 text-orange-400" />
                    <span>공용 도시 파괴 기록 관리 ({publicRecords.length}건)</span>
                  </h2>
                  {onRefreshPublicRecords && (
                    <button
                      type="button"
                      onClick={onRefreshPublicRecords}
                      className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
                    >
                      목록 갱신
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-[500px] overflow-y-auto custom-scrollbar pr-1">
                  {publicRecords.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      등록된 공용 파괴 기록이 없습니다.
                    </div>
                  ) : (
                    publicRecords.map((rec, idx) => {
                      const recId = rec.recordId || `${rec.cityId}_${idx}`;
                      const isHidden = hiddenRecordSet.has(recId);
                      return (
                        <div
                          key={recId}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                            isHidden
                              ? 'bg-red-950/20 border-red-500/30 opacity-65'
                              : 'bg-[#111b30] border-white/10'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {rec.cityName}
                              {rec.districtName ? ` · ${rec.districtName}` : ''}{' '}
                              <span className="text-orange-400 font-mono-tabular">
                                ({rec.destructionPercent.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              파괴자: <span className="text-sky-300 font-bold">{rec.playerName}</span> ·
                              붕괴 {rec.destroyedBuildings}/{rec.totalBuildings}동
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void moderatePublicRecordVisibility(adminToken, recId, !isHidden).then(
                                  () => {
                                    void loadOverview(true);
                                    onAdminActionSyncedRef.current?.();
                                  }
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-bold text-slate-200 cursor-pointer"
                            >
                              {isHidden ? '숨김 해제' : '로비 숨김'}
                            </button>
                            {canDeleteFirestorePublicRecords &&
                              rec.recordId &&
                              onDeleteFirestoreRecord && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onDeleteFirestoreRecord(rec.recordId!).then(() => {
                                      showToast('DB에서 영구 삭제되었습니다.');
                                      onRefreshPublicRecords?.();
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-red-600/25 hover:bg-red-600/45 border border-red-500/40 text-[11px] font-bold text-red-200 cursor-pointer"
                                >
                                  영구 삭제
                                </button>
                              )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Direct Targeted Notice Modal */}
      {directTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendDirectNotice}
            className="w-full max-w-md rounded-2xl bg-[#0c1322] border border-sky-400/40 p-5 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-extrabold text-white">
              개별 알림 전송 · {directTarget.name}
            </h3>
            <p className="text-[11px] text-slate-400 font-mono-tabular">
              대상 IP: {directTarget.ip || '-'} {directTarget.uid ? `· UID: ${directTarget.uid}` : ''}
            </p>
            <textarea
              rows={3}
              value={directText}
              maxLength={240}
              onChange={(e) => setDirectText(e.target.value)}
              placeholder="대상 사용자 화면에 즉시 띄울 경고/안내 메시지를 입력하세요..."
              className="w-full px-3 py-2 rounded-xl bg-[#111b30] border border-white/15 text-xs text-white resize-none"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDirectTarget(null)}
                className="px-3.5 py-1.5 rounded-lg bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={!directText.trim()}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-xs font-extrabold text-white cursor-pointer"
              >
                전송
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
