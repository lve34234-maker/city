import * as THREE from 'three';
import { createGodzillaSkinTextures } from '../textures';

export interface CreatureVfxContext {
  isSoftwareGl: boolean;
  battleTarget?: THREE.Vector3 | null;
  onAreaDamage?: (
    center: THREE.Vector3,
    radius: number,
    damage: number,
    impulse: number,
    colorHex: string
  ) => void;
  onStepShake?: (intensity: number) => void;
}

export type GodzillaAnimState = 'walk' | 'roar' | 'charge' | 'atomic_breath';

export interface GodzillaRig {
  id: 'godzilla';
  root: THREE.Group;
  state: GodzillaAnimState;
  triggerAction: (action?: 'roar' | 'atomic') => void;
  update: (dt: number, elapsed: number, ctx: CreatureVfxContext) => void;
  dispose: () => void;
}

function sculptGeo<T extends THREE.BufferGeometry>(geo: T, fn: (v: THREE.Vector3) => void): T {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createCurvedClawGeo(radius: number, length: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = radius * Math.pow(1 - t, 0.74);
    pts.push(new THREE.Vector2(Math.max(0.002, r), t * length));
  }
  const geo = new THREE.LatheGeometry(pts, 12);
  return sculptGeo(geo, (v) => {
    const t = THREE.MathUtils.clamp(v.y / length, 0, 1);
    v.z += t * t * length * 0.45;
    v.x *= 0.68;
  });
}

/** Multi-pronged jagged maple-coral dorsal plate matching MonsterVerse Godzilla */
function createDorsalFinGeometry(scale: number, innerCore = false): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const inset = innerCore ? 0.85 : 1.0;
  s.moveTo(0, -0.66 * scale * inset);
  s.lineTo(0.52 * scale * inset, -0.46 * scale * inset);
  s.lineTo(1.28 * scale * inset, -0.62 * scale * inset);
  s.lineTo(0.98 * scale * inset, -0.2 * scale * inset);
  s.lineTo(1.78 * scale * inset, 0.04 * scale * inset);
  s.lineTo(1.18 * scale * inset, 0.34 * scale * inset);
  s.lineTo(1.62 * scale * inset, 0.78 * scale * inset);
  s.lineTo(0.8 * scale * inset, 0.58 * scale * inset);
  s.lineTo(1.02 * scale * inset, 1.05 * scale * inset);
  s.lineTo(0.42 * scale * inset, 0.72 * scale * inset);
  s.lineTo(0.2 * scale * inset, 0.96 * scale * inset);
  s.lineTo(0, 0.48 * scale * inset);
  s.closePath();

  const depth = (innerCore ? 0.28 : 0.19) * scale;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: (innerCore ? 0.05 : 0.09) * scale,
    bevelSize: (innerCore ? 0.04 : 0.08) * scale,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(Math.PI / 2);
  return sculptGeo(geo, (v) => {
    // Taper fin edge slightly thinner toward jagged outer tips
    const distBack = Math.max(0, -v.z / Math.max(0.1, scale));
    v.x *= Math.max(0.42, 1 - distBack * 0.28);
  });
}

function createVentralPlateGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  s.moveTo(-hw * 0.76, -hh);
  s.quadraticCurveTo(0, -hh * 1.28, hw * 0.76, -hh);
  s.lineTo(hw, 0);
  s.quadraticCurveTo(hw * 0.85, hh, 0, hh * 0.94);
  s.quadraticCurveTo(-hw * 0.85, hh, -hw, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: height * 0.18,
    bevelSize: height * 0.13,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return sculptGeo(geo, (v) => {
    const xNorm = v.x / Math.max(0.1, hw);
    v.z -= xNorm * xNorm * depth * 0.76;
  });
}

