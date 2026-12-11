/// <reference types="google.maps" />
// Source: Google Maps Platform Code Assist (adapted for Korea 도·시·구 selector)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, Globe, Layers, MapPin, Navigation, Search, X } from 'lucide-react';
import { ALL_CITIES, KOREA_REGIONS } from '../data/koreaCities';
import {
  DistrictPreset,
  KoreaCitySpec,
  KoreaRegion,
  TerrainType,
} from '../types/city';

interface KoreaGoogleMapModalProps {
  isOpen: boolean;
  hasMapsApiKey?: boolean;
  mapApiNotActivated?: boolean;
  currentCity: KoreaCitySpec;
  cityDestructionHistory: Record<string, number>;
  onSelectCity: (city: KoreaCitySpec) => void;
  onClose: () => void;
}

export interface PlaceSearchResultItem {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
  country: string;
  state: string;
  city: string;
  district: string;
}

type LocalPresetMatch =
  | { kind: 'city'; key: string; label: string; sublabel: string; city: KoreaCitySpec }
  | {
      kind: 'district';
      key: string;
      label: string;
      sublabel: string;
      city: KoreaCitySpec;
      district: DistrictPreset;
    };

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('OverQuotaMapError')
  );
}

function isActivationOrPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('API_NOT_ACTIVATED') ||
    msg.includes('ApiNotActivated') ||
    msg.includes('LegacyApiNotActivated') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('REQUEST_DENIED') ||
    msg.includes('403') ||
    msg.includes('RefererNotAllowed') ||
    msg.includes('InvalidKey')
  );
}

function formatCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${latDir} ${Math.abs(lng).toFixed(2)}°${lngDir}`;
}

function isInsideKorea(lat: number, lng: number): boolean {
  return lat >= 33.0 && lat <= 38.7 && lng >= 124.5 && lng <= 132.0;
}

function inferGlobalRegion(
  country: string,
  province: string,
  lat: number,
  lng: number
): KoreaRegion {
  if (
    country.includes('대한민국') ||
    country.includes('Korea') ||
    isInsideKorea(lat, lng)
  ) {
    if (province.includes('서울') || province.includes('인천') || province.includes('경기')) {
      return '수도권';
    }
    if (
      province.includes('강원') ||
      province.includes('대전') ||
      province.includes('세종') ||
      province.includes('충청')
    ) {
      return '강원·충청';
    }
    if (
      province.includes('부산') ||
      province.includes('대구') ||
      province.includes('울산') ||
      province.includes('경상')
    ) {
      return '영남권';
    }
    if (
      province.includes('광주') ||
      province.includes('전라') ||
      province.includes('전북') ||
      province.includes('전남') ||
      province.includes('제주')
    ) {
      return '호남·제주';
    }
    if (lat < 33.7) return '호남·제주';
    if (lat > 36.9 && lng < 127.8) return '수도권';
    if (lng > 128.1 && lat < 36.6) return '영남권';
    if (lat > 36.2) return '강원·충청';
    return '호남·제주';
  }
  if (lng >= 90 && lng <= 150 && lat >= -10 && lat <= 55) {
    return '해외·아시아';
  }
  return '해외·미주/유럽/기타';
}

function findNearestBaseCity(lat: number, lng: number): KoreaCitySpec {
  let best = ALL_CITIES[0];
  let bestDist = Infinity;
  for (const c of ALL_CITIES) {
    const d = (c.lat - lat) ** 2 + (c.lng - lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function extractAdminNames(
  comps: google.maps.places.AddressComponent[] | undefined | null
): { country: string; province: string; locality: string; sub1: string; sub2: string } {
  if (!comps || comps.length === 0) {
    return { country: '', province: '', locality: '', sub1: '', sub2: '' };
  }
  const findComp = (t: string) => comps.find((c) => c.types.includes(t))?.longText ?? '';
  return {
    country: findComp('country'),
    province: findComp('administrative_area_level_1'),
    locality: findComp('locality') || findComp('administrative_area_level_2'),
    sub1: findComp('sublocality_level_1'),
    sub2: findComp('sublocality_level_2'),
  };
}

function buildDistrictCitySpec(base: KoreaCitySpec, d: DistrictPreset): KoreaCitySpec {
  const terrain: TerrainType = d.terrainOverride ?? base.terrain;
  return {
    ...base,
    id: `${base.id}_${d.name}`,
    districtName: d.name,
    lat: d.lat,
    lng: d.lng,
    coordinates: formatCoords(d.lat, d.lng),
    terrain,
    waterDirection: d.waterDirection ?? base.waterDirection,
    density: Math.min(1.0, Math.max(0.65, base.density + (d.densityBoost ?? 0))),
    maxHeight: Math.max(11, base.maxHeight + (d.maxHeightBoost ?? 0)),
    hanokRatio: d.hanokRatio ?? base.hanokRatio,
    industrialRatio: d.industrialRatio ?? base.industrialRatio,
  };
}

function buildCitySpecFromServerItem(item: PlaceSearchResultItem): KoreaCitySpec {
  const nearest = findNearestBaseCity(item.lat, item.lng);
  const inKorea = isInsideKorea(item.lat, item.lng);
  const region = inferGlobalRegion(item.country, item.state, item.lat, item.lng);
  const prov = inKorea ? item.state || '대한민국' : item.country || item.state || '해외';
  return {
    ...nearest,
    id: `custom_${item.lat.toFixed(4)}_${item.lng.toFixed(4)}`,
    name: item.city || item.label,
    englishName: item.label,
    region,
    province: prov,
    districtName: item.district || item.state || item.label,
    fullAddress: item.sublabel || undefined,
    lat: item.lat,
    lng: item.lng,
    coordinates: formatCoords(item.lat, item.lng),
    landmarks: [],
    description: `${prov} ${item.label} 실제 건물·도로 3D 지형`,
  };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    country?: string;
    state?: string;
    city?: string;
    county?: string;
    district?: string;
    suburb?: string;
    locality?: string;
  };
}

interface NominatimItem {
  place_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  address?: {
    country?: string;
    state?: string;
    province?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    city_district?: string;
    suburb?: string;
    borough?: string;
    quarter?: string;
  };
}

async function fetchDirectClientPlaceSearch(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSearchResultItem[]> {
  // 1) Fast CORS-friendly Photon geocoder (Komoot / OSM)
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6`;
    const pRes = await fetch(photonUrl, { signal });
    if (pRes.ok) {
      const pJson = (await pRes.json()) as { features?: PhotonFeature[] };
      const features = Array.isArray(pJson.features) ? pJson.features : [];
      if (features.length > 0) {
        const mapped = features
          .map((f, idx): PlaceSearchResultItem | null => {
            const coords = f.geometry?.coordinates;
            if (!coords || coords.length < 2) return null;
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            const p = f.properties ?? {};
            const label = p.name || p.city || p.state || p.country || query;
            const state = p.state || '';
            const city = p.city || p.county || p.name || '';
            const district = p.district || p.suburb || p.locality || '';
            const sublabel = [p.country, state, city !== label ? city : '', district]
              .filter(Boolean)
              .filter((v, i, arr) => arr.indexOf(v) === i)
              .join(' · ');
            return {
              id: `photon_${idx}_${lat.toFixed(4)}_${lng.toFixed(4)}`,
              label,
              sublabel,
              lat,
              lng,
              country: p.country || '',
              state,
              city,
              district,
            };
          })
          .filter((v): v is PlaceSearchResultItem => v !== null);
        if (mapped.length > 0) return mapped;
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
  }

  // 2) Fallback: Nominatim OSM global search (supports Korean queries directly)
  const nomUrl =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=ko,en&limit=6&q=${encodeURIComponent(query)}`;
  const nRes = await fetch(nomUrl, { signal });
  if (!nRes.ok) {
    throw new Error(`HTTP_${nRes.status}`);
  }
  const nData = (await nRes.json()) as NominatimItem[];
  if (!Array.isArray(nData)) return [];
  return nData
    .map((item, idx): PlaceSearchResultItem | null => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const addr = item.address ?? {};
      const parts = (item.display_name || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const label = item.name || parts[0] || query;
      const state = addr.state || addr.province || '';
      const city = addr.city || addr.town || addr.village || addr.county || label;
      const district = addr.city_district || addr.suburb || addr.borough || addr.quarter || '';
      return {
        id: `nom_${item.place_id ?? idx}_${lat.toFixed(4)}_${lng.toFixed(4)}`,
        label,
        sublabel: parts.slice(0, 3).join(', '),
        lat,
        lng,
        country: addr.country || '',
        state,
        city,
        district,
      };
    })
    .filter((v): v is PlaceSearchResultItem => v !== null);
}

async function fetchServerPlaceSearch(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSearchResultItem[]> {
  try {
    const res = await fetch(`/api/place-search?q=${encodeURIComponent(query)}`, { signal });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as { results?: PlaceSearchResultItem[] };
      if (Array.isArray(data.results) && data.results.length > 0) {
        return data.results;
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    // Static GitHub Pages has no /api/place-search backend; fall through cleanly
  }
  return fetchDirectClientPlaceSearch(query, signal);
}

async function fetchOsmReverseAdmin(
  lat: number,
  lng: number
): Promise<{
  country: string;
  province: string;
  city: string;
  district: string;
  displayName: string;
} | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 950);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&accept-language=ko,en`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as NominatimItem;
    const addr = data.address ?? {};
    return {
      country: addr.country || '',
      province: addr.state || addr.province || '',
      city: addr.city || addr.town || addr.village || addr.county || '',
      district: addr.city_district || addr.suburb || addr.borough || addr.quarter || '',
      displayName: data.display_name || '',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

const TILE_SIZE = 256;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = clampLat(lat);
  const siny = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldPxToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  const normLng = ((((lng + 180) % 360) + 360) % 360) - 180;
  return { lat: clampLat(lat), lng: normLng };
}

interface OpenTileFallbackMapProps {
  focusLat: number;
  focusLng: number;
  focusZoom: number;
  focusSeq: number;
  mapTypeId: 'roadmap' | 'hybrid';
  selectedCityId: string;
  draftCity: KoreaCitySpec;
  searchPin: { lat: number; lng: number; label: string } | null;
  onSelectCityMarker: (city: KoreaCitySpec) => void;
  onClickCoordinates: (lat: number, lng: number) => void;
}

const OpenTileFallbackMap: React.FC<OpenTileFallbackMapProps> = ({
  focusLat,
  focusLng,
  focusZoom,
  focusSeq,
  mapTypeId,
  selectedCityId,
  draftCity,
  searchPin,
  onSelectCityMarker,
  onClickCoordinates,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 680, h: 420 });
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: focusLat,
    lng: focusLng,
  });
  const [zoom, setZoom] = useState<number>(() => Math.max(2, Math.min(18, focusZoom)));

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setCenter({ lat: focusLat, lng: focusLng });
    setZoom(Math.max(2, Math.min(18, focusZoom)));
  }, [focusLat, focusLng, focusZoom, focusSeq]);

  const intZoom = Math.round(zoom);
  const maxTileIdx = Math.pow(2, intZoom);
  const centerWorld = latLngToWorldPx(center.lat, center.lng, intZoom);
  const topLeftX = centerWorld.x - size.w * 0.5;
  const topLeftY = centerWorld.y - size.h * 0.5;

  const minTx = Math.floor(topLeftX / TILE_SIZE);
  const maxTx = Math.floor((topLeftX + size.w) / TILE_SIZE);
  const minTy = Math.max(0, Math.floor(topLeftY / TILE_SIZE));
  const maxTy = Math.min(maxTileIdx - 1, Math.floor((topLeftY + size.h) / TILE_SIZE));

  const tiles: Array<{
    key: string;
    left: number;
    top: number;
    url: string;
    fallbackUrl: string;
    secondFallbackUrl: string;
  }> = [];
  for (let tx = minTx; tx <= maxTx; tx++) {
    const wrappedX = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
    for (let ty = minTy; ty <= maxTy; ty++) {
      const left = tx * TILE_SIZE - topLeftX;
      const top = ty * TILE_SIZE - topLeftY;
      const sub = (['a', 'b', 'c'] as const)[Math.abs(tx + ty) % 3];
      const osmFrUrl = `https://${sub}.tile.openstreetmap.fr/osmfr/${intZoom}/${wrappedX}/${ty}.png`;
      const osmHotUrl = `https://${sub}.tile.openstreetmap.fr/hot/${intZoom}/${wrappedX}/${ty}.png`;
      const osmDeUrl = `https://tile.openstreetmap.de/${intZoom}/${wrappedX}/${ty}.png`;
      const url =
        mapTypeId === 'hybrid'
          ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${intZoom}/${ty}/${wrappedX}`
          : osmFrUrl;
      const fallbackUrl = mapTypeId === 'hybrid' ? osmFrUrl : osmHotUrl;
      const secondFallbackUrl = osmDeUrl;
      tiles.push({
        key: `${mapTypeId}_${intZoom}_${tx}_${ty}`,
        left,
        top,
        url,
        fallbackUrl,
        secondFallbackUrl,
      });
    }
  }

  const projectLatLng = (lat: number, lng: number) => {
    const pt = latLngToWorldPx(lat, lng, intZoom);
    const scale = TILE_SIZE * maxTileIdx;
    let dx = pt.x - centerWorld.x;
    if (dx > scale * 0.5) dx -= scale;
    if (dx < -scale * 0.5) dx += scale;
    return {
      x: size.w * 0.5 + dx,
      y: size.h * 0.5 + (pt.y - centerWorld.y),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    if (
      Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) >= 5
    ) {
      dragRef.current.moved = true;
    }
    setCenter((prev) => {
      const curWorld = latLngToWorldPx(prev.lat, prev.lng, intZoom);
      return worldPxToLatLng(curWorld.x - dx, curWorld.y - dy, intZoom);
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasDrag) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const clickedWorldX = centerWorld.x + (localX - size.w * 0.5);
    const clickedWorldY = centerWorld.y + (localY - size.h * 0.5);
    const coords = worldPxToLatLng(clickedWorldX, clickedWorldY, intZoom);
    onClickCoordinates(coords.lat, coords.lng);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    setZoom((prev) => Math.max(2, Math.min(17, prev + delta)));
  };

  const projectedSearchPin = searchPin ? projectLatLng(searchPin.lat, searchPin.lng) : null;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
      onWheel={handleWheel}
      className={`relative w-full h-full overflow-hidden select-none touch-none cursor-crosshair ${
        mapTypeId === 'hybrid' ? 'bg-[#0a1426]' : 'bg-[#cbd5e1]'
      }`}
    >
      {/* Slippy Web Mercator Tiles */}
      <div className="absolute inset-0 pointer-events-none">
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(ev) => {
              const img = ev.currentTarget;
              const step = Number(img.dataset.fallbackStep || '0');
              if (step === 0) {
                img.dataset.fallbackStep = '1';
                img.src = t.fallbackUrl;
              } else if (step === 1) {
                img.dataset.fallbackStep = '2';
                img.src = t.secondFallbackUrl;
              }
            }}
            style={{
              position: 'absolute',
              left: `${Math.round(t.left)}px`,
              top: `${Math.round(t.top)}px`,
              width: `${TILE_SIZE}px`,
              height: `${TILE_SIZE}px`,
            }}
          />
        ))}
      </div>

      {/* Interactive City Pins (collision-filtered so labels stay legible when zoomed out) */}
      {(() => {
        const HUB_PRIORITY = new Set([
          'seoul',
          'busan',
          'daegu',
          'gwangju',
          'daejeon',
          'ulsan',
          'gangneung',
          'jeonju',
          'jeju',
        ]);
        const visiblePins = ALL_CITIES.map((city) => ({
          city,
          pos: projectLatLng(city.lat, city.lng),
        }))
          .filter(
            ({ pos }) =>
              pos.x >= -30 && pos.x <= size.w + 30 && pos.y >= -30 && pos.y <= size.h + 30
          )
          .sort((a, b) => {
            const aSel = a.city.id === selectedCityId ? 2 : HUB_PRIORITY.has(a.city.id) || a.city.region.startsWith('해외') ? 1 : 0;
            const bSel = b.city.id === selectedCityId ? 2 : HUB_PRIORITY.has(b.city.id) || b.city.region.startsWith('해외') ? 1 : 0;
            return bSel - aSel;
          });

        const placedLabels: Array<{ x: number; y: number }> = [];
        return visiblePins.map(({ city, pos }) => {
          const active = selectedCityId === city.id;
          const overlaps =
            !active &&
            placedLabels.some((p) => Math.abs(p.x - pos.x) < 92 && Math.abs(p.y - pos.y) < 28);
          if (!overlaps) {
            placedLabels.push(pos);
          }

          if (overlaps) {
            return (
              <button
                key={city.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCityMarker(city);
                }}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  backgroundColor: city.accentColor,
                }}
                title={`${city.name} (${city.province}) - 클릭 시 즉시 3D 불러오기`}
                aria-label={`${city.name} 선택`}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-md hover:scale-150 transition-transform cursor-pointer z-[5]"
              />
            );
          }

          return (
            <button
              key={city.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectCityMarker(city);
              }}
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                borderColor: active ? '#fff7ed' : city.accentColor,
                backgroundColor: active ? '#f97316' : 'rgba(15, 23, 42, 0.92)',
              }}
              title={`${city.name} (${city.province}) - 클릭 시 즉시 3D 불러오기`}
              className={`absolute -translate-x-1/2 -translate-y-full flex items-center gap-1 px-2 py-0.5 rounded-full border-2 shadow-lg text-[10px] font-bold text-white whitespace-nowrap transition-transform hover:scale-110 cursor-pointer ${
                active ? 'scale-110 z-20' : 'z-10'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#ffffff' : city.accentColor }}
              />
              <span>{city.name}</span>
            </button>
          );
        });
      })()}

      {/* Active Search Pin */}
      {searchPin && projectedSearchPin && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectCityMarker(draftCity);
          }}
          style={{
            left: `${projectedSearchPin.x}px`,
            top: `${projectedSearchPin.y}px`,
          }}
          title={`${searchPin.label} - 클릭 시 즉시 3D 불러오기`}
          className="absolute -translate-x-1/2 -translate-y-full flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500 border-2 border-white shadow-2xl text-[11px] font-extrabold text-white whitespace-nowrap cursor-pointer z-20"
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>{searchPin.label}</span>
        </button>
      )}

      {/* Subtle Map Guide Overlay */}
      <div className="absolute top-3 left-3 z-20 pointer-events-none px-2.5 py-1 rounded-lg bg-[#0b1220]/82 border border-white/15 text-[11px] font-medium text-slate-200 shadow-lg">
        지도 클릭 · 핀 선택 시 실제 3D 건물 즉시 생성 (드래그 이동 / 휠 확대)
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-7 right-3 z-20 flex flex-col bg-[#0c1424]/92 border border-white/15 rounded-lg overflow-hidden shadow-xl">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setZoom((z) => Math.min(17, z + 1));
          }}
          className="w-8 h-8 flex items-center justify-center text-white hover:bg-white/10 text-base font-bold cursor-pointer border-b border-white/10"
          aria-label="지도 확대"
        >
          +
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setZoom((z) => Math.max(2, z - 1));
          }}
          className="w-8 h-8 flex items-center justify-center text-white hover:bg-white/10 text-base font-bold cursor-pointer"
          aria-label="지도 축소"
        >
          -
        </button>
      </div>

      {/* Tile Attribution */}
      <div className="absolute bottom-1.5 right-3 z-20 pointer-events-none px-1.5 py-0.5 rounded bg-black/55 text-[10px] text-slate-300">
        {mapTypeId === 'hybrid'
          ? 'Tiles © Esri World Imagery'
          : 'Tiles © OpenStreetMap · OSM France'}
      </div>
    </div>
  );
};

