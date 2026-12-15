import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DestroyedCityEntry,
  GameSettings,
  PlayerCareerStats,
  PlayerRankingEntry,
  SoundChannelSettings,
} from '../types/city';
import { GlobalAnnouncementItem, isRealPublicIp, NoticeSeverity } from './adminApi';
import {
  EMPTY_CAREER_STATS,
  calculateRankScore,
  mergeCareerStats,
  sanitizeCareerStats,
} from '../utils/ranking';

const GUEST_RECORDS_KEY = 'k_city_guest_destroyed_v1';
const GUEST_CAREER_STATS_KEY = 'k_city_guest_career_stats_v1';
const SETTINGS_STORAGE_KEY = 'k_city_settings_v1';

export const DEFAULT_SOUND_CHANNELS: SoundChannelSettings = {
  explosion: 1,
  laser: 1,
  gunfire: 1,
  creature: 1,
  vehicle: 1,
};

export const DEFAULT_SETTINGS: GameSettings = {
  reflectionIntensity: 0.75,
  soundVolume: 0.85,
  soundMuted: false,
  soundChannels: { ...DEFAULT_SOUND_CHANNELS },
  theme: 'dark',
  graphicsQuality: 'high',
};

function sanitizeSoundChannels(raw: unknown): SoundChannelSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp = (val: unknown, fb: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fb;
  return {
    explosion: clamp(obj.explosion, DEFAULT_SOUND_CHANNELS.explosion),
    laser: clamp(obj.laser, DEFAULT_SOUND_CHANNELS.laser),
    gunfire: clamp(obj.gunfire, DEFAULT_SOUND_CHANNELS.gunfire),
    creature: clamp(obj.creature, DEFAULT_SOUND_CHANNELS.creature),
    vehicle: clamp(obj.vehicle, DEFAULT_SOUND_CHANNELS.vehicle),
  };
}

