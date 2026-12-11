import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import { findLandmarksNearLatLng } from '../data/worldLandmarks';
import { CityLandmarkSpec } from '../types/city';

export const REAL_WORLD_RADIUS_LAT = 0.0038; // ~422m north/south (~845m total span)
export const REAL_WORLD_RADIUS_LNG = 0.0048;
export const REAL_WORLD_SCALE = 0.19; // 1 scene unit ≈ 5.26m (~160x160 scene span)
export const REAL_WORLD_HEIGHT_SCALE = 0.24; // proportional vertical architectural scale

export type RealBuildingStyle =
  | 'glass'
  | 'apartment'
  | 'commercial'
  | 'hanok'
  | 'korean_castle'
  | 'foreign_castle'
  | 'industrial'
  | 'house'
  | 'school'
  | 'hospital'
  | 'church'
  | 'temple'
  | 'mall'
  | 'stadium'
  | 'civic'
  | 'hotel';

export function isInsideKoreaLatLng(lat: number, lng: number): boolean {
  return lat >= 33.0 && lat <= 38.9 && lng >= 124.5 && lng <= 131.9;
}

export interface RealBuildingFootprint {
  id: string;
  name?: string;
  /** Center position in Three.js scene units */
  cx: number;
  cz: number;
  /** Polygon vertices in local space relative to (cx, cz), unrotated */
  points: Array<[number, number]>;
  /** Dominant facade angle in radians for UV/OBB alignment */
  dominantAngle: number;
  /** Starting elevation above ground in Three.js scene units (supports skybridges/setbacks) */
  minY: number;
  /** Final scaled height of this part in Three.js scene units */
  height: number;
  /** Number of raw floors */
  levels: number;
  style: RealBuildingStyle;
  radius: number;
  baseColorHex?: number;
}

export interface RealRoadPath {
  id: string;
  name?: string;
  kind: string;
  width: number;
  isBridge: boolean;
  hasCenterLine: boolean;
  points: Array<[number, number]>;
}

export interface RealWaterPolygon {
  id: string;
  points: Array<[number, number]>;
}

export interface RealWaterwayPath {
  id: string;
  width: number;
  points: Array<[number, number]>;
}

export interface RealParkPolygon {
  id: string;
  cx: number;
  cz: number;
  points: Array<[number, number]>;
  area: number;
}

export interface RealWorldGeoData {
  centerLat: number;
  centerLng: number;
  buildings: RealBuildingFootprint[];
  roads: RealRoadPath[];
  waterPolygons: RealWaterPolygon[];
  waterways: RealWaterwayPath[];
  parks: RealParkPolygon[];
  treePoints: Array<[number, number]>;
  matchedLandmarks: CityLandmarkSpec[];
  zoneKind: 'civilian' | 'airport' | 'military';
  source: 'overture+ofm' | 'openfreemap' | 'osm';
}

interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

interface OsmWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}

interface OsmRelation {
  type: 'relation';
  id: number;
  members?: Array<{ type: string; ref: number; role: string }>;
  tags?: Record<string, string>;
}

type OsmElement = OsmNode | OsmWay | OsmRelation;

const OVERTURE_BUILDING_URLS = [
  'https://tiles.overturemaps.org/2026-11-18.0/buildings.pmtiles',
  'https://tiles.overturemaps.org/2026-10-21.0/buildings.pmtiles',
];

const FALLBACK_OFM_TEMPLATE =
  'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';

let cachedOfmTemplatePromise: Promise<string> | null = null;
const ofmTileBufferCache = new Map<string, ArrayBuffer>();
const overturePmCache = new Map<string, PMTiles>();
const overtureTileCache = new Map<string, ArrayBuffer>();
const geoCache = new Map<string, RealWorldGeoData>();

function getOpenFreeMapTileTemplate(): Promise<string> {
  if (!cachedOfmTemplatePromise) {
    cachedOfmTemplatePromise = fetch('https://tiles.openfreemap.org/planet')
      .then((res) => (res.ok ? res.json() : null))
      .then((meta: { tiles?: string[] } | null) => {
        const tmpl = meta?.tiles?.[0];
        return tmpl && tmpl.includes('{z}') ? tmpl : FALLBACK_OFM_TEMPLATE;
      })
      .catch(() => FALLBACK_OFM_TEMPLATE);
  }
  return cachedOfmTemplatePromise;
}

function getOverturePMTiles(url: string): PMTiles {
  let pm = overturePmCache.get(url);
  if (!pm) {
    pm = new PMTiles(url);
    overturePmCache.set(url, pm);
  }
  return pm;
}

function latLngToTileXY(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)));
  const latRad = (lat * Math.PI) / 180;
  const yNorm = (1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2;
  const y = Math.max(0, Math.min(n - 1, Math.floor(yNorm * n)));
  return { x, y };
}

function tilePixelToLatLng(
  px: number,
  py: number,
  extent: number,
  tx: number,
  ty: number,
  z: number
): [number, number] {
  const n = 2 ** z;
  const normX = tx + px / extent;
  const normY = ty + py / extent;
  const lon = (normX / n) * 360 - 180;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * (normY / n))));
  return [lat, lon];
}

export function projectLatLngToScene(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number
): [number, number] {
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const eastMeters = (lng - centerLng) * metersPerDegLng;
  const northMeters = (lat - centerLat) * metersPerDegLat;
  return [eastMeters * REAL_WORLD_SCALE, -northMeters * REAL_WORLD_SCALE];
}

