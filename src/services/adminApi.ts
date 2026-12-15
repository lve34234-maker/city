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
const STATIC_STORE_KEY = 'k_city_static_admin_store_v1';
let memoryFallbackSessionId = '';
let cachedPublicIp: string | null = null;
let publicIpPromise: Promise<string> | null = null;

// Salted SHA-256 digests used only when running on static hosting (e.g. GitHub Pages) without /api backend
const STATIC_CODE_DIGEST =
  '9ab0a467b6307b1e1ed70b7e:406be0a3b3e64c42cc93ca1e2e2ff59d97bfa3ab33877e626f370fa870723e58';
const STATIC_PW1_DIGEST =
  '6b180539e94c078135681462:55d8e4d38be01c273d0749a3d54f17e43ca5f65db4af6289bce09e6af53be0f2';
const STATIC_PW2_DIGEST =
  '52e6ada120c073f3a9405a19:26f2a0bf7336b345fe69f93e2fff65fca1df6b9181556084c0a87cac367ed668';

interface StaticAdminStore {
  liveSessions: Record<string, LiveSessionEntry>;
  userHistory: Record<string, UserHistoryEntry>;
  bans: BanEntry[];
  announcements: GlobalAnnouncementItem[];
  maintenance: MaintenanceState;
  hiddenRecordIds: string[];
  auditLogs: AuditLogItem[];
}

