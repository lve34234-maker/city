import * as THREE from 'three';
import { KoreaCitySpec } from '../types/city';
import { BuiltCityResult } from './cityBuilder';
import { buildKoreaLandmark } from './landmarks';
import { CityMaterialLibrary } from './materials';
import { isInsideKoreaLatLng, RealWorldGeoData } from './realWorldLoader';
import { DestructibleBuilding, DestructibleSegment, PedestrianAgent, TrafficCar } from './types';
import { createVehicleRigFactory } from './vehicles';
import { createPedestrianCrowd } from './pedestrians';
import { buildPerimeterMountainRange } from './mountains';
import { createAircraftPatrolSystem, detectCityZoneKind } from './aircraft';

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

/** Normalize ExtrudeGeometry UVs so architectural window textures align cleanly to story scale */
function scaleGeometryUVs(geo: THREE.BufferGeometry, uScale: number, vScale: number) {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
}

/** Build a merged ribbon BufferGeometry from 2D polyline paths */
function buildRibbonGeometry(
  paths: Array<{ points: Array<[number, number]>; halfWidth: number; y: number }>
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const path of paths) {
    const { points, halfWidth, y } = path;
    if (points.length < 2) continue;

    for (let i = 0; i < points.length - 1; i++) {
      const [x1, z1] = points[i];
      const [x2, z2] = points[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;

      const nx = (-dz / len) * halfWidth;
      const nz = (dx / len) * halfWidth;

      const ax = x1 + nx;
      const az = z1 + nz;
      const bx = x1 - nx;
      const bz = z1 - nz;
      const cx = x2 - nx;
      const cz = z2 - nz;
      const dxp = x2 + nx;
      const dzp = z2 + nz;

      // Two triangles (true CCW upward +Y normal in Three.js right-handed coords)
      positions.push(ax, y, az, cx, y, cz, bx, y, bz);
      positions.push(ax, y, az, dxp, y, dzp, cx, y, cz);
      for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
      uvs.push(0, 0, 1, len * 0.25, 1, 0, 0, 0, 0, len * 0.25, 1, len * 0.25);

      // End-cap disc quad at interior bends to avoid miter gaps
      if (i < points.length - 2) {
        const capR = halfWidth * 0.96;
        positions.push(x2 - capR, y, z2 - capR, x2 - capR, y, z2 + capR, x2 + capR, y, z2 + capR);
        positions.push(x2 - capR, y, z2 - capR, x2 + capR, y, z2 + capR, x2 + capR, y, z2 - capR);
        for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
        uvs.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

export function buildRealCityScene(
  city: KoreaCitySpec,
  geoData: RealWorldGeoData,
  mats: CityMaterialLibrary,
  isNight: boolean,
  isSoftwareGl: boolean
): BuiltCityResult {
  const rand = createSeededRandom(`${city.id}_${geoData.centerLat.toFixed(4)}_${geoData.centerLng.toFixed(4)}`);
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

  // 1. Extended Urban Ground Plane (collidable base)
  const outerTerrainGeo = trackGeo(new THREE.PlaneGeometry(380, 380, 1, 1));
  const outerTerrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isNight ? '#131922' : '#2a3038'),
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const groundCollider = new THREE.Mesh(outerTerrainGeo, outerTerrainMat);
  groundCollider.rotation.x = -Math.PI / 2;
  groundCollider.position.y = 0;
  groundCollider.receiveShadow = true;
  cityGroup.add(groundCollider);

  // Subtle central urban concrete block pad (~176x176 for 845m real-world city span)
  const urbanPadGeo = trackGeo(new THREE.PlaneGeometry(176, 176));
  const urbanPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isNight ? '#1d2431' : '#4a5361'),
      roughness: 0.88,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  );
  const urbanPad = new THREE.Mesh(urbanPadGeo, urbanPadMat);
  urbanPad.rotation.x = -Math.PI / 2;
  urbanPad.position.y = 0.01;
  urbanPad.receiveShadow = true;
  cityGroup.add(urbanPad);

  // 2. Real Parks & Green Spaces
  for (const park of geoData.parks) {
    if (park.points.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(park.points[0][0], -park.points[0][1]);
    for (let i = 1; i < park.points.length; i++) {
      shape.lineTo(park.points[i][0], -park.points[i][1]);
    }
    shape.closePath();
    const parkGeo = trackGeo(new THREE.ShapeGeometry(shape));
    parkGeo.rotateX(-Math.PI / 2);
    const parkMesh = new THREE.Mesh(parkGeo, mats.parkGrass);
    parkMesh.position.y = 0.03;
    parkMesh.receiveShadow = true;
    cityGroup.add(parkMesh);
  }

  // 3. Real Lakes, Rivers & Waterways (animated normal-mapped PBR water)
  const waterMat = trackMat(mats.createWaterMaterial(isNight));

  for (const wp of geoData.waterPolygons) {
    if (wp.points.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(wp.points[0][0], -wp.points[0][1]);
    for (let i = 1; i < wp.points.length; i++) {
      shape.lineTo(wp.points[i][0], -wp.points[i][1]);
    }
    shape.closePath();
    const wGeo = trackGeo(new THREE.ShapeGeometry(shape));
    wGeo.rotateX(-Math.PI / 2);
    const wMesh = new THREE.Mesh(wGeo, waterMat);
    wMesh.position.y = 0.05;
    wMesh.receiveShadow = true;
    cityGroup.add(wMesh);
  }

  if (geoData.waterways.length > 0) {
    const wwGeo = buildRibbonGeometry(
      geoData.waterways.map((ww) => ({
        points: ww.points,
        halfWidth: ww.width * 0.5,
        y: 0.045,
      }))
    );
    if (wwGeo) {
      trackGeo(wwGeo);
      const wwMesh = new THREE.Mesh(wwGeo, waterMat);
      wwMesh.receiveShadow = true;
      cityGroup.add(wwMesh);
    }
  }

  // 4. Real Road Network (Sidewalk Curbs + Asphalt Roads + Pedestrian Walkways + Railways + Bridges + Center Lanes)
  if (geoData.roads.length > 0) {
    const vehicleRoads = geoData.roads.filter(
      (r) => !['pedestrian', 'path', 'footway', 'rail', 'transit'].includes(r.kind)
    );
    const walkwayRoads = geoData.roads.filter((r) =>
      ['pedestrian', 'path', 'footway'].includes(r.kind)
    );
    const railRoads = geoData.roads.filter((r) => ['rail', 'transit'].includes(r.kind));

    // Sidewalk concrete curb bed under drivable roads & bridge decks
    if (vehicleRoads.length > 0) {
      const curbGeo = buildRibbonGeometry(
        vehicleRoads.map((r) => ({
          points: r.points,
          halfWidth: r.width * 0.5 + (r.isBridge ? 0.34 : 0.28),
          y: r.isBridge ? 0.36 : 0.062,
        }))
      );
      if (curbGeo) {
        trackGeo(curbGeo);
        const curbMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(isNight ? '#283244' : '#7b8794'),
            roughness: 0.9,
            metalness: 0.05,
          })
        );
        const curbMesh = new THREE.Mesh(curbGeo, curbMat);
        curbMesh.receiveShadow = true;
        cityGroup.add(curbMesh);
      }

      const asphaltGeo = buildRibbonGeometry(
        vehicleRoads.map((r) => ({
          points: r.points,
          halfWidth: r.width * 0.5,
          y: r.isBridge ? 0.41 : 0.082,
        }))
      );
      if (asphaltGeo) {
        trackGeo(asphaltGeo);
        const asphaltMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(isNight ? '#111722' : '#1b2029'),
            roughness: 0.84,
            metalness: 0.08,
          })
        );
        const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
        asphaltMesh.receiveShadow = true;
        cityGroup.add(asphaltMesh);
      }

      const centerLinePaths = vehicleRoads
        .filter((r) => r.hasCenterLine)
        .map((r) => ({
          points: r.points,
          halfWidth: 0.09,
          y: r.isBridge ? 0.432 : 0.102,
        }));
      const lineGeo = buildRibbonGeometry(centerLinePaths);
      if (lineGeo) {
        trackGeo(lineGeo);
        const lineMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: '#facc15',
          })
        );
        cityGroup.add(new THREE.Mesh(lineGeo, lineMat));
      }
    }

    // Pedestrian paths & walkways
    if (walkwayRoads.length > 0) {
      const walkGeo = buildRibbonGeometry(
        walkwayRoads.map((r) => ({
          points: r.points,
          halfWidth: r.width * 0.5,
          y: r.isBridge ? 0.39 : 0.072,
        }))
      );
      if (walkGeo) {
        trackGeo(walkGeo);
        const walkMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(isNight ? '#2c3442' : '#8a929e'),
            roughness: 0.92,
            metalness: 0.04,
          })
        );
        const walkMesh = new THREE.Mesh(walkGeo, walkMat);
        walkMesh.receiveShadow = true;
        cityGroup.add(walkMesh);
      }
    }

    // Railway & urban transit lines
    if (railRoads.length > 0) {
      const railGeo = buildRibbonGeometry(
        railRoads.map((r) => ({
          points: r.points,
          halfWidth: r.width * 0.5,
          y: r.isBridge ? 0.41 : 0.088,
        }))
      );
      if (railGeo) {
        trackGeo(railGeo);
        const railMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(isNight ? '#334155' : '#475569'),
            roughness: 0.55,
            metalness: 0.5,
          })
        );
        cityGroup.add(new THREE.Mesh(railGeo, railMat));
      }
    }
  }

  // 5. High-Detail Sculpted Korean Granite Mountain Range Ring
  const mountainRange = buildPerimeterMountainRange({
    terrain: city.terrain,
    waterDirection: city.waterDirection,
    innerDist: 108,
    outerDist: 215,
    maxHeight: city.terrain === 'basin' ? 38 : 28,
    isNight,
    isSoftwareGl,
    rand,
    trackGeo,
    trackMat,
  });
  cityGroup.add(mountainRange);

  // 6. Real-Coordinate Hero Korean & Global Landmarks (with preset fallback when viewing city center)
  const landmarkClearZones: Array<{ x: number; z: number; r: number }> = [];
  const landmarksToPlace = [...geoData.matchedLandmarks];
  if (
    landmarksToPlace.length === 0 &&
    city.landmarks.length > 0 &&
    Math.hypot(geoData.centerLat - city.lat, geoData.centerLng - city.lng) < 0.018
  ) {
    landmarksToPlace.push(...city.landmarks);
  }

  landmarksToPlace.forEach((lm) => {
    const { group, building } = buildKoreaLandmark(lm, mats, isNight, isSoftwareGl);
    cityGroup.add(group);
    buildings.push(building);
    building.segments.forEach((seg) => {
      geometries.push(seg.mesh.geometry);
      segments.push(seg);
    });
    const r =
      lm.type.includes('bridge') ||
      lm.type === 'golden_gate' ||
      lm.type === 'harbour_bridge' ||
      lm.type === 'tower_bridge'
        ? 14
        : lm.type === 'marina_bay_sands' ||
            lm.type === 'colosseum' ||
            lm.type === 'bulguksa' ||
            lm.type === 'suwon_hwaseong' ||
            lm.type === 'st_peters_basilica' ||
            lm.type === 'sydney_opera'
          ? 12
          : lm.type === 'lotte_tower' || lm.type === 'burj_khalifa'
            ? 9.5
            : 8.0;
    landmarkClearZones.push({ x: lm.position[0], z: lm.position[1], r });
  });

  const overlapsLandmark = (cx: number, cz: number): boolean => {
    for (const z of landmarkClearZones) {
      if (Math.hypot(cx - z.x, cz - z.z) < z.r) return true;
    }
    return false;
  };

  // 7. Real-World Extruded Polygon Buildings (Stacked Story-by-Story for Localized Destruction)
  const glassMat = isNight ? mats.glassTowerNight : mats.glassTowerDay;
  const unitCylGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const hospitalCrossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    })
  );
  const colorMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getTintedFacadeMat = (hex: number): THREE.MeshStandardMaterial => {
    const existing = colorMatCache.get(hex);
    if (existing) return existing;
    const tinted = mats.commercialStone.clone();
    tinted.color.setHex(hex).lerp(new THREE.Color(0xffffff), 0.22);
    colorMatCache.set(hex, tinted);
    trackMat(tinted);
    return tinted;
  };

  for (let bi = 0; bi < geoData.buildings.length; bi++) {
    const b = geoData.buildings[bi];
    if (overlapsLandmark(b.cx, b.cz)) continue;

    // Rotate polygon points into dominant-edge frame so UVs & OBB colliders align tightly
    const cosA = Math.cos(b.dominantAngle);
    const sinA = Math.sin(b.dominantAngle);
    const shape = new THREE.Shape();
    for (let i = 0; i < b.points.length; i++) {
      const [px, pz] = b.points[i];
      const lx = px * cosA + pz * sinA;
      const lz = -px * sinA + pz * cosA;
      if (i === 0) shape.moveTo(lx, -lz);
      else shape.lineTo(lx, -lz);
    }
    shape.closePath();

    const stories =
      b.height <= 2.6
        ? 1
        : Math.min(8, Math.max(2, Math.round(b.height / 2.75)));
    const storyH = b.height / stories;

    const storyGeo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: storyH * 0.985,
        bevelEnabled: false,
        steps: 1,
      })
    );
    storyGeo.rotateX(-Math.PI / 2);
    storyGeo.translate(0, -storyH * 0.4925, 0);
    scaleGeometryUVs(storyGeo, 0.16, 0.18);
    storyGeo.computeBoundingBox();

    const size = new THREE.Vector3();
    if (storyGeo.boundingBox) {
      storyGeo.boundingBox.getSize(size);
    } else {
      size.set(2, storyH, 2);
    }
    const halfExtents = new THREE.Vector3(
      Math.max(0.25, size.x * 0.5),
      Math.max(0.25, size.y * 0.5),
      Math.max(0.25, size.z * 0.5)
    );

    let mainMat: THREE.Material = mats.commercialStone;
    let podiumMat: THREE.Material = mats.commercialStone;
    let debrisColor = 0x94a3b8;
    const isKoreaLoc = isInsideKoreaLatLng(geoData.centerLat, geoData.centerLng);

    if (b.style === 'korean_castle' && isKoreaLoc) {
      mainMat = mats.brickCathedral;
      podiumMat = mats.stoneFortress;
      debrisColor = 0xb91c1c;
    } else if (b.style === 'foreign_castle') {
      mainMat = mats.stoneFortress;
      podiumMat = mats.stoneFortress;
      debrisColor = 0x9ca3af;
    } else if (b.style === 'school') {
      mainMat = mats.terracottaBrick;
      podiumMat = mats.stoneFortress;
      debrisColor = 0xa44d3a;
    } else if (b.style === 'hospital') {
      mainMat = mats.whiteFacadeMat;
      podiumMat = mats.commercialStone;
      debrisColor = 0xe2e8f0;
    } else if (b.style === 'church') {
      mainMat = b.baseColorHex ? getTintedFacadeMat(b.baseColorHex) : mats.terracottaBrick;
      podiumMat = mats.stoneFortress;
      debrisColor = 0x9f4a3c;
    } else if (b.style === 'temple') {
      mainMat = isKoreaLoc ? mats.brickCathedral : mats.hanokWall;
      podiumMat = mats.stoneFortress;
      debrisColor = 0xb91c1c;
    } else if (b.style === 'mall') {
      mainMat = glassMat;
      podiumMat = mats.commercialStone;
      debrisColor = 0x38bdf8;
    } else if (b.style === 'stadium') {
      mainMat = mats.whiteFacadeMat;
      podiumMat = mats.stoneFortress;
      debrisColor = 0xcbd5e1;
    } else if (b.style === 'civic') {
      mainMat = mats.whiteFacadeMat;
      podiumMat = mats.stoneFortress;
      debrisColor = 0xd6d3d1;
    } else if (b.style === 'hotel') {
      mainMat = mats.goldGlassTower;
      podiumMat = mats.commercialStone;
      debrisColor = 0xfbbf24;
    } else if (b.style === 'glass') {
      mainMat = glassMat;
      podiumMat = mats.commercialStone;
      debrisColor = 0x38bdf8;
    } else if (b.style === 'apartment') {
      mainMat = mats.apartmentConcrete;
      podiumMat = mats.apartmentConcrete;
      debrisColor = 0xcbd5e1;
    } else if (b.style === 'hanok') {
      mainMat = mats.hanokWall;
      podiumMat = mats.hanokWall;
      debrisColor = 0xe6d7be;
    } else if (b.style === 'industrial') {
      mainMat = mats.bridgeDeck;
      podiumMat = mats.bridgeDeck;
      debrisColor = 0x64748b;
    } else if (b.style === 'house') {
      mainMat = b.baseColorHex ? getTintedFacadeMat(b.baseColorHex) : mats.commercialStone;
      podiumMat = mats.stoneFortress;
      debrisColor = b.baseColorHex ?? 0xb8b2a6;
    } else if (b.baseColorHex) {
      mainMat = getTintedFacadeMat(b.baseColorHex);
      podiumMat = mainMat;
      debrisColor = b.baseColorHex;
    }

    const bId = `real_b_${b.id}`;
    const bSegs: DestructibleSegment[] = [];
    const rotY = -b.dominantAngle;

    for (let s = 0; s < stories; s++) {
      const cy = b.minY + s * storyH + storyH * 0.5;
      const segMat = s === 0 ? podiumMat : mainMat;
      const hp = Math.max(30, 82 - s * 7);

      const mesh = new THREE.Mesh(storyGeo, segMat);
      mesh.position.set(b.cx, cy, b.cz);
      mesh.rotation.y = rotY;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
      cityGroup.add(mesh);

      bSegs.push({
        id: `${bId}_s${s}`,
        buildingId: bId,
        floorIndex: s,
        mesh,
        worldPos: new THREE.Vector3(b.cx, cy, b.cz),
        halfExtents: halfExtents.clone(),
        hp,
        maxHp: hp,
        destroyed: false,
        debrisColor,
        materialCloned: false,
        tiltAxis: new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).normalize(),
        basePosition: new THREE.Vector3(b.cx, cy, b.cz),
        baseRotation: new THREE.Euler(0, rotY, 0),
        falling: false,
        fallVelY: 0,
        targetY: cy,
        fallTiltSpeed: (rand() - 0.5) * 1.1,
        fallDirX: (rand() - 0.5) * 1.6,
        fallDirZ: (rand() - 0.5) * 1.6,
        smokeTimer: rand() * 0.4,
      });
    }

    const pushRoofAddon = (
      addonSuffix: string,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      hpVal: number,
      col: number,
      ry = rotY
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = ry;
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      cityGroup.add(m);
      bSegs.push({
        id: `${bId}_${addonSuffix}`,
        buildingId: bId,
        floorIndex: stories,
        mesh: m,
        worldPos: new THREE.Vector3(x, y, z),
        halfExtents: new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5),
        hp: hpVal,
        maxHp: hpVal,
        destroyed: false,
        debrisColor: col,
        materialCloned: false,
        tiltAxis: new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).normalize(),
        basePosition: new THREE.Vector3(x, y, z),
        baseRotation: new THREE.Euler(0, ry, 0),
        falling: false,
        fallVelY: 0,
        targetY: y,
        fallTiltSpeed: (rand() - 0.5) * 1.1,
        fallDirX: (rand() - 0.5) * 1.5,
        fallDirZ: (rand() - 0.5) * 1.5,
        smokeTimer: 0.25,
      });
    };

    // Add distinct superstructures per real-world building style!
    if (b.style === 'hanok' || b.style === 'temple' || (b.style === 'korean_castle' && isKoreaLoc)) {
      const roofH = b.style === 'korean_castle' ? 1.15 : b.style === 'temple' ? 1.0 : 0.72;
      const roofGeo = trackGeo(
        new THREE.ExtrudeGeometry(shape, {
          depth: roofH,
          bevelEnabled: true,
          bevelThickness: 0.2,
          bevelSize: 0.3,
          bevelSegments: 2,
        })
      );
      roofGeo.rotateX(-Math.PI / 2);
      roofGeo.translate(0, -roofH * 0.5, 0);
      roofGeo.computeBoundingBox();
      const rSize = new THREE.Vector3();
      roofGeo.boundingBox?.getSize(rSize);

      const cy = b.minY + b.height + roofH * 0.42;
      const roofMesh = new THREE.Mesh(roofGeo, mats.hanokRoof);
      roofMesh.position.set(b.cx, cy, b.cz);
      roofMesh.rotation.y = rotY;
      roofMesh.castShadow = !isSoftwareGl;
      roofMesh.receiveShadow = true;
      cityGroup.add(roofMesh);

      bSegs.push({
        id: `${bId}_roof`,
        buildingId: bId,
        floorIndex: stories,
        mesh: roofMesh,
        worldPos: new THREE.Vector3(b.cx, cy, b.cz),
        halfExtents: rSize.multiplyScalar(0.5),
        hp: 34,
        maxHp: 34,
        destroyed: false,
        debrisColor: 0x334155,
        materialCloned: false,
        tiltAxis: new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).normalize(),
        basePosition: new THREE.Vector3(b.cx, cy, b.cz),
        baseRotation: new THREE.Euler(0, rotY, 0),
        falling: false,
        fallVelY: 0,
        targetY: cy,
        fallTiltSpeed: (rand() - 0.5) * 1.1,
        fallDirX: (rand() - 0.5) * 1.6,
        fallDirZ: (rand() - 0.5) * 1.6,
        smokeTimer: rand() * 0.4,
      });

      if (b.style === 'temple') {
        pushRoofAddon('finial', unitCylGeo, mats.goldOrnament, b.cx, b.minY + b.height + roofH + 0.55, b.cz, 0.35, 1.1, 0.35, 24, 0xfbbf24);
      }

      if (b.style === 'korean_castle') {
        // Crenellated granite castle battlements + corner watchtower finials
        const cornerR = Math.max(1.2, b.radius * 0.72);
        const towerGeo = trackGeo(new THREE.BoxGeometry(1.1, b.height + 1.2, 1.1));
        const turretRoofGeo = trackGeo(new THREE.ConeGeometry(1.0, 0.9, 4));
        const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
        angles.forEach((ang, ti) => {
          const tx = b.cx + Math.cos(ang) * cornerR * 0.65;
          const tz = b.cz + Math.sin(ang) * cornerR * 0.65;
          const th = (b.height + 1.2) * 0.5;
          const tMesh = new THREE.Mesh(towerGeo, mats.stoneFortress);
          tMesh.position.set(tx, b.minY + th, tz);
          tMesh.castShadow = !isSoftwareGl;
          tMesh.receiveShadow = true;
          cityGroup.add(tMesh);

          const trMesh = new THREE.Mesh(turretRoofGeo, mats.hanokRoof);
          trMesh.position.set(tx, b.minY + b.height + 1.6, tz);
          trMesh.rotation.y = Math.PI / 4;
          cityGroup.add(trMesh);

          bSegs.push({
            id: `${bId}_ct${ti}`,
            buildingId: bId,
            floorIndex: 0,
            mesh: tMesh,
            worldPos: tMesh.position.clone(),
            halfExtents: new THREE.Vector3(0.55, th, 0.55),
            hp: 75,
            maxHp: 75,
            destroyed: false,
            debrisColor: 0x9ca3af,
            materialCloned: false,
            tiltAxis: new THREE.Vector3(1, 0, 0),
            basePosition: tMesh.position.clone(),
            baseRotation: new THREE.Euler(),
            falling: false,
            fallVelY: 0,
            targetY: tMesh.position.y,
            fallTiltSpeed: 0.4,
            fallDirX: 0.4,
            fallDirZ: 0.4,
            smokeTimer: 0.2,
          });
        });
      }
    } else if (b.style === 'foreign_castle') {
      // Non-Korean stone turrets on corners
      const cornerR = Math.max(1.2, b.radius * 0.72);
      const turretGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.72, b.height + 1.4, 10));
      const coneGeo = trackGeo(new THREE.ConeGeometry(0.8, 1.3, 10));
      [0.25, 0.75, 1.25, 1.75].forEach((mult, ti) => {
        const ang = Math.PI * mult;
        const tx = b.cx + Math.cos(ang) * cornerR * 0.65;
        const tz = b.cz + Math.sin(ang) * cornerR * 0.65;
        const tMesh = new THREE.Mesh(turretGeo, mats.stoneFortress);
        tMesh.position.set(tx, b.minY + (b.height + 1.4) * 0.5, tz);
        cityGroup.add(tMesh);

        const cMesh = new THREE.Mesh(coneGeo, mats.roofSlate);
        cMesh.position.set(tx, b.minY + b.height + 2.0, tz);
        cityGroup.add(cMesh);

        bSegs.push({
          id: `${bId}_ft${ti}`,
          buildingId: bId,
          floorIndex: 0,
          mesh: tMesh,
          worldPos: tMesh.position.clone(),
          halfExtents: new THREE.Vector3(0.7, (b.height + 1.4) * 0.5, 0.7),
          hp: 75,
          maxHp: 75,
          destroyed: false,
          debrisColor: 0x9ca3af,
          materialCloned: false,
          tiltAxis: new THREE.Vector3(1, 0, 0),
          basePosition: tMesh.position.clone(),
          baseRotation: new THREE.Euler(),
          falling: false,
          fallVelY: 0,
          targetY: tMesh.position.y,
          fallTiltSpeed: 0.4,
          fallDirX: 0.4,
          fallDirZ: 0.4,
          smokeTimer: 0.2,
        });
      });
    } else if (b.style === 'hospital') {
      // Rooftop helipad pad + illuminated red medical cross emblem
      const topY = b.minY + b.height;
      const padR = Math.min(2.0, Math.max(0.95, b.radius * 0.52));
      pushRoofAddon('helipad', unitCylGeo, mats.bridgeDeck, b.cx, topY + 0.14, b.cz, padR * 2, 0.28, padR * 2, 32, 0x475569);
      pushRoofAddon('cross1', unitBoxGeo, hospitalCrossMat, b.cx, topY + 0.34, b.cz, padR * 1.15, 0.16, padR * 0.38, 18, 0xef4444);
      pushRoofAddon('cross2', unitBoxGeo, hospitalCrossMat, b.cx, topY + 0.34, b.cz, padR * 0.38, 0.16, padR * 1.15, 18, 0xef4444);
    } else if (b.style === 'church') {
      // Gothic steeple bell tower + slate spire + gold cross finial
      const topY = b.minY + b.height;
      const coneGeo = trackGeo(new THREE.ConeGeometry(0.55, 1.0, 4));
      pushRoofAddon('steeple', unitBoxGeo, mats.terracottaBrick, b.cx, topY + 0.9, b.cz, 0.95, 1.8, 0.95, 36, 0xa44d3a);
      pushRoofAddon('spire', coneGeo, mats.roofSlate, b.cx, topY + 2.55, b.cz, 1.15, 1.5, 1.15, 24, 0x3b4252, rotY + Math.PI / 4);
      pushRoofAddon('cross_v', unitBoxGeo, mats.goldOrnament, b.cx, topY + 3.65, b.cz, 0.12, 0.75, 0.12, 12, 0xfbbf24);
    } else if (b.style === 'school') {
      // Clock/flag penthouse + rooftop sports fence trim
      const topY = b.minY + b.height;
      pushRoofAddon('clock', unitBoxGeo, mats.whiteFacadeMat, b.cx, topY + 0.45, b.cz, 1.2, 0.9, 1.2, 32, 0xe2e8f0);
      pushRoofAddon('flag', unitCylGeo, mats.steelTruss, b.cx, topY + 1.65, b.cz, 0.14, 1.5, 0.14, 14, 0x94a3b8);
    } else if (b.style === 'civic') {
      // Classical verdigris copper dome on top
      const topY = b.minY + b.height;
      const domeGeo = trackGeo(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
      const domeR = Math.min(2.2, Math.max(0.95, b.radius * 0.5));
      pushRoofAddon('drum', unitCylGeo, mats.whiteFacadeMat, b.cx, topY + 0.35, b.cz, domeR * 1.9, 0.7, domeR * 1.9, 34, 0xe2e8f0);
      pushRoofAddon('dome', domeGeo, mats.copperVerdigris, b.cx, topY + 0.7, b.cz, domeR * 1.85, domeR * 1.4, domeR * 1.85, 28, 0x4a9d86);
    } else if (b.style === 'mall') {
      // Illuminated skylight atrium + neon rooftop fascia ring
      const topY = b.minY + b.height;
      const skylightW = Math.min(3.0, Math.max(1.2, b.radius * 0.72));
      pushRoofAddon('skylight', unitBoxGeo, glassMat, b.cx, topY + 0.4, b.cz, skylightW, 0.8, skylightW * 0.85, 30, 0x38bdf8);
      pushRoofAddon('sign', unitBoxGeo, mats.neonSignMat, b.cx, topY + 0.88, b.cz, skylightW * 0.85, 0.24, 0.24, 18, 0x0ea5e9);
    } else if (b.style === 'stadium') {
      // Stadium bowl turf floor + corner floodlight masts
      pushRoofAddon('turf', unitCylGeo, mats.stadiumTurf, b.cx, b.minY + 0.2, b.cz, b.radius * 1.25, 0.25, b.radius * 1.25, 60, 0x1f7a3e);
      const floodR = Math.max(1.8, b.radius * 0.78);
      [0.25, 0.75, 1.25, 1.75].forEach((mult, fi) => {
        const ang = Math.PI * mult;
        pushRoofAddon(`flood_${fi}`, unitCylGeo, mats.steelTruss, b.cx + Math.cos(ang) * floodR, b.minY + b.height + 1.2, b.cz + Math.sin(ang) * floodR, 0.24, 2.4, 0.24, 22, 0xe2e8f0);
      });
    } else if (b.style === 'industrial') {
      // Industrial rooftop smokestacks / cylindrical vents
      const topY = b.minY + b.height;
      pushRoofAddon('stack1', unitCylGeo, mats.craneAccent, b.cx - 0.35, topY + 0.85, b.cz, 0.36, 1.7, 0.36, 26, 0xf97316);
      pushRoofAddon('stack2', unitCylGeo, mats.industrialTank, b.cx + 0.45, topY + 0.55, b.cz + 0.25, 0.48, 1.1, 0.48, 26, 0xcbd5e1);
    } else if (b.style === 'house') {
      // Pitched slate roof cap + brick chimney
      const topY = b.minY + b.height;
      const capGeo = trackGeo(new THREE.ConeGeometry(0.7, 1.0, 4));
      const rSpan = Math.min(2.6, Math.max(1.0, b.radius * 1.18));
      pushRoofAddon('gable', capGeo, mats.roofSlate, b.cx, topY + 0.38, b.cz, rSpan, 0.78, rSpan * 0.9, 24, 0x3b4252, rotY + Math.PI / 4);
    } else if (b.style === 'apartment') {
      // Rooftop elevator penthouse + water tank
      const topY = b.minY + b.height;
      pushRoofAddon('elev', unitBoxGeo, mats.stoneFortress, b.cx, topY + 0.4, b.cz, Math.min(1.6, b.radius * 0.55), 0.8, Math.min(1.2, b.radius * 0.42), 26, 0x94a3b8);
    } else if (b.height > 12) {
      const cy = b.minY + b.height + 0.9;
      pushRoofAddon('beacon', unitCylGeo, mats.beaconRed, b.cx, cy, b.cz, 0.24, 1.8, 0.24, 18, 0xef4444);
    }

    buildings.push({
      id: bId,
      name: b.name || '실제 건물',
      isLandmark: false,
      center: new THREE.Vector3(b.cx, b.minY, b.cz),
      segments: bSegs,
      destroyed: false,
    });
    bSegs.forEach((seg) => segments.push(seg));
  }

  // 8. Real Trees (Multi-Lobe Lush Park + Street Tree nodes)
  if (geoData.treePoints.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.19, 1.05, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.9 }));
    const crownGeo = trackGeo(new THREE.IcosahedronGeometry(0.7, 1));
    const crownTopGeo = trackGeo(new THREE.IcosahedronGeometry(0.5, 1));
    const crownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.02 }));

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, geoData.treePoints.length);
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, geoData.treePoints.length);
    const crownTopMesh = new THREE.InstancedMesh(crownTopGeo, crownMat, geoData.treePoints.length);
    crownMesh.castShadow = !isSoftwareGl;
    crownTopMesh.castShadow = !isSoftwareGl;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    geoData.treePoints.forEach(([tx, tz], idx) => {
      const s = 0.78 + rand() * 0.42;
      const yaw = rand() * Math.PI * 2;
      dummy.position.set(tx, 0.52 * s, tz);
      dummy.scale.setScalar(s);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx, 1.24 * s, tz);
      dummy.scale.set(s * 1.05, s * 0.94, s * 1.05);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx + Math.cos(yaw) * 0.16 * s, 1.75 * s, tz + Math.sin(yaw) * 0.16 * s);
      dummy.scale.set(s * 0.94, s * 1.04, s * 0.94);
      dummy.updateMatrix();
      crownTopMesh.setMatrixAt(idx, dummy.matrix);

      const shade = isNight ? 0.45 : 0.92;
      const g = 0.3 + rand() * 0.22;
      color.setRGB((0.14 + rand() * 0.07) * shade, (g + 0.16) * shade, (0.13 + rand() * 0.06) * shade);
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

  const zoneKind = detectCityZoneKind(city, geoData.zoneKind);

  // 9. Detailed Multi-Part PBR Traffic Cars (or Military Tanks & Humvees in Military Zones)
  const drivableRoads = geoData.roads.filter(
    (r) =>
      r.points.length >= 2 &&
      r.width >= 1.0 &&
      !['pedestrian', 'path', 'footway', 'rail', 'transit'].includes(r.kind) &&
      r.points.some(([px, pz]) => Math.abs(px) < 76 && Math.abs(pz) < 76)
  );
  const trafficCars: TrafficCar[] = [];
  const carColors = [0xf8fafc, 0x94a3b8, 0x1e293b, 0x2563eb, 0xf59e0b, 0xdc2626, 0x0d9488];
  const militaryColors = [0x4b5332, 0x3f4a2c, 0x5c6344, 0x9c8964, 0x7c6f52];
  const vehicleFactory = createVehicleRigFactory(isNight, isSoftwareGl, trackGeo, trackMat);

  if (drivableRoads.length > 0) {
    const targetCars = Math.min(36, Math.max(14, drivableRoads.length * 2));
    for (let i = 0; i < targetCars; i++) {
      const road = drivableRoads[i % drivableRoads.length];
      const segIdx = Math.floor(rand() * (road.points.length - 1));
      const t = rand();
      const [x1, z1] = road.points[segIdx];
      const [x2, z2] = road.points[segIdx + 1];
      const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const laneOff = dir * Math.min(0.62, road.width * 0.24);
      const nx = (-dz / len) * laneOff;
      const nz = (dx / len) * laneOff;
      const px = x1 + dx * t + nx;
      const pz = z1 + dz * t + nz;
      const yaw = Math.atan2(-dz * dir, dx * dir);
      const baseY = road.isBridge ? 0.44 : 0.26;
      const isMilitaryUnit = zoneKind === 'military' && i % 5 !== 4;
      const milStyle = i % 2 === 0 ? 'tank' : 'humvee';

      const car: TrafficCar = {
        active: true,
        axis: 'x',
        dir,
        laneCenter: 0,
        laneOffset: laneOff,
        style: isMilitaryUnit ? milStyle : undefined,
        speed: isMilitaryUnit
          ? milStyle === 'tank'
            ? 3.0 + rand() * 1.8
            : 5.2 + rand() * 3.0
          : 4.2 + rand() * 4.4,
        pos: new THREE.Vector3(px, baseY, pz),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(0, yaw, 0),
        angVel: new THREE.Vector3(),
        flung: false,
        respawnTimer: 0,
        color: isMilitaryUnit
          ? militaryColors[Math.floor(rand() * militaryColors.length)]
          : carColors[Math.floor(rand() * carColors.length)],
        roadPath: road.points,
        roadSegIdx: segIdx,
        roadProgress: t,
        roadDir: dir,
      };
      const carGroup = vehicleFactory.createVehicleMesh(car, i);
      cityGroup.add(carGroup);
      trafficCars.push(car);
    }
  } else if (zoneKind === 'military') {
    // Fallback perimeter patrol grid if an airfield military base polygon has no tagged public roads
    const patrolRoads: Array<Array<[number, number]>> = [
      [[-45, -24], [45, -24]],
      [[-45, 24], [45, 24]],
      [[-24, -45], [-24, 45]],
      [[24, -45], [24, 45]],
    ];
    for (let i = 0; i < 16; i++) {
      const roadPts = patrolRoads[i % patrolRoads.length];
      const t = rand();
      const [x1, z1] = roadPts[0];
      const [x2, z2] = roadPts[1];
      const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      const yaw = Math.atan2(-(z2 - z1) * dir, (x2 - x1) * dir);
      const milStyle = i % 2 === 0 ? 'tank' : 'humvee';
      const car: TrafficCar = {
        active: true,
        axis: 'x',
        dir,
        laneCenter: 0,
        laneOffset: dir * 0.65,
        style: milStyle,
        speed: milStyle === 'tank' ? 3.2 + rand() * 1.6 : 5.4 + rand() * 2.8,
        pos: new THREE.Vector3(px, 0.26, pz),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(0, yaw, 0),
        angVel: new THREE.Vector3(),
        flung: false,
        respawnTimer: 0,
        color: militaryColors[Math.floor(rand() * militaryColors.length)],
        roadPath: roadPts,
        roadSegIdx: 0,
        roadProgress: t,
        roadDir: dir,
      };
      cityGroup.add(vehicleFactory.createVehicleMesh(car, i));
      trafficCars.push(car);
    }
  }

  // 9b. Commercial Airliners (Airports) or Fighter Jets (Military Bases) patrolling sky
  const aircraftSystem = createAircraftPatrolSystem(zoneKind, isNight, trackGeo, trackMat);
  if (aircraftSystem.units.length > 0) {
    cityGroup.add(aircraftSystem.group);
  }

  // 10. Articulated Pedestrians walking along Real-World Walkways & Road Sidewalks (인도)
  const skinTones = [0xf5d0b5, 0xedc4a3, 0xe0ac8b, 0xc68b67, 0xfbe2cc];
  const hairTones = [0x111827, 0x1f2937, 0x3b2417, 0x5c3a21, 0x92400e, 0xd97706];
  const topTones = [0xf8fafc, 0x1e293b, 0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed, 0x475569, 0xfbbf24, 0xdb2777];
  const pantsTones = [0x1e293b, 0x334155, 0x0f172a, 0x475569, 0x78716c, 0x1d4ed8];
  const pedestrianAgents: PedestrianAgent[] = [];

  const pedWalkPaths = geoData.roads.filter(
    (r) =>
      r.points.length >= 2 &&
      !['rail', 'transit'].includes(r.kind) &&
      r.points.some(([px, pz]) => Math.abs(px) < 76 && Math.abs(pz) < 76)
  );

  if (pedWalkPaths.length > 0) {
    const walkwayList = pedWalkPaths.filter((r) => ['pedestrian', 'path', 'footway'].includes(r.kind));
    const targetPeds = Math.min(135, Math.max(40, pedWalkPaths.length * 3));
    for (let i = 0; i < targetPeds; i++) {
      // Prioritize dedicated walkways when available, else use concrete sidewalk curbs along vehicle roads
      const useWalkway = walkwayList.length > 0 && i % 3 === 0;
      const road = useWalkway
        ? walkwayList[i % walkwayList.length]
        : pedWalkPaths[i % pedWalkPaths.length];
      const isWalkwayOnly = ['pedestrian', 'path', 'footway'].includes(road.kind);
      const segIdx = Math.floor(rand() * (road.points.length - 1));
      const t = rand();
      const [x1, z1] = road.points[segIdx];
      const [x2, z2] = road.points[segIdx + 1];
      const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
      const sideSign = rand() < 0.5 ? 1 : -1;
      const sidewalkOff = isWalkwayOnly
        ? (rand() - 0.5) * Math.max(0.25, road.width * 0.55)
        : sideSign * (road.width * 0.5 + (road.isBridge ? 0.17 : 0.14));

      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const nx = (-dz / len) * sidewalkOff;
      const nz = (dx / len) * sidewalkOff;
      const px = x1 + dx * t + nx;
      const pz = z1 + dz * t + nz;
      const yaw = Math.atan2(dx * dir, dz * dir);
      const baseY = road.isBridge ? 0.37 : 0.075;

      pedestrianAgents.push({
        active: true,
        axis: 'x',
        dir,
        roadCenter: 0,
        sidewalkOffset: sidewalkOff,
        baseY,
        speed: 1.0 + rand() * 0.72,
        scale: 0.58 + rand() * 0.11,
        phase: rand() * Math.PI * 2,
        pos: new THREE.Vector3(px, baseY, pz),
        vel: new THREE.Vector3(),
        yaw,
        flung: false,
        rotVel: new THREE.Vector3(),
        rotEuler: new THREE.Euler(0, yaw, 0),
        respawnTimer: 0,
        roadPath: road.points,
        roadSegIdx: segIdx,
        roadProgress: t,
        roadDir: dir,
        skinColor: skinTones[Math.floor(rand() * skinTones.length)],
        hairColor: hairTones[Math.floor(rand() * hairTones.length)],
        topColor: topTones[Math.floor(rand() * topTones.length)],
        pantsColor: pantsTones[Math.floor(rand() * pantsTones.length)],
      });
    }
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
