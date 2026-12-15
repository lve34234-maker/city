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
  Download,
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
  Trophy,
  UserCheck,
  UserX,
  Users,
  Wifi,
  Wrench,
} from 'lucide-react';
import { DestroyedCityEntry, PlayerRankingEntry } from '../types/city';
import {
  AdminOverviewData,
  BanType,
  GlobalAnnouncementItem,
  LiveSessionEntry,
  NoticeSeverity,
  UserHistoryEntry,
  clearAdminAuditLogs,
  createAdminAnnouncement,
  createAdminBan,
  deleteAdminAnnouncement,
  deleteAdminBanRecord,
  fetchAdminOverview,
  getCachedPublicIp,
  isRealPublicIp,
  kickLiveSession,
  moderatePublicRecordVisibility,
  resolvePublicClientIp,
  revokeAdminBan,
  sendDirectSessionNotice,
  updateAdminAnnouncement,
  updateMaintenanceMode,
} from '../services/adminApi';
import {
  FirestoreAdminUserSummary,
  deleteAnnouncementFromFirestore,
  loadAllUsersForAdmin,
  loadAnnouncementsFromFirestore,
  saveAnnouncementToFirestore,
  updateAnnouncementInFirestore,
} from '../services/userRecords';
import { formatPlayTime, getRankTierInfo } from '../utils/ranking';

