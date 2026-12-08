import * as THREE from 'three';
import { TerrainType } from '../types/city';

export interface MountainRangeOptions {
  terrain: TerrainType;
  waterDirection?: 'horizontal' | 'south' | 'east' | 'west';
  innerDist: number;
  outerDist: number;
  maxHeight: number;
  isNight: boolean;
  isSoftwareGl: boolean;
  rand: () => number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

function ridgedNoise(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    const signal = n * n * weight;
    weight = THREE.MathUtils.clamp(signal * 1.8, 0.2, 1);
    sum += signal * amp;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Generates high-detail sculpted Korean granite mountain ranges around the perimeter
 * with ridge erosion, stratified cliff vertex colors, and alpine foothill pine groves.
 */
export function buildPerimeterMountainRange(opts: MountainRangeOptions): THREE.Group {
  const {
    terrain,
    waterDirection,
    innerDist,
    outerDist,
    maxHeight,
    isNight,
    isSoftwareGl,
    rand,
    trackGeo,
    trackMat,
  } = opts;

  const group = new THREE.Group();

  const angularSegs = isSoftwareGl ? 96 : 156;
  const radialSegs = isSoftwareGl ? 10 : 16;
  const ringDepth = outerDist - innerDist;

  // Deterministic angle-offset seed per city
  const seedShiftX = (rand() - 0.5) * 40;
  const seedShiftZ = (rand() - 0.5) * 40;

  const evalCoastalMask = (x: number, z: number): number => {
    if (terrain === 'coastal') {
      if (waterDirection === 'south') {
        if (z > 24) return 0;
        if (z > -8) return THREE.MathUtils.clamp((24 - z) / 32, 0, 1);
      } else if (waterDirection === 'east') {
        if (x > 24) return 0;
        if (x > -8) return THREE.MathUtils.clamp((24 - x) / 32, 0, 1);
      } else if (waterDirection === 'west') {
        if (x < -24) return 0;
        if (x < 8) return THREE.MathUtils.clamp((x + 24) / 32, 0, 1);
      }
    } else if (terrain === 'island') {
      if (z > 14) return 0;
      if (z > -18) return THREE.MathUtils.clamp((14 - z) / 32, 0, 1);
    } else if (terrain === 'river') {
      // Lower valley gap where the Han/city river carves through the eastern & western hills
      const riverBand = Math.abs(z);
      if (riverBand < 16) return THREE.MathUtils.clamp(riverBand / 16, 0.08, 1);
    }
    return 1;
  };

  const evalHeight = (x: number, z: number, radialT: number): number => {
    const mask = evalCoastalMask(x, z);
    if (mask <= 0.02) return -1.2;

    // Smoothly rise from inner foothold -> main ridge crest around radialT ~ 0.52 -> taper gently at back
    const env =
      radialT < 0.54
        ? Math.pow(Math.sin((radialT / 0.54) * (Math.PI * 0.5)), 1.35)
        : Math.max(0.18, Math.cos(((radialT - 0.54) / 0.46) * (Math.PI * 0.44)));

    const nx = (x + seedShiftX) * 0.026;
    const nz = (z + seedShiftZ) * 0.026;
    const ridge = ridgedNoise(nx, nz, 4);
    const secondary = ridgedNoise(nx * 2.1 + 7.3, nz * 2.1 - 3.9, 3) * 0.35;
    const macroUndulate = 0.72 + fbm(nx * 0.42 - 11, nz * 0.42 + 5, 2) * 0.38;

    const h = (ridge * 0.85 + secondary) * macroUndulate * env * maxHeight * mask;
    return Math.max(-0.8, h - 0.45);
  };

  const vertCount = (angularSegs + 1) * (radialSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const treeCandidates: Array<{ x: number; y: number; z: number; scale: number }> = [];

  // First pass: positions
  for (let r = 0; r <= radialSegs; r++) {
    const rt = r / radialSegs;
    const baseDist = innerDist + rt * ringDepth;

    for (let a = 0; a <= angularSegs; a++) {
      const theta = (a / angularSegs) * Math.PI * 2;
      // Organic wavy foothill footprint so the range isn't a rigid circle
      const footprintWarp =
        fbm(Math.cos(theta) * 2.2 + seedShiftX * 0.05, Math.sin(theta) * 2.2 + seedShiftZ * 0.05, 2) *
        10.5 *
        (1 - rt * 0.4);
      const dist = baseDist + footprintWarp;
      const x = Math.cos(theta) * dist;
      const z = Math.sin(theta) * dist;
      const y = r === 0 ? -0.9 : evalHeight(x, z, rt);

      const idx = (r * (angularSegs + 1) + a) * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }
  }

  for (let r = 0; r < radialSegs; r++) {
    for (let a = 0; a < angularSegs; a++) {
      const i0 = r * (angularSegs + 1) + a;
      const i1 = i0 + 1;
      const i2 = i0 + (angularSegs + 1);
      const i3 = i2 + 1;
      indices.push(i0, i1, i2);
      indices.push(i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Second pass: slope + altitude + micro-variation vertex colors
  const normals = geo.attributes.normal;
  const cForestLow = new THREE.Color(isNight ? '#0e1d16' : '#24452f');
  const cForestMid = new THREE.Color(isNight ? '#162820' : '#31573b');
  const cGranite = new THREE.Color(isNight ? '#1e2734' : '#5e6670');
  const cPeak = new THREE.Color(isNight ? '#2c3748' : '#858e99');
  const cSnowMist = new THREE.Color(isNight ? '#3c4c63' : '#b7c2ce');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const ny = normals.getY(i); // 1 = flat, 0 = vertical cliff
    const cliffness = THREE.MathUtils.clamp(1 - ny, 0, 1);

    const elevT = THREE.MathUtils.clamp(y / Math.max(12, maxHeight * 0.85), 0, 1);
    const patch = valueNoise2D(x * 0.08 + 13, z * 0.08 - 7);

    // Blend forested lower slopes into exposed Korean granite cliff faces & weathered summits
    tmpCol.copy(cForestLow).lerp(cForestMid, patch);

    const rockBlend = THREE.MathUtils.clamp(
      (cliffness - 0.16) * 2.1 + Math.max(0, elevT - 0.42) * 1.4,
      0,
      1
    );
    tmpCol.lerp(cGranite, rockBlend);

    if (elevT > 0.56) {
      const peakT = THREE.MathUtils.clamp((elevT - 0.56) / 0.34, 0, 1);
      tmpCol.lerp(cPeak, peakT * 0.85);
    }
    if (elevT > 0.82 && cliffness < 0.48) {
      const mistT = THREE.MathUtils.clamp((elevT - 0.82) / 0.18, 0, 1);
      tmpCol.lerp(cSnowMist, mistT * 0.55);
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;

    // Collect pine tree spots on vegetated lower/mid slopes
    if (
      y > 1.1 &&
      y < maxHeight * 0.44 &&
      cliffness < 0.36 &&
      i % (isSoftwareGl ? 5 : 3) === 0 &&
      rand() > 0.42
    ) {
      treeCandidates.push({
        x: x + (rand() - 0.5) * 1.4,
        y: y - 0.15,
        z: z + (rand() - 0.5) * 1.4,
        scale: 0.78 + rand() * 0.65,
      });
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  trackGeo(geo);

  const mountainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: false,
    })
  );
  const rangeMesh = new THREE.Mesh(geo, mountainMat);
  rangeMesh.receiveShadow = true;
  rangeMesh.castShadow = false;
  group.add(rangeMesh);

  // Add scattered instanced alpine pine trees along lower slopes
  const maxTrees = isSoftwareGl ? 110 : 240;
  if (treeCandidates.length > 0) {
    const count = Math.min(maxTrees, treeCandidates.length);
    const step = Math.max(1, Math.floor(treeCandidates.length / count));

    const pineLowerGeo = trackGeo(new THREE.ConeGeometry(0.92, 2.1, 6));
    const pineUpperGeo = trackGeo(new THREE.ConeGeometry(0.66, 1.85, 6));
    const pineMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
      })
    );

    const lowerMesh = new THREE.InstancedMesh(pineLowerGeo, pineMat, count);
    const upperMesh = new THREE.InstancedMesh(pineUpperGeo, pineMat, count);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const tc = treeCandidates[(i * step) % treeCandidates.length];
      dummy.position.set(tc.x, tc.y + 1.05 * tc.scale, tc.z);
      dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      dummy.scale.setScalar(tc.scale);
      dummy.updateMatrix();
      lowerMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tc.x, tc.y + 2.05 * tc.scale, tc.z);
      dummy.scale.setScalar(tc.scale);
      dummy.updateMatrix();
      upperMesh.setMatrixAt(i, dummy.matrix);

      const shade = isNight ? 0.42 + rand() * 0.16 : 0.78 + rand() * 0.25;
      col.setRGB(0.11 * shade, (0.28 + rand() * 0.1) * shade, 0.15 * shade);
      lowerMesh.setColorAt(i, col);
      upperMesh.setColorAt(i, col.clone().multiplyScalar(1.08));
    }
    lowerMesh.instanceMatrix.needsUpdate = true;
    upperMesh.instanceMatrix.needsUpdate = true;
    if (lowerMesh.instanceColor) lowerMesh.instanceColor.needsUpdate = true;
    if (upperMesh.instanceColor) upperMesh.instanceColor.needsUpdate = true;
    lowerMesh.computeBoundingSphere();
    upperMesh.computeBoundingSphere();
    group.add(lowerMesh, upperMesh);
  }

  return group;
}
