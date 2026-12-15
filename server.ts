import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Salted scrypt digests for default admin entry verification (no plaintext secrets in source)
const DEFAULT_CODE_DIGEST =
  'da6b96e06738d03ec5c1f70eb73b86ad:e090cbc9a62f510b9fc1ed227aa961bcc8414e59e730fafc2521f6c0f63a9cfa';
const DEFAULT_PW1_DIGEST =
  '3115abe8a24bd04158574c46d0645e4f:11f3f2034e885829a0b5dc2596fd8f1b85af7c6aae88f8c159d58348f6a58372';
const DEFAULT_PW2_DIGEST =
  '78f2673cdc6a7c0b5168aa8a3b24ca42:374a9958864b0ae36ecef81517d6d82bc9181c22ffb80fe0f6c2ea68c7fdcc58';

const ENV_ADMIN_SIGNING_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.ADMIN_SESSION_SECRET, 'utf8')
    : null;

const STORE_FILE_PATH = path.join(os.tmpdir(), 'kcity_destruction_admin_state_v1.json');
const LIVE_SESSION_TTL_MS = 90_000;
const ADMIN_TOKEN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

type BanType = 'ip' | 'account' | 'temp';
type NoticeSeverity = 'info' | 'warning' | 'critical';

interface SessionStatsSummary {
  totalShotsFired: number;
  totalFpsHits: number;
  totalCompletedCities: number;
  totalDestroyedBuildings: number;
  totalPlayTimeSec: number;
  rankScore: number;
}

interface LiveSessionRecord {
  sessionId: string;
  deviceId: string;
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
  statsSummary?: SessionStatsSummary;
}

interface UserHistoryRecord {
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
  statsSummary?: SessionStatsSummary;
}

interface BanRecord {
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

interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  active: boolean;
  createdAtMs: number;
  scheduledAtMs: number;
  expiresAtMs: number | null;
}

interface DirectNoticeRecord {
  id: string;
  targetSessionId: string | null;
  targetUid: string | null;
  targetIp: string | null;
  message: string;
  createdAtMs: number;
  expiresAtMs: number;
}

interface KickedSessionInfo {
  kickedAtMs: number;
  reason: string;
}

interface AuditLogEntry {
  id: string;
  action: string;
  detail: string;
  actorIp: string;
  createdAtMs: number;
}

interface PersistedAdminState {
  sessionSecret?: string;
  userHistory: Record<string, UserHistoryRecord>;
  bans: BanRecord[];
  announcements: AnnouncementRecord[];
  maintenance: {
    enabled: boolean;
    message: string;
    updatedAtMs: number;
  };
  hiddenRecordIds: string[];
  auditLogs: AuditLogEntry[];
}

function loadPersistedState(): PersistedAdminState {
  const fallback: PersistedAdminState = {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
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
    if (!fs.existsSync(STORE_FILE_PATH)) return fallback;
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedAdminState>;
    return {
      sessionSecret:
        typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32
          ? parsed.sessionSecret
          : fallback.sessionSecret,
      userHistory:
        parsed.userHistory && typeof parsed.userHistory === 'object' ? parsed.userHistory : {},
      bans: Array.isArray(parsed.bans) ? parsed.bans : [],
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      maintenance:
        parsed.maintenance && typeof parsed.maintenance === 'object'
          ? {
              enabled: Boolean(parsed.maintenance.enabled),
              message:
                typeof parsed.maintenance.message === 'string' && parsed.maintenance.message.trim()
                  ? parsed.maintenance.message.slice(0, 300)
                  : fallback.maintenance.message,
              updatedAtMs: Number(parsed.maintenance.updatedAtMs || Date.now()),
            }
          : fallback.maintenance,
      hiddenRecordIds: Array.isArray(parsed.hiddenRecordIds)
        ? parsed.hiddenRecordIds.filter((id): id is string => typeof id === 'string').slice(0, 200)
        : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs.slice(0, 120) : [],
    };
  } catch {
    return fallback;
  }
}

