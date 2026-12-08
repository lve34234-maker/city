import * as THREE from 'three';
import { createDialgaArmorTextures } from '../textures';
import { CreatureVfxContext } from './godzilla';

export type DialgaAnimState = 'walk' | 'idle' | 'roar' | 'roar_of_time';

export interface DialgaRig {
  id: 'dialga';
  root: THREE.Group;
  state: DialgaAnimState;
  triggerAction: (action?: 'roar' | 'roar_of_time') => void;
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

/** Tapered swept-back metallic wing/dorsal blade or head crest matching official Dialga */
function createSleekFinGeometry(length: number, height: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(length * 0.24, height * 0.84);
  s.lineTo(length * 0.72, height);
  s.lineTo(length, height * 0.9);
  s.lineTo(length * 0.68, height * 0.24);
  s.lineTo(length * 0.16, -height * 0.08);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.44,
    bevelSize: thickness * 0.28,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  return sculptGeo(geo, (v) => {
    // Sleek airfoil taper toward trailing edge
    if (v.z < -length * 0.35) {
      const t = Math.min(1, (-v.z - length * 0.35) / (length * 0.65));
      v.x *= 1 - t * 0.55;
    }
  });
}

function createCuirassGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-2.22, 0.8);
  s.quadraticCurveTo(-1.25, 1.38, 0, 1.3);
  s.quadraticCurveTo(1.25, 1.38, 2.22, 0.8);
  s.lineTo(1.9, -0.58);
  s.lineTo(0.88, -1.24);
  s.lineTo(0, -1.38);
  s.lineTo(-0.88, -1.24);
  s.lineTo(-1.9, -0.58);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.28,
    bevelSize: 0.22,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -0.81);
  return sculptGeo(geo, (v) => {
    v.z -= v.x * v.x * 0.125;
  });
}

function createGauntletGreaveGeometry(topR: number, botR: number, height: number): THREE.BufferGeometry {
  const prof = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(topR, 0.15),
    new THREE.Vector2(topR * 0.9, height * 0.32),
    new THREE.Vector2(botR * 0.98, height * 0.78),
    new THREE.Vector2(botR * 1.18, height * 0.96),
    new THREE.Vector2(0.0, height),
  ];
  const geo = new THREE.LatheGeometry(prof, 10);
  geo.rotateX(Math.PI);
  return sculptGeo(geo, (v) => {
    v.z *= 1.18;
    if (v.z > 0 && Math.abs(v.x) < 0.42) {
      v.z += 0.24;
    }
  });
}

function createTalonGeometry(radius: number, length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-radius, 0);
  s.lineTo(0, length);
  s.lineTo(radius, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: radius * 0.92,
    bevelEnabled: true,
    bevelThickness: radius * 0.38,
    bevelSize: radius * 0.22,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -radius * 0.46);
  geo.rotateX(Math.PI * 0.45);
  geo.computeVertexNormals();
  return geo;
}

