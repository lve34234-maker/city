import * as THREE from 'three';
import { EternatusForm } from '../../types/city';
import { CreatureVfxContext } from './godzilla';

export type EternatusAnimState = 'hover' | 'special';

export interface EternatusRig {
  id: 'eternatus';
  root: THREE.Group;
  form: EternatusForm;
  state: EternatusAnimState;
  setForm: (form: EternatusForm) => void;
  triggerAction: () => void;
  update: (dt: number, elapsed: number, ctx: CreatureVfxContext) => void;
  dispose: () => void;
}

const _eOrigin = new THREE.Vector3();
const _eTarget = new THREE.Vector3();
const _eTmp = new THREE.Vector3();
const _eUp = new THREE.Vector3(0, 1, 0);
const _eNegBinorm = new THREE.Vector3();
const _eDummy = new THREE.Object3D();

interface CurveFrame {
  pt: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
}

/** Computes twist-free Parallel-Transport frames along any 3D CatmullRomCurve3 */
function computeCurveFrames(
  curve: THREE.CatmullRomCurve3,
  steps: number,
  initialUp = new THREE.Vector3(0, 1, 0)
): CurveFrame[] {
  const frames: CurveFrame[] = [];
  const t0 = curve.getTangent(0).normalize();
  let n = initialUp.clone().addScaledVector(t0, -initialUp.dot(t0));
  if (n.lengthSq() < 0.0001) {
    n = new THREE.Vector3(1, 0, 0).addScaledVector(t0, -t0.x);
  }
  n.normalize();
  const q = new THREE.Quaternion();

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const pt = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    if (i > 0) {
      q.setFromUnitVectors(frames[i - 1].tangent, tangent);
      n = frames[i - 1].normal.clone().applyQuaternion(q).normalize();
      n.addScaledVector(tangent, -n.dot(tangent)).normalize();
    }
    const binormal = new THREE.Vector3().crossVectors(tangent, n).normalize();
    frames.push({ pt, tangent, normal: n, binormal });
  }
  return frames;
}

/**
 * Builds a sleek, continuous faceted hexagonal/diamond crystal ribbon along a 3D curve
 * with custom X (binormal) and Y (normal) radius tapering and capped ends.
 */
function createTaperedCurveGeo(
  frames: CurveFrame[],
  rxFn: (u: number) => number,
  ryFn: (u: number) => number,
  sides = 6
): THREE.BufferGeometry {
  const ringCount = frames.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < ringCount; i++) {
    const u = i / (ringCount - 1);
    const f = frames[i];
    const rx = Math.max(0.008, rxFn(u));
    const ry = Math.max(0.008, ryFn(u));

    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + Math.PI * 0.5;
      const cx = Math.cos(a) * rx;
      const cy = Math.sin(a) * ry;
      positions.push(
        f.pt.x + f.binormal.x * cx + f.normal.x * cy,
        f.pt.y + f.binormal.y * cx + f.normal.y * cy,
        f.pt.z + f.binormal.z * cx + f.normal.z * cy
      );
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const r0 = i * sides;
    const r1 = (i + 1) * sides;
    for (let s = 0; s < sides; s++) {
      const ns = (s + 1) % sides;
      indices.push(r0 + s, r1 + s, r1 + ns);
      indices.push(r0 + s, r1 + ns, r0 + ns);
    }
  }

  // Cap start and end
  const startCenterIdx = positions.length / 3;
  const f0 = frames[0];
  positions.push(f0.pt.x, f0.pt.y, f0.pt.z);
  for (let s = 0; s < sides; s++) {
    indices.push(startCenterIdx, (s + 1) % sides, s);
  }

  const endCenterIdx = positions.length / 3;
  const fLast = frames[ringCount - 1];
  const lastRing = (ringCount - 1) * sides;
  positions.push(fLast.pt.x, fLast.pt.y, fLast.pt.z);
  for (let s = 0; s < sides; s++) {
    indices.push(endCenterIdx, lastRing + s, lastRing + ((s + 1) % sides));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const nonIndexed = geo.toNonIndexed();
  geo.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

/** Sleek faceted razor crystal spike */
function createCrystalSpikeGeo(baseW: number, height: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-baseW * 0.5, 0);
  s.lineTo(-baseW * 0.22, height * 0.38);
  s.lineTo(0, height);
  s.lineTo(baseW * 0.22, height * 0.38);
  s.lineTo(baseW * 0.5, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.32,
    bevelSize: baseW * 0.08,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  // Taper thickness toward the sharp tip
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const h = THREE.MathUtils.clamp(pos.getY(i) / height, 0, 1);
    pos.setZ(i, pos.getZ(i) * (1 - h * 0.82));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Dorsal sawtooth fin blade oriented cleanly along +Z (forward) and +Y (up) */
function createDorsalSawtoothGeo(len: number, height: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(len * 0.25, height);
  s.lineTo(len * 0.92, height * 0.32);
  s.lineTo(len, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.28,
    bevelSize: height * 0.05,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness * 0.5);
  // Rotate so shape +X aligns to +Z (tangent forward), shape +Y stays +Y (normal up)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Crescent outer fin blade used in Eternamax's swirling spiral halo */
function createCrescentFinGeo(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(length * 0.45, width * 1.1, length, width * 0.48);
  s.lineTo(length * 0.72, -width * 0.14);
  s.quadraticCurveTo(length * 0.35, width * 0.28, 0, -width * 0.2);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.32,
    bevelSize: width * 0.08,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** Diamond / pentagonal beveled armor plate for Eternamax's palm star core */
function createDiamondPlateGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, h * 0.58);
  s.lineTo(w * 0.52, 0.08 * h);
  s.lineTo(w * 0.24, -h * 0.52);
  s.lineTo(-w * 0.24, -h * 0.52);
  s.lineTo(-w * 0.52, 0.08 * h);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: d * 0.36,
    bevelSize: w * 0.07,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -d * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** 5-pointed blazing Dynamax star emblem for Eternamax palm core */
function createFivePointStarGeo(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI * 0.5;
    const r = i % 2 === 0 ? outerR : innerR;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.3,
    bevelSize: outerR * 0.04,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** Sleek Wedge/Hull Translucent Ruby Prism for Normal Eternatus Ribcage (Ref 1 & 2) */
function createChestCrystalHullGeo(): THREE.BufferGeometry {
  // Pentagonal/hexagonal shield cross-section tilted into a tapered prow
  const s = new THREE.Shape();
  s.moveTo(0, -1.25);
  s.lineTo(1.26, -0.45);
  s.lineTo(1.38, 0.65);
  s.lineTo(0.58, 1.12);
  s.lineTo(-0.58, 1.12);
  s.lineTo(-1.38, 0.65);
  s.lineTo(-1.26, -0.45);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 3.1,
    bevelEnabled: true,
    bevelThickness: 0.32,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -1.55);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    // Wide open front (+Z), narrow tapered stern (-Z)
    const t = THREE.MathUtils.clamp((1.55 - z) / 3.1, 0, 1);
    const taper = 1 - t * 0.34;
    pos.setX(i, pos.getX(i) * taper);
    pos.setY(i, pos.getY(i) * (1 - t * 0.24) + t * 0.16);
  }
  pos.needsUpdate = true;
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

/** Cupped jagged crimson visor crown + matching solid cobalt helmet backing */
function createVisorCrownFanGeo(scaleXY: number, thickness: number, zOffset: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.42 * scaleXY);
  s.lineTo(-1.15 * scaleXY, 0.25 * scaleXY);
  s.lineTo(-2.35 * scaleXY, 1.55 * scaleXY);
  s.lineTo(-1.42 * scaleXY, 1.32 * scaleXY);
  s.lineTo(-1.28 * scaleXY, 2.38 * scaleXY);
  s.lineTo(-0.52 * scaleXY, 1.62 * scaleXY);
  s.lineTo(0, 2.65 * scaleXY);
  s.lineTo(0.52 * scaleXY, 1.62 * scaleXY);
  s.lineTo(1.28 * scaleXY, 2.38 * scaleXY);
  s.lineTo(1.42 * scaleXY, 1.32 * scaleXY);
  s.lineTo(2.35 * scaleXY, 1.55 * scaleXY);
  s.lineTo(1.15 * scaleXY, 0.25 * scaleXY);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.32,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness * 0.5 + zOffset);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, pos.getZ(i) + x * x * 0.16 - y * 0.08);
  }
  pos.needsUpdate = true;
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

