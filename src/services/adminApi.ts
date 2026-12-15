export type BanType = 'ip' | 'account' | 'temp';
export type NoticeSeverity = 'info' | 'warning' | 'critical';

export interface ActiveBanInfo {
  id: string;
  type: BanType;
  reason: string;
  expiresAtMs: number | null;
  createdAtMs: number;
}

export interface GlobalAnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  active: boolean;
  createdAtMs: number;
  scheduledAtMs: number;
  expiresAtMs: number | null;
}

export interface DirectNoticeItem {
  id: string;
  message: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAtMs: number;
}

export interface SessionHeartbeatResponse {
  ok: boolean;
  sessionId: string;
  ip: string;
  serverTimeMs: number;
  banned: boolean;
  banInfo: ActiveBanInfo | null;
  kicked: boolean;
  kickReason: string | null;
  announcements: GlobalAnnouncementItem[];
  directNotices: DirectNoticeItem[];
  maintenance: MaintenanceState;
  hiddenRecordIds: string[];
}

export interface LiveSessionEntry {
  sessionId: string;
  uid: string | null;
  playerName: string;
  email: string | null;
  isAuthenticated: boolean;
  ip: string;
  userAgent: string;
  currentCity: string;
  playMode: string;
  firstSeenAtMs: number;
  lastSeenAtMs: number;
}

export interface UserHistoryEntry {
  accountKey: string;
  uid: string | null;
  playerName: string;
  email: string | null;
  isAuthenticated: boolean;
  lastIp: string;
  ipHistory: string[];
  loginCount: number;
  firstLoginAtMs: number;
  lastLoginAtMs: number;
  lastSeenAtMs: number;
  lastCity: string;
  lastPlayMode: string;
  isOnlineNow: boolean;
  activeBan: {
    id: string;
    type: BanType;
    reason: string;
    expiresAtMs: number | null;
  } | null;
}

export interface BanEntry {
  id: string;
  type: BanType;
  targetIp: string | null;
  targetUid: string | null;
  targetName: string | null;
  reason: string;
  active: boolean;
  createdAtMs: number;
  expiresAtMs: number | null;
  unbannedAtMs: number | null;
  createdByIp: string;
}

export interface AuditLogItem {
  id: string;
  action: string;
  detail: string;
  actorIp: string;
  createdAtMs: number;
}

export interface AdminOverviewData {
  ok: boolean;
  serverTimeMs: number;
  liveSessions: LiveSessionEntry[];
  userHistory: UserHistoryEntry[];
  bans: BanEntry[];
  announcements: GlobalAnnouncementItem[];
  maintenance: MaintenanceState;
  hiddenRecordIds: string[];
  auditLogs: AuditLogItem[];
}

const SESSION_ID_KEY = 'k_city_runtime_session_id_v1';
let memoryFallbackSessionId = '';

export function getOrCreateRuntimeSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    if (!memoryFallbackSessionId) {
      memoryFallbackSessionId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return memoryFallbackSessionId;
  }
}

export async function sendSessionHeartbeat(params: {
  sessionId: string;
  uid?: string | null;
  email?: string | null;
  playerName: string;
  isAuthenticated: boolean;
  currentCity: string;
  playMode: string;
  event?: 'login' | 'ping';
}): Promise<SessionHeartbeatResponse | null> {
  try {
    const res = await fetch('/api/session/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return (await res.json()) as SessionHeartbeatResponse;
  } catch {
    return null;
  }
}

export function sendSessionLeaveBeacon(sessionId: string): void {
  try {
    const payload = JSON.stringify({ sessionId });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(
        '/api/session/leave',
        new Blob([payload], { type: 'application/json' })
      );
    } else {
      void fetch('/api/session/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      });
    }
  } catch {
    // ignore unload errors
  }
}

export async function loginAdminConsole(params: {
  accessCode: string;
  password1: string;
  password2: string;
}): Promise<{ ok: boolean; token?: string; expiresAtMs?: number; error?: string }> {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      token?: string;
      expiresAtMs?: number;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.token) {
      return {
        ok: false,
        error: data.error || '관리자 비밀번호 인증에 실패했습니다.',
      };
    }
    return { ok: true, token: data.token, expiresAtMs: data.expiresAtMs };
  } catch {
    return { ok: false, error: '관리자 인증 서버에 연결할 수 없습니다.' };
  }
}

export async function logoutAdminConsole(token: string): Promise<void> {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore
  }
}

async function adminRequest<T>(
  token: string,
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `요청 처리에 실패했습니다. (${res.status})`);
  }
  return data;
}

export function fetchAdminOverview(token: string): Promise<AdminOverviewData> {
  return adminRequest<AdminOverviewData>(token, '/api/admin/overview', {
    method: 'GET',
  });
}

export function createAdminBan(
  token: string,
  payload: {
    type: BanType;
    targetIp?: string | null;
    targetUid?: string | null;
    targetName?: string | null;
    reason?: string;
    durationMinutes?: number;
    expiresAtMs?: number;
  }
): Promise<{ ok: boolean; ban: BanEntry }> {
  return adminRequest(token, '/api/admin/bans', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeAdminBan(token: string, banId: string): Promise<{ ok: boolean }> {
  return adminRequest(token, `/api/admin/bans/${encodeURIComponent(banId)}/unban`, {
    method: 'POST',
  });
}

export function deleteAdminBanRecord(token: string, banId: string): Promise<{ ok: boolean }> {
  return adminRequest(token, `/api/admin/bans/${encodeURIComponent(banId)}`, {
    method: 'DELETE',
  });
}

export function kickLiveSession(
  token: string,
  sessionId: string,
  reason?: string
): Promise<{ ok: boolean }> {
  return adminRequest(token, `/api/admin/sessions/${encodeURIComponent(sessionId)}/kick`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function sendDirectSessionNotice(
  token: string,
  payload: {
    targetSessionId?: string | null;
    targetUid?: string | null;
    targetIp?: string | null;
    message: string;
  }
): Promise<{ ok: boolean }> {
  return adminRequest(token, '/api/admin/sessions/notice', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createAdminAnnouncement(
  token: string,
  payload: {
    title: string;
    message: string;
    severity: NoticeSeverity;
    scheduledAtMs?: number;
    durationMinutes?: number;
  }
): Promise<{ ok: boolean; announcement: GlobalAnnouncementItem }> {
  return adminRequest(token, '/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminAnnouncement(
  token: string,
  id: string,
  payload: { active?: boolean; scheduledAtMs?: number }
): Promise<{ ok: boolean }> {
  return adminRequest(token, `/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminAnnouncement(token: string, id: string): Promise<{ ok: boolean }> {
  return adminRequest(token, `/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function updateMaintenanceMode(
  token: string,
  payload: { enabled: boolean; message: string }
): Promise<{ ok: boolean; maintenance: MaintenanceState }> {
  return adminRequest(token, '/api/admin/maintenance', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function moderatePublicRecordVisibility(
  token: string,
  recordId: string,
  hide: boolean
): Promise<{ ok: boolean; hiddenRecordIds: string[] }> {
  return adminRequest(token, '/api/admin/records/hide', {
    method: 'POST',
    body: JSON.stringify({ recordId, hide }),
  });
}