export function createDialgaRig(isSoftwareGl: boolean): DialgaRig {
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

  const { map: armorMap, bumpMap: armorBump, roughnessMap: armorRough } =
    createDialgaArmorTextures(isSoftwareGl ? 2 : 8);
  disposablesTex.push(armorMap, armorBump, armorRough);

  // Neutral white tint with steel-blue map so brushed steel reads brightly without double-darkening!
  const armorMat = trackM(
    new THREE.MeshPhysicalMaterial({
      map: armorMap,
      bumpMap: armorBump,
      bumpScale: 0.16,
      roughnessMap: armorRough,
      color: 0xffffff,
      metalness: 0.74,
      roughness: 0.24,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      anisotropy: 0.72,
    })
  );
  const darkArmorMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e385c,
      metalness: 0.8,
      roughness: 0.26,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    })
  );
  const cyanMetalMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xb8f3ff,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.34,
      metalness: 0.84,
      roughness: 0.14,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
    })
  );
  const chestGlowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: 0x2563eb,
      emissiveIntensity: 2.35,
      metalness: 0.22,
      roughness: 0.12,
    })
  );
  const diamondGemMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xbfdbfe,
      emissive: 0x2563eb,
      emissiveIntensity: 2.8,
      metalness: 0.1,
      roughness: 0.05,
      clearcoat: 1.0,
      iridescence: 0.75,
      iridescenceIOR: 1.48,
    })
  );
  const eyeMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 2.6,
      roughness: 0.16,
    })
  );
  const pupilMat = trackM(
    new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.1 })
  );

  const root = new THREE.Group();
  root.name = 'dialga';

  // Soft Grounding Contact Shadow
  const shadowGeo = trackG(new THREE.CircleGeometry(4.4, 28));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowDisc = new THREE.Mesh(
    shadowGeo,
    trackM(new THREE.MeshBasicMaterial({ color: 0x04070d, transparent: true, opacity: 0.34, depthWrite: false }))
  );
  shadowDisc.position.y = 0.08;
  root.add(shadowDisc);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 6.2, 0);
  root.add(bodyPivot);

  // Sculpted Sauropod-Dragon Armored Torso
  const torsoProfile = [
    new THREE.Vector2(0.0, -2.85),
    new THREE.Vector2(1.42, -2.42),
    new THREE.Vector2(1.88, -1.15),
    new THREE.Vector2(1.9, 0.52),
    new THREE.Vector2(2.14, 1.85),
    new THREE.Vector2(1.64, 2.7),
    new THREE.Vector2(0.0, 2.95),
  ];
  const torsoGeo = sculptGeo(new THREE.LatheGeometry(torsoProfile, 24), (v) => {
    v.x *= 1.04;
    v.z *= 1.08;
  });
  torsoGeo.rotateX(Math.PI * 0.44);
  const torso = new THREE.Mesh(trackG(torsoGeo), armorMat);
  torso.castShadow = !isSoftwareGl;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Broad V-Shaped Armored Cuirass Breastplate
  const chestPlate = new THREE.Mesh(trackG(createCuirassGeometry()), darkArmorMat);
  chestPlate.position.set(0, 0.94, 2.1);
  chestPlate.rotation.x = -0.26;
  chestPlate.castShadow = !isSoftwareGl;
  bodyPivot.add(chestPlate);

  // Faceted Bezel Setting + Sapphire Time Diamond
  const bezelRing = new THREE.Mesh(trackG(new THREE.OctahedronGeometry(1.06, 0)), cyanMetalMat);
  bezelRing.position.set(0, 0.98, 2.9);
  bezelRing.scale.set(0.96, 1.28, 0.36);
  bodyPivot.add(bezelRing);

  const diamondGeo = trackG(new THREE.OctahedronGeometry(0.86, 0));
  const chestDiamond = new THREE.Mesh(diamondGeo, diamondGemMat);
  chestDiamond.position.set(0, 0.98, 3.08);
  chestDiamond.scale.set(0.84, 1.15, 0.6);
  bodyPivot.add(chestDiamond);

  // Sweeping Cobalt-Blue Energy Vents across Chest & Shoulders
  [-1, 1].forEach((side) => {
    const ventShape = new THREE.Shape();
    ventShape.moveTo(0, -0.18);
    ventShape.quadraticCurveTo(0.78, 0.06, 1.56, 0.42);
    ventShape.lineTo(1.42, 0.74);
    ventShape.quadraticCurveTo(0.68, 0.36, -0.06, 0.18);
    ventShape.closePath();

    const ventGeo = new THREE.ExtrudeGeometry(ventShape, {
      depth: 0.25,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    ventGeo.translate(0, 0, -0.125);
    if (side < 0) ventGeo.scale(-1, 1, 1);

    const stripe = new THREE.Mesh(trackG(ventGeo), chestGlowMat);
    stripe.position.set(side * 0.62, 0.98, 3.02);
    stripe.rotation.y = side * -0.34;
    stripe.rotation.x = -0.18;
    bodyPivot.add(stripe);
  });

  // 3 Iconic Swept-Back Steel-Blue Wing/Dorsal Blades w/ Cyan Trim Seams
  const finConfigs = [
    { y: 2.28, z: -0.15, len: 4.5, h: 2.45, rx: -0.64 },
    { y: 1.82, z: -1.08, len: 4.9, h: 2.08, rx: -0.36 },
    { y: 1.15, z: -1.88, len: 3.95, h: 1.65, rx: -0.1 },
  ];
  finConfigs.forEach((fc) => {
    const fin = new THREE.Mesh(trackG(createSleekFinGeometry(fc.len, fc.h, 0.46)), armorMat);
    fin.position.set(0, fc.y, fc.z);
    fin.rotation.x = fc.rx;
    fin.castShadow = !isSoftwareGl;
    bodyPivot.add(fin);

    const edgeTrim = new THREE.Mesh(
      trackG(createSleekFinGeometry(fc.len * 0.86, fc.h * 0.32, 0.52)),
      cyanMetalMat
    );
    edgeTrim.position.set(0, fc.y - 0.05, fc.z + 0.08);
    edgeTrim.rotation.x = fc.rx;
    bodyPivot.add(edgeTrim);
  });

  // Iconic Left & Right Flank Temporal Gear Collars + 3 Diamond-Tipped Spokes
  [-2.02, 2.02].forEach((sideX) => {
    const flankGroup = new THREE.Group();
    flankGroup.position.set(sideX, 0.35, -0.45);
    bodyPivot.add(flankGroup);

    const crescent = new THREE.Mesh(
      trackG(new THREE.TorusGeometry(1.45, 0.27, 12, 24, Math.PI * 1.18)),
      cyanMetalMat
    );
    crescent.rotation.y = Math.PI / 2;
    crescent.rotation.z = Math.PI * 0.44;
    flankGroup.add(crescent);

    const hub = new THREE.Mesh(
      trackG(new THREE.CylinderGeometry(0.68, 0.74, 0.44, 14)),
      darkArmorMat
    );
    hub.rotation.z = Math.PI / 2;
    flankGroup.add(hub);

    [-0.78, 0.0, 0.74].forEach((pitchAng) => {
      const spokeGroup = new THREE.Group();
      spokeGroup.rotation.x = pitchAng;
      flankGroup.add(spokeGroup);

      const rod = new THREE.Mesh(
        trackG(new THREE.CylinderGeometry(0.11, 0.16, 2.5, 10)),
        cyanMetalMat
      );
      rod.rotation.x = -Math.PI / 2;
      rod.position.set(0, 0, -1.75);
      spokeGroup.add(rod);

      const tip = new THREE.Mesh(diamondGeo, cyanMetalMat);
      tip.position.set(0, 0, -3.14);
      tip.scale.set(0.28, 0.34, 0.82);
      spokeGroup.add(tip);
    });
  });

  // Graceful S-Curved Armored Sauropod Neck + 3 Sculpted Cyan Armor Collars
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 2.05, 1.95);
  bodyPivot.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.1, -0.1),
    new THREE.Vector3(0, 1.2, 0.42),
    new THREE.Vector3(0, 2.6, 0.72),
    new THREE.Vector3(0, 3.75, 0.58),
  ]);
  const neckGeo = sculptGeo(new THREE.TubeGeometry(neckCurve, 22, 1.24, 18, false), (v) => {
    const h = THREE.MathUtils.clamp(v.y / 3.8, 0, 1);
    const taper = THREE.MathUtils.lerp(1.16, 0.74, h);
    v.x *= taper * 0.9;
    // Preserve curve centerline X=0 while tapering Z thickness around curve
    const centerZ = Math.sin(h * Math.PI) * 0.46 + h * 0.56;
    v.z = centerZ + (v.z - centerZ) * taper;
  });
  const neckMesh = new THREE.Mesh(trackG(neckGeo), armorMat);
  neckMesh.castShadow = !isSoftwareGl;
  neckPivot.add(neckMesh);

  [0.85, 1.8, 2.75].forEach((ny, idx) => {
    const collar = new THREE.Mesh(
      trackG(new THREE.TorusGeometry(1.1 - idx * 0.1, 0.17, 10, 20)),
      cyanMetalMat
    );
    collar.rotation.x = Math.PI / 2 + 0.18;
    collar.position.set(0, ny, 0.42 + idx * 0.14);
    neckPivot.add(collar);
  });

  // Sleek Helmeted Dragon Head w/ Cheek Crest Fins, Twin Brow Horns & Crimson Eyes
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 3.65, 0.58);
  neckPivot.add(headPivot);

  const headGeo = sculptGeo(new THREE.SphereGeometry(1.2, 28, 20), (v) => {
    if (v.z > 0) {
      const sn = v.z / 1.2;
      v.z *= 2.08;
      v.x *= 0.88 - sn * 0.46;
      v.y *= 0.82 - sn * 0.36;
    } else {
      v.z *= 1.16;
      v.x *= 0.88;
    }
    if (v.y < -0.15 && Math.abs(v.x) > 0.45 && v.z < 0.7) {
      v.x += Math.sign(v.x) * 0.24;
    }
    if (v.y > 0.4 && Math.abs(v.x) < 0.3) {
      v.y += 0.24;
    }
  });
  const skull = new THREE.Mesh(trackG(headGeo), armorMat);
  skull.position.set(0, 0.22, 0.58);
  skull.castShadow = !isSoftwareGl;
  headPivot.add(skull);

  // Pale-Cyan V-Shaped Armored Lower Jaw / Chin Guard
  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.9, 0.08, -0.05),
    new THREE.Vector3(-0.76, -0.24, 0.98),
    new THREE.Vector3(0, -0.28, 2.3),
    new THREE.Vector3(0.76, -0.24, 0.98),
    new THREE.Vector3(0.9, 0.08, -0.05),
  ]);
  const chinTrim = new THREE.Mesh(
    trackG(new THREE.TubeGeometry(jawCurve, 22, 0.18, 8, false)),
    cyanMetalMat
  );
  headPivot.add(chinTrim);

  const jawLine = new THREE.Mesh(
    trackG(new THREE.TorusGeometry(0.66, 0.05, 6, 14, Math.PI)),
    darkArmorMat
  );
  jawLine.rotation.x = Math.PI / 2;
  jawLine.position.set(0, -0.04, 1.5);
  headPivot.add(jawLine);

  // Forward-Swept Helmet Brow Horns + Cheek Ear Blades + Fierce Crimson Eyes w/ Slit Pupils
  [-1, 1].forEach((side) => {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.42, 0.74, 0.75),
      new THREE.Vector3(side * 0.56, 1.0, 1.58),
      new THREE.Vector3(side * 0.64, 1.28, 2.72),
    ]);
    const hornGeo = sculptGeo(new THREE.TubeGeometry(hornCurve, 14, 0.16, 8, false), (v) => {
      const t = THREE.MathUtils.clamp((v.z - 0.75) / 1.97, 0, 1);
      v.x = THREE.MathUtils.lerp(v.x, side * 0.64, t * 0.55);
    });
    const horn = new THREE.Mesh(trackG(hornGeo), darkArmorMat);
    headPivot.add(horn);

    const hornTip = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.11, 0.58, 6)), darkArmorMat);
    hornTip.position.set(side * 0.64, 1.32, 2.9);
    hornTip.rotation.x = Math.PI * 0.42;
    headPivot.add(hornTip);

    // Side Cheek Fin / Ear Blade sweeping backward
    const earBlade = new THREE.Mesh(trackG(createSleekFinGeometry(1.55, 0.55, 0.16)), cyanMetalMat);
    earBlade.position.set(side * 0.88, 0.38, 0.18);
    earBlade.rotation.y = side * 0.34;
    earBlade.rotation.z = -side * 0.25;
    headPivot.add(earBlade);

    // Glowing Crimson Eye + Dark Slit Pupil
    const eyeSocket = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.19, 12, 10)), darkArmorMat);
    eyeSocket.position.set(side * 0.73, 0.24, 1.24);
    eyeSocket.scale.set(0.5, 0.76, 1.48);
    headPivot.add(eyeSocket);

    const eye = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.14, 12, 10)), eyeMat);
    eye.position.set(side * 0.77, 0.24, 1.28);
    eye.scale.set(0.45, 0.68, 1.32);
    headPivot.add(eye);

    const pupil = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.08, 8, 8)), pupilMat);
    pupil.position.set(side * 0.8, 0.24, 1.31);
    pupil.scale.set(0.32, 0.95, 0.45);
    headPivot.add(pupil);
  });

  // Iconic Long Swept-Back Cranial Crest + Cyan Spearhead Diamond Tip
  const crestBlade = new THREE.Mesh(trackG(createSleekFinGeometry(3.75, 1.18, 0.32)), armorMat);
  crestBlade.position.set(0, 0.56, -0.15);
  crestBlade.rotation.x = -0.26;
  headPivot.add(crestBlade);

  const crestTip = new THREE.Mesh(diamondGeo, cyanMetalMat);
  crestTip.position.set(0, 1.65, -3.36);
  crestTip.scale.set(0.24, 0.34, 0.82);
  crestTip.rotation.x = -0.36;
  headPivot.add(crestTip);

  // S-Curved Tapered Dragon Tail + Dorsal Tail Blade
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.65, -2.35);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.28, -1.35),
    new THREE.Vector3(0, 0.08, -2.75),
    new THREE.Vector3(0, 0.65, -3.95),
  ]);
  const tailGeo = sculptGeo(new THREE.TubeGeometry(tailCurve, 18, 1.05, 12, false), (v) => {
    const t = THREE.MathUtils.clamp(-v.z / 3.95, 0, 1);
    const rScale = Math.max(0.06, 1 - Math.pow(t, 0.85) * 0.92);
    v.x *= rScale * 0.9;
    const centerY = t < 0.4 ? -0.28 * (t / 0.4) : -0.28 + ((t - 0.4) / 0.6) * 0.93;
    v.y = centerY + (v.y - centerY) * rScale;
  });
  const tailMesh = new THREE.Mesh(trackG(tailGeo), armorMat);
  tailMesh.castShadow = !isSoftwareGl;
  tailPivot.add(tailMesh);

  const tailFin = new THREE.Mesh(trackG(createSleekFinGeometry(1.85, 0.72, 0.2)), darkArmorMat);
  tailFin.position.set(0, 0.25, -1.65);
  tailFin.rotation.x = 0.25;
  tailPivot.add(tailFin);

  // 4 Articulated Quadruped Armored Gauntlet Legs w/ Foreleg Knee Blades & 3 Steel Talons
  const buildLeg = (x: number, z: number, isFront: boolean) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.2, z);
    bodyPivot.add(hip);

    const upperProf = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.02, 0.2),
      new THREE.Vector2(0.94, 1.4),
      new THREE.Vector2(0.78, 2.8),
      new THREE.Vector2(0.0, 3.0),
    ];
    const upperGeo = trackG(new THREE.LatheGeometry(upperProf, 14));
    upperGeo.rotateX(Math.PI);
    const upper = new THREE.Mesh(upperGeo, armorMat);
    upper.castShadow = !isSoftwareGl;
    hip.add(upper);

    const cap = new THREE.Mesh(trackG(new THREE.SphereGeometry(1.02, 14, 12)), armorMat);
    cap.scale.set(0.92, 0.96, 1.14);
    hip.add(cap);

    const knee = new THREE.Group();
    knee.position.set(0, -2.75, 0);
    hip.add(knee);

    const kneeGuard = new THREE.Mesh(trackG(new THREE.OctahedronGeometry(0.55, 0)), cyanMetalMat);
    kneeGuard.position.set(0, 0.05, 0.72);
    kneeGuard.scale.set(0.85, 1.15, 0.55);
    knee.add(kneeGuard);

    const lowerGeo = trackG(createGauntletGreaveGeometry(0.85, 1.28, 3.2));
    const lower = new THREE.Mesh(lowerGeo, darkArmorMat);
    lower.castShadow = !isSoftwareGl;
    knee.add(lower);

    if (isFront) {
      const spike = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.19, 2.75, 6)), cyanMetalMat);
      spike.position.set(0, 0.9, 1.08);
      spike.rotation.x = Math.PI * 0.24;
      knee.add(spike);
    } else {
      const spur = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.17, 1.2, 6)), cyanMetalMat);
      spur.position.set(0, -2.45, -0.84);
      spur.rotation.x = -Math.PI * 0.35;
      knee.add(spur);
    }

    const talonGeo = trackG(createTalonGeometry(0.32, 1.28));
    [-0.55, 0, 0.55].forEach((cx, idx) => {
      const talon = new THREE.Mesh(talonGeo, cyanMetalMat);
      talon.position.set(cx, -2.95, idx === 1 ? 1.08 : 0.9);
      talon.rotation.y = cx * 0.28;
      knee.add(talon);
    });

    return { hip, knee };
  };
  const legFL = buildLeg(-1.85, 1.75, true);
  const legFR = buildLeg(1.85, 1.75, true);
  const legRL = buildLeg(-1.75, -1.85, false);
  const legRR = buildLeg(1.75, -1.85, false);

  // --- Temporal Time VFX (Concentric Clockwork Rune Rings + Floating Shards + Distortion Pulse) ---
  const vfxGroup = new THREE.Group();
  root.add(vfxGroup);

  const timeRingMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const timeRing = new THREE.Mesh(trackG(new THREE.RingGeometry(4.2, 5.2, 56)), timeRingMat);
  timeRing.rotation.x = -Math.PI / 2;
  timeRing.position.y = 0.14;
  vfxGroup.add(timeRing);

  const innerRuneRing = new THREE.Mesh(
    trackG(new THREE.TorusGeometry(4.7, 0.14, 8, 48)),
    trackM(new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.72 }))
  );
  innerRuneRing.rotation.x = Math.PI / 2;
  innerRuneRing.position.y = 0.18;
  vfxGroup.add(innerRuneRing);

  const outerClockRing = new THREE.Mesh(
    trackG(new THREE.TorusGeometry(5.6, 0.08, 6, 48)),
    trackM(new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.55 }))
  );
  outerClockRing.rotation.x = Math.PI / 2;
  outerClockRing.position.y = 0.2;
  vfxGroup.add(outerClockRing);

  const particleCount = 36;
  const timePartGeo = trackG(new THREE.OctahedronGeometry(0.24, 0));
  const timePartMat = trackM(
    new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.92 })
  );
  const timeParticles = new THREE.InstancedMesh(timePartGeo, timePartMat, particleCount);
  timeParticles.frustumCulled = false;
  vfxGroup.add(timeParticles);

  const warpMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const warpSphere = new THREE.Mesh(trackG(new THREE.SphereGeometry(1, 24, 18)), warpMat);
  warpSphere.position.set(0, 7.2, 2.2);
  vfxGroup.add(warpSphere);

  const warpWireMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0,
      wireframe: true,
      depthWrite: false,
    })
  );
  const warpWire = new THREE.Mesh(trackG(new THREE.IcosahedronGeometry(1.02, 2)), warpWireMat);
  warpWire.position.copy(warpSphere.position);
  vfxGroup.add(warpWire);

  const _pDummy = new THREE.Object3D();

  const rig: DialgaRig = {
    id: 'dialga',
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
  let cycleTimer = 4.5;
  let roamAngle = -0.9;
  let burstTriggered = false;

  rig.triggerAction = (action = 'roar_of_time') => {
    stateTimer = 0;
    burstTriggered = false;
    rig.state = action === 'roar' ? 'roar' : 'roar_of_time';
  };

  rig.update = (dt, elapsed, ctx) => {
    stateTimer += dt;
    cycleTimer -= dt;
    const bt = ctx.battleTarget ?? null;

    if (rig.state === 'walk' && cycleTimer <= 0) {
      rig.state = 'roar_of_time';
      stateTimer = 0;
      burstTriggered = false;
      cycleTimer = bt ? 3.8 : 10.5;
    } else if (rig.state === 'idle' && stateTimer > 2.2) {
      rig.state = 'walk';
      stateTimer = 0;
    } else if (rig.state === 'roar' && stateTimer > 2.2) {
      rig.state = 'walk';
      stateTimer = 0;
    } else if (rig.state === 'roar_of_time' && stateTimer > (bt ? 2.3 : 3.0)) {
      rig.state = 'walk';
      stateTimer = 0;
    }

    if (bt) {
      const dx = bt.x - root.position.x;
      const dz = bt.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      roamAngle = targetYaw;
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetYaw, 6, dt);

      if (rig.state === 'walk' && dist > 10.5) {
        const speed = 5.0;
        root.position.x = THREE.MathUtils.clamp(root.position.x + (dx / dist) * speed * dt, -52, 52);
        root.position.z = THREE.MathUtils.clamp(root.position.z + (dz / dist) * speed * dt, -52, 52);
      } else if (rig.state === 'walk' && dist <= 13 && cycleTimer > 1.0) {
        cycleTimer = Math.min(cycleTimer, 0.7);
      }
    } else if (rig.state === 'walk') {
      const speed = 2.6;
      roamAngle += Math.cos(elapsed * 0.31) * 0.35 * dt;
      const nx = root.position.x + Math.sin(roamAngle) * speed * dt;
      const nz = root.position.z + Math.cos(roamAngle) * speed * dt;
      if (Math.hypot(nx, nz) > 54) {
        roamAngle += Math.PI * 0.7;
      } else {
        root.position.x = nx;
        root.position.z = nz;
      }
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, roamAngle, 4.5, dt);
    }

    const stride = rig.state === 'walk' ? Math.sin(elapsed * 3.1) : 0;
    legFL.hip.rotation.x = stride * 0.36;
    legRR.hip.rotation.x = stride * 0.36;
    legFR.hip.rotation.x = -stride * 0.36;
    legRL.hip.rotation.x = -stride * 0.36;

    legFL.knee.rotation.x = Math.max(0, -stride) * 0.25;
    legFR.knee.rotation.x = Math.max(0, stride) * 0.25;
    legRL.knee.rotation.x = Math.max(0, stride) * 0.22;
    legRR.knee.rotation.x = Math.max(0, -stride) * 0.22;

    let bodyPitch = Math.sin(elapsed * 1.4) * 0.03;
    let neckPitch = Math.sin(elapsed * 1.1) * 0.08;
    let headYaw = Math.sin(elapsed * 0.75) * 0.25;

    if (rig.state === 'roar' || rig.state === 'roar_of_time') {
      const p = stateTimer / (rig.state === 'roar_of_time' ? (bt ? 2.3 : 3.0) : 2.2);
      const arch = Math.sin(p * Math.PI);
      bodyPitch = -0.22 * arch;
      neckPitch = -0.28 * arch;
      headYaw = Math.sin(stateTimer * 10) * 0.12;
      chestGlowMat.emissiveIntensity = 2.2 + arch * 3.8;
      diamondGemMat.emissiveIntensity = 2.8 + arch * 4.4;

      if (rig.state === 'roar_of_time') {
        const warpProg = (stateTimer % 1.5) / 1.5;
        const wScale = 1.2 + warpProg * 14.5;
        warpSphere.scale.setScalar(wScale);
        warpWire.scale.setScalar(wScale);
        warpWire.rotation.y += dt * 3.2;
        warpMat.opacity = (1 - warpProg) * 0.24;
        warpWireMat.opacity = (1 - warpProg) * 0.42;
        timeRingMat.opacity = 0.85;
        timeRing.scale.setScalar(1.15 + arch * 0.45);
        innerRuneRing.scale.setScalar(1.15 + arch * 0.45);
        outerClockRing.scale.setScalar(1.15 + arch * 0.45);

        if (!burstTriggered && stateTimer > (bt ? 0.75 : 1.0)) {
          burstTriggered = true;
          const burstOrigin = new THREE.Vector3();
          if (bt) {
            burstOrigin.set(bt.x, 3.0, bt.z);
          } else {
            chestDiamond.getWorldPosition(burstOrigin);
          }
          ctx.onAreaDamage?.(burstOrigin, 11.5, 95, 22, '#60a5fa');
          ctx.onStepShake?.(0.45);
        }
      } else {
        warpMat.opacity = 0;
        warpWireMat.opacity = 0;
      }
    } else {
      chestGlowMat.emissiveIntensity = 1.95 + Math.sin(elapsed * 2.5) * 0.4;
      diamondGemMat.emissiveIntensity = 2.6 + Math.sin(elapsed * 2.5) * 0.45;
      warpMat.opacity = 0;
      warpWireMat.opacity = 0;
      timeRingMat.opacity = 0.38;
      timeRing.scale.setScalar(1.0 + Math.sin(elapsed * 2) * 0.05);
      innerRuneRing.scale.setScalar(1.0 + Math.sin(elapsed * 2) * 0.05);
      outerClockRing.scale.setScalar(1.0 + Math.sin(elapsed * 2) * 0.05);
    }

    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, bodyPitch, 7, dt);
    bodyPivot.position.y = 6.2 + Math.abs(stride) * 0.25;
    neckPivot.rotation.x = THREE.MathUtils.damp(neckPivot.rotation.x, neckPitch, 7, dt);
    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, headYaw, 6, dt);
    tailPivot.rotation.y = Math.sin(elapsed * 2.1) * 0.22;

    innerRuneRing.rotation.z += dt * (rig.state === 'roar_of_time' ? 3.8 : 1.0);
    outerClockRing.rotation.z -= dt * (rig.state === 'roar_of_time' ? 2.6 : 0.65);

    const partRadiusBase = rig.state === 'roar_of_time' ? 5.6 : 4.2;
    const partSpeed = rig.state === 'roar_of_time' ? 2.6 : 1.0;
    for (let i = 0; i < particleCount; i++) {
      const phase = (i / particleCount) * Math.PI * 2 + elapsed * partSpeed;
      const heightCycle = ((elapsed * (0.45 + (i % 5) * 0.08) + i * 0.37) % 1) * 11.8;
      const rad = partRadiusBase + Math.sin(phase * 2 + i) * 0.9;
      _pDummy.position.set(Math.cos(phase) * rad, 0.8 + heightCycle, Math.sin(phase) * rad);
      _pDummy.rotation.set(elapsed + i, elapsed * 1.4, 0);
      const sc = 0.65 + Math.sin(elapsed * 3 + i) * 0.35;
      _pDummy.scale.setScalar(sc);
      _pDummy.updateMatrix();
      timeParticles.setMatrixAt(i, _pDummy.matrix);
    }
    timeParticles.instanceMatrix.needsUpdate = true;
  };

  return rig;
}