export function normalizeDocId(rawId: string): string {
  if (/^[a-zA-Z0-9_-]{1,120}$/.test(rawId)) {
    return rawId;
  }
  // Deterministic 32-bit FNV-1a hash + ASCII prefix so Korean district IDs never collide
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const asciiPrefix = rawId
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${asciiPrefix || 'city'}_${hex}`;
}

export function loadLocalSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, soundChannels: { ...DEFAULT_SOUND_CHANNELS } };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      reflectionIntensity:
        typeof parsed.reflectionIntensity === 'number'
          ? Math.max(0, Math.min(1.5, parsed.reflectionIntensity))
          : DEFAULT_SETTINGS.reflectionIntensity,
      soundVolume:
        typeof parsed.soundVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.soundVolume))
          : DEFAULT_SETTINGS.soundVolume,
      soundMuted: Boolean(parsed.soundMuted),
      soundChannels: sanitizeSoundChannels(parsed.soundChannels),
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      graphicsQuality:
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : 'high',
    };
  } catch {
    return { ...DEFAULT_SETTINGS, soundChannels: { ...DEFAULT_SOUND_CHANNELS } };
  }
}

export function saveLocalSettings(settings: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function loadGuestDestroyedCities(): DestroyedCityEntry[] {
  try {
    const raw = localStorage.getItem(GUEST_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is DestroyedCityEntry =>
          item && typeof item.cityId === 'string' && typeof item.cityName === 'string'
      )
      .map((item) => ({
        ...item,
        playerName: item.playerName || '게스트',
        isMine: true,
      }))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch {
    return [];
  }
}

export function saveGuestDestroyedCity(entry: DestroyedCityEntry): DestroyedCityEntry[] {
  const existing = loadGuestDestroyedCities();
  const prevIdx = existing.findIndex(
    (item) => normalizeDocId(item.cityId) === normalizeDocId(entry.cityId)
  );
  const nextEntry: DestroyedCityEntry =
    prevIdx >= 0
      ? {
          ...entry,
          playerName: '게스트',
          isMine: true,
          destructionPercent: Math.max(existing[prevIdx].destructionPercent, entry.destructionPercent),
          destroyedBuildings: Math.max(existing[prevIdx].destroyedBuildings, entry.destroyedBuildings),
          shotsFired: Math.max(existing[prevIdx].shotsFired, entry.shotsFired),
        }
      : { ...entry, playerName: '게스트', isMine: true };
  const filtered = existing.filter(
    (item) => normalizeDocId(item.cityId) !== normalizeDocId(entry.cityId)
  );
  const next = [nextEntry, ...filtered].slice(0, 40);
  try {
    localStorage.setItem(GUEST_RECORDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function ensureUserProfile(
  uid: string,
  defaultNickname: string,
  fallbackSettings: GameSettings
): Promise<{ nickname: string; settings: GameSettings }> {
  const safeNick = (defaultNickname.trim() || '지휘관').slice(0, 32);
  if (!db) {
    return { nickname: safeNick, settings: fallbackSettings };
  }
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        nickname:
          typeof data.nickname === 'string' && data.nickname.trim()
            ? data.nickname.slice(0, 32)
            : safeNick,
        settings: {
          reflectionIntensity:
            typeof data.reflectionIntensity === 'number'
              ? Math.max(0, Math.min(1.5, data.reflectionIntensity))
              : fallbackSettings.reflectionIntensity,
          soundVolume:
            typeof data.soundVolume === 'number'
              ? Math.max(0, Math.min(1, data.soundVolume))
              : fallbackSettings.soundVolume,
          soundMuted:
            typeof data.soundMuted === 'boolean'
              ? data.soundMuted
              : fallbackSettings.soundMuted,
          soundChannels: data.soundChannels
            ? sanitizeSoundChannels(data.soundChannels)
            : sanitizeSoundChannels(fallbackSettings.soundChannels),
          theme: data.theme === 'light' ? 'light' : 'dark',
          graphicsQuality:
            data.graphicsQuality === 'low' ||
            data.graphicsQuality === 'medium' ||
            data.graphicsQuality === 'high'
              ? data.graphicsQuality
              : fallbackSettings.graphicsQuality,
        },
      };
    }

    await setDoc(ref, {
      uid,
      nickname: safeNick,
      theme: fallbackSettings.theme,
      graphicsQuality: fallbackSettings.graphicsQuality,
      reflectionIntensity: Math.max(0, Math.min(2, fallbackSettings.reflectionIntensity)),
      soundVolume: Math.max(0, Math.min(1, fallbackSettings.soundVolume)),
      soundMuted: Boolean(fallbackSettings.soundMuted),
      soundChannels: sanitizeSoundChannels(fallbackSettings.soundChannels),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { nickname: safeNick, settings: fallbackSettings };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserNickname(uid: string, nickname: string): Promise<string> {
  const safeNick = nickname.trim().slice(0, 32) || '지휘관';
  if (!db) return safeNick;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      nickname: safeNick,
      updatedAt: serverTimestamp(),
    });
    return safeNick;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncNicknameToPublicRecords(uid: string, nickname: string): Promise<void> {
  const safeNick = nickname.trim().slice(0, 32) || '지휘관';
  if (!db) return;
  try {
    const q = query(
      collection(db, 'publicDestructions'),
      where('updatedAt', '>=', PUBLIC_RECORDS_MIN_EPOCH),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const updates: Promise<void>[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d.ownerId === uid && d.playerName !== safeNick) {
        updates.push(
          updateDoc(docSnap.ref, {
            playerName: safeNick,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
    if (updates.length > 0) {
      await Promise.all(updates);
    }
  } catch (err) {
    console.error('Failed to sync nickname to public destruction records:', err);
  }
}

export async function updateUserSettings(uid: string, settings: GameSettings): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      theme: settings.theme,
      graphicsQuality: settings.graphicsQuality,
      reflectionIntensity: Math.max(0, Math.min(2, settings.reflectionIntensity)),
      soundVolume: Math.max(0, Math.min(1, settings.soundVolume)),
      soundMuted: Boolean(settings.soundMuted),
      soundChannels: sanitizeSoundChannels(settings.soundChannels),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function isValidIpString(ip: string | undefined | null): ip is string {
  return isRealPublicIp(ip);
}

export async function recordUserLoginMetadata(
  uid: string,
  opts: {
    ip?: string;
    email?: string | null;
    city?: string;
    playMode?: string;
  }
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const existingData = snap.exists() ? snap.data() : {};
    const prevIps = Array.isArray(existingData.ipHistory)
      ? existingData.ipHistory.filter((x): x is string => isValidIpString(x))
      : [];
    const safeIp = isValidIpString(opts.ip) ? opts.ip.trim().slice(0, 64) : null;
    const ipSet = new Set<string>(prevIps);
    if (safeIp) {
      ipSet.delete(safeIp);
      ipSet.add(safeIp);
    }
    const nextIpHistory = Array.from(ipSet).slice(-15);

    const payload: Record<string, unknown> = {
      loginCount: increment(1),
      lastLoginAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeIp) {
      payload.lastIp = safeIp;
      payload.ipHistory = nextIpHistory;
    } else if (isValidIpString(existingData.lastIp)) {
      payload.lastIp = existingData.lastIp.trim().slice(0, 64);
    }
    if (opts.email && opts.email.trim()) {
      payload.email = opts.email.trim().slice(0, 120);
    }
    if (opts.city && opts.city.trim()) {
      payload.lastCity = opts.city.trim().slice(0, 80);
    }
    if (opts.playMode && opts.playMode.trim()) {
      payload.lastPlayMode = opts.playMode.trim().slice(0, 32);
    }

    await updateDoc(ref, payload);
  } catch (err) {
    console.warn('Skipped login metadata sync:', path, err);
  }
}

export async function heartbeatUserPresenceInFirestore(
  uid: string,
  opts: {
    ip?: string;
    email?: string | null;
    city?: string;
    playMode?: string;
    includeHistory?: boolean;
  }
): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const payload: Record<string, unknown> = {
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (isValidIpString(opts.ip)) {
      const safeIp = opts.ip.trim().slice(0, 64);
      payload.lastIp = safeIp;
      if (opts.includeHistory) {
        const snap = await getDoc(ref);
        const existingData = snap.exists() ? snap.data() : {};
        const prevIps = Array.isArray(existingData.ipHistory)
          ? existingData.ipHistory.filter((x): x is string => isValidIpString(x))
          : [];
        const ipSet = new Set<string>(prevIps);
        ipSet.delete(safeIp);
        ipSet.add(safeIp);
        payload.ipHistory = Array.from(ipSet).slice(-15);
      }
    }
    if (opts.email && opts.email.trim()) {
      payload.email = opts.email.trim().slice(0, 120);
    }
    if (opts.city && opts.city.trim()) {
      payload.lastCity = opts.city.trim().slice(0, 80);
    }
    if (opts.playMode && opts.playMode.trim()) {
      payload.lastPlayMode = opts.playMode.trim().slice(0, 32);
    }
    await updateDoc(ref, payload);
  } catch (err) {
    console.warn('Skipped presence heartbeat sync:', path, err);
  }
}

export async function deletePublicDestructionRecord(recordId: string): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(recordId);
  const path = `publicDestructions/${docId}`;
  try {
    await deleteDoc(doc(db, 'publicDestructions', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FirestoreAdminUserSummary {
  uid: string;
  nickname: string;
  email: string | null;
  lastIp: string;
  ipHistory: string[];
  loginCount: number;
  lastLoginAtMs: number;
  lastSeenAtMs: number;
  createdAtMs: number;
  lastCity: string;
  lastPlayMode: string;
}

export async function loadAllUsersForAdmin(): Promise<FirestoreAdminUserSummary[]> {
  if (!db) return [];
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(50));
    const snap = await getDocs(q);
    const list: FirestoreAdminUserSummary[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const loginTs = d.lastLoginAt as { toMillis?: () => number } | undefined;
      const seenTs = (d.lastSeenAt || d.updatedAt || d.lastLoginAt) as
        | { toMillis?: () => number }
        | undefined;
      const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
      const rawHistory = Array.isArray(d.ipHistory)
        ? d.ipHistory.filter((x): x is string => isValidIpString(x))
        : [];
      const lastIp = isValidIpString(d.lastIp)
        ? d.lastIp.trim()
        : rawHistory[rawHistory.length - 1] || 'unknown';
      if (lastIp !== 'unknown' && !rawHistory.includes(lastIp)) {
        rawHistory.push(lastIp);
      }
      list.push({
        uid: String(d.uid || docSnap.id),
        nickname: typeof d.nickname === 'string' && d.nickname ? d.nickname : '지휘관',
        email: typeof d.email === 'string' && d.email ? d.email : null,
        lastIp,
        ipHistory: rawHistory,
        loginCount: typeof d.loginCount === 'number' ? d.loginCount : 1,
        lastLoginAtMs: typeof loginTs?.toMillis === 'function' ? loginTs.toMillis() : 0,
        lastSeenAtMs: typeof seenTs?.toMillis === 'function' ? seenTs.toMillis() : 0,
        createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : 0,
        lastCity: typeof d.lastCity === 'string' && d.lastCity ? d.lastCity : '-',
        lastPlayMode:
          typeof d.lastPlayMode === 'string' && d.lastPlayMode ? d.lastPlayMode : 'destruction',
      });
    });
    return list;
  } catch (error) {
    console.warn('Admin Firestore user list skipped:', path, error);
    return [];
  }
}

export async function loadUserDestroyedCities(
  uid: string,
  playerName: string
): Promise<DestroyedCityEntry[]> {
  if (!db) return [];
  const path = `users/${uid}/destroyedCities`;
  try {
    const q = query(
      collection(db, 'users', uid, 'destroyedCities'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: DestroyedCityEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
      items.push({
        ownerId: uid,
        playerName,
        isMine: true,
        cityId: String(d.cityId || docSnap.id),
        cityName: String(d.cityName || '알 수 없는 도시'),
        districtName:
          typeof d.districtName === 'string' && d.districtName ? d.districtName : undefined,
        province: String(d.province || ''),
        destructionPercent: Number(d.destructionPercent || 0),
        destroyedBuildings: Number(d.destroyedBuildings || 0),
        totalBuildings: Number(d.totalBuildings || 0),
        shotsFired: Number(d.shotsFired || 0),
        updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : Date.now(),
      });
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const PUBLIC_RECORDS_MIN_EPOCH = Timestamp.fromMillis(Date.UTC(2020, 0, 1));

export async function loadPublicDestroyedCities(currentUid?: string | null): Promise<DestroyedCityEntry[]> {
  if (!db) return [];
  const path = 'publicDestructions';
  try {
    const q = query(
      collection(db, 'publicDestructions'),
      where('updatedAt', '>=', PUBLIC_RECORDS_MIN_EPOCH),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: DestroyedCityEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
      const ownerId = typeof d.ownerId === 'string' ? d.ownerId : undefined;
      items.push({
        recordId: String(d.recordId || docSnap.id),
        ownerId,
        playerName: typeof d.playerName === 'string' && d.playerName ? d.playerName : '플레이어',
        isMine: Boolean(currentUid && ownerId && currentUid === ownerId),
        cityId: String(d.cityId || ''),
        cityName: String(d.cityName || '알 수 없는 도시'),
        districtName:
          typeof d.districtName === 'string' && d.districtName ? d.districtName : undefined,
        province: String(d.province || ''),
        destructionPercent: Number(d.destructionPercent || 0),
        destroyedBuildings: Number(d.destroyedBuildings || 0),
        totalBuildings: Number(d.totalBuildings || 0),
        shotsFired: Number(d.shotsFired || 0),
        updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : Date.now(),
      });
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserDestroyedCity(
  uid: string,
  playerName: string,
  entry: DestroyedCityEntry
): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(entry.cityId);
  const path = `users/${uid}/destroyedCities/${docId}`;
  const ref = doc(db, 'users', uid, 'destroyedCities', docId);

  const safePlayerName = (playerName.trim() || '지휘관').slice(0, 32);
  const safeCityName = (entry.cityName || '도시').slice(0, 64);
  const safeProvince = (entry.province || '대한민국').slice(0, 64);
  const safeDistrict = entry.districtName ? entry.districtName.slice(0, 64) : undefined;
  const safePercent = Math.max(0, Math.min(100, Number(entry.destructionPercent) || 0));
  const safeDestroyedBuildings = Math.max(0, Math.min(100000, Math.round(entry.destroyedBuildings || 0)));
  const safeTotalBuildings = Math.max(0, Math.min(100000, Math.round(entry.totalBuildings || 0)));
  const safeShots = Math.max(0, Math.min(10000000, Math.round(entry.shotsFired || 0)));

  try {
    const existingSnap = await getDoc(ref);
    let mergedPercent = safePercent;
    let mergedBuildings = safeDestroyedBuildings;
    let mergedTotal = safeTotalBuildings;
    let mergedShots = safeShots;

    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        cityId: docId,
        ownerId: uid,
        cityName: safeCityName,
        province: safeProvince,
        destructionPercent: safePercent,
        destroyedBuildings: safeDestroyedBuildings,
        totalBuildings: safeTotalBuildings,
        shotsFired: safeShots,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeDistrict) {
        payload.districtName = safeDistrict;
      }
      await setDoc(ref, payload);
    } else {
      const prev = existingSnap.data();
      mergedPercent = Math.max(Number(prev.destructionPercent || 0), safePercent);
      mergedBuildings = Math.max(Number(prev.destroyedBuildings || 0), safeDestroyedBuildings);
      mergedTotal = Math.max(Number(prev.totalBuildings || 0), safeTotalBuildings);
      mergedShots = Math.max(Number(prev.shotsFired || 0), safeShots);

      const updatePayload: Record<string, unknown> = {
        cityName: safeCityName,
        province: safeProvince,
        destructionPercent: mergedPercent,
        destroyedBuildings: mergedBuildings,
        totalBuildings: mergedTotal,
        shotsFired: mergedShots,
        updatedAt: serverTimestamp(),
      };
      if (safeDistrict) {
        updatePayload.districtName = safeDistrict;
      }
      await updateDoc(ref, updatePayload);
    }

    // Also mirror to shared /publicDestructions so other players see it in "지금까지 파괴된 곳"
    const publicRecordId = normalizeDocId(`${uid}_${docId}`);
    const publicPath = `publicDestructions/${publicRecordId}`;
    const publicRef = doc(db, 'publicDestructions', publicRecordId);
    try {
      const pubSnap = await getDoc(publicRef);
      if (!pubSnap.exists()) {
        const pubPayload: Record<string, unknown> = {
          recordId: publicRecordId,
          ownerId: uid,
          playerName: safePlayerName,
          cityId: docId,
          cityName: safeCityName,
          province: safeProvince,
          destructionPercent: mergedPercent,
          destroyedBuildings: mergedBuildings,
          totalBuildings: mergedTotal,
          shotsFired: mergedShots,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (safeDistrict) {
          pubPayload.districtName = safeDistrict;
        }
        await setDoc(publicRef, pubPayload);
      } else {
        const prevPub = pubSnap.data();
        const pubUpdate: Record<string, unknown> = {
          playerName: safePlayerName,
          cityName: safeCityName,
          province: safeProvince,
          destructionPercent: Math.max(Number(prevPub.destructionPercent || 0), mergedPercent),
          destroyedBuildings: Math.max(Number(prevPub.destroyedBuildings || 0), mergedBuildings),
          totalBuildings: Math.max(Number(prevPub.totalBuildings || 0), mergedTotal),
          shotsFired: Math.max(Number(prevPub.shotsFired || 0), mergedShots),
          updatedAt: serverTimestamp(),
        };
        if (safeDistrict) {
          pubUpdate.districtName = safeDistrict;
        }
        await updateDoc(publicRef, pubUpdate);
      }
    } catch (pubError) {
      handleFirestoreError(pubError, OperationType.WRITE, publicPath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUserRecordsToPublic(
  uid: string,
  playerName: string,
  records: DestroyedCityEntry[]
): Promise<void> {
  if (!db || records.length === 0) return;
  const safePlayerName = (playerName.trim() || '지휘관').slice(0, 32);

  for (const entry of records.slice(0, 15)) {
    const docId = normalizeDocId(entry.cityId);
    const publicRecordId = normalizeDocId(`${uid}_${docId}`);
    const publicRef = doc(db, 'publicDestructions', publicRecordId);
    try {
      const pubSnap = await getDoc(publicRef);
      if (pubSnap.exists()) continue;

      const payload: Record<string, unknown> = {
        recordId: publicRecordId,
        ownerId: uid,
        playerName: safePlayerName,
        cityId: docId,
        cityName: (entry.cityName || '도시').slice(0, 64),
        province: (entry.province || '대한민국').slice(0, 64),
        destructionPercent: Math.max(0, Math.min(100, Number(entry.destructionPercent) || 0)),
        destroyedBuildings: Math.max(0, Math.min(100000, Math.round(entry.destroyedBuildings || 0))),
        totalBuildings: Math.max(0, Math.min(100000, Math.round(entry.totalBuildings || 0))),
        shotsFired: Math.max(0, Math.min(10000000, Math.round(entry.shotsFired || 0))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (entry.districtName) {
        payload.districtName = entry.districtName.slice(0, 64);
      }
      await setDoc(publicRef, payload);
    } catch (err) {
      console.error('Failed to backfill public destruction record:', err);
    }
  }
}

export function loadGuestCareerStats(): PlayerCareerStats {
  try {
    const raw = localStorage.getItem(GUEST_CAREER_STATS_KEY);
    if (!raw) return { ...EMPTY_CAREER_STATS };
    return sanitizeCareerStats(JSON.parse(raw) as Partial<PlayerCareerStats>);
  } catch {
    return { ...EMPTY_CAREER_STATS };
  }
}

export function saveGuestCareerStats(stats: PlayerCareerStats): PlayerCareerStats {
  const safe = sanitizeCareerStats(stats);
  try {
    localStorage.setItem(GUEST_CAREER_STATS_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage errors
  }
  return safe;
}

export async function loadUserRankingStats(uid: string): Promise<PlayerCareerStats | null> {
  if (!db) return null;
  const path = `playerRankings/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'playerRankings', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return sanitizeCareerStats({
      totalShotsFired: Number(d.totalShotsFired || 0),
      totalFpsHits: Number(d.totalFpsHits || 0),
      totalCompletedCities: Number(d.totalCompletedCities || 0),
      totalDestroyedBuildings: Number(d.totalDestroyedBuildings || 0),
      maxDestructionPercent: Number(d.maxDestructionPercent || 0),
      totalPlayTimeSec: Number(d.totalPlayTimeSec || 0),
    });
  } catch (err) {
    console.warn('Skipped loading user ranking stats:', path, err);
    return null;
  }
}

