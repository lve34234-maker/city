import * as THREE from 'three';
import { CityLandmarkSpec } from '../types/city';
import { CityMaterialLibrary } from './materials';
import { DestructibleBuilding, DestructibleSegment } from './types';

function createSegment(
  id: string,
  buildingId: string,
  floorIndex: number,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  localPos: THREE.Vector3,
  hp: number,
  debrisColor: number,
  castShadow = true,
  rot?: THREE.Euler,
  scaleVec?: THREE.Vector3
): { mesh: THREE.Mesh; segment: DestructibleSegment } {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(localPos);
  if (rot) mesh.rotation.copy(rot);
  if (scaleVec) mesh.scale.copy(scaleVec);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;

  geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  if (geometry.boundingBox) {
    geometry.boundingBox.getSize(size);
  } else {
    size.set(2, 2, 2);
  }
  if (scaleVec) size.multiply(scaleVec);

  const segment: DestructibleSegment = {
    id,
    buildingId,
    floorIndex,
    mesh,
    worldPos: new THREE.Vector3(),
    halfExtents: size.multiplyScalar(0.5),
    hp,
    maxHp: hp,
    destroyed: false,
    debrisColor,
    materialCloned: false,
    tiltAxis: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(),
    basePosition: localPos.clone(),
    baseRotation: rot ? rot.clone() : new THREE.Euler(),
    falling: false,
    fallVelY: 0,
    targetY: localPos.y,
    fallTiltSpeed: (Math.random() - 0.5) * 1.1,
    fallDirX: (Math.random() - 0.5) * 1.5,
    fallDirZ: (Math.random() - 0.5) * 1.5,
    smokeTimer: Math.random() * 0.4,
  };

  return { mesh, segment };
}

/**
 * Creates a true rectangular Korean hip-and-gable (팔작/우진각) giwa roof geometry
 * whose footprint matches rectangular halls (width X, height Y, depth Z) with upturned eaves.
 */
function createKoreanHipRoofGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const rw = Math.max(0.35, hw - hd * 0.52);
  const rd = 0.22;

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    positions.push(...a, ...b, ...c);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  };

  const bl: [number, number, number] = [-hw, 0, hd];
  const br: [number, number, number] = [hw, 0, hd];
  const tr: [number, number, number] = [hw, 0, -hd];
  const tl: [number, number, number] = [-hw, 0, -hd];

  const rlf: [number, number, number] = [-rw, height, rd];
  const rrf: [number, number, number] = [rw, height, rd];
  const rrb: [number, number, number] = [rw, height, -rd];
  const rlb: [number, number, number] = [-rw, height, -rd];

  // Front slope
  pushTri(bl, br, rrf);
  pushTri(bl, rrf, rlf);
  // Back slope
  pushTri(tr, tl, rlb);
  pushTri(tr, rlb, rrb);
  // Left hip
  pushTri(tl, bl, rlf);
  pushTri(tl, rlf, rlb);
  // Right hip
  pushTri(br, tr, rrb);
  pushTri(br, rrb, rrf);
  // Ridge top cap
  pushTri(rlf, rrf, rrb);
  pushTri(rlf, rrb, rlb);
  // Bottom underside
  pushTri(bl, tl, tr);
  pushTri(bl, tr, br);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Connects two local 3D points cleanly with a steel/cable cylinder segment */
function createStrutTransform(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number
): { geo: THREE.CylinderGeometry; pos: THREE.Vector3; rot: THREE.Euler } {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const pos = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const rot = new THREE.Euler().setFromQuaternion(quat);
  const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
  return { geo, pos, rot };
}

