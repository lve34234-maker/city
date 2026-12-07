import * as THREE from 'three';

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural Godzilla scaly & deeply wrinkled charcoal-olive kaiju skin + bump + roughness texture */
export function createGodzillaSkinTextures(anisotropy = 8): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  cCtx.fillStyle = '#1b2229';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#323232';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);

  let s = 9137;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Mottled dermal pigmentation & subtle abyssal undertones
  for (let i = 0; i < 720; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 16 + rnd() * 58;
    const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
    const v = rnd();
    grad.addColorStop(
      0,
      v > 0.62
        ? 'rgba(56, 70, 80, 0.38)'
        : v > 0.25
          ? 'rgba(14, 19, 25, 0.5)'
          : 'rgba(32, 54, 68, 0.28)'
    );
    grad.addColorStop(1, 'rgba(24, 30, 36, 0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Primary interlocking osteoderm scales + micro-scale ridges
  const rows = 44;
  const cols = 38;
  const cellW = size / cols;
  const cellH = size / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const jitterX = (rnd() - 0.5) * cellW * 0.36;
      const jitterY = (rnd() - 0.5) * cellH * 0.36;
      const cx = (col + (row % 2 === 0 ? 0.25 : 0.75)) * cellW + jitterX;
      const cy = (row + 0.5) * cellH + jitterY;
      const rx = cellW * (0.43 + rnd() * 0.16);
      const ry = cellH * (0.49 + rnd() * 0.18);
      const rot = (rnd() - 0.5) * 0.32;

      const shade = Math.floor(26 + rnd() * 32);
      const scaleGrad = cCtx.createRadialGradient(cx - rx * 0.18, cy - ry * 0.22, 1, cx, cy, Math.max(rx, ry));
      scaleGrad.addColorStop(0, `rgb(${shade + 24}, ${shade + 32}, ${shade + 38})`);
      scaleGrad.addColorStop(0.68, `rgb(${shade}, ${shade + 7}, ${shade + 12})`);
      scaleGrad.addColorStop(1, `rgb(${Math.max(8, shade - 12)}, ${Math.max(10, shade - 9)}, ${Math.max(12, shade - 6)})`);
      cCtx.fillStyle = scaleGrad;
      cCtx.strokeStyle = 'rgba(4, 7, 11, 0.92)';
      cCtx.lineWidth = 1.9;
      cCtx.beginPath();
      cCtx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.stroke();

      // Bump height dome with central ridge highlight
      const bGrad = bCtx.createRadialGradient(cx, cy - ry * 0.16, 1, cx, cy, Math.max(rx, ry));
      const peak = Math.floor(210 + rnd() * 45);
      bGrad.addColorStop(0, `rgb(${peak}, ${peak}, ${peak})`);
      bGrad.addColorStop(0.62, 'rgb(124, 124, 124)');
      bGrad.addColorStop(1, 'rgb(18, 18, 18)');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      bCtx.fill();

      // Scale tops slightly glossier than deep crevices
      const rVal = Math.floor(148 + rnd() * 34);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.beginPath();
      rCtx.ellipse(cx, cy, rx * 0.84, ry * 0.84, rot, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // Deep horizontal armored hide folds & battle scars
  cCtx.strokeStyle = 'rgba(5, 8, 12, 0.68)';
  bCtx.strokeStyle = 'rgb(12, 12, 12)';
  rCtx.strokeStyle = 'rgb(245, 245, 245)';
  for (let i = 0; i < 68; i++) {
    const y = rnd() * size;
    const lw = 1.6 + rnd() * 3.0;
    cCtx.lineWidth = lw;
    bCtx.lineWidth = lw + 1.4;
    rCtx.lineWidth = lw + 1.0;
    cCtx.beginPath();
    bCtx.beginPath();
    rCtx.beginPath();
    cCtx.moveTo(0, y);
    bCtx.moveTo(0, y);
    rCtx.moveTo(0, y);
    for (let x = 32; x <= size; x += 32) {
      const wy = y + (rnd() - 0.5) * 11;
      cCtx.lineTo(x, wy);
      bCtx.lineTo(x, wy);
      rCtx.lineTo(x, wy);
    }
    cCtx.stroke();
    bCtx.stroke();
    rCtx.stroke();
  }

  return {
    map: finalizeTexture(colorCanvas, true, 3, 3, anisotropy),
    bumpMap: finalizeTexture(bumpCanvas, false, 3, 3, anisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, 3, 3, anisotropy),
  };
}

/** Procedural Dialga brushed metallic steel-blue armor plate texture + roughness */
export function createDialgaArmorTextures(anisotropy = 8): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Rich luminous steel-blue metallic base (used with material color 0xffffff to avoid double-darkening)
  const bgGrad = cCtx.createLinearGradient(0, 0, size, size);
  bgGrad.addColorStop(0, '#36659e');
  bgGrad.addColorStop(0.5, '#4b80bf');
  bgGrad.addColorStop(1, '#284d7d');
  cCtx.fillStyle = bgGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  // Fine anisotropic brushed titanium micro-grain
  let s = 4421;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 1800; i++) {
    const y = rnd() * size;
    const x = rnd() * size;
    const len = 24 + rnd() * 96;
    const bright = rnd() > 0.48;
    cCtx.strokeStyle = bright ? 'rgba(186, 230, 253, 0.14)' : 'rgba(12, 28, 52, 0.16)';
    cCtx.lineWidth = 1.1;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + len, y);
    cCtx.stroke();

    bCtx.strokeStyle = bright ? 'rgba(175,175,175,0.22)' : 'rgba(90,90,90,0.22)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + len, y);
    bCtx.stroke();

    rCtx.strokeStyle = bright ? 'rgba(55,55,55,0.35)' : 'rgba(98,98,98,0.35)';
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + len, y);
    rCtx.stroke();
  }

  // Precision machined armor panel bevels & subtle energy seam channels
  const drawPanel = (pad: number) => {
    cCtx.strokeStyle = 'rgba(14, 30, 56, 0.48)';
    cCtx.lineWidth = 3;
    cCtx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

    cCtx.strokeStyle = 'rgba(165, 226, 255, 0.28)';
    cCtx.lineWidth = 1.5;
    cCtx.strokeRect(pad + 3, pad + 3, size - (pad + 3) * 2, size - (pad + 3) * 2);

    bCtx.strokeStyle = 'rgb(36, 36, 36)';
    bCtx.lineWidth = 4;
    bCtx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

    rCtx.strokeStyle = 'rgb(155, 155, 155)';
    rCtx.lineWidth = 4;
    rCtx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  };
  drawPanel(14);
  drawPanel(86);

  return {
    map: finalizeTexture(cCanvas, true, 2, 2, anisotropy),
    bumpMap: finalizeTexture(bCanvas, false, 2, 2, anisotropy),
    roughnessMap: finalizeTexture(rCanvas, false, 2, 2, anisotropy),
  };
}

