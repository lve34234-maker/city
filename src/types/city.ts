export type KoreaRegion =
  | '수도권'
  | '강원·충청'
  | '영남권'
  | '호남·제주'
  | '해외·아시아'
  | '해외·미주/유럽/기타';

export type TerrainType = 'river' | 'coastal' | 'basin' | 'island';

export type LandmarkType =
  | 'lotte_tower'
  | 'namsan_tower'
  | 'gyeongbokgung'
  | 'han_bridge'
  | 'gwangan_bridge'
  | 'haeundae_lct'
  | 'busan_tower'
  | 'incheon_bridge'
  | 'posco_songdo'
  | 'tri_bowl'
  | 'daegu_83tower'
  | 'daejeon_hanbit'
  | 'expo_bridge'
  | 'gwangju_stadium'
  | 'mudeungsan_pillar'
  | 'ulsan_crane'
  | 'ulsan_bridge'
  | 'suwon_hwaseong'
  | 'suwon_stadium'
  | 'sejong_complex'
  | 'ieung_bridge'
  | 'jeonju_hanok'
  | 'jeondong_cathedral'
  | 'gangneung_suncruise'
  | 'gyeongpodae'
  | 'hallasan'
  | 'dol_hareubang'
  | 'jeju_airport'
  | 'korean_castle'
  | 'foreign_castle'
  | 'real_place_tower';

export type CreatureId = 'godzilla' | 'dialga' | 'pikachu' | 'eternatus';
export type EternatusForm = 'normal' | 'eternamax';

export interface CityLandmarkSpec {
  type: LandmarkType;
  name: string;
  position: [number, number]; // x, z on city plane
  rotationY?: number;
  scale?: number;
}

export interface DistrictPreset {
  name: string; // e.g. "강남구", "해운대구", "분당구"
  lat: number;
  lng: number;
  densityBoost?: number;
  maxHeightBoost?: number;
  hanokRatio?: number;
  industrialRatio?: number;
  terrainOverride?: TerrainType;
  waterDirection?: 'horizontal' | 'south' | 'east' | 'west';
}

export interface KoreaCitySpec {
  id: string;
  name: string;
  englishName: string;
  region: KoreaRegion;
  province: string; // 도 / 광역행정구역
  districtName?: string; // 시/군/구 정밀 행정구역명
  fullAddress?: string; // Google Maps formattedAddress
  lat: number;
  lng: number;
  coordinates: string;
  mapPos: [number, number];
  terrain: TerrainType;
  waterDirection?: 'horizontal' | 'south' | 'east' | 'west';
  density: number; // 0.65 - 1.0
  maxHeight: number;
  hanokRatio: number; // 0 - 0.65
  apartmentRatio: number; // 0 - 0.5
  industrialRatio: number; // 0 - 0.45
  accentColor: string;
  groundTint: string;
  landmarks: CityLandmarkSpec[];
  districts?: DistrictPreset[];
  description: string;
  estimatedValueTrillionKRW: number;
}

export type WeaponCategory = '폭격/화력' | '에너지/중력' | '자연/재해' | '특수/융해';

export type WeaponId =
  | 'missile'
  | 'meteor'
  | 'laser'
  | 'nuke'
  | 'earthquake'
  | 'tornado'
  | 'virus'
  | 'blackhole'
  | 'blizzard'
  | 'railgun'
  | 'carpet_bomb'
  | 'lightning_storm'
  | 'antigravity'
  | 'volcano'
  | 'cluster_bomb'
  | 'sonic_boom'
  | 'solar_flare'
  | 'emp_storm';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  hotkey: string;
  category: WeaponCategory;
  blastRadius: number;
  damage: number;
  impulse: number;
  cooldownMs: number;
  accentHex: string;
  description: string;
}

export type InteractionMode = 'attack' | 'orbit';
export type CameraPreset = 'aerial' | 'low' | 'landmark' | CreatureId;

export interface CityDestructionStats {
  totalSegments: number;
  destroyedSegments: number;
  totalBuildings: number;
  destroyedBuildings: number;
  destructionPercent: number;
  estimatedLossTrillionKRW: number;
  shotsFired: number;
}