export async function upsertUserRankingStats(
  uid: string,
  playerName: string,
  stats: PlayerCareerStats
): Promise<PlayerCareerStats> {
  const safeStats = sanitizeCareerStats(stats);
  if (!db) return safeStats;
  const path = `playerRankings/${uid}`;
  const ref = doc(db, 'playerRankings', uid);
  const safeName = (playerName.trim() || '지휘관').slice(0, 32);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const rankScore = calculateRankScore(safeStats);
      await setDoc(ref, {
        uid,
        playerName: safeName,
        ...safeStats,
        rankScore,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return safeStats;
    }

    const d = snap.data();
    const merged = mergeCareerStats(
      {
        totalShotsFired: Number(d.totalShotsFired || 0),
        totalFpsHits: Number(d.totalFpsHits || 0),
        totalCompletedCities: Number(d.totalCompletedCities || 0),
        totalDestroyedBuildings: Number(d.totalDestroyedBuildings || 0),
        maxDestructionPercent: Number(d.maxDestructionPercent || 0),
        totalPlayTimeSec: Number(d.totalPlayTimeSec || 0),
      },
      safeStats
    );
    const rankScore = calculateRankScore(merged);
    await updateDoc(ref, {
      playerName: safeName,
      ...merged,
      rankScore,
      updatedAt: serverTimestamp(),
    });
    return merged;
  } catch (err) {
    console.warn('Failed to sync player ranking stats:', path, err);
    return safeStats;
  }
}

