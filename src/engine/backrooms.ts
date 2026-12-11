import * as THREE from 'three';

const GRID_SIZE = 11;
const CELL_SIZE = 5.2;
const WALL_HEIGHT = 3.85;
const HALF_WORLD = GRID_SIZE * CELL_SIZE * 0.5;

// Level 0 ("The Lobby") — Note: (gx=1, gz=10) behind spawn (1,9) opens into Level 2 maintenance portal!
const BACKROOMS_LAYOUT_L0: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1],
  [1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1],
  [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

// Level 2 ("Pipe Dreams") — Long maintenance corridors lined with pipes & claustrophobic loops
const BACKROOMS_LAYOUT_L2: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1],
  [1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
  [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

function createBackroomsWallpaperTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = '#cfbe65';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 48) {
    ctx.fillStyle = 'rgba(148, 130, 52, 0.34)';
    ctx.fillRect(x, 0, 14, 480);
    bctx.fillStyle = '#9a9a9a';
    bctx.fillRect(x, 0, 14, 480);

    ctx.fillStyle = 'rgba(72, 60, 22, 0.28)';
    ctx.fillRect(x + 46, 0, 2, 480);
    bctx.fillStyle = '#555555';
    bctx.fillRect(x + 46, 0, 2, 480);

    ctx.fillStyle = 'rgba(122, 106, 38, 0.25)';
    ctx.strokeStyle = 'rgba(116, 99, 34, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 24; y < 465; y += 52) {
      ctx.beginPath();
      ctx.moveTo(x + 31, y - 14);
      ctx.lineTo(x + 40, y);
      ctx.lineTo(x + 31, y + 14);
      ctx.lineTo(x + 22, y);
      ctx.closePath();
      ctx.fill();

      bctx.fillStyle = '#a8a8a8';
      bctx.beginPath();
      bctx.moveTo(x + 31, y - 14);
      bctx.lineTo(x + 40, y);
      bctx.lineTo(x + 31, y + 14);
      bctx.lineTo(x + 22, y);
      bctx.closePath();
      bctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + 24, y + 24);
      ctx.lineTo(x + 31, y + 17);
      ctx.lineTo(x + 38, y + 24);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 18; i++) {
    const sx = (i * 73) % 512;
    const rad = 28 + (i % 4) * 18;
    const gTop = ctx.createRadialGradient(sx, 14, 2, sx, 14, rad);
    gTop.addColorStop(0, 'rgba(76, 65, 25, 0.42)');
    gTop.addColorStop(1, 'rgba(76, 65, 25, 0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(sx - rad, 0, rad * 2, rad * 1.4);

    const gBot = ctx.createRadialGradient((sx + 140) % 512, 468, 4, (sx + 140) % 512, 468, rad * 1.3);
    gBot.addColorStop(0, 'rgba(54, 45, 16, 0.56)');
    gBot.addColorStop(1, 'rgba(54, 45, 16, 0)');
    ctx.fillStyle = gBot;
    ctx.fillRect(((sx + 140) % 512) - rad * 1.3, 468 - rad * 1.3, rad * 2.6, rad * 1.6);
  }

  for (let i = 0; i < 2400; i++) {
    const px = Math.abs((Math.sin(i * 19.31) * 43758.5) % 1) * 512;
    const py = Math.abs((Math.sin(i * 41.73) * 19341.2) % 1) * 480;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(px, py, 2, 2);
  }

  ctx.fillStyle = '#3f3119';
  ctx.fillRect(0, 476, 512, 36);
  ctx.fillStyle = '#5c4827';
  ctx.fillRect(0, 476, 512, 5);
  bctx.fillStyle = '#d4d4d4';
  bctx.fillRect(0, 476, 512, 36);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

function createLevel2ConcreteTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d')!;

  // Damp stained industrial concrete walls (Pipe Dreams)
  ctx.fillStyle = '#3d4249';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Formwork concrete slab joints & rust streaks
  ctx.strokeStyle = 'rgba(18, 20, 24, 0.55)';
  ctx.lineWidth = 4;
  bctx.strokeStyle = '#404040';
  bctx.lineWidth = 5;
  for (let y = 0; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(512, y);
    bctx.stroke();
  }
  for (let x = 0; x < 512; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Rust drip stains + damp patches
  for (let i = 0; i < 24; i++) {
    const rx = (i * 59 + 17) % 512;
    const ry = (i * 97) % 380;
    const h = 40 + (i % 5) * 28;
    const g = ctx.createLinearGradient(rx, ry, rx, ry + h);
    g.addColorStop(0, 'rgba(124, 45, 18, 0.42)');
    g.addColorStop(1, 'rgba(124, 45, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx - 7, ry, 14, h);
  }

  // Hazard yellow-black industrial stripe near base
  ctx.fillStyle = '#854d0e';
  ctx.fillRect(0, 444, 512, 24);
  ctx.fillStyle = '#18181b';
  for (let sx = -32; sx < 544; sx += 36) {
    ctx.beginPath();
    ctx.moveTo(sx, 468);
    ctx.lineTo(sx + 18, 444);
    ctx.lineTo(sx + 34, 444);
    ctx.lineTo(sx + 16, 468);
    ctx.closePath();
    ctx.fill();
  }

  // Dark steel baseboard
  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 468, 512, 44);

  for (let i = 0; i < 3200; i++) {
    const px = Math.abs((Math.sin(i * 23.17) * 29451.7) % 1) * 512;
    const py = Math.abs((Math.sin(i * 61.93) * 14923.4) % 1) * 444;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(px, py, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

function createBackroomsCarpetTextures(anisotropy: number, level: 0 | 2): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;

  if (level === 2) {
    // Wet industrial dark concrete & steel grating floor
    ctx.fillStyle = '#272b30';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#8e8e8e';
    rctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(12, 14, 18, 0.55)';
    ctx.lineWidth = 4;
    for (let x = 0; x <= 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    for (let i = 0; i < 4200; i++) {
      const x = Math.abs((Math.sin(i * 15.3) * 43758.5) % 1) * 512;
      const y = Math.abs((Math.sin(i * 88.1) * 23421.6) % 1) * 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(92, 42, 24, 0.14)' : 'rgba(180, 190, 205, 0.08)';
      ctx.fillRect(x, y, 3, 3);
    }
  } else {
    ctx.fillStyle = '#97844d';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#e8e8e8';
    rctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 6500; i++) {
      const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
      const y = Math.abs((Math.sin(i * 78.233) * 23421.631) % 1) * 512;
      ctx.fillStyle =
        i % 4 === 0
          ? 'rgba(58, 48, 20, 0.34)'
          : i % 2 === 0
            ? 'rgba(182, 165, 102, 0.25)'
            : 'rgba(122, 106, 56, 0.22)';
      ctx.fillRect(x, y, 4, 2);
    }
  }

  const puddles = [
    [130, 180, 74],
    [360, 120, 58],
    [280, 380, 88],
    [430, 410, 50],
  ];
  puddles.forEach(([px, py, pr]) => {
    const g = ctx.createRadialGradient(px, py, 8, px, py, pr);
    g.addColorStop(0, level === 2 ? 'rgba(10, 14, 18, 0.65)' : 'rgba(54, 44, 18, 0.44)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    const rg = rctx.createRadialGradient(px, py, 6, px, py, pr);
    rg.addColorStop(0, 'rgba(35, 35, 35, 0.9)');
    rg.addColorStop(1, 'rgba(200, 200, 200, 0)');
    rctx.fillStyle = rg;
    rctx.beginPath();
    rctx.arc(px, py, pr, 0, Math.PI * 2);
    rctx.fill();
  });

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 14);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(14, 14);
  roughnessMap.anisotropy = anisotropy;

  return { map, roughnessMap };
}

function createCeilingTileTexture(anisotropy: number, level: 0 | 2): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (level === 2) {
    ctx.fillStyle = '#20242a';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#111418';
    ctx.lineWidth = 8;
    for (let x = 0; x <= 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#c8bf92';
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = 'rgba(72, 66, 42, 0.25)';
    for (let i = 0; i < 3200; i++) {
      const px = Math.abs((Math.sin(i * 33.17) * 9124.7) % 1) * 512;
      const py = Math.abs((Math.sin(i * 91.53) * 4412.3) % 1) * 512;
      ctx.fillRect(px, py, 2, 2);
    }

    const g = ctx.createRadialGradient(190, 310, 12, 190, 310, 75);
    g.addColorStop(0, 'rgba(90, 74, 34, 0.35)');
    g.addColorStop(1, 'rgba(90, 74, 34, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(110, 230, 160, 160);

    ctx.strokeStyle = '#7c7450';
    ctx.lineWidth = 6;
    for (let x = 0; x <= 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 0; y <= 512; y += 256) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = anisotropy;
  return tex;
}

function createPortalSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#f87171';
  ctx.font = 'bold 46px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LEVEL 2 // PIPE DREAMS', 256, 76);

  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('▼ MAINTENANCE DOORWAY ▼', 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface MonsterRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  tendrils: THREE.Mesh[];
  heartCore: THREE.Mesh;
  auraLight: THREE.PointLight;
}

function createBackroomsMonsterRig(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): MonsterRig {
  const root = new THREE.Group();

  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x09080b,
      roughness: 0.56,
      metalness: 0.24,
    })
  );
  const skullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1714,
      roughness: 0.48,
      metalness: 0.16,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
    })
  );
  const coreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
    })
  );
  const mouthMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x020202,
    })
  );

  const torso = new THREE.Group();
  torso.position.y = 1.56;
  root.add(torso);

  const spine = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.115, 0.088, 1.26, 9)), bodyMat);
  spine.position.y = 0.5;
  torso.add(spine);

  const heartCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.12, 1)), coreMat);
  heartCore.position.set(0, 0.64, 0.05);
  torso.add(heartCore);

  for (let r = 0; r < 5; r++) {
    const rib = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.25 - r * 0.022, 0.032, 6, 14)),
      bodyMat
    );
    rib.rotation.x = Math.PI / 2;
    rib.scale.set(1.18, 0.72, 1);
    rib.position.set(0, 0.24 + r * 0.18, 0.04);
    torso.add(rib);
  }

  [-1, 1].forEach((side) => {
    const blade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.08, 0.45, 5)), bodyMat);
    blade.position.set(side * 0.28, 1.05, -0.04);
    blade.rotation.z = -side * 0.62;
    blade.rotation.x = -0.25;
    torso.add(blade);
  });

  const head = new THREE.Group();
  head.position.set(0, 1.24, 0.14);
  torso.add(head);

  const cranium = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 10)), skullMat);
  cranium.scale.set(0.8, 1.38, 0.96);
  head.add(cranium);

  const jaw = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.34, 0.24)), mouthMat);
  jaw.position.set(0, -0.2, 0.12);
  head.add(jaw);

  const toothGeo = trackGeo(new THREE.ConeGeometry(0.016, 0.075, 4));
  [-0.06, -0.02, 0.02, 0.06].forEach((tx) => {
    const tTop = new THREE.Mesh(toothGeo, skullMat);
    tTop.position.set(tx, -0.07, 0.23);
    tTop.rotation.x = Math.PI;
    head.add(tTop);
  });

  [-1, 1].forEach((side) => {
    const horn = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.045, 0.42, 6)), bodyMat);
    horn.position.set(side * 0.14, 0.32, -0.02);
    horn.rotation.z = -side * 0.36;
    horn.rotation.x = -0.22;
    head.add(horn);
  });

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.038, 8, 8));
  [-0.082, 0.082].forEach((ex) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(ex, 0.08, 0.2);
    head.add(eye);
  });

  const buildArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 0.98, 0.03);
    torso.add(pivot);

    const upper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.034, 0.96, 7)), bodyMat);
    upper.position.y = -0.46;
    upper.rotation.z = side * 0.12;
    pivot.add(upper);

    const fore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.024, 1.12, 7)), bodyMat);
    fore.position.set(side * 0.08, -1.2, 0.36);
    fore.rotation.x = -0.82;
    pivot.add(fore);

    const clawGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.36, 5));
    for (let c = -1.5; c <= 1.5; c += 1) {
      const claw = new THREE.Mesh(clawGeo, bodyMat);
      claw.position.set(side * 0.08 + c * 0.042, -1.62, 0.78);
      claw.rotation.x = Math.PI * 0.72;
      pivot.add(claw);
    }
    return pivot;
  };

  const armL = buildArm(1);
  const armR = buildArm(-1);

  const buildLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.17, 1.5, 0);
    root.add(pivot);

    const thigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.058, 0.042, 0.84, 7)), bodyMat);
    thigh.position.y = -0.4;
    pivot.add(thigh);

    const shin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.026, 0.82, 7)), bodyMat);
    shin.position.y = -1.14;
    pivot.add(shin);

    return pivot;
  };

  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  const tendrils: THREE.Mesh[] = [];
  const tendrilGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.006, 1.1, 6));
  tendrilGeo.translate(0, 0.5, 0);
  for (let t = 0; t < 6; t++) {
    const tendril = new THREE.Mesh(tendrilGeo, bodyMat);
    const side = t % 2 === 0 ? 1 : -1;
    const tier = Math.floor(t / 2);
    tendril.position.set(side * (0.1 + tier * 0.11), 0.65 + tier * 0.2, -0.1);
    tendril.rotation.z = side * (0.42 + tier * 0.24);
    tendril.rotation.x = -0.34;
    torso.add(tendril);
    tendrils.push(tendril);
  }

  const auraLight = new THREE.PointLight(0xef4444, 3.2, 8.5, 1.6);
  auraLight.position.set(0, 2.25, 0.3);
  root.add(auraLight);

  return { root, torso, head, armL, armR, legL, legR, tendrils, heartCore, auraLight };
}