export function createEternatusRig(isSoftwareGl: boolean): EternatusRig {
  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];

  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };

  // --- Rich Royal-Cobalt Crystal Exoskeleton + Translucent Ruby-Magenta Core ---
  const shellMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0x2244a8,
      emissive: 0x0d1b4d,
      emissiveIntensity: 0.34,
      roughness: 0.26,
      metalness: 0.36,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      flatShading: true,
    })
  );
  const darkEdgeMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0x162b72,
      emissive: 0x09133a,
      emissiveIntensity: 0.26,
      roughness: 0.32,
      metalness: 0.44,
      clearcoat: 0.72,
      flatShading: true,
    })
  );
  const coreEnergyMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xff5a8a,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.3,
      roughness: 0.2,
      metalness: 0.06,
    })
  );
  const crystalShellMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xff4769,
      emissive: 0xe11d48,
      emissiveIntensity: 1.05,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const membraneMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xff5e7e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    })
  );
  const whiteStarMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xfff0f7,
    })
  );

  const root = new THREE.Group();
  root.name = 'eternatus';

  // Ground Dynamax Vortex Ring
  const groundVortexMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xf43f7e,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const groundVortex = new THREE.Mesh(
    trackG(new THREE.RingGeometry(4.2, 6.2, 48)),
    groundVortexMat
  );
  groundVortex.rotation.x = -Math.PI / 2;
  groundVortex.position.y = 0.14;
  root.add(groundVortex);

  // =========================================================================
  // FORM 1: NORMAL ETERNATUS (일반 모습 - Sleek Faceted Dragon Silhouette)
  // =========================================================================
  const normalGroup = new THREE.Group();
  root.add(normalGroup);

  const normalBodyPivot = new THREE.Group();
  normalBodyPivot.position.set(0, 6.6, 0);
  normalGroup.add(normalBodyPivot);

  // 1. Open Translucent Ruby-Crimson Chest Hull + Radiant Inner Dynamax Core + Curved Armor Ribs
  const chestGroup = new THREE.Group();
  chestGroup.position.set(0, 0.25, 0.65);
  chestGroup.rotation.x = 0.48; // Sleek forward-tilted prow posture (Ref 1 & 2)
  normalBodyPivot.add(chestGroup);

  const normChestCore = new THREE.Mesh(
    trackG(new THREE.IcosahedronGeometry(0.76, 2)),
    whiteStarMat
  );
  normChestCore.scale.set(0.92, 0.92, 1.35);
  normChestCore.position.set(0, 0.05, 0.15);
  chestGroup.add(normChestCore);

  const normCoreHalo = new THREE.Mesh(
    trackG(new THREE.SphereGeometry(1.06, 16, 14)),
    coreEnergyMat
  );
  normCoreHalo.scale.set(0.95, 0.95, 1.48);
  chestGroup.add(normCoreHalo);

  const chestCrystalHull = new THREE.Mesh(
    trackG(createChestCrystalHullGeo()),
    crystalShellMat
  );
  chestCrystalHull.renderOrder = 2;
  chestGroup.add(chestCrystalHull);

  // Sleek curved tapered cobalt ribs hugging the chest hull contours (ZERO boxy sticks!)
  for (let r = 0; r < 4; r++) {
    const zPos = -0.95 + r * 0.66;
    const t = THREE.MathUtils.clamp((1.55 - zPos) / 3.1, 0, 1);
    const scale = 1 - t * 0.3;

    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.08 * scale, zPos),
      new THREE.Vector3(1.18 * scale, 0.62 * scale, zPos + 0.08),
      new THREE.Vector3(1.36 * scale, -0.1 * scale, zPos + 0.12),
      new THREE.Vector3(0.95 * scale, -0.88 * scale, zPos + 0.05),
      new THREE.Vector3(0, -1.2 * scale, zPos - 0.05),
      new THREE.Vector3(-0.95 * scale, -0.88 * scale, zPos + 0.05),
      new THREE.Vector3(-1.36 * scale, -0.1 * scale, zPos + 0.12),
      new THREE.Vector3(-1.18 * scale, 0.62 * scale, zPos + 0.08),
      new THREE.Vector3(0, 1.08 * scale, zPos),
    ]);
    const ribFrames = computeCurveFrames(ribCurve, 16, new THREE.Vector3(0, 0, 1));
    const ribGeo = trackG(
      createTaperedCurveGeo(
        ribFrames,
        () => 0.11,
        () => 0.14,
        4
      )
    );
    const ribMesh = new THREE.Mesh(ribGeo, r % 2 === 0 ? shellMat : darkEdgeMat);
    ribMesh.castShadow = !isSoftwareGl;
    chestGroup.add(ribMesh);
  }

  // Front armored chest collar frame & dorsal ridge spine running along top of thorax
  const dorsalBeamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.02, -1.55),
    new THREE.Vector3(0, 1.18, 0.0),
    new THREE.Vector3(0, 1.24, 1.55),
  ]);
  const dorsalBeamFrames = computeCurveFrames(dorsalBeamCurve, 8, _eUp);
  const dorsalBeamMesh = new THREE.Mesh(
    trackG(
      createTaperedCurveGeo(
        dorsalBeamFrames,
        (u) => 0.32 + u * 0.16,
        (u) => 0.24 + u * 0.12,
        6
      )
    ),
    shellMat
  );
  chestGroup.add(dorsalBeamMesh);

  // 2. Segmented S-Curved Armored Neck Spine rising forward-up toward Head
  const normNeckPivot = new THREE.Group();
  normNeckPivot.position.set(0, 1.0, 1.75);
  normalBodyPivot.add(normNeckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.95, 0.92),
    new THREE.Vector3(0, 2.05, 1.48),
    new THREE.Vector3(0, 2.75, 2.15),
  ]);
  const neckFrames = computeCurveFrames(neckCurve, 14, _eUp);
  const neckSpineMesh = new THREE.Mesh(
    trackG(
      createTaperedCurveGeo(
        neckFrames,
        (u) => 0.42 - u * 0.1,
        (u) => 0.48 - u * 0.12,
        6
      )
    ),
    darkEdgeMat
  );
  neckSpineMesh.castShadow = !isSoftwareGl;
  normNeckPivot.add(neckSpineMesh);

  const neckPlateGeo = trackG(new THREE.CylinderGeometry(0.44, 0.5, 0.26, 6));
  const neckJointGeo = trackG(new THREE.TorusGeometry(0.38, 0.075, 5, 10));
  const neckBladeGeo = trackG(createDorsalSawtoothGeo(0.55, 0.52, 0.16));
  const _basis = new THREE.Matrix4();

  for (let n = 1; n <= 6; n++) {
    const fIdx = Math.min(neckFrames.length - 1, Math.round((n / 7) * (neckFrames.length - 1)));
    const f = neckFrames[fIdx];
    const sc = 1.02 - (n / 7) * 0.2;

    const plate = new THREE.Mesh(neckPlateGeo, shellMat);
    plate.position.copy(f.pt);
    plate.quaternion.setFromUnitVectors(_eUp, f.tangent);
    plate.scale.setScalar(sc);
    normNeckPivot.add(plate);

    const disc = new THREE.Mesh(neckJointGeo, coreEnergyMat);
    disc.position.copy(f.pt).addScaledVector(f.tangent, 0.14);
    disc.quaternion.setFromUnitVectors(_eUp, f.tangent);
    disc.rotateX(Math.PI * 0.5);
    disc.scale.setScalar(sc);
    normNeckPivot.add(disc);

    const spineFin = new THREE.Mesh(neckBladeGeo, darkEdgeMat);
    spineFin.position.copy(f.pt).addScaledVector(f.normal, 0.36 * sc);
    _eNegBinorm.copy(f.binormal).negate();
    _basis.makeBasis(_eNegBinorm, f.normal, f.tangent);
    spineFin.quaternion.setFromRotationMatrix(_basis);
    spineFin.scale.setScalar(sc);
    normNeckPivot.add(spineFin);
  }

  // 3. Predatory Dragon Skull + Solid-Backed Glowing Visor + 5 Tapered Curved Crystalline Horns
  const normHeadPivot = new THREE.Group();
  normHeadPivot.position.set(0, 2.75, 2.15);
  normNeckPivot.add(normHeadPivot);

  // Solid dark-cobalt helmet backing directly behind the translucent red visor (360-deg silhouette!)
  const helmetBacking = new THREE.Mesh(
    trackG(createVisorCrownFanGeo(0.9, 0.22, -0.34)),
    darkEdgeMat
  );
  helmetBacking.position.set(0, 0.35, -0.05);
  helmetBacking.rotation.x = 0.22;
  helmetBacking.castShadow = !isSoftwareGl;
  normHeadPivot.add(helmetBacking);

  // Translucent blazing ruby-crimson faceted visor fan on the front of the crown
  const visorFan = new THREE.Mesh(
    trackG(createVisorCrownFanGeo(1.0, 0.14, -0.12)),
    membraneMat
  );
  visorFan.position.set(0, 0.35, -0.02);
  visorFan.rotation.x = 0.22;
  normHeadPivot.add(visorFan);

  // 5 Smoothly Tapered Curved Crystalline Horns arcing gracefully forward-upward (Ref 1 & 2!)
  const hornConfigs = [
    {
      pts: [
        [-0.88, 0.22, -0.15],
        [-1.85, 1.15, -0.18],
        [-2.42, 1.95, 0.32],
        [-2.35, 2.38, 0.92],
      ],
      r0: 0.25,
    },
    {
      pts: [
        [-0.45, 0.35, -0.2],
        [-1.08, 1.72, -0.25],
        [-1.42, 2.78, 0.35],
        [-1.32, 3.35, 1.05],
      ],
      r0: 0.28,
    },
    {
      pts: [
        [0.0, 0.42, -0.22],
        [0.0, 2.05, -0.32],
        [0.0, 3.22, 0.42],
        [0.0, 3.72, 1.25],
      ],
      r0: 0.31,
    },
    {
      pts: [
        [0.45, 0.35, -0.2],
        [1.08, 1.72, -0.25],
        [1.42, 2.78, 0.35],
        [1.32, 3.35, 1.05],
      ],
      r0: 0.28,
    },
    {
      pts: [
        [0.88, 0.22, -0.15],
        [1.85, 1.15, -0.18],
        [2.42, 1.95, 0.32],
        [2.35, 2.38, 0.92],
      ],
      r0: 0.25,
    },
  ];

  const hornRingGeo = trackG(new THREE.TorusGeometry(0.14, 0.036, 5, 10));
  hornConfigs.forEach((hc, hIdx) => {
    const curve = new THREE.CatmullRomCurve3(
      hc.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
    );
    const frames = computeCurveFrames(curve, 12, new THREE.Vector3(0, 0, 1));
    const hornGeo = trackG(
      createTaperedCurveGeo(
        frames,
        (u) => hc.r0 * (1 - u * 0.92),
        (u) => hc.r0 * 1.18 * (1 - u * 0.92),
        6
      )
    );
    const hornMesh = new THREE.Mesh(hornGeo, hIdx % 2 === 0 ? shellMat : darkEdgeMat);
    hornMesh.castShadow = !isSoftwareGl;
    normHeadPivot.add(hornMesh);

    // Subtle crimson seam rings along outer portion of each horn (matching Ref 1 & 2)
    [7, 10].forEach((fIdx) => {
      const f = frames[fIdx];
      const u = fIdx / (frames.length - 1);
      const ring = new THREE.Mesh(hornRingGeo, coreEnergyMat);
      ring.position.copy(f.pt);
      ring.quaternion.setFromUnitVectors(_eUp, f.tangent);
      ring.rotateX(Math.PI * 0.5);
      ring.scale.setScalar((hc.r0 / 0.14) * (1 - u * 0.82));
      normHeadPivot.add(ring);
    });
  });

  // Twin Swept-Back Occipital Crown Spikes behind head
  [-1, 1].forEach((side) => {
    const rearFin = new THREE.Mesh(trackG(createCrystalSpikeGeo(0.56, 2.05, 0.32)), darkEdgeMat);
    rearFin.position.set(side * 0.65, 0.72, -0.58);
    rearFin.rotation.z = -side * 0.55;
    rearFin.rotation.x = -0.68;
    normHeadPivot.add(rearFin);
  });

  // Faceted Cobalt Dragon Cranium + Sharp Hooked Snout + Lower Mandible + Glowing Eyes
  const cranium = new THREE.Mesh(trackG(new THREE.OctahedronGeometry(0.72, 1)), shellMat);
  cranium.scale.set(1.15, 0.78, 1.35);
  cranium.position.set(0, 0.1, 0.15);
  normHeadPivot.add(cranium);

  const snout = new THREE.Mesh(trackG(createCrystalSpikeGeo(0.84, 1.55, 0.58)), darkEdgeMat);
  snout.rotation.x = Math.PI * 0.58;
  snout.position.set(0, 0.14, 0.25);
  normHeadPivot.add(snout);

  const normJaw = new THREE.Mesh(trackG(createCrystalSpikeGeo(0.62, 1.28, 0.36)), shellMat);
  normJaw.rotation.x = Math.PI * 0.68;
  normJaw.position.set(0, -0.28, 0.15);
  normHeadPivot.add(normJaw);

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(trackG(new THREE.OctahedronGeometry(0.21, 0)), whiteStarMat);
    eye.scale.set(0.55, 0.8, 1.65);
    eye.position.set(side * 0.45, 0.15, 0.65);
    eye.rotation.y = side * 0.35;
    normHeadPivot.add(eye);
  });

  // 4. Giant Tapered Sweeping Twin Wing-Whips w/ Twist-Free Dorsal Sawteeth (Ref 1 & 2)
  const wingBladeGeo = trackG(createDorsalSawtoothGeo(0.95, 0.78, 0.22));
  const buildSweepingWingWhip = (side: -1 | 1) => {
    const wingPiv = new THREE.Group();
    wingPiv.position.set(side * 1.0, 1.45, 0.2);
    normalBodyPivot.add(wingPiv);

    const whipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 1.4, 1.15, -1.6),
      new THREE.Vector3(side * 2.55, 2.85, -4.4),
      new THREE.Vector3(side * 3.15, 2.05, -7.85),
      new THREE.Vector3(side * 2.85, -0.45, -10.45),
      new THREE.Vector3(side * 2.1, -2.75, -11.05),
    ]);

    const whipFrames = computeCurveFrames(whipCurve, 28, _eUp);
    // Smoothly tapers from armored shoulder shaft to razor whip tip!
    const whipGeo = trackG(
      createTaperedCurveGeo(
        whipFrames,
        (u) => (0.2 + Math.sin(u * Math.PI) * 0.12) * (1 - u * 0.85),
        (u) => (0.38 + Math.sin(u * Math.PI * 0.8) * 0.22) * (1 - u * 0.86),
        6
      )
    );
    const whipMesh = new THREE.Mesh(whipGeo, shellMat);
    whipMesh.castShadow = !isSoftwareGl;
    wingPiv.add(whipMesh);

    // 13 Sawtooth Dorsal Blades perfectly aligned to the twist-free dorsal ridge!
    for (let i = 1; i <= 13; i++) {
      const fIdx = Math.min(whipFrames.length - 2, Math.round((i / 14) * (whipFrames.length - 1)));
      const f = whipFrames[fIdx];
      const u = fIdx / (whipFrames.length - 1);
      const ry = (0.38 + Math.sin(u * Math.PI * 0.8) * 0.22) * (1 - u * 0.86);

      const tooth = new THREE.Mesh(wingBladeGeo, i % 2 === 0 ? shellMat : darkEdgeMat);
      tooth.position.copy(f.pt).addScaledVector(f.normal, ry * 0.72);
      _eNegBinorm.copy(f.binormal).negate();
      _basis.makeBasis(_eNegBinorm, f.normal, f.tangent);
      tooth.quaternion.setFromRotationMatrix(_basis);
      const sc = Math.max(0.28, 1.15 - u * 0.78);
      tooth.scale.set(sc, sc * (i === 5 || i === 6 ? 1.55 : 1.0), sc);
      tooth.castShadow = !isSoftwareGl;
      wingPiv.add(tooth);

      if (i === 11 || i === 12) {
        const band = new THREE.Mesh(
          trackG(new THREE.TorusGeometry(0.18 * sc + 0.06, 0.045, 5, 10)),
          coreEnergyMat
        );
        band.position.copy(f.pt);
        band.quaternion.setFromUnitVectors(_eUp, f.tangent);
        band.rotateX(Math.PI * 0.5);
        wingPiv.add(band);
      }
    }

    return wingPiv;
  };
  const normWingL = buildSweepingWingWhip(-1);
  const normWingR = buildSweepingWingWhip(1);

  // 5. Sleek Tapered Faceted Forearms & Hind Legs w/ Curved Trident Crystal Claws (ZERO Box Sticks!)
  const prongGeo = trackG(createCrystalSpikeGeo(0.24, 1.75, 0.18));
  const jointGemGeo = trackG(new THREE.OctahedronGeometry(0.22, 0));

  const buildTridentArm = (side: -1 | 1) => {
    const armPiv = new THREE.Group();
    armPiv.position.set(side * 1.15, 0.25, 1.15);
    normalBodyPivot.add(armPiv);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.58, -0.78, 0.42),
      new THREE.Vector3(side * 0.78, -1.12, 1.85),
    ]);
    const armFrames = computeCurveFrames(armCurve, 10, _eUp);
    const armGeo = trackG(
      createTaperedCurveGeo(
        armFrames,
        (u) => 0.16 - u * 0.05,
        (u) => 0.2 - u * 0.06,
        4
      )
    );
    const armMesh = new THREE.Mesh(armGeo, shellMat);
    armMesh.castShadow = !isSoftwareGl;
    armPiv.add(armMesh);

    const elbowGem = new THREE.Mesh(jointGemGeo, coreEnergyMat);
    elbowGem.position.set(side * 0.58, -0.78, 0.42);
    armPiv.add(elbowGem);

    // Curved crescent crossbar + 3 sleek crystal spikes
    const wristPos = armCurve.getPoint(1);
    const clawGroup = new THREE.Group();
    clawGroup.position.copy(wristPos);
    clawGroup.rotation.x = Math.PI * 0.46;
    clawGroup.rotation.z = -side * 0.12;
    armPiv.add(clawGroup);

    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, -0.08, 0),
      new THREE.Vector3(0, 0.1, 0),
      new THREE.Vector3(0.52, -0.08, 0),
    ]);
    const barGeo = trackG(
      createTaperedCurveGeo(computeCurveFrames(barCurve, 6, new THREE.Vector3(0, 0, 1)), () => 0.09, () => 0.11, 4)
    );
    clawGroup.add(new THREE.Mesh(barGeo, shellMat));

    [-0.45, 0, 0.45].forEach((px, idx) => {
      const prong = new THREE.Mesh(prongGeo, darkEdgeMat);
      prong.position.set(px, idx === 1 ? 0.06 : -0.04, 0);
      prong.scale.y = idx === 1 ? 1.18 : 0.9;
      clawGroup.add(prong);
    });

    return armPiv;
  };
  const normArmL = buildTridentArm(-1);
  const normArmR = buildTridentArm(1);

  const buildTridentLeg = (side: -1 | 1) => {
    const legPiv = new THREE.Group();
    legPiv.position.set(side * 0.78, -0.58, -1.05);
    normalBodyPivot.add(legPiv);

    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.48, -0.72, -0.65),
      new THREE.Vector3(side * 0.68, -0.98, -1.65),
    ]);
    const legGeo = trackG(
      createTaperedCurveGeo(
        computeCurveFrames(legCurve, 10, _eUp),
        (u) => 0.17 - u * 0.05,
        (u) => 0.21 - u * 0.06,
        4
      )
    );
    legPiv.add(new THREE.Mesh(legGeo, shellMat));

    const kneeGem = new THREE.Mesh(jointGemGeo, coreEnergyMat);
    kneeGem.position.set(side * 0.48, -0.72, -0.65);
    legPiv.add(kneeGem);

    const clawGroup = new THREE.Group();
    clawGroup.position.copy(legCurve.getPoint(1));
    clawGroup.rotation.x = -Math.PI * 0.56;
    legPiv.add(clawGroup);

    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, -0.06, 0),
      new THREE.Vector3(0, 0.08, 0),
      new THREE.Vector3(0.46, -0.06, 0),
    ]);
    const barGeo = trackG(
      createTaperedCurveGeo(computeCurveFrames(barCurve, 6, new THREE.Vector3(0, 0, 1)), () => 0.08, () => 0.1, 4)
    );
    clawGroup.add(new THREE.Mesh(barGeo, shellMat));

    [-0.4, 0, 0.4].forEach((px, idx) => {
      const prong = new THREE.Mesh(prongGeo, darkEdgeMat);
      prong.position.set(px, idx === 1 ? 0.05 : -0.03, 0);
      prong.scale.y = idx === 1 ? 1.02 : 0.78;
      clawGroup.add(prong);
    });

    return legPiv;
  };
  buildTridentLeg(-1);
  buildTridentLeg(1);

  // 6. Segmented Curled Lower Spine Tail behind Pelvis (Ref 1 & 2!)
  const normTailPivot = new THREE.Group();
  normTailPivot.position.set(0, -0.45, -0.82);
  normalBodyPivot.add(normTailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.42, -1.75),
    new THREE.Vector3(0.24, -0.18, -3.55),
    new THREE.Vector3(0.42, 1.02, -4.55),
    new THREE.Vector3(0.16, 1.98, -3.85),
  ]);
  const tailFrames = computeCurveFrames(tailCurve, 20, _eUp);
  const normTailMesh = new THREE.Mesh(
    trackG(
      createTaperedCurveGeo(
        tailFrames,
        (u) => 0.28 * (1 - u * 0.78),
        (u) => 0.34 * (1 - u * 0.78),
        6
      )
    ),
    shellMat
  );
  normTailMesh.castShadow = !isSoftwareGl;
  normTailPivot.add(normTailMesh);

  const tailBladeGeo = trackG(createDorsalSawtoothGeo(0.48, 0.65, 0.16));
  const tailJointGeo = trackG(new THREE.TorusGeometry(0.26, 0.05, 5, 10));
  for (let i = 1; i <= 9; i++) {
    const fIdx = Math.min(tailFrames.length - 1, Math.round((i / 10) * (tailFrames.length - 1)));
    const f = tailFrames[fIdx];
    const u = fIdx / (tailFrames.length - 1);
    const sc = Math.max(0.32, 1.0 - u * 0.65);

    const tFin = new THREE.Mesh(tailBladeGeo, i % 2 === 0 ? darkEdgeMat : shellMat);
    tFin.position.copy(f.pt).addScaledVector(f.normal, 0.26 * sc);
    _eNegBinorm.copy(f.binormal).negate();
    _basis.makeBasis(_eNegBinorm, f.normal, f.tangent);
    tFin.quaternion.setFromRotationMatrix(_basis);
    tFin.scale.setScalar(sc);
    normTailPivot.add(tFin);

    const tRing = new THREE.Mesh(tailJointGeo, coreEnergyMat);
    tRing.position.copy(f.pt);
    tRing.quaternion.setFromUnitVectors(_eUp, f.tangent);
    tRing.rotateX(Math.PI * 0.5);
    tRing.scale.setScalar(sc);
    normTailPivot.add(tRing);
  }

  // =========================================================================
  // FORM 2: ETERNAMAX ETERNATUS (무한다이맥스 - Horizontal Sky Halo + Sweeping Arm + Cosmic Hand)
  // =========================================================================
  const emaxGroup = new THREE.Group();
  emaxGroup.visible = false;
  root.add(emaxGroup);

  const emaxBodyPivot = new THREE.Group();
  emaxGroup.add(emaxBodyPivot);

  // 1. Massive Horizontal Sky Spiral Halo (y = 22.5 in XZ plane, matching official 3D silhouette!)
  const emaxHaloPivot = new THREE.Group();
  emaxHaloPivot.position.set(0, 22.5, -2.5);
  emaxBodyPivot.add(emaxHaloPivot);

  // Blazing Central Sky Star Core inside the top crown ring
  const skyCoreOrb = new THREE.Mesh(trackG(new THREE.SphereGeometry(2.1, 20, 16)), whiteStarMat);
  emaxHaloPivot.add(skyCoreOrb);

  const skyCoreAura = new THREE.Mesh(
    trackG(new THREE.SphereGeometry(3.15, 20, 16)),
    membraneMat
  );
  emaxHaloPivot.add(skyCoreAura);

  // Ring of 10 tall dark-cobalt crown spikes pointing UP around the blazing sky core
  const skyCrownSpikeGeo = trackG(createCrystalSpikeGeo(0.9, 6.2, 0.42));
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const sp = new THREE.Mesh(skyCrownSpikeGeo, i % 2 === 0 ? shellMat : darkEdgeMat);
    sp.position.set(Math.cos(ang) * 3.15, -0.4, Math.sin(ang) * 3.15);
    sp.rotation.order = 'YXZ';
    sp.rotation.y = -ang + Math.PI * 0.5;
    sp.rotation.x = 0.2;
    sp.scale.y = i % 2 === 0 ? 1.15 : 0.88;
    sp.castShadow = !isSoftwareGl;
    emaxHaloPivot.add(sp);
  }

  // Horizontal 1.85-turn Spiraling Serpent Coil (coral-pink glowing body + dark-cobalt armor stripes)
  const spiralPts: THREE.Vector3[] = [];
  const spiralSteps = 44;
  for (let i = 0; i <= spiralSteps; i++) {
    const u = i / spiralSteps;
    const ang = u * Math.PI * 3.65;
    const rad = 4.2 + u * 6.8;
    const yWave = Math.sin(u * Math.PI * 2) * 0.65 + (1 - u) * 0.4;
    spiralPts.push(new THREE.Vector3(Math.cos(ang) * rad, yWave, Math.sin(ang) * rad));
  }
  const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
  const spiralFrames = computeCurveFrames(spiralCurve, 56, _eUp);
  const spiralTubeGeo = trackG(
    createTaperedCurveGeo(
      spiralFrames,
      (u) => 1.08 * (1 - Math.pow(u, 1.8) * 0.88),
      (u) => 0.92 * (1 - Math.pow(u, 1.8) * 0.88),
      10
    )
  );
  const spiralTubeMesh = new THREE.Mesh(spiralTubeGeo, coreEnergyMat);
  spiralTubeMesh.castShadow = !isSoftwareGl;
  emaxHaloPivot.add(spiralTubeMesh);

  // Dark-cobalt segmented armor collar bands along the horizontal spiral coil + pink outer ridges
  const haloCollarGeo = trackG(new THREE.CylinderGeometry(1.18, 1.18, 0.72, 8));
  const haloFinGeo = trackG(createDorsalSawtoothGeo(1.15, 0.95, 0.28));
  const _emaxBasis = new THREE.Matrix4();
  const _emaxNegBin = new THREE.Vector3();

  for (let c = 1; c < 24; c++) {
    const fIdx = Math.min(spiralFrames.length - 2, Math.round((c / 24) * (spiralFrames.length - 1)));
    const f = spiralFrames[fIdx];
    const u = fIdx / (spiralFrames.length - 1);
    const sc = 1 - Math.pow(u, 1.8) * 0.82;

    const collar = new THREE.Mesh(haloCollarGeo, c % 2 === 0 ? shellMat : darkEdgeMat);
    collar.position.copy(f.pt);
    collar.quaternion.setFromUnitVectors(_eUp, f.tangent);
    collar.scale.set(sc, 1, sc);
    emaxHaloPivot.add(collar);

    if (c % 2 === 0 && c < 20) {
      const fin = new THREE.Mesh(haloFinGeo, coreEnergyMat);
      fin.position.copy(f.pt).addScaledVector(f.binormal, 0.85 * sc);
      _emaxNegBin.copy(f.normal).negate();
      _emaxBasis.makeBasis(_emaxNegBin, f.binormal, f.tangent);
      fin.quaternion.setFromRotationMatrix(_emaxBasis);
      fin.scale.setScalar(sc * 1.1);
      emaxHaloPivot.add(fin);
    }
  }

  // Sweeping Horizontal Outer Ring of Giant Dark-Cobalt Crescent Armor Blades
  const crescentGeo = trackG(createCrescentFinGeo(4.8, 2.15, 0.45));
  const crescentCount = 16;
  for (let k = 0; k < crescentCount; k++) {
    const ang = (k / crescentCount) * Math.PI * 2;
    const rad = 11.4 + Math.sin(k * 1.4) * 0.7;
    const fin = new THREE.Mesh(crescentGeo, k % 2 === 0 ? shellMat : darkEdgeMat);
    fin.position.set(Math.cos(ang) * rad, -1.25, Math.sin(ang) * rad);
    fin.rotation.order = 'YXZ';
    fin.rotation.y = -ang + Math.PI * 0.42;
    fin.rotation.x = Math.PI * 0.46; // flat horizontal sweep around bottom of halo!
    fin.scale.setScalar(0.95 + (k % 3) * 0.08);
    fin.castShadow = !isSoftwareGl;
    emaxHaloPivot.add(fin);
  }

  // 2. Long Sweeping Crimson-Striped Neck/Arm Stalk descending forward from Halo to Cosmic Hand
  const stalkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 21.8, -2.5),
    new THREE.Vector3(0.4, 17.2, 0.5),
    new THREE.Vector3(-0.3, 13.0, 4.8),
    new THREE.Vector3(0, 9.8, 8.8),
  ]);
  const stalkFrames = computeCurveFrames(stalkCurve, 24, _eUp);
  const stalkGeo = trackG(
    createTaperedCurveGeo(
      stalkFrames,
      (u) => 0.72 + u * 0.65,
      (u) => 0.78 + u * 0.62,
      8
    )
  );
  const stalkMesh = new THREE.Mesh(stalkGeo, coreEnergyMat);
  stalkMesh.castShadow = !isSoftwareGl;
  emaxBodyPivot.add(stalkMesh);

  const stalkCollarGeo = trackG(new THREE.CylinderGeometry(1.0, 1.06, 0.78, 8));
  const stalkSpineGeo = trackG(createDorsalSawtoothGeo(1.05, 1.15, 0.28));
  for (let s = 1; s <= 10; s++) {
    const fIdx = Math.min(stalkFrames.length - 2, Math.round((s / 11) * (stalkFrames.length - 1)));
    const f = stalkFrames[fIdx];
    const u = fIdx / (stalkFrames.length - 1);
    const sc = 0.76 + u * 0.62;

    const collar = new THREE.Mesh(stalkCollarGeo, s % 2 === 0 ? shellMat : darkEdgeMat);
    collar.position.copy(f.pt);
    collar.quaternion.setFromUnitVectors(_eUp, f.tangent);
    collar.scale.set(sc, 1, sc);
    emaxBodyPivot.add(collar);

    const sp = new THREE.Mesh(stalkSpineGeo, darkEdgeMat);
    sp.position.copy(f.pt).addScaledVector(f.normal, 0.78 * sc);
    _emaxNegBin.copy(f.binormal).negate();
    _emaxBasis.makeBasis(_emaxNegBin, f.normal, f.tangent);
    sp.quaternion.setFromRotationMatrix(_emaxBasis);
    sp.scale.setScalar(sc);
    emaxBodyPivot.add(sp);
  }

  // 3. Gigantic Grabbing Cosmic Hand & 5-Pointed Palm Star Core (lower front over target!)
  const emaxPalmPivot = new THREE.Group();
  emaxPalmPivot.position.set(0, 9.8, 8.8);
  emaxBodyPivot.add(emaxPalmPivot);

  const palmOrb = new THREE.Mesh(trackG(new THREE.SphereGeometry(2.55, 22, 18)), coreEnergyMat);
  palmOrb.scale.set(1.16, 0.98, 0.94);
  emaxPalmPivot.add(palmOrb);

  const palmStarCore = new THREE.Mesh(
    trackG(createFivePointStarGeo(1.85, 0.68, 0.45)),
    whiteStarMat
  );
  palmStarCore.position.set(0, -0.15, 2.28);
  palmStarCore.rotation.x = 0.22;
  emaxPalmPivot.add(palmStarCore);

  // 5 Dark-Cobalt Diamond Plates framing the blazing 5-pointed star on the palm
  const diamondGeo = trackG(createDiamondPlateGeo(1.42, 1.95, 0.48));
  for (let d = 0; d < 5; d++) {
    const ang = (d / 5) * Math.PI * 2 + Math.PI * 0.1;
    const plate = new THREE.Mesh(diamondGeo, darkEdgeMat);
    plate.position.set(Math.cos(ang) * 1.95, Math.sin(ang) * 1.8 - 0.15, 2.25);
    plate.rotation.z = ang - Math.PI * 0.5;
    plate.rotation.x = 0.15;
    plate.castShadow = !isSoftwareGl;
    emaxPalmPivot.add(plate);
  }

  // 5 Curved Segmented Armored Claw Fingers arching forward & downward like Ref screenshot!
  const fingerPivots: THREE.Group[] = [];
  const fingerSpecs = [
    // Upper-left & upper-center tall spiked horn-fingers
    {
      pts: [
        [-1.9, 1.4, 0.2],
        [-2.7, 4.4, 0.9],
        [-2.9, 7.6, 1.6],
        [-2.6, 10.6, 2.1],
      ],
      r0: 0.72,
    },
    {
      pts: [
        [0.1, 1.9, -0.1],
        [0.2, 5.2, 0.5],
        [0.4, 8.6, 1.4],
        [0.5, 11.4, 2.2],
      ],
      r0: 0.78,
    },
    // Outer-left claw curving sharply downward
    {
      pts: [
        [-2.3, -0.3, 0.8],
        [-3.9, -0.8, 3.2],
        [-4.2, -3.6, 4.6],
        [-3.4, -6.5, 4.2],
      ],
      r0: 0.68,
    },
    // Center-bottom claw curving forward & down
    {
      pts: [
        [-0.2, -1.6, 1.1],
        [-0.3, -3.2, 3.5],
        [-0.2, -5.8, 4.8],
        [-0.1, -8.1, 4.1],
      ],
      r0: 0.74,
    },
    // Outer-right claw curving right & down
    {
      pts: [
        [2.2, 0.2, 0.7],
        [3.6, -0.4, 3.1],
        [3.9, -3.2, 4.5],
        [3.1, -6.1, 4.0],
      ],
      r0: 0.68,
    },
  ];

  const fingerRingGeo = trackG(new THREE.TorusGeometry(0.55, 0.12, 6, 10));
  const fingerSpurGeo = trackG(createCrystalSpikeGeo(0.75, 1.75, 0.36));

  fingerSpecs.forEach((fs) => {
    const fPiv = new THREE.Group();
    emaxPalmPivot.add(fPiv);
    fingerPivots.push(fPiv);

    const curve = new THREE.CatmullRomCurve3(
      fs.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
    );
    const frames = computeCurveFrames(curve, 16, new THREE.Vector3(0, 0, 1));
    const fingerGeo = trackG(
      createTaperedCurveGeo(
        frames,
        (u) => fs.r0 * (1 - u * 0.88),
        (u) => fs.r0 * 1.12 * (1 - u * 0.88),
        6
      )
    );
    const fingerMesh = new THREE.Mesh(fingerGeo, shellMat);
    fingerMesh.castShadow = !isSoftwareGl;
    fPiv.add(fingerMesh);

    [3, 7, 11, 14].forEach((fIdx) => {
      const f = frames[fIdx];
      const u = fIdx / (frames.length - 1);
      const sc = (fs.r0 / 0.55) * (1 - u * 0.75);

      const jRing = new THREE.Mesh(fingerRingGeo, coreEnergyMat);
      jRing.position.copy(f.pt);
      jRing.quaternion.setFromUnitVectors(_eUp, f.tangent);
      jRing.rotateX(Math.PI * 0.5);
      jRing.scale.setScalar(sc);
      fPiv.add(jRing);

      if (fIdx !== 14) {
        const spur = new THREE.Mesh(fingerSpurGeo, darkEdgeMat);
        spur.position.copy(f.pt).addScaledVector(f.normal, 0.45 * sc);
        spur.quaternion.setFromUnitVectors(_eUp, f.tangent);
        spur.rotateX(-0.55);
        spur.scale.setScalar(sc * 0.85);
        fPiv.add(spur);
      }
    });
  });

  // =========================================================================
  // SIGNATURE BEAM & GALAR STORM PARTICLES (Dynamax Cannon / Eternabeam)
  // =========================================================================
  const vfxGroup = new THREE.Group();
  root.add(vfxGroup);

  const beamGroup = new THREE.Group();
  beamGroup.visible = false;
  vfxGroup.add(beamGroup);

  const beamCoreGeo = trackG(new THREE.CylinderGeometry(0.65, 1.15, 1, 14));
  beamCoreGeo.rotateX(Math.PI / 2);
  beamCoreGeo.translate(0, 0, 0.5);
  const beamCoreMat = trackM(
    new THREE.MeshBasicMaterial({ color: 0xffe4f2, transparent: true, opacity: 0.95 })
  );
  const beamCore = new THREE.Mesh(beamCoreGeo, beamCoreMat);

  const beamOuterGeo = trackG(new THREE.CylinderGeometry(1.55, 2.45, 1, 16));
  beamOuterGeo.rotateX(Math.PI / 2);
  beamOuterGeo.translate(0, 0, 0.5);
  const beamOuterMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xf43f7e,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  const beamOuter = new THREE.Mesh(beamOuterGeo, beamOuterMat);
  beamGroup.add(beamCore, beamOuter);

  const impactRingMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xf43f7e,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const impactRing = new THREE.Mesh(trackG(new THREE.RingGeometry(1.4, 3.6, 36)), impactRingMat);
  impactRing.rotation.x = -Math.PI / 2;
  impactRing.position.y = 0.22;
  vfxGroup.add(impactRing);

  const particleCount = isSoftwareGl ? 24 : 52;
  const particleMesh = new THREE.InstancedMesh(
    trackG(new THREE.OctahedronGeometry(0.28, 0)),
    trackM(
      new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.85,
      })
    ),
    particleCount
  );
  particleMesh.frustumCulled = false;
  vfxGroup.add(particleMesh);

  const rig: EternatusRig = {
    id: 'eternatus',
    root,
    form: 'normal',
    state: 'hover',
    setForm: () => {},
    triggerAction: () => {},
    update: () => {},
    dispose: () => {
      disposablesGeo.forEach((g) => g.dispose());
      disposablesMat.forEach((m) => m.dispose());
    },
  };

  let stateTimer = 0;
  let cycleTimer = 4.2;
  let roamAngle = 0.85;
  let beamDamageCooldown = 0;

  rig.setForm = (form: EternatusForm) => {
    rig.form = form;
    const isEmax = form === 'eternamax';
    normalGroup.visible = !isEmax;
    emaxGroup.visible = isEmax;
    groundVortex.scale.setScalar(isEmax ? 2.25 : 1.0);
  };

  rig.triggerAction = () => {
    stateTimer = 0;
    beamDamageCooldown = 0;
    rig.state = 'special';
  };

  rig.update = (dt, elapsed, ctx) => {
    stateTimer += dt;
    cycleTimer -= dt;
    const bt = ctx.battleTarget ?? null;

    if (rig.state === 'hover' && cycleTimer <= 0) {
      rig.state = 'special';
      stateTimer = 0;
      beamDamageCooldown = 0;
      cycleTimer = bt ? 4.0 : 10.5;
    } else if (rig.state === 'special' && stateTimer > (bt ? 2.8 : 3.6)) {
      rig.state = 'hover';
      stateTimer = 0;
    }

    const isEmax = rig.form === 'eternamax';

    if (bt) {
      const dx = bt.x - root.position.x;
      const dz = bt.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      roamAngle = targetYaw;
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetYaw, 5.2, dt);

      const keepDist = isEmax ? 17.5 : 11.5;
      if (rig.state === 'hover' && dist > keepDist) {
        const speed = isEmax ? 4.4 : 5.6;
        root.position.x = THREE.MathUtils.clamp(root.position.x + (dx / dist) * speed * dt, -52, 52);
        root.position.z = THREE.MathUtils.clamp(root.position.z + (dz / dist) * speed * dt, -52, 52);
      } else if (rig.state === 'hover' && dist <= keepDist + 4 && cycleTimer > 1.0) {
        cycleTimer = Math.min(cycleTimer, 0.7);
      }
    } else if (rig.state === 'hover') {
      const speed = isEmax ? 2.1 : 3.4;
      roamAngle += Math.sin(elapsed * 0.29) * 0.35 * dt;
      const nx = root.position.x + Math.sin(roamAngle) * speed * dt;
      const nz = root.position.z + Math.cos(roamAngle) * speed * dt;
      if (Math.hypot(nx, nz) > 54) {
        roamAngle += Math.PI * 0.72;
      } else {
        root.position.x = nx;
        root.position.z = nz;
      }
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, roamAngle, 3.8, dt);
    }

    if (!isEmax) {
      normalBodyPivot.position.y = 6.6 + Math.sin(elapsed * 1.9) * 0.6;
      normalBodyPivot.rotation.x = Math.sin(elapsed * 1.45) * 0.06;
      normWingL.rotation.z = Math.sin(elapsed * 2.2) * 0.1;
      normWingR.rotation.z = -Math.sin(elapsed * 2.2) * 0.1;
      normWingL.rotation.x = Math.cos(elapsed * 1.8) * 0.08;
      normWingR.rotation.x = Math.cos(elapsed * 1.8) * 0.08;
      normArmL.rotation.x = Math.sin(elapsed * 2.6) * 0.14;
      normArmR.rotation.x = -Math.sin(elapsed * 2.6) * 0.14;
      normTailPivot.rotation.y = Math.sin(elapsed * 2.1) * 0.22;
      normHeadPivot.rotation.y = Math.sin(elapsed * 1.2) * 0.2;
      normHeadPivot.rotation.x = Math.sin(elapsed * 1.6) * 0.08;
    } else {
      emaxBodyPivot.position.y = Math.sin(elapsed * 1.25) * 0.85;
      emaxHaloPivot.rotation.y = elapsed * (rig.state === 'special' ? 1.05 : 0.3);
      palmStarCore.rotation.z = elapsed * 1.4;
      fingerPivots.forEach((fp, idx) => {
        fp.rotation.x = Math.sin(elapsed * 2.1 + idx * 0.65) * 0.08;
      });
    }

    groundVortex.rotation.z += dt * (rig.state === 'special' ? 2.8 : 0.85);
    groundVortexMat.opacity = rig.state === 'special' ? 0.78 : 0.38;

    if (rig.state === 'special') {
      const dur = bt ? 2.8 : 3.6;
      const p = stateTimer / dur;
      const isFiring = p >= 0.24 && p <= 0.88;
      const chargeGlow = p < 0.24 ? p / 0.24 : 1 - (p - 0.24) / 0.76;
      coreEnergyMat.emissiveIntensity = 2.4 + Math.max(0, chargeGlow) * 5.0;

      if (isFiring) {
        beamGroup.visible = true;
        root.updateMatrixWorld(true);
        if (isEmax) {
          emaxPalmPivot.getWorldPosition(_eOrigin);
        } else {
          normChestCore.getWorldPosition(_eOrigin);
        }
        root.worldToLocal(_eOrigin);

        if (bt) {
          _eTmp.set(bt.x, Math.max(2.0, bt.y + 4.0), bt.z);
          root.worldToLocal(_eTarget.copy(_eTmp));
        } else {
          const sweep = Math.sin((p - 0.24) * 9.0) * 6.5;
          const reachDist = isEmax ? 26 : 16;
          _eTarget.set(sweep, 0.2, reachDist);
        }

        const len = _eOrigin.distanceTo(_eTarget);
        const beamRadiusScale = (isEmax ? 2.15 : 1.05) + Math.sin(elapsed * 28) * 0.14;
        beamGroup.position.copy(_eOrigin);
        beamGroup.lookAt(root.localToWorld(_eTmp.copy(_eTarget)));
        beamGroup.scale.set(beamRadiusScale, beamRadiusScale, len);

        impactRing.visible = true;
        impactRing.position.set(_eTarget.x, 0.22, _eTarget.z);
        impactRing.scale.setScalar((isEmax ? 3.4 : 1.65) + Math.sin(elapsed * 22) * 0.4);
        impactRingMat.opacity = 0.88;

        beamDamageCooldown -= dt;
        if (beamDamageCooldown <= 0) {
          beamDamageCooldown = 0.2;
          _eTmp.copy(_eTarget);
          root.localToWorld(_eTmp);
          ctx.onAreaDamage?.(
            _eTmp,
            isEmax ? 12.5 : 8.5,
            isEmax ? 135 : 95,
            isEmax ? 28 : 18,
            '#f43f7e'
          );
          ctx.onStepShake?.(isEmax ? 0.65 : 0.35);
        }
      } else {
        beamGroup.visible = false;
        impactRing.visible = false;
      }
    } else {
      coreEnergyMat.emissiveIntensity = 2.15 + Math.sin(elapsed * 2.8) * 0.45;
      beamGroup.visible = false;
      impactRing.visible = false;
    }

    const pRadius = isEmax ? 12.5 : 5.4;
    const pHeight = isEmax ? 24 : 12.5;
    const pSpeed = rig.state === 'special' ? 2.4 : 0.9;
    for (let i = 0; i < particleCount; i++) {
      const ang = (i / particleCount) * Math.PI * 2 + elapsed * pSpeed;
      const h = ((elapsed * (0.42 + (i % 6) * 0.08) + i * 0.31) % 1) * pHeight;
      const rad = pRadius + Math.sin(ang * 2 + i) * (isEmax ? 2.8 : 1.1);
      _eDummy.position.set(Math.cos(ang) * rad, 1.2 + h, Math.sin(ang) * rad);
      _eDummy.rotation.set(elapsed * 2 + i, elapsed * 1.5, 0);
      _eDummy.scale.setScalar((isEmax ? 1.55 : 0.85) + Math.sin(elapsed * 3 + i) * 0.35);
      _eDummy.updateMatrix();
      particleMesh.setMatrixAt(i, _eDummy.matrix);
    }
    particleMesh.instanceMatrix.needsUpdate = true;
  };

  return rig;
}
