import * as THREE from 'three';
import { PedestrianAgent } from './types';

export interface PedestrianHitResult {
  hit: boolean;
  hitPos?: THREE.Vector3;
  wasZombie?: boolean;
}

export interface PedestrianCrowdSystem {
  group: THREE.Group;
  agents: PedestrianAgent[];
  update: (
    dt: number,
    isRiverCity: boolean,
    playerPos?: THREE.Vector3 | null,
    onInfectPos?: (pos: THREE.Vector3) => void
  ) => void;
  flingNear: (center: THREE.Vector3, radius: number, impulse: number) => void;
  infectNear: (center: THREE.Vector3, radius: number, onInfectPos?: (pos: THREE.Vector3) => void) => number;
  hitInRayOrCone: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    minDot: number,
    damage: number,
    impulse: number
  ) => PedestrianHitResult;
  hitByRay: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    damage: number,
    impulse: number,
    radiusScale?: number
  ) => PedestrianHitResult;
  raycast: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    radiusScale?: number
  ) => number | null;
  getZombieCount: () => number;
}

const _dummyPos = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _dummyEuler = new THREE.Euler();
const _dummyMat = new THREE.Matrix4();
const _partOffset = new THREE.Vector3();
const _partQuat = new THREE.Quaternion();
const _partEuler = new THREE.Euler();
const _baseQuat = new THREE.Quaternion();
const _tmpColor = new THREE.Color();
const _toCand = new THREE.Vector3();

const ZOMBIE_SKIN_TONES = [0x65a30d, 0x4ade80, 0x59b848, 0x84cc16];
const ZOMBIE_TOP_TONES = [0x365314, 0x3f6212, 0x374151, 0x4d5e3a];
const ZOMBIE_PANTS_TONES = [0x1e293b, 0x171717, 0x27272a];
const ZOMBIE_HAIR_TONES = [0x14532d, 0x1c1917, 0x052e16];

/**
 * High-performance 7-layer InstancedMesh sidewalk pedestrian + zombie crowd.
 * Total 7 draw calls for 120+ animated walking people and shambling zombies.
 */