function loadStaticStore(): StaticAdminStore {
  const fallback: StaticAdminStore = {
    liveSessions: {},
    userHistory: {},
    bans: [],
    announcements: [],
    maintenance: {
      enabled: false,
      message: '현재 시스템 점검 및 업데이트가 진행 중입니다. 잠시 후 다시 접속해 주세요.',
      updatedAtMs: Date.now(),
    },
    hiddenRecordIds: [],
    auditLogs: [],
  };
  try {
    const raw = localStorage.getItem(STATIC_STORE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StaticAdminStore>;
    return {
      liveSessions: parsed.liveSessions || {},
      userHistory: parsed.userHistory || {},
      bans: Array.isArray(parsed.bans) ? parsed.bans : [],
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      maintenance: parsed.maintenance || fallback.maintenance,
      hiddenRecordIds: Array.isArray(parsed.hiddenRecordIds) ? parsed.hiddenRecordIds : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return fallback;
  }
}

function saveStaticStore(store: StaticAdminStore) {
  try {
    localStorage.setItem(STATIC_STORE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

async function resolveFallbackPublicIp(): Promise<string> {
  if (cachedPublicIp) return cachedPublicIp;
  if (publicIpPromise) return publicIpPromise;
  publicIpPromise = (async () => {
    try {
      const r = await fetch('https://api.ipify.org?format=json', {
        signal: AbortSignal.timeout(2500),
      });
      if (r.ok) {
        const d = (await r.json()) as { ip?: string };
        if (d.ip) {
          cachedPublicIp = d.ip;
          return d.ip;
        }
      }
    } catch {
      // ignore fallback IP error
    }
    return 'local-client';
  })();
  return publicIpPromise;
}

async function verifySaltedSha256(input: string, saltedDigest: string): Promise<boolean> {
  const [salt, expectedHex] = saltedDigest.split(':');
  if (!salt || !expectedHex || typeof crypto === 'undefined' || !crypto.subtle) return false;
  const encoded = new TextEncoder().encode(`${salt}:${input}`);
  const digestBuf = await crypto.subtle.digest('SHA-256', encoded);
  const actualHex = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

function isStaticToken(token: string): boolean {
  return token.startsWith('static_');
}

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

const DEVICE_ID_KEY = 'k_city_runtime_device_id_v1';
let memoryFallbackDeviceId = '';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    if (!memoryFallbackDeviceId) {
      memoryFallbackDeviceId = `dm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return memoryFallbackDeviceId;
  }
}

export async function sendSessionHeartbeat(params: {
  sessionId: string;
  deviceId?: string;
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
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      return (await res.json()) as SessionHeartbeatResponse;
    }
  } catch {
    // Fall through to static/offline session fallback
  }

  const now = Date.now();
  const ip = await resolveFallbackPublicIp();
  const store = loadStaticStore();
  const accountKey = params.uid ? `uid_${params.uid}` : `guest_${params.deviceId || params.sessionId}`;
  const prevSess = store.liveSessions[params.sessionId];
  store.liveSessions[params.sessionId] = {
    sessionId: params.sessionId,
    uid: params.uid || null,
    playerName: params.playerName,
    email: params.email || null,
    isAuthenticated: params.isAuthenticated,
    ip,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : '',
    currentCity: params.currentCity,
    playMode: params.playMode,
    firstSeenAtMs: prevSess?.firstSeenAtMs || now,
    lastSeenAtMs: now,
  };
  const prevHist = store.userHistory[accountKey];
  const ips = new Set(prevHist?.ipHistory || []);
  ips.add(ip);
  store.userHistory[accountKey] = {
    accountKey,
    uid: params.uid || null,
    playerName: params.playerName,
    email: params.email || prevHist?.email || null,
    isAuthenticated: params.isAuthenticated,
    lastIp: ip,
    ipHistory: Array.from(ips).slice(-10),
    loginCount: (prevHist?.loginCount || 0) + (!prevHist || params.event === 'login' ? 1 : 0),
    firstLoginAtMs: prevHist?.firstLoginAtMs || now,
    lastLoginAtMs: params.event === 'login' ? now : prevHist?.lastLoginAtMs || now,
    lastSeenAtMs: now,
    lastCity: params.currentCity,
    lastPlayMode: params.playMode,
    isOnlineNow: true,
    activeBan: null,
  };
  saveStaticStore(store);

  const matchedBan =
    store.bans.find(
      (b) =>
        b.active &&
        (!b.expiresAtMs || b.expiresAtMs > now) &&
        ((b.targetIp && b.targetIp === ip) || (b.targetUid && params.uid && b.targetUid === params.uid))
    ) || null;

  return {
    ok: true,
    sessionId: params.sessionId,
    ip,
    serverTimeMs: now,
    banned: Boolean(matchedBan),
    banInfo: matchedBan
      ? {
          id: matchedBan.id,
          type: matchedBan.type,
          reason: matchedBan.reason,
          expiresAtMs: matchedBan.expiresAtMs,
          createdAtMs: matchedBan.createdAtMs,
        }
      : null,
    kicked: false,
    kickReason: null,
    announcements: store.announcements.filter(
      (a) => a.active && a.scheduledAtMs <= now && (!a.expiresAtMs || a.expiresAtMs > now)
    ),
    directNotices: [],
    maintenance: store.maintenance,
    hiddenRecordIds: store.hiddenRecordIds,
  };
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
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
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
    }
  } catch {
    // Backend unavailable (static hosting / offline) — use WebCrypto digest fallback below
  }

  const [codeOk, pw1Ok, pw2Ok] = await Promise.all([
    verifySaltedSha256(params.accessCode.trim(), STATIC_CODE_DIGEST),
    verifySaltedSha256(params.password1, STATIC_PW1_DIGEST),
    verifySaltedSha256(params.password2, STATIC_PW2_DIGEST),
  ]);

  if (!codeOk || !pw1Ok || !pw2Ok) {
    return {
      ok: false,
      error: !pw1Ok && !pw2Ok
        ? '1차 및 2번째 비밀번호가 일치하지 않습니다.'
        : !pw1Ok
          ? '1차 비밀번호가 일치하지 않습니다.'
          : !pw2Ok
            ? '2번째 비밀번호가 일치하지 않습니다.'
            : '접근 코드가 일치하지 않습니다.',
    };
  }

  const expiresAtMs = Date.now() + 4 * 60 * 60 * 1000;
  return {
    ok: true,
    token: `static_${Date.now().toString(36)}`,
    expiresAtMs,
  };
}

export async function logoutAdminConsole(token: string): Promise<void> {
  if (isStaticToken(token)) return;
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

export async function fetchAdminOverview(token: string): Promise<AdminOverviewData> {
  if (!isStaticToken(token)) {
    return adminRequest<AdminOverviewData>(token, '/api/admin/overview', {
      method: 'GET',
    });
  }
  const now = Date.now();
  const store = loadStaticStore();
  const liveSessions = Object.values(store.liveSessions).filter(
    (s) => now - s.lastSeenAtMs <= 45_000
  );
  const liveKeys = new Set(
    liveSessions.map((s) => (s.uid ? `uid_${s.uid}` : `guest_${s.sessionId}`))
  );
  const userHistory = Object.values(store.userHistory).map((u) => {
    const activeBan =
      store.bans.find(
        (b) =>
          b.active &&
          (!b.expiresAtMs || b.expiresAtMs > now) &&
          ((b.targetIp && b.targetIp === u.lastIp) || (b.targetUid && u.uid && b.targetUid === u.uid))
      ) || null;
    return {
      ...u,
      isOnlineNow: liveKeys.has(u.accountKey),
      activeBan: activeBan
        ? {
            id: activeBan.id,
            type: activeBan.type,
            reason: activeBan.reason,
            expiresAtMs: activeBan.expiresAtMs,
          }
        : null,
    };
  });
  return {
    ok: true,
    serverTimeMs: now,
    liveSessions,
    userHistory,
    bans: store.bans,
    announcements: store.announcements,
    maintenance: store.maintenance,
    hiddenRecordIds: store.hiddenRecordIds,
    auditLogs: store.auditLogs,
  };
}

export async function createAdminBan(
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
  if (!isStaticToken(token)) {
    return adminRequest(token, '/api/admin/bans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  const now = Date.now();
  const store = loadStaticStore();
  const ban: BanEntry = {
    id: `ban_${now}_${Math.random().toString(36).slice(2, 6)}`,
    type: payload.type,
    targetIp: payload.targetIp || null,
    targetUid: payload.targetUid || null,
    targetName: payload.targetName || null,
    reason: payload.reason || '관리자 제재 조치',
    active: true,
    createdAtMs: now,
    expiresAtMs:
      payload.expiresAtMs ||
      (payload.durationMinutes ? now + payload.durationMinutes * 60_000 : null),
    unbannedAtMs: null,
    createdByIp: cachedPublicIp || 'local-admin',
  };
  store.bans.unshift(ban);
  saveStaticStore(store);
  return { ok: true, ban };
}

export async function revokeAdminBan(token: string, banId: string): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, `/api/admin/bans/${encodeURIComponent(banId)}/unban`, {
      method: 'POST',
    });
  }
  const store = loadStaticStore();
  const b = store.bans.find((item) => item.id === banId);
  if (b) {
    b.active = false;
    b.unbannedAtMs = Date.now();
    saveStaticStore(store);
  }
  return { ok: true };
}

export async function deleteAdminBanRecord(
  token: string,
  banId: string
): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, `/api/admin/bans/${encodeURIComponent(banId)}`, {
      method: 'DELETE',
    });
  }
  const store = loadStaticStore();
  store.bans = store.bans.filter((b) => b.id !== banId);
  saveStaticStore(store);
  return { ok: true };
}

export async function kickLiveSession(
  token: string,
  sessionId: string,
  reason?: string
): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, `/api/admin/sessions/${encodeURIComponent(sessionId)}/kick`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }
  const store = loadStaticStore();
  delete store.liveSessions[sessionId];
  saveStaticStore(store);
  return { ok: true };
}

export async function sendDirectSessionNotice(
  token: string,
  payload: {
    targetSessionId?: string | null;
    targetUid?: string | null;
    targetIp?: string | null;
    message: string;
  }
): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, '/api/admin/sessions/notice', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  return { ok: true };
}

export async function createAdminAnnouncement(
  token: string,
  payload: {
    title: string;
    message: string;
    severity: NoticeSeverity;
    scheduledAtMs?: number;
    durationMinutes?: number;
  }
): Promise<{ ok: boolean; announcement: GlobalAnnouncementItem }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, '/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  const now = Date.now();
  const scheduledAtMs = payload.scheduledAtMs || now;
  const ann: GlobalAnnouncementItem = {
    id: `ann_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: payload.title,
    message: payload.message,
    severity: payload.severity,
    active: true,
    createdAtMs: now,
    scheduledAtMs,
    expiresAtMs: payload.durationMinutes ? scheduledAtMs + payload.durationMinutes * 60_000 : null,
  };
  const store = loadStaticStore();
  store.announcements.unshift(ann);
  saveStaticStore(store);
  return { ok: true, announcement: ann };
}

export async function updateAdminAnnouncement(
  token: string,
  id: string,
  payload: { active?: boolean; scheduledAtMs?: number }
): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, `/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }
  const store = loadStaticStore();
  const ann = store.announcements.find((a) => a.id === id);
  if (ann) {
    if (typeof payload.active === 'boolean') ann.active = payload.active;
    if (typeof payload.scheduledAtMs === 'number') ann.scheduledAtMs = payload.scheduledAtMs;
    saveStaticStore(store);
  }
  return { ok: true };
}

export async function deleteAdminAnnouncement(
  token: string,
  id: string
): Promise<{ ok: boolean }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, `/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
  const store = loadStaticStore();
  store.announcements = store.announcements.filter((a) => a.id !== id);
  saveStaticStore(store);
  return { ok: true };
}

export async function updateMaintenanceMode(
  token: string,
  payload: { enabled: boolean; message: string }
): Promise<{ ok: boolean; maintenance: MaintenanceState }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, '/api/admin/maintenance', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  const store = loadStaticStore();
  store.maintenance = {
    enabled: payload.enabled,
    message: payload.message,
    updatedAtMs: Date.now(),
  };
  saveStaticStore(store);
  return { ok: true, maintenance: store.maintenance };
}

export async function moderatePublicRecordVisibility(
  token: string,
  recordId: string,
  hide: boolean
): Promise<{ ok: boolean; hiddenRecordIds: string[] }> {
  if (!isStaticToken(token)) {
    return adminRequest(token, '/api/admin/records/hide', {
      method: 'POST',
      body: JSON.stringify({ recordId, hide }),
    });
  }
  const store = loadStaticStore();
  const next = new Set(store.hiddenRecordIds);
  if (hide) next.add(recordId);
  else next.delete(recordId);
  store.hiddenRecordIds = Array.from(next);
  saveStaticStore(store);
  return { ok: true, hiddenRecordIds: store.hiddenRecordIds };
}
