import * as THREE from 'three';
import { createKoreanCastleStoneTexture } from './textures';

export interface CityMaterialLibrary {
  glassTowerDay: THREE.MeshPhysicalMaterial;
  glassTowerNight: THREE.MeshPhysicalMaterial;
  apartmentConcrete: THREE.MeshStandardMaterial;
  commercialStone: THREE.MeshStandardMaterial;
  hanokWall: THREE.MeshStandardMaterial;
  hanokRoof: THREE.MeshStandardMaterial;
  steelTruss: THREE.MeshStandardMaterial;
  industrialTank: THREE.MeshStandardMaterial;
  craneAccent: THREE.MeshStandardMaterial;
  bridgeDeck: THREE.MeshStandardMaterial;
  stoneFortress: THREE.MeshStandardMaterial;
  brickCathedral: THREE.MeshStandardMaterial;
  basaltStone: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  goldOrnament: THREE.MeshStandardMaterial;
  parkGrass: THREE.MeshStandardMaterial;
  scorchTexture: THREE.CanvasTexture;
  roadTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function createGlassFacadeTextures(isNight: boolean): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 512;
  colorCanvas.height = 512;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;

  // Base curtain wall spandrel / deep structural glass
  ctx.fillStyle = isNight ? '#0e1726' : '#3a5570';
  ctx.fillRect(0, 0, 512, 512);

  rctx.fillStyle = '#383838'; // reflective glass baseline
  rctx.fillRect(0, 0, 512, 512);

  const cols = 10;
  const rows = 20;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    // Structural spandrel slab every 5th floor
    const isSpandrel = r % 5 === 0;
    for (let c = 0; c < cols; c++) {
      if (isSpandrel) {
        ctx.fillStyle = isNight ? '#1b273a' : '#2f455c';
        ctx.fillRect(c * cellW + 2, r * cellH + 2, cellW - 4, cellH - 4);
        rctx.fillStyle = '#909090';
        rctx.fillRect(c * cellW + 2, r * cellH + 2, cellW - 4, cellH - 4);
        continue;
      }

      const roll = Math.random();
      if (isNight) {
        if (roll > 0.42) {
          ctx.fillStyle = roll > 0.72 ? '#fde68a' : roll > 0.54 ? '#bae6fd' : '#fed7aa';
        } else {
          ctx.fillStyle = '#132033';
        }
      } else {
        // Daytime sky gradient reflection + subtle blinds
        const grad = ctx.createLinearGradient(0, r * cellH, 0, (r + 1) * cellH);
        if (roll > 0.55) {
          grad.addColorStop(0, '#93c5fd');
          grad.addColorStop(1, '#60a5fa');
        } else if (roll > 0.25) {
          grad.addColorStop(0, '#7dd3fc');
          grad.addColorStop(1, '#3b82f6');
        } else {
          grad.addColorStop(0, '#334e68');
          grad.addColorStop(1, '#243b53');
        }
        ctx.fillStyle = grad;
      }

      ctx.fillRect(c * cellW + 3, r * cellH + 2.5, cellW - 6, cellH - 5);
      // Mirror-smooth glass roughness
      rctx.fillStyle = '#181818';
      rctx.fillRect(c * cellW + 3, r * cellH + 2.5, cellW - 6, cellH - 5);
    }
  }

  // Brushed metallic mullions
  ctx.strokeStyle = isNight ? '#090f19' : '#243647';
  ctx.lineWidth = 3;
  rctx.strokeStyle = '#9c9c9c';
  rctx.lineWidth = 3;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cellW, 0);
    ctx.lineTo(c * cellW, 512);
    ctx.stroke();
    rctx.beginPath();
    rctx.moveTo(c * cellW, 0);
    rctx.lineTo(c * cellW, 512);
    rctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * cellH);
    ctx.lineTo(512, r * cellH);
    ctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, r * cellH);
    rctx.lineTo(512, r * cellH);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

function createApartmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm Korean brand apartment precast concrete palette
  ctx.fillStyle = '#d8dce3';
  ctx.fillRect(0, 0, 512, 512);

  // Architectural vertical accent stripe
  ctx.fillStyle = '#526071';
  ctx.fillRect(0, 0, 26, 512);
  ctx.fillRect(486, 0, 26, 512);

  const floors = 16;
  const floorH = 512 / floors;
  const cols = 4;
  const colW = (512 - 52) / cols;

  for (let f = 0; f < floors; f++) {
    ctx.fillStyle = f % 2 === 0 ? '#cfd5df' : '#dfe3ea';
    ctx.fillRect(26, f * floorH, 512 - 52, floorH);

    for (let c = 0; c < cols; c++) {
      const bx = 26 + c * colW + 8;
      const by = f * floorH + 5;
      const bw = colW - 16;
      const bh = floorH - 10;

      // Recessed balcony frame
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx, by, bw, bh);

      // Balcony glass & interior warmth
      const lit = Math.random() > 0.62;
      ctx.fillStyle = lit ? '#fde68a' : '#475569';
      ctx.fillRect(bx + 3, by + 3, bw - 6, bh - 8);

      // Glass balcony railing bottom bar
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(bx, by + bh - 5, bw, 5);
    }

    // Horizontal slab line
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(26, f * floorH, 512 - 52, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCommercialStoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9aa5b4';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 14;
  const cols = 8;
  const ch = 512 / rows;
  const cw = 512 / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#a1acb9' : '#909cab';
      ctx.fillRect(c * cw, r * ch, cw - 1, ch - 1);

      // Clean stone-framed office window
      ctx.fillStyle = Math.random() > 0.55 ? '#5b7c99' : '#2e4156';
      ctx.fillRect(c * cw + 7, r * ch + 7, cw - 14, ch - 14);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHanokWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ebe0cb';
  ctx.fillRect(0, 0, 256, 256);

  // Dark pine wood columns & horizontal lintels
  ctx.fillStyle = '#4e2f20';
  [0, 62, 124, 186, 244].forEach((x) => ctx.fillRect(x, 0, 12, 256));
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 224, 256, 32);

  // Traditional changhoji lattice paper windows
  [18, 80, 142, 200].forEach((x) => {
    ctx.fillStyle = '#fdf8ec';
    ctx.fillRect(x, 54, 40, 120);
    ctx.strokeStyle = '#6b422e';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 54, 40, 120);
    for (let wy = 78; wy < 174; wy += 24) {
      ctx.beginPath();
      ctx.moveTo(x, wy);
      ctx.lineTo(x + 40, wy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x + 20, 54);
    ctx.lineTo(x + 20, 174);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHanokRoofTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, '#181c23');
    grad.addColorStop(0.5, '#4c5566');
    grad.addColorStop(1, '#181c23');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 16, 256);
  }
  ctx.strokeStyle = '#11151b';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

/**
 * Exact 5x5 urban block texture over 120x120 city pad (24m per tile).
 * Avenues sit centered inside each 24m tile (x,z = -48, -24, 0, 24, 48).
 * Road width = 88/512 * 24 = 4.125m; sidewalk curb = +-2.5m.
 */