/** Procedural Pikachu soft vibrant yellow plush velvet fur texture + micro-fur bump */
export function createPikachuFurTextures(anisotropy = 8): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  // Clean bright vibrant Pikachu yellow (paired with material color 0xffffff)
  const grad = cCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#ffef5c');
  grad.addColorStop(0.5, '#fde032');
  grad.addColorStop(1, '#f7d21e');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let s = 7719;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Dense directional velvety fur strands
  for (let i = 0; i < 6600; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 4 + rnd() * 9;
    const ang = -Math.PI * 0.5 + (rnd() - 0.5) * 0.5;
    cCtx.strokeStyle =
      rnd() > 0.42 ? 'rgba(255, 252, 184, 0.42)' : 'rgba(234, 179, 8, 0.24)';
    cCtx.lineWidth = 1.25;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cCtx.stroke();

    const bv = Math.floor(105 + rnd() * 95);
    bCtx.strokeStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.lineWidth = 1.15;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(cCanvas, true, 3, 3, anisotropy),
    bumpMap: finalizeTexture(bCanvas, false, 3, 3, anisotropy),
  };
}

/** Traditional Korean castle stone masonry (성곽 화강암 성돌) texture */
export function createKoreanCastleStoneTexture(anisotropy = 8): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#7c828d';
  ctx.fillRect(0, 0, size, size);

  let s = 3191;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -18;
    while (x < size) {
      const w = 28 + rnd() * 24;
      const g = Math.floor(136 + rnd() * 34);
      ctx.fillStyle = `rgb(${g}, ${g - 2}, ${g - 5})`;
      ctx.fillRect(x + 2, r * rowH + 2, w - 3, rowH - 3);
      ctx.strokeStyle = 'rgba(38, 42, 48, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, r * rowH + 1, w - 2, rowH - 2);
      x += w;
    }
  }

  return finalizeTexture(canvas, true, 4, 2, anisotropy);
}
