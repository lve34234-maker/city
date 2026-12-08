import * as THREE from 'three';
import { createPikachuFurTextures } from '../textures';
import { CreatureVfxContext } from './godzilla';

export type PikachuAnimState = 'idle' | 'walk' | 'jump' | 'thunderbolt';

export interface PikachuRig {
  id: 'pikachu';
  root: THREE.Group;
  state: PikachuAnimState;
  triggerAction: (action?: 'jump' | 'thunderbolt') => void;
  update: (dt: number, elapsed: number, ctx: CreatureVfxContext) => void;
  dispose: () => void;
}

const _pikaDamagePos = new THREE.Vector3();

function sculptGeo<T extends THREE.BufferGeometry>(
  geo: T,
  fn: (v: THREE.Vector3) => void
): T {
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

/**
 * Cute plump rounded-tip Pikachu leaf ear (angled sideways, NO sharp horn spike, NO negative scale).
 * Separate geometry per side ensures outward-facing normals and crisp diagonal black ear tip.
 */
function createLeafEarGeometry(side: -1 | 1): THREE.BufferGeometry {
  const prof = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.08),
    new THREE.Vector2(0.36, 0.34),
    new THREE.Vector2(0.4, 0.68),
    new THREE.Vector2(0.34, 1.02),
    new THREE.Vector2(0.22, 1.3),
    new THREE.Vector2(0.11, 1.46),
    new THREE.Vector2(0.0, 1.52), // Soft rounded tip, never a sharp horn needle
  ];
  const geo = new THREE.LatheGeometry(prof, 24);
  sculptGeo(geo, (v) => {
    // Soft oval leaf cross-section, wider left-to-right, gentle organic arch
    v.z *= 0.62;
    const h = v.y / 1.52;
    v.x += side * Math.sin(h * Math.PI) * 0.07;
    v.z -= h * h * 0.1;
  });

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cYellow = new THREE.Color(0xffffff); // neutral multiplier so furMap yellow shines cleanly
  const cBlack = new THREE.Color(0x0b0e15);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Clean diagonal black ear tip covering top ~30%
    const diagCut = 1.04 + side * v.x * 0.28;
    const t = THREE.MathUtils.smoothstep(v.y, diagCut - 0.05, diagCut + 0.05);
    colors[i * 3] = THREE.MathUtils.lerp(cYellow.r, cBlack.r, t);
    colors[i * 3 + 1] = THREE.MathUtils.lerp(cYellow.g, cBlack.g, t);
    colors[i * 3 + 2] = THREE.MathUtils.lerp(cYellow.b, cBlack.b, t);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Builds Pikachu's iconic jagged beveled lightning-bolt tail silhouette */
function createLightningTailSegments(): {
  brownBaseGeo: THREE.BufferGeometry;
  yellowBoltGeo: THREE.BufferGeometry;
} {
  const baseShape = new THREE.Shape();
  baseShape.moveTo(0, -0.13);
  baseShape.lineTo(0.82, 0.24);
  baseShape.lineTo(0.66, 0.64);
  baseShape.lineTo(0.03, 0.25);
  baseShape.closePath();

  const brownBaseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 3,
  });
  brownBaseGeo.translate(0, 0, -0.08);
  brownBaseGeo.rotateY(Math.PI / 2);

  const yellowShape = new THREE.Shape();
  yellowShape.moveTo(0.64, 0.23);
  yellowShape.lineTo(1.28, 0.5);
  yellowShape.lineTo(0.92, 1.34);
  yellowShape.lineTo(1.78, 1.78);
  yellowShape.lineTo(1.38, 2.88);
  yellowShape.lineTo(2.5, 3.28);
  yellowShape.lineTo(1.9, 2.02);
  yellowShape.lineTo(1.18, 1.62);
  yellowShape.lineTo(1.54, 0.7);
  yellowShape.lineTo(0.68, 0.6);
  yellowShape.closePath();

  const yellowBoltGeo = new THREE.ExtrudeGeometry(yellowShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 3,
  });
  yellowBoltGeo.translate(0, 0, -0.08);
  yellowBoltGeo.rotateY(Math.PI / 2);

  brownBaseGeo.rotateY(Math.PI);
  yellowBoltGeo.rotateY(Math.PI);
  brownBaseGeo.computeVertexNormals();
  yellowBoltGeo.computeVertexNormals();

  return { brownBaseGeo, yellowBoltGeo };
}