function hashId(id: number | string): number {
  const s = String(id);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function cleanPolygonPoints(pts: Array<[number, number]>): Array<[number, number]> {
  if (pts.length < 3) return [];
  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === pts.length - 1 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 0.04) {
      continue;
    }
    if (
      out.length === 0 ||
      Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 0.06
    ) {
      out.push(p);
    }
  }
  return out.length >= 3 ? out : [];
}

function computePolygonArea(pts: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

function computeCentroidAndRadius(pts: Array<[number, number]>): {
  cx: number;
  cz: number;
  radius: number;
} {
  let sx = 0;
  let sz = 0;
  for (const [x, z] of pts) {
    sx += x;
    sz += z;
  }
  const cx = sx / pts.length;
  const cz = sz / pts.length;
  let maxR = 0.5;
  for (const [x, z] of pts) {
    const r = Math.hypot(x - cx, z - cz);
    if (r > maxR) maxR = r;
  }
  return { cx, cz, radius: maxR };
}

function findDominantEdgeAngle(pts: Array<[number, number]>): number {
  let bestLenSq = 0;
  let bestAngle = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > bestLenSq) {
      bestLenSq = lenSq;
      bestAngle = Math.atan2(dz, dx);
    }
  }
  return bestAngle;
}

/** Sutherland-Hodgman polygon clipper to keep large water/park polygons clean inside viewport */
function clipPolygonToRect(
  poly: Array<[number, number]>,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): Array<[number, number]> {
  let output = poly;
  const clipEdge = (
    pts: Array<[number, number]>,
    inside: (p: [number, number]) => boolean,
    intersect: (a: [number, number], b: [number, number]) => [number, number]
  ) => {
    if (pts.length === 0) return [];
    const res: Array<[number, number]> = [];
    let s = pts[pts.length - 1];
    for (const e of pts) {
      const eIn = inside(e);
      const sIn = inside(s);
      if (eIn) {
        if (!sIn) res.push(intersect(s, e));
        res.push(e);
      } else if (sIn) {
        res.push(intersect(s, e));
      }
      s = e;
    }
    return res;
  };

  output = clipEdge(
    output,
    (p) => p[0] >= minX,
    (a, b) => [minX, a[1] + ((b[1] - a[1]) * (minX - a[0])) / (b[0] - a[0] || 1e-9)]
  );
  output = clipEdge(
    output,
    (p) => p[0] <= maxX,
    (a, b) => [maxX, a[1] + ((b[1] - a[1]) * (maxX - a[0])) / (b[0] - a[0] || 1e-9)]
  );
  output = clipEdge(
    output,
    (p) => p[1] >= minZ,
    (a, b) => [a[0] + ((b[0] - a[0]) * (minZ - a[1])) / (b[1] - a[1] || 1e-9), minZ]
  );
  output = clipEdge(
    output,
    (p) => p[1] <= maxZ,
    (a, b) => [a[0] + ((b[0] - a[0]) * (maxZ - a[1])) / (b[1] - a[1] || 1e-9), maxZ]
  );

  return cleanPolygonPoints(output);
}

