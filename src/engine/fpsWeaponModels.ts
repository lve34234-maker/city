import * as THREE from 'three';
import { FpsWeaponId } from '../types/city';

export interface FpsWeaponRigHandles {
  meshes: Record<FpsWeaponId, THREE.Group>;
  slideMesh: THREE.Mesh;
  minigunBarrels: THREE.Group;
  shotgunPump: THREE.Mesh;
  rpgWarhead: THREE.Group;
  grenadeDrum: THREE.Group;
  flamePilot: THREE.Mesh;
  dispose: () => void;
}

function createBrushedMetalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const v = 108 + Math.floor(Math.random() * 44);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 128, 1);
    }
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const w = 10 + Math.random() * 28;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.22)';
      ctx.fillRect(x, y, w, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createGripStippleMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) {
      for (let x = 0; x < 64; x += 4) {
        const shade = (x + y) % 8 === 0 ? '#a8a8a8' : '#404040';
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createExtrudedShape(
  points: Array<[number, number]>,
  depth: number,
  bevelSize = 0.0022
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

function addPicatinnyRail(
  parent: THREE.Object3D,
  length: number,
  width: number,
  y: number,
  zCenter: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
) {
  const baseGeo = trackGeo(new THREE.BoxGeometry(width * 0.86, 0.004, length));
  const base = new THREE.Mesh(baseGeo, mat);
  base.position.set(0, y, zCenter);
  parent.add(base);

  const slotStep = 0.011;
  const toothCount = Math.max(2, Math.floor(length / slotStep));
  const toothGeo = trackGeo(new THREE.BoxGeometry(width, 0.0045, 0.0055));
  for (let i = 0; i < toothCount; i++) {
    const tooth = new THREE.Mesh(toothGeo, mat);
    tooth.position.set(0, y + 0.0032, zCenter - length * 0.5 + (i + 0.5) * (length / toothCount));
    parent.add(tooth);
  }
}

export function buildFpsWeaponModels(): FpsWeaponRigHandles {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  const brushedMap = trackTex(createBrushedMetalMap());
  const stippleMap = trackTex(createGripStippleMap());

  // High-craft PBR materials
  const polymerBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.78,
      metalness: 0.14,
      bumpMap: stippleMap,
      bumpScale: 0.0018,
    })
  );
  const darkReceiverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.78,
      bumpMap: brushedMap,
      bumpScale: 0.0012,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.24,
      metalness: 0.9,
      bumpMap: brushedMap,
      bumpScale: 0.0014,
    })
  );
  const chromeBarrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8c4d4,
      roughness: 0.18,
      metalness: 0.95,
      bumpMap: brushedMap,
      bumpScale: 0.001,
    })
  );
  const tanAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.36,
      metalness: 0.74,
      bumpMap: brushedMap,
      bumpScale: 0.0012,
    })
  );
  const fdeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c6850,
      roughness: 0.56,
      metalness: 0.35,
      bumpMap: stippleMap,
      bumpScale: 0.001,
    })
  );
  const oliveChassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4d34,
      roughness: 0.58,
      metalness: 0.28,
      bumpMap: stippleMap,
      bumpScale: 0.0012,
    })
  );
  const walnutWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6d3d1e,
      roughness: 0.68,
      metalness: 0.08,
      bumpMap: brushedMap,
      bumpScale: 0.002,
    })
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.24,
      metalness: 0.88,
    })
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97745,
      roughness: 0.28,
      metalness: 0.86,
    })
  );
  const shellRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.18 })
  );
  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x05070b, roughness: 0.9, metalness: 0.2 })
  );
  const frontSightGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
  const rearSightGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  const laserRedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const opticRedGlassMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  const opticCyanGlassMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.62, side: THREE.DoubleSide })
  );
  const cyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const purpleGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xc084fc }));
  const tealGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x2dd4bf }));

  // =========================================================================
  // 1. Tactical Pistol G19 (beveled CNC slide + serrations + RMR red-dot + weapon light)
  // =========================================================================
  const pistolGroup = new THREE.Group();
  const pGripGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.022, -0.044],
        [0.021, -0.044],
        [0.018, 0.044],
        [-0.016, 0.044],
        [-0.024, 0.015],
        [-0.018, -0.008],
      ],
      0.032,
      0.003
    )
  );
  pGripGeo.rotateY(Math.PI * 0.5);
  const pGrip = new THREE.Mesh(pGripGeo, polymerBlackMat);
  pGrip.position.set(0, -0.036, 0.012);
  pGrip.rotation.x = 0.24;

  const pMagwell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.01, 0.049)), steelMat);
  pMagwell.position.set(0, -0.081, 0.023);
  pMagwell.rotation.x = 0.24;

  const pFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.024, 0.19)), polymerBlackMat);
  pFrame.position.set(0, 0.012, -0.048);

  const pTriggerGuard = new THREE.Mesh(
    trackGeo(
      createExtrudedShape(
        [
          [-0.024, -0.013],
          [0.022, -0.013],
          [0.022, 0.013],
          [0.014, 0.013],
          [0.014, -0.006],
          [-0.016, -0.006],
          [-0.016, 0.013],
          [-0.024, 0.013],
        ],
        0.01,
        0.0012
      )
    ),
    polymerBlackMat
  );
  pTriggerGuard.rotateY(Math.PI * 0.5);
  pTriggerGuard.position.set(0, -0.009, -0.032);

  const pTrigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.016, 0.007)), chromeBarrelMat);
  pTrigger.position.set(0, -0.007, -0.025);
  pTrigger.rotation.x = -0.35;

  // Underbarrel tactical weapon light + red laser diode
  const pLightBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.058, 12)),
    darkReceiverMat
  );
  pLightBody.rotation.x = Math.PI * 0.5;
  pLightBody.position.set(0, -0.01, -0.105);
  const pLightBezel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0125, 0.011, 0.01, 12)),
    steelMat
  );
  pLightBezel.rotation.x = Math.PI * 0.5;
  pLightBezel.position.set(0, -0.01, -0.136);
  const pLaserDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0045, 10)), laserRedMat);
  pLaserDot.position.set(0, -0.01, -0.142);
  pLaserDot.rotation.y = Math.PI;

  // Beveled CNC slide (`slideMesh`) with milled serrations + RMR optic + tritium sights
  const slideGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.02, -0.017],
        [0.02, -0.017],
        [0.02, 0.009],
        [0.014, 0.018],
        [-0.014, 0.018],
        [-0.02, 0.009],
      ],
      0.194,
      0.0015
    )
  );
  const slideMesh = new THREE.Mesh(slideGeo, darkReceiverMat);
  slideMesh.position.set(0, 0.041, -0.048);

  const ejectionPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.013, 0.042)), chromeBarrelMat);
  ejectionPort.position.set(0.013, 0.012, -0.012);
  slideMesh.add(ejectionPort);

  for (let sr = 0; sr < 5; sr++) {
    const grooveR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.018, 0.003)), polymerBlackMat);
    grooveR.position.set(0, 0.001, 0.045 + sr * 0.0075);
    slideMesh.add(grooveR);
  }
  // Micro RMR Reflex Optic on slide
  const rmrHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.018, 0.032)), polymerBlackMat);
  rmrHood.position.set(0, 0.025, 0.018);
  const rmrGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.02, 0.012)), opticRedGlassMat);
  rmrGlass.position.set(0, 0.027, 0.018);
  slideMesh.add(rmrHood, rmrGlass);

  const frontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.012, 0.011)), frontSightGlowMat);
  frontSight.position.set(0, 0.022, -0.088);
  slideMesh.add(frontSight);
  [-0.009, 0.009].forEach((sx) => {
    const rearDot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.0045, 0.009, 0.008)), rearSightGlowMat);
    rearDot.position.set(sx, 0.021, 0.088);
    slideMesh.add(rearDot);
  });

  const pBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.036, 12)), chromeBarrelMat);
  pBarrel.rotation.x = Math.PI * 0.5;
  pBarrel.position.set(0, 0.041, -0.154);
  const pBore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0052, 10)), darkRecessMat);
  pBore.position.set(0, 0.041, -0.1725);
  pBore.rotation.y = Math.PI;

  pistolGroup.add(
    pGrip,
    pMagwell,
    pFrame,
    pTriggerGuard,
    pTrigger,
    pLightBody,
    pLightBezel,
    pLaserDot,
    slideMesh,
    pBarrel,
    pBore
  );

  // =========================================================================
  // 2. MP5 Tactical SMG (fluted upper + curved stick mag + ribbed suppressor + PDW wire stock)
  // =========================================================================
  const smgGroup = new THREE.Group();
  const smgGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.084, 0.038)), polymerBlackMat);
  smgGrip.position.set(0, -0.035, 0.015);
  smgGrip.rotation.x = 0.24;

  const smgUpper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.22, 12)), darkReceiverMat);
  smgUpper.rotation.x = Math.PI * 0.5;
  smgUpper.position.set(0, 0.034, -0.065);
  const smgLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.034, 0.165)), polymerBlackMat);
  smgLower.position.set(0, 0.01, -0.04);

  // Curved steel 30rd magazine + brass round tip
  const smgMagGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.014, -0.062],
        [0.012, -0.062],
        [0.02, 0.058],
        [-0.006, 0.058],
      ],
      0.02,
      0.0014
    )
  );
  smgMagGeo.rotateY(Math.PI * 0.5);
  const smgMag = new THREE.Mesh(smgMagGeo, steelMat);
  smgMag.position.set(0, -0.056, -0.085);

  const smgCharging = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.024, 8)), chromeBarrelMat);
  smgCharging.rotation.z = Math.PI * 0.5;
  smgCharging.position.set(-0.024, 0.042, -0.15);

  const smgHandguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.04, 0.105)), polymerBlackMat);
  smgHandguard.position.set(0, 0.018, -0.19);
  const smgForegrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.062, 10)), polymerBlackMat);
  smgForegrip.position.set(0, -0.022, -0.19);

  // Matte suppressor with heat bands
  const smgSuppressor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.155, 14)), tanAnodizedMat);
  smgSuppressor.rotation.x = Math.PI * 0.5;
  smgSuppressor.position.set(0, 0.028, -0.315);
  [-0.26, -0.31, -0.36].forEach((bz) => {
    const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0185, 0.0185, 0.01, 14)), polymerBlackMat);
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, 0.028, bz);
    smgGroup.add(band);
  });

  // Top picatinny + micro reflex optic + dual wire PDW stock rods
  addPicatinnyRail(smgGroup, 0.14, 0.022, 0.055, -0.05, polymerBlackMat, trackGeo);
  const smgOpticFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.042)), darkReceiverMat);
  smgOpticFrame.position.set(0, 0.072, -0.045);
  const smgOpticLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.02, 0.016)), opticCyanGlassMat);
  smgOpticLens.position.set(0, 0.074, -0.045);
  [-0.018, 0.018].forEach((rx) => {
    const stockRod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 8)), steelMat);
    stockRod.rotation.x = Math.PI * 0.5;
    stockRod.position.set(rx, 0.022, 0.095);
    smgGroup.add(stockRod);
  });
  smgGroup.add(smgGrip, smgUpper, smgLower, smgMag, smgCharging, smgHandguard, smgForegrip, smgSuppressor, smgOpticFrame, smgOpticLens);
  smgGroup.visible = false;

  // =========================================================================
  // 3. M4A1 Tactical Assault Rifle (FDE anodized receiver + M-LOK rail + PEQ-15 + EOTech Holo)
  // =========================================================================
  const rifleGroup = new THREE.Group();
  const rGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.088, 0.038)), polymerBlackMat);
  rGrip.position.set(0, -0.035, 0.014);
  rGrip.rotation.x = 0.26;

  const rReceiverGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.11, -0.024],
        [0.11, -0.024],
        [0.11, 0.026],
        [0.06, 0.032],
        [-0.09, 0.032],
        [-0.11, 0.015],
      ],
      0.046,
      0.002
    )
  );
  rReceiverGeo.rotateY(Math.PI * 0.5);
  const rReceiver = new THREE.Mesh(rReceiverGeo, fdeMat);
  rReceiver.position.set(0, 0.024, -0.035);

  const rBoltPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.062)), chromeBarrelMat);
  rBoltPort.position.set(0.024, 0.032, -0.038);

  const rStockGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.072, -0.018],
        [0.07, -0.032],
        [0.072, 0.026],
        [-0.072, 0.02],
      ],
      0.036,
      0.0025
    )
  );
  rStockGeo.rotateY(Math.PI * 0.5);
  const rStock = new THREE.Mesh(rStockGeo, polymerBlackMat);
  rStock.position.set(0, 0.015, 0.125);

  // Curved PMAG
  const rMagGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.024, -0.058],
        [0.018, -0.058],
        [0.028, 0.058],
        [-0.014, 0.058],
      ],
      0.026,
      0.0018
    )
  );
  rMagGeo.rotateY(Math.PI * 0.5);
  const rMag = new THREE.Mesh(rMagGeo, fdeMat);
  rMag.position.set(0, -0.052, -0.072);

  // Ventilated quad-rail handguard + angled foregrip + PEQ-15 laser box
  const rHandguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.048, 0.2)), darkReceiverMat);
  rHandguard.position.set(0, 0.028, -0.22);
  for (let v = 0; v < 5; v++) {
    const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.049, 0.014, 0.02)), darkRecessMat);
    vent.position.set(0, 0.028, -0.145 - v * 0.036);
    rifleGroup.add(vent);
  }
  const rPeq = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.02, 0.054)), fdeMat);
  rPeq.position.set(-0.022, 0.058, -0.24);
  const rPeqDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.004, 8)), laserRedMat);
  rPeqDot.position.set(-0.022, 0.058, -0.268);
  rPeqDot.rotation.y = Math.PI;

  const rVertGrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.068, 10)), polymerBlackMat);
  rVertGrip.position.set(0, -0.024, -0.21);
  const rBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.011, 0.14, 12)), chromeBarrelMat);
  rBarrel.rotation.x = Math.PI * 0.5;
  rBarrel.position.set(0, 0.03, -0.375);
  const rFlashHider = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.012, 0.036, 10)), steelMat);
  rFlashHider.rotation.x = Math.PI * 0.5;
  rFlashHider.position.set(0, 0.03, -0.45);

  addPicatinnyRail(rifleGroup, 0.36, 0.024, 0.056, -0.14, polymerBlackMat, trackGeo);
  const holoHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.034, 0.056)), polymerBlackMat);
  holoHood.position.set(0, 0.075, -0.045);
  const holoGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.026, 0.02)), opticRedGlassMat);
  holoGlass.position.set(0, 0.078, -0.045);
  const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.007, 0.024, 0.014)), frontSightGlowMat);
  frontPost.position.set(0, 0.068, -0.295);

  rifleGroup.add(
    rGrip,
    rReceiver,
    rBoltPort,
    rStock,
    rMag,
    rHandguard,
    rPeq,
    rPeqDot,
    rVertGrip,
    rBarrel,
    rFlashHider,
    holoHood,
    holoGlass,
    frontPost
  );
  rifleGroup.visible = false;

  // =========================================================================
  // 4. M870 Tactical Pump Shotgun (breacher muzzle + ribbed pump + 5-shell saddle)
  // =========================================================================
  const shotgunGroup = new THREE.Group();
  const sgGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.088, 0.048)), polymerBlackMat);
  sgGrip.position.set(0, -0.034, 0.02);
  sgGrip.rotation.x = 0.34;
  const sgStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.064, 0.145)), polymerBlackMat);
  sgStock.position.set(0, 0.012, 0.125);

  const sgReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.215)), darkReceiverMat);
  sgReceiver.position.set(0, 0.022, -0.035);
  const sgBolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.022, 0.058)), chromeBarrelMat);
  sgBolt.position.set(0.024, 0.03, -0.035);

  const sgBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.016, 0.36, 14)), steelMat);
  sgBarrel.rotation.x = Math.PI * 0.5;
  sgBarrel.position.set(0, 0.038, -0.29);
  const sgBreacher = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.016, 0.036, 10)), darkReceiverMat);
  sgBreacher.rotation.x = Math.PI * 0.5;
  sgBreacher.position.set(0, 0.038, -0.478);

  const sgTubeMag = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.31, 12)), darkReceiverMat);
  sgTubeMag.rotation.x = Math.PI * 0.5;
  sgTubeMag.position.set(0, 0.01, -0.265);
  const sgClamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.05, 0.016)), steelMat);
  sgClamp.position.set(0, 0.024, -0.4);

  // Ribbed pump forend (`shotgunPump`)
  const shotgunPump = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.135, 12)), polymerBlackMat);
  shotgunPump.rotation.x = Math.PI * 0.5;
  shotgunPump.position.set(0, 0.008, -0.24);
  for (let pr = 0; pr < 6; pr++) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0255, 0.0022, 6, 14)), tanAnodizedMat);
    ring.position.set(0, -0.05 + pr * 0.02, 0);
    ring.rotation.x = Math.PI * 0.5;
    shotgunPump.add(ring);
  }

  for (let s = 0; s < 5; s++) {
    const shell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0075, 0.0075, 0.034, 10)), shellRedMat);
    shell.position.set(-0.029, 0.024, 0.005 - s * 0.021);
    const primer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0078, 0.0078, 0.009, 10)), brassMat);
    primer.position.set(-0.029, 0.042, 0.005 - s * 0.021);
    shotgunGroup.add(shell, primer);
  }

  addPicatinnyRail(shotgunGroup, 0.13, 0.022, 0.055, -0.02, polymerBlackMat, trackGeo);
  const sgGhostRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.012, 0.0028, 8, 16)), rearSightGlowMat);
  sgGhostRing.position.set(0, 0.068, 0.02);
  const sgBead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.005, 8, 8)), frontSightGlowMat);
  sgBead.position.set(0, 0.058, -0.455);

  shotgunGroup.add(
    sgGrip,
    sgStock,
    sgReceiver,
    sgBolt,
    sgBarrel,
    sgBreacher,
    sgTubeMag,
    sgClamp,
    shotgunPump,
    sgGhostRing,
    sgBead
  );
  shotgunGroup.visible = false;

  // =========================================================================
  // 5. AWP Magnum Sniper Rifle (thumbhole olive chassis + turrets + fluted barrel + tank brake + bipod)
  // =========================================================================
  const sniperGroup = new THREE.Group();
  const snChassisGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.145, -0.028],
        [0.145, -0.026],
        [0.145, 0.028],
        [-0.13, 0.028],
      ],
      0.044,
      0.0025
    )
  );
  snChassisGeo.rotateY(Math.PI * 0.5);
  const snChassis = new THREE.Mesh(snChassisGeo, oliveChassisMat);
  snChassis.position.set(0, 0.018, -0.065);

  const snStockGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.075, -0.036],
        [0.072, -0.04],
        [0.075, 0.028],
        [0.01, 0.034],
        [-0.075, 0.026],
      ],
      0.038,
      0.0025
    )
  );
  snStockGeo.rotateY(Math.PI * 0.5);
  const snStock = new THREE.Mesh(snStockGeo, oliveChassisMat);
  snStock.position.set(0, 0.006, 0.13);

  const snCheekPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.016, 0.088)), polymerBlackMat);
  snCheekPad.position.set(0, 0.04, 0.12);
  const snMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.072, 0.064)), darkReceiverMat);
  snMag.position.set(0, -0.026, -0.07);

  // Polished steel bolt + swept bolt handle
  const snAction = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 12)), darkReceiverMat);
  snAction.rotation.x = Math.PI * 0.5;
  snAction.position.set(0, 0.038, -0.03);
  const snBoltHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.044, 8)), chromeBarrelMat);
  snBoltHandle.rotation.z = Math.PI * 0.42;
  snBoltHandle.position.set(0.026, 0.034, 0.01);
  const snBoltKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.01, 10, 10)), polymerBlackMat);
  snBoltKnob.position.set(0.045, 0.026, 0.01);

  const snBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.015, 0.36, 14)), steelMat);
  snBarrel.rotation.x = Math.PI * 0.5;
  snBarrel.position.set(0, 0.038, -0.35);
  const snBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.024, 0.056)), darkReceiverMat);
  snBrake.position.set(0, 0.038, -0.548);
  [-0.534, -0.556].forEach((pz) => {
    const port = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.041, 0.012, 0.011)), darkRecessMat);
    port.position.set(0, 0.038, pz);
    sniperGroup.add(port);
  });

  // Folded Twin Bipod Legs
  [-0.028, 0.028].forEach((bx) => {
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.145, 8)), steelMat);
    leg.rotation.x = Math.PI * 0.5;
    leg.position.set(bx, -0.014, -0.25);
    const foot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.008, 0.016, 8)), polymerBlackMat);
    foot.rotation.x = Math.PI * 0.5;
    foot.position.set(bx, -0.014, -0.175);
    sniperGroup.add(leg, foot);
  });

  // Magnified Sniper Scope + Elevation/Windage Turrets + Sapphire Optics
  addPicatinnyRail(sniperGroup, 0.16, 0.024, 0.056, -0.04, polymerBlackMat, trackGeo);
  [-0.015, -0.095].forEach((rz) => {
    const ring = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 14)), darkReceiverMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(0, 0.078, rz);
    sniperGroup.add(ring);
  });
  const snScopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 14)), polymerBlackMat);
  snScopeTube.rotation.x = Math.PI * 0.5;
  snScopeTube.position.set(0, 0.078, -0.065);
  const snScopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.027, 0.018, 0.058, 16)), polymerBlackMat);
  snScopeBell.rotation.x = Math.PI * 0.5;
  snScopeBell.position.set(0, 0.078, -0.19);
  const snScopeEye = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.018, 0.044, 14)), polymerBlackMat);
  snScopeEye.rotation.x = Math.PI * 0.5;
  snScopeEye.position.set(0, 0.078, 0.052);
  const snTurretTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 12)), tanAnodizedMat);
  snTurretTop.position.set(0, 0.1, -0.055);
  const snTurretSide = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 12)), tanAnodizedMat);
  snTurretSide.rotation.z = Math.PI * 0.5;
  snTurretSide.position.set(-0.022, 0.078, -0.055);
  const snLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.019, 14)), opticCyanGlassMat);
  snLens.position.set(0, 0.078, 0.075);

  sniperGroup.add(
    snChassis,
    snStock,
    snCheekPad,
    snMag,
    snAction,
    snBoltHandle,
    snBoltKnob,
    snBarrel,
    snBrake,
    snScopeTube,
    snScopeBell,
    snScopeEye,
    snTurretTop,
    snTurretSide,
    snLens
  );
  sniperGroup.visible = false;

  // =========================================================================
  // 6. M32 Revolving 40mm Grenade Launcher (6-shot chambered cylinder + quadrant sight)
  // =========================================================================
  const glGroup = new THREE.Group();
  const glGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.088, 0.044)), polymerBlackMat);
  glGrip.position.set(0, -0.038, 0.026);
  glGrip.rotation.x = 0.28;
  const glFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.042, 0.18)), darkReceiverMat);
  glFrame.position.set(0, 0.048, -0.06);

  const grenadeDrum = new THREE.Group();
  grenadeDrum.position.set(0, 0.015, -0.085);
  const drumCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.09, 16)), darkReceiverMat);
  drumCore.rotation.x = Math.PI * 0.5;
  grenadeDrum.add(drumCore);
  for (let c = 0; c < 6; c++) {
    const a = (c * Math.PI * 2) / 6;
    const caseMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 10)), oliveChassisMat);
    caseMesh.rotation.x = Math.PI * 0.5;
    caseMesh.position.set(Math.cos(a) * 0.031, Math.sin(a) * 0.031, 0.01);
    const bandMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0162, 0.0162, 0.014, 10)), copperMat);
    bandMesh.rotation.x = Math.PI * 0.5;
    bandMesh.position.set(Math.cos(a) * 0.031, Math.sin(a) * 0.031, -0.025);
    const noseMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0155, 10, 8)), brassMat);
    noseMesh.position.set(Math.cos(a) * 0.031, Math.sin(a) * 0.031, -0.036);
    grenadeDrum.add(caseMesh, bandMesh, noseMesh);
  }
  const glBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.027, 0.029, 0.23, 14)), steelMat);
  glBarrel.rotation.x = Math.PI * 0.5;
  glBarrel.position.set(0, 0.02, -0.245);
  const glForegrip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.014, 0.062, 10)), polymerBlackMat);
  glForegrip.position.set(0, -0.024, -0.245);
  addPicatinnyRail(glGroup, 0.14, 0.024, 0.072, -0.06, polymerBlackMat, trackGeo);
  const glSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.026, 0.036)), darkReceiverMat);
  glSight.position.set(0, 0.088, -0.05);
  const glSightGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.006, 0.008)), frontSightGlowMat);
  glSightGlow.position.set(0, 0.09, -0.065);
  glGroup.add(glGrip, glFrame, grenadeDrum, glBarrel, glForegrip, glSight, glSightGlow);
  glGroup.visible = false;

  // =========================================================================
  // 7. RPG-7 Rocket Launcher (flared bell + walnut staves + PGO-7 optical sight + PG-7V rocket)
  // =========================================================================
  const rpgGroup = new THREE.Group();
  const rpgTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.54, 16)), oliveChassisMat);
  rpgTube.rotation.x = Math.PI * 0.5;
  rpgTube.position.set(0, 0.058, -0.09);
  const rpgHeatShield = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.22, 14)), walnutWoodMat);
  rpgHeatShield.rotation.x = Math.PI * 0.5;
  rpgHeatShield.position.set(0, 0.058, -0.04);
  [-0.13, 0.05].forEach((cz) => {
    const clamp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 14)), steelMat);
    clamp.rotation.x = Math.PI * 0.5;
    clamp.position.set(0, 0.058, cz);
    rpgGroup.add(clamp);
  });
  const rpgFlare = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.038, 0.078, 16)), darkReceiverMat);
  rpgFlare.rotation.x = Math.PI * 0.5;
  rpgFlare.position.set(0, 0.058, -0.375);
  const rpgGrip1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.088, 0.036)), walnutWoodMat);
  rpgGrip1.position.set(0, -0.012, -0.02);
  rpgGrip1.rotation.x = 0.22;
  const rpgGrip2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.08, 0.032)), polymerBlackMat);
  rpgGrip2.position.set(0, -0.014, -0.15);
  const rpgSightMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.034, 0.032)), steelMat);
  rpgSightMount.position.set(-0.028, 0.085, -0.18);
  const rpgPgoTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.088, 12)), darkReceiverMat);
  rpgPgoTube.rotation.x = Math.PI * 0.5;
  rpgPgoTube.position.set(-0.034, 0.104, -0.18);

  const rpgWarhead = new THREE.Group();
  rpgWarhead.position.set(0, 0.058, -0.445);
  const whStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.1, 12)), steelMat);
  whStem.rotation.x = Math.PI * 0.5;
  const whConeF = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.048, 0.115, 14)), oliveChassisMat);
  whConeF.rotation.x = -Math.PI * 0.5;
  whConeF.position.z = -0.085;
  const whConeB = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.048, 0.055, 14)), copperMat);
  whConeB.rotation.x = Math.PI * 0.5;
  whConeB.position.z = -0.01;
  const whFuse = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.011, 0.03, 10)), chromeBarrelMat);
  whFuse.rotation.x = Math.PI * 0.5;
  whFuse.position.z = -0.145;
  rpgWarhead.add(whStem, whConeF, whConeB, whFuse);
  rpgGroup.add(rpgTube, rpgHeatShield, rpgFlare, rpgGrip1, rpgGrip2, rpgSightMount, rpgPgoTube, rpgWarhead);
  rpgGroup.visible = false;

  // =========================================================================
  // 8. M134 Vulcan 6-Barrel Gatling Minigun (linked brass ammo belt + motor fins + 6 spinning barrels)
  // =========================================================================
  const minigunGroup = new THREE.Group();
  const mgHousing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.058, 0.22, 16)), darkReceiverMat);
  mgHousing.rotation.x = Math.PI * 0.5;
  mgHousing.position.set(0, 0.008, -0.05);
  const mgMotor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.13, 12)), steelMat);
  mgMotor.rotation.x = Math.PI * 0.5;
  mgMotor.position.set(0, 0.058, -0.04);
  const mgHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.018, 0.145)), polymerBlackMat);
  mgHandle.position.set(0, 0.106, -0.07);

  // Brass ammo belt links curving into feeder
  const mgChute = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.068, 0.11)), darkReceiverMat);
  mgChute.position.set(-0.065, -0.018, -0.05);
  mgChute.rotation.z = 0.28;
  for (let b = 0; b < 7; b++) {
    const roundShell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.036, 8)), brassMat);
    roundShell.rotation.x = Math.PI * 0.5;
    roundShell.position.set(-0.075 - b * 0.004, -0.032 - b * 0.011, -0.05);
    const tip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.0055, 0.014, 8)), copperMat);
    tip.rotation.x = -Math.PI * 0.5;
    tip.position.set(-0.075 - b * 0.004, -0.032 - b * 0.011, -0.074);
    minigunGroup.add(roundShell, tip);
  }

  const minigunBarrels = new THREE.Group();
  minigunBarrels.position.set(0, 0.008, -0.17);
  [-0.08, -0.2, -0.32].forEach((cz, idx) => {
    const rClamp = 0.053 - idx * 0.003;
    const clamp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rClamp, rClamp, 0.016, 14)), steelMat);
    clamp.rotation.x = Math.PI * 0.5;
    clamp.position.z = cz;
    minigunBarrels.add(clamp);
  });
  for (let b = 0; b < 6; b++) {
    const ang = (b * Math.PI * 2) / 6;
    const singleBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.35, 10)), chromeBarrelMat);
    singleBarrel.rotation.x = Math.PI * 0.5;
    singleBarrel.position.set(Math.cos(ang) * 0.034, Math.sin(ang) * 0.034, -0.175);
    const muzzleTip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0095, 0.0095, 0.022, 10)), copperMat);
    muzzleTip.rotation.x = Math.PI * 0.5;
    muzzleTip.position.set(Math.cos(ang) * 0.034, Math.sin(ang) * 0.034, -0.345);
    minigunBarrels.add(singleBarrel, muzzleTip);
  }
  minigunGroup.add(mgHousing, mgMotor, mgHandle, mgChute, minigunBarrels);
  minigunGroup.visible = false;

  // =========================================================================
  // 9. High-Pressure Flamethrower (twin pressurized tanks + gauge + perforated shroud + pilot)
  // =========================================================================
  const flameGroup = new THREE.Group();
  const flFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.28)), darkReceiverMat);
  flFrame.position.set(0, 0.024, -0.11);
  const flTank1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.165, 14)), shellRedMat);
  flTank1.rotation.x = Math.PI * 0.5;
  flTank1.position.set(-0.028, -0.022, -0.1);
  const flTank2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.165, 14)), brassMat);
  flTank2.rotation.x = Math.PI * 0.5;
  flTank2.position.set(0.028, -0.022, -0.1);
  const flGauge = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 12)), chromeBarrelMat);
  flGauge.rotation.x = Math.PI * 0.5;
  flGauge.position.set(-0.026, 0.046, -0.04);
  const flShroud = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.19, 12)), steelMat);
  flShroud.rotation.x = Math.PI * 0.5;
  flShroud.position.set(0, 0.026, -0.33);
  const flNozzle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.02, 0.25, 12)), darkReceiverMat);
  flNozzle.rotation.x = Math.PI * 0.5;
  flNozzle.position.set(0, 0.026, -0.35);
  const flamePilot = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.014, 0.044, 10)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 }))
  );
  flamePilot.rotation.x = -Math.PI * 0.3;
  flamePilot.position.set(0, 0.042, -0.475);
  flameGroup.add(flFrame, flTank1, flTank2, flGauge, flShroud, flNozzle, flamePilot);
  flameGroup.visible = false;

  // =========================================================================
  // 10. Tactical Electromagnetic Railgun (chamfered alloy chassis + glowing twin rails + 5 coils)
  // =========================================================================
  const railGroup = new THREE.Group();
  const rgBodyGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.12, -0.03],
        [0.12, -0.03],
        [0.12, 0.028],
        [-0.08, 0.036],
        [-0.12, 0.018],
      ],
      0.056,
      0.0028
    )
  );
  rgBodyGeo.rotateY(Math.PI * 0.5);
  const rgBody = new THREE.Mesh(rgBodyGeo, tanAnodizedMat);
  rgBody.position.set(0, 0.02, -0.045);

  const rgGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.088, 0.042)), polymerBlackMat);
  rgGrip.position.set(0, -0.036, 0.015);
  rgGrip.rotation.x = 0.24;
  const rgDisplay = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.014, 0.006)), cyanGlowMat);
  rgDisplay.position.set(0, 0.044, 0.072);

  const rgRailTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.016, 0.36)), chromeBarrelMat);
  rgRailTop.position.set(0, 0.046, -0.33);
  const rgRailBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.016, 0.36)), chromeBarrelMat);
  rgRailBot.position.set(0, 0.008, -0.33);
  const rgCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.013, 0.016, 0.33)), cyanGlowMat);
  rgCore.position.set(0, 0.027, -0.315);

  for (let k = 0; k < 5; k++) {
    const coil = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.016)), polymerBlackMat);
    coil.position.set(0, 0.027, -0.185 - k * 0.068);
    const coilTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.012, 0.006)), copperMat);
    coilTrim.position.set(0, 0.027, -0.185 - k * 0.068);
    railGroup.add(coil, coilTrim);
  }
  const rgScope = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.028, 0.075)), darkReceiverMat);
  rgScope.position.set(0, 0.074, -0.055);
  const rgScopeLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.022, 0.018)), opticCyanGlassMat);
  rgScopeLens.position.set(0, 0.074, -0.017);
  railGroup.add(rgBody, rgGrip, rgDisplay, rgRailTop, rgRailBot, rgCore, rgScope, rgScopeLens);
  railGroup.visible = false;

  // =========================================================================
  // 11. Neon Plasma Blaster (cutaway glowing reactor cylinder + stepped muzzle emitters)
  // =========================================================================
  const plasmaGroup = new THREE.Group();
  const plGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.09, 0.044)), polymerBlackMat);
  plGrip.position.set(0, -0.036, 0.012);
  plGrip.rotation.x = 0.25;
  const plFrameGeo = trackGeo(
    createExtrudedShape(
      [
        [-0.105, -0.022],
        [0.105, -0.022],
        [0.105, 0.024],
        [-0.08, 0.024],
      ],
      0.044,
      0.0025
    )
  );
  plFrameGeo.rotateY(Math.PI * 0.5);
  const plFrame = new THREE.Mesh(plFrameGeo, tanAnodizedMat);
  plFrame.position.set(0, 0.022, -0.06);
  const plCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.088, 12)), purpleGlowMat);
  plCore.rotation.x = Math.PI * 0.5;
  plCore.position.set(0, 0.038, -0.08);
  const plMuzzle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.015, 0.075, 12)), darkReceiverMat);
  plMuzzle.rotation.x = Math.PI * 0.5;
  plMuzzle.position.set(0, 0.026, -0.195);
  const plSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.024)), purpleGlowMat);
  plSight.position.set(0, 0.056, -0.02);
  plasmaGroup.add(plGrip, plFrame, plCore, plMuzzle, plSight);
  plasmaGroup.visible = false;

  // =========================================================================
  // 12. Acoustic Shockwave Cannon (parabolic emitter dish + 3 suspended brass resonance rings)
  // =========================================================================
  const shockGroup = new THREE.Group();
  const scBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.058, 0.22)), tanAnodizedMat);
  scBody.position.set(0, 0.02, -0.05);
  const scGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.086, 0.042)), polymerBlackMat);
  scGrip.position.set(0, -0.036, 0.015);
  scGrip.rotation.x = 0.24;
  const scDish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.026, 0.14, 16)), chromeBarrelMat);
  scDish.rotation.x = Math.PI * 0.5;
  scDish.position.set(0, 0.024, -0.225);
  const scEmitter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.025, 12, 12)), tealGlowMat);
  scEmitter.position.set(0, 0.024, -0.27);
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.04 + r * 0.011, 0.0042, 8, 18)), brassMat);
    ring.position.set(0, 0.024, -0.18 - r * 0.044);
    shockGroup.add(ring);
  }
  for (let st = 0; st < 3; st++) {
    const a = (st * Math.PI * 2) / 3;
    const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.145, 6)), darkReceiverMat);
    strut.rotation.x = Math.PI * 0.5;
    strut.position.set(Math.cos(a) * 0.052, 0.024 + Math.sin(a) * 0.052, -0.225);
    shockGroup.add(strut);
  }
  shockGroup.add(scBody, scGrip, scDish, scEmitter);
  shockGroup.visible = false;

  const meshes: Record<FpsWeaponId, THREE.Group> = {
    pistol: pistolGroup,
    smg: smgGroup,
    rifle: rifleGroup,
    shotgun: shotgunGroup,
    sniper: sniperGroup,
    grenade_launcher: glGroup,
    rpg: rpgGroup,
    minigun: minigunGroup,
    flamethrower: flameGroup,
    railgun_fps: railGroup,
    plasma_pistol: plasmaGroup,
    shockwave_cannon: shockGroup,
  };

  return {
    meshes,
    slideMesh,
    minigunBarrels,
    shotgunPump,
    rpgWarhead,
    grenadeDrum,
    flamePilot,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