/** Isolates useMapsLibrary('places') so it only runs inside a mounted <APIProvider> */
const GooglePlacesBridge: React.FC<{
  onPlacesReady: (lib: google.maps.PlacesLibrary | null) => void;
}> = ({ onPlacesReady }) => {
  const placesLib = useMapsLibrary('places');
  useEffect(() => {
    onPlacesReady(placesLib ?? null);
  }, [onPlacesReady, placesLib]);
  return null;
};

function useGlobalAutocomplete(
  inputString: string,
  placesLib: google.maps.PlacesLibrary | null,
  useGooglePlacesAllowed: boolean,
  onPlacesUnavailable: () => void
) {
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onPlacesUnavailableRef = useRef(onPlacesUnavailable);
  onPlacesUnavailableRef.current = onPlacesUnavailable;

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [fallbackSuggestions, setFallbackSuggestions] = useState<PlaceSearchResultItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (trimmed === '') {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setFallbackSuggestions([]);
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    const useGooglePlaces = Boolean(placesLib && useGooglePlacesAllowed);
    const requestKey = `${useGooglePlaces ? 'gmp' : 'osm'}::${trimmed}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let settled = false;
    const abortController = new AbortController();

    const runFallbackSearch = async () => {
      try {
        const list = await fetchServerPlaceSearch(trimmed, abortController.signal);
        if (cancelled) return;
        settled = true;
        setFallbackSuggestions(list);
        setSuggestions([]);
        setErrorMsg(null);
        setIsLoading(false);
      } catch {
        if (cancelled) return;
        settled = true;
        setFallbackSuggestions([]);
        setIsLoading(false);
        setErrorMsg('외부 장소 검색 연결이 일시적으로 지연되고 있습니다.');
      }
    };

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      // Latch requestKey before firing so failed/rate-limited queries never auto-retry
      lastFetchedKeyRef.current = requestKey;
      setIsLoading(true);
      setErrorMsg(null);

      if (useGooglePlaces && placesLib) {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          language: 'ko',
          sessionToken: sessionTokenRef.current,
        })
          .then((res) => {
            if (cancelled) return;
            settled = true;
            setSuggestions(res.suggestions);
            setFallbackSuggestions([]);
            setIsLoading(false);
          })
          .catch((err: unknown) => {
            if (cancelled) return;
            if (isQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            if (isActivationOrPermissionError(err)) {
              onPlacesUnavailableRef.current();
            }
            setSuggestions([]);
            // Gracefully serve fallback results for this query without re-calling Places API
            void runFallbackSearch();
          });
      } else {
        void runFallbackSearch();
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      abortController.abort();
      if (!settled && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, useGooglePlacesAllowed]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setFallbackSuggestions([]);
    setErrorMsg(null);
    setIsLoading(false);
  }, []);

  return { suggestions, fallbackSuggestions, isLoading, errorMsg, resetSession };
}

/** Inner Map Pan/Fit Controller */
const MapViewportController: React.FC<{
  focusLat: number;
  focusLng: number;
  focusZoom: number;
  focusSeq: number;
}> = ({ focusLat, focusLng, focusZoom, focusSeq }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || focusSeq === 0) return;
    map.panTo({ lat: focusLat, lng: focusLng });
    map.setZoom(focusZoom);
  }, [map, focusLat, focusLng, focusZoom, focusSeq]);

  return null;
};

export const KoreaGoogleMapModal: React.FC<KoreaGoogleMapModalProps> = ({
  isOpen,
  hasMapsApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  mapApiNotActivated = false,
  currentCity,
  cityDestructionHistory,
  onSelectCity,
  onClose,
}) => {
  const [placesLib, setPlacesLib] = useState<google.maps.PlacesLibrary | null>(null);
  const [placesDisabled, setPlacesDisabled] = useState(false);

  const [regionFilter, setRegionFilter] = useState<(typeof KOREA_REGIONS)[number]>('전체');
  const [searchInput, setSearchInput] = useState('');
  const [dropdownDismissed, setDropdownDismissed] = useState(false);
  const [submitSearching, setSubmitSearching] = useState(false);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');

  const [selectedBaseCity, setSelectedBaseCity] = useState<KoreaCitySpec>(currentCity);
  const [draftCity, setDraftCity] = useState<KoreaCitySpec>(currentCity);
  const [searchPin, setSearchPin] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);

  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    seq: number;
  }>({
    lat: currentCity.lat,
    lng: currentCity.lng,
    zoom: 12,
    seq: 1,
  });

  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [attributions, setAttributions] = useState<string[]>([]);

  const handlePlacesUnavailable = useCallback(() => {
    setPlacesDisabled(true);
  }, []);

  const canUseGoogleMaps = hasMapsApiKey && !mapApiNotActivated;
  const canUseGooglePlaces = canUseGoogleMaps && !placesDisabled;

  const {
    suggestions,
    fallbackSuggestions,
    isLoading: isAutoLoading,
    errorMsg: autoError,
    resetSession,
  } = useGlobalAutocomplete(
    searchInput,
    placesLib,
    canUseGooglePlaces,
    handlePlacesUnavailable
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedBaseCity(currentCity);
      setDraftCity(currentCity);
      setSearchPin(null);
      setDropdownDismissed(false);
      setLoadingMessage(null);
      setScanError(null);
      setFocusCoords((prev) => ({
        lat: currentCity.lat,
        lng: currentCity.lng,
        zoom: currentCity.districtName ? 13 : 11,
        seq: prev.seq + 1,
      }));
    }
  }, [isOpen, currentCity]);

  const filteredCities = useMemo(() => {
    return ALL_CITIES.filter((c) => regionFilter === '전체' || c.region === regionFilter);
  }, [regionFilter]);

  /** Instant zero-latency matching across built-in Korean & global presets + districts */
  const localPresetMatches = useMemo<LocalPresetMatch[]>(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return [];
    const results: LocalPresetMatch[] = [];
    for (const city of ALL_CITIES) {
      const cityHaystack = `${city.name} ${city.englishName} ${city.province} ${city.region}`.toLowerCase();
      if (cityHaystack.includes(q)) {
        results.push({
          kind: 'city',
          key: `preset_${city.id}`,
          label: city.name,
          sublabel: `${city.province} · ${city.region}`,
          city,
        });
      }
      if (city.districts) {
        for (const dist of city.districts) {
          if (
            dist.name.toLowerCase().includes(q) ||
            `${city.name} ${dist.name}`.toLowerCase().includes(q)
          ) {
            results.push({
              kind: 'district',
              key: `preset_${city.id}_${dist.name}`,
              label: `${city.name} ${dist.name}`,
              sublabel: `${city.province} · 세부 구역`,
              city,
              district: dist,
            });
          }
        }
      }
      if (results.length >= 6) break;
    }
    return results.slice(0, 6);
  }, [searchInput]);

  /** Immediately load the chosen city into 3D and close modal */
  const launchCityImmediately = useCallback(
    (city: KoreaCitySpec) => {
      setLoadingMessage(null);
      onSelectCity(city);
      onClose();
    },
    [onClose, onSelectCity]
  );

  const previewTargetCity = useCallback(
    (baseCity: KoreaCitySpec, targetCity: KoreaCitySpec, zoom = 13) => {
      setSelectedBaseCity(baseCity);
      setDraftCity(targetCity);
      setScanError(null);
      setSearchPin({
        lat: targetCity.lat,
        lng: targetCity.lng,
        label: targetCity.districtName
          ? `${targetCity.name} ${targetCity.districtName}`
          : targetCity.name,
      });
      setFocusCoords((prev) => ({
        lat: targetCity.lat,
        lng: targetCity.lng,
        zoom,
        seq: prev.seq + 1,
      }));
    },
    []
  );

  /**
   * Resolves accurate Korean 도·시·구 administrative address via Places API (quick timeout)
   * and immediately launches exact real-world 3D building/road reconstruction at (lat, lng).
   */
  const launchLocationImmediateWithAdmin = useCallback(
    async (
      seedCity: KoreaCitySpec,
      nearestBase: KoreaCitySpec,
      resolveAdminFromNearby: boolean
    ) => {
      if (!resolveAdminFromNearby) {
        launchCityImmediately(seedCity);
        return;
      }

      if (!placesLib || !canUseGooglePlaces) {
        setLoadingMessage('선택한 위치의 행정구역 확인 중...');
        setScanError(null);
        const osmAdmin = await fetchOsmReverseAdmin(seedCity.lat, seedCity.lng);
        if (osmAdmin) {
          const inKorea =
            osmAdmin.country.includes('대한민국') ||
            osmAdmin.country.includes('Korea') ||
            isInsideKorea(seedCity.lat, seedCity.lng);
          const prov = inKorea
            ? osmAdmin.province || nearestBase.province
            : osmAdmin.country || osmAdmin.province || '해외';
          const cityLabel = osmAdmin.city || osmAdmin.province || seedCity.name;
          const distLabel = osmAdmin.district || seedCity.districtName || '';
          launchCityImmediately({
            ...seedCity,
            name: cityLabel,
            province: prov,
            region: inferGlobalRegion(osmAdmin.country, prov, seedCity.lat, seedCity.lng),
            districtName: distLabel,
            fullAddress: osmAdmin.displayName || seedCity.fullAddress,
            landmarks: [],
            description: `${prov} ${cityLabel} ${distLabel} 실제 3D 건물·도로 지형`,
          });
          return;
        }
        launchCityImmediately(seedCity);
        return;
      }

      setLoadingMessage('선택한 위치의 행정구역 확인 중...');
      setScanError(null);

      try {
        const searchPromise = placesLib.Place.searchNearby({
          fields: ['displayName', 'formattedAddress', 'addressComponents'],
          locationRestriction: {
            center: { lat: seedCity.lat, lng: seedCity.lng },
            radius: 500,
          },
          maxResultCount: 1,
          language: 'ko',
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        } as google.maps.places.SearchNearbyRequest);

        const timeoutPromise = new Promise<null>((resolve) =>
          window.setTimeout(() => resolve(null), 900)
        );
        const result = await Promise.race([searchPromise, timeoutPromise]);

        if (!result || !result.places || result.places.length === 0) {
          launchCityImmediately(seedCity);
          return;
        }

        const p = result.places[0];
        let resolvedCity = { ...seedCity };
        if (p.addressComponents) {
          const admin = extractAdminNames(p.addressComponents);
          const inKorea =
            admin.country.includes('대한민국') ||
            admin.country.includes('Korea') ||
            isInsideKorea(seedCity.lat, seedCity.lng);

          if (admin.country || admin.province || admin.locality || admin.sub1) {
            const prov = inKorea
              ? admin.province || nearestBase.province
              : admin.country || admin.province || '해외';
            const cityLabel =
              admin.locality || admin.province || admin.sub1 || p.displayName || prov;
            const distLabel =
              [admin.sub1, admin.sub2].filter(Boolean).join(' ') ||
              (inKorea ? p.displayName : admin.province) ||
              '';
            resolvedCity = {
              ...resolvedCity,
              name: cityLabel,
              province: prov,
              region: inferGlobalRegion(admin.country, prov, seedCity.lat, seedCity.lng),
              districtName: distLabel || resolvedCity.districtName,
              fullAddress: p.formattedAddress ?? resolvedCity.fullAddress,
              landmarks: [],
              description: `${prov} ${cityLabel} ${distLabel} 실제 3D 건물·도로 지형`,
            };
          }
        }
        launchCityImmediately(resolvedCity);
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (isActivationOrPermissionError(err)) {
          handlePlacesUnavailable();
        }
        launchCityImmediately(seedCity);
      }
    },
    [canUseGooglePlaces, handlePlacesUnavailable, launchCityImmediately, placesLib]
  );

  const applyDistrictPresetImmediate = useCallback(
    (base: KoreaCitySpec, d: DistrictPreset) => {
      launchCityImmediately(buildDistrictCitySpec(base, d));
    },
    [launchCityImmediately]
  );

  const buildCityFromGooglePlace = useCallback((place: google.maps.places.Place): {
    next: KoreaCitySpec;
    nearest: KoreaCitySpec;
    attrTexts: string[];
  } | null => {
    const loc = place.location;
    if (!loc) return null;
    const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
    const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);

    const admin = extractAdminNames(place.addressComponents);
    const inKorea =
      admin.country.includes('대한민국') ||
      admin.country.includes('Korea') ||
      isInsideKorea(lat, lng);
    const province = inKorea
      ? admin.province || '대한민국'
      : admin.country || admin.province || '해외';
    const display = place.displayName || admin.locality || province;

    const nearest = findNearestBaseCity(lat, lng);
    const region = inferGlobalRegion(admin.country, admin.province, lat, lng);
    const districtLabel =
      [admin.sub1, admin.sub2].filter(Boolean).join(' · ') ||
      (!inKorea && admin.province && admin.province !== display ? admin.province : display);

    const attrTexts = (place.attributions ?? [])
      .map((a) => a.provider)
      .filter((v): v is string => Boolean(v));

    const next: KoreaCitySpec = {
      ...nearest,
      id: `custom_${lat.toFixed(4)}_${lng.toFixed(4)}`,
      name: admin.locality || admin.sub1 || display,
      englishName: display,
      region,
      province,
      districtName: districtLabel,
      fullAddress: place.formattedAddress ?? undefined,
      lat,
      lng,
      coordinates: formatCoords(lat, lng),
      landmarks: [],
      description:
        place.formattedAddress || `${province} ${districtLabel} 실제 건물·도로 3D 지형`,
    };

    return { next, nearest, attrTexts };
  }, []);

  const applyPlaceSelectionAndLaunch = useCallback(
    async (place: google.maps.places.Place) => {
      setLoadingMessage('선택한 장소를 3D 도시로 불러오는 중...');
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'addressComponents', 'location'],
        });
        const built = buildCityFromGooglePlace(place);
        if (!built) {
          setLoadingMessage(null);
          return;
        }
        setAttributions(built.attrTexts);
        await launchLocationImmediateWithAdmin(built.next, built.nearest, false);
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (isActivationOrPermissionError(err)) {
          handlePlacesUnavailable();
        }
        setLoadingMessage(null);
        setScanError('장소 상세 정보를 불러오지 못했습니다. 목록 또는 Enter 검색을 이용해 주세요.');
      }
    },
    [buildCityFromGooglePlace, handlePlacesUnavailable, launchLocationImmediateWithAdmin]
  );

  const handleSuggestionSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      setSearchInput('');
      setDropdownDismissed(true);
      resetSession();
      await applyPlaceSelectionAndLaunch(place);
    },
    [applyPlaceSelectionAndLaunch, resetSession]
  );

  const handleServerSuggestionSelect = useCallback(
    (item: PlaceSearchResultItem) => {
      const next = buildCitySpecFromServerItem(item);
      setSearchInput('');
      setDropdownDismissed(true);
      resetSession();
      launchCityImmediately(next);
    },
    [launchCityImmediately, resetSession]
  );

  const handlePresetMatchSelect = useCallback(
    (match: LocalPresetMatch) => {
      setSearchInput('');
      setDropdownDismissed(true);
      resetSession();
      if (match.kind === 'district') {
        launchCityImmediately(buildDistrictCitySpec(match.city, match.district));
      } else {
        launchCityImmediately(match.city);
      }
    },
    [launchCityImmediately, resetSession]
  );

  const handleSearchSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchInput.trim();
      if (!q || submitSearching) return;

      const qLower = q.toLowerCase();
      setScanError(null);

      // 1) Exact built-in city or district match -> focus map & select immediately
      for (const m of localPresetMatches) {
        if (m.kind === 'city' && m.city.name.toLowerCase() === qLower) {
          previewTargetCity(m.city, m.city, 12);
          setDropdownDismissed(true);
          return;
        }
        if (
          m.kind === 'district' &&
          (m.district.name.toLowerCase() === qLower || m.label.toLowerCase() === qLower)
        ) {
          const distCity = buildDistrictCitySpec(m.city, m.district);
          previewTargetCity(m.city, distCity, 14);
          setDropdownDismissed(true);
          return;
        }
      }

      setSubmitSearching(true);
      try {
        // 2) Try Places API (New) Text Search if active
        if (canUseGooglePlaces && placesLib?.Place?.searchByText) {
          try {
            const { places } = await placesLib.Place.searchByText({
              textQuery: q,
              fields: ['displayName', 'formattedAddress', 'addressComponents', 'location'],
              language: 'ko',
              maxResultCount: 5,
              internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
            } as google.maps.places.SearchByTextRequest);

            if (places && places.length > 0) {
              const built = buildCityFromGooglePlace(places[0]);
              if (built) {
                setAttributions(built.attrTexts);
                previewTargetCity(built.nearest, built.next, 14);
                setDropdownDismissed(true);
                return;
              }
            }
          } catch (err: unknown) {
            if (isQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            if (isActivationOrPermissionError(err)) {
              handlePlacesUnavailable();
            }
          }
        }

        // 3) Fallback to server-side OSM / Photon geocoding proxy
        try {
          const serverItems = await fetchServerPlaceSearch(q);
          if (serverItems.length > 0) {
            const top = serverItems[0];
            const next = buildCitySpecFromServerItem(top);
            const nearest = findNearestBaseCity(top.lat, top.lng);
            setAttributions([]);
            previewTargetCity(nearest, next, 14);
            setDropdownDismissed(true);
            return;
          }
        } catch {
          // fall through to local preset fallback
        }

        // 4) Top partial preset match if external lookup had zero results
        if (localPresetMatches.length > 0) {
          const topMatch = localPresetMatches[0];
          const target =
            topMatch.kind === 'district'
              ? buildDistrictCitySpec(topMatch.city, topMatch.district)
              : topMatch.city;
          previewTargetCity(topMatch.city, target, 13);
          setDropdownDismissed(true);
          return;
        }

        setScanError(`'${q}'에 해당하는 위치를 찾지 못했습니다. 도시명이나 랜드마크로 다시 검색해 주세요.`);
      } finally {
        setSubmitSearching(false);
      }
    },
    [
      buildCityFromGooglePlace,
      canUseGooglePlaces,
      handlePlacesUnavailable,
      localPresetMatches,
      placesLib,
      previewTargetCity,
      searchInput,
      submitSearching,
    ]
  );

  const handleMapClick = useCallback(
    (e: { detail: { latLng?: google.maps.LatLngLiteral | null; placeId?: string | null } }) => {
      if (loadingMessage) return;

      if (e.detail.placeId && placesLib && canUseGooglePlaces) {
        const place = new placesLib.Place({
          id: e.detail.placeId,
          requestedLanguage: 'ko',
        });
        void applyPlaceSelectionAndLaunch(place);
        return;
      }

      if (e.detail.latLng) {
        const { lat, lng } = e.detail.latLng;
        const nearest = findNearestBaseCity(lat, lng);
        const inKorea = isInsideKorea(lat, lng);
        const isFar = Math.hypot(lat - nearest.lat, lng - nearest.lng) > 0.08;
        const seedCity: KoreaCitySpec = {
          ...nearest,
          id: `pin_${lat.toFixed(4)}_${lng.toFixed(4)}`,
          name: inKorea
            ? isFar
              ? `${nearest.province} 선택 지역`
              : nearest.name
            : isFar
              ? '해외 선택 도시'
              : nearest.name,
          province: inKorea ? nearest.province : isFar ? '해외' : nearest.province,
          region: inferGlobalRegion('', nearest.province, lat, lng),
          districtName: formatCoords(lat, lng),
          lat,
          lng,
          coordinates: formatCoords(lat, lng),
          landmarks: [],
        };
        setSelectedBaseCity(nearest);
        setDraftCity(seedCity);
        void launchLocationImmediateWithAdmin(seedCity, nearest, true);
      }
    },
    [
      applyPlaceSelectionAndLaunch,
      canUseGooglePlaces,
      launchLocationImmediateWithAdmin,
      loadingMessage,
      placesLib,
    ]
  );

  if (!isOpen) return null;

  const showSearchDropdown =
    !dropdownDismissed &&
    searchInput.trim() !== '' &&
    (localPresetMatches.length > 0 ||
      suggestions.length > 0 ||
      fallbackSuggestions.length > 0 ||
      isAutoLoading ||
      Boolean(autoError));

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Google 지도 전세계 도시·구역 선택"
    >
      {canUseGoogleMaps && <GooglePlacesBridge onPlacesReady={setPlacesLib} />}

      <div className="relative w-full max-w-6xl h-[90dvh] max-h-[92dvh] flex flex-col bg-[#0b1220] border border-white/15 rounded-2xl shadow-2xl overflow-hidden">
        {/* Quick non-blocking Loading Indicator when clicking directly on map */}
        {loadingMessage && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/65">
            <div className="px-5 py-3.5 rounded-xl bg-[#0e1729] border border-orange-500/60 text-sm font-semibold text-white shadow-2xl">
              {loadingMessage}
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Google 지도 기반 전세계 도시 · 구역 실제 지형 선택
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              한국 및 전세계 어디든 검색·지도 클릭 시 해당 좌표의 실제 건물·도로 배치를 그대로 3D로 불러옵니다
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
          {/* Left: Interactive Google Map (or graceful fallback when key unactivated) */}
          <div className="lg:col-span-7 relative flex flex-col min-h-[280px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#080d18]">
            {/* Search Bar */}
            <form
              onSubmit={(e) => void handleSearchSubmit(e)}
              className="p-3 bg-[#0c1424] border-b border-white/10 flex flex-col sm:flex-row gap-2 z-20 relative"
            >
              <div className="relative flex-1 flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setDropdownDismissed(false);
                    }}
                    onFocus={() => setDropdownDismissed(false)}
                    placeholder="한국·전세계 도시/장소 검색 (예: 강남역, 해운대, 도쿄, 파리)"
                    className="w-full pl-9 pr-8 py-2 text-sm bg-[#131e33] border border-white/12 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
                  />
                  {searchInput !== '' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        resetSession();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="검색어 지우기"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!searchInput.trim() || submitSearching}
                  className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors shrink-0"
                >
                  {submitSearching ? '검색중' : '검색'}
                </button>

                {showSearchDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#0f182a] border border-white/15 rounded-xl shadow-2xl max-h-64 overflow-y-auto z-50">
                    {localPresetMatches.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => handlePresetMatchSelect(m)}
                        className="w-full text-left px-3.5 py-2.5 text-xs sm:text-sm text-slate-100 hover:bg-orange-500/20 hover:text-white border-b border-white/5 flex items-center justify-between gap-2.5 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate font-medium">
                            {m.label}{' '}
                            <span className="text-[11px] text-slate-400 font-normal">
                              ({m.sublabel})
                            </span>
                          </span>
                        </span>
                        <span className="text-[11px] text-emerald-300 shrink-0">추천 · 바로가기</span>
                      </button>
                    ))}
                    {isAutoLoading && (
                      <div className="px-3.5 py-2.5 text-xs text-slate-400">
                        전세계 도시 · 장소 검색 중...
                      </div>
                    )}
                    {autoError && localPresetMatches.length === 0 && (
                      <div className="px-3.5 py-2.5 text-xs text-amber-300">{autoError}</div>
                    )}
                    {suggestions.map((sug) => {
                      const pred = sug.placePrediction;
                      if (!pred) return null;
                      return (
                        <button
                          key={pred.placeId || pred.text.text}
                          type="button"
                          onClick={() => void handleSuggestionSelect(sug)}
                          className="w-full text-left px-3.5 py-2.5 text-xs sm:text-sm text-slate-200 hover:bg-orange-500/20 hover:text-white border-b border-white/5 last:border-b-0 flex items-center justify-between gap-2.5 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                            <span className="truncate">{pred.text.text}</span>
                          </span>
                          <span className="text-[11px] text-orange-300 shrink-0">바로 불러오기</span>
                        </button>
                      );
                    })}
                    {fallbackSuggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleServerSuggestionSelect(item)}
                        className="w-full text-left px-3.5 py-2.5 text-xs sm:text-sm text-slate-200 hover:bg-orange-500/20 hover:text-white border-b border-white/5 last:border-b-0 flex items-center justify-between gap-2.5 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          <span className="truncate">
                            {item.label}
                            {item.sublabel ? ` (${item.sublabel})` : ''}
                          </span>
                        </span>
                        <span className="text-[11px] text-orange-300 shrink-0">바로 불러오기</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setMapTypeId((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))
                  }
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#152238] hover:bg-[#1c2d4a] text-xs font-medium text-slate-200 border border-white/10 cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5 text-sky-400" />
                  <span>{mapTypeId === 'roadmap' ? '위성' : '지도'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFocusCoords((prev) => ({ lat: 36.2, lng: 127.8, zoom: 7, seq: prev.seq + 1 }))
                  }
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#152238] hover:bg-[#1c2d4a] text-xs font-medium text-slate-200 border border-white/10 cursor-pointer whitespace-nowrap"
                  title="대한민국 전체 보기"
                >
                  <Compass className="w-3.5 h-3.5 text-slate-300" />
                  <span>한국</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFocusCoords((prev) => ({ lat: 24, lng: 15, zoom: 2, seq: prev.seq + 1 }))
                  }
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#152238] hover:bg-[#1c2d4a] text-xs font-medium text-slate-200 border border-white/10 cursor-pointer whitespace-nowrap"
                  title="전세계 보기"
                >
                  <Globe className="w-3.5 h-3.5 text-emerald-300" />
                  <span>세계</span>
                </button>
              </div>
            </form>

            {/* Google Map Canvas (or graceful fallback when key missing/unactivated) */}
            <div className="relative flex-1 w-full h-[280px] lg:h-full">
              {canUseGoogleMaps ? (
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={{ lat: 36.2, lng: 127.8 }}
                  defaultZoom={7}
                  mapTypeId={mapTypeId}
                  gestureHandling="greedy"
                  disableDefaultUI={true}
                  zoomControl={true}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  onClick={handleMapClick}
                  className="w-full h-full"
                >
                  <MapViewportController
                    focusLat={focusCoords.lat}
                    focusLng={focusCoords.lng}
                    focusZoom={focusCoords.zoom}
                    focusSeq={focusCoords.seq}
                  />

                  {searchPin && (
                    <AdvancedMarker
                      position={{ lat: searchPin.lat, lng: searchPin.lng }}
                      title={`${searchPin.label} - 클릭 시 즉시 3D 불러오기`}
                      onClick={() => launchCityImmediately(draftCity)}
                    >
                      <Pin
                        background="#10b981"
                        borderColor="#ecfdf5"
                        glyphColor="#ffffff"
                        scale={1.2}
                      />
                    </AdvancedMarker>
                  )}

                  {/* Korea + Global Major City Pins — single click launches that city immediately in 3D */}
                  {ALL_CITIES.map((city) => {
                    const active = selectedBaseCity.id === city.id;
                    return (
                      <AdvancedMarker
                        key={city.id}
                        position={{ lat: city.lat, lng: city.lng }}
                        title={`${city.name} (${city.province}) - 클릭 시 즉시 3D 불러오기`}
                        onClick={() => launchCityImmediately(city)}
                      >
                        <Pin
                          background={active ? '#f97316' : '#1e293b'}
                          borderColor={active ? '#fff7ed' : city.accentColor}
                          glyphColor={active ? '#ffffff' : city.accentColor}
                          scale={active ? 1.15 : 0.92}
                        />
                      </AdvancedMarker>
                    );
                  })}
                </GoogleMap>
              ) : (
                <OpenTileFallbackMap
                  focusLat={focusCoords.lat}
                  focusLng={focusCoords.lng}
                  focusZoom={focusCoords.zoom}
                  focusSeq={focusCoords.seq}
                  mapTypeId={mapTypeId}
                  selectedCityId={selectedBaseCity.id}
                  draftCity={draftCity}
                  searchPin={searchPin}
                  onSelectCityMarker={launchCityImmediately}
                  onClickCoordinates={(lat, lng) =>
                    handleMapClick({ detail: { latLng: { lat, lng } } })
                  }
                />
              )}
            </div>
          </div>

          {/* Right: 도·시·구 Quick-Click Selector */}
          <div className="lg:col-span-5 flex flex-col min-h-0 p-4 bg-[#0b1220]">
            {/* Region Filter */}
            <div className="flex items-center gap-1 p-1 bg-[#121c30] rounded-lg border border-white/10 overflow-x-auto shrink-0 mb-3">
              {KOREA_REGIONS.map((reg) => {
                const active = regionFilter === reg;
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => {
                      setRegionFilter(reg);
                      if (reg === '해외·아시아') {
                        setFocusCoords((prev) => ({ lat: 24, lng: 118, zoom: 3, seq: prev.seq + 1 }));
                      } else if (reg === '해외·미주/유럽/기타') {
                        setFocusCoords((prev) => ({ lat: 30, lng: -10, zoom: 2, seq: prev.seq + 1 }));
                      } else if (reg !== '전체') {
                        setFocusCoords((prev) => ({ lat: 36.2, lng: 127.8, zoom: 7, seq: prev.seq + 1 }));
                      }
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {reg}
                  </button>
                );
              })}
            </div>

            {/* 1단계 국가·도시 */}
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-1.5">
              <span>1단계 · 한국 및 해외 주요 도시 (클릭: 세부 지역 · 출격: 즉시 로드)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2 max-h-44 overflow-y-auto custom-scrollbar pr-1 mb-3 shrink-0">
              {filteredCities.map((city) => {
                const isSelected = selectedBaseCity.id === city.id;
                const dmg = cityDestructionHistory[city.id] ?? 0;
                return (
                  <div
                    key={city.id}
                    className={`flex items-center justify-between rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-orange-500/15 border-orange-500/80 text-white'
                        : 'bg-[#121b2d] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          launchCityImmediately(city);
                          return;
                        }
                        setSelectedBaseCity(city);
                        setDraftCity(city);
                        setScanError(null);
                        setFocusCoords((prev) => ({
                          lat: city.lat,
                          lng: city.lng,
                          zoom: 12,
                          seq: prev.seq + 1,
                        }));
                      }}
                      className="flex-1 text-left px-2.5 py-2 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-semibold truncate">{city.name}</div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {dmg > 0 ? `파괴율 ${dmg.toFixed(0)}%` : city.province}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => launchCityImmediately(city)}
                      className="px-2 py-2 mr-1 rounded text-[11px] font-semibold text-orange-300 hover:text-white hover:bg-orange-500/30 cursor-pointer shrink-0"
                      title={`${city.name} 즉시 3D 불러오기`}
                    >
                      출격
                    </button>
                  </div>
                );
              })}
            </div>

            {/* 2단계 주요 구역 — Clicking ANY district immediately loads it in 3D */}
            <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
              2단계 · {selectedBaseCity.name} 주요 구역 클릭 즉시 3D 불러오기
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3 shrink-0">
              <button
                type="button"
                onClick={() => launchCityImmediately(selectedBaseCity)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border bg-sky-500/20 border-sky-400/70 text-sky-100 hover:bg-sky-500/35 cursor-pointer transition-colors"
              >
                {selectedBaseCity.name} 전체 바로 불러오기
              </button>
              {selectedBaseCity.districts?.map((d) => {
                const active = draftCity.districtName === d.name;
                return (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => applyDistrictPresetImmediate(selectedBaseCity, d)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'bg-orange-500/25 border-orange-400 text-orange-100'
                        : 'bg-[#121b2d] border-white/10 text-slate-200 hover:border-orange-400/70 hover:bg-orange-500/15'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>

            {/* Active Target Preview + Nearby Scan */}
            <div className="flex-1 min-h-0 flex flex-col justify-between bg-[#10192b] border border-white/12 rounded-xl p-3.5 overflow-y-auto custom-scrollbar">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-orange-400 font-semibold">
                      {draftCity.province} · {draftCity.region}
                    </div>
                    <h3 className="text-sm font-bold text-white truncate mt-0.5">
                      {draftCity.name}{' '}
                      {draftCity.districtName ? `· ${draftCity.districtName}` : ''}
                    </h3>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                    {draftCity.coordinates}
                  </span>
                </div>

                {draftCity.fullAddress && (
                  <p className="text-[11px] text-sky-300 mt-1 truncate">{draftCity.fullAddress}</p>
                )}

                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {draftCity.description}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#18253d] border border-sky-400/30 text-[11px] text-sky-200">
                    <Globe className="w-3 h-3 text-sky-400" />
                    실제 지도 건물 · 높이 · 도로 실시간 3D 추출
                  </span>
                </div>

                {scanError && <p className="text-xs text-amber-300 mt-2">{scanError}</p>}
                {attributions.length > 0 && (
                  <p className="text-[10px] text-slate-500 mt-2">
                    제공: {attributions.join(', ')}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => launchCityImmediately(draftCity)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors shadow-lg"
                >
                  <Navigation className="w-4 h-4" />
                  <span>이 구역 실제 3D 지형 불러오기</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