interface AdminDashboardProps {
  adminToken: string;
  adminUid?: string | null;
  currentIp: string;
  publicRecords: DestroyedCityEntry[];
  rankings: PlayerRankingEntry[];
  canDeleteFirestorePublicRecords: boolean;
  onRequestAdminGoogleLogin?: () => void;
  onDeleteFirestoreRecord?: (recordId: string) => Promise<void>;
  onDeleteRankingRecord?: (uid: string) => Promise<void>;
  onRefreshRankings?: () => void;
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

function parseDeviceLabel(ua: string | undefined): string {
  if (!ua) return '알 수 없는 기기';
  if (ua === 'Firestore Presence') return 'Firestore 원격 동기화';
  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad')
      ? 'iOS'
      : ua.includes('Windows')
        ? 'Windows'
        : ua.includes('Mac OS')
          ? 'macOS'
          : ua.includes('Linux')
            ? 'Linux'
            : '기타 OS';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Safari/') && !ua.includes('Chrome/')
        ? 'Safari'
        : ua.includes('Firefox/')
          ? 'Firefox'
          : 'Browser';
  return `${os} · ${browser}`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminToken,
  adminUid = null,
  currentIp,
  publicRecords,
  rankings,
  canDeleteFirestorePublicRecords,
  onRequestAdminGoogleLogin,
  onDeleteFirestoreRecord,
  onDeleteRankingRecord,
  onRefreshRankings,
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
  const [firestoreAnnouncements, setFirestoreAnnouncements] = useState<GlobalAnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'online' | 'auth' | 'guest' | 'banned'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [resolvedSelfIp, setResolvedSelfIp] = useState<string | null>(() => getCachedPublicIp());

  useEffect(() => {
    if (isRealPublicIp(currentIp)) {
      setResolvedSelfIp(currentIp);
      return;
    }
    void resolvePublicClientIp().then((ip) => {
      if (isRealPublicIp(ip)) {
        setResolvedSelfIp(ip);
      }
    });
  }, [currentIp]);

  const displaySelfIp = isRealPublicIp(currentIp) ? currentIp : resolvedSelfIp || currentIp;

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

  const handleMutationError = useCallback((err: unknown, fallback: string) => {
    const msg = err instanceof Error ? err.message : fallback;
    if (msg.includes('401') || msg.includes('만료') || msg.includes('유효하지 않습니다')) {
      onAuthExpiredRef.current?.();
      return;
    }
    setError(msg);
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
    if (!canDeleteFirestorePublicRecords) {
      setFirestoreUsers([]);
      setFirestoreAnnouncements([]);
      return;
    }
    const loadFs = () => {
      void loadAllUsersForAdmin().then(setFirestoreUsers).catch(() => {});
      void loadAnnouncementsFromFirestore(true).then(setFirestoreAnnouncements).catch(() => {});
    };
    loadFs();
    const fsPoll = window.setInterval(loadFs, 12_000);
    return () => window.clearInterval(fsPoll);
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
      handleMutationError(err, '차단 등록에 실패했습니다.');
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
      handleMutationError(err, '제재 적용 실패');
    }
  };

  const handleUnban = async (banId: string) => {
    try {
      await revokeAdminBan(adminToken, banId);
      showToast('차단이 해제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '차단 해제 실패');
    }
  };

  const handleDeleteBan = async (banId: string) => {
    try {
      await deleteAdminBanRecord(adminToken, banId);
      showToast('차단 기록이 삭제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '차단 기록 삭제 실패');
    }
  };

  const handleKickSession = async (sessionId: string, name: string) => {
    try {
      await kickLiveSession(adminToken, sessionId, '관리자에 의해 실시간 접속이 강제 종료되었습니다.');
      showToast(`${name} 세션을 강제 퇴장시켰습니다.`);
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '강제 퇴장 실패');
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
      handleMutationError(err, '알림 전송 실패');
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
      const created = await createAdminAnnouncement(adminToken, {
        title: annTitle.trim() || '전체 공지',
        message: annMessage.trim(),
        severity: annSeverity,
        scheduledAtMs,
        durationMinutes: annDurationMins > 0 ? annDurationMins : undefined,
      });
      if (canDeleteFirestorePublicRecords && adminUid && created.announcement) {
        try {
          await saveAnnouncementToFirestore(adminUid, created.announcement);
          setFirestoreAnnouncements(await loadAnnouncementsFromFirestore(true));
        } catch (fsErr) {
          console.warn('Firestore announcement mirror skipped:', fsErr);
        }
      }
      setAnnMessage('');
      showToast(
        annMode === 'scheduled' && scheduledAtMs > Date.now() + 5000
          ? `${formatDateTime(scheduledAtMs)} 예약 공지가 등록되었습니다.`
          : '전체 공지가 즉시 발송되었습니다.'
      );
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '공지 등록 실패');
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleToggleAnnouncement = async (ann: GlobalAnnouncementItem) => {
    try {
      const nextActive = !ann.active;
      await updateAdminAnnouncement(adminToken, ann.id, { active: nextActive });
      if (canDeleteFirestorePublicRecords) {
        await updateAnnouncementInFirestore(ann.id, { active: nextActive }).catch(() => {});
        setFirestoreAnnouncements(await loadAnnouncementsFromFirestore(true));
      }
      showToast(nextActive ? '공지가 재개되었습니다.' : '공지가 일시 중지되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '공지 상태 변경 실패');
    }
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    try {
      await deleteAdminAnnouncement(adminToken, annId);
      if (canDeleteFirestorePublicRecords) {
        await deleteAnnouncementFromFirestore(annId).catch(() => {});
        setFirestoreAnnouncements(await loadAnnouncementsFromFirestore(true));
      }
      showToast('공지가 삭제되었습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '공지 삭제 실패');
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
      handleMutationError(err, '점검 모드 변경 실패');
    }
  };

  const handleModerateRecord = async (recId: string, hide: boolean) => {
    try {
      await moderatePublicRecordVisibility(adminToken, recId, hide);
      showToast(hide ? '로비 목록에서 숨김 처리했습니다.' : '로비 목록에 다시 복구했습니다.');
      await loadOverview(true);
      onAdminActionSyncedRef.current?.();
    } catch (err) {
      handleMutationError(err, '기록 공개 상태 변경 실패');
    }
  };

  const handleDeleteRecordPermanent = async (recId: string) => {
    if (!onDeleteFirestoreRecord) return;
    try {
      await onDeleteFirestoreRecord(recId);
      showToast('DB에서 파괴 기록이 영구 삭제되었습니다.');
      onRefreshPublicRecords?.();
    } catch (err) {
      handleMutationError(err, 'DB 파괴 기록 삭제 실패');
    }
  };

  const handleDeleteRankingPermanent = async (uid: string, name: string) => {
    if (!onDeleteRankingRecord) return;
    try {
      await onDeleteRankingRecord(uid);
      showToast(`${name} 랭킹 기록이 삭제되었습니다.`);
      onRefreshRankings?.();
    } catch (err) {
      handleMutationError(err, '랭킹 기록 삭제 실패');
    }
  };

  const handleClearAuditLogs = async () => {
    try {
      await clearAdminAuditLogs(adminToken);
      showToast('이전 감사 로그가 정리되었습니다.');
      await loadOverview(true);
    } catch (err) {
      handleMutationError(err, '감사 로그 정리 실패');
    }
  };

  const handleExportSnapshot = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      mode: overview?.mode || 'server',
      liveSessions: mergedLiveSessions,
      userHistory: mergedUserHistory,
      bans: overview?.bans || [],
      announcements: mergedAnnouncements,
      rankings,
      auditLogs: overview?.auditLogs || [],
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-snapshot-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('관리자 운영 데이터 JSON 파일이 저장되었습니다.');
  };

  const mergedUserHistory = useMemo(() => {
    const byKey = new Map<string, UserHistoryEntry>();
    for (const u of overview?.userHistory || []) {
      const cleanPublic = (u.ipHistory || []).filter((x) => isRealPublicIp(x));
      const bestExistingIp = isRealPublicIp(u.lastIp)
        ? u.lastIp
        : cleanPublic[cleanPublic.length - 1] || u.lastIp;
      byKey.set(u.accountKey, {
        ...u,
        lastIp: bestExistingIp,
        ipHistory: cleanPublic.length > 0 ? cleanPublic : [...(u.ipHistory || [])],
      });
    }

    const resolveBanFor = (uid: string | null, ip: string, ipList: string[] = []) => {
      const candidateIps = new Set(ipList.filter((x) => x && x !== 'unknown' && x !== 'local-client'));
      if (ip && ip !== 'unknown' && ip !== 'local-client') candidateIps.add(ip);
      return (
        (overview?.bans || []).find(
          (b) =>
            b.active &&
            (!b.expiresAtMs || b.expiresAtMs > nowMs) &&
            ((b.targetUid && uid && b.targetUid === uid) ||
              (b.targetIp && candidateIps.has(b.targetIp)))
        ) || null
      );
    };

    // 1. Merge verified Firestore users (/users collection — works across Dev, Shared, and GitHub Pages!)
    for (const fu of firestoreUsers) {
      const key = `uid_${fu.uid}`;
      const existing = byKey.get(key);
      const isOnlineFirestore = fu.lastSeenAtMs > 0 && nowMs - fu.lastSeenAtMs <= 90_000;
      if (existing) {
        const mergedIpSet = new Set<string>();
        for (const hIp of existing.ipHistory || []) {
          if (isRealPublicIp(hIp)) mergedIpSet.add(hIp);
        }
        for (const hIp of fu.ipHistory || []) {
          if (isRealPublicIp(hIp)) mergedIpSet.add(hIp);
        }
        if (isRealPublicIp(fu.lastIp)) mergedIpSet.add(fu.lastIp);
        if (isRealPublicIp(existing.lastIp)) mergedIpSet.add(existing.lastIp);

        const bestIp = isRealPublicIp(existing.lastIp)
          ? existing.lastIp
          : isRealPublicIp(fu.lastIp)
            ? fu.lastIp
            : existing.lastIp && existing.lastIp !== 'unknown' && existing.lastIp !== 'local-client'
              ? existing.lastIp
              : fu.lastIp;
        const mergedIps = Array.from(mergedIpSet).slice(-15);
        const bestSeen = Math.max(existing.lastSeenAtMs || 0, fu.lastSeenAtMs || 0);
        const bestBan = existing.activeBan || resolveBanFor(fu.uid, bestIp, mergedIps);
        byKey.set(key, {
          ...existing,
          playerName: fu.nickname || existing.playerName,
          email: existing.email || fu.email,
          lastIp: bestIp,
          ipHistory: mergedIps,
          loginCount: Math.max(existing.loginCount || 0, fu.loginCount || 1),
          lastLoginAtMs: Math.max(existing.lastLoginAtMs || 0, fu.lastLoginAtMs || 0),
          lastSeenAtMs: bestSeen,
          lastCity: existing.lastCity && existing.lastCity !== '-' ? existing.lastCity : fu.lastCity,
          isOnlineNow: existing.isOnlineNow || isOnlineFirestore,
          activeBan: bestBan
            ? {
                id: bestBan.id,
                type: bestBan.type,
                reason: bestBan.reason,
                expiresAtMs: bestBan.expiresAtMs,
              }
            : null,
        });
      } else {
        const matchingBan = resolveBanFor(fu.uid, fu.lastIp, fu.ipHistory);
        byKey.set(key, {
          accountKey: key,
          uid: fu.uid,
          playerName: fu.nickname,
          email: fu.email,
          isAuthenticated: true,
          lastIp: fu.lastIp,
          ipHistory: fu.ipHistory.length > 0 ? fu.ipHistory : fu.lastIp !== 'unknown' ? [fu.lastIp] : [],
          loginCount: fu.loginCount,
          firstLoginAtMs: fu.createdAtMs || fu.lastLoginAtMs || fu.lastSeenAtMs,
          lastLoginAtMs: fu.lastLoginAtMs || fu.lastSeenAtMs,
          lastSeenAtMs: fu.lastSeenAtMs || fu.lastLoginAtMs,
          lastCity: fu.lastCity || '-',
          lastPlayMode: fu.lastPlayMode || 'destruction',
          isOnlineNow: isOnlineFirestore,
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
    }

    // 2. Fallback: include players visible in publicDestructions if not yet in /users (e.g. legacy accounts or when not Google Admin)
    for (const rec of publicRecords) {
      if (!rec.ownerId) continue;
      const key = `uid_${rec.ownerId}`;
      if (byKey.has(key)) continue;
      const matchingBan = resolveBanFor(rec.ownerId, 'unknown');
      byKey.set(key, {
        accountKey: key,
        uid: rec.ownerId,
        playerName: rec.playerName || '플레이어',
        email: null,
        isAuthenticated: true,
        lastIp: 'unknown',
        ipHistory: [],
        loginCount: 1,
        firstLoginAtMs: rec.updatedAtMs || 0,
        lastLoginAtMs: rec.updatedAtMs || 0,
        lastSeenAtMs: rec.updatedAtMs || 0,
        lastCity: rec.districtName ? `${rec.cityName} · ${rec.districtName}` : rec.cityName,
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

    return Array.from(byKey.values()).sort((a, b) => (b.lastSeenAtMs || 0) - (a.lastSeenAtMs || 0));
  }, [overview?.userHistory, overview?.bans, firestoreUsers, publicRecords, nowMs]);

  const mergedLiveSessions = useMemo(() => {
    const fsByUid = new Map(firestoreUsers.map((fu) => [fu.uid, fu]));
    const list: LiveSessionEntry[] = (overview?.liveSessions || []).map((sess) => {
      if (isRealPublicIp(sess.ip)) return sess;
      const fsMatch = sess.uid ? fsByUid.get(sess.uid) : undefined;
      if (fsMatch && isRealPublicIp(fsMatch.lastIp)) {
        return { ...sess, ip: fsMatch.lastIp };
      }
      if (sess.uid && adminUid && sess.uid === adminUid && isRealPublicIp(resolvedSelfIp)) {
        return { ...sess, ip: resolvedSelfIp };
      }
      return sess;
    });
    const seenUids = new Set(list.map((s) => s.uid).filter(Boolean));
    for (const fu of firestoreUsers) {
      if (!fu.lastSeenAtMs || nowMs - fu.lastSeenAtMs > 90_000) continue;
      if (seenUids.has(fu.uid)) continue;
      seenUids.add(fu.uid);
      list.push({
        sessionId: `fs_${fu.uid}`,
        uid: fu.uid,
        playerName: fu.nickname,
        email: fu.email,
        isAuthenticated: true,
        ip: fu.lastIp,
        userAgent: 'Firestore Presence',
        currentCity: fu.lastCity || '-',
        playMode: fu.lastPlayMode || 'destruction',
        firstSeenAtMs: fu.lastLoginAtMs || fu.lastSeenAtMs,
        lastSeenAtMs: fu.lastSeenAtMs,
      });
    }
    return list.sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);
  }, [overview?.liveSessions, firestoreUsers, nowMs, adminUid, resolvedSelfIp]);

  const q = searchTerm.trim().toLowerCase();

  const filteredLiveSessions = useMemo(() => {
    if (!q) return mergedLiveSessions;
    return mergedLiveSessions.filter((s) =>
      `${s.playerName} ${s.email || ''} ${s.uid || ''} ${s.ip} ${s.currentCity}`.toLowerCase().includes(q)
    );
  }, [mergedLiveSessions, q]);

  const recentGuestAndUserIps = useMemo(() => {
    return mergedUserHistory
      .filter((u) => {
        if (!q) return true;
        return `${u.playerName} ${u.email || ''} ${u.uid || ''} ${u.lastIp} ${u.ipHistory.join(' ')}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 20);
  }, [mergedUserHistory, q]);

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
    () => (overview?.bans || []).filter((b) => b.active && (!b.expiresAtMs || b.expiresAtMs > nowMs)).length,
    [overview?.bans, nowMs]
  );

  const mergedAnnouncements = useMemo(() => {
    const map = new Map<string, GlobalAnnouncementItem>();
    for (const a of overview?.announcements || []) {
      map.set(a.id, a);
    }
    for (const fa of firestoreAnnouncements) {
      if (!map.has(fa.id)) map.set(fa.id, fa);
    }
    return Array.from(map.values()).sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);
  }, [overview?.announcements, firestoreAnnouncements]);

  const scheduledOrActiveAnnCount = useMemo(
    () =>
      mergedAnnouncements.filter((a) => a.active && (!a.expiresAtMs || a.expiresAtMs > nowMs))
        .length,
    [mergedAnnouncements, nowMs]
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
                LIVE · {displaySelfIp}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  overview?.mode === 'static'
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                    : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                }`}
              >
                {overview?.mode === 'static' ? '정적 + Firestore' : '실시간 서버 연동'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              실시간 접속자 IP 모니터링 · 누적 로그인 기록 · IP/계정/임시 밴 · 예약 전체공지 · 시스템 제어
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportSnapshot}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
            title="접속자·IP·차단·랭킹 JSON 내보내기"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>내보내기</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void loadOverview(false);
              onRefreshRankings?.();
              onRefreshPublicRecords?.();
              if (canDeleteFirestorePublicRecords) {
                void loadAllUsersForAdmin().then(setFirestoreUsers).catch(() => {});
                void loadAnnouncementsFromFirestore(true).then(setFirestoreAnnouncements).catch(() => {});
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
                {mergedLiveSessions.length}명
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
          {!canDeleteFirestorePublicRecords && (
            <div className="rounded-2xl bg-[#101c33] border border-sky-400/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-sky-200">
                다른 기기에서 로그인한 전체 회원 및 DB 기록을 조회하려면 관리자 Google 계정(
                <span className="font-mono-tabular font-bold">lve34234@gmail.com</span>) 인증이 필요합니다.
              </div>
              {onRequestAdminGoogleLogin && (
                <button
                  type="button"
                  onClick={onRequestAdminGoogleLogin}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-extrabold text-white cursor-pointer shrink-0"
                >
                  Google 관리자 로그인
                </button>
              )}
            </div>
          )}

          {/* TAB 1: LIVE SESSIONS + GUEST/USER IP OVERVIEW */}
          {activeTab === 'live' && (
            <section className="space-y-6">
              <div className="space-y-3">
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
                      const isFirestoreSyncedOnly = sess.sessionId.startsWith('fs_');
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
                                {isFirestoreSyncedOnly && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-[10px] font-bold text-indigo-200">
                                    DB 동기화
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1 space-y-0.5">
                                {sess.email && <div>이메일: {sess.email}</div>}
                                {sess.uid && (
                                  <div className="font-mono-tabular truncate">UID: {sess.uid}</div>
                                )}
                                <div>
                                  현재 위치: <span className="text-amber-300 font-semibold">{sess.currentCity}</span> ·{' '}
                                  <span className="text-slate-200">{sess.playMode}</span> ·{' '}
                                  <span className="text-slate-400">{parseDeviceLabel(sess.userAgent)}</span>
                                </div>
                                {sess.statsSummary && (
                                  <div className="font-mono-tabular text-[10px] text-sky-300/90">
                                    점수 {sess.statsSummary.rankScore.toLocaleString('ko-KR')} · 타격{' '}
                                    {sess.statsSummary.totalShotsFired.toLocaleString('ko-KR')}회 · 완파{' '}
                                    {sess.statsSummary.totalCompletedCities}개 · 시간{' '}
                                    {formatPlayTime(sess.statsSummary.totalPlayTimeSec)}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              {isRealPublicIp(sess.ip) ? (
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
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-400/35 text-[11px] font-bold text-amber-300 font-mono-tabular">
                                  <Globe className="w-3.5 h-3.5" />
                                  <span>
                                    {sess.ip && sess.ip !== 'unknown'
                                      ? `${sess.ip} (공인 IP 확인 중)`
                                      : '공인 IP 확인 중...'}
                                  </span>
                                </span>
                              )}
                              <div className="text-[10px] text-slate-400 mt-1 font-mono-tabular">
                                응답 {secAgo}초 전 · 접속 {formatPlayTime(Math.max(0, Math.floor((nowMs - sess.firstSeenAtMs) / 1000)))}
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
                              disabled={!canIpBan && !sess.uid}
                              onClick={() =>
                                void handleQuickBan({
                                  type: 'temp',
                                  ip: canIpBan ? sess.ip : null,
                                  uid: sess.uid,
                                  name: sess.playerName,
                                  durationMinutes: 10,
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/35 text-[11px] font-bold text-amber-200 cursor-pointer"
                            >
                              10분 밴
                            </button>
                            <button
                              type="button"
                              disabled={!canIpBan && !sess.uid}
                              onClick={() =>
                                void handleQuickBan({
                                  type: 'temp',
                                  ip: canIpBan ? sess.ip : null,
                                  uid: sess.uid,
                                  name: sess.playerName,
                                  durationMinutes: 60,
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/35 text-[11px] font-bold text-amber-200 cursor-pointer"
                            >
                              1시간 밴
                            </button>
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
                                  sessionId: isFirestoreSyncedOnly ? null : sess.sessionId,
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
                            {!isFirestoreSyncedOnly && (
                              <button
                                type="button"
                                onClick={() => void handleKickSession(sess.sessionId, sess.playerName)}
                                className="ml-auto px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer flex items-center gap-1"
                              >
                                <UserX className="w-3 h-3" />
                                <span>강제 퇴장</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent Guest & Logged-in User IPs right on the main Live screen */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <History className="w-4 h-4 text-sky-400" />
                    <span>최근 접속 게스트 · 로그인 계정 IP 현황 ({recentGuestAndUserIps.length}건)</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="text-[11px] font-bold text-orange-300 hover:text-orange-200 cursor-pointer"
                  >
                    전체 이력 보기 →
                  </button>
                </div>

                <div className="rounded-2xl bg-[#0c1322] border border-white/12 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#111b30] text-slate-300 border-b border-white/10 text-[11px]">
                          <th className="px-4 py-2.5 font-bold">구분 / 닉네임</th>
                          <th className="px-4 py-2.5 font-bold">접속 IP</th>
                          <th className="px-4 py-2.5 font-bold">최근 활동 · 위치</th>
                          <th className="px-4 py-2.5 font-bold text-right">즉시 제재</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {recentGuestAndUserIps.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                              아직 수집된 접속 IP 기록이 없습니다.
                            </td>
                          </tr>
                        ) : (
                          recentGuestAndUserIps.map((u) => {
                            const canIpBan = Boolean(
                              u.lastIp && u.lastIp !== 'unknown' && u.lastIp !== 'local-client'
                            );
                            return (
                              <tr key={u.accountKey} className="hover:bg-white/[0.03]">
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className={`w-2 h-2 rounded-full ${
                                        u.isOnlineNow ? 'bg-emerald-400' : 'bg-slate-600'
                                      }`}
                                    />
                                    <span className="font-bold text-white">{u.playerName}</span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                        u.isAuthenticated
                                          ? 'bg-sky-500/20 text-sky-300'
                                          : 'bg-slate-700 text-slate-300'
                                      }`}
                                    >
                                      {u.isAuthenticated ? 'Google' : '게스트'}
                                    </span>
                                  </div>
                                  {(u.email || u.uid) && (
                                    <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                                      {u.email ? `${u.email} · ` : ''}
                                      {u.uid ? `UID: ${u.uid}` : ''}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-2.5">
                                  {isRealPublicIp(u.lastIp) ? (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyText(u.lastIp)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono-tabular font-bold cursor-pointer"
                                    >
                                      <span>{u.lastIp}</span>
                                      <Copy className="w-3 h-3 opacity-70" />
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-white/10 text-slate-400 text-[11px] font-semibold">
                                      {u.lastIp && u.lastIp !== 'unknown'
                                        ? `${u.lastIp} (프록시/로컬)`
                                        : !canDeleteFirestorePublicRecords && u.isAuthenticated
                                          ? 'Google 관리자 로그인 필요'
                                          : '미수집 (재접속 대기)'}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-[11px] text-slate-300">
                                  <div>{formatDateTime(u.lastSeenAtMs)}</div>
                                  <div className="text-[10px] text-slate-400">{u.lastCity}</div>
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <div className="inline-flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!canIpBan}
                                      onClick={() =>
                                        prefillBanTarget({
                                          type: 'ip',
                                          ip: u.lastIp,
                                          uid: u.uid,
                                          name: u.playerName,
                                        })
                                      }
                                      className="px-2 py-1 rounded bg-red-500/20 hover:bg-red-500/35 disabled:opacity-40 border border-red-500/40 text-[10px] font-bold text-red-200 cursor-pointer"
                                    >
                                      IP 밴
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        prefillBanTarget({
                                          type: 'temp',
                                          ip: u.lastIp,
                                          uid: u.uid,
                                          name: u.playerName,
                                        })
                                      }
                                      className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                                    >
                                      임시 밴
                                    </button>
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
              </div>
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
                                {isRealPublicIp(user.lastIp) ? (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(user.lastIp)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono-tabular font-bold cursor-pointer"
                                  >
                                    <span>{user.lastIp}</span>
                                    <Copy className="w-3 h-3 opacity-70" />
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-white/10 text-slate-400 text-[11px] font-semibold">
                                    {user.lastIp && user.lastIp !== 'unknown'
                                      ? `${user.lastIp} (프록시/로컬)`
                                      : !canDeleteFirestorePublicRecords && user.isAuthenticated
                                        ? 'Google 관리자 로그인 필요'
                                        : '미수집 (재접속 대기)'}
                                  </span>
                                )}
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
                                {user.statsSummary && (
                                  <div className="font-mono-tabular text-[10px] text-sky-300/90">
                                    {user.statsSummary.rankScore.toLocaleString('ko-KR')} pts · 타격{' '}
                                    {user.statsSummary.totalShotsFired.toLocaleString('ko-KR')} · 완파{' '}
                                    {user.statsSummary.totalCompletedCities} ·{' '}
                                    {formatPlayTime(user.statsSummary.totalPlayTimeSec)}
                                  </div>
                                )}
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
                  <span>예약 및 송출 중인 전체 공지 ({mergedAnnouncements.length}건)</span>
                </h2>

                {mergedAnnouncements.length === 0 ? (
                  <div className="rounded-2xl bg-[#0c1322] border border-white/10 p-8 text-center text-xs text-slate-400">
                    등록된 전체 공지가 없습니다.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {mergedAnnouncements.map((ann) => {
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
                              onClick={() => void handleToggleAnnouncement(ann)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-[11px] font-bold text-slate-200 cursor-pointer"
                            >
                              {ann.active ? '중지' : '재개'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAnnouncement(ann.id)}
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

          {/* TAB 5: PUBLIC RECORDS + RANKINGS MODERATION + MAINTENANCE + AUDIT LOGS */}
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
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-sky-400" />
                      <span>최근 관리자 감사 로그 ({overview?.auditLogs.length ?? 0}건)</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => void handleClearAuditLogs()}
                      className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-slate-300 cursor-pointer"
                    >
                      로그 정리
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2 custom-scrollbar pr-1">
                    {(overview?.auditLogs || []).length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        감사 로그 내역이 없습니다.
                      </div>
                    ) : (
                      (overview?.auditLogs || []).map((log) => (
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
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Public Destruction Feed + Player Rankings Moderation */}
              <div className="xl:col-span-7 space-y-4">
                <div className="rounded-2xl bg-[#0c1322] border border-white/12 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      <span>플레이어 랭킹 통계 관리 ({rankings.length}명)</span>
                    </h2>
                    {onRefreshRankings && (
                      <button
                        type="button"
                        onClick={onRefreshRankings}
                        className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
                      >
                        랭킹 갱신
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                    {rankings.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        등록된 랭킹 데이터가 없습니다.
                      </div>
                    ) : (
                      rankings.map((rk, idx) => {
                        const tier = getRankTierInfo(rk.rankScore);
                        const canDeleteRank =
                          canDeleteFirestorePublicRecords &&
                          !rk.isFallback &&
                          rk.uid !== 'local_guest' &&
                          Boolean(onDeleteRankingRecord);
                        return (
                          <div
                            key={rk.uid}
                            className="rounded-xl bg-[#111b30] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                                <span className="font-mono-tabular text-amber-300">#{idx + 1}</span>
                                <span className="truncate">{rk.playerName}</span>
                                <span className={`text-[11px] ${tier.textClass}`}>{tier.label}</span>
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                                {rk.rankScore.toLocaleString('ko-KR')} pts · 타격{' '}
                                {rk.totalShotsFired.toLocaleString('ko-KR')} (FPS{' '}
                                {rk.totalFpsHits.toLocaleString('ko-KR')}) · 완파{' '}
                                {rk.totalCompletedCities} · 건물{' '}
                                {rk.totalDestroyedBuildings.toLocaleString('ko-KR')} ·{' '}
                                {formatPlayTime(rk.totalPlayTimeSec)}
                              </div>
                            </div>

                            {canDeleteRank && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteRankingPermanent(rk.uid, rk.playerName)
                                }
                                className="px-2.5 py-1 rounded-lg bg-red-600/25 hover:bg-red-600/45 border border-red-500/40 text-[11px] font-bold text-red-200 cursor-pointer shrink-0"
                              >
                                랭킹 삭제
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#0c1322] border border-white/12 p-5 space-y-3">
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

                  <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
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
                                onClick={() => void handleModerateRecord(recId, !isHidden)}
                                className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px] font-bold text-slate-200 cursor-pointer"
                              >
                                {isHidden ? '숨김 해제' : '로비 숨김'}
                              </button>
                              {canDeleteFirestorePublicRecords &&
                                rec.recordId &&
                                onDeleteFirestoreRecord && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteRecordPermanent(rec.recordId!)}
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
