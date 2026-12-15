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
import { DestroyedCityEntry, GameSettings, SoundChannelSettings } from '../types/city';

const GUEST_RECORDS_KEY = 'k_city_guest_destroyed_v1';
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

export async function recordUserLoginMetadata(uid: string, ip: string): Promise<void> {
  if (!db) return;
  const safeIp = (ip || 'unknown').trim().slice(0, 64);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastIp: safeIp,
      loginCount: increment(1),
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Skipped login metadata sync:', path, err);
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
  lastIp: string;
  loginCount: number;
  lastLoginAtMs: number;
  createdAtMs: number;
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
      const lastTs = (d.lastLoginAt || d.updatedAt) as { toMillis?: () => number } | undefined;
      const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
      list.push({
        uid: String(d.uid || docSnap.id),
        nickname: typeof d.nickname === 'string' && d.nickname ? d.nickname : '지휘관',
        lastIp: typeof d.lastIp === 'string' && d.lastIp ? d.lastIp : 'unknown',
        loginCount: typeof d.loginCount === 'number' ? d.loginCount : 1,
        lastLoginAtMs: typeof lastTs?.toMillis === 'function' ? lastTs.toMillis() : 0,
        createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : 0,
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