export async function syncNicknameToRanking(uid: string, nickname: string): Promise<void> {
  if (!db) return;
  const safeName = (nickname.trim() || '지휘관').slice(0, 32);
  try {
    const ref = doc(db, 'playerRankings', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        playerName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Failed to sync nickname to ranking:', err);
  }
}

export async function loadPublicPlayerRankings(
  currentUid?: string | null
): Promise<PlayerRankingEntry[]> {
  if (!db) return [];
  const path = 'playerRankings';
  try {
    const q = query(
      collection(db, 'playerRankings'),
      where('updatedAt', '>=', PUBLIC_RECORDS_MIN_EPOCH),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const list: PlayerRankingEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
      const uid = String(d.uid || docSnap.id);
      const safeStats = sanitizeCareerStats({
        totalShotsFired: Number(d.totalShotsFired || 0),
        totalFpsHits: Number(d.totalFpsHits || 0),
        totalCompletedCities: Number(d.totalCompletedCities || 0),
        totalDestroyedBuildings: Number(d.totalDestroyedBuildings || 0),
        maxDestructionPercent: Number(d.maxDestructionPercent || 0),
        totalPlayTimeSec: Number(d.totalPlayTimeSec || 0),
      });
      list.push({
        uid,
        playerName: typeof d.playerName === 'string' && d.playerName ? d.playerName : '플레이어',
        ...safeStats,
        rankScore:
          typeof d.rankScore === 'number' && Number.isFinite(d.rankScore)
            ? Math.max(0, Math.round(d.rankScore))
            : calculateRankScore(safeStats),
        updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : 0,
        isMine: Boolean(currentUid && currentUid === uid),
      });
    });
    return list.sort((a, b) => b.rankScore - a.rankScore);
  } catch (err) {
    console.warn('Skipped loading public player rankings:', path, err);
    return [];
  }
}

