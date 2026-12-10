import { CityLandmarkSpec, LandmarkType } from '../types/city';

export interface WorldLandmarkCatalogEntry {
  type: LandmarkType;
  name: string;
  lat: number;
  lng: number;
  rotationY?: number;
  scale?: number;
  matchRadiusMeters?: number;
}

/**
 * Real-world GPS coordinates for Korean and global architectural landmarks.
 * Used both for automatic injection into Overture/OSM real-world maps and for
 * matching searched landmarks anywhere in the world.
 */
export const WORLD_LANDMARK_CATALOG: WorldLandmarkCatalogEntry[] = [
  // Seoul & 수도권
  { type: 'lotte_tower', name: '롯데월드타워', lat: 37.5125, lng: 127.1025, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'namsan_tower', name: 'N서울타워', lat: 37.5512, lng: 126.9882, scale: 1.0, matchRadiusMeters: 900 },
  { type: 'gyeongbokgung', name: '경복궁 근정전', lat: 37.5786, lng: 126.977, scale: 1.0, matchRadiusMeters: 650 },
  { type: 'gwanghwamun', name: '광화문', lat: 37.576, lng: 126.9769, scale: 1.0, matchRadiusMeters: 520 },
  { type: 'sungnyemun', name: '숭례문(남대문)', lat: 37.56, lng: 126.9753, scale: 1.0, matchRadiusMeters: 780 },
  { type: 'ddp_seoul', name: '동대문디자인플라자(DDP)', lat: 37.5665, lng: 127.009, scale: 1.0, matchRadiusMeters: 900 },
  { type: '63_building', name: '63스퀘어 (63빌딩)', lat: 37.5196, lng: 126.9403, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'coex_trade', name: '트레이드타워 (코엑스)', lat: 37.5111, lng: 127.0613, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'han_bridge', name: '한강대교', lat: 37.5177, lng: 126.9589, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'suwon_hwaseong', name: '수원화성 팔달문', lat: 37.2776, lng: 127.0169, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'suwon_stadium', name: '수원 월드컵경기장', lat: 37.2865, lng: 127.0369, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'posco_songdo', name: '송도 동북아무역타워', lat: 37.3891, lng: 126.6443, scale: 1.0, matchRadiusMeters: 800 },
  { type: 'tri_bowl', name: '송도 트라이보울', lat: 37.3929, lng: 126.6331, scale: 1.0, matchRadiusMeters: 800 },
  { type: 'incheon_bridge', name: '인천대교', lat: 37.4139, lng: 126.565, scale: 1.0, matchRadiusMeters: 1200 },

  // 영남·충청·호남·강원·제주
  { type: 'haeundae_lct', name: '해운대 엘시티', lat: 35.1609, lng: 129.1688, scale: 1.0, matchRadiusMeters: 900 },
  { type: 'gwangan_bridge', name: '광안대교', lat: 35.1462, lng: 129.1286, scale: 1.05, matchRadiusMeters: 1200 },
  { type: 'busan_tower', name: '부산타워 (용두산)', lat: 35.1012, lng: 129.0323, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'daegu_83tower', name: '대구 83타워', lat: 35.8533, lng: 128.5666, scale: 1.05, matchRadiusMeters: 1100 },
  { type: 'daejeon_hanbit', name: '대전 엑스포 한빛탑', lat: 36.3766, lng: 127.3881, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'expo_bridge', name: '엑스포다리', lat: 36.3738, lng: 127.3882, rotationY: Math.PI / 2, scale: 1.0, matchRadiusMeters: 800 },
  { type: 'gwangju_stadium', name: '광주 기아 챔피언스필드', lat: 35.1681, lng: 126.8891, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'mudeungsan_pillar', name: '무등산 서석대 주상절리', lat: 35.1257, lng: 126.9936, scale: 1.1, matchRadiusMeters: 1100 },
  { type: 'ulsan_crane', name: '울산 HD현대 조선소 골리앗', lat: 35.5051, lng: 129.4235, scale: 1.05, matchRadiusMeters: 1100 },
  { type: 'ulsan_bridge', name: '울산대교', lat: 35.5067, lng: 129.3851, rotationY: Math.PI / 2, scale: 1.0, matchRadiusMeters: 1100 },
  { type: 'sejong_complex', name: '정부세종청사', lat: 36.5041, lng: 127.2654, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'ieung_bridge', name: '금강 이응다리', lat: 36.4847, lng: 127.2849, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'jeonju_hanok', name: '전주 경기전 · 한옥마을', lat: 35.8152, lng: 127.1498, scale: 1.05, matchRadiusMeters: 750 },
  { type: 'jeondong_cathedral', name: '전주 전동성당', lat: 35.8133, lng: 127.1492, scale: 1.0, matchRadiusMeters: 650 },
  { type: 'gangneung_suncruise', name: '정동진 썬크루즈', lat: 37.6836, lng: 129.0414, scale: 1.0, matchRadiusMeters: 1000 },
  { type: 'gyeongpodae', name: '강릉 경포대 누각', lat: 37.7955, lng: 128.8965, scale: 1.0, matchRadiusMeters: 850 },
  { type: 'hallasan', name: '한라산 백록담', lat: 33.3617, lng: 126.5292, scale: 1.15, matchRadiusMeters: 1500 },
  { type: 'jeju_airport', name: '제주국제공항 관제탑', lat: 33.5113, lng: 126.493, scale: 1.0, matchRadiusMeters: 900 },
  { type: 'cheomseongdae', name: '경주 첨성대', lat: 35.8347, lng: 129.219, scale: 1.1, matchRadiusMeters: 900 },
  { type: 'bulguksa', name: '경주 불국사', lat: 35.79, lng: 129.3321, scale: 1.05, matchRadiusMeters: 950 },

  // World Landmarks (Asia, Americas, Europe, Middle East, Oceania)
  { type: 'tokyo_tower', name: '도쿄 타워', lat: 35.6586, lng: 139.7454, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'tokyo_skytree', name: '도쿄 스카이트리', lat: 35.7101, lng: 139.8107, scale: 1.05, matchRadiusMeters: 1000 },
  { type: 'osaka_castle', name: '오사카성 천수각', lat: 34.6873, lng: 135.5262, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'taipei_101', name: '타이베이 101', lat: 25.0339, lng: 121.5645, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'marina_bay_sands', name: '마리나 베이 샌즈', lat: 1.2834, lng: 103.8607, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'mahanakhon', name: '킹파워 마하나콘', lat: 13.7235, lng: 100.5284, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'empire_state', name: '엠파이어 스테이트 빌딩', lat: 40.7484, lng: -73.9857, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'one_world_trade', name: '원 월드 트레이드 센터', lat: 40.7127, lng: -74.0134, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'statue_of_liberty', name: '자유의 여신상', lat: 40.6892, lng: -74.0445, scale: 1.1, matchRadiusMeters: 1000 },
  { type: 'transamerica_pyramid', name: '트랜스아메리카 피라미드', lat: 37.7952, lng: -122.4028, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'golden_gate', name: '금문교 (Golden Gate Bridge)', lat: 37.8199, lng: -122.4783, scale: 1.05, matchRadiusMeters: 1300 },
  { type: 'big_ben', name: '빅벤 (엘리자베스 타워)', lat: 51.5007, lng: -0.1246, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'the_shard', name: '더 샤드 (The Shard)', lat: 51.5045, lng: -0.0865, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'tower_bridge', name: '런던 타워 브리지', lat: 51.5055, lng: -0.0754, scale: 1.0, matchRadiusMeters: 950 },
  { type: 'eiffel_tower', name: '에펠탑 (Eiffel Tower)', lat: 48.8584, lng: 2.2945, scale: 1.08, matchRadiusMeters: 950 },
  { type: 'arc_de_triomphe', name: '파리 개선문', lat: 48.8738, lng: 2.295, scale: 1.05, matchRadiusMeters: 900 },
  { type: 'louvre_pyramid', name: '루브르 박물관 유리 피라미드', lat: 48.861, lng: 2.3358, scale: 1.05, matchRadiusMeters: 850 },
  { type: 'colosseum', name: '로마 콜로세움', lat: 41.8902, lng: 12.4922, scale: 1.08, matchRadiusMeters: 950 },
  { type: 'st_peters_basilica', name: '바티칸 성 베드로 대성당', lat: 41.9022, lng: 12.4539, scale: 1.05, matchRadiusMeters: 950 },
  { type: 'burj_khalifa', name: '부르즈 칼리파', lat: 25.1972, lng: 55.2744, scale: 1.08, matchRadiusMeters: 1000 },
  { type: 'sydney_opera', name: '시드니 오페라하우스', lat: -33.8568, lng: 151.2153, scale: 1.08, matchRadiusMeters: 900 },
  { type: 'harbour_bridge', name: '시드니 하버 브리지', lat: -33.8523, lng: 151.2108, rotationY: 0.45, scale: 1.0, matchRadiusMeters: 1000 },
];

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findLandmarksNearLatLng(
  centerLat: number,
  centerLng: number,
  scaleFactor: number
): CityLandmarkSpec[] {
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const matched: CityLandmarkSpec[] = [];

  for (const item of WORLD_LANDMARK_CATALOG) {
    const dist = haversineMeters(centerLat, centerLng, item.lat, item.lng);
    const maxDist = item.matchRadiusMeters ?? 850;
    if (dist > maxDist) continue;

    const eastMeters = (item.lng - centerLng) * metersPerDegLng;
    const northMeters = (item.lat - centerLat) * metersPerDegLat;
    let sx = eastMeters * scaleFactor;
    let sz = -northMeters * scaleFactor;

    // Keep landmarks clearly visible within the active 3D scene perimeter
    const maxCoord = 66;
    const mag = Math.max(Math.abs(sx), Math.abs(sz));
    if (mag > maxCoord) {
      const k = maxCoord / mag;
      sx *= k;
      sz *= k;
    }

    matched.push({
      type: item.type,
      name: item.name,
      position: [sx, sz],
      rotationY: item.rotationY,
      scale: item.scale ?? 1.0,
    });
  }

  return matched;
}