export function createPedestrianCrowd(
  agents: PedestrianAgent[],
  isSoftwareGl: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): PedestrianCrowdSystem {
  const group = new THREE.Group();
  group.name = 'pedestrians';

  const count = Math.max(1, agents.length);

  // Unit human height = 1.0 (foot sole at y = 0.0, top of head at y = 1.0)
  // 1. Torso
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.115, 0.02),
    new THREE.Vector2(0.11, 0.16),
    new THREE.Vector2(0.145, 0.34),
    new THREE.Vector2(0.11, 0.38),
    new THREE.Vector2(0.0, 0.39),
  ];
  const torsoGeo = trackGeo(new THREE.LatheGeometry(torsoProfile, 10));
  torsoGeo.scale(1.05, 1.0, 0.68);

  // 2. Head
  const headGeo = trackGeo(new THREE.SphereGeometry(0.095, 10, 8));
  headGeo.scale(0.92, 1.08, 0.96);

  // 3. Hair / Cap dome
  const hairGeo = trackGeo(
    new THREE.SphereGeometry(0.102, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  hairGeo.scale(0.95, 1.02, 1.0);

  // 4. Arm pivoted at shoulder top
  const armGeo = trackGeo(new THREE.CapsuleGeometry(0.036, 0.24, 4, 6));
  armGeo.translate(0, -0.15, 0);

  // 5. Leg pivoted at hip
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.038, 0.42, 7));
  legGeo.translate(0, -0.21, 0);

  const makeMat = (roughness: number) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness,
        metalness: 0.04,
      })
    );

  const torsoMat = makeMat(0.76);
  const headMat = makeMat(0.68);
  const hairMat = makeMat(0.84);
  const armMat = makeMat(0.76);
  const legMat = makeMat(0.84);

  // 6. Eyes / Face visor strip (gives clear front-facing readability in 1st-person GTA view)
  const eyeGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.026, 0.036));
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.15,
    })
  );

  const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, count);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  const hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, count);
  const eyeMesh = new THREE.InstancedMesh(eyeGeo, eyeMat, count);
  const armLMesh = new THREE.InstancedMesh(armGeo, armMat, count);
  const armRMesh = new THREE.InstancedMesh(armGeo, armMat, count);
  const legLMesh = new THREE.InstancedMesh(legGeo, legMat, count);
  const legRMesh = new THREE.InstancedMesh(legGeo, legMat, count);

  const allParts = [torsoMesh, headMesh, hairMesh, eyeMesh, armLMesh, armRMesh, legLMesh, legRMesh];
  allParts.forEach((m) => {
    m.frustumCulled = false;
  });
  torsoMesh.castShadow = !isSoftwareGl;
  headMesh.castShadow = !isSoftwareGl;

  const applyAgentColors = (i: number, a: PedestrianAgent) => {
    _tmpColor.setHex(a.topColor);
    torsoMesh.setColorAt(i, _tmpColor);
    armLMesh.setColorAt(i, _tmpColor);
    armRMesh.setColorAt(i, _tmpColor);

    _tmpColor.setHex(a.skinColor);
    headMesh.setColorAt(i, _tmpColor);

    _tmpColor.setHex(a.hairColor);
    hairMesh.setColorAt(i, _tmpColor);

    _tmpColor.setHex(a.zombie ? 0xbef264 : 0x1e293b);
    eyeMesh.setColorAt(i, _tmpColor);

    _tmpColor.setHex(a.pantsColor);
    legLMesh.setColorAt(i, _tmpColor);
    legRMesh.setColorAt(i, _tmpColor);
  };

  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    a.hp = a.hp ?? 100;
    applyAgentColors(i, a);
  }
  allParts.forEach((m) => {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    group.add(m);
  });

  if (agents.length === 0) {
    allParts.forEach((m) => {
      m.visible = false;
    });
  }

  let zombieCount = agents.filter((a) => a.zombie).length;
  let colorsDirty = false;

  const convertToZombie = (idx: number, a: PedestrianAgent, onInfectPos?: (pos: THREE.Vector3) => void): boolean => {
    if (a.zombie) return false;
    a.zombie = true;
    a.hp = 130;
    a.biteCooldown = 0.6;
    a.wanderAngle = a.yaw;
    a.skinColor = ZOMBIE_SKIN_TONES[idx % ZOMBIE_SKIN_TONES.length];
    a.topColor = ZOMBIE_TOP_TONES[idx % ZOMBIE_TOP_TONES.length];
    a.pantsColor = ZOMBIE_PANTS_TONES[idx % ZOMBIE_PANTS_TONES.length];
    a.hairColor = ZOMBIE_HAIR_TONES[idx % ZOMBIE_HAIR_TONES.length];
    a.speed = Math.max(1.25, a.speed * 1.18);
    applyAgentColors(idx, a);
    colorsDirty = true;
    zombieCount++;
    onInfectPos?.(a.pos);
    return true;
  };

  const writeInstances = (elapsedWalkTime: number) => {
    if (colorsDirty) {
      allParts.forEach((m) => {
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });
      colorsDirty = false;
    }

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active) {
        _dummyMat.makeScale(0, 0, 0);
        allParts.forEach((m) => m.setMatrixAt(i, _dummyMat));
        continue;
      }

      const sc = a.scale;
      const isZombie = !!a.zombie;
      const walkCycle = a.flung ? 0 : elapsedWalkTime * a.speed * (isZombie ? 7.2 : 6.5) + a.phase;
      const swing = a.flung
        ? 0.5
        : isZombie
          ? Math.sin(walkCycle) * 0.44 + Math.sin(elapsedWalkTime * 2.4 + a.phase) * 0.1
          : Math.sin(walkCycle) * 0.56;
      const bob = a.flung ? 0 : Math.abs(Math.sin(walkCycle)) * (isZombie ? 0.044 : 0.032) * sc;

      if (a.flung) {
        _baseQuat.setFromEuler(a.rotEuler);
      } else {
        _dummyEuler.set(0, a.yaw, 0);
        _baseQuat.setFromEuler(_dummyEuler);
      }

      _dummyScale.setScalar(sc);

      const writePart = (
        mesh: THREE.InstancedMesh,
        lx: number,
        ly: number,
        lz: number,
        rx = 0,
        rz = 0
      ) => {
        _partOffset.set(lx * sc, ly * sc + bob, lz * sc).applyQuaternion(_baseQuat);
        _dummyPos.copy(a.pos).add(_partOffset);
        if (rx !== 0 || rz !== 0) {
          _partEuler.set(rx, 0, rz);
          _partQuat.setFromEuler(_partEuler);
          _dummyQuat.copy(_baseQuat).multiply(_partQuat);
        } else {
          _dummyQuat.copy(_baseQuat);
        }
        _dummyMat.compose(_dummyPos, _dummyQuat, _dummyScale);
        mesh.setMatrixAt(i, _dummyMat);
      };

      if (isZombie) {
        const hunch = 0.24 + Math.sin(walkCycle * 0.5) * 0.05;
        const headTilt = Math.sin(a.phase * 3) >= 0 ? 0.22 : -0.22;
        const reach = -Math.PI * 0.44;
        writePart(torsoMesh, 0, 0.4, 0.03, hunch, headTilt * 0.22);
        writePart(headMesh, 0, 0.85, 0.1, hunch * 0.7, headTilt);
        writePart(hairMesh, 0, 0.875, 0.08, -0.18 + hunch * 0.7, headTilt);
        writePart(eyeMesh, 0, 0.86, 0.182, hunch * 0.7, headTilt);
        writePart(armLMesh, 0.165, 0.71, 0.09, reach + Math.sin(walkCycle) * 0.14, -0.06);
        writePart(armRMesh, -0.165, 0.71, 0.09, reach - Math.sin(walkCycle) * 0.14, 0.06);
        writePart(legLMesh, 0.062, 0.43, 0, swing, 0.04);
        writePart(legRMesh, -0.062, 0.43, 0, -swing, -0.04);
      } else {
        writePart(torsoMesh, 0, 0.41, 0);
        writePart(headMesh, 0, 0.89, 0.01);
        writePart(hairMesh, 0, 0.915, -0.01, -0.18, 0);
        writePart(eyeMesh, 0, 0.898, 0.095);
        writePart(armLMesh, 0.165, 0.74, 0, -swing * 0.85, -0.08);
        writePart(armRMesh, -0.165, 0.74, 0, swing * 0.85, 0.08);
        writePart(legLMesh, 0.062, 0.43, 0, swing, 0);
        writePart(legRMesh, -0.062, 0.43, 0, -swing, 0);
      }
    }

    allParts.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });
  };

  // Place immediately on frame 0
  writeInstances(0);

  let walkClock = 0;

  const update = (
    dt: number,
    isRiverCity: boolean,
    playerPos?: THREE.Vector3 | null,
    onInfectPos?: (pos: THREE.Vector3) => void
  ) => {
    if (agents.length === 0) return;
    walkClock += dt;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active) continue;

      if (a.flung) {
        a.respawnTimer -= dt;
        a.vel.y -= 26 * dt;
        a.pos.addScaledVector(a.vel, dt);
        a.rotEuler.x += a.rotVel.x * dt;
        a.rotEuler.y += a.rotVel.y * dt;
        a.rotEuler.z += a.rotVel.z * dt;
        if (a.pos.y < a.baseY) {
          a.pos.y = a.baseY;
          a.vel.y *= -0.25;
          a.vel.x *= 0.65;
          a.vel.z *= 0.65;
          a.rotVel.multiplyScalar(0.5);
        }
        if (a.respawnTimer <= 0) {
          a.flung = false;
          a.hp = a.zombie ? 130 : 100;
          a.vel.set(0, 0, 0);
          a.rotVel.set(0, 0, 0);
          a.rotEuler.set(0, a.yaw, 0);
          a.pos.y = a.baseY;
          if (!a.roadPath) {
            const coord = (Math.random() - 0.5) * 96;
            if (a.axis === 'x') {
              a.pos.set(coord, a.baseY, a.roadCenter + a.sidewalkOffset);
            } else {
              a.pos.set(a.roadCenter + a.sidewalkOffset, a.baseY, coord);
            }
          } else if (a.roadPath.length >= 2) {
            const idx = Math.min(a.roadPath.length - 2, a.roadSegIdx ?? 0);
            const [x1, z1] = a.roadPath[idx];
            const [x2, z2] = a.roadPath[idx + 1];
            const dx = x2 - x1;
            const dz = z2 - z1;
            const len = Math.max(0.05, Math.hypot(dx, dz));
            const nx = (-dz / len) * a.sidewalkOffset;
            const nz = (dx / len) * a.sidewalkOffset;
            a.pos.set((x1 + x2) * 0.5 + nx, a.baseY, (z1 + z2) * 0.5 + nz);
          }
        }
        continue;
      }

      // Zombie shambling & contagious chasing AI
      if (a.zombie) {
        a.biteCooldown = Math.max(0, (a.biteCooldown ?? 0) - dt);
        let targetX: number | null = null;
        let targetZ: number | null = null;
        let bestDistSq = 12 * 12;
        let targetHumanIdx = -1;

        for (let j = 0; j < agents.length; j++) {
          if (i === j) continue;
          const other = agents[j];
          if (!other.active || other.flung || other.zombie) continue;
          const dx = other.pos.x - a.pos.x;
          const dz = other.pos.z - a.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            targetX = other.pos.x;
            targetZ = other.pos.z;
            targetHumanIdx = j;
          }
        }

        if (targetX === null && playerPos) {
          const dxP = playerPos.x - a.pos.x;
          const dzP = playerPos.z - a.pos.z;
          const dSqP = dxP * dxP + dzP * dzP;
          if (dSqP < 15 * 15) {
            targetX = playerPos.x;
            targetZ = playerPos.z;
          }
        }

        if (targetX !== null && targetZ !== null) {
          const dx = targetX - a.pos.x;
          const dz = targetZ - a.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.2) {
            const nx = dx / dist;
            const nz = dz / dist;
            a.pos.x += nx * a.speed * 1.15 * dt;
            a.pos.z += nz * a.speed * 1.15 * dt;
            a.yaw = Math.atan2(nx, nz);
          }
          if (targetHumanIdx !== -1 && dist < 0.85 && (a.biteCooldown ?? 0) <= 0) {
            a.biteCooldown = 1.1;
            convertToZombie(targetHumanIdx, agents[targetHumanIdx], onInfectPos);
          }
        } else {
          a.wanderAngle = (a.wanderAngle ?? a.yaw) + (Math.random() - 0.5) * 1.8 * dt;
          a.pos.x += Math.sin(a.wanderAngle) * a.speed * 0.72 * dt;
          a.pos.z += Math.cos(a.wanderAngle) * a.speed * 0.72 * dt;
          if (Math.abs(a.pos.x) > 54) {
            a.pos.x = THREE.MathUtils.clamp(a.pos.x, -54, 54);
            a.wanderAngle += Math.PI * 0.8;
          }
          if (Math.abs(a.pos.z) > 54) {
            a.pos.z = THREE.MathUtils.clamp(a.pos.z, -54, 54);
            a.wanderAngle += Math.PI * 0.8;
          }
          a.yaw = a.wanderAngle;
        }
        a.pos.y = a.baseY;
        continue;
      }

      if (a.roadPath && a.roadPath.length >= 2) {
        let segIdx = a.roadSegIdx ?? 0;
        let dir = a.roadDir ?? 1;
        let prog = a.roadProgress ?? 0;
        const p1 = a.roadPath[segIdx];
        const p2 = a.roadPath[segIdx + 1];
        const dx = p2[0] - p1[0];
        const dz = p2[1] - p1[1];
        const len = Math.max(0.2, Math.hypot(dx, dz));
        prog += (dir * a.speed * dt) / len;

        if (prog > 1) {
          if (segIdx + 1 < a.roadPath.length - 1) {
            segIdx += 1;
            prog = 0;
          } else {
            dir = -1;
            prog = 1;
          }
        } else if (prog < 0) {
          if (segIdx > 0) {
            segIdx -= 1;
            prog = 1;
          } else {
            dir = 1;
            prog = 0;
          }
        }

        a.roadSegIdx = segIdx;
        a.roadDir = dir;
        a.roadProgress = prog;

        const cur1 = a.roadPath[segIdx];
        const cur2 = a.roadPath[segIdx + 1];
        const cdx = cur2[0] - cur1[0];
        const cdz = cur2[1] - cur1[1];
        const clen = Math.max(0.05, Math.hypot(cdx, cdz));
        const nx = (-cdz / clen) * a.sidewalkOffset;
        const nz = (cdx / clen) * a.sidewalkOffset;

        a.pos.set(cur1[0] + cdx * prog + nx, a.baseY, cur1[1] + cdz * prog + nz);
        a.yaw = Math.atan2(cdx * dir, cdz * dir);
      } else {
        if (a.axis === 'x') {
          a.pos.x += a.dir * a.speed * dt;
          if (a.pos.x > 56) {
            a.pos.x = 56;
            a.dir = -1;
          } else if (a.pos.x < -56) {
            a.pos.x = -56;
            a.dir = 1;
          }
          a.pos.y = a.baseY;
          a.yaw = a.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          a.pos.z += a.dir * a.speed * dt;
          if (a.pos.z > 56) {
            a.pos.z = 56;
            a.dir = -1;
          } else if (a.pos.z < -56) {
            a.pos.z = -56;
            a.dir = 1;
          }

          if (isRiverCity && Math.abs(a.pos.z) < 28) {
            if (a.roadCenter === 0) {
              const distFromBank = Math.max(0, 27 - Math.abs(a.pos.z));
              a.pos.y = Math.min(3.75, a.baseY + (distFromBank / 9) * 3.68);
            } else if (Math.abs(a.pos.z) < 9.2) {
              a.dir = a.pos.z >= 0 ? 1 : -1;
              a.pos.z = a.dir > 0 ? 9.3 : -9.3;
              a.pos.y = a.baseY;
            }
          } else {
            a.pos.y = a.baseY;
          }
          a.yaw = a.dir === 1 ? 0 : Math.PI;
        }
      }
    }

    writeInstances(walkClock);
  };

  const flingNear = (center: THREE.Vector3, radius: number, impulse: number) => {
    const rSq = radius * radius;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active) continue;
      const dx = a.pos.x - center.x;
      const dy = a.pos.y - center.y;
      const dz = a.pos.z - center.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < rSq) {
        const dist = Math.max(0.4, Math.sqrt(dSq));
        const str = (1 - dist / radius) * impulse * 0.85;
        a.flung = true;
        a.respawnTimer = 3.8 + Math.random() * 2.5;
        a.vel.set((dx / dist) * str * 0.75, Math.max(6.5, str * 0.82), (dz / dist) * str * 0.75);
        a.rotVel.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
      }
    }
  };

  const infectNear = (
    center: THREE.Vector3,
    radius: number,
    onInfectPos?: (pos: THREE.Vector3) => void
  ): number => {
    const rSq = radius * radius;
    let newlyInfected = 0;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active || a.zombie) continue;
      const dx = a.pos.x - center.x;
      const dz = a.pos.z - center.z;
      if (dx * dx + dz * dz <= rSq) {
        if (convertToZombie(i, a, onInfectPos)) {
          newlyInfected++;
        }
      }
    }
    return newlyInfected;
  };

  const hitInRayOrCone = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    minDot: number,
    damage: number,
    impulse: number
  ): PedestrianHitResult => {
    let bestIdx = -1;
    let bestDist = maxRange;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active || a.flung) continue;
      const bodyCenterY = a.pos.y + 0.55 * a.scale;
      _toCand.set(a.pos.x - origin.x, bodyCenterY - origin.y, a.pos.z - origin.z);
      const dist = _toCand.length();
      if (dist > bestDist || dist < 0.05) continue;
      const dot = _toCand.dot(dir) / dist;
      if (dot >= minDot) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) return { hit: false };
    const target = agents[bestIdx];
    const hitPos = target.pos.clone();
    hitPos.y += 0.55 * target.scale;
    target.hp = (target.hp ?? 100) - damage;
    target.flung = true;
    target.respawnTimer = 4.2;
    target.vel.set(
      dir.x * impulse + (Math.random() - 0.5) * 1.6,
      Math.max(4.5, impulse * 0.55),
      dir.z * impulse + (Math.random() - 0.5) * 1.6
    );
    target.rotVel.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    return { hit: true, hitPos, wasZombie: !!target.zombie };
  };

  const findRayCapsuleHit = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    radiusScale = 1.0
  ): { idx: number; dist: number; hitPos: THREE.Vector3 } | null => {
    let bestIdx = -1;
    let bestDist = maxRange;
    const hitPos = new THREE.Vector3();

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active || a.flung) continue;

      const sc = a.scale;
      const yMin = a.pos.y + 0.08 * sc;
      const h = 0.88 * sc;
      const hitRadius = 0.23 * sc * radiusScale;

      const wx = origin.x - a.pos.x;
      const wy = origin.y - yMin;
      const wz = origin.z - a.pos.z;

      const b = dir.y * h;
      const c = h * h;
      const d = dir.x * wx + dir.y * wy + dir.z * wz;
      const e = h * wy;
      const denom = c - b * b;

      let s: number;
      if (denom < 1e-6) {
        s = wy >= h * 0.5 ? 1 : 0;
      } else {
        s = (e - b * d) / denom;
        if (s < 0) s = 0;
        else if (s > 1) s = 1;
      }

      let t = s * b - d;
      if (t < 0.08) {
        t = 0.08;
        s = THREE.MathUtils.clamp((e + b * t) / c, 0, 1);
      }
      if (t >= bestDist) continue;

      const rx = wx + t * dir.x;
      const ry = wy + t * dir.y - s * h;
      const rz = wz + t * dir.z;
      const distSq = rx * rx + ry * ry + rz * rz;
      if (distSq <= hitRadius * hitRadius) {
        bestDist = t;
        bestIdx = i;
        hitPos.set(origin.x + t * dir.x, origin.y + t * dir.y, origin.z + t * dir.z);
      }
    }

    if (bestIdx === -1) return null;
    return { idx: bestIdx, dist: bestDist, hitPos };
  };

  const raycast = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    radiusScale = 1.0
  ): number | null => {
    const res = findRayCapsuleHit(origin, dir, maxRange, radiusScale);
    return res ? res.dist : null;
  };

  const hitByRay = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    damage: number,
    impulse: number,
    radiusScale = 1.0
  ): PedestrianHitResult => {
    const res = findRayCapsuleHit(origin, dir, maxRange, radiusScale);
    if (!res) return { hit: false };
    const target = agents[res.idx];
    target.hp = (target.hp ?? 100) - damage;
    target.flung = true;
    target.respawnTimer = 4.2;
    target.vel.set(
      dir.x * impulse + (Math.random() - 0.5) * 1.4,
      Math.max(4.5, impulse * 0.55),
      dir.z * impulse + (Math.random() - 0.5) * 1.4
    );
    target.rotVel.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    return { hit: true, hitPos: res.hitPos, wasZombie: !!target.zombie };
  };

  const getZombieCount = () => zombieCount;

  return {
    group,
    agents,
    update,
    flingNear,
    infectNear,
    hitInRayOrCone,
    hitByRay,
    raycast,
    getZombieCount,
  };
}