export function buildKoreaLandmark(
  spec: CityLandmarkSpec,
  mats: CityMaterialLibrary,
  isNight: boolean,
  isSoftwareGl: boolean
): { group: THREE.Group; building: DestructibleBuilding } {
  const group = new THREE.Group();
  const [lx, lz] = spec.position;
  const scale = spec.scale ?? 1.0;
  group.position.set(lx, 0, lz);
  if (spec.rotationY) group.rotation.y = spec.rotationY;
  group.scale.setScalar(scale);

  const buildingId = `landmark_${spec.type}_${Math.round(lx)}_${Math.round(lz)}_${spec.name}`;
  const segments: DestructibleSegment[] = [];
  const glassMat = isNight ? mats.glassTowerNight : mats.glassTowerDay;

  let segIdx = 0;
  const addPart = (
    floorIndex: number,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    hp: number,
    debrisColor: number,
    rot?: THREE.Euler,
    scaleVec?: THREE.Vector3
  ) => {
    const { mesh, segment } = createSegment(
      `${buildingId}_seg_${segIdx++}`,
      buildingId,
      floorIndex,
      geo,
      mat,
      new THREE.Vector3(x, y, z),
      hp,
      debrisColor,
      !isSoftwareGl,
      rot,
      scaleVec
    );
    group.add(mesh);
    segments.push(segment);
    return mesh;
  };

  switch (spec.type) {
    case 'lotte_tower': {
      // Flush granite & glass podium + 5 tapering octagonal glass tiers + steel lantern V-crown
      addPart(0, new THREE.CylinderGeometry(4.8, 5.2, 2.4, 8), mats.commercialStone, 0, 1.2, 0, 200, 0x94a3b8, new THREE.Euler(0, Math.PI / 8, 0));
      const tiers = [
        { b: 4.0, t: 3.45, h: 6.4, y: 5.6, hp: 165 },
        { b: 3.45, t: 2.9, h: 6.8, y: 12.2, hp: 150 },
        { b: 2.9, t: 2.35, h: 6.8, y: 19.0, hp: 135 },
        { b: 2.35, t: 1.75, h: 6.8, y: 25.8, hp: 120 },
        { b: 1.75, t: 1.18, h: 6.2, y: 32.3, hp: 100 },
      ];
      tiers.forEach((tier, idx) => {
        addPart(
          idx + 1,
          new THREE.CylinderGeometry(tier.t, tier.b, tier.h, 8),
          glassMat,
          0,
          tier.y,
          0,
          tier.hp,
          0x7dd3fc,
          new THREE.Euler(0, Math.PI / 8, 0)
        );
        // Illuminated architectural belt band flush at top of each tier
        addPart(
          idx + 1,
          new THREE.CylinderGeometry(tier.t + 0.08, tier.t + 0.08, 0.35, 8),
          mats.steelTruss,
          0,
          tier.y + tier.h * 0.5,
          0,
          55,
          0xe2e8f0,
          new THREE.Euler(0, Math.PI / 8, 0)
        );
      });
      // Iconic split V-lantern crown fins tilted inward
      addPart(6, new THREE.BoxGeometry(0.55, 5.6, 1.6), mats.steelTruss, -0.68, 38.0, 0, 75, 0xe2e8f0, new THREE.Euler(0, 0, -0.14));
      addPart(6, new THREE.BoxGeometry(0.55, 5.6, 1.6), mats.steelTruss, 0.68, 38.0, 0, 75, 0xe2e8f0, new THREE.Euler(0, 0, 0.14));
      addPart(7, new THREE.CylinderGeometry(0.08, 0.18, 2.2, 8), mats.beaconRed, -0.35, 41.6, 0, 30, 0xef4444);
      addPart(7, new THREE.CylinderGeometry(0.08, 0.18, 2.2, 8), mats.beaconRed, 0.35, 41.6, 0, 30, 0xef4444);
      break;
    }

    case 'namsan_tower': {
      // Truncated forested rocky mountain frustum -> flat stone plaza -> pavilion -> shaft -> dual-ring observatory -> spire
      addPart(0, new THREE.CylinderGeometry(4.4, 9.5, 6.0, 16), mats.basaltStone, 0, 3.0, 0, 310, 0x4b5563);
      addPart(1, new THREE.CylinderGeometry(4.6, 4.8, 0.8, 16), mats.stoneFortress, 0, 6.4, 0, 150, 0x9ca3af);
      addPart(1, new THREE.CylinderGeometry(2.6, 2.9, 2.2, 8), mats.commercialStone, 0, 7.9, 0, 125, 0x94a3b8);
      addPart(2, new THREE.CylinderGeometry(0.98, 1.08, 5.8, 12), mats.stoneFortress, 0, 11.9, 0, 100, 0xcbd5e1);
      addPart(3, new THREE.CylinderGeometry(0.9, 0.98, 5.8, 12), mats.stoneFortress, 0, 17.7, 0, 95, 0xcbd5e1);
      // Observatory deck + glowing neon ring
      addPart(4, new THREE.CylinderGeometry(3.0, 2.2, 2.5, 20), glassMat, 0, 21.85, 0, 95, 0x38bdf8);
      addPart(4, new THREE.TorusGeometry(2.85, 0.22, 8, 24), mats.goldOrnament, 0, 22.8, 0, 45, 0xfbbf24, new THREE.Euler(Math.PI / 2, 0, 0));
      addPart(5, new THREE.CylinderGeometry(1.5, 3.0, 1.2, 20), mats.steelTruss, 0, 23.7, 0, 70, 0xe2e8f0);
      addPart(6, new THREE.CylinderGeometry(0.12, 0.42, 7.2, 10), mats.beaconRed, 0, 27.9, 0, 50, 0xf87171);
      break;
    }

    case 'gyeongbokgung': {
      // Flush two-tier stone Woldae terrace + front steps + crimson colonnade + double rectangular Korean hip roofs
      addPart(0, new THREE.BoxGeometry(12.2, 0.8, 9.2), mats.stoneFortress, 0, 0.4, 0, 180, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(10.6, 0.7, 7.8), mats.stoneFortress, 0, 1.15, 0, 160, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(3.4, 0.9, 1.6), mats.stoneFortress, 0, 0.45, 4.9, 80, 0x9ca3af);
      // Ground hall + red timber facade
      addPart(1, new THREE.BoxGeometry(8.8, 2.8, 6.0), mats.brickCathedral, 0, 2.9, 0, 130, 0xb91c1c);
      addPart(2, createKoreanHipRoofGeometry(10.8, 2.1, 7.6), mats.hanokRoof, 0, 4.3, 0, 95, 0x334155);
      // Second upper story + upper rectangular roof + golden ridge
      addPart(3, new THREE.BoxGeometry(6.0, 2.1, 4.0), mats.brickCathedral, 0, 6.2, 0, 95, 0xb91c1c);
      addPart(4, createKoreanHipRoofGeometry(7.8, 1.85, 5.6), mats.hanokRoof, 0, 7.25, 0, 80, 0x334155);
      addPart(4, new THREE.BoxGeometry(4.2, 0.25, 0.28), mats.goldOrnament, 0, 9.15, 0, 30, 0xfbbf24);
      break;
    }

    case 'han_bridge':
    case 'gwangan_bridge':
    case 'incheon_bridge':
    case 'ulsan_bridge':
    case 'expo_bridge': {
      const isDoubleSpan = spec.type === 'gwangan_bridge' || spec.type === 'incheon_bridge';
      const spanW = isDoubleSpan ? 11.2 : 9.4;
      const deckY = 3.4;
      const isArch = spec.type === 'expo_bridge';

      // Smooth paved deck + concrete piers + side safety barriers
      for (let i = -2; i <= 2; i++) {
        if (i !== 0) {
          addPart(0, new THREE.BoxGeometry(1.3, deckY, 3.3), mats.stoneFortress, i * spanW, deckY / 2, 0, 115, 0x94a3b8);
        }
        addPart(1, new THREE.BoxGeometry(spanW + 0.1, 0.85, 4.0), mats.bridgeDeck, i * spanW, deckY, 0, 90, 0x64748b);
        // Guardrails
        addPart(1, new THREE.BoxGeometry(spanW, 0.45, 0.22), mats.steelTruss, i * spanW, deckY + 0.65, -1.9, 30, 0xe2e8f0);
        addPart(1, new THREE.BoxGeometry(spanW, 0.45, 0.22), mats.steelTruss, i * spanW, deckY + 0.65, 1.9, 30, 0xe2e8f0);
      }
      // Approach ramps at both ends for horizontal-road connection (Han & Expo)
      if (!isDoubleSpan && spec.type !== 'ulsan_bridge') {
        addPart(0, new THREE.BoxGeometry(7.2, 0.8, 4.0), mats.bridgeDeck, -2.5 * spanW - 2.6, deckY * 0.52, 0, 80, 0x64748b, new THREE.Euler(0, 0, 0.34));
        addPart(0, new THREE.BoxGeometry(7.2, 0.8, 4.0), mats.bridgeDeck, 2.5 * spanW + 2.6, deckY * 0.52, 0, 80, 0x64748b, new THREE.Euler(0, 0, -0.34));
      }

      if (isArch) {
        // Daejeon Expo Bridge twin inclined parabolic steel arches
        addPart(2, new THREE.TorusGeometry(9.6, 0.52, 10, 28, Math.PI), mats.craneAccent, 0, deckY, 1.4, 110, 0xf97316, new THREE.Euler(0.18, 0, 0));
        addPart(2, new THREE.TorusGeometry(9.6, 0.52, 10, 28, Math.PI), mats.steelTruss, 0, deckY, -1.4, 110, 0xe2e8f0, new THREE.Euler(-0.18, 0, 0));
      } else {
        // Twin steel H-frame pylons + crossbeams + fan stay-cables + beacons flush on pylon legs
        const pylonX = isDoubleSpan ? 11.2 : 9.4;
        [-pylonX, pylonX].forEach((px) => {
          addPart(0, new THREE.BoxGeometry(1.15, 7.2, 1.15), mats.steelTruss, px, 3.6, -2.0, 125, 0xe2e8f0);
          addPart(0, new THREE.BoxGeometry(1.15, 7.2, 1.15), mats.steelTruss, px, 3.6, 2.0, 125, 0xe2e8f0);
          addPart(1, new THREE.BoxGeometry(1.0, 6.8, 1.0), mats.steelTruss, px, 10.6, -2.0, 105, 0xe2e8f0);
          addPart(1, new THREE.BoxGeometry(1.0, 6.8, 1.0), mats.steelTruss, px, 10.6, 2.0, 105, 0xe2e8f0);
          // Crossbeams connecting legs
          addPart(1, new THREE.BoxGeometry(1.0, 0.85, 4.4), mats.steelTruss, px, 8.2, 0, 75, 0xe2e8f0);
          addPart(2, new THREE.BoxGeometry(1.0, 0.95, 4.4), mats.steelTruss, px, 13.5, 0, 75, 0xe2e8f0);
          // Beacons sitting flush on top of pylon crossbeam / leg tops (NO floating!)
          addPart(3, new THREE.SphereGeometry(0.42, 8, 8), mats.beaconRed, px, 14.3, -2.0, 30, 0xef4444);
          addPart(3, new THREE.SphereGeometry(0.42, 8, 8), mats.beaconRed, px, 14.3, 2.0, 30, 0xef4444);

          // Fan stay cables anchored from pylon top to deck
          [-1, 1].forEach((side) => {
            [4.5, 8.5].forEach((offset) => {
              const top = new THREE.Vector3(px, 13.2, side * 1.9);
              const deckPtL = new THREE.Vector3(px - offset, deckY + 0.4, side * 1.9);
              const deckPtR = new THREE.Vector3(px + offset, deckY + 0.4, side * 1.9);
              const c1 = createStrutTransform(top, deckPtL, 0.08);
              const c2 = createStrutTransform(top, deckPtR, 0.08);
              addPart(2, c1.geo, mats.steelTruss, c1.pos.x, c1.pos.y, c1.pos.z, 35, 0xe2e8f0, c1.rot);
              addPart(2, c2.geo, mats.steelTruss, c2.pos.x, c2.pos.y, c2.pos.z, 35, 0xe2e8f0, c2.rot);
            });
          });
        });
      }
      break;
    }

    case 'haeundae_lct': {
      // Wide granite podium + Landmark Tower (420m) + twin cylindrical residential towers
      addPart(0, new THREE.BoxGeometry(18.0, 2.8, 7.6), mats.commercialStone, 0, 1.4, 0, 185, 0x94a3b8);
      // Landmark Tower (4-tier square/tapered shaft + crown spire)
      addPart(1, new THREE.BoxGeometry(4.5, 7.2, 4.5), glassMat, -5.4, 6.4, 0, 130, 0x38bdf8);
      addPart(2, new THREE.BoxGeometry(4.2, 7.2, 4.2), glassMat, -5.4, 13.6, 0, 120, 0x38bdf8);
      addPart(3, new THREE.BoxGeometry(3.8, 7.0, 3.8), glassMat, -5.4, 20.7, 0, 110, 0x7dd3fc);
      addPart(4, new THREE.BoxGeometry(3.3, 6.8, 3.3), glassMat, -5.4, 27.6, 0, 95, 0x7dd3fc);
      addPart(5, new THREE.BoxGeometry(3.5, 0.6, 3.5), mats.goldOrnament, -5.4, 31.3, 0, 50, 0xfbbf24);
      addPart(5, new THREE.CylinderGeometry(0.18, 0.42, 4.2, 8), mats.steelTruss, -5.4, 33.7, 0, 45, 0xe2e8f0);
      // Tower A & B cylindrical towers
      addPart(1, new THREE.CylinderGeometry(2.35, 2.5, 10.6, 16), glassMat, 0.8, 8.1, 0, 130, 0x60a5fa);
      addPart(2, new THREE.CylinderGeometry(2.1, 2.35, 10.6, 16), glassMat, 0.8, 18.7, 0, 110, 0x60a5fa);
      addPart(1, new THREE.CylinderGeometry(2.15, 2.3, 9.6, 16), glassMat, 6.2, 7.6, 0, 120, 0x60a5fa);
      addPart(2, new THREE.CylinderGeometry(1.9, 2.15, 9.6, 16), glassMat, 6.2, 17.2, 0, 105, 0x60a5fa);
      break;
    }

    case 'busan_tower': {
      addPart(0, new THREE.CylinderGeometry(3.0, 3.8, 2.4, 8), mats.stoneFortress, 0, 1.2, 0, 140, 0x9ca3af);
      addPart(1, new THREE.CylinderGeometry(1.25, 1.4, 7.0, 8), mats.steelTruss, 0, 5.9, 0, 110, 0xf1f5f9);
      addPart(2, new THREE.CylinderGeometry(1.1, 1.25, 7.0, 8), mats.steelTruss, 0, 12.9, 0, 100, 0xf1f5f9);
      addPart(3, new THREE.CylinderGeometry(2.8, 1.8, 2.6, 8), glassMat, 0, 17.7, 0, 95, 0x38bdf8);
      addPart(4, new THREE.ConeGeometry(2.8, 1.6, 8), mats.steelTruss, 0, 19.8, 0, 70, 0xe2e8f0);
      addPart(5, new THREE.CylinderGeometry(0.14, 0.36, 4.4, 8), mats.beaconRed, 0, 22.5, 0, 45, 0xef4444);
      break;
    }

    case 'posco_songdo': {
      addPart(0, new THREE.BoxGeometry(5.8, 6.0, 5.0), glassMat, 0, 3.0, 0, 150, 0x38bdf8);
      addPart(1, new THREE.BoxGeometry(5.3, 6.0, 4.6), glassMat, 0, 9.0, 0, 130, 0x38bdf8);
      addPart(2, new THREE.CylinderGeometry(2.9, 3.65, 6.5, 4), glassMat, 0, 15.25, 0, 115, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(3, new THREE.CylinderGeometry(2.15, 2.9, 6.5, 4), glassMat, 0, 21.75, 0, 100, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(4, new THREE.BoxGeometry(2.6, 4.4, 2.6), mats.steelTruss, 0, 27.2, 0, 85, 0xe2e8f0);
      break;
    }

    case 'tri_bowl': {
      const bowlPoints = [
        new THREE.Vector2(0.4, 0),
        new THREE.Vector2(2.5, 0.8),
        new THREE.Vector2(3.7, 2.8),
        new THREE.Vector2(3.5, 3.3),
        new THREE.Vector2(0.0, 2.9),
      ];
      const bowlGeo = new THREE.LatheGeometry(bowlPoints, 24);
      addPart(0, new THREE.CylinderGeometry(7.2, 7.6, 0.5, 24), mats.stoneFortress, 0, 0.25, 0, 140, 0x94a3b8);
      addPart(1, bowlGeo, mats.steelTruss, -3.8, 0.5, 1.8, 100, 0xe2e8f0);
      addPart(1, bowlGeo.clone(), mats.steelTruss, 3.8, 0.5, 1.8, 100, 0xe2e8f0);
      addPart(1, bowlGeo.clone(), glassMat, 0, 0.5, -3.2, 110, 0x38bdf8);
      break;
    }

    case 'daegu_83tower': {
      addPart(0, new THREE.CylinderGeometry(3.6, 4.4, 2.6, 8), mats.stoneFortress, 0, 1.3, 0, 150, 0x9ca3af);
      addPart(1, new THREE.CylinderGeometry(1.4, 1.65, 8.0, 8), mats.steelTruss, 0, 6.6, 0, 120, 0xe2e8f0);
      addPart(2, new THREE.CylinderGeometry(1.15, 1.4, 8.0, 8), mats.steelTruss, 0, 14.6, 0, 110, 0xe2e8f0);
      addPart(3, new THREE.CylinderGeometry(3.2, 1.4, 3.0, 8), glassMat, 0, 19.6, 0, 100, 0xfb923c);
      addPart(4, new THREE.CylinderGeometry(0.16, 0.65, 7.5, 8), mats.craneAccent, 0, 24.8, 0, 60, 0xf97316);
      break;
    }

    case 'daejeon_hanbit': {
      addPart(0, new THREE.CylinderGeometry(2.9, 3.7, 2.0, 16), mats.stoneFortress, 0, 1.0, 0, 140, 0x9ca3af);
      addPart(1, new THREE.CylinderGeometry(1.75, 2.55, 7.2, 16), mats.steelTruss, 0, 5.6, 0, 115, 0xe2e8f0);
      addPart(2, new THREE.CylinderGeometry(1.0, 1.75, 7.2, 16), mats.steelTruss, 0, 12.8, 0, 105, 0xe2e8f0);
      addPart(3, new THREE.TorusGeometry(2.95, 0.68, 12, 24), mats.craneAccent, 0, 14.8, 0, 90, 0xfacc15, new THREE.Euler(Math.PI / 2, 0, 0));
      addPart(4, new THREE.SphereGeometry(1.55, 16, 16), glassMat, 0, 17.5, 0, 80, 0x38bdf8);
      addPart(5, new THREE.CylinderGeometry(0.14, 0.38, 5.0, 8), mats.steelTruss, 0, 21.3, 0, 45, 0xe2e8f0);
      break;
    }

    case 'gwangju_stadium':
    case 'suwon_stadium': {
      addPart(0, new THREE.CylinderGeometry(9.6, 8.2, 3.4, 28, 1, true), mats.commercialStone, 0, 1.7, 0, 190, 0x94a3b8);
      addPart(0, new THREE.CylinderGeometry(7.8, 7.8, 0.3, 24), mats.parkGrass, 0, 0.15, 0, 120, 0x2d5a3c);
      addPart(1, new THREE.TorusGeometry(8.9, 1.15, 8, 24, Math.PI * 0.85), mats.steelTruss, 0, 3.8, 0, 110, 0xf1f5f9, new THREE.Euler(Math.PI / 2, 0, 0.2));
      addPart(1, new THREE.TorusGeometry(8.9, 1.15, 8, 24, Math.PI * 0.85), mats.steelTruss, 0, 3.8, 0, 110, 0xf1f5f9, new THREE.Euler(Math.PI / 2, 0, Math.PI + 0.2));
      [
        [-8.2, -8.2],
        [8.2, -8.2],
        [-8.2, 8.2],
        [8.2, 8.2],
      ].forEach(([tx, tz]) => {
        addPart(0, new THREE.BoxGeometry(0.75, 8.2, 0.75), mats.steelTruss, tx, 4.1, tz, 60, 0xe2e8f0);
        addPart(1, new THREE.BoxGeometry(1.4, 0.8, 1.4), mats.goldOrnament, tx, 8.4, tz, 30, 0xfbbf24);
      });
      break;
    }

    case 'mudeungsan_pillar': {
      const cols = [
        { x: 0, z: 0, h: 15.5, r: 2.2 },
        { x: -3.1, z: 1.4, h: 12.8, r: 1.9 },
        { x: 3.0, z: 1.2, h: 12.0, r: 1.85 },
        { x: -1.8, z: -2.8, h: 13.8, r: 2.0 },
        { x: 2.2, z: -2.4, h: 10.6, r: 1.75 },
        { x: -4.8, z: -1.2, h: 9.0, r: 1.6 },
        { x: 4.8, z: -0.8, h: 8.5, r: 1.55 },
      ];
      addPart(0, new THREE.CylinderGeometry(6.8, 8.6, 2.2, 12), mats.basaltStone, 0, 1.1, 0, 240, 0x4b5563);
      cols.forEach((c) => {
        addPart(1, new THREE.CylinderGeometry(c.r * 0.85, c.r, c.h, 6), mats.basaltStone, c.x, 1.6 + c.h / 2, c.z, 160, 0x4b5563);
      });
      break;
    }

    case 'ulsan_crane': {
      // Goliath shipbuilding gantry crane + ship hull drydock + oil tanks
      addPart(0, new THREE.BoxGeometry(1.4, 8.0, 1.6), mats.craneAccent, -7.5, 4.0, 0, 110, 0xf97316);
      addPart(0, new THREE.BoxGeometry(1.4, 8.0, 1.6), mats.craneAccent, 7.5, 4.0, 0, 110, 0xf97316);
      addPart(1, new THREE.BoxGeometry(1.4, 7.5, 1.6), mats.craneAccent, -7.5, 11.75, 0, 100, 0xf97316);
      addPart(1, new THREE.BoxGeometry(1.4, 7.5, 1.6), mats.craneAccent, 7.5, 11.75, 0, 100, 0xf97316);
      addPart(2, new THREE.BoxGeometry(19.0, 2.2, 2.2), mats.craneAccent, 0, 16.0, 0, 130, 0xf97316);
      // Vessel hull under assembly
      addPart(0, new THREE.BoxGeometry(11.0, 2.8, 4.2), mats.bridgeDeck, 0, 1.4, 0, 160, 0x475569);
      addPart(1, new THREE.BoxGeometry(2.6, 3.0, 3.4), mats.steelTruss, -3.6, 4.3, 0, 80, 0xf8fafc);
      addPart(0, new THREE.CylinderGeometry(2.4, 2.4, 4.2, 16), mats.industrialTank, -11.5, 2.1, -5.5, 85, 0xcbd5e1);
      addPart(0, new THREE.CylinderGeometry(2.4, 2.4, 4.2, 16), mats.industrialTank, -11.5, 2.1, 5.5, 85, 0xcbd5e1);
      break;
    }

    case 'suwon_hwaseong':
    case 'korean_castle': {
      // Monumental Korean Castle (한국풍 성곽): battered granite walls + 여장 battlements + corner watchtowers (각루) + crimson dancheong gatehouse (문루) + curved Korean giwa hipped roofs (팔작지붕)
      // Main front & rear fortified granite curtain walls flanking arched Hongyemun gate
      addPart(0, new THREE.BoxGeometry(9.6, 3.6, 3.3), mats.stoneFortress, -8.4, 1.8, 0, 175, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(9.6, 3.6, 3.3), mats.stoneFortress, 8.4, 1.8, 0, 175, 0x9ca3af);
      // Side returning rampart wings forming true enclosed fortress compound
      addPart(0, new THREE.BoxGeometry(2.9, 3.4, 15.0), mats.stoneFortress, -12.6, 1.7, -7.8, 170, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.9, 3.4, 15.0), mats.stoneFortress, 12.6, 1.7, -7.8, 170, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(22.6, 3.4, 2.9), mats.stoneFortress, 0, 1.7, -14.2, 175, 0x9ca3af);

      // Crenellated Korean stone parapet teeth (여장 / 성가퀴) along front & side walls
      [-11.2, -8.4, -5.6, 5.6, 8.4, 11.2].forEach((bx) => {
        addPart(1, new THREE.BoxGeometry(1.9, 0.85, 0.7), mats.stoneFortress, bx, 4.0, 1.25, 38, 0x9ca3af);
      });
      [-11.5, -7.5, -3.5].forEach((bz) => {
        addPart(1, new THREE.BoxGeometry(0.7, 0.85, 2.2), mats.stoneFortress, -13.6, 3.8, bz, 36, 0x9ca3af);
        addPart(1, new THREE.BoxGeometry(0.7, 0.85, 2.2), mats.stoneFortress, 13.6, 3.8, bz, 36, 0x9ca3af);
      });

      // Central Hongyemun (홍예문) stone gate piers + lintel
      addPart(0, new THREE.BoxGeometry(2.2, 4.0, 4.6), mats.stoneFortress, -2.6, 2.0, 0, 160, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.2, 4.0, 4.6), mats.stoneFortress, 2.6, 2.0, 0, 160, 0x9ca3af);
      addPart(1, new THREE.BoxGeometry(7.6, 1.35, 4.6), mats.stoneFortress, 0, 3.95, 0, 140, 0x9ca3af);

      // Double-tier crimson dancheong wooden Gatehouse Pavilion (팔달문 / 중층 문루)
      addPart(2, new THREE.BoxGeometry(5.8, 2.3, 3.4), mats.brickCathedral, 0, 5.75, 0, 115, 0xb91c1c);
      addPart(2, new THREE.BoxGeometry(6.1, 0.28, 3.7), mats.goldOrnament, 0, 6.85, 0, 40, 0x10b981);
      addPart(3, createKoreanHipRoofGeometry(7.8, 1.6, 4.8), mats.hanokRoof, 0, 6.95, 0, 95, 0x334155);
      addPart(3, new THREE.BoxGeometry(4.2, 1.6, 2.5), mats.brickCathedral, 0, 8.1, 0, 85, 0xb91c1c);
      addPart(4, createKoreanHipRoofGeometry(6.2, 1.5, 4.0), mats.hanokRoof, 0, 8.9, 0, 80, 0x334155);
      addPart(4, new THREE.BoxGeometry(3.4, 0.22, 0.24), mats.goldOrnament, 0, 10.45, 0, 28, 0xfbbf24);

      // Four Corner Watchtowers (동·서 각루 / 포루) with stone bastions & Korean curved roofs
      [
        [-12.6, 0],
        [12.6, 0],
        [-12.6, -14.2],
        [12.6, -14.2],
      ].forEach(([tx, tz]) => {
        addPart(0, new THREE.BoxGeometry(4.0, 4.2, 4.0), mats.stoneFortress, tx, 2.1, tz, 150, 0x9ca3af);
        addPart(1, new THREE.BoxGeometry(3.1, 1.9, 3.1), mats.brickCathedral, tx, 5.15, tz, 90, 0xb91c1c);
        addPart(2, createKoreanHipRoofGeometry(4.5, 1.35, 4.5), mats.hanokRoof, tx, 6.1, tz, 70, 0x334155);
      });

      // Inner Royal Hall / Dongjangdae Command Pavilion (동장대) inside castle courtyard
      addPart(0, new THREE.BoxGeometry(7.2, 0.9, 5.0), mats.stoneFortress, 0, 0.45, -7.2, 130, 0x9ca3af);
      addPart(1, new THREE.BoxGeometry(5.6, 2.1, 3.6), mats.hanokWall, 0, 1.95, -7.2, 95, 0xe6d7be);
      addPart(2, createKoreanHipRoofGeometry(7.2, 1.55, 5.0), mats.hanokRoof, 0, 3.0, -7.2, 75, 0x334155);
      break;
    }

    case 'foreign_castle': {
      // Non-Korean Stone Castle / Fortress (for castles outside South Korea: stone keep + cylindrical turrets + spires)
      addPart(0, new THREE.BoxGeometry(9.2, 4.6, 8.2), mats.stoneFortress, 0, 2.3, 0, 220, 0x94a3b8);
      addPart(1, new THREE.BoxGeometry(6.4, 4.2, 5.6), mats.stoneFortress, 0, 6.7, 0, 165, 0x94a3b8);
      addPart(2, new THREE.ConeGeometry(3.8, 3.2, 4), mats.hanokRoof, 0, 10.4, 0, 95, 0x334155, new THREE.Euler(0, Math.PI / 4, 0));
      [
        [-4.6, -4.1],
        [4.6, -4.1],
        [-4.6, 4.1],
        [4.6, 4.1],
      ].forEach(([tx, tz]) => {
        addPart(0, new THREE.CylinderGeometry(1.35, 1.5, 6.6, 12), mats.stoneFortress, tx, 3.3, tz, 145, 0x94a3b8);
        addPart(1, new THREE.ConeGeometry(1.55, 2.4, 12), mats.hanokRoof, tx, 7.8, tz, 70, 0x334155);
      });
      break;
    }

    case 'sejong_complex': {
      // Smooth curved serpentine government complex + continuous green rooftop terrace
      for (let i = -2; i <= 2; i++) {
        const zOff = Math.sin(i * 0.75) * 2.4;
        const rotAngle = Math.cos(i * 0.75) * 0.18;
        addPart(0, new THREE.BoxGeometry(6.8, 4.2, 4.4), mats.commercialStone, i * 6.0, 2.1, zOff, 110, 0x94a3b8, new THREE.Euler(0, rotAngle, 0));
        addPart(1, new THREE.BoxGeometry(6.9, 0.55, 4.5), mats.parkGrass, i * 6.0, 4.48, zOff, 45, 0x4ade80, new THREE.Euler(0, rotAngle, 0));
      }
      break;
    }

    case 'ieung_bridge': {
      // Smooth 16-segment circular ring pedestrian bridge over Geum River + radial concrete piers + bank ramps
      const segs = 16;
      const radius = 10.6;
      const segArcLen = (2 * Math.PI * radius) / segs + 0.55;
      for (let i = 0; i < segs; i++) {
        const angle = (i / segs) * Math.PI * 2;
        const rx = Math.cos(angle) * radius;
        const rz = Math.sin(angle) * radius;
        if (i % 2 === 0) {
          addPart(0, new THREE.CylinderGeometry(0.55, 0.65, 3.2, 8), mats.stoneFortress, rx, 1.6, rz, 85, 0x94a3b8);
        }
        addPart(1, new THREE.BoxGeometry(segArcLen, 0.9, 2.4), mats.bridgeDeck, rx, 3.2, rz, 75, 0xcbd5e1, new THREE.Euler(0, -angle + Math.PI / 2, 0));
      }
      // North & south bank approach connectors along x=0
      addPart(0, new THREE.BoxGeometry(2.6, 0.85, 7.5), mats.bridgeDeck, 0, 2.2, -radius - 3.0, 70, 0xcbd5e1, new THREE.Euler(0.32, 0, 0));
      addPart(0, new THREE.BoxGeometry(2.6, 0.85, 7.5), mats.bridgeDeck, 0, 2.2, radius + 3.0, 70, 0xcbd5e1, new THREE.Euler(-0.32, 0, 0));
      break;
    }

    case 'jeonju_hanok': {
      const halls = [
        { x: 0, z: -2.4, w: 7.4, d: 4.8, h: 2.5 },
        { x: -6.0, z: 3.4, w: 5.0, d: 3.6, h: 2.1 },
        { x: 6.0, z: 3.4, w: 5.0, d: 3.6, h: 2.1 },
        { x: 0, z: 7.4, w: 6.4, d: 2.8, h: 2.0 },
      ];
      halls.forEach((hl) => {
        addPart(0, new THREE.BoxGeometry(hl.w, 0.7, hl.d), mats.stoneFortress, hl.x, 0.35, hl.z, 100, 0x9ca3af);
        addPart(1, new THREE.BoxGeometry(hl.w * 0.88, hl.h, hl.d * 0.85), mats.hanokWall, hl.x, 0.7 + hl.h / 2, hl.z, 85, 0xe6d7be);
        addPart(2, createKoreanHipRoofGeometry(hl.w * 1.12, 1.65, hl.d * 1.15), mats.hanokRoof, hl.x, 0.7 + hl.h, hl.z, 75, 0x334155);
      });
      break;
    }

    case 'jeondong_cathedral': {
      // Main brick sanctuary + central bell tower + flush full-height corner turrets supporting side cupolas
      addPart(0, new THREE.BoxGeometry(6.8, 5.2, 10.2), mats.brickCathedral, 0, 2.6, 0, 145, 0x9f4a3c);
      addPart(1, new THREE.BoxGeometry(3.2, 9.2, 3.2), mats.brickCathedral, 0, 4.6, 4.1, 125, 0x9f4a3c);
      addPart(2, new THREE.SphereGeometry(1.4, 14, 12), mats.steelTruss, 0, 9.6, 4.1, 70, 0x94a3b8);
      // Full-height side turrets (y = 0..5.8) so cupolas sit flush
      addPart(0, new THREE.CylinderGeometry(0.95, 1.05, 5.8, 12), mats.brickCathedral, -2.55, 2.9, 3.8, 90, 0x9f4a3c);
      addPart(1, new THREE.SphereGeometry(1.0, 12, 10), mats.steelTruss, -2.55, 5.9, 3.8, 60, 0x94a3b8);
      addPart(0, new THREE.CylinderGeometry(0.95, 1.05, 5.8, 12), mats.brickCathedral, 2.55, 2.9, 3.8, 90, 0x9f4a3c);
      addPart(1, new THREE.SphereGeometry(1.0, 12, 10), mats.steelTruss, 2.55, 5.9, 3.8, 60, 0x94a3b8);
      break;
    }

    case 'gangneung_suncruise': {
      // Coastal cliff frustum + sleek cruise ship hull with angled bow + white decks + glass bridge + funnel
      addPart(0, new THREE.CylinderGeometry(6.0, 8.2, 7.4, 12), mats.basaltStone, 0, 3.7, 0, 230, 0x4b5563);
      addPart(1, new THREE.BoxGeometry(12.0, 2.4, 4.2), mats.steelTruss, 0.5, 8.6, 0, 140, 0xf8fafc);
      addPart(1, new THREE.CylinderGeometry(0.2, 2.3, 4.2, 4), mats.steelTruss, -6.5, 8.6, 0, 90, 0xf8fafc, new THREE.Euler(0, Math.PI / 4, Math.PI / 2));
      addPart(2, new THREE.BoxGeometry(9.2, 1.9, 3.3), glassMat, -0.2, 10.75, 0, 95, 0x38bdf8);
      addPart(3, new THREE.CylinderGeometry(0.6, 0.85, 2.2, 10), mats.craneAccent, -2.0, 12.8, 0, 55, 0xf97316);
      break;
    }

    case 'gyeongpodae': {
      addPart(0, new THREE.BoxGeometry(8.0, 1.2, 6.2), mats.stoneFortress, 0, 0.6, 0, 125, 0x9ca3af);
      addPart(1, new THREE.BoxGeometry(6.6, 2.4, 4.8), mats.hanokWall, 0, 2.4, 0, 90, 0xe6d7be);
      addPart(2, createKoreanHipRoofGeometry(8.4, 1.85, 6.4), mats.hanokRoof, 0, 3.6, 0, 80, 0x334155);
      break;
    }

    case 'hallasan': {
      addPart(0, new THREE.CylinderGeometry(7.2, 17.5, 9.5, 16), mats.basaltStone, 0, 4.75, 0, 380, 0x4b5563);
      addPart(1, new THREE.TorusGeometry(6.2, 1.4, 8, 18), mats.basaltStone, 0, 9.6, 0, 175, 0x374151, new THREE.Euler(Math.PI / 2, 0, 0));
      addPart(2, new THREE.CylinderGeometry(5.0, 5.0, 0.4, 18), glassMat, 0, 9.2, 0, 75, 0x38bdf8);
      break;
    }

    case 'dol_hareubang': {
      addPart(0, new THREE.CylinderGeometry(2.6, 3.0, 1.2, 12), mats.stoneFortress, 0, 0.6, 0, 150, 0x6b7280);
      addPart(1, new THREE.CylinderGeometry(2.0, 2.3, 5.4, 14), mats.basaltStone, 0, 3.9, 0, 165, 0x4b5563);
      // Folded carved stone hands on belly
      addPart(1, new THREE.BoxGeometry(1.5, 0.75, 0.9), mats.basaltStone, -0.75, 3.6, 1.85, 50, 0x4b5563);
      addPart(1, new THREE.BoxGeometry(1.5, 0.75, 0.9), mats.basaltStone, 0.75, 3.1, 1.85, 50, 0x4b5563);
      addPart(2, new THREE.CylinderGeometry(1.75, 1.95, 3.6, 14), mats.basaltStone, 0, 8.2, 0, 130, 0x4b5563);
      addPart(2, new THREE.BoxGeometry(0.7, 1.35, 0.65), mats.basaltStone, 0, 8.1, 1.85, 45, 0x4b5563);
      addPart(3, new THREE.CylinderGeometry(2.6, 2.6, 0.85, 16), mats.basaltStone, 0, 10.2, 0, 105, 0x374151);
      addPart(4, new THREE.SphereGeometry(1.85, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.basaltStone, 0, 10.6, 0, 90, 0x374151);
      break;
    }

    case 'jeju_airport': {
      addPart(0, new THREE.BoxGeometry(12.2, 2.6, 5.0), glassMat, 0, 1.3, 0, 130, 0x38bdf8);
      addPart(1, new THREE.BoxGeometry(13.0, 0.5, 5.8), mats.steelTruss, 0, 2.85, 0, 75, 0xe2e8f0);
      addPart(1, new THREE.CylinderGeometry(0.95, 1.25, 10.6, 12), mats.steelTruss, -3.5, 6.8, -1.6, 95, 0xe2e8f0);
      addPart(2, new THREE.CylinderGeometry(2.2, 1.5, 2.0, 14), glassMat, -3.5, 13.0, -1.6, 80, 0x38bdf8);
      addPart(3, new THREE.SphereGeometry(0.55, 10, 10), mats.beaconRed, -3.5, 14.5, -1.6, 40, 0xef4444);
      break;
    }

    case 'real_place_tower': {
      addPart(0, new THREE.BoxGeometry(6.8, 3.0, 6.8), mats.commercialStone, 0, 1.5, 0, 135, 0x94a3b8);
      addPart(1, new THREE.BoxGeometry(5.2, 5.0, 5.2), glassMat, 0, 5.5, 0, 110, 0x38bdf8);
      addPart(2, new THREE.BoxGeometry(4.4, 5.0, 4.4), glassMat, 0, 10.5, 0, 95, 0x7dd3fc);
      addPart(3, new THREE.BoxGeometry(3.4, 4.4, 3.4), glassMat, 0, 15.2, 0, 80, 0x7dd3fc);
      addPart(4, new THREE.CylinderGeometry(0.2, 0.48, 3.8, 8), mats.beaconRed, 0, 19.3, 0, 45, 0xf97316);
      break;
    }
  }

  return {
    group,
    building: {
      id: buildingId,
      name: spec.name,
      isLandmark: true,
      center: new THREE.Vector3(lx, 0, lz),
      segments,
      destroyed: false,
    },
  };
}
