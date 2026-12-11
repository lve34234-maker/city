import * as THREE from 'three';
import { KoreaCitySpec } from '../types/city';
import { CityMaterialLibrary } from './materials';
import { buildKoreaLandmark } from './landmarks';
import { DestructibleBuilding, DestructibleSegment, PedestrianAgent, TrafficCar } from './types';
import { createVehicleRigFactory } from './vehicles';
import { createPedestrianCrowd, PedestrianCrowdSystem } from './pedestrians';
import { buildPerimeterMountainRange } from './mountains';
import {
  AircraftPatrolSystem,
  CityZoneKind,
  createAircraftPatrolSystem,
  detectCityZoneKind,
} from './aircraft';

function createSeededRandom(seedStr: string) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROAD_CENTERS = [-48, -24, 0, 24, 48] as const;
const PARCEL_COORDS = [-40.5, -31.5, -16.5, -7.5, 7.5, 16.5, 31.5, 40.5] as const;

export interface BuiltCityResult {
  cityGroup: THREE.Group;
  groundCollider: THREE.Mesh;
  buildings: DestructibleBuilding[];
  segments: DestructibleSegment[];
  trafficCars: TrafficCar[];
  trafficMesh?: THREE.InstancedMesh;
  pedestrianSystem?: PedestrianCrowdSystem;
  zoneKind?: CityZoneKind;
  aircraftSystem?: AircraftPatrolSystem;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] };
}