export function createPikachuRig(isSoftwareGl: boolean): PikachuRig {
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

  const { map: furMap, bumpMap: furBump } = createPikachuFurTextures(isSoftwareGl ? 2 : 8);
  disposablesTex.push(furMap, furBump);

  // Neutral white tint so bright Pikachu yellow furMap renders vibrant & soft with velvet sheen
  const furMat = trackM(
    new THREE.MeshPhysicalMaterial({
      map: furMap,
      bumpMap: furBump,
      bumpScale: 0.068,
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.01,
      sheen: 0.96,
      sheenRoughness: 0.56,
      sheenColor: new THREE.Color(0xfefce8),
    })
  );
  const earMat = trackM(
    new THREE.MeshPhysicalMaterial({
      map: furMap,
      bumpMap: furBump,
      bumpScale: 0.06,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.01,
      sheen: 0.88,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color(0xfefce8),
    })
  );
  const blackMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0f17,
      roughness: 0.1,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  const cheekMat = trackM(
    new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      emissive: 0xfacc15,
      emissiveIntensity: 0.16,
      roughness: 0.36,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xfecaca),
    })
  );
  // Warm chestnut brown (no yellow furMap multiplication so stripes/tail-base stay clean brown)
  const brownMat = trackM(
    new THREE.MeshPhysicalMaterial({
      bumpMap: furBump,
      bumpScale: 0.055,
      color: 0x854d0e,
      roughness: 0.82,
      sheen: 0.55,
      sheenColor: new THREE.Color(0xd97706),
    })
  );
  const whiteMat = trackM(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const mouthMat = trackM(new THREE.MeshStandardMaterial({ color: 0x3b1815, roughness: 0.55 }));
  const openMouthMat = trackM(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.6 }));
  const tongueMat = trackM(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.42 }));

  const root = new THREE.Group();
  root.name = 'pikachu';

  // Soft Grounding Contact Shadow Disc
  const contactShadowMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0x050811,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(
    trackG(new THREE.CircleGeometry(1.55, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.06;
  root.add(contactShadow);

  // Squash & Stretch Hop Pivot (~5.3 units tall mascot)
  const squashPivot = new THREE.Group();
  root.add(squashPivot);

  // Sleek Agile Modern Pikachu Torso (tapered athletic silhouette, NOT fat)
  const bodyProfile = [
    new THREE.Vector2(0.0, 0.34),
    new THREE.Vector2(0.88, 0.42),
    new THREE.Vector2(1.14, 1.02),
    new THREE.Vector2(1.1, 1.72),
    new THREE.Vector2(0.98, 2.38),
    new THREE.Vector2(0.86, 2.94),
    new THREE.Vector2(0.76, 3.24),
    new THREE.Vector2(0.0, 3.34),
  ];
  const bodyGeo = sculptGeo(new THREE.LatheGeometry(bodyProfile, 32), (v) => {
    v.x *= 1.01;
    v.z *= 0.9;
    if (v.z > 0 && v.y > 0.6 && v.y < 2.35) {
      v.z += Math.sin(((v.y - 0.6) / 1.75) * Math.PI) * 0.06;
    }
  });
  const bodyMesh = new THREE.Mesh(trackG(bodyGeo), furMat);
  bodyMesh.castShadow = !isSoftwareGl;
  bodyMesh.receiveShadow = true;
  squashPivot.add(bodyMesh);

  // Smooth Neck Collar Blend between torso & head
  const collar = new THREE.Mesh(
    trackG(new THREE.CylinderGeometry(0.74, 0.84, 0.36, 22)),
    furMat
  );
  collar.position.set(0, 3.16, 0.04);
  collar.scale.set(1.02, 1, 0.92);
  squashPivot.add(collar);

  // Compact Thigh Haunches blending hips cleanly into legs
  [-1, 1].forEach((side) => {
    const haunch = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.54, 18, 14)), furMat);
    haunch.scale.set(0.86, 1.02, 0.96);
    haunch.position.set(side * 0.74, 0.88, 0.04);
    squashPivot.add(haunch);
  });

  // Two Signature Curved Brown Back Stripes hugging the sleek curved spine
  [
    { y: 1.48, r: 1.06, z: -0.05 },
    { y: 2.16, r: 0.96, z: -0.02 },
  ].forEach(({ y, r, z }) => {
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = -0.76 + (i / 14) * 1.52;
      curvePts.push(
        new THREE.Vector3(Math.sin(a) * r, y + Math.cos(a * 2) * 0.04, z - Math.cos(a) * (r * 0.9))
      );
    }
    const stripeGeo = trackG(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 16, 0.125, 8, false)
    );
    const stripe = new THREE.Mesh(stripeGeo, brownMat);
    stripe.scale.set(1, 1.0, 0.65);
    squashPivot.add(stripe);
  });

  // Sculpted Organic Animated-Movie Pikachu Head (smooth rounded dome, zero crown horns/bumps)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 3.38, 0.1);
  squashPivot.add(headPivot);

  const headGeo = sculptGeo(new THREE.SphereGeometry(1.36, 36, 26), (v) => {
    v.x *= 1.08;
    v.y *= 0.95;
    v.z *= 0.97;
    // Soft plush lower cheek roundness
    if (v.y < 0.06 && v.y > -0.92 && v.z > -0.18) {
      const cheekFactor = Math.sin(THREE.MathUtils.clamp((v.y + 0.92) / 0.98, 0, 1) * Math.PI);
      v.x *= 1 + cheekFactor * 0.1;
      if (v.z > 0.2) v.z += cheekFactor * 0.12;
    }
    // Gentle soft muzzle contour around nose & smile
    if (v.z > 0.78 && Math.abs(v.x) < 0.56 && v.y > -0.48 && v.y < 0.3) {
      const dist = Math.hypot(v.x / 0.56, (v.y + 0.05) / 0.4);
      if (dist < 1) v.z += (1 - dist * dist) * 0.15;
    }
  });
  const head = new THREE.Mesh(trackG(headGeo), furMat);
  head.castShadow = !isSoftwareGl;
  headPivot.add(head);

  // Expressive Flush-Set Glossy Eyes w/ Dual Specular Catchlights + Soft Flush Electric Cheek Pouches
  const cheekGlowMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );

  [-1, 1].forEach((side) => {
    const cheek = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.4, 18, 14)), cheekMat);
    cheek.position.set(side * 1.12, -0.24, 0.9);
    cheek.scale.set(0.92, 0.92, 0.38);
    cheek.rotation.y = side * 0.56;
    headPivot.add(cheek);

    const cheekGlow = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.49, 12, 10)), cheekGlowMat);
    cheekGlow.position.copy(cheek.position);
    cheekGlow.scale.set(1.0, 1.0, 0.45);
    cheekGlow.rotation.y = side * 0.56;
    headPivot.add(cheekGlow);

    // Flush glossy black anime eyes nestled smoothly into face contour
    const eye = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.245, 20, 16)), blackMat);
    eye.position.set(side * 0.56, 0.21, 1.2);
    eye.scale.set(0.92, 1.06, 0.44);
    eye.rotation.y = side * 0.26;
    headPivot.add(eye);

    const catchlightMain = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.086, 10, 10)), whiteMat);
    catchlightMain.position.set(side * 0.49, 0.31, 1.295);
    catchlightMain.scale.set(0.95, 1.05, 0.42);
    headPivot.add(catchlightMain);

    const catchlightSub = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.036, 8, 8)), whiteMat);
    catchlightSub.position.set(side * 0.63, 0.12, 1.29);
    catchlightSub.scale.set(1, 1, 0.45);
    headPivot.add(catchlightSub);
  });

  // Cute Tiny Triangular-Oval Nose
  const nose = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.072, 12, 10)), blackMat);
  nose.scale.set(1.25, 0.72, 0.55);
  nose.position.set(0, 0.04, 1.46);
  headPivot.add(nose);

  // Sculpted 3D ":3" W-Shaped Smiling Mouth + Joyful Open Mouth & Pink Tongue on Jump/Thunderbolt
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, -0.09, 1.32),
    new THREE.Vector3(-0.15, -0.2, 1.42),
    new THREE.Vector3(0, -0.1, 1.46),
    new THREE.Vector3(0.15, -0.2, 1.42),
    new THREE.Vector3(0.3, -0.09, 1.32),
  ]);
  const smileMesh = new THREE.Mesh(
    trackG(new THREE.TubeGeometry(smileCurve, 22, 0.028, 8, false)),
    mouthMat
  );
  headPivot.add(smileMesh);

  const happyMouth = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.17, 12, 10)), openMouthMat);
  happyMouth.scale.set(1.05, 1.15, 0.42);
  happyMouth.position.set(0, -0.24, 1.36);
  happyMouth.visible = false;
  headPivot.add(happyMouth);

  const happyTongue = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.12, 10, 8)), tongueMat);
  happyTongue.scale.set(1.05, 0.82, 0.48);
  happyTongue.position.set(0, -0.28, 1.4);
  happyTongue.visible = false;
  headPivot.add(happyTongue);

  // Cute Side-Swept Rounded-Tip Leaf Ears (angled sideways ~56 deg so they NEVER look like horns!)
  const earGeoL = trackG(createLeafEarGeometry(-1));
  const earGeoR = trackG(createLeafEarGeometry(1));
  const buildEar = (side: -1 | 1, geo: THREE.BufferGeometry) => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.96, 0.84, -0.08);
    earPivot.rotation.z = -side * 0.98; // ~56 degrees sideways like cute classic Pikachu ears
    earPivot.rotation.x = -0.2; // subtle cozy sweep back
    headPivot.add(earPivot);

    const earMesh = new THREE.Mesh(geo, earMat);
    earMesh.castShadow = !isSoftwareGl;
    earPivot.add(earMesh);

    return earPivot;
  };
  const earL = buildEar(-1, earGeoL);
  const earR = buildEar(1, earGeoR);

  // Smooth Curved Shoulder-Blended Arms w/ Soft Paw Endings
  const buildArm = (side: -1 | 1) => {
    const armPiv = new THREE.Group();
    armPiv.position.set(side * 0.94, 2.34, 0.4);
    squashPivot.add(armPiv);

    const shoulder = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.3, 14, 12)), furMat);
    armPiv.add(shoulder);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.14, -0.32, 0.24),
      new THREE.Vector3(side * 0.22, -0.64, 0.5),
    ]);
    const armGeo = trackG(new THREE.TubeGeometry(armCurve, 12, 0.23, 12, false));
    const arm = new THREE.Mesh(armGeo, furMat);
    arm.castShadow = !isSoftwareGl;
    armPiv.add(arm);

    const paw = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.24, 14, 12)), furMat);
    paw.position.set(side * 0.22, -0.67, 0.54);
    paw.scale.set(0.95, 0.85, 1.18);
    armPiv.add(paw);

    [-1, 0, 1].forEach((f) => {
      const toeRidge = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.052, 8, 8)), furMat);
      toeRidge.position.set(side * 0.22 + f * 0.068, -0.71, 0.76);
      toeRidge.scale.set(0.82, 0.78, 1.25);
      armPiv.add(toeRidge);
    });

    return armPiv;
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Sculpted Long Bunny-Like Feet w/ Subtle Toe Contours flush at y = 0
  const buildFoot = (side: -1 | 1) => {
    const footPiv = new THREE.Group();
    footPiv.position.set(side * 0.62, 0.44, 0.16);
    squashPivot.add(footPiv);

    const footGeo = sculptGeo(new THREE.SphereGeometry(0.4, 18, 14), (v) => {
      v.x *= 0.82;
      v.y *= 0.5;
      v.z *= 1.68;
      if (v.y < -0.14) v.y = -0.16;
      if (v.z > 0.35) {
        const ridge = Math.cos(v.x * 16) * 0.025;
        v.z += ridge;
      }
    });
    const foot = new THREE.Mesh(trackG(footGeo), furMat);
    foot.position.set(0, -0.25, 0.28);
    foot.castShadow = !isSoftwareGl;
    footPiv.add(foot);

    return footPiv;
  };
  const footL = buildFoot(-1);
  const footR = buildFoot(1);

  // Jagged Beveled Lightning-Bolt Tail attached flush to sleek lower back
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.94, -0.92);
  squashPivot.add(tailPivot);

  const { brownBaseGeo, yellowBoltGeo } = createLightningTailSegments();
  trackG(brownBaseGeo);
  trackG(yellowBoltGeo);
  const tailBaseMesh = new THREE.Mesh(brownBaseGeo, brownMat);
  const tailBoltMesh = new THREE.Mesh(yellowBoltGeo, furMat);
  tailBaseMesh.castShadow = !isSoftwareGl;
  tailBoltMesh.castShadow = !isSoftwareGl;
  tailPivot.add(tailBaseMesh, tailBoltMesh);

  // --- Electric Sparks & Thunderbolt VFX ---
  const vfxGroup = new THREE.Group();
  root.add(vfxGroup);

  const elecRingMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const elecRing = new THREE.Mesh(trackG(new THREE.RingGeometry(2.1, 3.3, 36)), elecRingMat);
  elecRing.rotation.x = -Math.PI / 2;
  elecRing.position.y = 0.14;
  vfxGroup.add(elecRing);

  const arcSegments = 30;
  const arcPositions = new Float32Array(arcSegments * 2 * 3);
  const arcGeo = trackG(new THREE.BufferGeometry());
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
  const arcMat = trackM(
    new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0 })
  );
  const arcLines = new THREE.LineSegments(arcGeo, arcMat);
  vfxGroup.add(arcLines);

  const boltPillarMat = trackM(
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
  );
  const boltPillar = new THREE.Mesh(
    trackG(new THREE.CylinderGeometry(0.32, 0.65, 28, 10)),
    boltPillarMat
  );
  boltPillar.position.y = 14;
  vfxGroup.add(boltPillar);

  const boltHaloMat = trackM(
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0, depthWrite: false })
  );
  const boltHalo = new THREE.Mesh(
    trackG(new THREE.CylinderGeometry(0.85, 1.45, 28, 12)),
    boltHaloMat
  );
  boltHalo.position.y = 14;
  vfxGroup.add(boltHalo);

  const rig: PikachuRig = {
    id: 'pikachu',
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
  let cycleTimer = 3.5;
  let roamAngle = 2.1;
  let shockTriggered = false;

  rig.triggerAction = (action = 'thunderbolt') => {
    stateTimer = 0;
    shockTriggered = false;
    rig.state = action === 'jump' ? 'jump' : 'thunderbolt';
  };

  rig.update = (dt, elapsed, ctx) => {
    stateTimer += dt;
    cycleTimer -= dt;
    const bt = ctx.battleTarget ?? null;

    if (rig.state === 'walk' && cycleTimer <= 0) {
      rig.state = !bt && Math.random() < 0.45 ? 'jump' : 'thunderbolt';
      stateTimer = 0;
      shockTriggered = false;
      cycleTimer = bt ? 3.2 : 7.5;
    } else if (rig.state === 'jump' && stateTimer > 1.2) {
      rig.state = 'walk';
      stateTimer = 0;
    } else if (rig.state === 'thunderbolt' && stateTimer > (bt ? 1.7 : 2.2)) {
      rig.state = 'walk';
      stateTimer = 0;
    } else if (rig.state === 'idle' && stateTimer > 2.0) {
      rig.state = 'walk';
      stateTimer = 0;
    }

    if (bt) {
      const dx = bt.x - root.position.x;
      const dz = bt.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(dx, dz);
      roamAngle = targetYaw;
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetYaw, 8, dt);

      if (rig.state === 'walk' && dist > 6.8) {
        const speed = 6.8;
        root.position.x = THREE.MathUtils.clamp(root.position.x + (dx / dist) * speed * dt, -52, 52);
        root.position.z = THREE.MathUtils.clamp(root.position.z + (dz / dist) * speed * dt, -52, 52);
      } else if (rig.state === 'walk' && dist <= 9.5 && cycleTimer > 0.8) {
        cycleTimer = Math.min(cycleTimer, 0.55);
      }
    } else if (rig.state === 'walk') {
      const speed = 3.6;
      roamAngle += Math.sin(elapsed * 0.55) * 0.7 * dt;
      const nx = root.position.x + Math.sin(roamAngle) * speed * dt;
      const nz = root.position.z + Math.cos(roamAngle) * speed * dt;
      if (Math.hypot(nx, nz) > 52) {
        roamAngle += Math.PI * 0.75;
      } else {
        root.position.x = nx;
        root.position.z = nz;
      }
      root.rotation.y = THREE.MathUtils.damp(root.rotation.y, roamAngle, 6, dt);
    }

    const runT = elapsed * 8.5;
    const hopOffset = rig.state === 'walk' ? Math.abs(Math.sin(runT)) * 0.32 : 0;
    footL.rotation.x = rig.state === 'walk' ? Math.sin(runT) * 0.52 : 0;
    footR.rotation.x = rig.state === 'walk' ? -Math.sin(runT) * 0.52 : 0;
    armL.rotation.x = Math.sin(runT) * 0.34;
    armR.rotation.x = -Math.sin(runT) * 0.34;

    // Gentle cute ear flopping around the natural sideways angle (~56 deg)
    const earTwitch =
      Math.sin(elapsed * 5.2) * 0.08 +
      (rig.state === 'thunderbolt' ? Math.sin(elapsed * 22) * 0.12 : 0);
    earL.rotation.z = 0.98 + earTwitch;
    earR.rotation.z = -0.98 - earTwitch * 0.85;
    tailPivot.rotation.y = Math.sin(elapsed * 7.5) * 0.36;

    if (rig.state === 'jump') {
      const p = stateTimer / 1.2;
      const jumpH = Math.sin(p * Math.PI) * 3.8;
      squashPivot.position.y = jumpH;
      const stretch = 1 + Math.sin(p * Math.PI) * 0.14;
      squashPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
      happyMouth.visible = true;
      happyTongue.visible = true;
      cheekMat.emissiveIntensity = 0.22;
      cheekGlowMat.opacity = 0.12;
      arcMat.opacity = 0;
      elecRingMat.opacity = 0;
      boltPillarMat.opacity = 0;
      boltHaloMat.opacity = 0;
    } else if (rig.state === 'thunderbolt') {
      const p = stateTimer / 2.2;
      const chargePhase = p < 0.35 ? p / 0.35 : 1 - (p - 0.35) / 0.65;
      squashPivot.position.y = Math.sin(p * Math.PI) * 1.4;
      squashPivot.scale.setScalar(1 + Math.sin(elapsed * 30) * 0.04);
      happyMouth.visible = true;
      happyTongue.visible = true;
      cheekMat.emissiveIntensity = 0.65 + chargePhase * 4.4;
      cheekGlowMat.opacity = 0.25 + chargePhase * 0.5;

      for (let i = 0; i < arcSegments; i++) {
        const isCheek = i < 12;
        const baseX = isCheek ? (i < 6 ? -1.2 : 1.2) : (Math.random() - 0.5) * 3.6;
        const baseY = isCheek ? 3.16 : 0.6 + Math.random() * 4.2;
        const baseZ = isCheek ? 1.05 : (Math.random() - 0.5) * 3.6;
        const idx = i * 6;
        arcPositions[idx] = baseX;
        arcPositions[idx + 1] = baseY;
        arcPositions[idx + 2] = baseZ;
        arcPositions[idx + 3] = baseX + (Math.random() - 0.5) * (isCheek ? 1.5 : 2.7);
        arcPositions[idx + 4] = baseY + (Math.random() - 0.5) * (isCheek ? 1.5 : 2.4);
        arcPositions[idx + 5] = baseZ + (Math.random() - 0.5) * (isCheek ? 1.5 : 2.7);
      }
      arcGeo.attributes.position.needsUpdate = true;
      arcMat.opacity = 0.95;

      const strikePulse = p > 0.35 && p < 0.72 ? Math.sin(((p - 0.35) / 0.37) * Math.PI) : 0;
      boltPillarMat.opacity = strikePulse * 0.92;
      boltHaloMat.opacity = strikePulse * 0.45;
      const bScale = 0.8 + strikePulse * 0.95;
      boltPillar.scale.set(bScale, 1, bScale);
      boltHalo.scale.set(bScale * 1.15, 1, bScale * 1.15);
      elecRingMat.opacity = Math.max(0.25, strikePulse * 0.92);
      elecRing.scale.setScalar(1 + strikePulse * 2.8);

      if (!shockTriggered && p > 0.36) {
        shockTriggered = true;
        if (bt) {
          _pikaDamagePos.set(bt.x, 1.5, bt.z);
        } else {
          _pikaDamagePos.copy(root.position);
        }
        ctx.onAreaDamage?.(_pikaDamagePos, 10.5, 85, 18, '#facc15');
        ctx.onStepShake?.(0.28);
      }
    } else {
      squashPivot.position.y = hopOffset;
      squashPivot.scale.set(1, 1 + Math.sin(elapsed * 3.5) * 0.025, 1);
      happyMouth.visible = false;
      happyTongue.visible = false;
      cheekMat.emissiveIntensity = 0.16 + Math.sin(elapsed * 4) * 0.08;
      cheekGlowMat.opacity = 0;
      arcMat.opacity = 0;
      elecRingMat.opacity = 0;
      boltPillarMat.opacity = 0;
      boltHaloMat.opacity = 0;
    }

    const groundScale = Math.max(0.55, 1 - squashPivot.position.y * 0.1);
    contactShadow.scale.setScalar(groundScale);
    contactShadowMat.opacity = 0.3 * groundScale;

    headPivot.rotation.y = Math.sin(elapsed * 2.1) * 0.18;
    headPivot.rotation.z = Math.sin(elapsed * 3.0) * 0.055;
  };

  return rig;
}