export function createGodzillaRig(isSoftwareGl: boolean): GodzillaRig {
  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const disposablesTex: THREE.Texture[] = [];

  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };

  const { map: skinMap, bumpMap: skinBump, roughnessMap: skinRough } =
    createGodzillaSkinTextures(isSoftwareGl ? 2 : 8);
  disposablesTex.push(skinMap, skinBump, skinRough);

  const skinMat = trackM(
    new THREE.MeshStandardMaterial({
      map: skinMap,
      bumpMap: skinBump,
      bumpScale: 0.58,
      roughnessMap: skinRough,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const bellyMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x323d49,
      bumpMap: skinBump,
      bumpScale: 0.34,
      roughness: 0.72,
      metalness: 0.14,
    })
  );
  const clawMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0x151922,
      roughness: 0.24,
      metalness: 0.25,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    })
  );
  const teethMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xf6f3ea,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.72,
    })
  );
  const eyeIrisMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.5,
      roughness: 0.12,
    })
  );
  const pupilMat = trackM(
    new THREE.MeshStandardMaterial({ color: 0x030712, roughness: 0.08 })
  );
  const corneaMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1.0,
    })
  );
  const gillGlowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.38,
      roughness: 0.32,
    })
  );
  const throatMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.7,
      roughness: 0.32,
    })
  );
  const gumMat = trackM(
    new THREE.MeshStandardMaterial({ color: 0x4c1d28, roughness: 0.5, metalness: 0.05 })
  );

  const root = new THREE.Group();
  root.name = 'godzilla';

  // Soft Grounding Contact Shadow Disc
  const shadowGeo = trackG(new THREE.CircleGeometry(7.2, 32));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x04070d,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.09;
  root.add(shadowDisc);

  // Master Pelvis Anchor (~28 units tall kaiju)
  const hipPivot = new THREE.Group();
  hipPivot.position.set(0, 11.4, 0);
  root.add(hipPivot);

  const pelvisGeo = sculptGeo(new THREE.SphereGeometry(4.65, 28, 22), (v) => {
    v.x *= 1.08;
    v.y *= 1.12;
    v.z *= 1.2;
    if (v.z < 0 && Math.abs(v.x) < 1.3) v.z -= 0.5 * (1 - Math.abs(v.x) / 1.3);
    if (v.y < 0) v.x *= 1.1;
  });
  const pelvis = new THREE.Mesh(trackG(pelvisGeo), skinMat);
  pelvis.castShadow = !isSoftwareGl;
  pelvis.receiveShadow = true;
  hipPivot.add(pelvis);

  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 2.0, 0.35);
  hipPivot.add(spinePivot);

  // Muscular Torso + Broad Pectoral Armor + Hunched Dorsal Spine
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(4.35, 0.6),
    new THREE.Vector2(4.55, 2.3),
    new THREE.Vector2(4.05, 4.5),
    new THREE.Vector2(4.52, 6.7),
    new THREE.Vector2(3.98, 8.5),
    new THREE.Vector2(2.92, 9.7),
    new THREE.Vector2(0.0, 10.1),
  ];
  const torsoGeo = sculptGeo(new THREE.LatheGeometry(torsoProfile, 30), (v) => {
    const hNorm = THREE.MathUtils.clamp(v.y / 10.1, 0, 1);
    v.x *= 1.1 + Math.sin(hNorm * Math.PI) * 0.1;
    v.z *= 1.14;
    v.z += hNorm * 2.05;
    // Broad sculpted pectoral chest swells + central sternum groove
    if (hNorm > 0.52 && hNorm < 0.9 && v.z > 1.0) {
      const pecWave = Math.sin(((hNorm - 0.52) / 0.38) * Math.PI);
      const sidePec = Math.sin(THREE.MathUtils.clamp(Math.abs(v.x) / 3.8, 0, 1) * Math.PI);
      v.z += pecWave * (0.45 + sidePec * 0.45);
    }
    if (v.z < 0 && Math.abs(v.x) < 1.45) {
      v.z -= 0.62 * (1 - Math.abs(v.x) / 1.45);
    }
  });
  const torso = new THREE.Mesh(trackG(torsoGeo), skinMat);
  torso.castShadow = !isSoftwareGl;
  torso.receiveShadow = true;
  spinePivot.add(torso);

  // 8 Sculpted Interlocking Ventral Armor Plates
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const w = THREE.MathUtils.lerp(4.75, 3.25, t) + Math.sin(t * Math.PI) * 0.55;
    const plateGeo = createVentralPlateGeometry(w, 1.08, 0.76);
    const plate = new THREE.Mesh(trackG(plateGeo), bellyMat);
    plate.position.set(0, 0.75 + i * 1.12, 3.68 + t * 1.5 - Math.pow(t - 0.45, 2) * 0.62);
    plate.rotation.x = 0.25 - t * 0.14;
    plate.castShadow = !isSoftwareGl;
    spinePivot.add(plate);
  }

  // Heavy Hunched Trapezius & Shoulder Deltoid Caps
  const shoulderGeo = sculptGeo(new THREE.SphereGeometry(3.95, 22, 16), (v) => {
    v.x *= 1.32;
    v.y *= 0.76;
    v.z *= 1.0;
    if (v.y > 0) v.z -= v.y * 0.2;
  });
  const shoulders = new THREE.Mesh(trackG(shoulderGeo), skinMat);
  shoulders.position.set(0, 8.3, 1.6);
  shoulders.castShadow = !isSoftwareGl;
  spinePivot.add(shoulders);

  // Thick Ridged Neck + Glowing Thermal Gills
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 8.75, 2.08);
  spinePivot.add(neckPivot);

  const neckProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(3.22, 0.3),
    new THREE.Vector2(2.82, 1.8),
    new THREE.Vector2(2.48, 3.3),
    new THREE.Vector2(2.18, 4.55),
    new THREE.Vector2(0.0, 4.85),
  ];
  const neckGeo = sculptGeo(new THREE.LatheGeometry(neckProfile, 26), (v) => {
    const h = v.y / 4.85;
    v.z += h * 1.4;
    v.x *= 1.05;
    if (v.z > 1.15) {
      v.z += Math.sin(v.y * 4.8) * 0.14;
    }
  });
  const neck = new THREE.Mesh(trackG(neckGeo), skinMat);
  neck.castShadow = !isSoftwareGl;
  neckPivot.add(neck);

  // 4 Sculpted Armored Gill Folds + Glowing Interior Thermal Gill Slits
  for (let g = 0; g < 4; g++) {
    const gy = 0.9 + g * 0.85;
    const gz = 0.48 + g * 0.26;
    const gw = 2.6 - g * 0.18;
    [-1, 1].forEach((side) => {
      const gillFold = new THREE.Mesh(
        trackG(new THREE.TorusGeometry(0.78, 0.2, 8, 16, Math.PI * 0.72)),
        skinMat
      );
      gillFold.position.set(side * gw, gy, gz);
      gillFold.rotation.y = side * (Math.PI * 0.46);
      gillFold.rotation.z = side * 0.25;
      neckPivot.add(gillFold);

      const gillSlit = new THREE.Mesh(
        trackG(new THREE.TorusGeometry(0.74, 0.08, 6, 14, Math.PI * 0.64)),
        gillGlowMat
      );
      gillSlit.position.set(side * (gw - 0.06), gy - 0.04, gz - 0.08);
      gillSlit.rotation.y = side * (Math.PI * 0.46);
      gillSlit.rotation.z = side * 0.25;
      neckPivot.add(gillSlit);
    });
  }

  // High-Detail Reptilian-Ursine Kaiju Skull & Articulated Jaw
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 4.5, 1.68);
  neckPivot.add(headPivot);

  const skullGeo = sculptGeo(new THREE.SphereGeometry(2.08, 34, 24), (v) => {
    if (v.z > 0) {
      const sn = v.z / 2.08;
      v.z *= 1.88;
      v.x *= 1.0 - sn * 0.43;
      v.y *= 1.0 - sn * 0.26;
    } else {
      v.z *= 1.08;
      v.x *= 1.1;
    }
    if (v.y < -0.22) v.y = -0.22 + (v.y + 0.22) * 0.22;
    // Heavy furrowed brow crests overhanging deep eye sockets
    if (v.z > 0.55 && v.z < 2.25 && v.y > 0.38 && Math.abs(v.x) > 0.6) {
      v.x += Math.sign(v.x) * 0.34;
      v.y += 0.3;
    }
    // Flared crocodilian snout nostrils + nasal bridge ridge
    if (v.z > 2.75 && v.y > 0.14 && Math.abs(v.x) > 0.24 && Math.abs(v.x) < 0.72) {
      v.y += 0.2;
      v.x += Math.sign(v.x) * 0.14;
    }
    if (v.y > 0.75 && Math.abs(v.x) < 0.5) {
      v.y += 0.18 * Math.sin(v.z * 3.8);
    }
  });
  const cranium = new THREE.Mesh(trackG(skullGeo), skinMat);
  cranium.position.set(0, 0.56, 0.72);
  cranium.castShadow = !isSoftwareGl;
  headPivot.add(cranium);

  // Small Armored Crown Osteoderm Ridges on Skull Back
  for (let k = 0; k < 3; k++) {
    const crownSpike = new THREE.Mesh(
      trackG(createDorsalFinGeometry(0.62 - k * 0.1, false)),
      bellyMat
    );
    crownSpike.position.set(0, 1.82 - k * 0.14, -0.35 + k * 0.55);
    crownSpike.rotation.x = -0.65;
    headPivot.add(crownSpike);
  }

  // Masseter Cheek Muscles, Heavy Brow Horns & Multi-Layered Eyes
  [-1, 1].forEach((side) => {
    const cheek = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.98, 16, 12)), skinMat);
    cheek.scale.set(0.7, 0.88, 1.38);
    cheek.position.set(side * 1.5, 0.14, 0.58);
    cheek.rotation.y = side * 0.2;
    headPivot.add(cheek);

    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.9, 1.42, 0.45),
      new THREE.Vector3(side * 1.3, 1.5, 1.4),
      new THREE.Vector3(side * 0.94, 1.2, 2.4),
    ]);
    const browRidge = new THREE.Mesh(
      trackG(new THREE.TubeGeometry(browCurve, 14, 0.28, 8, false)),
      skinMat
    );
    headPivot.add(browRidge);

    const eyeSocket = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.36, 14, 10)), clawMat);
    eyeSocket.position.set(side * 1.18, 0.98, 2.02);
    eyeSocket.scale.set(0.64, 0.74, 1.12);
    headPivot.add(eyeSocket);

    const iris = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.25, 14, 10)), eyeIrisMat);
    iris.position.set(side * 1.25, 0.98, 2.06);
    iris.scale.set(0.56, 0.72, 1.0);
    headPivot.add(iris);

    const pupil = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.14, 10, 8)), pupilMat);
    pupil.position.set(side * 1.31, 0.98, 2.08);
    pupil.scale.set(0.35, 1.18, 0.42);
    headPivot.add(pupil);

    const cornea = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.27, 14, 10)), corneaMat);
    cornea.position.set(side * 1.27, 0.98, 2.07);
    cornea.scale.set(0.56, 0.74, 1.04);
    headPivot.add(cornea);
  });

  // Glowing Throat Core + Upper Palate + 13 Curved Upper Fangs
  const throatGlow = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.98, 16, 12)), throatMat);
  throatGlow.position.set(0, -0.02, 1.38);
  throatGlow.scale.set(0.95, 0.74, 1.32);
  headPivot.add(throatGlow);

  const upperGum = new THREE.Mesh(
    trackG(new THREE.TorusGeometry(1.02, 0.14, 8, 18, Math.PI * 1.25)),
    gumMat
  );
  upperGum.rotation.x = Math.PI / 2;
  upperGum.rotation.z = -Math.PI * 0.125;
  upperGum.position.set(0, -0.06, 2.1);
  upperGum.scale.set(0.95, 1.9, 1);
  headPivot.add(upperGum);

  const upperToothGeo = trackG(createCurvedClawGeo(0.105, 0.5));
  for (let i = -6; i <= 6; i++) {
    const t = i / 6;
    const ang = t * 1.22;
    const tx = Math.sin(ang) * 0.96;
    const tz = 1.65 + Math.cos(ang) * 2.22;
    const tooth = new THREE.Mesh(upperToothGeo, teethMat);
    const scaleY = Math.abs(i) === 2 ? 1.24 : Math.abs(i) <= 3 ? 1.06 : 0.85 - Math.abs(t) * 0.25;
    tooth.scale.set(scaleY, scaleY, scaleY);
    tooth.position.set(tx, -0.1, tz);
    tooth.rotation.x = Math.PI * 0.96;
    tooth.rotation.y = ang * 0.35;
    headPivot.add(tooth);
  }

  // Articulated Sculpted Lower Jaw + Muscular Tongue + 11 Lower Fangs
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.22, 0.65);
  headPivot.add(jawPivot);

  const jawGeo = sculptGeo(new THREE.SphereGeometry(1.65, 26, 18), (v) => {
    if (v.y > 0) v.y *= 0.22;
    v.y *= 0.58;
    if (v.z > 0) {
      const sz = v.z / 1.65;
      v.z *= 2.02;
      v.x *= 0.95 - sz * 0.4;
    } else {
      v.z *= 0.88;
    }
    if (v.z > 2.5 && v.y < -0.15) v.y -= 0.16;
  });
  const lowerJaw = new THREE.Mesh(trackG(jawGeo), skinMat);
  lowerJaw.position.set(0, -0.28, 0.55);
  lowerJaw.castShadow = !isSoftwareGl;
  jawPivot.add(lowerJaw);

  const tongueGeo = sculptGeo(new THREE.SphereGeometry(0.78, 16, 10), (v) => {
    v.x *= 0.72;
    v.y *= 0.22;
    v.z *= 2.15;
  });
  const tongue = new THREE.Mesh(trackG(tongueGeo), gumMat);
  tongue.position.set(0, -0.06, 1.55);
  jawPivot.add(tongue);

  const lowerToothGeo = trackG(createCurvedClawGeo(0.095, 0.44));
  for (let i = -5; i <= 5; i++) {
    const t = i / 5;
    const ang = t * 1.14;
    const tooth = new THREE.Mesh(lowerToothGeo, teethMat);
    const s = Math.abs(i) <= 2 ? 1.08 : 0.8 - Math.abs(t) * 0.2;
    tooth.scale.set(s, s, s);
    tooth.position.set(Math.sin(ang) * 0.84, 0.04, 1.1 + Math.cos(ang) * 2.1);
    tooth.rotation.x = -0.12;
    tooth.rotation.y = ang * 0.35;
    jawPivot.add(tooth);
  }

  // Atomic Charge Core & Helical Atomic Breath Beam
  const mouthOrigin = new THREE.Group();
  mouthOrigin.position.set(0, -0.04, 2.6);
  headPivot.add(mouthOrigin);

  const chargeOrb = new THREE.Mesh(
    trackG(new THREE.SphereGeometry(1.2, 16, 14)),
    trackM(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0 }))
  );
  mouthOrigin.add(chargeOrb);

  const beamGroup = new THREE.Group();
  beamGroup.visible = false;
  mouthOrigin.add(beamGroup);

  const beamCoreGeo = trackG(new THREE.CylinderGeometry(0.36, 0.72, 1, 14));
  beamCoreGeo.rotateX(Math.PI / 2);
  beamCoreGeo.translate(0, 0, 0.5);
  const beamCore = new THREE.Mesh(beamCoreGeo, trackM(new THREE.MeshBasicMaterial({ color: 0xffffff })));

  const beamMidGeo = trackG(new THREE.CylinderGeometry(0.98, 1.78, 1, 16));
  beamMidGeo.rotateX(Math.PI / 2);
  beamMidGeo.translate(0, 0, 0.5);
  const beamMid = new THREE.Mesh(
    beamMidGeo,
    trackM(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8, depthWrite: false }))
  );

  const beamOuterGeo = trackG(new THREE.CylinderGeometry(1.82, 3.0, 1, 16));
  beamOuterGeo.rotateX(Math.PI / 2);
  beamOuterGeo.translate(0, 0, 0.5);
  const beamOuter = new THREE.Mesh(
    beamOuterGeo,
    trackM(new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.34, depthWrite: false }))
  );

  const helixPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    const rad = 0.62 + t * 0.95;
    const ang = t * Math.PI * 10;
    helixPts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, t));
  }
  const helixGeo = trackG(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 52, 0.14, 6, false));
  const beamHelix = new THREE.Mesh(
    helixGeo,
    trackM(new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.9, depthWrite: false }))
  );
  beamGroup.add(beamCore, beamMid, beamOuter, beamHelix);

  // Roar Shockwave Ring + Ground Beam Impact Scorch Flare
  const roarRingMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const roarRing = new THREE.Mesh(trackG(new THREE.RingGeometry(1.2, 2.2, 32)), roarRingMat);
  roarRing.position.set(0, 0, 3.45);
  headPivot.add(roarRing);

  const groundImpactFlareMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const groundImpactFlare = new THREE.Mesh(
    trackG(new THREE.RingGeometry(0.8, 3.8, 32)),
    groundImpactFlareMat
  );
  groundImpactFlare.rotation.x = -Math.PI / 2;
  groundImpactFlare.visible = false;
  root.add(groundImpactFlare);

  // Muscular Arms w/ Deltoid Shoulders, Forearms & 4 Curved Clawed Fingers
  const buildArm = (side: -1 | 1) => {
    const shoulderPiv = new THREE.Group();
    shoulderPiv.position.set(side * 4.35, 7.65, 1.8);
    spinePivot.add(shoulderPiv);

    const deltoid = new THREE.Mesh(trackG(new THREE.SphereGeometry(1.48, 14, 12)), skinMat);
    deltoid.scale.set(0.95, 1.1, 1.05);
    shoulderPiv.add(deltoid);

    const upperProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.32, 0.3),
      new THREE.Vector2(1.42, 1.6),
      new THREE.Vector2(1.08, 3.2),
      new THREE.Vector2(0.9, 3.95),
      new THREE.Vector2(0.0, 4.15),
    ];
    const upperGeo = trackG(new THREE.LatheGeometry(upperProfile, 16));
    upperGeo.rotateX(Math.PI);
    const upperArm = new THREE.Mesh(upperGeo, skinMat);
    upperArm.position.set(side * 0.36, 0.2, 0.12);
    upperArm.rotation.x = -0.58;
    upperArm.rotation.z = side * 0.26;
    upperArm.castShadow = !isSoftwareGl;
    shoulderPiv.add(upperArm);

    const elbowPiv = new THREE.Group();
    elbowPiv.position.set(side * 1.12, -3.2, 2.08);
    shoulderPiv.add(elbowPiv);

    const forearmProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.98, 0.3),
      new THREE.Vector2(1.12, 1.15),
      new THREE.Vector2(0.86, 2.6),
      new THREE.Vector2(0.76, 3.3),
      new THREE.Vector2(0.0, 3.45),
    ];
    const forearmGeo = trackG(new THREE.LatheGeometry(forearmProfile, 16));
    forearmGeo.rotateX(Math.PI * 0.45);
    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.castShadow = !isSoftwareGl;
    elbowPiv.add(forearm);

    const palm = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.85, 12, 10)), skinMat);
    palm.scale.set(1.02, 0.66, 1.18);
    palm.position.set(0, -0.52, 3.2);
    elbowPiv.add(palm);

    const fingerClawGeo = trackG(createCurvedClawGeo(0.2, 1.3));
    for (let c = -1; c <= 2; c++) {
      const finger = new THREE.Mesh(trackG(new THREE.CapsuleGeometry(0.18, 0.48, 4, 8)), skinMat);
      finger.position.set((c - 0.5) * 0.38, -0.58, 3.7);
      finger.rotation.x = Math.PI * 0.48;
      elbowPiv.add(finger);

      const claw = new THREE.Mesh(fingerClawGeo, clawMat);
      claw.position.set((c - 0.5) * 0.38, -0.78, 3.96);
      claw.rotation.x = Math.PI * 0.68;
      elbowPiv.add(claw);
    }

    return { shoulderPiv, elbowPiv };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Heavy Sculpted Pillar Legs w/ Knee Armor Plates & 4-Toed Feet
  const buildLeg = (side: -1 | 1) => {
    const legHip = new THREE.Group();
    legHip.position.set(side * 3.0, 0.35, 0.25);
    hipPivot.add(legHip);

    const thighProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(2.75, 0.6),
      new THREE.Vector2(2.96, 2.55),
      new THREE.Vector2(2.55, 4.7),
      new THREE.Vector2(1.98, 6.3),
      new THREE.Vector2(0.0, 6.6),
    ];
    const thighGeo = sculptGeo(new THREE.LatheGeometry(thighProfile, 22), (v) => {
      v.z *= 1.18;
    });
    thighGeo.rotateX(Math.PI);
    const thigh = new THREE.Mesh(trackG(thighGeo), skinMat);
    thigh.position.set(side * 0.4, 0.1, 0.16);
    thigh.rotation.x = -0.2;
    thigh.castShadow = !isSoftwareGl;
    legHip.add(thigh);

    const kneePiv = new THREE.Group();
    kneePiv.position.set(side * 0.48, -5.95, 0.88);
    legHip.add(kneePiv);

    // Sculpted Armored Knee Cap Osteoderm
    const kneeArmor = new THREE.Mesh(trackG(new THREE.SphereGeometry(1.1, 12, 10)), bellyMat);
    kneeArmor.scale.set(0.95, 1.15, 0.72);
    kneeArmor.position.set(0, 0.25, 1.68);
    kneePiv.add(kneeArmor);

    const shinProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.96, 0.3),
      new THREE.Vector2(2.22, 1.85),
      new THREE.Vector2(1.92, 4.0),
      new THREE.Vector2(2.35, 5.25),
      new THREE.Vector2(0.0, 5.5),
    ];
    const shinGeo = trackG(new THREE.LatheGeometry(shinProfile, 18));
    shinGeo.rotateX(Math.PI);
    const shin = new THREE.Mesh(shinGeo, skinMat);
    shin.rotation.x = 0.12;
    shin.castShadow = !isSoftwareGl;
    kneePiv.add(shin);

    const footGeo = sculptGeo(new THREE.SphereGeometry(2.42, 20, 14), (v) => {
      v.y *= 0.48;
      v.z *= 1.4;
      if (v.y < -0.3) v.y = -0.36;
    });
    const foot = new THREE.Mesh(trackG(footGeo), skinMat);
    foot.position.set(0, -5.05, 0.36);
    foot.castShadow = !isSoftwareGl;
    kneePiv.add(foot);

    const toeClawGeo = trackG(createCurvedClawGeo(0.36, 1.8));
    for (let t = -1; t <= 2; t++) {
      const spread = (t - 0.5) * 0.24;
      const toeX = (t - 0.5) * 0.94;
      const toe = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.68, 12, 8)), skinMat);
      toe.scale.set(0.86, 0.66, 1.68);
      toe.position.set(toeX, -5.18, 2.2);
      toe.rotation.y = spread;
      kneePiv.add(toe);

      const claw = new THREE.Mesh(toeClawGeo, clawMat);
      claw.position.set(toeX + Math.sin(spread) * 0.78, -5.15, 2.8);
      claw.rotation.set(Math.PI * 0.44, spread, 0);
      kneePiv.add(claw);
    }

    return { legHip, kneePiv };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // 7-Segment Continuous Whip-Tapered Tail w/ Lateral Osteoderms
  const tailJoints: THREE.Group[] = [];
  let parentTail: THREE.Object3D = hipPivot;
  const tailSegConfigs = [
    { pos: [0, -1.65, -3.15], rTop: 3.4, rBot: 2.6, len: 5.4 },
    { pos: [0, -0.45, -4.6], rTop: 2.68, rBot: 2.02, len: 5.0 },
    { pos: [0, 0.15, -4.3], rTop: 2.08, rBot: 1.5, len: 4.7 },
    { pos: [0, 0.35, -4.0], rTop: 1.55, rBot: 1.05, len: 4.4 },
    { pos: [0, 0.42, -3.7], rTop: 1.08, rBot: 0.68, len: 4.0 },
    { pos: [0, 0.42, -3.4], rTop: 0.7, rBot: 0.36, len: 3.6 },
    { pos: [0, 0.36, -3.0], rTop: 0.38, rBot: 0.14, len: 3.2 },
  ];
  tailSegConfigs.forEach((cfg, idx) => {
    const joint = new THREE.Group();
    joint.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    parentTail.add(joint);

    const prof = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(cfg.rTop, 0.25),
      new THREE.Vector2((cfg.rTop + cfg.rBot) * 0.52, cfg.len * 0.5),
      new THREE.Vector2(cfg.rBot, cfg.len * 0.94),
      new THREE.Vector2(0.0, cfg.len),
    ];
    const segGeo = sculptGeo(new THREE.LatheGeometry(prof, 18), (v) => {
      v.x *= 0.94;
      v.z *= 1.06;
    });
    segGeo.rotateX(-Math.PI * 0.48);
    const mesh = new THREE.Mesh(trackG(segGeo), skinMat);
    mesh.position.set(0, 0, 0.4);
    mesh.castShadow = !isSoftwareGl;
    joint.add(mesh);

    if (idx < 5) {
      [-1, 1].forEach((side) => {
        const osteo = new THREE.Mesh(
          trackG(new THREE.ConeGeometry(cfg.rBot * 0.24, cfg.rBot * 0.45, 5)),
          bellyMat
        );
        osteo.position.set(side * cfg.rTop * 0.88, 0.15, -cfg.len * 0.45);
        osteo.rotation.z = -side * Math.PI * 0.45;
        joint.add(osteo);
      });
    }

    tailJoints.push(joint);
    parentTail = joint;
  });

  // Dual-Layered Jagged Coral Dorsal Plates ordered TAIL-TO-NECK
  const platesTailToNeck: Array<{ mat: THREE.MeshStandardMaterial }> = [];
  const addDorsalPlate = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    rotX = -0.35,
    rotZ = 0
  ) => {
    const outerGeo = trackG(createDorsalFinGeometry(scale, false));
    const innerGeo = trackG(createDorsalFinGeometry(scale, true));

    const outerMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0x16202a,
        bumpMap: skinBump,
        bumpScale: 0.2,
        roughness: 0.44,
        metalness: 0.26,
      })
    );
    const innerMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0x0c4a6e,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
        roughness: 0.18,
        metalness: 0.12,
      })
    );

    const plateGroup = new THREE.Group();
    plateGroup.position.set(x, y, z);
    plateGroup.rotation.set(rotX, 0, rotZ);

    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    outerMesh.castShadow = !isSoftwareGl;
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.z = -0.05 * scale;
    plateGroup.add(outerMesh, innerMesh);
    parent.add(plateGroup);

    platesTailToNeck.push({ mat: innerMat });
  };

  addDorsalPlate(tailJoints[5], 0, 0.42, -1.2, 0.52, -0.16);
  addDorsalPlate(tailJoints[4], 0, 0.65, -1.6, 0.78, -0.18);
  addDorsalPlate(tailJoints[3], 0, 0.98, -1.8, 1.06, -0.22);
  addDorsalPlate(tailJoints[2], 0, 1.4, -2.1, 1.4, -0.26);
  addDorsalPlate(tailJoints[1], 0, 1.9, -2.2, 1.84, -0.28);
  addDorsalPlate(tailJoints[0], 0, 2.42, -2.4, 2.3, -0.3);

  const spinePlateRows = [
    { y: 1.0, z: -3.25, s: 2.85, flankS: 1.72, flankX: 1.76 },
    { y: 3.15, z: -2.85, s: 3.7, flankS: 2.22, flankX: 2.06 },
    { y: 5.45, z: -2.15, s: 3.45, flankS: 2.04, flankX: 1.95 },
    { y: 7.45, z: -1.35, s: 2.65, flankS: 1.56, flankX: 1.62 },
  ];
  spinePlateRows.forEach((row) => {
    addDorsalPlate(spinePivot, -row.flankX, row.y, row.z + 0.35, row.flankS, -0.4, 0.34);
    addDorsalPlate(spinePivot, row.flankX, row.y, row.z + 0.35, row.flankS, -0.4, -0.34);
    addDorsalPlate(spinePivot, 0, row.y, row.z, row.s, -0.42, 0);
  });

  addDorsalPlate(neckPivot, 0, 1.15, -1.65, 1.92, -0.48);
  addDorsalPlate(neckPivot, 0, 2.95, -1.1, 1.46, -0.54);

  const rig: GodzillaRig = {
    id: 'godzilla',
    root,
    state: 'walk',
    triggerAction: () => {},
    update: () => {},
    dispose: () => {
      disposablesGeo.forEach((g) => g.dispose());
      disposablesMat.forEach((m) => m.dispose());
      disposablesTex.forEach((t) => t.dispose());
    },
  };

  let stateTimer = 0;
  let cycleTimer = 6.5;
  let roamAngle = 0.6;
  let stepSignPrev = 1;
  let beamDamageCooldown = 0;
  const _beamOrigin = new THREE.Vector3();
  const _beamDir = new THREE.Vector3();
  const _hitPt = new THREE.Vector3();
  const _localHit = new THREE.Vector3();

  rig.triggerAction = (action = 'atomic') => {
    stateTimer = 0;
    rig.state = action === 'roar' ? 'roar' : 'charge';
  };

  rig.update = (dt, elapsed, ctx) => {
    stateTimer += dt;
    cycleTimer -= dt;
    const bt = ctx.battleTarget ?? null;

    if (rig.state === 'walk' && cycleTimer <= 0) {
      rig.state = 'charge';
      stateTimer = 0;
      cycleTimer = bt ? 4.2 : 11.5;
    } else if (rig.state === 'roar' && stateTimer > 2.4) {
      rig.state = 'walk';
      stateTimer = 0;
    } else if (rig.state === 'charge' && stateTimer > (bt ? 1.15 : 1.7)) {
      rig.state = 'atomic_breath';
      stateTimer = 0;
      beamDamageCooldown = 0;
    } else if (rig.state === 'atomic_breath' && stateTimer > 2.8) {
      rig.state = 'walk';
      stateTimer = 0;
      beamGroup.visible = false;
      groundImpactFlare.visible = false;
    }

    const walkAmp = rig.state === 'walk' ? 1 : 0.1;
    if (bt) {
      const dx = bt.x - root.position.x;
      const dz = bt.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      roamAngle = targetYaw;
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetYaw, 5.5, dt);

      if (rig.state === 'walk' && dist > 13.5) {
        const speed = 5.4;
        root.position.x = THREE.MathUtils.clamp(root.position.x + (dx / dist) * speed * dt, -52, 52);
        root.position.z = THREE.MathUtils.clamp(root.position.z + (dz / dist) * speed * dt, -52, 52);
      } else if (rig.state === 'walk' && dist <= 18 && cycleTimer > 1.2) {
        cycleTimer = Math.min(cycleTimer, 0.8);
      }
    } else if (rig.state === 'walk') {
      const speed = 3.2;
      roamAngle += Math.sin(elapsed * 0.25) * 0.28 * dt;
      const nx = root.position.x + Math.sin(roamAngle) * speed * dt;
      const nz = root.position.z + Math.cos(roamAngle) * speed * dt;
      if (Math.hypot(nx, nz) > 54) {
        roamAngle += Math.PI * 0.75;
      } else {
        root.position.x = nx;
        root.position.z = nz;
      }
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, roamAngle, 4, dt);
    }

    const gaitT = elapsed * 2.3;
    const stepSin = Math.sin(gaitT);
    if (rig.state === 'walk' && stepSin * stepSignPrev < 0) {
      stepSignPrev = stepSin >= 0 ? 1 : -1;
      ctx.onStepShake?.(0.24);
    }

    legL.legHip.rotation.x = stepSin * 0.42 * walkAmp;
    legR.legHip.rotation.x = -stepSin * 0.42 * walkAmp;
    legL.kneePiv.rotation.x = Math.max(0, -stepSin) * 0.35 * walkAmp;
    legR.kneePiv.rotation.x = Math.max(0, stepSin) * 0.35 * walkAmp;

    hipPivot.position.y = 11.4 + Math.abs(Math.cos(gaitT)) * 0.55 * walkAmp;
    hipPivot.rotation.z = Math.cos(gaitT) * 0.045 * walkAmp;

    tailJoints.forEach((joint, idx) => {
      joint.rotation.y = Math.sin(elapsed * 1.9 - idx * 0.52) * (0.1 + idx * 0.035);
      joint.rotation.x = Math.cos(elapsed * 1.4 - idx * 0.42) * 0.032;
    });

    let targetJaw = 0.05 + Math.sin(elapsed * 1.5) * 0.04;
    let targetSpineX = 0;
    let targetNeckX = Math.sin(elapsed * 0.8) * 0.06;
    let targetHeadY = Math.sin(elapsed * 0.65) * 0.22;

    if (rig.state === 'roar') {
      const env = Math.sin((stateTimer / 2.4) * Math.PI);
      targetSpineX = -0.22 * env;
      targetNeckX = -0.18 * env;
      targetJaw = 0.66 * env;
      targetHeadY = Math.sin(stateTimer * 9) * 0.14;
      armL.shoulderPiv.rotation.z = -0.35 * env;
      armR.shoulderPiv.rotation.z = 0.35 * env;
      gillGlowMat.emissiveIntensity = 0.9 + env * 1.9;
      roarRingMat.opacity = Math.max(0, (1 - (stateTimer % 0.8) / 0.8) * 0.65);
      roarRing.scale.setScalar(1 + (stateTimer % 0.8) * 9.5);
      groundImpactFlare.visible = false;
    } else if (rig.state === 'charge') {
      const p = Math.min(1, stateTimer / 1.7);
      targetSpineX = -0.16 * p;
      targetNeckX = -0.12 * p;
      targetJaw = 0.38 * p;
      chargeOrb.scale.setScalar(0.3 + p * 1.3);
      (chargeOrb.material as THREE.MeshBasicMaterial).opacity = p * 0.92;
      throatMat.emissiveIntensity = 0.9 + p * 3.8;
      gillGlowMat.emissiveIntensity = 0.5 + p * 3.4;
      roarRingMat.opacity = 0;
      groundImpactFlare.visible = false;
    } else if (rig.state === 'atomic_breath') {
      targetSpineX = 0.14;
      targetNeckX = 0.18;
      targetJaw = 0.68;
      targetHeadY = Math.sin(stateTimer * 2.2) * 0.28;
      chargeOrb.scale.setScalar(1.36 + Math.sin(stateTimer * 26) * 0.2);
      (chargeOrb.material as THREE.MeshBasicMaterial).opacity = 0.96;
      throatMat.emissiveIntensity = 4.8;
      gillGlowMat.emissiveIntensity = 4.0;

      mouthOrigin.getWorldPosition(_beamOrigin);
      if (bt) {
        _hitPt.set(bt.x, Math.max(1.5, bt.y + 4.5), bt.z);
        _beamDir.subVectors(_hitPt, _beamOrigin);
        const beamLen = THREE.MathUtils.clamp(_beamDir.length(), 8, 56);
        _beamDir.normalize();
        _hitPt.copy(_beamOrigin).addScaledVector(_beamDir, beamLen);
        beamGroup.visible = true;
        beamGroup.lookAt(_hitPt);
        const pulse = 0.92 + Math.sin(elapsed * 34) * 0.15;
        beamGroup.scale.set(pulse, pulse, beamLen);
      } else {
        mouthOrigin.getWorldDirection(_beamDir);
        _beamDir.y = -0.34;
        _beamDir.normalize();

        const tDist = _beamOrigin.y / Math.max(0.15, -_beamDir.y);
        const beamLen = THREE.MathUtils.clamp(tDist, 18, 52);
        _hitPt.copy(_beamOrigin).addScaledVector(_beamDir, beamLen);

        beamGroup.visible = true;
        beamGroup.lookAt(_hitPt);
        const pulse = 0.92 + Math.sin(elapsed * 34) * 0.15;
        beamGroup.scale.set(pulse, pulse, beamLen);
      }
      beamHelix.rotation.z = elapsed * 14;

      // Ground plasma impact ring tracking the sweep point
      _localHit.copy(_hitPt);
      root.worldToLocal(_localHit);
      groundImpactFlare.visible = true;
      groundImpactFlare.position.set(_localHit.x, 0.16, _localHit.z);
      const flarePulse = 1.0 + Math.sin(elapsed * 28) * 0.35;
      groundImpactFlare.scale.setScalar(flarePulse);
      groundImpactFlareMat.opacity = 0.65 + Math.sin(elapsed * 22) * 0.25;

      beamDamageCooldown -= dt;
      if (beamDamageCooldown <= 0) {
        beamDamageCooldown = 0.24;
        ctx.onAreaDamage?.(_hitPt, 7.5, 95, 20, '#38bdf8');
        ctx.onStepShake?.(0.35);
      }
      roarRingMat.opacity = 0;
    } else {
      armL.shoulderPiv.rotation.z = Math.sin(gaitT) * 0.08;
      armR.shoulderPiv.rotation.z = -Math.sin(gaitT) * 0.08;
      (chargeOrb.material as THREE.MeshBasicMaterial).opacity = 0;
      throatMat.emissiveIntensity = 0.6;
      gillGlowMat.emissiveIntensity = 0.35 + Math.sin(elapsed * 2.1) * 0.15;
      beamGroup.visible = false;
      groundImpactFlare.visible = false;
      roarRingMat.opacity = 0;
    }

    spinePivot.rotation.x = THREE.MathUtils.damp(spinePivot.rotation.x, targetSpineX, 7, dt);
    neckPivot.rotation.x = THREE.MathUtils.damp(neckPivot.rotation.x, targetNeckX, 7, dt);
    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, targetHeadY, 6, dt);
    jawPivot.rotation.x = THREE.MathUtils.damp(jawPivot.rotation.x, targetJaw, 10, dt);

    const count = platesTailToNeck.length;
    for (let i = 0; i < count; i++) {
      const p = platesTailToNeck[i];
      let targetGlow = 0.3 + Math.sin(elapsed * 2.2 - i * 0.3) * 0.12;
      if (rig.state === 'charge') {
        const threshold = (stateTimer / 1.55) * count;
        targetGlow = i <= threshold ? 4.6 : 0.35;
      } else if (rig.state === 'atomic_breath') {
        targetGlow = 4.6 + Math.sin(elapsed * 24 + i) * 0.8;
      } else if (rig.state === 'roar') {
        targetGlow = 1.95;
      }
      p.mat.emissiveIntensity = THREE.MathUtils.damp(p.mat.emissiveIntensity, targetGlow, 11, dt);
    }
  };

  return rig;
}