function pointInPolygon(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function parseHexColor(val: unknown): number | undefined {
  if (typeof val !== 'string') return undefined;
  const c = val.trim();
  if (/^#[0-9a-f]{6}$/i.test(c)) {
    return parseInt(c.slice(1), 16);
  }
  return undefined;
}

function parseOvertureName(props: Record<string, unknown>): string | undefined {
  if (typeof props.names === 'string') {
    try {
      const parsed = JSON.parse(props.names) as {
        primary?: string;
        common?: Record<string, string>;
      };
      const ko = parsed.common?.ko || parsed.primary;
      if (ko) return ko;
    } catch {
      // ignore malformed json
    }
  }
  if (typeof props['@name'] === 'string' && props['@name']) {
    return props['@name'];
  }
  return undefined;
}

function getTransportStyle(cls: string): { width: number; hasCenterLine: boolean } | null {
  switch (cls) {
    case 'motorway':
    case 'trunk':
      return { width: 3.1, hasCenterLine: true };
    case 'primary':
    case 'primary_construction':
      return { width: 2.55, hasCenterLine: true };
    case 'secondary':
    case 'busway':
      return { width: 2.1, hasCenterLine: true };
    case 'tertiary':
      return { width: 1.65, hasCenterLine: true };
    case 'minor':
    case 'residential':
    case 'unclassified':
    case 'living_street':
      return { width: 1.25, hasCenterLine: false };
    case 'service':
    case 'track':
      return { width: 0.9, hasCenterLine: false };
    case 'pedestrian':
    case 'path':
    case 'footway':
      return { width: 0.6, hasCenterLine: false };
    case 'rail':
    case 'transit':
      return { width: 0.85, hasCenterLine: false };
    default:
      return null;
  }
}

function scatterParkTrees(
  parks: RealParkPolygon[],
  treePoints: Array<[number, number]>,
  maxTotal = 260
) {
  for (let pi = 0; pi < parks.length && treePoints.length < maxTotal; pi++) {
    const pk = parks[pi];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of pk.points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const targetTrees = Math.min(20, Math.max(2, Math.floor(pk.area / 12)));
    let added = 0;
    for (let attempt = 0; attempt < targetTrees * 3 && added < targetTrees; attempt++) {
      const r1 = hashId(attempt * 131 + pi * 97);
      const r2 = hashId(attempt * 257 + pi * 53);
      const tx = minX + r1 * (maxX - minX);
      const tz = minZ + r2 * (maxZ - minZ);
      if (Math.abs(tx) < 82 && Math.abs(tz) < 82 && pointInPolygon(tx, tz, pk.points)) {
        treePoints.push([tx, tz]);
        added++;
      }
    }
  }
}

/**
 * Estimates realistic height in meters when an ML-detected/untagged building polygon
 * omits explicit `height` or `num_floors`, scaled faithfully to its true footprint area & subtype.
 */
function inferHeightMeters(
  areaSceneUnitsSq: number,
  subtype: string,
  cls: string,
  randVal: number
): number {
  const areaMetersSq = areaSceneUnitsSq / (REAL_WORLD_SCALE * REAL_WORLD_SCALE);
  if (subtype === 'industrial' || cls === 'warehouse' || cls === 'factory') {
    return 9 + randVal * 9;
  }
  if (subtype === 'residential' && areaMetersSq < 220) {
    return 6.5 + randVal * 5.5;
  }
  if (areaMetersSq >= 1600) {
    return 24 + randVal * 32;
  }
  if (areaMetersSq >= 750) {
    return 16 + randVal * 20;
  }
  if (areaMetersSq >= 320) {
    return 10 + randVal * 12;
  }
  return 6.5 + randVal * 7.5;
}

function classifyBuildingStyle(
  totalH: number,
  levels: number,
  areaMetersSq: number,
  subtype: string,
  cls: string,
  colourHex: number | undefined,
  hanokHint: boolean,
  minH: number,
  randVal: number,
  buildingName: string | undefined,
  insideKorea: boolean,
  amenityOrExtraTag = ''
): RealBuildingStyle {
  const nameStr = buildingName || '';
  const tagCombo = `${subtype} ${cls} ${amenityOrExtraTag}`.toLowerCase();
  const isModernWord = /아파트|빌딩|오피스텔|타워|마트|백화점|병원|학교|호텔|센터|tower|mall|apt|hotel/i.test(nameStr);

  if (
    /stadium|grandstand|arena/.test(tagCombo) ||
    /경기장|스타디움|야구장|축구장|체육관|아레나|돔구장|stadium|arena/i.test(nameStr)
  ) {
    return 'stadium';
  }
  if (
    /hospital|clinic/.test(tagCombo) ||
    /병원|의료원|보건소|의원|hospital|medical|clinic/i.test(nameStr)
  ) {
    return 'hospital';
  }
  if (
    /church|cathedral|chapel|basilica/.test(tagCombo) ||
    /성당|교회|성공회|church|cathedral|chapel|basilica/i.test(nameStr)
  ) {
    return 'church';
  }
  if (
    /temple|shrine|pagoda|mosque/.test(tagCombo) ||
    /사찰|대웅전|신사|절$|불국사|조계사|봉은사|temple|shrine|pagoda/i.test(nameStr)
  ) {
    return 'temple';
  }
  if (
    /school|university|college|kindergarten|education/.test(tagCombo) ||
    /학교|유치원|대학교|캠퍼스|학원|school|university|college|academy/i.test(nameStr)
  ) {
    return 'school';
  }
  if (
    /retail|supermarket|department_store|mall/.test(tagCombo) ||
    /백화점|이마트|롯데마트|홈플러스|스타필드|아울렛|쇼핑몰|마트|mall|plaza|store/i.test(nameStr)
  ) {
    return 'mall';
  }
  if (
    /hotel/.test(tagCombo) ||
    /호텔|리조트|파크하얏트|신라|롯데호텔|hotel|resort/i.test(nameStr)
  ) {
    return 'hotel';
  }
  if (
    /civic|government|public|museum|library|townhall|train_station|transportation|courthouse/.test(tagCombo) ||
    /시청|구청|도청|경찰서|소방서|우체국|박물관|미술관|도서관|박람회|문화회관|국회|역$|station|museum|library|city hall|parliament/i.test(nameStr)
  ) {
    return 'civic';
  }

  const isKoreaCastleName =
    !isModernWord &&
    /성곽|산성|읍성|행궁|문루|숭례문|흥인지문|팔달문|장안문|창룡문|화서문|광화문|동대문|남대문|진주성|공산성|상당산성|남한산성|북한산성|독산성|행주산성|해미읍성|고창읍성|낙안읍성|수원화성/i.test(
      nameStr
    );
  const isGenericCastleTag =
    cls === 'castle' ||
    cls === 'fortress' ||
    cls === 'fort' ||
    (!isModernWord && /castle|fortress|citadel|château|chateau|schloss|城/i.test(nameStr));

  if (insideKorea && (isKoreaCastleName || isGenericCastleTag)) {
    return 'korean_castle';
  }
  if (!insideKorea && isGenericCastleTag) {
    return 'foreign_castle';
  }
  if (hanokHint && totalH < 8.8 && areaMetersSq < 320 && minH === 0) {
    return 'hanok';
  }
  if (subtype === 'industrial' || cls === 'warehouse' || cls === 'factory' || cls === 'industrial') {
    return 'industrial';
  }
  if (totalH >= 32 || (levels >= 10 && !colourHex)) {
    return 'glass';
  }
  if (
    subtype === 'residential' ||
    cls === 'apartments' ||
    /아파트|자이|래미안|힐스테이트|푸르지오|e편한|단지/i.test(nameStr) ||
    (areaMetersSq >= 550 && totalH >= 15 && !colourHex)
  ) {
    return totalH >= 15 ? 'apartment' : 'house';
  }
  if (colourHex) {
    return 'commercial';
  }
  if (totalH < 9.5 && areaMetersSq < 210) {
    return 'house';
  }
  return totalH >= 20 && randVal > 0.45 ? 'glass' : 'commercial';
}

async function fetchOvertureTiles(
  tilesToFetch: Array<{ tx: number; ty: number }>,
  z: number,
  signal?: AbortSignal
): Promise<Array<{ tx: number; ty: number; tile: VectorTile }>> {
  for (const baseUrl of OVERTURE_BUILDING_URLS) {
    try {
      const pm = getOverturePMTiles(baseUrl);
      const results = await Promise.all(
        tilesToFetch.map(async ({ tx, ty }) => {
          const cacheKey = `${baseUrl}::${z}/${tx}/${ty}`;
          let buf = overtureTileCache.get(cacheKey);
          if (!buf) {
            const tileResp = await pm.getZxy(z, tx, ty, signal);
            if (!tileResp || !tileResp.data) {
              return null;
            }
            buf = tileResp.data;
            if (overtureTileCache.size > 48) {
              const firstKey = overtureTileCache.keys().next().value;
              if (firstKey) overtureTileCache.delete(firstKey);
            }
            overtureTileCache.set(cacheKey, buf);
          }
          return { tx, ty, tile: new VectorTile(new PbfReader(buf)) };
        })
      );
      const valid = results.filter((v): v is { tx: number; ty: number; tile: VectorTile } => v !== null);
      return valid;
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  return [];
}

async function fetchOpenFreeMapTiles(
  tilesToFetch: Array<{ tx: number; ty: number }>,
  z: number,
  signal?: AbortSignal
): Promise<Array<{ tx: number; ty: number; tile: VectorTile }>> {
  try {
    const tmpl = await getOpenFreeMapTileTemplate();
    const fetched = await Promise.all(
      tilesToFetch.map(async ({ tx, ty }) => {
        const key = `${z}/${tx}/${ty}`;
        let buf = ofmTileBufferCache.get(key);
        if (!buf) {
          const url = tmpl
            .replace('{z}', String(z))
            .replace('{x}', String(tx))
            .replace('{y}', String(ty));
          const res = await fetch(url, { signal });
          if (!res.ok) throw new Error(`OFM_HTTP_${res.status}`);
          buf = await res.arrayBuffer();
          if (ofmTileBufferCache.size > 60) {
            const firstKey = ofmTileBufferCache.keys().next().value;
            if (firstKey) ofmTileBufferCache.delete(firstKey);
          }
          ofmTileBufferCache.set(key, buf);
        }
        return { tx, ty, tile: new VectorTile(new PbfReader(buf)) };
      })
    );
    return fetched;
  } catch {
    return [];
  }
}

/**
 * Primary Loader:
 * Fetches Overture Maps `buildings.pmtiles` (global OSM + ML-detected East Asia / Microsoft / Google buildings & 3D parts)
 * in parallel with OpenFreeMap (`transportation`, `water`, `waterway`, `park`, `landuse`).
 */
async function loadFromOvertureAndOpenFreeMap(
  centerLat: number,
  centerLng: number,
  radLat: number,
  radLng: number,
  hanokHint: boolean,
  signal?: AbortSignal
): Promise<RealWorldGeoData | null> {
  const z = 14;
  const minTile = latLngToTileXY(centerLat + radLat, centerLng - radLng, z);
  const maxTile = latLngToTileXY(centerLat - radLat, centerLng + radLng, z);

  const tilesToFetch: Array<{ tx: number; ty: number }> = [];
  for (let tx = minTile.x; tx <= maxTile.x; tx++) {
    for (let ty = minTile.y; ty <= maxTile.y; ty++) {
      tilesToFetch.push({ tx, ty });
    }
  }

  const [overtureTiles, ofmTiles] = await Promise.all([
    fetchOvertureTiles(tilesToFetch, z, signal),
    fetchOpenFreeMapTiles(tilesToFetch, z, signal),
  ]);

  if (signal?.aborted) return null;
  if (overtureTiles.length === 0 && ofmTiles.length === 0) return null;

  const buildings: RealBuildingFootprint[] = [];
  const roads: RealRoadPath[] = [];
  const waterPolygons: RealWaterPolygon[] = [];
  const waterways: RealWaterwayPath[] = [];
  const parks: RealParkPolygon[] = [];
  const treePoints: Array<[number, number]> = [];
  const seenBuildingCenters = new Set<string>();
  const ofmHeightHints = new Map<string, number>();

  let bIdx = 0;
  let rIdx = 0;
  let wIdx = 0;
  let pIdx = 0;

  let hasMilitaryFeature = false;
  let hasAirportFeature = false;

  // Step A: Parse OpenFreeMap roads, bridges, water, parks & build OFM height lookup grid
  for (const { tx, ty, tile } of ofmTiles) {
    const ofmBuildings = tile.layers['building'];
    if (ofmBuildings) {
      const extent = ofmBuildings.extent || 4096;
      for (let i = 0; i < ofmBuildings.length; i++) {
        const feat = ofmBuildings.feature(i);
        if (feat.type !== 3) continue;
        const rh = Number(feat.properties.render_height);
        if (!Number.isFinite(rh) || rh <= 0) continue;
        const geom = feat.loadGeometry();
        const ring = geom[0];
        if (!ring || ring.length < 3) continue;
        let sx = 0;
        let sz = 0;
        for (const pt of ring) {
          const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
          const [px, pz] = projectLatLngToScene(lat, lon, centerLat, centerLng);
          sx += px;
          sz += pz;
        }
        const cx = sx / ring.length;
        const cz = sz / ring.length;
        if (Math.abs(cx) <= 84 && Math.abs(cz) <= 84) {
          ofmHeightHints.set(`${Math.round(cx)}_${Math.round(cz)}`, rh);
        }
      }
    }

    // Roads & bridges
    const tLayer = tile.layers['transportation'];
    if (tLayer) {
      const extent = tLayer.extent || 4096;
      for (let i = 0; i < tLayer.length; i++) {
        const feat = tLayer.feature(i);
        if (feat.type !== 2) continue;
        const props = feat.properties;
        if (props.brunnel === 'tunnel' || Number(props.layer) < 0) continue;
        const cls = String(props.class || '');
        const style = getTransportStyle(cls);
        if (!style) continue;

        const geom = feat.loadGeometry();
        for (const line of geom) {
          if (line.length < 2) continue;
          const pts: Array<[number, number]> = [];
          let hasInside = false;
          for (const pt of line) {
            const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
            const [sx, sz] = projectLatLngToScene(lat, lon, centerLat, centerLng);
            if (Math.abs(sx) < 96 && Math.abs(sz) < 96) hasInside = true;
            pts.push([Math.max(-112, Math.min(112, sx)), Math.max(-112, Math.min(112, sz))]);
          }
          if (!hasInside || pts.length < 2) continue;
          roads.push({
            id: `ofm_r_${rIdx++}`,
            kind: cls,
            width: style.width,
            isBridge: props.brunnel === 'bridge' || Number(props.layer) > 0,
            hasCenterLine: style.hasCenterLine,
            points: pts,
          });
        }
      }
    }

    // Water polygons
    const wLayer = tile.layers['water'];
    if (wLayer) {
      const extent = wLayer.extent || 4096;
      for (let i = 0; i < wLayer.length; i++) {
        const feat = wLayer.feature(i);
        if (feat.type !== 3) continue;
        const geom = feat.loadGeometry();
        for (let r = 0; r < geom.length; r++) {
          const ring = geom[r];
          if (ring.length < 3) continue;
          const rawPts: Array<[number, number]> = [];
          for (const pt of ring) {
            const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
            rawPts.push(projectLatLngToScene(lat, lon, centerLat, centerLng));
          }
          const clipped = clipPolygonToRect(rawPts, -112, -112, 112, 112);
          if (clipped.length < 3 || Math.abs(computePolygonArea(clipped)) < 0.8) continue;
          const area = computePolygonArea(clipped);
          waterPolygons.push({
            id: `ofm_w_${wIdx++}`,
            points: area < 0 ? [...clipped].reverse() : clipped,
          });
        }
      }
    }

    // Waterways
    const wwLayer = tile.layers['waterway'];
    if (wwLayer) {
      const extent = wwLayer.extent || 4096;
      for (let i = 0; i < wwLayer.length; i++) {
        const feat = wwLayer.feature(i);
        if (feat.type !== 2) continue;
        const cls = String(feat.properties.class || '');
        const width = cls === 'river' ? 10 : cls === 'canal' ? 4.4 : 2.2;
        const geom = feat.loadGeometry();
        for (const line of geom) {
          if (line.length < 2) continue;
          const pts: Array<[number, number]> = [];
          let hasInside = false;
          for (const pt of line) {
            const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
            const [sx, sz] = projectLatLngToScene(lat, lon, centerLat, centerLng);
            if (Math.abs(sx) < 96 && Math.abs(sz) < 96) hasInside = true;
            pts.push([sx, sz]);
          }
          if (hasInside && pts.length >= 2) {
            waterways.push({ id: `ofm_ww_${wIdx++}`, width, points: pts });
          }
        }
      }
    }

    // Parks & Urban Green + Military/Airport landuse/aeroway detection
    const aerowayLayer = tile.layers['aeroway'];
    if (aerowayLayer && aerowayLayer.length > 0) {
      hasAirportFeature = true;
    }
    for (const [layerName, allowedClasses] of [
      ['park', null],
      ['landuse', new Set(['park', 'grass', 'cemetery', 'pitch', 'wood', 'forest', 'military'])],
    ] as const) {
      const pLayer = tile.layers[layerName];
      if (!pLayer) continue;
      const extent = pLayer.extent || 4096;
      for (let i = 0; i < pLayer.length; i++) {
        const feat = pLayer.feature(i);
        const cls = String(feat.properties.class || '');
        if (layerName === 'landuse' && cls === 'military') {
          hasMilitaryFeature = true;
          continue;
        }
        if (feat.type !== 3) continue;
        if (allowedClasses && !allowedClasses.has(cls)) continue;
        const geom = feat.loadGeometry();
        for (const ring of geom) {
          if (ring.length < 3) continue;
          const rawPts: Array<[number, number]> = [];
          for (const pt of ring) {
            const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
            rawPts.push(projectLatLngToScene(lat, lon, centerLat, centerLng));
          }
          const clipped = clipPolygonToRect(rawPts, -96, -96, 96, 96);
          if (clipped.length < 3) continue;
          const areaSigned = computePolygonArea(clipped);
          const areaAbs = Math.abs(areaSigned);
          if (areaAbs < 1.2) continue;
          const ccw = areaSigned < 0 ? [...clipped].reverse() : clipped;
          const { cx, cz } = computeCentroidAndRadius(ccw);
          parks.push({ id: `ofm_pk_${pIdx++}`, cx, cz, points: ccw, area: areaAbs });
        }
      }
    }
  }

  // Step B: Parse Overture Maps Buildings + 3D Building Parts (Primary Global Footprint + Height Engine)
  const extractOvertureLayer = (
    layer: ReturnType<VectorTile['layers']['building']['feature']> extends never ? never : VectorTile['layers'][string],
    tx: number,
    ty: number,
    isPartLayer: boolean,
    parentIdsWithParts: Set<string>,
    skipParentIds?: Set<string>
  ) => {
    const extent = layer.extent || 4096;
    for (let i = 0; i < layer.length; i++) {
      const feat = layer.feature(i);
      if (feat.type !== 3) continue;
      const props = feat.properties as Record<string, unknown>;
      if (props.is_underground === true || props.is_underground === 1) continue;

      const featId = props.id ? String(props.id) : '';
      if (!isPartLayer && featId && skipParentIds?.has(featId)) {
        continue;
      }

      const geom = feat.loadGeometry();
      if (!geom || geom.length === 0) continue;

      for (let r = 0; r < geom.length; r++) {
        const ring = geom[r];
        if (ring.length < 3) continue;

        let tileArea = 0;
        for (let k = 0; k < ring.length; k++) {
          const p1 = ring[k];
          const p2 = ring[(k + 1) % ring.length];
          tileArea += p1.x * p2.y - p2.x * p1.y;
        }
        if (r > 0 && tileArea < 0) continue; // skip inner courtyard holes

        const scenePts: Array<[number, number]> = [];
        for (const pt of ring) {
          const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
          scenePts.push(projectLatLngToScene(lat, lon, centerLat, centerLng));
        }

        const cleaned = cleanPolygonPoints(scenePts);
        if (cleaned.length < 3) continue;

        const areaSigned = computePolygonArea(cleaned);
        const areaAbs = Math.abs(areaSigned);
        if (areaAbs < 0.14) continue;

        const ccwRing = areaSigned < 0 ? [...cleaned].reverse() : cleaned;
        const { cx, cz, radius } = computeCentroidAndRadius(ccwRing);
        if (Math.abs(cx) > 82 || Math.abs(cz) > 82) continue;

        const areaMetersSq = areaAbs / (REAL_WORLD_SCALE * REAL_WORLD_SCALE);
        const randVal = hashId(`${tx}_${ty}_${isPartLayer ? 'p' : 'b'}_${i}_${r}`);

        const rawMinH = Number(props.min_height);
        const rawMinFloor = Number(props.min_floor);
        const minH = Number.isFinite(rawMinH) && rawMinH > 0
          ? rawMinH
          : Number.isFinite(rawMinFloor) && rawMinFloor > 0
            ? rawMinFloor * 3.3
            : 0;

        const rawH = Number(props.height);
        const rawFloors = Number(props.num_floors);
        const subtype = String(props.subtype || '');
        const cls = String(props.class || '');

        let totalH = 0;
        if (Number.isFinite(rawH) && rawH > 0) {
          totalH = rawH;
        } else if (Number.isFinite(rawFloors) && rawFloors > 0) {
          totalH = rawFloors * 3.35;
        } else {
          const ofmH = ofmHeightHints.get(`${Math.round(cx)}_${Math.round(cz)}`);
          if (ofmH && ofmH > 0) {
            totalH = ofmH;
          } else {
            totalH = inferHeightMeters(areaAbs, subtype, cls, randVal);
          }
        }
        totalH = Math.max(minH + 3.2, totalH);

        const dedupKey = `${Math.round(cx * 2)}_${Math.round(cz * 2)}_${Math.round(totalH)}_${Math.round(minH)}`;
        if (seenBuildingCenters.has(dedupKey)) continue;
        seenBuildingCenters.add(dedupKey);

        if (isPartLayer && props.building_id) {
          parentIdsWithParts.add(String(props.building_id));
        }

        const spanMeters = totalH - minH;
        const levels = Math.max(
          1,
          Number.isFinite(rawFloors) && rawFloors > 0
            ? Math.round(rawFloors)
            : Math.round(spanMeters / 3.3)
        );
        const bName = parseOvertureName(props);
        const insideKorea = isInsideKoreaLatLng(centerLat, centerLng);
        const colourHex = parseHexColor(props.facade_color) ?? parseHexColor(props.roof_color);
        const style = classifyBuildingStyle(
          totalH,
          levels,
          areaMetersSq,
          subtype,
          cls,
          colourHex,
          hanokHint,
          minH,
          randVal,
          bName,
          insideKorea
        );

        const minY = minH * REAL_WORLD_HEIGHT_SCALE;
        const scaledHeight = Math.min(96, Math.max(1.25, spanMeters * REAL_WORLD_HEIGHT_SCALE));

        buildings.push({
          id: `ov_${bIdx++}`,
          name: bName,
          cx,
          cz,
          points: ccwRing.map(([px, pz]) => [px - cx, pz - cz]),
          dominantAngle: findDominantEdgeAngle(ccwRing.map(([px, pz]) => [px - cx, pz - cz])),
          minY,
          height: scaledHeight,
          levels,
          style,
          radius,
          baseColorHex: colourHex,
        });
      }
    }
  };

  for (const { tx, ty, tile } of overtureTiles) {
    const parentIdsWithParts = new Set<string>();
    const bpLayer = tile.layers['building_part'];
    if (bpLayer) {
      extractOvertureLayer(bpLayer, tx, ty, true, parentIdsWithParts);
    }
    const bLayer = tile.layers['building'];
    if (bLayer) {
      extractOvertureLayer(bLayer, tx, ty, false, parentIdsWithParts, parentIdsWithParts);
    }
  }

  // Fallback merge if Overture returned 0 buildings (use OpenFreeMap buildings directly)
  if (buildings.length === 0) {
    for (const { tx, ty, tile } of ofmTiles) {
      const bLayer = tile.layers['building'];
      if (!bLayer) continue;
      const extent = bLayer.extent || 4096;
      for (let i = 0; i < bLayer.length; i++) {
        const feat = bLayer.feature(i);
        if (feat.type !== 3) continue;
        const props = feat.properties;
        if (props.hide_3d === 1 || props.hide_3d === true) continue;
        const geom = feat.loadGeometry();
        for (let r = 0; r < geom.length; r++) {
          const ring = geom[r];
          if (ring.length < 3) continue;
          const scenePts: Array<[number, number]> = [];
          for (const pt of ring) {
            const [lat, lon] = tilePixelToLatLng(pt.x, pt.y, extent, tx, ty, z);
            scenePts.push(projectLatLngToScene(lat, lon, centerLat, centerLng));
          }
          const cleaned = cleanPolygonPoints(scenePts);
          if (cleaned.length < 3) continue;
          const areaSigned = computePolygonArea(cleaned);
          const areaAbs = Math.abs(areaSigned);
          if (areaAbs < 0.14) continue;
          const ccwRing = areaSigned < 0 ? [...cleaned].reverse() : cleaned;
          const { cx, cz, radius } = computeCentroidAndRadius(ccwRing);
          if (Math.abs(cx) > 82 || Math.abs(cz) > 82) continue;

          const minH = Math.max(0, Number(props.render_min_height) || 0);
          const totalH = Math.max(minH + 3.2, Number(props.render_height) || 10);
          const dedupKey = `${Math.round(cx * 2)}_${Math.round(cz * 2)}_${Math.round(totalH)}`;
          if (seenBuildingCenters.has(dedupKey)) continue;
          seenBuildingCenters.add(dedupKey);

          const spanMeters = totalH - minH;
          const levels = Math.max(1, Math.round(spanMeters / 3.3));
          const colourHex = parseHexColor(props.colour);
          buildings.push({
            id: `ofm_${bIdx++}`,
            cx,
            cz,
            points: ccwRing.map(([px, pz]) => [px - cx, pz - cz]),
            dominantAngle: findDominantEdgeAngle(ccwRing.map(([px, pz]) => [px - cx, pz - cz])),
            minY: minH * REAL_WORLD_HEIGHT_SCALE,
            height: Math.min(96, Math.max(1.25, spanMeters * REAL_WORLD_HEIGHT_SCALE)),
            levels,
            style: totalH >= 32 ? 'glass' : totalH >= 16 ? 'apartment' : 'commercial',
            radius,
            baseColorHex: colourHex,
          });
        }
      }
    }
  }

  scatterParkTrees(parks, treePoints, 320);

  // Return ALL real buildings inside the selected area (zero artificial count cap)
  buildings.sort((a, b) => a.cx * a.cx + a.cz * a.cz - (b.cx * b.cx + b.cz * b.cz));
  const matchedLandmarks = findLandmarksNearLatLng(centerLat, centerLng, REAL_WORLD_SCALE);

  return {
    centerLat,
    centerLng,
    buildings,
    roads,
    waterPolygons,
    waterways,
    parks,
    treePoints,
    matchedLandmarks,
    zoneKind: hasMilitaryFeature ? 'military' : hasAirportFeature ? 'airport' : 'civilian',
    source: overtureTiles.length > 0 ? 'overture+ofm' : 'openfreemap',
  };
}

/** Secondary Fallback: Direct OpenStreetMap 0.6 JSON API */
async function fetchOsmMapJson(
  lat: number,
  lng: number,
  radLat: number,
  radLng: number,
  signal?: AbortSignal
): Promise<OsmElement[]> {
  const minLat = (lat - radLat).toFixed(5);
  const maxLat = (lat + radLat).toFixed(5);
  const minLng = (lng - radLng).toFixed(5);
  const maxLng = (lng + radLng).toFixed(5);

  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${minLng},${minLat},${maxLng},${maxLat}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8500);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`OSM_HTTP_${res.status}`);
    const json = (await res.json()) as { elements?: OsmElement[] };
    return json.elements ?? [];
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

function parseOsmElementsFallback(
  elements: OsmElement[],
  centerLat: number,
  centerLng: number,
  hanokHint: boolean
): RealWorldGeoData {
  const nodesMap = new Map<number, [number, number]>();
  const buildings: RealBuildingFootprint[] = [];
  const roads: RealRoadPath[] = [];
  const waterPolygons: RealWaterPolygon[] = [];
  const waterways: RealWaterwayPath[] = [];
  const parks: RealParkPolygon[] = [];
  const treePoints: Array<[number, number]> = [];
  let hasMilitaryFeature = false;
  let hasAirportFeature = false;

  for (const el of elements) {
    if (el.tags?.landuse === 'military' || el.tags?.military) hasMilitaryFeature = true;
    if (el.tags?.aeroway) hasAirportFeature = true;
    if (el.type === 'node') {
      nodesMap.set(el.id, projectLatLngToScene(el.lat, el.lon, centerLat, centerLng));
    }
  }

  for (const el of elements) {
    if (el.type !== 'way' || !el.tags) continue;
    const pts: Array<[number, number]> = [];
    for (const nid of el.nodes) {
      const p = nodesMap.get(nid);
      if (p) pts.push(p);
    }
    if (pts.length < 2) continue;

    if (el.tags.building || el.tags['building:part']) {
      const cleaned = cleanPolygonPoints(pts);
      if (cleaned.length < 3) continue;
      const areaSigned = computePolygonArea(cleaned);
      const areaAbs = Math.abs(areaSigned);
      if (areaAbs < 0.14) continue;
      const ccw = areaSigned < 0 ? [...cleaned].reverse() : cleaned;
      const { cx, cz, radius } = computeCentroidAndRadius(ccw);
      if (Math.abs(cx) > 82 || Math.abs(cz) > 82) continue;

      const levels = Math.max(1, parseFloat(el.tags['building:levels'] || '') || 4);
      const hm = parseFloat((el.tags.height || '').replace(/[^0-9.]/g, '')) || levels * 3.3;
      const minHm = parseFloat((el.tags.min_height || '').replace(/[^0-9.]/g, '')) || 0;
      const bName = el.tags['name:ko'] || el.tags.name;
      const clsTag = el.tags.historic || el.tags.building || '';
      const extraTag = `${el.tags.amenity || ''} ${el.tags.shop || ''} ${el.tags.leisure || ''} ${el.tags.tourism || ''} ${el.tags.religion || ''}`;
      const style = classifyBuildingStyle(
        hm,
        levels,
        areaAbs / (REAL_WORLD_SCALE * REAL_WORLD_SCALE),
        '',
        clsTag,
        parseHexColor(el.tags['building:colour']),
        hanokHint,
        minHm,
        0.5,
        bName,
        isInsideKoreaLatLng(centerLat, centerLng),
        extraTag
      );

      const localPts: Array<[number, number]> = ccw.map(([x, z]) => [x - cx, z - cz]);
      buildings.push({
        id: `osm_${el.id}`,
        name: el.tags['name:ko'] || el.tags.name,
        cx,
        cz,
        points: localPts,
        dominantAngle: findDominantEdgeAngle(localPts),
        minY: minHm * REAL_WORLD_HEIGHT_SCALE,
        height: Math.min(96, Math.max(1.25, (hm - minHm) * REAL_WORLD_HEIGHT_SCALE)),
        levels,
        style,
        radius,
        baseColorHex: parseHexColor(el.tags['building:colour']),
      });
    } else if (el.tags.highway) {
      const hw = el.tags.highway;
      const st = getTransportStyle(
        hw === 'residential' || hw === 'unclassified' ? 'minor' : hw.replace('_link', '')
      );
      if (!st) continue;
      roads.push({
        id: `osm_r_${el.id}`,
        kind: hw,
        width: st.width,
        isBridge: el.tags.bridge === 'yes',
        hasCenterLine: st.hasCenterLine,
        points: pts,
      });
    }
  }

  return {
    centerLat,
    centerLng,
    buildings,
    roads,
    waterPolygons,
    waterways,
    parks,
    treePoints,
    matchedLandmarks: findLandmarksNearLatLng(centerLat, centerLng, REAL_WORLD_SCALE),
    zoneKind: hasMilitaryFeature ? 'military' : hasAirportFeature ? 'airport' : 'civilian',
    source: 'osm',
  };
}

export async function loadRealWorldCityGeo(
  lat: number,
  lng: number,
  hanokHint = false,
  signal?: AbortSignal
): Promise<RealWorldGeoData | null> {
  const cacheKey = `${lat.toFixed(4)}_${lng.toFixed(4)}_${hanokHint ? 1 : 0}`;
  const cached = geoCache.get(cacheKey);
  if (cached) return cached;

  const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const radLat = REAL_WORLD_RADIUS_LAT;
  const radLng = REAL_WORLD_RADIUS_LAT / cosLat;

  // 1. Primary: Overture Maps Global 3D Buildings (PMTiles) + OpenFreeMap Roads/Water/Parks
  try {
    const geo = await loadFromOvertureAndOpenFreeMap(lat, lng, radLat, radLng, hanokHint, signal);
    if (geo && (geo.buildings.length > 0 || geo.roads.length > 0 || geo.waterPolygons.length > 0)) {
      geoCache.set(cacheKey, geo);
      return geo;
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 2. Fallback: Direct OSM 0.6 Map JSON
  try {
    const els = await fetchOsmMapJson(lat, lng, radLat * 0.75, radLng * 0.75, signal);
    const parsed = parseOsmElementsFallback(els, lat, lng, hanokHint);
    if (parsed.buildings.length > 0 || parsed.roads.length > 0) {
      geoCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // final graceful fallback handled by caller
  }

  return null;
}