export async function deletePlayerRankingRecord(uid: string): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(uid);
  const path = `playerRankings/${docId}`;
  try {
    await deleteDoc(doc(db, 'playerRankings', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAnnouncementsFromFirestore(
  isAdminUser = false
): Promise<GlobalAnnouncementItem[]> {
  if (!db) return [];
  const path = 'announcements';
  try {
    const q = isAdminUser
      ? query(collection(db, 'announcements'), limit(20))
      : query(collection(db, 'announcements'), where('active', '==', true), limit(20));
    const snap = await getDocs(q);
    const items: GlobalAnnouncementItem[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
      items.push({
        id: String(d.announcementId || docSnap.id),
        title: typeof d.title === 'string' && d.title ? d.title : '전체 공지',
        message: typeof d.message === 'string' ? d.message : '',
        severity:
          d.severity === 'warning' || d.severity === 'critical'
            ? (d.severity as NoticeSeverity)
            : 'info',
        active: Boolean(d.active),
        createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : Date.now(),
        scheduledAtMs: Number(d.scheduledAtMs || Date.now()),
        expiresAtMs: typeof d.expiresAtMs === 'number' ? d.expiresAtMs : null,
      });
    });
    return items.sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);
  } catch (err) {
    console.warn('Skipped loading Firestore announcements:', path, err);
    return [];
  }
}

export async function saveAnnouncementToFirestore(
  adminUid: string,
  ann: GlobalAnnouncementItem
): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(ann.id);
  const path = `announcements/${docId}`;
  const payload: Record<string, unknown> = {
    announcementId: docId,
    title: (ann.title.trim() || '전체 공지').slice(0, 80),
    message: ann.message.trim().slice(0, 400),
    severity: ann.severity,
    active: Boolean(ann.active),
    scheduledAtMs: Math.max(0, Math.round(ann.scheduledAtMs)),
    createdBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof ann.expiresAtMs === 'number' && Number.isFinite(ann.expiresAtMs) && ann.expiresAtMs >= 0) {
    payload.expiresAtMs = Math.round(ann.expiresAtMs);
  }
  try {
    await setDoc(doc(db, 'announcements', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAnnouncementInFirestore(
  annId: string,
  updates: { active?: boolean; scheduledAtMs?: number }
): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(annId);
  const path = `announcements/${docId}`;
  try {
    const ref = doc(db, 'announcements', docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.active === 'boolean') payload.active = updates.active;
    if (typeof updates.scheduledAtMs === 'number' && Number.isFinite(updates.scheduledAtMs)) {
      payload.scheduledAtMs = Math.max(0, Math.round(updates.scheduledAtMs));
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnnouncementFromFirestore(annId: string): Promise<void> {
  if (!db) return;
  const docId = normalizeDocId(annId);
  const path = `announcements/${docId}`;
  try {
    await deleteDoc(doc(db, 'announcements', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

