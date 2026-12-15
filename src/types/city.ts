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
  | '63_building'
  | 'ddp_seoul'
  | 'sungnyemun'
  | 'gwanghwamun'
  | 'coex_trade'
  | 'cheomseongdae'
  | 'bulguksa'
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
  | 'eiffel_tower'
  | 'arc_de_triomphe'
  | 'louvre_pyramid'
  | 'tokyo_tower'
  | 'tokyo_skytree'
  | 'osaka_castle'
  | 'taipei_101'
  | 'marina_bay_sands'
  | 'mahanakhon'
  | 'empire_state'
  | 'one_world_trade'
  | 'statue_of_liberty'
  | 'golden_gate'
  | 'transamerica_pyramid'
  | 'big_ben'
  | 'the_shard'
  | 'tower_bridge'
  | 'colosseum'
  | 'st_peters_basilica'
  | 'burj_khalifa'
  | 'sydney_opera'
  | 'harbour_bridge'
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
  | 'emp_storm'
  | 'orbital_cannon'
  | 'tsunami'
  | 'acid_rain'
  | 'hyper_drill'
  | 'plasma_nova'
  | 'napalm_strike';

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
export type PlayMode = 'destruction' | 'fps' | 'backrooms' | 'backrooms_dead';
export type CameraPreset = 'aerial' | 'low' | 'landmark' | CreatureId;

export interface CreatureFighterHud {
  id: CreatureId;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  accentHex: string;
}

export interface CreatureBattleHudState {
  active: boolean;
  fighters: CreatureFighterHud[];
  winnerId: CreatureId | null;
  winnerName: string | null;
}

export type FpsWeaponId =
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper'
  | 'grenade_launcher'
  | 'rpg'
  | 'minigun'
  | 'flamethrower'
  | 'railgun_fps'
  | 'plasma_pistol'
  | 'shockwave_cannon';

export type FpsWeaponCategory = '권총/기관단총' | '소총/저격' | '중화기/폭발' | '특수/에너지';

export interface FpsWeaponSpec {
  id: FpsWeaponId;
  name: string;
  shortName: string;
  category: FpsWeaponCategory;
  fireMode: string;
  damage: number;
  rangeLabel: string;
  accentHex: string;
  description: string;
}

export interface GtaBackroomsHudState {
  playMode: PlayMode;
  fpsWeapon: FpsWeaponId;
  fpsAiming: boolean;
  fpsScopeZoom: number;
  fpsRangeMeters: number | null;
  zombieCount: number;
  gtaHits: number;
  stamina: number; // 0-100
  fpsHp: number; // 0-100
  fpsMaxHp: number;
  fpsDead: boolean;
  fpsDeathCause: 'zombie' | 'fire' | 'creature' | 'explosion' | 'traffic' | null;
  fpsInfected: boolean;
  fpsBurning: boolean;
  fpsDamageFlash: boolean;
  hasSummonedVehicle: boolean;
  inVehicle: boolean;
  vehicleSpeedKmh: number;
  vehicleRocketCooldown: number; // 0-1 normalized remaining cooldown
  backroomsLevel: 0 | 2;
  noclipGlitch: boolean;
  noclipNotice: string | null;
  monsterDistance: number; // meters in Backrooms
  backroomsSurvivedSec: number;
  crashFlash: boolean;
}

export interface CityDestructionStats {
  cityId?: string;
  totalSegments: number;
  destroyedSegments: number;
  totalBuildings: number;
  destroyedBuildings: number;
  destructionPercent: number;
  estimatedLossTrillionKRW: number;
  shotsFired: number;
}

export type ThemeMode = 'dark' | 'light';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type WeatherCondition = 'clear' | 'rain' | 'storm' | 'snow' | 'fog';

export interface WeatherState {
  condition: WeatherCondition;
  intensity: number; // 0.2 - 1.0
  fogDensity: number; // 0.0 - 1.0
  windSpeed: number; // 0.0 - 1.0
}

export type SoundChannelId = 'explosion' | 'laser' | 'gunfire' | 'creature' | 'vehicle';

export interface SoundChannelSettings {
  explosion: number; // 폭발음 · 건물 붕괴
  laser: number;     // 레이저 · 플라즈마 · EMP
  gunfire: number;   // 1인칭 총기 · 타격
  creature: number;  // 좀비 · 괴수 · 백룸 괴물
  vehicle: number;   // 자동차 경적 · 주행 · 충돌 · 재해 환경음
}

export interface GameSettings {
  reflectionIntensity: number;
  soundVolume: number;
  soundMuted: boolean;
  soundChannels: SoundChannelSettings;
  theme: ThemeMode;
  graphicsQuality: GraphicsQuality;
}

export interface DestroyedCityEntry {
  recordId?: string;
  ownerId?: string;
  playerName?: string;
  isMine?: boolean;
  cityId: string;
  cityName: string;
  districtName?: string;
  province: string;
  destructionPercent: number;
  destroyedBuildings: number;
  totalBuildings: number;
  shotsFired: number;
  updatedAtMs: number;
}

export interface PlayerCareerStats {
  totalShotsFired: number;
  totalFpsHits: number;
  totalCompletedCities: number;
  totalDestroyedBuildings: number;
  maxDestructionPercent: number;
  totalPlayTimeSec: number;
}

export interface PlayerRankingEntry extends PlayerCareerStats {
  uid: string;
  playerName: string;
  rankScore: number;
  updatedAtMs: number;
  isMine?: boolean;
  isFallback?: boolean;
}