export function buildCityScene(
  city: KoreaCitySpec,
  mats: CityMaterialLibrary,
  isNight: boolean,
  isSoftwareGl: boolean
): BuiltCityResult {
  const rand = createSeededRandom(`${city.id}_${city.districtName ?? ''}`);
  const cityGroup = new THREE.Group();
  const buildings: DestructibleBuilding[] = [];
  const segments: DestructibleSegment[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Extended natural outer terrain
  const outerTerrainGeo = trackGeo(new THREE.PlaneGeometry(380, 380, 1, 1));
  const outerTerrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(city.terrain === 'island' ? '#123044' : '#1b221e'),
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const outerTerrain = new THREE.Mesh(outerTerrainGeo, outerTerrainMat);
  outerTerrain.rotation.x = -Math.PI / 2;
  outerTerrain.position.y = -0.06;
  outerTerrain.receiveShadow = true;
  cityGroup.add(outerTerrain);

  // Central urban ground plane: exact 120x120m = 5x5 blocks of 24m
  const cityPadGeo = trackGeo(new THREE.PlaneGeometry(120, 120, 1, 1));
  const cityPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mats.roadTexture,
      bumpMap: mats.roadBumpTexture,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  );
  const groundCollider = new THREE.Mesh(cityPadGeo, cityPadMat);
  groundCollider.rotation.x = -Math.PI / 2;
  groundCollider.position.y = 0;
  groundCollider.receiveShadow = true;
  cityGroup.add(groundCollider);

  // 2. Animated PBR Water bodies + embankments
  const waterMat = trackMat(mats.createWaterMaterial(isNight));

  const isPointInWater = (x: number, z: number): boolean => {
    if (city.terrain === 'river') {
      return z > -7.2 && z < 7.2;
    }
    if (city.terrain === 'coastal') {
      if (city.waterDirection === 'south') return z > 22;
      if (city.waterDirection === 'east') return x > 22;
      if (city.waterDirection === 'west') return x < -22;
    }
    if (city.terrain === 'island') {
      return z > 22 || Math.hypot(x, z) > 54;
    }
    return false;
  };

  if (city.terrain === 'river') {
    const riverGeo = trackGeo(new THREE.PlaneGeometry(380, 14.4));
    const river = new THREE.Mesh(riverGeo, waterMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.04, 0);
    river.receiveShadow = true;
    cityGroup.add(river);

    // Concrete riverfront embankment walls
    const bankGeo = trackGeo(new THREE.BoxGeometry(120, 0.35, 0.7));
    [-7.35, 7.35].forEach((bz) => {
      const bank = new THREE.Mesh(bankGeo, mats.stoneFortress);
      bank.position.set(0, 0.17, bz);
      bank.receiveShadow = true;
      cityGroup.add(bank);
    });
  } else if (city.terrain === 'coastal') {
    const seaGeo = trackGeo(new THREE.PlaneGeometry(380, 160));
    const sea = new THREE.Mesh(seaGeo, waterMat);
    sea.rotation.x = -Math.PI / 2;
    const seawallGeo = trackGeo(new THREE.BoxGeometry(120, 0.45, 0.8));
    if (city.waterDirection === 'south') {
      sea.position.set(0, 0.04, 102);
      const wall = new THREE.Mesh(seawallGeo, mats.stoneFortress);
      wall.position.set(0, 0.22, 22);
      cityGroup.add(wall);
    } else if (city.waterDirection === 'east') {
      sea.rotation.z = Math.PI / 2;
      sea.position.set(102, 0.04, 0);
      const wall = new THREE.Mesh(seawallGeo, mats.stoneFortress);
      wall.rotation.y = Math.PI / 2;
      wall.position.set(22, 0.22, 0);
      cityGroup.add(wall);
    } else if (city.waterDirection === 'west') {
      sea.rotation.z = Math.PI / 2;
      sea.position.set(-102, 0.04, 0);
      const wall = new THREE.Mesh(seawallGeo, mats.stoneFortress);
      wall.rotation.y = Math.PI / 2;
      wall.position.set(-22, 0.22, 0);
      cityGroup.add(wall);
    }
    sea.receiveShadow = true;
    cityGroup.add(sea);
  } else if (city.terrain === 'island') {
    const seaGeo = trackGeo(new THREE.PlaneGeometry(380, 160));
    const sea = new THREE.Mesh(seaGeo, waterMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, 0.04, 102);
    cityGroup.add(sea);
  }

  // 3. Sculpted Multi-Ridge Korean Granite Mountain Range
  const mountainRange = buildPerimeterMountainRange({
    terrain: city.terrain,
    waterDirection: city.waterDirection,
    innerDist: 70,
    outerDist: 175,
    maxHeight: city.terrain === 'basin' ? 38 : 29,
    isNight,
    isSoftwareGl,
    rand,
    trackGeo,
    trackMat,
  });
  cityGroup.add(mountainRange);

  // 4. Signature Landmarks
  const landmarkClearZones: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  city.landmarks.forEach((lm) => {
    const { group, building } = buildKoreaLandmark(lm, mats, isNight, isSoftwareGl);
    cityGroup.add(group);
    buildings.push(building);
    building.segments.forEach((seg) => {
      geometries.push(seg.mesh.geometry);
      segments.push(seg);
    });
    const isBridge =
      lm.type.includes('bridge') || lm.type === 'sejong_complex';
    landmarkClearZones.push({
      x: lm.position[0],
      z: lm.position[1],
      rx: lm.type === 'hallasan' ? 20 : isBridge ? 17 : 11.5,
      rz: lm.type === 'hallasan' ? 20 : isBridge ? 17 : 11.5,
    });
  });

  const isNearLandmark = (x: number, z: number): boolean => {
    for (const zone of landmarkClearZones) {
      if (Math.abs(x - zone.x) < zone.rx && Math.abs(z - zone.z) < zone.rz) return true;
    }
    return false;
  };

  // 5. Block-Aligned Multi-Story Destructible Urban Architecture
  const glassMat = isNight ? mats.glassTowerNight : mats.glassTowerDay;
  const treePositions: Array<{ x: number; z: number; scale: number }> = [];

  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitCylGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 14));

  const createGenericSeg = (
    bId: string,
    floorIndex: number,
    segIndex: number,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    hp: number,
    debrisColor: number,
    rotY = 0
  ): DestructibleSegment => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.y = rotY;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    cityGroup.add(mesh);

    return {
      id: `${bId}_s${segIndex}`,
      buildingId: bId,
      floorIndex,
      mesh,
      worldPos: new THREE.Vector3(x, y, z),
      halfExtents: new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5),
      hp,
      maxHp: hp,
      destroyed: false,
      debrisColor,
      materialCloned: false,
      tiltAxis: new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).normalize(),
      basePosition: new THREE.Vector3(x, y, z),
      baseRotation: new THREE.Euler(0, rotY, 0),
      falling: false,
      fallVelY: 0,
      targetY: y,
      fallTiltSpeed: (rand() - 0.5) * 1.1,
      fallDirX: (rand() - 0.5) * 1.6,
      fallDirZ: (rand() - 0.5) * 1.6,
      smokeTimer: rand() * 0.4,
    };
  };

  let bCounter = 0;
  const hospitalCrossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.72,
      roughness: 0.3,
    })
  );
  const coneRoofGeo = trackGeo(new THREE.ConeGeometry(0.74, 1.3, 4));
  const domeRoofGeo = trackGeo(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));

  // Iterate strict parcel grid (never spawns on roads at -48, -24, 0, 24, 48!)
  for (const x of PARCEL_COORDS) {
    for (const z of PARCEL_COORDS) {
      if (isPointInWater(x, z) || isNearLandmark(x, z)) continue;

      const r = rand();
      if (r > city.density) {
        // Urban pocket park with trees
        if (rand() < 0.78) {
          treePositions.push({ x: x - 1.2, z: z - 1.0, scale: 0.85 + rand() * 0.3 });
          treePositions.push({ x: x + 1.3, z: z + 1.1, scale: 0.75 + rand() * 0.35 });
        }
        continue;
      }

      const bId = `b_${city.id}_${bCounter++}`;
      const bSegs: DestructibleSegment[] = [];
      let bLabel = '도심 건물';
      const distFromCenter = Math.hypot(x, z);
      const centerWeight = Math.max(0.28, 1 - distFromCenter / 68);

      // Strictly orthogonal road-aligned orientation
      const nearestRoadAngle =
        Math.abs(x % 24) < Math.abs(z % 24)
          ? (x > 0 ? -Math.PI / 2 : Math.PI / 2)
          : (z > 0 ? Math.PI : 0);

      const archRoll = rand();
      const urbanSpecialtyRoll = rand();

      if (archRoll < city.hanokRatio) {
        bLabel = '전통 한옥';
        const rotY = rand() < 0.5 ? 0 : Math.PI / 2;
        const w = 4.2 + rand() * 1.4;
        const d = 3.2 + rand() * 1.0;
        const wallH = 1.6 + rand() * 0.45;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.stoneFortress, x, 0.25, z, w + 0.5, 0.5, d + 0.5, 45, 0x9ca3af, rotY));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.hanokWall, x, 0.5 + wallH / 2, z, w, wallH, d, 38, 0xe6d7be, rotY));
        bSegs.push(
          createGenericSeg(
            bId,
            2,
            2,
            coneRoofGeo,
            mats.hanokRoof,
            x,
            0.5 + wallH + 0.65,
            z,
            w * 1.16,
            1.0,
            d * 1.16,
            28,
            0x334155,
            rotY + Math.PI / 4
          )
        );
      } else if (archRoll < city.hanokRatio + city.industrialRatio) {
        bLabel = '산업 플랜트';
        if (rand() < 0.5) {
          const rad = 3.4 + rand() * 1.4;
          const h = 3.8 + rand() * 3.4;
          bSegs.push(createGenericSeg(bId, 0, 0, unitCylGeo, mats.industrialTank, x, h / 2, z, rad, h, rad, 65, 0xcbd5e1));
          bSegs.push(createGenericSeg(bId, 1, 1, unitCylGeo, mats.craneAccent, x, h + 0.25, z, rad * 0.92, 0.5, rad * 0.92, 35, 0xf97316));
        } else {
          const w = 5.4 + rand() * 1.0;
          const d = 4.6 + rand() * 1.0;
          const h = 3.0 + rand() * 2.2;
          bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.bridgeDeck, x, h / 2, z, w, h, d, 68, 0x64748b, nearestRoadAngle));
          bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.steelTruss, x, h + 0.4, z, w * 0.7, 0.8, d * 0.7, 35, 0xe2e8f0, nearestRoadAngle));
          bSegs.push(createGenericSeg(bId, 2, 2, unitCylGeo, mats.craneAccent, x + w * 0.26, h + 1.4, z, 0.48, 2.2, 0.48, 28, 0xf97316));
        }
      } else if (urbanSpecialtyRoll < 0.065) {
        // Hospital: White multi-story wing + red cross rooftop H-helipad
        bLabel = '종합병원';
        const w = 5.4;
        const d = 4.2;
        const h = 7.4 + rand() * 4.5;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.commercialStone, x, 1.1, z, w + 0.5, 2.2, d + 0.5, 75, 0xcbd5e1, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.whiteFacadeMat, x, 2.2 + (h - 2.2) / 2, z, w, h - 2.2, d, 65, 0xf1f5f9, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 2, unitCylGeo, mats.bridgeDeck, x, h + 0.14, z, 2.5, 0.28, 2.5, 25, 0x475569));
        bSegs.push(createGenericSeg(bId, 2, 3, unitBoxGeo, hospitalCrossMat, x, h + 0.34, z, 1.5, 0.16, 0.5, 16, 0xef4444, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 4, unitBoxGeo, hospitalCrossMat, x, h + 0.34, z, 0.5, 0.16, 1.5, 16, 0xef4444, nearestRoadAngle));
      } else if (urbanSpecialtyRoll < 0.125) {
        // School / University hall: Terracotta brick campus block + clock tower + flagpole
        bLabel = '학교 · 캠퍼스';
        const w = 5.8;
        const d = 3.6;
        const h = 4.2 + rand() * 1.8;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.stoneFortress, x, 0.4, z, w + 0.4, 0.8, d + 0.4, 60, 0x94a3b8, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.terracottaBrick, x, 0.8 + h / 2, z, w, h, d, 58, 0xa44d3a, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 2, unitBoxGeo, mats.whiteFacadeMat, x, 0.8 + h + 0.55, z, 1.4, 1.1, 1.4, 30, 0xe2e8f0, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 3, unitCylGeo, mats.steelTruss, x, 0.8 + h + 1.8, z, 0.14, 1.6, 0.14, 14, 0x94a3b8));
      } else if (urbanSpecialtyRoll < 0.175) {
        // Church / Cathedral: Brick sanctuary + tall bell steeple + slate spire + gold finial
        bLabel = '성당 · 교회';
        const w = 4.0;
        const d = 5.6;
        const h = 4.4;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.terracottaBrick, x, h / 2, z, w, h, d, 68, 0xa44d3a, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, coneRoofGeo, mats.roofSlate, x, h + 0.75, z, w * 1.08, 1.15, d * 1.05, 32, 0x3b4252, nearestRoadAngle + Math.PI / 4));
        bSegs.push(createGenericSeg(bId, 1, 2, unitBoxGeo, mats.terracottaBrick, x, 3.6, z, 1.6, 7.2, 1.6, 52, 0xa44d3a, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 3, coneRoofGeo, mats.roofSlate, x, 8.2, z, 1.9, 1.7, 1.9, 26, 0x3b4252, nearestRoadAngle + Math.PI / 4));
        bSegs.push(createGenericSeg(bId, 2, 4, unitBoxGeo, mats.goldOrnament, x, 9.6, z, 0.16, 0.9, 0.16, 12, 0xfbbf24));
      } else if (urbanSpecialtyRoll < 0.23) {
        // Shopping Mall / Department Store: wide stone podium + neon sign strip + skylight vault
        bLabel = '쇼핑몰 · 백화점';
        const w = 5.8;
        const d = 5.6;
        const h = 4.8 + rand() * 2.2;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.commercialStone, x, 1.2, z, w, 2.4, d, 75, 0x94a3b8, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, glassMat, x, 2.4 + (h - 2.4) / 2, z, w * 0.96, h - 2.4, d * 0.96, 62, 0x38bdf8, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 2, unitBoxGeo, mats.neonSignMat, x, 2.55, z, w * 1.02, 0.34, d * 1.02, 24, 0x0ea5e9, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 3, unitBoxGeo, glassMat, x, h + 0.45, z, w * 0.6, 0.9, d * 0.55, 28, 0x7dd3fc, nearestRoadAngle));
      } else if (urbanSpecialtyRoll < 0.275) {
        // Civic / Museum / City Hall: Classical stone hall + verdigris copper dome
        bLabel = '공공청사 · 박물관';
        const w = 5.6;
        const d = 4.8;
        const h = 4.6;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.stoneFortress, x, 0.5, z, w + 0.6, 1.0, d + 0.6, 72, 0x9ca3af, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.whiteFacadeMat, x, 1.0 + h / 2, z, w, h, d, 68, 0xe2e8f0, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 2, unitCylGeo, mats.whiteFacadeMat, x, 1.0 + h + 0.45, z, 2.6, 0.9, 2.6, 35, 0xe2e8f0));
        bSegs.push(createGenericSeg(bId, 2, 3, domeRoofGeo, mats.copperVerdigris, x, 1.0 + h + 0.9, z, 2.5, 2.0, 2.5, 28, 0x4a9d86));
      } else if (urbanSpecialtyRoll < 0.33) {
        // Pitched-roof Urban Residence / Villa
        bLabel = '도심 주택 · 빌라';
        const w = 4.4 + rand() * 0.9;
        const d = 3.8 + rand() * 0.8;
        const h = 3.0 + rand() * 1.4;
        bSegs.push(createGenericSeg(bId, 0, 0, unitBoxGeo, mats.stoneFortress, x, 0.45, z, w + 0.3, 0.9, d + 0.3, 48, 0x94a3b8, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 1, 1, unitBoxGeo, mats.commercialStone, x, 0.9 + h / 2, z, w, h, d, 42, 0xcbd5e1, nearestRoadAngle));
        bSegs.push(createGenericSeg(bId, 2, 2, coneRoofGeo, mats.roofSlate, x, 0.9 + h + 0.65, z, w * 1.12, 1.05, d * 1.12, 24, 0x3b4252, nearestRoadAngle + Math.PI / 4));
      } else if (archRoll < city.hanokRatio + city.industrialRatio + city.apartmentRatio) {
        bLabel = '아파트 단지';
        const rotY = 0;
        const w = 5.6 + rand() * 0.8;
        const d = 2.6 + rand() * 0.6;
        const totalH = (7.2 + rand() * 8.0) * (0.72 + centerWeight * 0.44);
        const stories = 4;
        const storyH = totalH / stories;

        for (let s = 0; s < stories; s++) {
          const cy = s * storyH + storyH / 2;
          const hp = Math.max(32, 65 - s * 8);
          bSegs.push(
            createGenericSeg(
              bId,
              s,
              s,
              unitBoxGeo,
              mats.apartmentConcrete,
              x,
              cy,
              z,
              w,
              storyH * 0.98,
              d,
              hp,
              0xcbd5e1,
              rotY
            )
          );
        }
        bSegs.push(
          createGenericSeg(
            bId,
            stories,
            stories,
            unitBoxGeo,
            mats.stoneFortress,
            x,
            totalH + 0.5,
            z,
            w * 0.34,
            1.0,
            d * 0.68,
            26,
            0x94a3b8,
            rotY
          )
        );
      } else {
        // High-rise Commercial / Gold Hotel Skyscraper
        const isGoldHotel = rand() < 0.18;
        bLabel = isGoldHotel ? '특급 호텔 타워' : '도심 마천루';
        const rotY = nearestRoadAngle;
        const w = 4.2 + rand() * 1.4;
        const d = 4.2 + rand() * 1.4;
        const totalH = (6.0 + rand() * (city.maxHeight - 6.0)) * (0.48 + centerWeight * 0.76);
        const useGlass = totalH > 8.5 || rand() < 0.65;
        const baseMat = isGoldHotel ? mats.goldGlassTower : useGlass ? glassMat : mats.commercialStone;
        const debrisCol = isGoldHotel ? 0xfbbf24 : useGlass ? 0x38bdf8 : 0x94a3b8;
        const stories = totalH > 16 ? 6 : totalH > 10 ? 5 : 4;
        const storyH = totalH / stories;

        for (let s = 0; s < stories; s++) {
          const taper = s >= stories - 1 ? 0.8 : s === 0 ? 1.06 : 1 - s * 0.025;
          const cy = s * storyH + storyH / 2;
          const hp = Math.max(36, 85 - s * 8);
          const floorMat = s === 0 ? mats.commercialStone : s === stories - 1 && totalH > 14 ? mats.steelTruss : baseMat;
          bSegs.push(
            createGenericSeg(
              bId,
              s,
              s,
              unitBoxGeo,
              floorMat,
              x,
              cy,
              z,
              w * taper,
              storyH * 0.985,
              d * taper,
              hp,
              debrisCol,
              rotY
            )
          );
        }
        if (totalH > 8.5) {
          const topTaper = 0.8;
          bSegs.push(
            createGenericSeg(
              bId,
              stories,
              stories,
              unitBoxGeo,
              mats.bridgeDeck,
              x,
              totalH + 0.35,
              z,
              w * topTaper * 0.52,
              0.7,
              d * topTaper * 0.52,
              24,
              0x475569,
              rotY
            )
          );
        }
        if (totalH > 12) {
          bSegs.push(
            createGenericSeg(
              bId,
              stories + 1,
              stories + 1,
              unitCylGeo,
              mats.beaconRed,
              x,
              totalH + 1.5,
              z,
              0.2,
              1.9,
              0.2,
              18,
              0xef4444
            )
          );
        }
      }

      buildings.push({
        id: bId,
        name: bLabel,
        isLandmark: false,
        center: new THREE.Vector3(x, 0, z),
        segments: bSegs,
        destroyed: false,
      });
      bSegs.forEach((s) => segments.push(s));
    }
  }

  // 6. Multi-Lobe Lush InstancedMesh Park & Boulevard Trees
  if (treePositions.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.19, 1.05, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.9 }));
    const crownGeo = trackGeo(new THREE.IcosahedronGeometry(0.72, 1));
    const crownTopGeo = trackGeo(new THREE.IcosahedronGeometry(0.52, 1));
    const crownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.02 }));

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
    const crownTopMesh = new THREE.InstancedMesh(crownTopGeo, crownMat, treePositions.length);
    crownMesh.castShadow = !isSoftwareGl;
    crownTopMesh.castShadow = !isSoftwareGl;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    treePositions.forEach((tp, idx) => {
      const yaw = rand() * Math.PI * 2;
      dummy.position.set(tp.x, 0.52 * tp.scale, tp.z);
      dummy.scale.setScalar(tp.scale);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, 1.25 * tp.scale, tp.z);
      dummy.scale.set(tp.scale * 1.05, tp.scale * 0.92, tp.scale * 1.05);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(
        tp.x + Math.cos(yaw) * 0.18 * tp.scale,
        1.78 * tp.scale,
        tp.z + Math.sin(yaw) * 0.18 * tp.scale
      );
      dummy.scale.set(tp.scale * 0.95, tp.scale * 1.05, tp.scale * 0.95);
      dummy.updateMatrix();
      crownTopMesh.setMatrixAt(idx, dummy.matrix);

      const shade = isNight ? 0.45 : 0.92;
      const greenTone = 0.3 + rand() * 0.2;
      color.setRGB((0.13 + rand() * 0.07) * shade, (greenTone + 0.16) * shade, (0.12 + rand() * 0.06) * shade);
      crownMesh.setColorAt(idx, color);
      crownTopMesh.setColorAt(idx, color.clone().multiplyScalar(1.12));
    });

    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    crownTopMesh.instanceMatrix.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
    if (crownTopMesh.instanceColor) crownTopMesh.instanceColor.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    crownMesh.computeBoundingSphere();
    crownTopMesh.computeBoundingSphere();

    cityGroup.add(trunkMesh, crownMesh, crownTopMesh);
  }

  // 7. Sleek L-Arm Korean Urban Streetlamps aligned to sidewalk curbs!
  const lampSpecs: Array<{ x: number; z: number; rotY: number }> = [];
  for (const rc of ROAD_CENTERS) {
    for (let pos = -54; pos <= 54; pos += 12) {
      if (Math.abs(pos % 24) < 3.5) continue; // skip intersections
      if (!isPointInWater(pos, rc + 2.45)) lampSpecs.push({ x: pos, z: rc + 2.45, rotY: Math.PI }); // face road (-Z)
      if (!isPointInWater(pos, rc - 2.45)) lampSpecs.push({ x: pos, z: rc - 2.45, rotY: 0 }); // face road (+Z)
      if (rc !== 0 || city.terrain !== 'river') {
        if (!isPointInWater(rc + 2.45, pos)) lampSpecs.push({ x: rc + 2.45, z: pos, rotY: -Math.PI / 2 });
        if (!isPointInWater(rc - 2.45, pos)) lampSpecs.push({ x: rc - 2.45, z: pos, rotY: Math.PI / 2 });
      }
    }
  }

  if (lampSpecs.length > 0) {
    const baseGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.12, 0.24, 6));
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.07, 1.85, 6));
    const armGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.05, 0.56));
    const headGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.06, 0.28));
    const glowGeo = trackGeo(new THREE.PlaneGeometry(0.13, 0.22));
    glowGeo.rotateX(Math.PI / 2);

    const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.42 }));
    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: isNight ? '#fef08a' : '#e2e8f0',
      })
    );

    const baseMesh = new THREE.InstancedMesh(baseGeo, poleMat, lampSpecs.length);
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, lampSpecs.length);
    const armMesh = new THREE.InstancedMesh(armGeo, poleMat, lampSpecs.length);
    const headMesh = new THREE.InstancedMesh(headGeo, poleMat, lampSpecs.length);
    const glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, lampSpecs.length);
    const dummy = new THREE.Object3D();

    lampSpecs.forEach(({ x, z, rotY }, idx) => {
      const fx = Math.sin(rotY);
      const fz = Math.cos(rotY);

      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1);

      dummy.position.set(x, 0.12, z);
      dummy.updateMatrix();
      baseMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x, 1.05, z);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x + fx * 0.24, 1.94, z + fz * 0.24);
      dummy.updateMatrix();
      armMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x + fx * 0.5, 1.93, z + fz * 0.5);
      dummy.updateMatrix();
      headMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(x + fx * 0.5, 1.895, z + fz * 0.5);
      dummy.updateMatrix();
      glowMesh.setMatrixAt(idx, dummy.matrix);
    });

    [baseMesh, poleMesh, armMesh, headMesh, glowMesh].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    });
    cityGroup.add(baseMesh, poleMesh, armMesh, headMesh, glowMesh);
  }

  const zoneKind = detectCityZoneKind(city);

  // 8. Detailed Multi-Part PBR City Traffic Cars (or Tanks & Humvees in Military Bases)
  const maxCars = 36;
  const trafficCars: TrafficCar[] = [];
  const carColors = [0xf8fafc, 0x94a3b8, 0x1e293b, 0x2563eb, 0xf59e0b, 0xdc2626, 0x0d9488];
  const militaryColors = [0x4b5332, 0x3f4a2c, 0x5c6344, 0x9c8964, 0x7c6f52];
  const vehicleFactory = createVehicleRigFactory(isNight, isSoftwareGl, trackGeo, trackMat);

  for (let i = 0; i < maxCars; i++) {
    const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
    const candidates = ROAD_CENTERS.filter((rc) => {
      if (axis === 'x' && city.terrain === 'river' && rc === 0) return false;
      if (axis === 'x' && city.terrain === 'coastal' && city.waterDirection === 'south' && rc >= 24) return false;
      if (axis === 'z' && city.terrain === 'coastal' && city.waterDirection === 'east' && rc >= 24) return false;
      if (axis === 'z' && city.terrain === 'coastal' && city.waterDirection === 'west' && rc <= -24) return false;
      return true;
    });
    const laneCenter = candidates[Math.floor(rand() * candidates.length)] ?? -24;
    const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
    const laneOffset = dir === 1 ? 0.78 : -0.78;
    const coord = (rand() - 0.5) * 108;
    const pos =
      axis === 'x'
        ? new THREE.Vector3(coord, 0.24, laneCenter + laneOffset)
        : new THREE.Vector3(laneCenter + laneOffset, 0.24, coord);
    const isMilitaryUnit = zoneKind === 'military' && i % 5 !== 4;
    const milStyle = i % 2 === 0 ? 'tank' : 'humvee';
    const col = isMilitaryUnit
      ? militaryColors[Math.floor(rand() * militaryColors.length)]
      : carColors[Math.floor(rand() * carColors.length)];
    // Car forward axis is +X: +X=0, -X=PI, +Z=-PI/2, -Z=PI/2
    const yaw = axis === 'x' ? (dir === 1 ? 0 : Math.PI) : dir === 1 ? -Math.PI / 2 : Math.PI / 2;

    const car: TrafficCar = {
      active: true,
      axis,
      dir,
      laneCenter,
      laneOffset,
      style: isMilitaryUnit ? milStyle : undefined,
      speed: isMilitaryUnit
        ? milStyle === 'tank'
          ? 3.1 + rand() * 1.9
          : 5.4 + rand() * 3.2
        : 4.8 + rand() * 4.4,
      pos,
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(0, yaw, 0),
      angVel: new THREE.Vector3(),
      flung: false,
      respawnTimer: 0,
      color: col,
    };
    const carGroup = vehicleFactory.createVehicleMesh(car, i);
    cityGroup.add(carGroup);
    trafficCars.push(car);
  }

  // 8b. Commercial Airliners (Airports) or Fighter Jets (Military Bases) patrolling sky
  const aircraftSystem = createAircraftPatrolSystem(zoneKind, isNight, trackGeo, trackMat);
  if (aircraftSystem.units.length > 0) {
    cityGroup.add(aircraftSystem.group);
  }

  // 9. Articulated Sidewalk Pedestrians walking along concrete avenue sidewalks (인도)
  const skinTones = [0xf5d0b5, 0xedc4a3, 0xe0ac8b, 0xc68b67, 0xfbe2cc];
  const hairTones = [0x111827, 0x1f2937, 0x3b2417, 0x5c3a21, 0x92400e, 0xd97706];
  const topTones = [0xf8fafc, 0x1e293b, 0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed, 0x475569, 0xfbbf24, 0xdb2777];
  const pantsTones = [0x1e293b, 0x334155, 0x0f172a, 0x475569, 0x78716c, 0x1d4ed8];
  const pedestrianAgents: PedestrianAgent[] = [];

  for (let i = 0; i < 120; i++) {
    const axis: 'x' | 'z' = i % 2 === 0 ? 'x' : 'z';
    const candidates = ROAD_CENTERS.filter((rc) => {
      if (axis === 'x' && city.terrain === 'river' && rc === 0) return false;
      if (axis === 'x' && city.terrain === 'coastal' && city.waterDirection === 'south' && rc >= 24) return false;
      if (axis === 'z' && city.terrain === 'coastal' && city.waterDirection === 'east' && rc >= 24) return false;
      if (axis === 'z' && city.terrain === 'coastal' && city.waterDirection === 'west' && rc <= -24) return false;
      return true;
    });
    const roadCenter = candidates[Math.floor(rand() * candidates.length)] ?? -24;
    const sidewalkOffset = (rand() < 0.5 ? 1 : -1) * (2.26 + rand() * 0.34);
    const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
    let coord = (rand() - 0.5) * 104;
    if (city.terrain === 'river' && axis === 'z' && roadCenter !== 0 && Math.abs(coord) < 9.5) {
      coord = coord >= 0 ? 11 + rand() * 35 : -11 - rand() * 35;
    }

    const px = axis === 'x' ? coord : roadCenter + sidewalkOffset;
    const pz = axis === 'x' ? roadCenter + sidewalkOffset : coord;
    if (isPointInWater(px, pz) && !(city.terrain === 'river' && axis === 'z' && roadCenter === 0)) {
      continue;
    }

    const yaw = axis === 'x' ? (dir === 1 ? Math.PI / 2 : -Math.PI / 2) : dir === 1 ? 0 : Math.PI;
    pedestrianAgents.push({
      active: true,
      axis,
      dir,
      roadCenter,
      sidewalkOffset,
      baseY: 0.02,
      speed: 1.05 + rand() * 0.72,
      scale: 0.58 + rand() * 0.11,
      phase: rand() * Math.PI * 2,
      pos: new THREE.Vector3(px, 0.02, pz),
      vel: new THREE.Vector3(),
      yaw,
      flung: false,
      rotVel: new THREE.Vector3(),
      rotEuler: new THREE.Euler(0, yaw, 0),
      respawnTimer: 0,
      skinColor: skinTones[Math.floor(rand() * skinTones.length)],
      hairColor: hairTones[Math.floor(rand() * hairTones.length)],
      topColor: topTones[Math.floor(rand() * topTones.length)],
      pantsColor: pantsTones[Math.floor(rand() * pantsTones.length)],
    });
  }

  const pedestrianSystem = createPedestrianCrowd(pedestrianAgents, isSoftwareGl, trackGeo, trackMat);
  cityGroup.add(pedestrianSystem.group);

  return {
    cityGroup,
    groundCollider,
    buildings,
    segments,
    trafficCars,
    pedestrianSystem,
    zoneKind,
    aircraftSystem,
    disposables: { geometries, materials },
  };
}