let stateSaveTimer: ReturnType<typeof setTimeout> | null = null;
function saveStateNow(state: PersistedAdminState) {
  try {
    const tmpPath = `${STORE_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
    fs.renameSync(tmpPath, STORE_FILE_PATH);
  } catch {
    // non-fatal persistence fallback
  }
}

function scheduleSaveState(state: PersistedAdminState) {
  if (stateSaveTimer) return;
  stateSaveTimer = setTimeout(() => {
    stateSaveTimer = null;
    saveStateNow(state);
  }, 400);
}

function normalizeSingleIpToken(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return 'unknown';
  let candidate = raw.trim();
  if (!candidate || candidate.toLowerCase() === 'unknown') return 'unknown';
  if (candidate.startsWith('"') && candidate.endsWith('"')) {
    candidate = candidate.slice(1, -1).trim();
  }
  if (candidate.startsWith('[') && candidate.includes(']')) {
    candidate = candidate.slice(1, candidate.indexOf(']'));
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }
  if (candidate === '::1') {
    candidate = '127.0.0.1';
  }
  candidate = candidate.slice(0, 64);
  if (!candidate || !/^[0-9a-fA-F:.]{3,64}$/.test(candidate)) {
    return 'unknown';
  }
  return candidate;
}

function isLoopbackOrPrivateIp(ip: string): boolean {
  if (!ip) return true;
  const lower = ip.trim().toLowerCase();
  return (
    !lower ||
    lower === 'unknown' ||
    lower === 'local-client' ||
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('127.') ||
    lower.startsWith('10.') ||
    lower.startsWith('192.168.') ||
    lower.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(lower) ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  );
}

function collectHeaderIpCandidates(req: Request): string[] {
  const candidates: string[] = [];
  const pushRaw = (raw: string | undefined | null) => {
    if (!raw || typeof raw !== 'string') return;
    for (const part of raw.split(',')) {
      const normalized = normalizeSingleIpToken(part);
      if (normalized !== 'unknown') {
        candidates.push(normalized);
      }
    }
  };

  const headerKeys = [
    'cf-connecting-ip',
    'true-client-ip',
    'fastly-client-ip',
    'x-client-ip',
    'x-forwarded-for',
    'x-real-ip',
  ] as const;

  for (const key of headerKeys) {
    const val = req.headers[key];
    if (typeof val === 'string') {
      pushRaw(val);
    } else if (Array.isArray(val)) {
      for (const item of val) pushRaw(item);
    }
  }

  const forwarded = req.headers.forwarded;
  const forwardedList = Array.isArray(forwarded) ? forwarded : forwarded ? [forwarded] : [];
  for (const fwd of forwardedList) {
    const matches = fwd.matchAll(/for=([^;,\s]+)/gi);
    for (const m of matches) {
      pushRaw(m[1]);
    }
  }

  if (Array.isArray(req.ips)) {
    for (const item of req.ips) pushRaw(item);
  }
  pushRaw(req.ip);
  pushRaw(req.socket.remoteAddress);

  return candidates;
}

function extractClientIp(req: Request): string {
  const candidates = collectHeaderIpCandidates(req);
  const publicIp = candidates.find((c) => !isLoopbackOrPrivateIp(c));
  if (publicIp) return publicIp;
  return candidates[0] || '127.0.0.1';
}

function safeCompareString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifySecretWithDigest(
  input: string,
  envOverride: string | undefined,
  saltedScryptDigest: string
): boolean {
  if (typeof input !== 'string' || !input) return false;
  if (envOverride && envOverride.length > 0) {
    return safeCompareString(input, envOverride);
  }
  const [salt, expectedHex] = saltedScryptDigest.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(input, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

interface AdminTokenPayload {
  jti: string;
  iat: number;
  exp: number;
  role: 'admin';
}

const revokedAdminTokens = new Map<string, number>();

function issueAdminToken(signingSecret: Buffer): { token: string; expiresAtMs: number } {
  const now = Date.now();
  const expiresAtMs = now + ADMIN_TOKEN_TTL_MS;
  const payload: AdminTokenPayload = {
    jti: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: expiresAtMs,
    role: 'admin',
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', signingSecret)
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAtMs };
}

function verifyAdminToken(token: string, signingSecret: Buffer): AdminTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', signingSecret)
    .update(encodedPayload)
    .digest('base64url');
  if (!safeCompareString(sig, expectedSig)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as AdminTokenPayload;
    if (payload.role !== 'admin' || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      return null;
    }
    if (revokedAdminTokens.has(payload.jti)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));

  const persisted = loadPersistedState();
  const signingSecret =
    ENV_ADMIN_SIGNING_SECRET || Buffer.from(persisted.sessionSecret || 'default_dev_secret', 'utf8');
  saveStateNow(persisted);
  const liveSessions = new Map<string, LiveSessionRecord>();
  const sessionAccounts = new Map<string, string>(); // sessionId -> last accountKey
  const kickedSessions = new Map<string, KickedSessionInfo>();
  const directNotices: DirectNoticeRecord[] = [];
  const loginAttemptsByIp = new Map<string, { count: number; windowStartMs: number }>();

  const pushAudit = (action: string, detail: string, actorIp: string) => {
    persisted.auditLogs.unshift({
      id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      action: action.slice(0, 48),
      detail: detail.slice(0, 240),
      actorIp,
      createdAtMs: Date.now(),
    });
    if (persisted.auditLogs.length > 100) {
      persisted.auditLogs.length = 100;
    }
    scheduleSaveState(persisted);
  };

  const pruneAndExpire = () => {
    const now = Date.now();
    for (const [sid, sess] of liveSessions.entries()) {
      if (now - sess.lastSeenAtMs > LIVE_SESSION_TTL_MS) {
        liveSessions.delete(sid);
      }
    }
    let changed = false;
    for (const ban of persisted.bans) {
      if (ban.active && ban.expiresAtMs !== null && ban.expiresAtMs <= now) {
        ban.active = false;
        changed = true;
      }
    }
    for (const [jti, exp] of revokedAdminTokens.entries()) {
      if (exp <= now) revokedAdminTokens.delete(jti);
    }
    for (const [sid, info] of kickedSessions.entries()) {
      if (now - info.kickedAtMs > 10 * 60 * 1000) {
        kickedSessions.delete(sid);
      }
    }
    for (let i = directNotices.length - 1; i >= 0; i--) {
      if (directNotices[i].expiresAtMs <= now) {
        directNotices.splice(i, 1);
      }
    }
    if (changed) scheduleSaveState(persisted);
  };

  const findActiveBan = (
    ip: string,
    uid: string | null,
    ipHistory: string[] = []
  ): BanRecord | null => {
    const now = Date.now();
    const candidateIps = new Set<string>(ipHistory.filter((x) => x && x !== 'unknown'));
    if (ip && ip !== 'unknown') candidateIps.add(ip);

    for (const ban of persisted.bans) {
      if (!ban.active) continue;
      if (ban.expiresAtMs !== null && ban.expiresAtMs <= now) {
        ban.active = false;
        scheduleSaveState(persisted);
        continue;
      }
      if (ban.targetIp && candidateIps.has(ban.targetIp)) {
        return ban;
      }
      if (ban.targetUid && uid && ban.targetUid === uid) {
        return ban;
      }
    }
    return null;
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const payload = verifyAdminToken(token, signingSecret);
    if (!payload) {
      res.status(401).json({ ok: false, error: '관리자 인증이 만료되었거나 유효하지 않습니다.' });
      return;
    }
    (req as Request & { adminPayload?: AdminTokenPayload }).adminPayload = payload;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/client-ip', (req, res) => {
    res.json({ ok: true, ip: extractClientIp(req) });
  });

  // Public runtime heartbeat & IP / Ban / Announcement feed
  app.post('/api/session/heartbeat', (req, res) => {
    pruneAndExpire();
    const now = Date.now();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const serverIp = extractClientIp(req);
    const rawReported =
      typeof body.reportedPublicIp === 'string' ? normalizeSingleIpToken(body.reportedPublicIp) : 'unknown';
    const reportedIp =
      rawReported !== 'unknown' && !isLoopbackOrPrivateIp(rawReported) ? rawReported : null;
    const rawSessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const tempIpForSid = isLoopbackOrPrivateIp(serverIp) && reportedIp ? reportedIp : serverIp;
    const sessionId = /^[a-zA-Z0-9_-]{4,80}$/.test(rawSessionId)
      ? rawSessionId
      : `sess_${crypto.createHash('sha1').update(`${tempIpForSid}_${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 16)}`;

    const rawDeviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const deviceId = /^[a-zA-Z0-9_-]{4,80}$/.test(rawDeviceId) ? rawDeviceId : sessionId;

    const uid =
      typeof body.uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(body.uid.trim())
        ? body.uid.trim()
        : null;
    const isAuthenticated = Boolean(body.isAuthenticated && uid);
    const rawName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
    const playerName = (rawName || (isAuthenticated ? '지휘관' : '게스트')).slice(0, 32);
    const email =
      isAuthenticated && typeof body.email === 'string' && body.email.includes('@')
        ? body.email.trim().slice(0, 120)
        : null;
    const currentCity =
      typeof body.currentCity === 'string' && body.currentCity.trim()
        ? body.currentCity.trim().slice(0, 80)
        : '서울특별시';
    const playMode =
      typeof body.playMode === 'string' && body.playMode.trim()
        ? body.playMode.trim().slice(0, 32)
        : 'destruction';
    const explicitLoginEvent = Boolean(body.event === 'login');
    const rawStats =
      body.statsSummary && typeof body.statsSummary === 'object'
        ? (body.statsSummary as Record<string, unknown>)
        : null;
    const clampStat = (v: unknown, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
    const incomingStats: SessionStatsSummary | undefined = rawStats
      ? {
          totalShotsFired: clampStat(rawStats.totalShotsFired, 100_000_000),
          totalFpsHits: clampStat(rawStats.totalFpsHits, 100_000_000),
          totalCompletedCities: clampStat(rawStats.totalCompletedCities, 1_000_000),
          totalDestroyedBuildings: clampStat(rawStats.totalDestroyedBuildings, 100_000_000),
          totalPlayTimeSec: clampStat(rawStats.totalPlayTimeSec, 100_000_000),
          rankScore: clampStat(rawStats.rankScore, 2_000_000_000),
        }
      : undefined;

    const prevSession = liveSessions.get(sessionId);
    const accountKey = uid ? `uid_${uid}` : `guest_${deviceId}`;
    const prevAccountForSession = sessionAccounts.get(sessionId);
    const isNewSessionOrAccountSwitch = prevAccountForSession !== accountKey;
    sessionAccounts.set(sessionId, accountKey);

    const prevHist = persisted.userHistory[accountKey];
    const prevPublicIp =
      prevHist?.lastIp && !isLoopbackOrPrivateIp(prevHist.lastIp)
        ? prevHist.lastIp
        : (prevHist?.ipHistory || []).find((x) => !isLoopbackOrPrivateIp(x)) || null;
    const ip =
      reportedIp && isLoopbackOrPrivateIp(serverIp)
        ? reportedIp
        : !isLoopbackOrPrivateIp(serverIp)
          ? serverIp
          : prevPublicIp || prevSession?.ip || serverIp;
    const mergedStats: SessionStatsSummary | undefined =
      incomingStats || prevHist?.statsSummary
        ? {
            totalShotsFired: Math.max(
              incomingStats?.totalShotsFired || 0,
              prevHist?.statsSummary?.totalShotsFired || 0
            ),
            totalFpsHits: Math.max(
              incomingStats?.totalFpsHits || 0,
              prevHist?.statsSummary?.totalFpsHits || 0
            ),
            totalCompletedCities: Math.max(
              incomingStats?.totalCompletedCities || 0,
              prevHist?.statsSummary?.totalCompletedCities || 0
            ),
            totalDestroyedBuildings: Math.max(
              incomingStats?.totalDestroyedBuildings || 0,
              prevHist?.statsSummary?.totalDestroyedBuildings || 0
            ),
            totalPlayTimeSec: Math.max(
              incomingStats?.totalPlayTimeSec || 0,
              prevHist?.statsSummary?.totalPlayTimeSec || 0
            ),
            rankScore: Math.max(
              incomingStats?.rankScore || 0,
              prevHist?.statsSummary?.rankScore || 0
            ),
          }
        : undefined;

    const existingKick = kickedSessions.get(sessionId);
    if (!existingKick) {
      liveSessions.set(sessionId, {
        sessionId,
        deviceId,
        uid,
        playerName,
        email,
        isAuthenticated,
        ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 160),
        currentCity,
        playMode,
        firstSeenAtMs: prevSession?.firstSeenAtMs || now,
        lastSeenAtMs: now,
        statsSummary: mergedStats,
      });
    } else {
      liveSessions.delete(sessionId);
    }

    const resolvedLastIp = !isLoopbackOrPrivateIp(ip)
      ? ip
      : prevPublicIp || (ip !== 'unknown' ? ip : prevHist?.lastIp || 'unknown');
    const ipSet = new Set<string>(
      (prevHist?.ipHistory || []).filter((x) => x && x !== 'unknown' && !isLoopbackOrPrivateIp(x))
    );
    if (resolvedLastIp !== 'unknown' && !isLoopbackOrPrivateIp(resolvedLastIp)) {
      ipSet.delete(resolvedLastIp);
      ipSet.add(resolvedLastIp);
    } else if (ipSet.size === 0 && resolvedLastIp !== 'unknown') {
      ipSet.add(resolvedLastIp);
    }
    const nextIpHistory = Array.from(ipSet).slice(-15);

    const shouldIncrementLogin = !prevHist || isNewSessionOrAccountSwitch || explicitLoginEvent;
    persisted.userHistory[accountKey] = {
      accountKey,
      uid,
      playerName,
      email: email || prevHist?.email || null,
      isAuthenticated: isAuthenticated || Boolean(prevHist?.isAuthenticated && uid),
      lastIp: resolvedLastIp,
      ipHistory: nextIpHistory,
      loginCount: (prevHist?.loginCount || 0) + (shouldIncrementLogin ? 1 : 0),
      firstLoginAtMs: prevHist?.firstLoginAtMs || now,
      lastLoginAtMs: shouldIncrementLogin ? now : prevHist?.lastLoginAtMs || now,
      lastSeenAtMs: now,
      lastCity: currentCity,
      lastPlayMode: playMode,
      statsSummary: mergedStats,
    };
    scheduleSaveState(persisted);

    const matchedBan = findActiveBan(ip, uid);
    const activeAnnouncements = persisted.announcements
      .filter((a) => a.active && a.scheduledAtMs <= now && (!a.expiresAtMs || a.expiresAtMs > now))
      .sort((a, b) => b.scheduledAtMs - a.scheduledAtMs)
      .slice(0, 10);

    const matchingDirectNotices = directNotices.filter(
      (n) =>
        n.expiresAtMs > now &&
        ((n.targetSessionId && n.targetSessionId === sessionId) ||
          (n.targetUid && uid && n.targetUid === uid) ||
          (n.targetIp && ip !== 'unknown' && n.targetIp === ip))
    );

    res.json({
      ok: true,
      sessionId,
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
      kicked: Boolean(existingKick),
      kickReason: existingKick?.reason || null,
      announcements: activeAnnouncements,
      directNotices: matchingDirectNotices,
      maintenance: persisted.maintenance,
      hiddenRecordIds: persisted.hiddenRecordIds,
    });
  });

  app.post('/api/session/leave', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sid = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    if (sid) {
      liveSessions.delete(sid);
    }
    res.json({ ok: true });
  });

  // Admin 2-step password verification
  app.post('/api/admin/login', (req, res) => {
    const now = Date.now();
    const ip = extractClientIp(req);

    const attempts = loginAttemptsByIp.get(ip);
    if (attempts && now - attempts.windowStartMs < 5 * 60 * 1000 && attempts.count >= 12) {
      res.status(429).json({
        ok: false,
        error: '인증 시도 횟수가 초과되었습니다. 5분 후 다시 시도해 주세요.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const accessCode = typeof body.accessCode === 'string' ? body.accessCode.trim() : '';
    const password1 = typeof body.password1 === 'string' ? body.password1 : '';
    const password2 = typeof body.password2 === 'string' ? body.password2 : '';

    const codeValid = verifySecretWithDigest(
      accessCode,
      process.env.ADMIN_ACCESS_CODE,
      DEFAULT_CODE_DIGEST
    );
    const pw1Valid = verifySecretWithDigest(
      password1,
      process.env.ADMIN_PASSWORD_1,
      DEFAULT_PW1_DIGEST
    );
    const pw2Valid = verifySecretWithDigest(
      password2,
      process.env.ADMIN_PASSWORD_2,
      DEFAULT_PW2_DIGEST
    );

    if (!codeValid || !pw1Valid || !pw2Valid) {
      const nextCount =
        attempts && now - attempts.windowStartMs < 5 * 60 * 1000 ? attempts.count + 1 : 1;
      loginAttemptsByIp.set(ip, {
        count: nextCount,
        windowStartMs:
          attempts && now - attempts.windowStartMs < 5 * 60 * 1000 ? attempts.windowStartMs : now,
      });
      pushAudit('ADMIN_LOGIN_FAILED', `Failed admin password attempt (${nextCount})`, ip);
      res.status(401).json({
        ok: false,
        error: !pw1Valid && !pw2Valid
          ? '1차 및 2번째 비밀번호가 일치하지 않습니다.'
          : !pw1Valid
            ? '1차 비밀번호가 일치하지 않습니다.'
            : !pw2Valid
              ? '2번째 비밀번호가 일치하지 않습니다.'
              : '접근 코드가 일치하지 않습니다.',
      });
      return;
    }

    loginAttemptsByIp.delete(ip);
    const { token, expiresAtMs } = issueAdminToken(signingSecret);
    pushAudit('ADMIN_LOGIN', '관리자 콘솔 접속 인증 성공', ip);
    saveStateNow(persisted);
    res.json({ ok: true, token, expiresAtMs });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const adminPayload = (req as Request & { adminPayload?: AdminTokenPayload }).adminPayload;
    if (adminPayload) {
      revokedAdminTokens.set(adminPayload.jti, adminPayload.exp);
    }
    pushAudit('ADMIN_LOGOUT', '관리자 콘솔 로그아웃', extractClientIp(req));
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    pruneAndExpire();
    const now = Date.now();
    const liveList = Array.from(liveSessions.values()).sort(
      (a, b) => b.lastSeenAtMs - a.lastSeenAtMs
    );
    const onlineAccountKeys = new Set(
      liveList.map((s) => (s.uid ? `uid_${s.uid}` : `guest_${s.deviceId}`))
    );

    const historyList = Object.values(persisted.userHistory)
      .map((u) => {
        const ban = findActiveBan(u.lastIp, u.uid, u.ipHistory || []);
        return {
          ...u,
          isOnlineNow: onlineAccountKeys.has(u.accountKey),
          activeBan: ban
            ? {
                id: ban.id,
                type: ban.type,
                reason: ban.reason,
                expiresAtMs: ban.expiresAtMs,
              }
            : null,
        };
      })
      .sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);

    const bansList = [...persisted.bans].sort((a, b) => b.createdAtMs - a.createdAtMs);
    const announcementsList = [...persisted.announcements].sort(
      (a, b) => b.scheduledAtMs - a.scheduledAtMs
    );

    res.json({
      ok: true,
      mode: 'server',
      serverTimeMs: now,
      liveSessions: liveList,
      userHistory: historyList,
      bans: bansList,
      announcements: announcementsList,
      maintenance: persisted.maintenance,
      hiddenRecordIds: persisted.hiddenRecordIds,
      auditLogs: persisted.auditLogs.slice(0, 60),
    });
  });

  app.post('/api/admin/bans', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const type = body.type;
    if (type !== 'ip' && type !== 'account' && type !== 'temp') {
      res.status(400).json({ ok: false, error: '유효하지 않은 제재 유형입니다.' });
      return;
    }

    const rawIp = typeof body.targetIp === 'string' ? body.targetIp.trim().slice(0, 64) : '';
    const rawUid = typeof body.targetUid === 'string' ? body.targetUid.trim().slice(0, 128) : '';
    const targetName =
      typeof body.targetName === 'string' && body.targetName.trim()
        ? body.targetName.trim().slice(0, 40)
        : null;
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 200)
        : '관리자 제재 조치';

    const targetIp = type === 'ip' || (type === 'temp' && rawIp) ? rawIp || null : rawIp || null;
    const targetUid = type === 'account' || (type === 'temp' && rawUid) ? rawUid || null : rawUid || null;

    if (type === 'ip' && (!targetIp || targetIp === 'unknown')) {
      res.status(400).json({ ok: false, error: 'IP 밴에는 유효한 대상 IP가 필요합니다.' });
      return;
    }
    if (type === 'account' && !targetUid) {
      res.status(400).json({ ok: false, error: '계정 밴에는 대상 계정 UID가 필요합니다.' });
      return;
    }
    if (type === 'temp' && !targetIp && !targetUid) {
      res.status(400).json({ ok: false, error: '임시 밴에는 IP 또는 계정 UID 중 하나 이상이 필요합니다.' });
      return;
    }

    const now = Date.now();
    let expiresAtMs: number | null = null;
    if (type === 'temp' || typeof body.durationMinutes === 'number' || typeof body.expiresAtMs === 'number') {
      if (typeof body.expiresAtMs === 'number' && Number.isFinite(body.expiresAtMs) && body.expiresAtMs > now) {
        expiresAtMs = Math.min(now + 365 * 24 * 60 * 60 * 1000, Math.round(body.expiresAtMs));
      } else {
        const mins = Number(body.durationMinutes || 0);
        if (type === 'temp' && (!Number.isFinite(mins) || mins < 1)) {
          res.status(400).json({ ok: false, error: '임시 밴 시간을 1분 이상으로 설정해 주세요.' });
          return;
        }
        if (Number.isFinite(mins) && mins >= 1) {
          const clampedMins = Math.min(365 * 24 * 60, Math.round(mins));
          expiresAtMs = now + clampedMins * 60 * 1000;
        }
      }
    }

    const newBan: BanRecord = {
      id: `ban_${now}_${crypto.randomBytes(3).toString('hex')}`,
      type,
      targetIp: type === 'account' ? null : targetIp,
      targetUid: type === 'ip' ? null : targetUid,
      targetName,
      reason,
      active: true,
      createdAtMs: now,
      expiresAtMs,
      unbannedAtMs: null,
      createdByIp: actorIp,
    };

    persisted.bans.unshift(newBan);
    if (persisted.bans.length > 300) {
      persisted.bans.length = 300;
    }
    const targetDesc = [targetName, newBan.targetIp, newBan.targetUid].filter(Boolean).join(' / ');
    pushAudit('BAN_CREATE', `[${type.toUpperCase()}] ${targetDesc} (${reason})`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, ban: newBan });
  });

  app.post('/api/admin/bans/:banId/unban', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const banId = String(req.params.banId || '').trim();
    const ban = persisted.bans.find((b) => b.id === banId);
    if (!ban) {
      res.status(404).json({ ok: false, error: '해당 차단 기록을 찾을 수 없습니다.' });
      return;
    }
    ban.active = false;
    ban.unbannedAtMs = Date.now();
    pushAudit(
      'BAN_REVOKE',
      `[${ban.type.toUpperCase()}] ${ban.targetName || ban.targetIp || ban.targetUid} 차단 해제`,
      actorIp
    );
    saveStateNow(persisted);
    res.json({ ok: true, ban });
  });

  app.delete('/api/admin/bans/:banId', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const banId = String(req.params.banId || '').trim();
    const idx = persisted.bans.findIndex((b) => b.id === banId);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: '해당 차단 기록을 찾을 수 없습니다.' });
      return;
    }
    const [removed] = persisted.bans.splice(idx, 1);
    pushAudit(
      'BAN_DELETE',
      `차단 이력 삭제: ${removed.targetName || removed.targetIp || removed.targetUid}`,
      actorIp
    );
    saveStateNow(persisted);
    res.json({ ok: true });
  });

  app.post('/api/admin/sessions/:sessionId/kick', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const sid = String(req.params.sessionId || '').trim();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 180)
        : '관리자에 의해 접속이 강제 종료되었습니다.';

    const target = liveSessions.get(sid);
    kickedSessions.set(sid, { kickedAtMs: Date.now(), reason });
    liveSessions.delete(sid);

    pushAudit(
      'SESSION_KICK',
      `강제 퇴장: ${target?.playerName || sid} (${target?.ip || 'unknown'})`,
      actorIp
    );
    res.json({ ok: true });
  });

  app.post('/api/admin/sessions/notice', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 240) : '';
    if (!message) {
      res.status(400).json({ ok: false, error: '전송할 알림 메시지를 입력해 주세요.' });
      return;
    }
    const now = Date.now();
    const notice: DirectNoticeRecord = {
      id: `dn_${now}_${crypto.randomBytes(3).toString('hex')}`,
      targetSessionId: typeof body.targetSessionId === 'string' ? body.targetSessionId.trim() : null,
      targetUid: typeof body.targetUid === 'string' ? body.targetUid.trim() : null,
      targetIp: typeof body.targetIp === 'string' ? body.targetIp.trim() : null,
      message,
      createdAtMs: now,
      expiresAtMs: now + 90_000,
    };
    directNotices.unshift(notice);
    if (directNotices.length > 50) directNotices.length = 50;
    pushAudit(
      'DIRECT_NOTICE',
      `개별 알림 전송 (${notice.targetIp || notice.targetUid || notice.targetSessionId}): ${message}`,
      actorIp
    );
    res.json({ ok: true, notice });
  });

  app.post('/api/admin/announcements', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : '전체 공지';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    if (!message) {
      res.status(400).json({ ok: false, error: '공지 내용을 입력해 주세요.' });
      return;
    }
    const severity: NoticeSeverity =
      body.severity === 'warning' || body.severity === 'critical' ? body.severity : 'info';

    const now = Date.now();
    const scheduledAtMs =
      typeof body.scheduledAtMs === 'number' && Number.isFinite(body.scheduledAtMs)
        ? Math.max(now - 60_000, Math.round(body.scheduledAtMs))
        : now;

    let expiresAtMs: number | null = null;
    if (typeof body.durationMinutes === 'number' && Number.isFinite(body.durationMinutes) && body.durationMinutes > 0) {
      const clamped = Math.min(30 * 24 * 60, Math.round(body.durationMinutes));
      expiresAtMs = Math.max(now, scheduledAtMs) + clamped * 60 * 1000;
    }

    const ann: AnnouncementRecord = {
      id: `ann_${now}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      message,
      severity,
      active: true,
      createdAtMs: now,
      scheduledAtMs,
      expiresAtMs,
    };
    persisted.announcements.unshift(ann);
    if (persisted.announcements.length > 100) persisted.announcements.length = 100;
    const scheduleLabel =
      scheduledAtMs > now + 5_000
        ? `예약 (${new Date(scheduledAtMs).toLocaleString('ko-KR')})`
        : '즉시 발송';
    pushAudit('ANNOUNCEMENT_CREATE', `[${scheduleLabel}] ${title}: ${message}`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, announcement: ann });
  });

  app.patch('/api/admin/announcements/:id', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const id = String(req.params.id || '').trim();
    const ann = persisted.announcements.find((a) => a.id === id);
    if (!ann) {
      res.status(404).json({ ok: false, error: '공지를 찾을 수 없습니다.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (typeof body.active === 'boolean') {
      ann.active = body.active;
    }
    if (typeof body.scheduledAtMs === 'number' && Number.isFinite(body.scheduledAtMs)) {
      ann.scheduledAtMs = Math.round(body.scheduledAtMs);
    }
    pushAudit('ANNOUNCEMENT_UPDATE', `${ann.title} 상태 변경 (active=${ann.active})`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, announcement: ann });
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const id = String(req.params.id || '').trim();
    const idx = persisted.announcements.findIndex((a) => a.id === id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: '공지를 찾을 수 없습니다.' });
      return;
    }
    const [removed] = persisted.announcements.splice(idx, 1);
    pushAudit('ANNOUNCEMENT_DELETE', `공지 삭제: ${removed.title}`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true });
  });

  app.post('/api/admin/maintenance', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const enabled = Boolean(body.enabled);
    const message =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 300)
        : persisted.maintenance.message;
    persisted.maintenance = {
      enabled,
      message,
      updatedAtMs: Date.now(),
    };
    pushAudit('MAINTENANCE_TOGGLE', `점검 모드 ${enabled ? '활성화' : '해제'}`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, maintenance: persisted.maintenance });
  });

  app.post('/api/admin/records/hide', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const recordId = typeof body.recordId === 'string' ? body.recordId.trim().slice(0, 128) : '';
    const hide = body.hide !== false;
    if (!recordId) {
      res.status(400).json({ ok: false, error: 'recordId가 필요합니다.' });
      return;
    }
    const next = new Set(persisted.hiddenRecordIds);
    if (hide) next.add(recordId);
    else next.delete(recordId);
    persisted.hiddenRecordIds = Array.from(next).slice(0, 200);
    pushAudit('RECORD_MODERATE', `파괴 기록 ${hide ? '숨김/제거' : '복구'}: ${recordId}`, actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, hiddenRecordIds: persisted.hiddenRecordIds });
  });

  app.post('/api/admin/audit/clear', requireAdmin, (req, res) => {
    const actorIp = extractClientIp(req);
    persisted.auditLogs = [];
    pushAudit('AUDIT_CLEAR', '이전 감사 로그 기록 정리됨', actorIp);
    saveStateNow(persisted);
    res.json({ ok: true, auditLogs: persisted.auditLogs });
  });

  app.get('/api/place-search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.json({ results: [] });
      return;
    }

    const q = rawQ.slice(0, 120);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const results: Array<{
        id: string;
        label: string;
        sublabel: string;
        lat: number;
        lng: number;
        country: string;
        state: string;
        city: string;
        district: string;
      }> = [];
      const seen = new Set<string>();

      const pushUnique = (item: (typeof results)[number]) => {
        if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
        const key = `${item.lat.toFixed(3)}_${item.lng.toFixed(3)}_${item.label}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push(item);
      };

      const photonPromise = fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6`,
        {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': 'KoreaCityDestruction3D/1.0' },
        }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const nominatimPromise = fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=ko,en&limit=6&q=${encodeURIComponent(q)}`,
        {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'KoreaCityDestruction3D/1.0 (https://ai.studio)',
          },
        }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const [nomData, photonData] = await Promise.all([nominatimPromise, photonPromise]);

      if (Array.isArray(nomData)) {
        for (const item of nomData as Array<{
          place_id?: number;
          lat?: string;
          lon?: string;
          name?: string;
          display_name?: string;
          address?: {
            country?: string;
            state?: string;
            province?: string;
            city?: string;
            town?: string;
            county?: string;
            borough?: string;
            suburb?: string;
            quarter?: string;
          };
        }>) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          const addr = item.address ?? {};
          const city = addr.city || addr.town || addr.county || addr.state || '';
          const district = addr.borough || addr.suburb || addr.quarter || '';
          const label = item.name || district || city || item.display_name?.split(',')[0]?.trim() || q;
          const sub = [addr.country, addr.province || addr.state, city, district]
            .filter(Boolean)
            .join(' · ');
          pushUnique({
            id: `nom_${item.place_id ?? label}_${lat.toFixed(4)}`,
            label,
            sublabel: sub || item.display_name || '',
            lat,
            lng,
            country: addr.country || '',
            state: addr.province || addr.state || '',
            city: city || label,
            district,
          });
        }
      }

      const pFeatures = (photonData as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            name?: string;
            country?: string;
            state?: string;
            city?: string;
            district?: string;
            suburb?: string;
          };
        }>;
      } | null)?.features;

      if (Array.isArray(pFeatures)) {
        for (const f of pFeatures) {
          const coords = f.geometry?.coordinates;
          const p = f.properties;
          if (!coords || coords.length < 2 || !p) continue;
          const name = p.name || p.city || p.state || p.country;
          if (!name) continue;
          const sub = [p.country, p.state, p.city, p.district || p.suburb]
            .filter(Boolean)
            .join(' · ');
          pushUnique({
            id: `ph_${p.osm_id ?? name}_${coords[1]}_${coords[0]}`,
            label: name,
            sublabel: sub,
            lat: coords[1],
            lng: coords[0],
            country: p.country || '',
            state: p.state || '',
            city: p.city || p.name || '',
            district: p.district || p.suburb || '',
          });
        }
      }

      res.json({ results: results.slice(0, 8) });
    } catch {
      res.json({ results: [] });
    } finally {
      clearTimeout(timeout);
    }
  });

  const server = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
