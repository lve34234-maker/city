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

    case '63_building': {
      // 63 Square: granite plaza podium + tapering trapezoidal golden-glass monolith + rooftop helipad & beacon
      addPart(0, new THREE.BoxGeometry(10.4, 2.2, 7.6), mats.commercialStone, 0, 1.1, 0, 185, 0x94a3b8);
      const tiers63 = [
        { w: 7.4, d: 4.8, h: 6.2, y: 5.3, taperTop: 0.96, hp: 145 },
        { w: 7.0, d: 4.5, h: 6.2, y: 11.5, taperTop: 0.95, hp: 130 },
        { w: 6.5, d: 4.1, h: 6.2, y: 17.7, taperTop: 0.94, hp: 115 },
        { w: 5.9, d: 3.7, h: 6.0, y: 23.8, taperTop: 0.92, hp: 100 },
      ];
      tiers63.forEach((t, idx) => {
        addPart(idx + 1, new THREE.BoxGeometry(t.w, t.h, t.d), mats.goldGlassTower, 0, t.y, 0, t.hp, 0xfbbf24);
        addPart(idx + 1, new THREE.BoxGeometry(t.w + 0.14, 0.25, t.d + 0.14), mats.goldOrnament, 0, t.y + t.h * 0.5, 0, 45, 0xf59e0b);
      });
      addPart(5, new THREE.CylinderGeometry(1.7, 1.7, 0.45, 16), mats.steelTruss, 0, 27.05, 0, 50, 0xe2e8f0);
      addPart(5, new THREE.CylinderGeometry(0.14, 0.34, 3.6, 8), mats.beaconRed, 0, 29.05, 0, 35, 0xef4444);
      break;
    }

    case 'ddp_seoul': {
      // Dongdaemun Design Plaza: fluid futuristic curved titanium pods + illuminated recessed plaza courtyard
      addPart(0, new THREE.CylinderGeometry(10.6, 11.2, 0.8, 28), mats.stoneFortress, 0, 0.4, 0, 180, 0x94a3b8);
      addPart(1, new THREE.CylinderGeometry(6.8, 7.6, 3.2, 24), mats.whiteFacadeMat, -2.8, 2.4, -0.6, 155, 0xe2e8f0, undefined, new THREE.Vector3(1.35, 1, 0.82));
      addPart(1, new THREE.CylinderGeometry(5.2, 6.2, 2.9, 24), mats.whiteFacadeMat, 4.4, 2.25, 1.4, 140, 0xe2e8f0, new THREE.Euler(0, 0.45, 0), new THREE.Vector3(1.2, 1, 0.78));
      addPart(2, new THREE.TorusGeometry(4.4, 0.45, 10, 28), mats.neonSignMat, -2.8, 4.05, -0.6, 70, 0x38bdf8, new THREE.Euler(Math.PI / 2, 0, 0));
      addPart(2, new THREE.SphereGeometry(2.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), mats.steelTruss, -2.8, 3.6, -0.6, 85, 0xcbd5e1, undefined, new THREE.Vector3(1.4, 0.7, 0.9));
      addPart(2, new THREE.SphereGeometry(2.0, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), glassMat, 4.4, 3.4, 1.4, 75, 0x38bdf8, undefined, new THREE.Vector3(1.25, 0.7, 0.85));
      break;
    }

    case 'sungnyemun':
    case 'gwanghwamun': {
      const isGwang = spec.type === 'gwanghwamun';
      // Monumental granite Hongyemun gate wall + arched stone piers + double crimson dancheong pavilion + Korean hipped giwa roofs
      addPart(0, new THREE.BoxGeometry(6.2, 3.8, 3.8), mats.stoneFortress, -6.2, 1.9, 0, 175, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(6.2, 3.8, 3.8), mats.stoneFortress, 6.2, 1.9, 0, 175, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.2, 3.8, 4.2), mats.stoneFortress, -2.0, 1.9, 0, 160, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.2, 3.8, 4.2), mats.stoneFortress, 2.0, 1.9, 0, 160, 0x9ca3af);
      addPart(1, new THREE.BoxGeometry(14.8, 1.25, 4.2), mats.stoneFortress, 0, 4.4, 0, 145, 0x9ca3af);
      // Crenellated granite parapet teeth
      [-7.8, -5.2, -2.6, 2.6, 5.2, 7.8].forEach((bx) => {
        addPart(1, new THREE.BoxGeometry(1.5, 0.8, 0.65), mats.stoneFortress, bx, 5.4, 1.65, 36, 0x9ca3af);
      });
      // Main Crimson Wooden Gatehouse (Lower & Upper)
      addPart(2, new THREE.BoxGeometry(7.6, 2.4, 3.5), mats.brickCathedral, 0, 6.2, 0, 120, 0xb91c1c);
      addPart(2, new THREE.BoxGeometry(8.0, 0.25, 3.8), mats.goldOrnament, 0, 7.35, 0, 40, 0x10b981);
      addPart(3, createKoreanHipRoofGeometry(9.8, 1.65, 5.2), mats.hanokRoof, 0, 7.45, 0, 95, 0x334155);
      addPart(3, new THREE.BoxGeometry(isGwang ? 5.6 : 5.0, 1.75, 2.6), mats.brickCathedral, 0, 8.7, 0, 85, 0xb91c1c);
      addPart(4, createKoreanHipRoofGeometry(isGwang ? 7.6 : 7.0, 1.55, 4.2), mats.hanokRoof, 0, 9.55, 0, 80, 0x334155);
      addPart(4, new THREE.BoxGeometry(4.0, 0.24, 0.25), mats.goldOrnament, 0, 11.15, 0, 30, 0xfbbf24);
      break;
    }

    case 'coex_trade': {
      // COEX Exhibition podium + 54-story stepped chamfered glass & limestone Trade Tower
      addPart(0, new THREE.BoxGeometry(13.5, 2.8, 9.2), mats.commercialStone, 0, 1.4, 0, 190, 0x94a3b8);
      addPart(0, new THREE.BoxGeometry(13.7, 0.45, 9.4), mats.neonSignMat, 0, 2.9, 0, 45, 0x38bdf8);
      const tFloors = [
        { w: 5.6, d: 5.6, h: 6.8, y: 6.4, hp: 145 },
        { w: 5.1, d: 5.1, h: 6.8, y: 13.2, hp: 130 },
        { w: 4.5, d: 4.5, h: 6.8, y: 20.0, hp: 115 },
        { w: 3.7, d: 3.7, h: 5.8, y: 26.3, hp: 100 },
      ];
      tFloors.forEach((t, idx) => {
        addPart(idx + 1, new THREE.BoxGeometry(t.w, t.h, t.d), glassMat, -2.6, t.y, 0, t.hp, 0x7dd3fc);
        addPart(idx + 1, new THREE.BoxGeometry(t.w + 0.16, 0.3, t.d + 0.16), mats.whiteFacadeMat, -2.6, t.y + t.h * 0.5, 0, 40, 0xe2e8f0);
      });
      addPart(5, new THREE.ConeGeometry(2.4, 3.6, 4), mats.steelTruss, -2.6, 31.0, 0, 75, 0xe2e8f0, new THREE.Euler(0, Math.PI / 4, 0));
      break;
    }

    case 'cheomseongdae': {
      // Silla granite bottle-shaped astronomical observatory + # cross-beam summit
      addPart(0, new THREE.BoxGeometry(6.8, 1.2, 6.8), mats.stoneFortress, 0, 0.6, 0, 195, 0x9ca3af);
      addPart(1, new THREE.CylinderGeometry(2.45, 2.95, 3.4, 18), mats.stoneFortress, 0, 2.9, 0, 165, 0xcbd5e1);
      addPart(2, new THREE.CylinderGeometry(1.95, 2.45, 3.6, 18), mats.stoneFortress, 0, 6.4, 0, 145, 0xcbd5e1);
      addPart(2, new THREE.BoxGeometry(1.15, 1.75, 0.6), mats.basaltStone, 0, 5.2, 2.15, 50, 0x374151);
      addPart(3, new THREE.CylinderGeometry(1.55, 1.95, 3.2, 18), mats.stoneFortress, 0, 9.8, 0, 120, 0xcbd5e1);
      addPart(4, new THREE.CylinderGeometry(1.9, 1.55, 1.1, 18), mats.stoneFortress, 0, 11.95, 0, 90, 0xcbd5e1);
      addPart(4, new THREE.BoxGeometry(3.6, 0.5, 0.55), mats.stoneFortress, 0, 12.75, 1.0, 50, 0x9ca3af);
      addPart(4, new THREE.BoxGeometry(3.6, 0.5, 0.55), mats.stoneFortress, 0, 12.75, -1.0, 50, 0x9ca3af);
      addPart(4, new THREE.BoxGeometry(0.55, 0.5, 3.6), mats.stoneFortress, -1.0, 13.15, 0, 50, 0x9ca3af);
      addPart(4, new THREE.BoxGeometry(0.55, 0.5, 3.6), mats.stoneFortress, 1.0, 13.15, 0, 50, 0x9ca3af);
      break;
    }

    case 'bulguksa': {
      // Bulguksa Temple: Twin granite stone terraces + twin staircases + Daeungjeon hall + Dabotap & Seokgatap pagodas
      addPart(0, new THREE.BoxGeometry(17.5, 2.4, 11.5), mats.stoneFortress, 0, 1.2, -1.8, 220, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.6, 2.4, 4.2), mats.stoneFortress, -3.0, 1.2, 5.8, 95, 0x9ca3af);
      addPart(0, new THREE.BoxGeometry(2.6, 2.4, 4.2), mats.stoneFortress, 3.0, 1.2, 5.8, 95, 0x9ca3af);
      // Daeungjeon main sanctuary hall
      addPart(1, new THREE.BoxGeometry(8.6, 2.6, 5.4), mats.brickCathedral, 0, 3.7, -3.4, 130, 0xb91c1c);
      addPart(2, createKoreanHipRoofGeometry(10.6, 2.1, 7.2), mats.hanokRoof, 0, 5.0, -3.4, 95, 0x334155);
      // Seokgatap (left 3-story pagoda) & Dabotap (right ornate pagoda) flush on stone terrace (y=2.4)
      [
        { x: -5.5, tiers: [2.2, 1.75, 1.35] },
        { x: 5.5, tiers: [2.5, 1.9, 1.45] },
      ].forEach((pg, pi) => {
        addPart(1, new THREE.BoxGeometry(2.6, 1.0, 2.6), mats.stoneFortress, pg.x, 2.9, 1.4, 90, 0x9ca3af);
        pg.tiers.forEach((sz, ti) => {
          addPart(ti + 1, new THREE.BoxGeometry(sz * 0.72, 1.0, sz * 0.72), mats.stoneFortress, pg.x, 3.9 + ti * 1.4, 1.4, 60, 0xcbd5e1);
          addPart(ti + 1, new THREE.BoxGeometry(sz * 1.12, 0.36, sz * 1.12), mats.stoneFortress, pg.x, 4.55 + ti * 1.4, 1.4, 45, 0x9ca3af);
        });
        if (pi === 1) {
          addPart(4, new THREE.CylinderGeometry(0.15, 0.45, 1.2, 8), mats.goldOrnament, pg.x, 8.2, 1.4, 30, 0xfbbf24);
        }
      });
      break;
    }

    case 'eiffel_tower': {
      // Eiffel Tower: 4 splayed wrought-iron legs -> Deck 1 -> 4 converging upper legs -> Deck 2 -> tapered lattice mast -> beacon
      addPart(0, new THREE.BoxGeometry(10.4, 0.5, 10.4), mats.stoneFortress, 0, 0.25, 0, 175, 0x94a3b8);
      const legCorners1: Array<[number, number]> = [[-3.8, -3.8], [3.8, -3.8], [-3.8, 3.8], [3.8, 3.8]];
      const legCorners2: Array<[number, number]> = [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]];
      const legCorners3: Array<[number, number]> = [[-1.15, -1.15], [1.15, -1.15], [-1.15, 1.15], [1.15, 1.15]];
      legCorners1.forEach(([x1, z1], idx) => {
        const [x2, z2] = legCorners2[idx];
        const [x3, z3] = legCorners3[idx];
        const s1 = createStrutTransform(new THREE.Vector3(x1, 0.4, z1), new THREE.Vector3(x2, 6.4, z2), 0.72);
        addPart(0, s1.geo, mats.steelTruss, s1.pos.x, s1.pos.y, s1.pos.z, 130, 0x78716c, s1.rot);
        const s2 = createStrutTransform(new THREE.Vector3(x2, 6.4, z2), new THREE.Vector3(x3, 13.6, z3), 0.5);
        addPart(1, s2.geo, mats.steelTruss, s2.pos.x, s2.pos.y, s2.pos.z, 110, 0x78716c, s2.rot);
      });
      // Deck 1 & 2 observation galleries
      addPart(1, new THREE.BoxGeometry(6.0, 0.9, 6.0), mats.goldOrnament, 0, 6.6, 0, 115, 0xd97706);
      addPart(2, new THREE.BoxGeometry(3.4, 0.85, 3.4), mats.goldOrnament, 0, 13.8, 0, 95, 0xd97706);
      // Tapered upper spire + top platform + champagne gold beacon
      addPart(3, new THREE.CylinderGeometry(0.62, 1.65, 11.2, 4), mats.steelTruss, 0, 19.8, 0, 105, 0x94a3b8, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(4, new THREE.CylinderGeometry(0.95, 0.95, 0.85, 8), mats.goldOrnament, 0, 25.6, 0, 60, 0xfbbf24);
      addPart(5, new THREE.CylinderGeometry(0.1, 0.34, 4.6, 8), mats.beaconRed, 0, 28.2, 0, 35, 0xfbbf24);
      break;
    }

    case 'arc_de_triomphe': {
      // Paris Arc de Triomphe: granite plinth -> 4 massive sculpted limestone piers -> central arch entablature -> ornate attic
      addPart(0, new THREE.BoxGeometry(11.6, 0.7, 7.6), mats.stoneFortress, 0, 0.35, 0, 180, 0xd6d3d1);
      addPart(0, new THREE.BoxGeometry(2.6, 6.8, 5.6), mats.whiteFacadeMat, -3.5, 4.1, 0, 165, 0xe7e5e4);
      addPart(0, new THREE.BoxGeometry(2.6, 6.8, 5.6), mats.whiteFacadeMat, 3.5, 4.1, 0, 165, 0xe7e5e4);
      addPart(1, new THREE.BoxGeometry(9.8, 2.4, 5.8), mats.whiteFacadeMat, 0, 8.7, 0, 145, 0xe7e5e4);
      addPart(2, new THREE.BoxGeometry(10.6, 0.55, 6.4), mats.commercialStone, 0, 10.15, 0, 75, 0xcbd5e1);
      addPart(2, new THREE.BoxGeometry(9.4, 2.0, 5.4), mats.whiteFacadeMat, 0, 11.4, 0, 115, 0xe7e5e4);
      addPart(2, new THREE.BoxGeometry(9.9, 0.45, 5.9), mats.goldOrnament, 0, 12.6, 0, 45, 0xfbbf24);
      break;
    }

    case 'louvre_pyramid': {
      // Grand U-shaped Louvre palace limestone wings + glass pyramid + 3 mini glass pyramids
      addPart(0, new THREE.BoxGeometry(19.0, 0.45, 16.0), mats.stoneFortress, 0, 0.22, 0, 180, 0xcbd5e1);
      addPart(0, new THREE.BoxGeometry(16.0, 4.8, 3.2), mats.whiteFacadeMat, 0, 2.8, -6.4, 155, 0xe7e5e4);
      addPart(0, new THREE.BoxGeometry(3.2, 4.8, 13.0), mats.whiteFacadeMat, -7.8, 2.8, 0.4, 155, 0xe7e5e4);
      addPart(0, new THREE.BoxGeometry(3.2, 4.8, 13.0), mats.whiteFacadeMat, 7.8, 2.8, 0.4, 155, 0xe7e5e4);
      // Iconic glass pyramid + flanking mini pyramids
      addPart(1, new THREE.ConeGeometry(4.4, 5.2, 4), glassMat, 0, 3.05, 1.0, 110, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(1, new THREE.ConeGeometry(1.5, 1.9, 4), glassMat, -4.2, 1.4, 3.8, 45, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(1, new THREE.ConeGeometry(1.5, 1.9, 4), glassMat, 4.2, 1.4, 3.8, 45, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(1, new THREE.ConeGeometry(1.5, 1.9, 4), glassMat, 0, 1.4, -2.9, 45, 0x7dd3fc, new THREE.Euler(0, Math.PI / 4, 0));
      break;
    }

    case 'tokyo_tower': {
      // Tokyo Tower: International Orange & White alternating lattice Eiffel-inspired steel tower
      addPart(0, new THREE.BoxGeometry(8.6, 2.0, 8.6), mats.whiteFacadeMat, 0, 1.0, 0, 165, 0xf1f5f9);
      const tLegs: Array<[number, number]> = [[-3.1, -3.1], [3.1, -3.1], [-3.1, 3.1], [3.1, 3.1]];
      const tMid: Array<[number, number]> = [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]];
      tLegs.forEach(([x1, z1], idx) => {
        const [x2, z2] = tMid[idx];
        const s1 = createStrutTransform(new THREE.Vector3(x1, 1.9, z1), new THREE.Vector3(x2, 10.6, z2), 0.58);
        addPart(0, s1.geo, mats.ironLatticeRed, s1.pos.x, s1.pos.y, s1.pos.z, 120, 0xd9381e, s1.rot);
      });
      // Main Observatory Deck
      addPart(1, new THREE.BoxGeometry(4.6, 1.7, 4.6), mats.ironLatticeRed, 0, 11.4, 0, 105, 0xd9381e);
      addPart(1, new THREE.BoxGeometry(4.8, 0.85, 4.8), glassMat, 0, 11.4, 0, 70, 0x38bdf8);
      // Alternating orange & white shaft tiers
      addPart(2, new THREE.CylinderGeometry(1.0, 1.65, 4.6, 4), mats.whiteFacadeMat, 0, 14.5, 0, 95, 0xf8fafc, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(3, new THREE.CylinderGeometry(0.68, 1.0, 4.4, 4), mats.ironLatticeRed, 0, 19.0, 0, 85, 0xd9381e, new THREE.Euler(0, Math.PI / 4, 0));
      // Special Observatory Deck + Broadcast Spire
      addPart(4, new THREE.BoxGeometry(2.5, 1.1, 2.5), mats.ironLatticeRed, 0, 21.75, 0, 65, 0xd9381e);
      addPart(5, new THREE.CylinderGeometry(0.14, 0.45, 5.2, 8), mats.whiteFacadeMat, 0, 24.9, 0, 45, 0xf8fafc);
      addPart(5, new THREE.CylinderGeometry(0.08, 0.14, 2.4, 8), mats.ironLatticeRed, 0, 28.7, 0, 30, 0xd9381e);
      break;
    }

    case 'tokyo_skytree': {
      // Tokyo Skytree: tripod steel base -> sleek blue-white tapered lattice spire -> dual Tembo observation rings -> sky needle
      addPart(0, new THREE.CylinderGeometry(4.2, 5.2, 2.4, 6), mats.commercialStone, 0, 1.2, 0, 180, 0x94a3b8);
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const s = createStrutTransform(
          new THREE.Vector3(Math.cos(ang) * 3.6, 2.2, Math.sin(ang) * 3.6),
          new THREE.Vector3(Math.cos(ang) * 1.4, 13.5, Math.sin(ang) * 1.4),
          0.72
        );
        addPart(0, s.geo, mats.whiteFacadeMat, s.pos.x, s.pos.y, s.pos.z, 135, 0xe2e8f0, s.rot);
      }
      addPart(1, new THREE.CylinderGeometry(1.5, 2.2, 11.2, 12), mats.whiteFacadeMat, 0, 7.8, 0, 145, 0xf1f5f9);
      addPart(2, new THREE.CylinderGeometry(1.15, 1.5, 7.8, 12), mats.steelTruss, 0, 17.3, 0, 115, 0xe2e8f0);
      // Tembo Deck 350m + neon ring
      addPart(3, new THREE.CylinderGeometry(3.1, 2.5, 2.2, 18), glassMat, 0, 22.3, 0, 95, 0x38bdf8);
      addPart(3, new THREE.TorusGeometry(3.05, 0.18, 8, 24), mats.neonSignMat, 0, 22.3, 0, 40, 0x38bdf8, new THREE.Euler(Math.PI / 2, 0, 0));
      addPart(4, new THREE.CylinderGeometry(0.85, 1.15, 5.4, 12), mats.whiteFacadeMat, 0, 26.1, 0, 85, 0xf8fafc);
      // Tembo Galleria 450m
      addPart(5, new THREE.CylinderGeometry(1.85, 1.65, 1.6, 16), glassMat, 0, 29.6, 0, 70, 0x7dd3fc);
      addPart(6, new THREE.CylinderGeometry(0.1, 0.42, 7.8, 10), mats.steelTruss, 0, 34.3, 0, 45, 0xe2e8f0);
      break;
    }

    case 'osaka_castle': {
      // Osaka Castle: massive battered granite moat ramparts -> 5 white & emerald-teal gold-trimmed Japanese Tenshukaku tiers
      addPart(0, new THREE.CylinderGeometry(7.2, 9.2, 4.4, 4), mats.stoneFortress, 0, 2.2, 0, 240, 0x9ca3af, new THREE.Euler(0, Math.PI / 4, 0));
      const keepTiers = [
        { w: 7.4, h: 2.3, y: 5.55 },
        { w: 6.2, h: 2.1, y: 7.8 },
        { w: 5.1, h: 1.9, y: 9.85 },
        { w: 4.1, h: 1.7, y: 11.7 },
        { w: 3.1, h: 1.8, y: 13.5 },
      ];
      keepTiers.forEach((kt, idx) => {
        addPart(idx + 1, new THREE.BoxGeometry(kt.w, kt.h, kt.w), mats.whiteFacadeMat, 0, kt.y, 0, 110 - idx * 14, 0xf8fafc);
        addPart(
          idx + 1,
          createKoreanHipRoofGeometry(kt.w + 1.9, 0.95, kt.w + 1.9),
          mats.copperVerdigris,
          0,
          kt.y + kt.h * 0.5,
          0,
          65,
          0x10b981
        );
      });
      // Golden Shachihoko ornament finials on apex ridge
      addPart(5, new THREE.BoxGeometry(2.6, 0.35, 0.35), mats.goldOrnament, 0, 15.45, 0, 35, 0xfbbf24);
      break;
    }

    case 'taipei_101': {
      // Taipei 101: tapered granite podium + 8 stacked flared emerald pagoda modules + golden/steel pinnacle
      addPart(0, new THREE.CylinderGeometry(4.4, 5.2, 4.2, 4), mats.commercialStone, 0, 2.1, 0, 200, 0x94a3b8, new THREE.Euler(0, Math.PI / 4, 0));
      for (let m = 0; m < 7; m++) {
        const wBottom = 3.2 - m * 0.14;
        const wTop = 3.65 - m * 0.14;
        const mh = 3.4;
        const my = 4.2 + m * mh + mh * 0.5;
        addPart(
          Math.min(5, m + 1),
          new THREE.CylinderGeometry(wTop, wBottom, mh * 0.95, 4),
          glassMat,
          0,
          my,
          0,
          125 - m * 10,
          0x2dd4bf,
          new THREE.Euler(0, Math.PI / 4, 0)
        );
        addPart(
          Math.min(5, m + 1),
          new THREE.BoxGeometry(wTop * 1.48, 0.25, wTop * 1.48),
          mats.copperVerdigris,
          0,
          my + mh * 0.45,
          0,
          40,
          0x14b8a6
        );
      }
      addPart(6, new THREE.CylinderGeometry(1.3, 2.2, 2.8, 8), mats.steelTruss, 0, 29.4, 0, 75, 0xe2e8f0);
      addPart(7, new THREE.CylinderGeometry(0.12, 0.42, 5.4, 8), mats.goldOrnament, 0, 33.5, 0, 45, 0xfbbf24);
      break;
    }

    case 'marina_bay_sands': {
      // Marina Bay Sands: 3 soaring hotel towers crowned by cantilevered SkyPark boat deck & rooftop infinity pool
      [-6.8, 0, 6.8].forEach((tx, idx) => {
        addPart(0, new THREE.BoxGeometry(3.8, 7.2, 5.0), glassMat, tx, 3.6, 0, 140, 0x7dd3fc);
        addPart(1, new THREE.BoxGeometry(3.6, 7.2, 4.4), glassMat, tx, 10.8, 0, 125, 0x7dd3fc);
        addPart(2, new THREE.BoxGeometry(3.4, 6.8, 3.8), glassMat, tx, 17.8, 0, 110, 0x38bdf8);
        addPart(2, new THREE.BoxGeometry(3.6, 0.35, 4.0), mats.whiteFacadeMat, tx, 21.3, 0, 40, 0xf8fafc + idx);
      });
      // Cantilevered SkyPark ship deck + glowing infinity pool & sky palms
      addPart(3, new THREE.BoxGeometry(23.5, 1.35, 5.6), mats.whiteFacadeMat, 1.0, 22.1, 0, 165, 0xf8fafc);
      addPart(3, new THREE.CylinderGeometry(0.2, 2.8, 5.6, 4), mats.whiteFacadeMat, 13.8, 22.1, 0, 70, 0xf8fafc, new THREE.Euler(0, Math.PI / 4, -Math.PI / 2));
      addPart(4, new THREE.BoxGeometry(16.0, 0.35, 2.8), glassMat, -1.2, 22.9, 0, 55, 0x38bdf8);
      addPart(4, new THREE.BoxGeometry(4.5, 0.4, 3.6), mats.parkGrass, 9.4, 22.9, 0, 40, 0x22c55e);
      break;
    }

    case 'mahanakhon': {
      // King Power MahaNakhon: Bangkok pixelated spiral cutout glass skyscraper
      addPart(0, new THREE.BoxGeometry(6.8, 2.8, 6.8), mats.commercialStone, 0, 1.4, 0, 185, 0x94a3b8);
      const bands = 7;
      for (let b = 0; b < bands; b++) {
        const y = 2.8 + b * 4.0 + 2.0;
        const w = 5.4 - b * 0.12;
        const offsetX = b >= 2 && b <= 5 ? Math.sin(b * 1.4) * 0.45 : 0;
        const offsetZ = b >= 2 && b <= 5 ? Math.cos(b * 1.4) * 0.45 : 0;
        addPart(Math.min(5, b + 1), new THREE.BoxGeometry(w, 3.9, w), glassMat, offsetX, y, offsetZ, 125 - b * 10, 0x38bdf8);
        if (b >= 1 && b <= 5) {
          addPart(Math.min(5, b + 1), new THREE.BoxGeometry(1.5, 1.6, 1.5), mats.neonSignMat, -offsetX * 3.2, y + 0.6, -offsetZ * 3.2, 45, 0xfbbf24);
        }
      }
      addPart(6, new THREE.BoxGeometry(4.6, 1.2, 4.6), mats.goldOrnament, 0, 31.4, 0, 65, 0xfbbf24);
      break;
    }

    case 'empire_state': {
      // Empire State Building: Art Deco limestone podium -> fluted tower -> 3 setbacks -> silver dirigible mooring spire
      addPart(0, new THREE.BoxGeometry(10.8, 3.6, 8.2), mats.whiteFacadeMat, 0, 1.8, 0, 210, 0xd6d3d1);
      addPart(1, new THREE.BoxGeometry(7.2, 9.2, 5.8), mats.commercialStone, 0, 8.2, 0, 165, 0xcbd5e1);
      addPart(2, new THREE.BoxGeometry(6.0, 9.2, 4.8), mats.commercialStone, 0, 17.4, 0, 145, 0xcbd5e1);
      addPart(3, new THREE.BoxGeometry(4.5, 4.6, 3.8), glassMat, 0, 24.3, 0, 115, 0xfef08a);
      addPart(4, new THREE.CylinderGeometry(1.45, 1.9, 4.8, 16), mats.steelTruss, 0, 29.0, 0, 85, 0xe2e8f0);
      addPart(5, new THREE.CylinderGeometry(0.12, 0.42, 6.2, 8), mats.beaconRed, 0, 34.5, 0, 45, 0xef4444);
      break;
    }

    case 'one_world_trade': {
      // One World Trade Center: fortified cube base -> chamfered alternating triangular glass prism monolith -> observation ring -> spire
      addPart(0, new THREE.BoxGeometry(7.4, 5.4, 7.4), mats.commercialStone, 0, 2.7, 0, 200, 0x94a3b8);
      addPart(1, new THREE.CylinderGeometry(3.9, 4.5, 8.2, 8), glassMat, 0, 9.5, 0, 155, 0x7dd3fc, new THREE.Euler(0, Math.PI / 8, 0));
      addPart(2, new THREE.CylinderGeometry(3.4, 3.9, 8.2, 8), glassMat, 0, 17.7, 0, 135, 0x7dd3fc);
      addPart(3, new THREE.CylinderGeometry(2.9, 3.4, 7.6, 8), glassMat, 0, 25.6, 0, 115, 0xbae6fd, new THREE.Euler(0, Math.PI / 8, 0));
      addPart(4, new THREE.CylinderGeometry(2.9, 2.9, 0.85, 16), mats.steelTruss, 0, 29.8, 0, 65, 0xe2e8f0);
      addPart(5, new THREE.CylinderGeometry(0.12, 0.55, 7.4, 10), mats.whiteFacadeMat, 0, 33.9, 0, 45, 0xf8fafc);
      break;
    }

    case 'statue_of_liberty': {
      // Statue of Liberty: Star Fort Wood base -> limestone neoclassical pedestal -> copper-green robed figure, crown rays & raised torch
      addPart(0, new THREE.CylinderGeometry(6.8, 7.6, 2.2, 10), mats.stoneFortress, 0, 1.1, 0, 200, 0x9ca3af);
      addPart(1, new THREE.BoxGeometry(6.0, 5.6, 6.0), mats.whiteFacadeMat, 0, 5.0, 0, 165, 0xe2e8f0);
      addPart(1, new THREE.BoxGeometry(6.6, 0.75, 6.6), mats.commercialStone, 0, 8.15, 0, 75, 0xcbd5e1);
      // Copper green draped figure + tablet arm + raised torch arm + crowned head
      addPart(2, new THREE.CylinderGeometry(1.75, 2.5, 6.6, 12), mats.copperVerdigris, 0, 11.8, 0, 130, 0x4a9d86);
      addPart(3, new THREE.BoxGeometry(1.2, 2.4, 0.85), mats.copperVerdigris, -1.65, 13.0, 0.65, 55, 0x4a9d86, new THREE.Euler(0.2, 0, 0.25));
      addPart(3, new THREE.SphereGeometry(1.15, 14, 12), mats.copperVerdigris, 0, 16.0, 0, 85, 0x4a9d86);
      // 7-ray crown halo
      for (let r = -3; r <= 3; r++) {
        addPart(3, new THREE.BoxGeometry(0.18, 1.35, 0.18), mats.copperVerdigris, Math.sin(r * 0.38) * 1.35, 16.8 + Math.cos(r * 0.38) * 0.45, 0.4, 25, 0x4a9d86, new THREE.Euler(0, 0, -r * 0.36));
      }
      // Raised torch arm & glowing golden torch flame
      const arm = createStrutTransform(new THREE.Vector3(1.25, 14.2, 0), new THREE.Vector3(2.15, 19.2, 0.4), 0.46);
      addPart(3, arm.geo, mats.copperVerdigris, arm.pos.x, arm.pos.y, arm.pos.z, 60, 0x4a9d86, arm.rot);
      addPart(4, new THREE.CylinderGeometry(0.55, 0.28, 1.2, 10), mats.goldOrnament, 2.2, 19.7, 0.4, 40, 0xfbbf24);
      addPart(4, new THREE.ConeGeometry(0.46, 1.35, 10), mats.beaconRed, 2.2, 20.9, 0.4, 30, 0xf59e0b);
      break;
    }

    case 'golden_gate': {
      // Golden Gate Bridge: International Orange Art Deco stepped towers + roadway + main parabolic cables + suspender struts
      const spanW = 11.0;
      const deckY = 3.8;
      for (let i = -2; i <= 2; i++) {
        addPart(1, new THREE.BoxGeometry(spanW + 0.1, 0.9, 4.2), mats.ironLatticeRed, i * spanW, deckY, 0, 95, 0xd9381e);
        addPart(1, new THREE.BoxGeometry(spanW, 0.4, 0.24), mats.ironLatticeRed, i * spanW, deckY + 0.65, -1.95, 30, 0xd9381e);
        addPart(1, new THREE.BoxGeometry(spanW, 0.4, 0.24), mats.ironLatticeRed, i * spanW, deckY + 0.65, 1.95, 30, 0xd9381e);
      }
      [-10.5, 10.5].forEach((px) => {
        // Stepped orange Art Deco pylons
        addPart(0, new THREE.BoxGeometry(1.4, 7.6, 1.4), mats.ironLatticeRed, px, 3.8, -2.1, 130, 0xd9381e);
        addPart(0, new THREE.BoxGeometry(1.4, 7.6, 1.4), mats.ironLatticeRed, px, 3.8, 2.1, 130, 0xd9381e);
        addPart(1, new THREE.BoxGeometry(1.1, 7.6, 1.1), mats.ironLatticeRed, px, 11.4, -2.1, 110, 0xd9381e);
        addPart(1, new THREE.BoxGeometry(1.1, 7.6, 1.1), mats.ironLatticeRed, px, 11.4, 2.1, 110, 0xd9381e);
        addPart(1, new THREE.BoxGeometry(1.1, 1.1, 4.6), mats.ironLatticeRed, px, 8.8, 0, 75, 0xd9381e);
        addPart(2, new THREE.BoxGeometry(1.0, 1.2, 4.6), mats.ironLatticeRed, px, 14.8, 0, 75, 0xd9381e);
        addPart(3, new THREE.SphereGeometry(0.4, 8, 8), mats.beaconRed, px, 15.6, -2.1, 25, 0xef4444);
        addPart(3, new THREE.SphereGeometry(0.4, 8, 8), mats.beaconRed, px, 15.6, 2.1, 25, 0xef4444);
      });
      // Main suspension parabolic cables + vertical suspenders connecting cleanly
      [-2.1, 2.1].forEach((cz) => {
        const pts: THREE.Vector3[] = [];
        for (let k = -10; k <= 10; k++) {
          const x = k * 2.2;
          let y = deckY + 0.5;
          if (Math.abs(x) <= 10.5) {
            y = deckY + 1.4 + ((x * x) / (10.5 * 10.5)) * 10.0;
          } else {
            const t = (22.0 - Math.abs(x)) / 11.5;
            y = deckY + 0.4 + Math.max(0, t * t) * 11.0;
          }
          pts.push(new THREE.Vector3(x, y, cz));
          if (k % 2 === 0 && y > deckY + 1.2) {
            const h = y - (deckY + 0.45);
            addPart(2, new THREE.CylinderGeometry(0.08, 0.08, h, 5), mats.ironLatticeRed, x, deckY + 0.45 + h * 0.5, cz, 22, 0xd9381e);
          }
        }
        for (let s = 0; s < pts.length - 1; s++) {
          const seg = createStrutTransform(pts[s], pts[s + 1], 0.16);
          addPart(2, seg.geo, mats.ironLatticeRed, seg.pos.x, seg.pos.y, seg.pos.z, 35, 0xd9381e, seg.rot);
        }
      });
      break;
    }

    case 'transamerica_pyramid': {
      // Transamerica Pyramid: white concrete diagonal base struts -> slender 4-sided pyramid + twin elevator wing fins + glowing crown
      addPart(0, new THREE.BoxGeometry(8.2, 2.6, 8.2), mats.whiteFacadeMat, 0, 1.3, 0, 175, 0xe2e8f0);
      addPart(1, new THREE.CylinderGeometry(1.9, 3.9, 13.0, 4), mats.commercialStone, 0, 9.1, 0, 145, 0xdbeafe, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(2, new THREE.CylinderGeometry(0.65, 1.9, 12.5, 4), mats.whiteFacadeMat, 0, 21.85, 0, 115, 0xf8fafc, new THREE.Euler(0, Math.PI / 4, 0));
      // Twin distinctive elevator shaft wing fins flanking opposite sides
      addPart(2, new THREE.BoxGeometry(1.6, 9.5, 1.3), mats.whiteFacadeMat, -2.5, 18.0, 0, 75, 0xe2e8f0);
      addPart(2, new THREE.BoxGeometry(1.6, 9.5, 1.3), mats.whiteFacadeMat, 2.5, 18.0, 0, 75, 0xe2e8f0);
      addPart(3, new THREE.ConeGeometry(0.9, 4.4, 4), glassMat, 0, 30.3, 0, 60, 0xfef08a, new THREE.Euler(0, Math.PI / 4, 0));
      break;
    }

    case 'big_ben': {
      // Elizabeth Tower (Big Ben) + Westminster Gothic hall wing + 4 luminous golden clock dials + pointed spire
      addPart(0, new THREE.BoxGeometry(11.5, 4.4, 5.6), mats.whiteFacadeMat, 4.0, 2.2, 0, 175, 0xd6d3d1);
      addPart(0, new THREE.BoxGeometry(4.4, 4.4, 4.4), mats.stoneFortress, -3.2, 2.2, 0, 170, 0xd6d3d1);
      addPart(1, new THREE.BoxGeometry(4.2, 7.6, 4.2), mats.whiteFacadeMat, -3.2, 8.2, 0, 140, 0xe7e5e4);
      addPart(2, new THREE.BoxGeometry(4.6, 3.8, 4.6), mats.whiteFacadeMat, -3.2, 13.9, 0, 115, 0xfef08a);
      // 4 glowing golden clock faces flush on the 4 faces
      [
        [0, 2.34, 0],
        [0, -2.34, Math.PI],
        [2.34, 0, Math.PI / 2],
        [-2.34, 0, -Math.PI / 2],
      ].forEach(([dx, dz, ry]) => {
        addPart(2, new THREE.CylinderGeometry(1.25, 1.25, 0.2, 16), mats.goldOrnament, -3.2 + dx, 13.9, dz, 35, 0xfbbf24, new THREE.Euler(Math.PI / 2, 0, ry));
      });
      addPart(3, new THREE.ConeGeometry(3.0, 5.8, 4), mats.roofSlate, -3.2, 18.7, 0, 80, 0x334155, new THREE.Euler(0, Math.PI / 4, 0));
      addPart(4, new THREE.CylinderGeometry(0.1, 0.25, 2.2, 8), mats.goldOrnament, -3.2, 22.6, 0, 30, 0xfbbf24);
      break;
    }

    case 'the_shard': {
      // The Shard London: 8 converging canted glass shards meeting at an open crystal spire
      addPart(0, new THREE.CylinderGeometry(4.8, 5.6, 4.2, 8), glassMat, 0, 2.1, 0, 180, 0x7dd3fc);
      addPart(1, new THREE.CylinderGeometry(3.6, 4.8, 8.0, 8), glassMat, 0, 8.2, 0, 145, 0x7dd3fc);
      addPart(2, new THREE.CylinderGeometry(2.3, 3.6, 8.5, 8), glassMat, 0, 16.45, 0, 120, 0xbae6fd);
      // Jagged uneven crystal glass shard pinnacles
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const h = 8.5 + (i % 3) * 2.2;
        addPart(3, new THREE.ConeGeometry(1.05, h, 4), glassMat, Math.cos(ang) * 0.9, 20.7 + h * 0.42, Math.sin(ang) * 0.9, 65, 0xbae6fd, new THREE.Euler(Math.sin(ang) * 0.14, ang, -Math.cos(ang) * 0.14));
      }
      break;
    }

    case 'tower_bridge': {
      // London Tower Bridge: twin Gothic stone/slate towers + bascule road deck + high glass skywalks + suspension chains
      addPart(0, new THREE.BoxGeometry(24.0, 0.85, 4.2), mats.bridgeDeck, 0, 3.0, 0, 145, 0x64748b);
      [-6.8, 6.8].forEach((px) => {
        addPart(0, new THREE.BoxGeometry(3.8, 3.0, 4.8), mats.stoneFortress, px, 1.5, 0, 165, 0x9ca3af);
        addPart(1, new THREE.BoxGeometry(3.4, 8.2, 3.4), mats.whiteFacadeMat, px, 7.1, 0, 130, 0xd6d3d1);
        addPart(2, new THREE.ConeGeometry(2.3, 3.2, 4), mats.roofSlate, px, 12.8, 0, 75, 0x3b4252, new THREE.Euler(0, Math.PI / 4, 0));
      });
      // Twin elevated pedestrian walkways spanning between the towers
      addPart(2, new THREE.BoxGeometry(13.6, 0.9, 0.95), glassMat, 0, 9.6, -1.0, 75, 0x38bdf8);
      addPart(2, new THREE.BoxGeometry(13.6, 0.9, 0.95), glassMat, 0, 9.6, 1.0, 75, 0x38bdf8);
      // Outer suspension chains down to shore piers
      [-1, 1].forEach((side) => {
        const s = createStrutTransform(new THREE.Vector3(side * 6.8, 10.6, 0), new THREE.Vector3(side * 12.2, 3.4, 0), 0.24);
        addPart(1, s.geo, mats.steelTruss, s.pos.x, s.pos.y, s.pos.z, 45, 0x60a5fa, s.rot);
      });
      break;
    }

    case 'colosseum': {
      // Roman Colosseum: elliptical multi-tier travertine arcade cylinder + taller outer crown wall + arena floor
      addPart(0, new THREE.CylinderGeometry(8.8, 9.2, 0.6, 28), mats.stoneFortress, 0, 0.3, 0, 175, 0xd6d3d1, undefined, new THREE.Vector3(1.18, 1, 0.9));
      addPart(0, new THREE.CylinderGeometry(8.6, 8.8, 2.8, 28, 1, true), mats.whiteFacadeMat, 0, 1.7, 0, 195, 0xe7e5e4, undefined, new THREE.Vector3(1.18, 1, 0.9));
      addPart(1, new THREE.CylinderGeometry(8.5, 8.6, 2.6, 28, 1, true), mats.stoneFortress, 0, 4.4, 0, 165, 0xd6d3d1, undefined, new THREE.Vector3(1.18, 1, 0.9));
      // North higher outer arcade section (signature ruined profile)
      addPart(2, new THREE.CylinderGeometry(8.5, 8.5, 2.2, 18, 1, true, 0.3, Math.PI * 1.15), mats.whiteFacadeMat, 0, 6.8, 0, 125, 0xe7e5e4, undefined, new THREE.Vector3(1.18, 1, 0.9));
      // Radial travertine pilasters around outer ring
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        addPart(1, new THREE.BoxGeometry(0.65, 5.4, 0.65), mats.stoneFortress, Math.cos(ang) * 10.0, 2.9, Math.sin(ang) * 7.6, 45, 0xd6d3d1);
      }
      break;
    }

    case 'st_peters_basilica': {
      // St. Peter's Basilica: grand classical travertine facade + semicircular colonnades + ribbed verdigris dome & golden cross
      addPart(0, new THREE.BoxGeometry(15.0, 4.8, 10.0), mats.whiteFacadeMat, 0, 2.4, -1.0, 220, 0xe7e5e4);
      addPart(0, new THREE.BoxGeometry(11.6, 0.9, 4.0), mats.stoneFortress, 0, 0.45, 5.2, 110, 0xd6d3d1);
      addPart(1, new THREE.CylinderGeometry(3.8, 4.1, 3.2, 18), mats.whiteFacadeMat, 0, 6.4, -1.6, 150, 0xe7e5e4);
      addPart(2, new THREE.SphereGeometry(3.9, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.copperVerdigris, 0, 8.0, -1.6, 130, 0x4a9d86);
      addPart(3, new THREE.CylinderGeometry(0.85, 1.0, 1.9, 12), mats.whiteFacadeMat, 0, 12.6, -1.6, 70, 0xe7e5e4);
      addPart(4, new THREE.CylinderGeometry(0.12, 0.16, 1.8, 6), mats.goldOrnament, 0, 14.3, -1.6, 30, 0xfbbf24);
      // Flanking curved Piazza colonnade arms
      addPart(0, new THREE.BoxGeometry(2.2, 2.6, 6.8), mats.stoneFortress, -7.2, 1.3, 6.0, 95, 0xd6d3d1, new THREE.Euler(0, 0.35, 0));
      addPart(0, new THREE.BoxGeometry(2.2, 2.6, 6.8), mats.stoneFortress, 7.2, 1.3, 6.0, 95, 0xd6d3d1, new THREE.Euler(0, -0.35, 0));
      break;
    }

    case 'burj_khalifa': {
      // Burj Khalifa: Y-shaped 3-wing spiraling setback mega-tower rising cleanly to ~46m
      addPart(0, new THREE.CylinderGeometry(6.2, 6.8, 2.2, 12), mats.commercialStone, 0, 1.1, 0, 230, 0xcbd5e1);
      const wingAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
      for (let tier = 0; tier < 7; tier++) {
        const yBase = 2.2 + tier * 4.6;
        const h = 4.6;
        const coreR = Math.max(1.0, 2.4 - tier * 0.22);
        addPart(
          Math.min(6, tier + 1),
          new THREE.CylinderGeometry(coreR * 0.92, coreR, h, 12),
          glassMat,
          0,
          yBase + h * 0.5,
          0,
          145 - tier * 12,
          0xbae6fd
        );
        // Setback wing lobes stepping inward smoothly
        const wingCount = tier < 5 ? 3 : 2;
        for (let w = 0; w < wingCount; w++) {
          const ang = wingAngles[(w + tier) % 3];
          const reach = Math.max(0.8, 3.2 - tier * 0.42);
          addPart(
            Math.min(6, tier + 1),
            new THREE.BoxGeometry(1.7 - tier * 0.14, h * 0.98, reach),
            glassMat,
            Math.sin(ang) * reach * 0.72,
            yBase + h * 0.49,
            Math.cos(ang) * reach * 0.72,
            85 - tier * 8,
            0x7dd3fc,
            new THREE.Euler(0, ang, 0)
          );
        }
      }
      addPart(7, new THREE.CylinderGeometry(0.42, 1.05, 5.6, 10), mats.steelTruss, 0, 37.2, 0, 75, 0xe2e8f0);
      addPart(8, new THREE.CylinderGeometry(0.1, 0.32, 6.4, 8), mats.whiteFacadeMat, 0, 43.2, 0, 45, 0xf8fafc);
      break;
    }

    case 'sydney_opera': {
      // Sydney Opera House: broad stone Bennelong Point podium + 3 clusters of overlapping white sail shells
      addPart(0, new THREE.BoxGeometry(17.5, 2.0, 11.0), mats.stoneFortress, 0, 1.0, 0, 210, 0xcbd5e1);
      addPart(0, new THREE.BoxGeometry(6.8, 1.1, 2.8), mats.stoneFortress, 0, 0.55, 6.8, 85, 0xcbd5e1);
      const shells = [
        { x: -3.2, z: -1.8, r: 3.4, rx: -0.22, rz: 0.12 },
        { x: -3.2, z: 0.6, r: 4.1, rx: -0.2, rz: 0.12 },
        { x: -3.2, z: 3.0, r: 3.1, rx: -0.18, rz: 0.1 },
        { x: 3.4, z: -1.5, r: 3.2, rx: -0.22, rz: -0.12 },
        { x: 3.4, z: 0.8, r: 3.8, rx: -0.2, rz: -0.12 },
        { x: 0.1, z: -3.6, r: 2.8, rx: -0.24, rz: 0 },
      ];
      shells.forEach((sh, idx) => {
        addPart(
          idx % 2 === 0 ? 1 : 2,
          new THREE.ConeGeometry(sh.r, sh.r * 1.48, 10),
          mats.whiteFacadeMat,
          sh.x,
          2.0 + sh.r * 0.66,
          sh.z,
          105,
          0xf8fafc,
          new THREE.Euler(sh.rx, 0, sh.rz),
          new THREE.Vector3(0.75, 1, 1.2)
        );
      });
      break;
    }

    case 'harbour_bridge': {
      // Sydney Harbour Bridge: monumental Art Deco granite stone pylons + sweeping steel through-arch + multi-lane deck
      const spanW = 11.2;
      for (let i = -2; i <= 2; i++) {
        addPart(1, new THREE.BoxGeometry(spanW + 0.1, 0.9, 4.6), mats.bridgeDeck, i * spanW, 3.2, 0, 95, 0x64748b);
      }
      [-11.8, 11.8].forEach((px) => {
        addPart(0, new THREE.BoxGeometry(2.8, 8.8, 1.8), mats.stoneFortress, px, 4.4, -2.5, 165, 0x9ca3af);
        addPart(0, new THREE.BoxGeometry(2.8, 8.8, 1.8), mats.stoneFortress, px, 4.4, 2.5, 165, 0x9ca3af);
      });
      // Twin parabolic through-arch steel trusses
      [-2.1, 2.1].forEach((cz) => {
        addPart(2, new THREE.TorusGeometry(11.6, 0.5, 8, 28, Math.PI), mats.steelTruss, 0, 2.8, cz, 140, 0x94a3b8);
        addPart(2, new THREE.TorusGeometry(13.2, 0.42, 8, 28, Math.PI), mats.steelTruss, 0, 2.8, cz, 125, 0xcbd5e1);
      });
      break;
    }

    case 'real_place_tower': {
      addPart(0, new THREE.BoxGeometry(7.6, 3.2, 7.6), mats.commercialStone, 0, 1.6, 0, 150, 0x94a3b8);
      addPart(0, new THREE.BoxGeometry(7.8, 0.4, 7.8), mats.neonSignMat, 0, 3.3, 0, 40, 0x38bdf8);
      addPart(1, new THREE.BoxGeometry(5.6, 5.4, 5.6), glassMat, 0, 6.2, 0, 115, 0x38bdf8);
      addPart(2, new THREE.BoxGeometry(4.6, 5.4, 4.6), glassMat, 0, 11.6, 0, 100, 0x7dd3fc);
      addPart(3, new THREE.BoxGeometry(3.6, 4.8, 3.6), glassMat, 0, 16.7, 0, 85, 0x7dd3fc);
      addPart(4, new THREE.CylinderGeometry(1.4, 1.8, 1.6, 12), mats.steelTruss, 0, 19.9, 0, 60, 0xe2e8f0);
      addPart(4, new THREE.CylinderGeometry(0.18, 0.46, 4.4, 8), mats.beaconRed, 0, 22.9, 0, 45, 0xf97316);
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
