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
  terracottaBrick: THREE.MeshStandardMaterial;
  copperVerdigris: THREE.MeshStandardMaterial;
  ironLatticeRed: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  whiteFacadeMat: THREE.MeshStandardMaterial;
  goldGlassTower: THREE.MeshPhysicalMaterial;
  neonSignMat: THREE.MeshStandardMaterial;
  stadiumTurf: THREE.MeshStandardMaterial;
  scorchTexture: THREE.CanvasTexture;
  roadTexture: THREE.CanvasTexture;
  roadBumpTexture: THREE.CanvasTexture;
  waterNormalTexture: THREE.CanvasTexture;
  createWaterMaterial: (isNight: boolean) => THREE.MeshPhysicalMaterial;
  update: (dt: number) => void;
  dispose: () => void;
}

function makeSeededRandom(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createGlassFacadeTextures(isNight: boolean): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rnd = makeSeededRandom(isNight ? 9041 : 4129);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // Base curtain wall spandrel / structural frame
  ctx.fillStyle = isNight ? '#0a1220' : '#263a4f';
  ctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#505050';
  rctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#c8c8c8'; // mullions stand slightly proud of recessed panes
  bctx.fillRect(0, 0, size, size);

  const cols = 12;
  const rows = 24;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const isSpandrel = r % 6 === 0;
    const floorLitBias = rnd();
    for (let c = 0; c < cols; c++) {
      const px = c * cellW + 4;
      const py = r * cellH + 3.5;
      const pw = cellW - 8;
      const ph = cellH - 7;

      if (isSpandrel) {
        const sg = ctx.createLinearGradient(0, py, 0, py + ph);
        sg.addColorStop(0, isNight ? '#1c2a3f' : '#354d66');
        sg.addColorStop(1, isNight ? '#111a28' : '#223344');
        ctx.fillStyle = sg;
        ctx.fillRect(px, py, pw, ph);

        rctx.fillStyle = '#9a9a9a';
        rctx.fillRect(px, py, pw, ph);

        bctx.fillStyle = '#a4a4a4';
        bctx.fillRect(px, py, pw, ph);
        continue;
      }

      const roll = rnd();
      if (isNight) {
        const litProb = floorLitBias > 0.3 ? 0.56 : 0.28;
        if (roll < litProb) {
          const wg = ctx.createLinearGradient(px, py, px, py + ph);
          if (roll < litProb * 0.45) {
            wg.addColorStop(0, '#fef08a');
            wg.addColorStop(1, '#f59e0b');
          } else if (roll < litProb * 0.78) {
            wg.addColorStop(0, '#e0f2fe');
            wg.addColorStop(1, '#7dd3fc');
          } else {
            wg.addColorStop(0, '#fed7aa');
            wg.addColorStop(1, '#fb923c');
          }
          ctx.fillStyle = wg;
        } else {
          ctx.fillStyle = roll > 0.78 ? '#18283e' : '#0f1a2b';
        }
      } else {
        // Daytime sky + horizon reflection gradient + subtle interior blind depth
        const grad = ctx.createLinearGradient(px, py, px + pw * 0.4, py + ph);
        if (roll > 0.62) {
          grad.addColorStop(0, '#9bd0ff');
          grad.addColorStop(0.55, '#5da3e8');
          grad.addColorStop(1, '#316aa6');
        } else if (roll > 0.28) {
          grad.addColorStop(0, '#78beed');
          grad.addColorStop(0.5, '#3b82c4');
          grad.addColorStop(1, '#234a73');
        } else {
          grad.addColorStop(0, '#415f7d');
          grad.addColorStop(1, '#1d3247');
        }
        ctx.fillStyle = grad;
      }

      ctx.fillRect(px, py, pw, ph);

      // Subtle interior venetian blinds / ceiling strip texture inside pane
      if (!isNight || roll > 0.45) {
        ctx.fillStyle = isNight ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.12)';
        ctx.fillRect(px, py, pw, ph * 0.22);
      }
      ctx.fillStyle = 'rgba(7, 13, 24, 0.22)';
      ctx.fillRect(px, py + ph * 0.65, pw, ph * 0.35);

      // Glossy glass surface roughness & recessed pane bump
      rctx.fillStyle = '#141414';
      rctx.fillRect(px, py, pw, ph);
      bctx.fillStyle = '#404040';
      bctx.fillRect(px, py, pw, ph);
    }
  }

  // Brushed aluminum vertical & horizontal mullions
  ctx.strokeStyle = isNight ? '#070b13' : '#1b2b3b';
  ctx.lineWidth = 4;
  rctx.strokeStyle = '#a8a8a8';
  rctx.lineWidth = 4;
  bctx.strokeStyle = '#f2f2f2';
  bctx.lineWidth = 4;

  for (let c = 0; c <= cols; c++) {
    const x = c * cellW;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
    rctx.beginPath();
    rctx.moveTo(x, 0);
    rctx.lineTo(x, size);
    rctx.stroke();
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.lineTo(x, size);
    bctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = r * cellH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.lineTo(size, y);
    rctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(size, y);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

function createApartmentTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rnd = makeSeededRandom(5513);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  // Precast concrete base
  ctx.fillStyle = '#cfd5df';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#b4b4b4';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, size, size);

  // Subtle concrete micro-grain
  for (let i = 0; i < 4200; i++) {
    const gx = rnd() * size;
    const gy = rnd() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.04)';
    ctx.fillRect(gx, gy, 3, 3);
  }

  // Architectural vertical accent shear-walls
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 52, size);
  ctx.fillRect(size - 52, 0, 52, size);
  bctx.fillStyle = '#d4d4d4';
  bctx.fillRect(0, 0, 52, size);
  bctx.fillRect(size - 52, 0, 52, size);

  const floors = 16;
  const floorH = size / floors;
  const cols = 4;
  const colW = (size - 104) / cols;

  for (let f = 0; f < floors; f++) {
    ctx.fillStyle = f % 2 === 0 ? '#c8d0db' : '#d6dce5';
    ctx.fillRect(52, f * floorH, size - 104, floorH);

    for (let c = 0; c < cols; c++) {
      const bx = 52 + c * colW + 16;
      const by = f * floorH + 10;
      const bw = colW - 32;
      const bh = floorH - 20;

      // Recessed balcony frame
      ctx.fillStyle = '#293548';
      ctx.fillRect(bx, by, bw, bh);
      bctx.fillStyle = '#383838';
      bctx.fillRect(bx, by, bw, bh);

      // Balcony glass + warm interior silhouette
      const lit = rnd() > 0.6;
      const wGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
      if (lit) {
        wGrad.addColorStop(0, '#fef08a');
        wGrad.addColorStop(1, '#d97706');
      } else {
        wGrad.addColorStop(0, '#64748b');
        wGrad.addColorStop(1, '#334155');
      }
      ctx.fillStyle = wGrad;
      ctx.fillRect(bx + 6, by + 6, bw - 12, bh - 16);

      rctx.fillStyle = '#2c2c2c';
      rctx.fillRect(bx + 6, by + 6, bw - 12, bh - 16);

      // Center sliding mullion
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx + bw * 0.5 - 2, by + 4, 4, bh - 12);

      // Balcony glass/aluminum safety railing
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(bx, by + bh - 10, bw, 10);
      bctx.fillStyle = '#dcdcdc';
      bctx.fillRect(bx, by + bh - 10, bw, 10);
    }

    // Horizontal precast slab joint
    ctx.fillStyle = '#8e9bae';
    ctx.fillRect(52, f * floorH, size - 104, 4);
    bctx.fillStyle = '#6c6c6c';
    bctx.fillRect(52, f * floorH, size - 104, 4);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

function createCommercialStoneTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rnd = makeSeededRandom(3217);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#929eae';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#cccccc';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 8;
  const ch = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 144 + Math.floor(rnd() * 18);
      ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 16})`;
      ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);

      // Panel seam groove in bumpMap
      bctx.strokeStyle = '#606060';
      bctx.lineWidth = 3;
      bctx.strokeRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);

      // Deeply recessed architectural office window
      const wx = c * cw + 14;
      const wy = r * ch + 14;
      const ww = cw - 28;
      const wh = ch - 28;

      ctx.fillStyle = '#253545';
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (rnd() > 0.45) {
        wg.addColorStop(0, '#729ec4');
        wg.addColorStop(1, '#315375');
      } else {
        wg.addColorStop(0, '#3a536d');
        wg.addColorStop(1, '#1e3042');
      }
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);

      bctx.fillStyle = '#303030';
      bctx.fillRect(wx, wy, ww, wh);
      rctx.fillStyle = '#202020';
      rctx.fillRect(wx, wy, ww, wh);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

function createHanokWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ece2ce';
  ctx.fillRect(0, 0, 512, 512);

  // Dark pine wood columns & horizontal lintels
  ctx.fillStyle = '#4e2f20';
  [0, 124, 248, 372, 488].forEach((x) => ctx.fillRect(x, 0, 24, 512));
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillRect(0, 448, 512, 64);

  // Traditional changhoji lattice paper windows
  [36, 160, 284, 400].forEach((x) => {
    ctx.fillStyle = '#fdf8ec';
    ctx.fillRect(x, 108, 80, 240);
    ctx.strokeStyle = '#6b422e';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 108, 80, 240);
    for (let wy = 156; wy < 348; wy += 48) {
      ctx.beginPath();
      ctx.moveTo(x, wy);
      ctx.lineTo(x + 80, wy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x + 40, 108);
    ctx.lineTo(x + 40, 348);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHanokRoofTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 32) {
    const grad = ctx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#161a21');
    grad.addColorStop(0.5, '#525c6e');
    grad.addColorStop(1, '#161a21');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 32, 512);
  }
  ctx.strokeStyle = '#11151b';
  ctx.lineWidth = 4;
  for (let y = 0; y < 512; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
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
 */
function createRoadGridTextures(groundTintHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rnd = makeSeededRandom(8831);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  // Urban parcel paving
  ctx.fillStyle = groundTintHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, size, size);

  // Granite courtyard block paving grid
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 2;
  bctx.strokeStyle = '#686868';
  bctx.lineWidth = 2;
  for (let g = 0; g < size; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(g, 0);
    bctx.lineTo(g, size);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, g);
    bctx.lineTo(size, g);
    bctx.stroke();
  }

  // Fine asphalt/granite surface grain
  for (let i = 0; i < 6500; i++) {
    const gx = rnd() * size;
    const gy = rnd() * size;
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(gx, gy, 3, 3);
    bctx.fillStyle = bright ? 'rgba(220,220,220,0.16)' : 'rgba(60,60,60,0.16)';
    bctx.fillRect(gx, gy, 2, 2);
  }

  const roadStart = 424;
  const roadSize = 176;
  const sidewalkPad = 28;

  // Raised granite sidewalks framing road corridors
  ctx.fillStyle = '#475161';
  ctx.fillRect(0, roadStart - sidewalkPad, size, roadSize + sidewalkPad * 2);
  ctx.fillRect(roadStart - sidewalkPad, 0, roadSize + sidewalkPad * 2, size);

  bctx.fillStyle = '#dcdcdc';
  bctx.fillRect(0, roadStart - sidewalkPad, size, roadSize + sidewalkPad * 2);
  bctx.fillRect(roadStart - sidewalkPad, 0, roadSize + sidewalkPad * 2, size);

  // Sidewalk slab expansion joints
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 2;
  for (let p = 0; p < size; p += 32) {
    ctx.beginPath();
    ctx.moveTo(p, roadStart - sidewalkPad);
    ctx.lineTo(p, roadStart + roadSize + sidewalkPad);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(roadStart - sidewalkPad, p);
    ctx.lineTo(roadStart + roadSize + sidewalkPad, p);
    ctx.stroke();
  }

  // Asphalt roadbeds (recessed slightly below sidewalk curbs)
  ctx.fillStyle = '#151a22';
  ctx.fillRect(0, roadStart, size, roadSize);
  ctx.fillRect(roadStart, 0, roadSize, size);

  bctx.fillStyle = '#464646';
  bctx.fillRect(0, roadStart, size, roadSize);
  bctx.fillRect(roadStart, 0, roadSize, size);

  // Curb edge shadow & drain grates
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(0, roadStart, size, 4);
  ctx.fillRect(0, roadStart + roadSize - 4, size, 4);
  ctx.fillRect(roadStart, 0, 4, size);
  ctx.fillRect(roadStart + roadSize - 4, 0, 4, size);

  // Double yellow Korean center lines (broken across intersection box)
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 4;
  const segments: Array<[number, number]> = [
    [0, roadStart - 28],
    [roadStart + roadSize + 28, size],
  ];
  segments.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(a, 508);
    ctx.lineTo(b, 508);
    ctx.moveTo(a, 516);
    ctx.lineTo(b, 516);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(508, a);
    ctx.lineTo(508, b);
    ctx.moveTo(516, a);
    ctx.lineTo(516, b);
    ctx.stroke();
  });

  // White dashed lane dividers
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.56)';
  ctx.setLineDash([22, 20]);
  ctx.lineWidth = 3;
  segments.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(a, roadStart + 44);
    ctx.lineTo(b, roadStart + 44);
    ctx.moveTo(a, roadStart + roadSize - 44);
    ctx.lineTo(b, roadStart + roadSize - 44);
    ctx.moveTo(roadStart + 44, a);
    ctx.lineTo(roadStart + 44, b);
    ctx.moveTo(roadStart + roadSize - 44, a);
    ctx.lineTo(roadStart + roadSize - 44, b);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Crisp stop-lines & zebra crosswalks at intersection edges
  ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.fillRect(roadStart - 34, roadStart + 6, 6, roadSize * 0.45);
  ctx.fillRect(roadStart + roadSize + 28, roadStart + roadSize * 0.5, 6, roadSize * 0.45);
  ctx.fillRect(roadStart + roadSize * 0.5, roadStart - 34, roadSize * 0.45, 6);
  ctx.fillRect(roadStart + 6, roadStart + roadSize + 28, roadSize * 0.45, 6);

  for (let s = roadStart + 12; s < roadStart + roadSize - 12; s += 22) {
    ctx.fillRect(roadStart - 22, s, 18, 10);
    ctx.fillRect(roadStart + roadSize + 4, s, 18, 10);
    ctx.fillRect(s, roadStart - 22, 10, 18);
    ctx.fillRect(s, roadStart + roadSize + 4, 10, 18);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 5);

  return { map, bumpMap };
}

/** Tileable tangent-space normal map for realistic shimmering river/ocean waves */
function createWaterNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Height field generated from seamless periodic wave harmonics
  const hAt = (x: number, y: number): number => {
    const u = (x / size) * Math.PI * 2;
    const v = (y / size) * Math.PI * 2;
    return (
      Math.sin(u * 3 + v * 2) * 0.4 +
      Math.cos(u * 5 - v * 4) * 0.25 +
      Math.sin(u * 8 + v * 6) * 0.15 +
      Math.cos(u * 2 + v * 9) * 0.12
    );
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (hAt((x + 1) % size, y) - hAt((x - 1 + size) % size, y)) * 1.85;
      const dy = (hAt(x, (y + 1) % size) - hAt(x, (y - 1 + size) % size)) * 1.85;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.needsUpdate = true;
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
  const aptTex = createApartmentTextures();
  const commTex = createCommercialStoneTextures();
  const hanokWallTex = createHanokWallTexture();
  const hanokRoofTex = createHanokRoofTexture();
  const roadTex = createRoadGridTextures(groundTintHex);
  const waterNormalTex = createWaterNormalTexture();
  const scorchTex = createScorchCraterTexture();

  [
    glassDay.map,
    glassDay.roughnessMap,
    glassDay.bumpMap,
    glassNight.map,
    glassNight.roughnessMap,
    glassNight.bumpMap,
    aptTex.map,
    aptTex.bumpMap,
    aptTex.roughnessMap,
    commTex.map,
    commTex.bumpMap,
    commTex.roughnessMap,
    hanokWallTex,
    hanokRoofTex,
    roadTex.map,
    roadTex.bumpMap,
    waterNormalTex,
    scorchTex,
  ].forEach((t) => {
    t.anisotropy = maxAniso;
  });

  const glassTowerDay = new THREE.MeshPhysicalMaterial({
    map: glassDay.map,
    roughnessMap: glassDay.roughnessMap,
    bumpMap: glassDay.bumpMap,
    bumpScale: 0.06,
    roughness: 0.44,
    metalness: 0.46,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
  });

  const glassTowerNight = new THREE.MeshPhysicalMaterial({
    map: glassNight.map,
    roughnessMap: glassNight.roughnessMap,
    bumpMap: glassNight.bumpMap,
    bumpScale: 0.06,
    emissiveMap: glassNight.map,
    emissive: new THREE.Color('#ffd89b'),
    emissiveIntensity: 0.72,
    roughness: 0.42,
    metalness: 0.48,
    clearcoat: 0.36,
    clearcoatRoughness: 0.24,
  });

  const apartmentConcrete = new THREE.MeshStandardMaterial({
    map: aptTex.map,
    bumpMap: aptTex.bumpMap,
    bumpScale: 0.08,
    roughnessMap: aptTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.06,
  });

  const commercialStone = new THREE.MeshStandardMaterial({
    map: commTex.map,
    bumpMap: commTex.bumpMap,
    bumpScale: 0.075,
    roughnessMap: commTex.roughnessMap,
    roughness: 0.68,
    metalness: 0.14,
  });

  const hanokWall = new THREE.MeshStandardMaterial({
    map: hanokWallTex,
    roughness: 0.85,
    metalness: 0.02,
  });

  const hanokRoof = new THREE.MeshStandardMaterial({
    map: hanokRoofTex,
    roughness: 0.64,
    metalness: 0.14,
  });

  const steelTruss = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    roughness: 0.42,
    metalness: 0.58,
  });

  const industrialTank = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cbd5e1'),
    roughness: 0.46,
    metalness: 0.5,
  });

  const craneAccent = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f97316'),
    roughness: 0.44,
    metalness: 0.36,
  });

  const bridgeDeck = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4454'),
    roughness: 0.74,
    metalness: 0.2,
  });

  const stoneMasonryTex = createKoreanCastleStoneTexture(maxAniso);
  const stoneFortress = new THREE.MeshStandardMaterial({
    map: stoneMasonryTex,
    color: new THREE.Color('#bcc4ce'),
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
    emissiveIntensity: 1.45,
    roughness: 0.28,
  });

  const goldOrnament = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eab308'),
    emissive: new THREE.Color('#b45309'),
    emissiveIntensity: 0.18,
    roughness: 0.36,
    metalness: 0.58,
  });

  const parkGrass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d5a3c'),
    roughness: 0.92,
    metalness: 0.02,
  });

  const terracottaBrick = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a44d3a'),
    roughness: 0.86,
    metalness: 0.04,
  });

  const copperVerdigris = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a9d86'),
    roughness: 0.62,
    metalness: 0.36,
  });

  const ironLatticeRed = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d9381e'),
    roughness: 0.42,
    metalness: 0.48,
  });

  const roofSlate = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4252'),
    roughness: 0.78,
    metalness: 0.08,
  });

  const whiteFacadeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#edf2f7'),
    roughness: 0.48,
    metalness: 0.08,
  });

  const goldGlassTower = new THREE.MeshPhysicalMaterial({
    map: glassDay.map,
    color: new THREE.Color('#fbbf24'),
    emissive: new THREE.Color('#92400e'),
    emissiveIntensity: 0.16,
    roughness: 0.24,
    metalness: 0.68,
    clearcoat: 0.55,
    clearcoatRoughness: 0.14,
  });

  const neonSignMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#38bdf8'),
    emissive: new THREE.Color('#0ea5e9'),
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  const stadiumTurf = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1f7a3e'),
    roughness: 0.9,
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
    terracottaBrick,
    copperVerdigris,
    ironLatticeRed,
    roofSlate,
    whiteFacadeMat,
    goldGlassTower,
    neonSignMat,
    stadiumTurf,
  ];

  const allTextures = [
    glassDay.map,
    glassDay.roughnessMap,
    glassDay.bumpMap,
    glassNight.map,
    glassNight.roughnessMap,
    glassNight.bumpMap,
    aptTex.map,
    aptTex.bumpMap,
    aptTex.roughnessMap,
    commTex.map,
    commTex.bumpMap,
    commTex.roughnessMap,
    hanokWallTex,
    hanokRoofTex,
    roadTex.map,
    roadTex.bumpMap,
    waterNormalTex,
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
    terracottaBrick,
    copperVerdigris,
    ironLatticeRed,
    roofSlate,
    whiteFacadeMat,
    goldGlassTower,
    neonSignMat,
    stadiumTurf,
    scorchTexture: scorchTex,
    roadTexture: roadTex.map,
    roadBumpTexture: roadTex.bumpMap,
    waterNormalTexture: waterNormalTex,
    createWaterMaterial: (isNight: boolean) =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isNight ? '#081b30' : '#12567f'),
        normalMap: waterNormalTex,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.22,
        metalness: 0.28,
        clearcoat: 0.52,
        clearcoatRoughness: 0.18,
      }),
    update: (dt: number) => {
      waterNormalTex.offset.x = (waterNormalTex.offset.x + dt * 0.055) % 1;
      waterNormalTex.offset.y = (waterNormalTex.offset.y + dt * 0.032) % 1;
    },
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      allTextures.forEach((t) => t.dispose());
    },
  };
}