function createRoadGridTexture(groundTintHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Urban parcel paving
  ctx.fillStyle = groundTintHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle paved tile blocks
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let g = 0; g < 512; g += 32) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  // Noise grain
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  const roadStart = 212;
  const roadSize = 88;
  const sidewalkPad = 14;

  // Raised stone sidewalks framing road corridors
  ctx.fillStyle = '#3a4250';
  ctx.fillRect(0, roadStart - sidewalkPad, 512, roadSize + sidewalkPad * 2);
  ctx.fillRect(roadStart - sidewalkPad, 0, roadSize + sidewalkPad * 2, 512);

  // Asphalt roadbeds
  ctx.fillStyle = '#161b23';
  ctx.fillRect(0, roadStart, 512, roadSize);
  ctx.fillRect(roadStart, 0, roadSize, 512);

  // Double yellow Korean center lines (broken across intersection box)
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2;
  const segments: Array<[number, number]> = [
    [0, roadStart - 12],
    [roadStart + roadSize + 12, 512],
  ];
  segments.forEach(([a, b]) => {
    // Horizontal
    ctx.beginPath();
    ctx.moveTo(a, 254);
    ctx.lineTo(b, 254);
    ctx.moveTo(a, 258);
    ctx.lineTo(b, 258);
    ctx.stroke();
    // Vertical
    ctx.beginPath();
    ctx.moveTo(254, a);
    ctx.lineTo(254, b);
    ctx.moveTo(258, a);
    ctx.lineTo(258, b);
    ctx.stroke();
  });

  // White dashed lane dividers
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
  ctx.setLineDash([10, 10]);
  ctx.lineWidth = 1.5;
  segments.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(a, roadStart + 22);
    ctx.lineTo(b, roadStart + 22);
    ctx.moveTo(a, roadStart + roadSize - 22);
    ctx.lineTo(b, roadStart + roadSize - 22);
    ctx.moveTo(roadStart + 22, a);
    ctx.lineTo(roadStart + 22, b);
    ctx.moveTo(roadStart + roadSize - 22, a);
    ctx.lineTo(roadStart + roadSize - 22, b);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Zebra crosswalks at intersection edges
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (let s = roadStart + 6; s < roadStart + roadSize - 6; s += 11) {
    ctx.fillRect(roadStart - 10, s, 9, 5);
    ctx.fillRect(roadStart + roadSize + 1, s, 9, 5);
    ctx.fillRect(s, roadStart - 10, 5, 9);
    ctx.fillRect(s, roadStart + roadSize + 1, 5, 9);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

function createScorchCraterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(256, 256, 12, 256, 256, 248);
  grad.addColorStop(0, 'rgba(6, 5, 8, 0.98)');
  grad.addColorStop(0.24, 'rgba(34, 16, 10, 0.94)');
  grad.addColorStop(0.55, 'rgba(20, 19, 22, 0.65)');
  grad.addColorStop(1, 'rgba(15, 15, 18, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Glowing radial blast fissures
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
    const len = 95 + Math.random() * 125;
    const lg = ctx.createLinearGradient(
      256,
      256,
      256 + Math.cos(angle) * len,
      256 + Math.sin(angle) * len
    );
    lg.addColorStop(0, 'rgba(251, 146, 60, 0.72)');
    lg.addColorStop(0.5, 'rgba(234, 88, 12, 0.35)');
    lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = 2.5 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(256, 256);
    const mid = len * 0.55;
    const jx = (Math.random() - 0.5) * 24;
    const jy = (Math.random() - 0.5) * 24;
    ctx.lineTo(256 + Math.cos(angle) * mid + jx, 256 + Math.sin(angle) * mid + jy);
    ctx.lineTo(256 + Math.cos(angle) * len, 256 + Math.sin(angle) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  groundTintHex: string
): CityMaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const glassDay = createGlassFacadeTextures(false);
  const glassNight = createGlassFacadeTextures(true);
  const aptTex = createApartmentTexture();
  const commTex = createCommercialStoneTexture();
  const hanokWallTex = createHanokWallTexture();
  const hanokRoofTex = createHanokRoofTexture();
  const roadTex = createRoadGridTexture(groundTintHex);
  const scorchTex = createScorchCraterTexture();

  [
    glassDay.map,
    glassDay.roughnessMap,
    glassNight.map,
    glassNight.roughnessMap,
    aptTex,
    commTex,
    hanokWallTex,
    hanokRoofTex,
    roadTex,
    scorchTex,
  ].forEach((t) => {
    t.anisotropy = maxAniso;
  });

  const glassTowerDay = new THREE.MeshPhysicalMaterial({
    map: glassDay.map,
    roughnessMap: glassDay.roughnessMap,
    roughness: 0.52,
    metalness: 0.44,
    clearcoat: 0.34,
    clearcoatRoughness: 0.26,
  });

  const glassTowerNight = new THREE.MeshPhysicalMaterial({
    map: glassNight.map,
    roughnessMap: glassNight.roughnessMap,
    emissiveMap: glassNight.map,
    emissive: new THREE.Color('#ffd89b'),
    emissiveIntensity: 0.68,
    roughness: 0.48,
    metalness: 0.46,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
  });

  const apartmentConcrete = new THREE.MeshStandardMaterial({
    map: aptTex,
    roughness: 0.82,
    metalness: 0.06,
  });

  const commercialStone = new THREE.MeshStandardMaterial({
    map: commTex,
    roughness: 0.66,
    metalness: 0.16,
  });

  const hanokWall = new THREE.MeshStandardMaterial({
    map: hanokWallTex,
    roughness: 0.85,
    metalness: 0.02,
  });

  const hanokRoof = new THREE.MeshStandardMaterial({
    map: hanokRoofTex,
    roughness: 0.68,
    metalness: 0.12,
  });

  const steelTruss = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cbd5e1'),
    roughness: 0.44,
    metalness: 0.56,
  });

  const industrialTank = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cbd5e1'),
    roughness: 0.48,
    metalness: 0.48,
  });

  const craneAccent = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f97316'),
    roughness: 0.46,
    metalness: 0.35,
  });

  const bridgeDeck = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4454'),
    roughness: 0.72,
    metalness: 0.2,
  });

  const stoneMasonryTex = createKoreanCastleStoneTexture(maxAniso);
  const stoneFortress = new THREE.MeshStandardMaterial({
    map: stoneMasonryTex,
    color: new THREE.Color('#c4cbd4'),
    roughness: 0.88,
    metalness: 0.05,
  });

  const brickCathedral = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9e4739'),
    roughness: 0.82,
    metalness: 0.04,
  });

  const basaltStone = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3c434f'),
    roughness: 0.92,
    metalness: 0.06,
  });

  const beaconRed = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ff3b30'),
    emissive: new THREE.Color('#ff3b30'),
    emissiveIntensity: 1.35,
    roughness: 0.28,
  });

  const goldOrnament = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eab308'),
    emissive: new THREE.Color('#b45309'),
    emissiveIntensity: 0.18,
    roughness: 0.38,
    metalness: 0.54,
  });

  const parkGrass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d5a3c'),
    roughness: 0.92,
    metalness: 0.02,
  });

  const allMaterials = [
    glassTowerDay,
    glassTowerNight,
    apartmentConcrete,
    commercialStone,
    hanokWall,
    hanokRoof,
    steelTruss,
    industrialTank,
    craneAccent,
    bridgeDeck,
    stoneFortress,
    brickCathedral,
    basaltStone,
    beaconRed,
    goldOrnament,
    parkGrass,
  ];

  const allTextures = [
    glassDay.map,
    glassDay.roughnessMap,
    glassNight.map,
    glassNight.roughnessMap,
    aptTex,
    commTex,
    hanokWallTex,
    hanokRoofTex,
    roadTex,
    scorchTex,
    stoneMasonryTex,
  ];

  return {
    glassTowerDay,
    glassTowerNight,
    apartmentConcrete,
    commercialStone,
    hanokWall,
    hanokRoof,
    steelTruss,
    industrialTank,
    craneAccent,
    bridgeDeck,
    stoneFortress,
    brickCathedral,
    basaltStone,
    beaconRed,
    goldOrnament,
    parkGrass,
    scorchTexture: scorchTex,
    roadTexture: roadTex,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
}
