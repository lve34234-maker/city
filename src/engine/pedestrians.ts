import * as THREE from 'three';
import { PedestrianAgent } from './types';

export interface PedestrianCrowdSystem {
  group: THREE.Group;
  agents: PedestrianAgent[];
  update: (dt: number, isRiverCity: boolean) => void;
  flingNear: (center: THREE.Vector3, radius: number, impulse: number) => void;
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

/**
 * High-performance 7-layer InstancedMesh sidewalk pedestrian crowd.
 * Total 7 draw calls for 120+ animated walking people with varied skin, hair, jacket, and pants colors.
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
  // Scaled per pedestrian by agent.scale (~0.58 - 0.68) so people match cars & streetlamps!

  // 1. Torso (tapered jacket silhouette, base at y=0.41 up to 0.78)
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

  // 2. Head (oval, center at y=0)
  const headGeo = trackGeo(new THREE.SphereGeometry(0.095, 10, 8));
  headGeo.scale(0.92, 1.08, 0.96);

  // 3. Hair / Cap dome sitting on upper-back head
  const hairGeo = trackGeo(
    new THREE.SphereGeometry(0.102, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  hairGeo.scale(0.95, 1.02, 1.0);

  // 4. Arm pivoted at shoulder top (y=0 downwards to -0.32)
  const armGeo = trackGeo(new THREE.CapsuleGeometry(0.036, 0.24, 4, 6));
  armGeo.translate(0, -0.15, 0);

  // 5. Leg pivoted at hip (y=0 downwards to -0.43, with slight forward shoe foot at +Z)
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

  const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, count);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  const hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, count);
  const armLMesh = new THREE.InstancedMesh(armGeo, armMat, count);
  const armRMesh = new THREE.InstancedMesh(armGeo, armMat, count);
  const legLMesh = new THREE.InstancedMesh(legGeo, legMat, count);
  const legRMesh = new THREE.InstancedMesh(legGeo, legMat, count);

  const allParts = [torsoMesh, headMesh, hairMesh, armLMesh, armRMesh, legLMesh, legRMesh];
  allParts.forEach((m) => {
    m.frustumCulled = false;
  });
  torsoMesh.castShadow = !isSoftwareGl;
  headMesh.castShadow = !isSoftwareGl;

  const tmpColor = new THREE.Color();
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    tmpColor.setHex(a.topColor);
    torsoMesh.setColorAt(i, tmpColor);
    armLMesh.setColorAt(i, tmpColor);
    armRMesh.setColorAt(i, tmpColor);

    tmpColor.setHex(a.skinColor);
    headMesh.setColorAt(i, tmpColor);

    tmpColor.setHex(a.hairColor);
    hairMesh.setColorAt(i, tmpColor);

    tmpColor.setHex(a.pantsColor);
    legLMesh.setColorAt(i, tmpColor);
    legRMesh.setColorAt(i, tmpColor);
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

  const writeInstances = (elapsedWalkTime: number) => {
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.active) {
        _dummyMat.makeScale(0, 0, 0);
        allParts.forEach((m) => m.setMatrixAt(i, _dummyMat));
        continue;
      }

      const sc = a.scale;
      const walkCycle = a.flung ? 0 : elapsedWalkTime * a.speed * 6.5 + a.phase;
      const swing = a.flung ? 0.5 : Math.sin(walkCycle) * 0.56;
      const bob = a.flung ? 0 : Math.abs(Math.sin(walkCycle)) * 0.032 * sc;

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

      writePart(torsoMesh, 0, 0.41, 0);
      writePart(headMesh, 0, 0.89, 0.01);
      writePart(hairMesh, 0, 0.915, -0.01, -0.18, 0);
      writePart(armLMesh, 0.165, 0.74, 0, -swing * 0.85, -0.08);
      writePart(armRMesh, -0.165, 0.74, 0, swing * 0.85, 0.08);
      writePart(legLMesh, 0.062, 0.43, 0, swing, 0);
      writePart(legRMesh, -0.062, 0.43, 0, -swing, 0);
    }

    allParts.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });
  };

  // Place immediately on frame 0
  writeInstances(0);

  let walkClock = 0;

  const update = (dt: number, isRiverCity: boolean) => {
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

          // Walk smoothly over Han/Expo bridge sidewalks or turn around before river bank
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

  return { group, agents, update, flingNear };
}