export interface BackroomsSession {
  level: 0 | 2;
  group: THREE.Group;
  playerSpawn: THREE.Vector3;
  monsterPos: THREE.Vector3;
  resolveWallCollision: (pos: THREE.Vector3, radius: number) => void;
  tryWallNoclipPhase: (pos: THREE.Vector3, moveDirX: number, moveDirZ: number) => boolean;
  findSafeWarpPos: (avoidPos: THREE.Vector3) => THREE.Vector3;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    survivalTime: number,
    onFootstep: (proximity01: number) => void
  ) => { monsterDist: number; caughtPlayer: boolean; enteredLevel2: boolean };
  getMonsterFaceTarget: () => THREE.Vector3;
  dispose: () => void;
}

export function createBackroomsSession(anisotropy: number, level: 0 | 2 = 0): BackroomsSession {
  const layout = level === 2 ? BACKROOMS_LAYOUT_L2 : BACKROOMS_LAYOUT_L0;
  const group = new THREE.Group();
  group.name = level === 2 ? 'backrooms_level_2' : 'backrooms_level_0';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const wallTex =
    level === 2 ? createLevel2ConcreteTextures(anisotropy) : createBackroomsWallpaperTextures(anisotropy);
  const carpetTex = createBackroomsCarpetTextures(anisotropy, level);
  const ceilingTex = createCeilingTileTexture(anisotropy, level);
  textures.push(wallTex.map, wallTex.bumpMap, carpetTex.map, carpetTex.roughnessMap, ceilingTex);

  const floorGeo = trackGeo(new THREE.PlaneGeometry(GRID_SIZE * CELL_SIZE, GRID_SIZE * CELL_SIZE));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: carpetTex.map,
      roughnessMap: carpetTex.roughnessMap,
      roughness: level === 2 ? 0.62 : 0.92,
      metalness: level === 2 ? 0.24 : 0.04,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const ceilGeo = trackGeo(new THREE.PlaneGeometry(GRID_SIZE * CELL_SIZE, GRID_SIZE * CELL_SIZE));
  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ceilingTex,
      roughness: level === 2 ? 0.68 : 0.9,
      metalness: level === 2 ? 0.42 : 0.05,
    })
  );
  const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.y = WALL_HEIGHT;
  group.add(ceilMesh);

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: wallTex.map,
      bumpMap: wallTex.bumpMap,
      bumpScale: level === 2 ? 0.05 : 0.035,
      roughness: level === 2 ? 0.72 : 0.84,
      metalness: level === 2 ? 0.22 : 0.03,
    })
  );

  const wallCoords: Array<{ cx: number; cz: number }> = [];
  const openCells: Array<{ gx: number; gz: number; cx: number; cz: number }> = [];

  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const cx = (gx + 0.5) * CELL_SIZE - HALF_WORLD;
      const cz = (gz + 0.5) * CELL_SIZE - HALF_WORLD;
      if (layout[gz][gx] === 1) {
        wallCoords.push({ cx, cz });
      } else {
        openCells.push({ gx, gz, cx, cz });
      }
    }
  }

  const wallGeo = trackGeo(new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, CELL_SIZE));
  const wallInstanced = new THREE.InstancedMesh(wallGeo, wallMat, Math.max(1, wallCoords.length));
  const dummy = new THREE.Object3D();
  wallCoords.forEach((w, idx) => {
    dummy.position.set(w.cx, WALL_HEIGHT * 0.5, w.cz);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wallInstanced.setMatrixAt(idx, dummy.matrix);
  });
  wallInstanced.instanceMatrix.needsUpdate = true;
  wallInstanced.computeBoundingSphere();
  wallInstanced.receiveShadow = true;
  group.add(wallInstanced);

  const cellCenter = (gx: number, gz: number) =>
    new THREE.Vector3((gx + 0.5) * CELL_SIZE - HALF_WORLD, 0, (gz + 0.5) * CELL_SIZE - HALF_WORLD);

  const playerSpawn = cellCenter(1, 9);
  const monsterPos = cellCenter(9, 1);

  // Level 0: Recessed Maintenance Airlock Portal directly behind player spawn (gx=1, gz=10)
  let portalGlowLight: THREE.PointLight | null = null;
  if (level === 0) {
    const portalCenter = cellCenter(1, 10);
    const steelMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x272a30, roughness: 0.45, metalness: 0.72 })
    );
    const rustPipeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7c3b20, roughness: 0.58, metalness: 0.65 })
    );
    const signTex = createPortalSignTexture();
    textures.push(signTex);
    const signMat = trackMat(new THREE.MeshBasicMaterial({ map: signTex }));

    // Heavy industrial bulkhead doorway framing the rear corridor to Level 2
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(CELL_SIZE * 0.94, 0.72, 0.55)), steelMat);
    lintel.position.set(portalCenter.x, WALL_HEIGHT - 0.36, portalCenter.z - CELL_SIZE * 0.38);
    group.add(lintel);

    [-CELL_SIZE * 0.38, CELL_SIZE * 0.38].forEach((ox) => {
      const jamb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, WALL_HEIGHT, 0.58)), steelMat);
      jamb.position.set(portalCenter.x + ox, WALL_HEIGHT * 0.5, portalCenter.z - CELL_SIZE * 0.38);
      group.add(jamb);
    });

    // Overhead pipes peeking out of the Level 2 entrance
    [-0.95, 0.95].forEach((ox) => {
      const pipe = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.11, 0.11, CELL_SIZE * 1.15, 10)),
        rustPipeMat
      );
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(portalCenter.x + ox, WALL_HEIGHT - 0.55, portalCenter.z - 0.4);
      group.add(pipe);
    });

    const signBoard = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 0.98)), signMat);
    signBoard.position.set(portalCenter.x, WALL_HEIGHT - 0.95, portalCenter.z - CELL_SIZE * 0.1);
    signBoard.rotation.y = Math.PI; // Faces North (-Z direction) toward spawn (1,9)
    group.add(signBoard);

    // Back bulkhead wall sealing the end of (1, 10)
    const rearCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, 0.35)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x1a0707 }))
    );
    rearCap.position.set(portalCenter.x, WALL_HEIGHT * 0.5, portalCenter.z + CELL_SIZE * 0.44);
    group.add(rearCap);

    portalGlowLight = new THREE.PointLight(0xef4444, 8.5, 13, 1.5);
    portalGlowLight.position.set(portalCenter.x, WALL_HEIGHT - 0.7, portalCenter.z - 0.25);
    group.add(portalGlowLight);
  }

  // Ceiling lighting: fluorescent panels in Level 0, industrial cage bulbs + overhead pipes in Level 2
  const panelCells = openCells.filter((_, idx) => idx % 2 === 0);
  if (level === 0) {
    const trofferGeo = trackGeo(new THREE.BoxGeometry(1.88, 0.08, 1.02));
    const trofferMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x52524a, roughness: 0.55, metalness: 0.45 })
    );
    const trofferInst = new THREE.InstancedMesh(trofferGeo, trofferMat, Math.max(1, panelCells.length));

    const panelGeo = trackGeo(new THREE.PlaneGeometry(1.7, 0.84));
    panelGeo.rotateX(Math.PI / 2);
    const panelMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const panelInst = new THREE.InstancedMesh(panelGeo, panelMat, Math.max(1, panelCells.length));

    panelCells.forEach((c, idx) => {
      dummy.position.set(c.cx, WALL_HEIGHT - 0.015, c.cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trofferInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(c.cx, WALL_HEIGHT - 0.06, c.cz);
      dummy.updateMatrix();
      panelInst.setMatrixAt(idx, dummy.matrix);
    });
    trofferInst.instanceMatrix.needsUpdate = true;
    panelInst.instanceMatrix.needsUpdate = true;
    trofferInst.computeBoundingSphere();
    panelInst.computeBoundingSphere();
    group.add(trofferInst, panelInst);
  } else {
    // Level 2 industrial cage lights + dense rusted steel pipes along ceiling & upper walls
    const cageGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.18, 0.44));
    const cageMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 }));
    const bulbGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
    const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfb923c }));

    const cageInst = new THREE.InstancedMesh(cageGeo, cageMat, Math.max(1, panelCells.length));
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, panelCells.length));

    panelCells.forEach((c, idx) => {
      dummy.position.set(c.cx, WALL_HEIGHT - 0.09, c.cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cageInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(c.cx, WALL_HEIGHT - 0.2, c.cz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx, dummy.matrix);
    });
    cageInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    group.add(cageInst, bulbInst);

    // Overhead & wall steel pipe runs spanning every open corridor
    const pipeMatRust = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7c3e26, roughness: 0.56, metalness: 0.65 })
    );
    const pipeMatSteel = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.78 })
    );
    const flangeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5, metalness: 0.6 })
    );
    const hPipeGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, CELL_SIZE, 10));
    const valveGeo = trackGeo(new THREE.TorusGeometry(0.18, 0.03, 6, 12));

    const rustPipes = new THREE.InstancedMesh(hPipeGeo, pipeMatRust, openCells.length * 2);
    const steelPipes = new THREE.InstancedMesh(hPipeGeo, pipeMatSteel, openCells.length * 2);
    const valves = new THREE.InstancedMesh(valveGeo, flangeMat, Math.max(1, Math.floor(openCells.length / 2)));

    let rIdx = 0;
    let sIdx = 0;
    let vIdx = 0;
    openCells.forEach((c, idx) => {
      // Main overhead pipe along X
      dummy.position.set(c.cx, WALL_HEIGHT - 0.34, c.cz - 1.35);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rustPipes.setMatrixAt(rIdx++, dummy.matrix);

      // Secondary lower pipe along Z
      dummy.position.set(c.cx + 1.45, WALL_HEIGHT - 0.52, c.cz);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      steelPipes.setMatrixAt(sIdx++, dummy.matrix);

      // High-pressure ceiling trunk pipe
      dummy.position.set(c.cx, WALL_HEIGHT - 0.25, c.cz + 1.35);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.updateMatrix();
      rustPipes.setMatrixAt(rIdx++, dummy.matrix);

      dummy.position.set(c.cx - 1.45, WALL_HEIGHT - 0.42, c.cz);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      steelPipes.setMatrixAt(sIdx++, dummy.matrix);

      if (idx % 2 === 0 && vIdx < valves.count) {
        dummy.position.set(c.cx, WALL_HEIGHT - 0.56, c.cz - 1.35);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        valves.setMatrixAt(vIdx++, dummy.matrix);
      }
    });
    rustPipes.count = rIdx;
    steelPipes.count = sIdx;
    valves.count = vIdx;
    rustPipes.instanceMatrix.needsUpdate = true;
    steelPipes.instanceMatrix.needsUpdate = true;
    valves.instanceMatrix.needsUpdate = true;
    group.add(rustPipes, steelPipes, valves);
  }

  // Fallen floor debris / pipe rubble
  const debrisTileGeo = trackGeo(
    level === 2 ? new THREE.CylinderGeometry(0.08, 0.08, 0.95, 8) : new THREE.BoxGeometry(0.85, 0.03, 0.68)
  );
  const debrisTileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: level === 2 ? 0x574c47 : 0xb0a67c,
      roughness: 0.88,
      metalness: level === 2 ? 0.5 : 0.04,
    })
  );
  const fallenCells = openCells.filter((_, idx) => idx % 6 === 2);
  const fallenInst = new THREE.InstancedMesh(debrisTileGeo, debrisTileMat, Math.max(1, fallenCells.length));
  fallenCells.forEach((c, idx) => {
    const ox = Math.sin(idx * 3.1) * 1.1;
    const oz = Math.cos(idx * 2.4) * 1.1;
    dummy.position.set(c.cx + ox, level === 2 ? 0.08 : 0.02, c.cz + oz);
    dummy.rotation.set(level === 2 ? Math.PI / 2 : 0.03, idx * 0.9, -0.02);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fallenInst.setMatrixAt(idx, dummy.matrix);
  });
  fallenInst.instanceMatrix.needsUpdate = true;
  fallenInst.computeBoundingSphere();
  group.add(fallenInst);

  // Drifting dust / hot steam particulates
  const dustCount = 420;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * (GRID_SIZE - 2) * CELL_SIZE;
    dustPositions[i * 3 + 1] = 0.25 + Math.random() * (WALL_HEIGHT - 0.5);
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * (GRID_SIZE - 2) * CELL_SIZE;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: level === 2 ? 0xfdba74 : 0xfef08a,
      size: level === 2 ? 0.06 : 0.045,
      transparent: true,
      opacity: level === 2 ? 0.5 : 0.42,
      depthWrite: false,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  // Mood lighting
  const ambLight = new THREE.AmbientLight(level === 2 ? 0x6b3a2e : 0xd9c97b, level === 2 ? 0.34 : 0.48);
  group.add(ambLight);

  const flickerLights: Array<{ light: THREE.PointLight; phase: number; base: number }> = [];
  const lightPositions = [
    [-13, -13],
    [13, -13],
    [0, 0],
    [-13, 13],
    [13, 13],
  ];
  lightPositions.forEach(([lx, lz], idx) => {
    const color = level === 2 ? (idx % 2 === 0 ? 0xf97316 : 0xef4444) : 0xfef08a;
    const baseIntensity = level === 2 ? 10.5 : 13.5;
    const ptLight = new THREE.PointLight(color, baseIntensity, 23, 1.45);
    ptLight.position.set(lx, WALL_HEIGHT - 0.35, lz);
    group.add(ptLight);
    flickerLights.push({ light: ptLight, phase: idx * 1.9, base: baseIntensity });
  });

  const monsterRig = createBackroomsMonsterRig(trackGeo, trackMat);
  monsterRig.root.position.copy(monsterPos);
  group.add(monsterRig.root);

  const resolveWallCollision = (pos: THREE.Vector3, radius: number) => {
    const halfCell = CELL_SIZE * 0.5;
    for (let iter = 0; iter < 2; iter++) {
      for (const w of wallCoords) {
        const minX = w.cx - halfCell;
        const maxX = w.cx + halfCell;
        const minZ = w.cz - halfCell;
        const maxZ = w.cz + halfCell;

        const closestX = THREE.MathUtils.clamp(pos.x, minX, maxX);
        const closestZ = THREE.MathUtils.clamp(pos.z, minZ, maxZ);
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 0.00001) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            pos.x += radius;
          }
        }
      }
    }
    const maxZLimit =
      level === 0 && Math.abs(pos.x - playerSpawn.x) < CELL_SIZE * 0.45
        ? HALF_WORLD - 0.65
        : HALF_WORLD - CELL_SIZE;
    pos.x = THREE.MathUtils.clamp(pos.x, -HALF_WORLD + CELL_SIZE, HALF_WORLD - CELL_SIZE);
    pos.z = THREE.MathUtils.clamp(pos.z, -HALF_WORLD + CELL_SIZE, maxZLimit);
  };

  const toGrid = (worldVal: number) =>
    THREE.MathUtils.clamp(Math.floor((worldVal + HALF_WORLD) / CELL_SIZE), 1, GRID_SIZE - 2);

  // Frequent Backrooms Noclip: if pushing straight into an interior 1-cell partition with open floor beyond, phase right through it!
  const tryWallNoclipPhase = (pos: THREE.Vector3, moveDirX: number, moveDirZ: number): boolean => {
    const len = Math.hypot(moveDirX, moveDirZ);
    if (len < 0.05) return false;
    const ndx = moveDirX / len;
    const ndz = moveDirZ / len;

    const gx = toGrid(pos.x);
    const gz = toGrid(pos.z);
    const stepX = Math.abs(ndx) >= Math.abs(ndz) ? Math.sign(ndx) : 0;
    const stepZ = stepX === 0 ? Math.sign(ndz) : 0;
    if (stepX === 0 && stepZ === 0) return false;

    const wallGx = gx + stepX;
    const wallGz = gz + stepZ;
    const beyondGx = gx + stepX * 2;
    const beyondGz = gz + stepZ * 2;

    if (
      wallGx <= 0 ||
      wallGx >= GRID_SIZE - 1 ||
      wallGz <= 0 ||
      wallGz >= GRID_SIZE - 1 ||
      beyondGx <= 0 ||
      beyondGx >= GRID_SIZE - 1 ||
      beyondGz <= 0 ||
      beyondGz >= GRID_SIZE - 1
    ) {
      return false;
    }

    if (layout[wallGz][wallGx] === 1 && layout[beyondGz][beyondGx] === 0) {
      const dest = cellCenter(beyondGx, beyondGz);
      pos.x = dest.x;
      pos.z = dest.z;
      return true;
    }
    return false;
  };

  const findSafeWarpPos = (avoidPos: THREE.Vector3): THREE.Vector3 => {
    const valid = openCells.filter((c) => {
      if (c.gz >= 10) return false;
      const dist = Math.hypot(c.cx - avoidPos.x, c.cz - avoidPos.z);
      return dist > 9.5;
    });
    const pool = valid.length > 0 ? valid : openCells.filter((c) => c.gz < 10);
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? { cx: playerSpawn.x, cz: playerSpawn.z };
    return new THREE.Vector3(picked.cx, 0, picked.cz);
  };

  const findNextTarget = (fromPos: THREE.Vector3, toPos: THREE.Vector3): THREE.Vector3 => {
    const sx = toGrid(fromPos.x);
    const sz = toGrid(fromPos.z);
    const tx = toGrid(toPos.x);
    const tz = toGrid(toPos.z);

    if (sx === tx && sz === tz) {
      return toPos.clone();
    }

    const visited = new Uint8Array(GRID_SIZE * GRID_SIZE);
    const parent = new Int16Array(GRID_SIZE * GRID_SIZE).fill(-1);
    const queue: number[] = [];
    const startIdx = sz * GRID_SIZE + sx;
    const targetIdx = tz * GRID_SIZE + tx;
    visited[startIdx] = 1;
    queue.push(startIdx);

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let found = false;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur === targetIdx) {
        found = true;
        break;
      }
      const cx = cur % GRID_SIZE;
      const cz = Math.floor(cur / GRID_SIZE);
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
        if (layout[nz][nx] === 1) continue;
        const nIdx = nz * GRID_SIZE + nx;
        if (!visited[nIdx]) {
          visited[nIdx] = 1;
          parent[nIdx] = cur;
          queue.push(nIdx);
        }
      }
    }

    if (!found) return toPos.clone();

    let step = targetIdx;
    while (parent[step] !== -1 && parent[step] !== startIdx) {
      step = parent[step];
    }
    const nextX = step % GRID_SIZE;
    const nextZ = Math.floor(step / GRID_SIZE);
    return cellCenter(nextX, nextZ);
  };

  let stepTimer = 0;
  let animClock = 0;

  const update = (
    dt: number,
    playerPos: THREE.Vector3,
    survivalTime: number,
    onFootstep: (proximity01: number) => void
  ) => {
    animClock += dt;

    const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      let y = posAttr.getY(i) + dt * (level === 2 ? 0.34 : 0.14);
      if (y > WALL_HEIGHT - 0.25) y = 0.2;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;

    for (let i = 0; i < flickerLights.length; i++) {
      const fl = flickerLights[i];
      const buzz = Math.sin(animClock * 38 + fl.phase) * 0.1;
      const glitch = Math.sin(animClock * (level === 2 ? 5.2 : 3.7) + fl.phase) > 0.86 ? 0.28 : 1.0;
      fl.light.intensity = fl.base * (0.92 + buzz) * glitch;
    }

    if (portalGlowLight) {
      portalGlowLight.intensity = 7.0 + Math.sin(animClock * 9.5) * 2.5;
    }

    const baseMonsterSpeed = level === 2 ? 6.9 : 6.0;
    const capMonsterSpeed = level === 2 ? 10.4 : 9.0;
    const monsterSpeed = Math.min(capMonsterSpeed, baseMonsterSpeed + survivalTime * 0.17);
    const waypoint = findNextTarget(monsterPos, playerPos);
    const dx = waypoint.x - monsterPos.x;
    const dz = waypoint.z - monsterPos.z;
    const len = Math.hypot(dx, dz);

    if (len > 0.04) {
      const vx = (dx / len) * monsterSpeed;
      const vz = (dz / len) * monsterSpeed;
      monsterPos.x += vx * dt;
      monsterPos.z += vz * dt;
      resolveWallCollision(monsterPos, 0.55);

      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - monsterRig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      monsterRig.root.rotation.y += diff * Math.min(1, dt * 10);
    }

    monsterRig.root.position.set(monsterPos.x, 0, monsterPos.z);

    const stride = animClock * monsterSpeed * 1.95;
    monsterRig.legL.rotation.x = Math.sin(stride) * 0.74;
    monsterRig.legR.rotation.x = -Math.sin(stride) * 0.74;
    monsterRig.armL.rotation.x = -0.68 + Math.sin(stride * 1.1) * 0.34;
    monsterRig.armR.rotation.x = -0.68 - Math.sin(stride * 1.1) * 0.34;
    monsterRig.torso.rotation.z = Math.sin(animClock * 9.5) * 0.08;
    monsterRig.head.rotation.z = Math.sin(animClock * 16) * 0.2;
    monsterRig.head.rotation.x = 0.14 + Math.cos(animClock * 11) * 0.1;
    monsterRig.heartCore.scale.setScalar(0.85 + Math.sin(animClock * 12) * 0.25);
    monsterRig.auraLight.intensity = 2.6 + Math.sin(animClock * 14) * 1.1;
    monsterRig.tendrils.forEach((t, idx) => {
      t.rotation.x = -0.32 + Math.sin(animClock * 13 + idx * 1.7) * 0.3;
    });

    const monsterDist = Math.hypot(playerPos.x - monsterPos.x, playerPos.z - monsterPos.z);

    stepTimer -= dt;
    if (stepTimer <= 0) {
      stepTimer = Math.max(0.2, 0.48 - monsterSpeed * 0.025);
      const proximity01 = Math.max(0, 1 - monsterDist / 26);
      if (proximity01 > 0.04) {
        onFootstep(proximity01);
      }
    }

    // Walking right behind spawn into (gx=1, gz=10) immediately drops into Backrooms Level 2!
    const enteredLevel2 =
      level === 0 &&
      playerPos.z > playerSpawn.z + CELL_SIZE * 0.44 &&
      Math.abs(playerPos.x - playerSpawn.x) < CELL_SIZE * 0.55;

    return {
      monsterDist,
      caughtPlayer: monsterDist < 1.38,
      enteredLevel2,
    };
  };

  const getMonsterFaceTarget = () => new THREE.Vector3(monsterPos.x, 2.55, monsterPos.z);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    level,
    group,
    playerSpawn,
    monsterPos,
    resolveWallCollision,
    tryWallNoclipPhase,
    findSafeWarpPos,
    update,
    getMonsterFaceTarget,
    dispose,
  };
}
