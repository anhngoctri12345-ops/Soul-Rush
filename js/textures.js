/* ==========================================================================
   Soul Rush 3D — Procedural Sobel Normal / Roughness Maps, Real Veined Maple
   Leaves, Smoke & Slash VFX Sprites, Scorch Decals & DS2 Ash-Mist Panorama
   ========================================================================== */
import * as THREE from 'three';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const allTextures = [];

function toTexture(canvas, isColor = true, repeatX = 1, repeatY = 1, clamp = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  allTextures.push(tex);
  return tex;
}

function downsampleCanvas(src, targetSize) {
  const c = makeCanvas(targetSize, targetSize);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0, targetSize, targetSize);
  src.width = 0;
  src.height = 0;
  return c;
}

export function setTextureAnisotropy(val) {
  const a = Math.max(1, Math.min(4, val || 1));
  for (let i = 0; i < allTextures.length; i++) {
    allTextures[i].anisotropy = a;
    allTextures[i].needsUpdate = true;
  }
}

/* --------------------------------------------------------------------------
   True 3×3 Sobel Height-to-Tangent-Space Normal Map Converter
   -------------------------------------------------------------------------- */
function heightToNormalCanvas(heightCanvas, strength = 2.6) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outC = makeCanvas(w, h);
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return srcData[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx + 0] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  // Immediately release temporary height canvas 2D backing store in Firefox RAM!
  heightCanvas.width = 0;
  heightCanvas.height = 0;
  return outC;
}

// Helper: crisp serrated 5-lobed Japanese maple leaf with central stem & delicate veins
function paintVeinedMapleLeaf(ctx, cx, cy, size, rot, fillCol, veinCol) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);

  // Leaf blade (5 sharp palmate Japanese maple lobes)
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.34);
  // Lower left lobe
  ctx.lineTo(-size * 0.44, size * 0.42);
  ctx.lineTo(-size * 0.28, size * 0.16);
  ctx.lineTo(-size * 0.58, size * 0.14);
  ctx.lineTo(-size * 0.32, -0.02 * size);
  // Mid left lobe
  ctx.lineTo(-size * 0.92, -size * 0.16);
  ctx.lineTo(-size * 0.52, -size * 0.24);
  ctx.lineTo(-size * 0.72, -size * 0.42);
  ctx.lineTo(-size * 0.26, -size * 0.32);
  // Tall center lobe
  ctx.lineTo(-size * 0.16, -size * 0.68);
  ctx.lineTo(0, -size * 1.02);
  ctx.lineTo(size * 0.16, -size * 0.68);
  ctx.lineTo(size * 0.26, -size * 0.32);
  // Mid right lobe
  ctx.lineTo(size * 0.72, -size * 0.42);
  ctx.lineTo(size * 0.52, -size * 0.24);
  ctx.lineTo(size * 0.92, -size * 0.16);
  ctx.lineTo(size * 0.32, -0.02 * size);
  // Lower right lobe
  ctx.lineTo(size * 0.58, size * 0.14);
  ctx.lineTo(size * 0.28, size * 0.16);
  ctx.lineTo(size * 0.44, size * 0.42);
  ctx.closePath();
  ctx.fill();

  // Stem + delicate radiating leaf veins
  if (veinCol) {
    ctx.strokeStyle = veinCol;
    ctx.lineWidth = Math.max(1.2, size * 0.032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.68);
    ctx.lineTo(0, -size * 0.84);
    ctx.moveTo(0, size * 0.22);
    ctx.lineTo(-size * 0.74, -size * 0.14);
    ctx.moveTo(0, size * 0.22);
    ctx.lineTo(size * 0.74, -size * 0.14);
    ctx.moveTo(0, size * 0.26);
    ctx.lineTo(-size * 0.38, size * 0.34);
    ctx.moveTo(0, size * 0.26);
    ctx.lineTo(size * 0.38, size * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

function paintCurvedRoof(ctx, cx, y, halfW, h, fillCol, ridgeCol) {
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.moveTo(cx - halfW * 0.56, y);
  ctx.lineTo(cx + halfW * 0.56, y);
  ctx.quadraticCurveTo(cx + halfW * 0.76, y + h * 0.85, cx + halfW, y + h - 2);
  ctx.lineTo(cx + halfW * 0.94, y + h + 3);
  ctx.quadraticCurveTo(cx, y + h, cx - halfW * 0.94, y + h + 3);
  ctx.lineTo(cx - halfW, y + h - 2);
  ctx.quadraticCurveTo(cx - halfW * 0.76, y + h * 0.85, cx - halfW * 0.56, y);
  ctx.closePath();
  ctx.fill();
  if (ridgeCol) {
    ctx.fillStyle = ridgeCol;
    ctx.fillRect(cx - halfW * 0.58, y - 2, halfW * 1.16, 3);
  }
}

/* --------------------------------------------------------------------------
   1. Wet-Edged Carved Flagstone Courtyard (Diffuse + Sobel Normal + Roughness)
   -------------------------------------------------------------------------- */
function buildCourtyardTextures() {
  const S = 1024;
  const rng = createRng(902107);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  dctx.fillStyle = '#5e646b';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#8e8e8e';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, S, S);

  const cx = S * 0.5;
  const cy = S * 0.5;
  const maxR = S * 0.49;
  const rings = 11;
  const ringStep = maxR / rings;

  // Carved sanctuary stone center disc
  dctx.fillStyle = '#565c63';
  dctx.beginPath();
  dctx.arc(cx, cy, ringStep * 1.05, 0, Math.PI * 2);
  dctx.fill();

  for (let r = 1; r < rings; r++) {
    const r0 = r * ringStep;
    const r1 = (r + 1) * ringStep;
    const segs = Math.max(8, Math.round((r + 0.5) * 6.5));
    const offset = (r % 2) * (Math.PI / segs);

    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2 + offset;
      const a1 = ((s + 1) / segs) * Math.PI * 2 + offset;
      const shade = 86 + Math.floor((rng() - 0.5) * 24);
      const warm = Math.floor((rng() - 0.5) * 7);
      const isOuter = r === rings - 1;

      dctx.fillStyle = isOuter
        ? `rgb(${shade - 22}, ${shade - 20}, ${shade - 16})`
        : `rgb(${shade + warm}, ${shade + 3}, ${shade + 9})`;
      dctx.beginPath();
      dctx.arc(cx, cy, r1, a0, a1);
      dctx.arc(cx, cy, r0, a1, a0, true);
      dctx.closePath();
      dctx.fill();

      // Subtle sculpted stone height slab
      const hVal = 152 + Math.floor((rng() - 0.5) * 32);
      hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hctx.beginPath();
      hctx.arc(cx, cy, r1 - 2.5, a0 + 0.004, a1 - 0.004);
      hctx.arc(cx, cy, r0 + 2.5, a1 - 0.004, a0 + 0.004, true);
      hctx.closePath();
      hctx.fill();

      // Wet-edged specular sheen on rain-dampened flagstones (matte centers, damp bevel rims!)
      const dampPatch = rng() < 0.34 ? 112 : 178 + Math.floor((rng() - 0.5) * 32);
      rctx.fillStyle = `rgb(${dampPatch},${dampPatch},${dampPatch})`;
      rctx.beginPath();
      rctx.arc(cx, cy, r1, a0, a1);
      rctx.arc(cx, cy, r0, a1, a0, true);
      rctx.closePath();
      rctx.fill();

      // Damp dark bevel edge (low roughness along carved seam!)
      rctx.strokeStyle = '#606060';
      rctx.lineWidth = 4.0;
      rctx.stroke();

      dctx.strokeStyle = 'rgba(26, 30, 35, 0.80)';
      dctx.lineWidth = isOuter ? 3.5 : 2.3;
      dctx.stroke();

      hctx.strokeStyle = '#181818';
      hctx.lineWidth = 3.5;
      hctx.stroke();
    }
  }

  // Mineral pitting & stone grain into both diffuse & height
  for (let i = 0; i < 5400; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const bright = rng() > 0.5;
    dctx.fillStyle = bright ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    dctx.fillRect(x, y, 2, 2);
    hctx.fillStyle = bright ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.12)';
    hctx.fillRect(x, y, 2, 2);
  }

  // Mossy damp stains in outer joints
  for (let m = 0; m < 72; m++) {
    const ang = rng() * Math.PI * 2;
    const rad = maxR * (0.58 + rng() * 0.39);
    const mx = cx + Math.cos(ang) * rad;
    const my = cy + Math.sin(ang) * rad;
    const mr = 10 + rng() * 26;
    const mg = dctx.createRadialGradient(mx, my, 2, mx, my, mr);
    mg.addColorStop(0, 'rgba(54, 72, 48, 0.44)');
    mg.addColorStop(1, 'rgba(54, 72, 48, 0.0)');
    dctx.fillStyle = mg;
    dctx.beginPath();
    dctx.arc(mx, my, mr, 0, Math.PI * 2);
    dctx.fill();
  }

  // Dark carved stone border
  dctx.strokeStyle = '#2d3238';
  dctx.lineWidth = 10;
  dctx.beginPath();
  dctx.arc(cx, cy, maxR - 4, 0, Math.PI * 2);
  dctx.stroke();

  // Scattered fallen veined crimson/vermilion/amber maple leaves baked around perimeter
  const leafCols = ['#7F1A22', '#B92E26', '#C85B22', '#D49434'];
  for (let fl = 0; fl < 310; fl++) {
    const ang = rng() * Math.PI * 2;
    const rad = rng() < 0.80 ? maxR * (0.64 + rng() * 0.33) : maxR * (0.20 + rng() * 0.44);
    const lx = cx + Math.cos(ang) * rad;
    const ly = cy + Math.sin(ang) * rad;
    paintVeinedMapleLeaf(dctx, lx, ly, 4.5 + rng() * 5.2, rng() * Math.PI * 2, leafCols[Math.floor(rng() * leafCols.length)], null);
  }

  const normalC = heightToNormalCanvas(downsampleCanvas(heightC, 512), 2.8);
  const rough512 = downsampleCanvas(roughC, 512);
  return {
    map: toTexture(diffC, true),
    normalMap: toTexture(normalC, false),
    roughnessMap: toTexture(rough512, false)
  };
}

/* --------------------------------------------------------------------------
   2. Dark Souls II Late-Afternoon Ash-Mist Panorama (2048×512)
      Clean, simple, readable temple/pagoda silhouettes blended seamlessly into #9aa4ae
   -------------------------------------------------------------------------- */
function buildPanoramaTexture() {
  const W = 2048;
  const H = 512;
  const rng = createRng(551231);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Rich overcast late-afternoon ash-mist gradient (luminance kept <= 0.72 so bloom NEVER washes out sky!)
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.0, '#788492');
  sky.addColorStop(0.24, '#8894a0');
  sky.addColorStop(0.52, '#99a3ad');
  sky.addColorStop(0.70, '#a4a6a8');
  sky.addColorStop(0.84, '#9aa4ae');
  sky.addColorStop(1.0, '#9aa4ae');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Subtle late-afternoon warm amber sunlight glow behind the right-side clouds
  const sunGlow = ctx.createRadialGradient(1320, 215, 12, 1320, 215, 360);
  sunGlow.addColorStop(0.0, 'rgba(232, 194, 146, 0.38)');
  sunGlow.addColorStop(0.45, 'rgba(208, 174, 140, 0.16)');
  sunGlow.addColorStop(1.0, 'rgba(154, 164, 174, 0.0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, W, H);

  // Moody overcast cloud bands
  for (let i = 0; i < 22; i++) {
    const x = rng() * W;
    const y = 55 + rng() * 145;
    const rx = 130 + rng() * 220;
    const ry = 12 + rng() * 20;
    ctx.fillStyle = `rgba(218, 224, 230, ${0.09 + rng() * 0.11})`;
    for (const off of [-W, 0, W]) {
      ctx.beginPath();
      ctx.ellipse(x + off, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Layered distant misty mountain silhouettes
  function paintRidge(baseY, a1, a2, phase, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) {
      const a = (x / W) * Math.PI * 2;
      const y = baseY - Math.sin(a * 2 + phase) * a1 - Math.sin(a * 5 + phase * 1.6) * a2;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }
  paintRidge(318, 38, 16, 0.6, 'rgba(104, 114, 126, 0.56)');
  paintRidge(350, 24, 12, 2.2, 'rgba(78, 88, 98, 0.64)');

  // --- Clean Distant Multi-Tiered Buddhist Pagoda & Main Temple Hall centered at -Z (x = 1024) ---
  ctx.save();
  const px = 950;
  ctx.fillStyle = '#39414a';
  ctx.fillRect(px - 2, 126, 4, 42);
  ctx.fillRect(px - 6, 138, 12, 2);
  ctx.fillRect(px - 5, 145, 10, 2);
  ctx.beginPath(); ctx.arc(px, 124, 3.5, 0, Math.PI * 2); ctx.fill();

  const pY = [166, 200, 236, 274, 314];
  const pW = [32, 40, 48, 56, 66];
  for (let t = 0; t < pY.length; t++) {
    ctx.fillStyle = '#4e5761';
    ctx.fillRect(px - pW[t] * 0.44, pY[t] + 13, pW[t] * 0.88, 25);
    paintCurvedRoof(ctx, px, pY[t], pW[t], 16, '#2d343d', '#46505c');
    ctx.fillStyle = '#252b32';
    ctx.fillRect(px - pW[t] * 0.88, pY[t] + 16, 2, 5);
    ctx.fillRect(px + pW[t] * 0.86, pY[t] + 16, 2, 5);
  }
  ctx.fillStyle = '#444d56';
  ctx.fillRect(px - 42, 330, 84, 92);

  // Grand Buddhist Main Hall (Hondō)
  const hx = 1106;
  paintCurvedRoof(ctx, hx, 224, 128, 40, '#2b323b', '#444e59');
  ctx.fillStyle = '#49525c';
  ctx.fillRect(hx - 90, 265, 180, 26);
  paintCurvedRoof(ctx, hx, 286, 148, 28, '#262d35', null);
  ctx.fillStyle = '#3f4750';
  ctx.fillRect(hx - 112, 314, 224, 106);
  ctx.fillStyle = '#292f36';
  for (let p = -96; p <= 96; p += 32) ctx.fillRect(hx + p - 3, 314, 6, 98);

  // Subtle warm distant sanctuary lantern specks
  for (const sx of [950, 1054, 1106, 1158, 1226]) {
    const lg = ctx.createRadialGradient(sx, 355, 1, sx, 355, 13);
    lg.addColorStop(0, 'rgba(255, 206, 122, 0.78)');
    lg.addColorStop(1, 'rgba(255, 186, 92, 0.0)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(sx, 355, 13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Muted misty autumn ridge behind foreground trees
  const ridgeCols = ['rgba(98, 46, 48, 0.28)', 'rgba(120, 62, 52, 0.24)', 'rgba(116, 78, 62, 0.22)'];
  for (let i = 0; i < 300; i++) {
    const x = rng() * W;
    const y = (Math.abs(x - 1024) < 185 ? 392 : 368) + rng() * 48;
    ctx.fillStyle = ridgeCols[Math.floor(rng() * ridgeCols.length)];
    for (const off of [-W, 0, W]) {
      ctx.beginPath();
      ctx.ellipse(x + off, y, 16 + rng() * 24, 9 + rng() * 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Seamless lower ash-mist blend matching FogExp2(0x9aa4ae)
  const fogFade = ctx.createLinearGradient(0, 328, 0, H);
  fogFade.addColorStop(0.0, 'rgba(154, 164, 174, 0.0)');
  fogFade.addColorStop(0.45, 'rgba(154, 164, 174, 0.52)');
  fogFade.addColorStop(0.76, 'rgba(154, 164, 174, 0.94)');
  fogFade.addColorStop(1.0, 'rgba(154, 164, 174, 1.0)');
  ctx.fillStyle = fogFade;
  ctx.fillRect(0, 328, W, H - 328);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  allTextures.push(tex);
  return tex;
}

/* --------------------------------------------------------------------------
   3. Real Multi-Lobed Veined Japanese Maple Leaf Alpha+Diffuse Texture (256×256)
      Tinted cleanly per instance across crimson, vermilion, burnt orange, amber!
   -------------------------------------------------------------------------- */
function buildSingleMapleLeafTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Subtle organic gradient across leaf blade (white base for crisp per-instance tinting!)
  const grad = ctx.createLinearGradient(0, 26, 0, 210);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.65, '#e8dcd6');
  grad.addColorStop(1.0, '#c2ada5');
  paintVeinedMapleLeaf(ctx, 128, 134, 102, 0, grad, 'rgba(72, 34, 24, 0.62)');

  return toTexture(c, true, 1, 1, true);
}

/* --------------------------------------------------------------------------
   4. Maple Tree Canopy Cluster Alpha Card (256×256)
   -------------------------------------------------------------------------- */
function buildMapleClusterTexture() {
  const S = 256;
  const rng = createRng(314159);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = '#2d1e1c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 224); ctx.lineTo(128, 114);
  ctx.moveTo(128, 158); ctx.lineTo(72, 114);
  ctx.moveTo(128, 152); ctx.lineTo(184, 110);
  ctx.stroke();

  const shades = ['#9c908b', '#c2b9b4', '#e0d9d5', '#ffffff'];
  for (let i = 0; i < 44; i++) {
    const ang = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.64) * 86;
    const lx = 128 + Math.cos(ang) * r;
    const ly = 122 + Math.sin(ang) * r * 0.88;
    const sz = 21 + rng() * 23;
    const col = shades[Math.min(shades.length - 1, Math.floor((1 - r / 92) * 2 + rng() * 2.2))];
    paintVeinedMapleLeaf(ctx, lx, ly, sz, rng() * Math.PI * 2, col, 'rgba(60, 28, 22, 0.35)');
  }
  return toTexture(c, true, 1, 1, true);
}

/* --------------------------------------------------------------------------
   5. PBR Character Textures with True Sobel Normal + Roughness Maps
   -------------------------------------------------------------------------- */
function buildClothPBR(baseHex, darkHex, weaveFreq = 26) {
  const S = 256;
  const rng = createRng(baseHex.charCodeAt(1) * 997 + weaveFreq);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  dctx.fillStyle = baseHex;
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, S, S);

  const step = S / weaveFreq;
  for (let y = 0; y < S; y += step) {
    dctx.fillStyle = darkHex;
    dctx.globalAlpha = 0.22;
    dctx.fillRect(0, y, S, step * 0.45);
    hctx.fillStyle = '#a8a8a8';
    hctx.fillRect(0, y, S, step * 0.45);
  }
  for (let x = 0; x < S; x += step) {
    dctx.fillStyle = '#ffffff';
    dctx.globalAlpha = 0.06;
    dctx.fillRect(x, 0, step * 0.38, S);
    hctx.fillStyle = '#5e5e5e';
    hctx.fillRect(x, 0, step * 0.38, S);
  }
  dctx.globalAlpha = 1;

  // Coarse linen slub & weathered creases
  for (let i = 0; i < 950; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const bright = rng() > 0.5;
    dctx.fillStyle = bright ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.10)';
    dctx.fillRect(x, y, 4, 1.5);
    hctx.fillStyle = bright ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
    hctx.fillRect(x, y, 4, 1.5);
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.2), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildLamellarIronPBR() {
  const S = 256;
  const rng = createRng(88412);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  dctx.fillStyle = '#20232b';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#767676';
  rctx.fillRect(0, 0, S, S);

  const rows = 8;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const g = dctx.createLinearGradient(0, y, 0, y + rowH);
    g.addColorStop(0.0, '#3e4452');
    g.addColorStop(0.22, '#242831');
    g.addColorStop(0.86, '#181b21');
    g.addColorStop(1.0, '#0f1116');
    dctx.fillStyle = g;
    dctx.fillRect(0, y, S, rowH);

    // Sculpted lamellar plate bevel in height map
    hctx.fillStyle = '#cfcfcf';
    hctx.fillRect(0, y + 1, S, 3);
    hctx.fillStyle = '#929292';
    hctx.fillRect(0, y + 4, S, rowH - 7);
    hctx.fillStyle = '#1a1a1a';
    hctx.fillRect(0, y + rowH - 3, S, 3);

    // Brushed steel wear scratches (polished low-roughness gleam streaks!)
    for (let s = 0; s < 26; s++) {
      const sx = rng() * S;
      const sy = y + 3 + rng() * (rowH - 6);
      const sw = 10 + rng() * 24;
      dctx.fillStyle = 'rgba(176, 190, 212, 0.17)';
      dctx.fillRect(sx, sy, sw, 1);
      rctx.fillStyle = '#323232';
      rctx.fillRect(sx, sy, sw, 1.5);
      hctx.fillStyle = '#686868';
      hctx.fillRect(sx, sy, sw, 1);
    }

    // Iron rivets & crimson lacing cords
    for (let x = 14; x < S; x += 32) {
      dctx.fillStyle = '#951c22';
      dctx.fillRect(x - 3, y + rowH - 9, 6, 9);
      dctx.fillStyle = '#7e889a';
      dctx.beginPath(); dctx.arc(x, y + 8, 2.3, 0, Math.PI * 2); dctx.fill();
      hctx.fillStyle = '#f8f8f8';
      hctx.beginPath(); hctx.arc(x, y + 8, 2.8, 0, Math.PI * 2); hctx.fill();
      rctx.fillStyle = '#2d2d2d';
      rctx.beginPath(); rctx.arc(x, y + 8, 2.5, 0, Math.PI * 2); rctx.fill();
    }
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 3.0), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildHammeredGoldPBR() {
  const S = 128;
  const rng = createRng(61221);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  dctx.fillStyle = '#cca752';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#4e4e4e';
  rctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 160; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 3 + rng() * 6;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(255,236,178,0.16)' : 'rgba(110,80,26,0.18)';
    dctx.beginPath(); dctx.arc(x, y, r, 0, Math.PI * 2); dctx.fill();
    hctx.fillStyle = rng() > 0.5 ? '#9c9c9c' : '#646464';
    hctx.beginPath(); hctx.arc(x, y, r, 0, Math.PI * 2); hctx.fill();
    rctx.fillStyle = rng() > 0.5 ? '#383838' : '#6e6e6e';
    rctx.beginPath(); rctx.arc(x, y, r, 0, Math.PI * 2); rctx.fill();
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 1.8), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildGrainPBR(baseHex, grainHex, repeatY = 2) {
  const S = 256;
  const rng = createRng(40111 + baseHex.charCodeAt(2) * 31);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  dctx.fillStyle = baseHex;
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 200; i++) {
    const x = rng() * S;
    const w = 1 + rng() * 3.5;
    dctx.fillStyle = grainHex;
    dctx.globalAlpha = 0.28 + rng() * 0.34;
    dctx.fillRect(x, 0, w, S);
    hctx.fillStyle = rng() > 0.5 ? '#b4b4b4' : '#4a4a4a';
    hctx.fillRect(x, 0, w, S);
  }
  dctx.globalAlpha = 1;
  return {
    map: toTexture(diffC, true, 1, repeatY),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.2), false, 1, repeatY)
  };
}

/* --------------------------------------------------------------------------
   6. Real Procedural VFX Textures (Smoke Cloud, Slash Ribbon, Glint, Scorch)
   -------------------------------------------------------------------------- */
function buildSmokeSpriteTexture() {
  const S = 128;
  const rng = createRng(9931);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Soft billowing multi-puff cloud sprite
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + rng() * 0.4;
    const dist = i === 0 ? 0 : (14 + rng() * 20);
    const px = 64 + Math.cos(ang) * dist;
    const py = 64 + Math.sin(ang) * dist;
    const rad = i === 0 ? 44 : (22 + rng() * 18);
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0.0, 'rgba(232, 235, 238, 0.44)');
    g.addColorStop(0.55, 'rgba(205, 210, 214, 0.20)');
    g.addColorStop(1.0, 'rgba(195, 200, 205, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  }
  return toTexture(c, true, 1, 1, true);
}

function buildSlashRibbonTexture() {
  const W = 256;
  const H = 64;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Fade along trail age (u: 0 = blade leading edge -> 1 = tail fade)
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.14, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.52, 'rgba(255, 255, 255, 0.30)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Crisp bright hot blade tip edge (near v = 1 -> top/bottom)
  const edge = ctx.createLinearGradient(0, 0, 0, H);
  edge.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  edge.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)');
  edge.addColorStop(0.86, 'rgba(255, 255, 255, 1.0)');
  edge.addColorStop(1.0, 'rgba(255, 255, 255, 0.25)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);

  // Subtle brushed streak fibers
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(0, H * 0.78, W * 0.75, 5);
  ctx.fillRect(0, H * 0.62, W * 0.55, 2);

  return toTexture(c, true, 1, 1, true);
}

function buildStarGlintTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const h = S * 0.5;
  const g = ctx.createRadialGradient(h, h, 2, h, h, h);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.24, 'rgba(255, 255, 255, 0.70)');
  g.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.moveTo(S, h); ctx.lineTo(h + 5, h + 4); ctx.lineTo(h, S - 4); ctx.lineTo(h - 5, h + 4);
  ctx.lineTo(0, h); ctx.lineTo(h - 5, h - 4); ctx.lineTo(h, 4); ctx.lineTo(h + 5, h - 4);
  ctx.closePath();
  ctx.fill();
  return toTexture(c, true, 1, 1, true);
}

function buildSoftGlowTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const h = S * 0.5;
  const g = ctx.createRadialGradient(h, h, 2, h, h, h);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.32, 'rgba(255, 232, 180, 0.48)');
  g.addColorStop(1.0, 'rgba(255, 200, 120, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c, true, 1, 1, true);
}

function buildFogRingTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const h = S * 0.5;
  const g = ctx.createRadialGradient(h, h, S * 0.12, h, h, S * 0.5);
  g.addColorStop(0.0, 'rgba(182, 192, 202, 0.0)');
  g.addColorStop(0.35, 'rgba(188, 198, 208, 0.24)');
  g.addColorStop(0.72, 'rgba(182, 192, 202, 0.14)');
  g.addColorStop(1.0, 'rgba(176, 186, 196, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c, true, 1, 1, true);
}

function buildCrackDecalTexture(charred = false) {
  const S = 256;
  const rng = createRng(charred ? 77551 : 77123);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 118);
  g.addColorStop(0.0, charred ? 'rgba(14, 12, 12, 0.86)' : 'rgba(22, 24, 28, 0.65)');
  g.addColorStop(0.55, charred ? 'rgba(34, 24, 18, 0.42)' : 'rgba(42, 46, 52, 0.25)');
  g.addColorStop(1.0, 'rgba(24, 26, 30, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 10; i++) {
    let ang = (i / 10) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    let px = cx;
    let py = cy;
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.95)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let seg = 0; seg < 5; seg++) {
      ang += (rng() - 0.5) * 0.55;
      const step = 13 + rng() * 14;
      px += Math.cos(ang) * step;
      py += Math.sin(ang) * step;
      ctx.lineTo(px, py);
    }
    ctx.stroke();

    if (charred && i % 2 === 0) {
      ctx.strokeStyle = 'rgba(255, 198, 92, 0.62)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  return toTexture(c, true, 1, 1, true);
}

function buildFissureScorchTexture() {
  const W = 256;
  const H = 128;
  const rng = createRng(44198);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Charred ash swath along the linear lightning fissure
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, 'rgba(18, 16, 16, 0.0)');
  g.addColorStop(0.32, 'rgba(22, 18, 16, 0.58)');
  g.addColorStop(0.50, 'rgba(14, 12, 12, 0.88)');
  g.addColorStop(0.68, 'rgba(22, 18, 16, 0.58)');
  g.addColorStop(1.0, 'rgba(18, 16, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(10, 0, W - 20, H);

  // Jagged glowing fissure core + dark fracture forks
  ctx.strokeStyle = 'rgba(10, 10, 12, 0.96)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(14, H * 0.5);
  for (let x = 28; x <= W - 14; x += 16) {
    ctx.lineTo(x, H * 0.5 + (rng() - 0.5) * 18);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 224, 128, 0.82)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Edge fade at tips
  ctx.globalCompositeOperation = 'destination-in';
  const fadeX = ctx.createLinearGradient(0, 0, W, 0);
  fadeX.addColorStop(0.0, 'rgba(255,255,255,0)');
  fadeX.addColorStop(0.12, 'rgba(255,255,255,1)');
  fadeX.addColorStop(0.88, 'rgba(255,255,255,1)');
  fadeX.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = fadeX;
  ctx.fillRect(0, 0, W, H);

  return toTexture(c, true, 1, 1, true);
}

function buildSunShaftTexture() {
  const W = 128;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const gx = ctx.createLinearGradient(0, 0, W, 0);
  gx.addColorStop(0.0, 'rgba(255, 224, 172, 0.0)');
  gx.addColorStop(0.5, 'rgba(255, 224, 172, 1.0)');
  gx.addColorStop(1.0, 'rgba(255, 224, 172, 0.0)');
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, W, H);

  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, H);
  gy.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  gy.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  gy.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  gy.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, W, H);
  return toTexture(c, true, 1, 1, true);
}

function buildAoeSigilTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  // Soft outer crimson-gold perimeter halo
  const bg = ctx.createRadialGradient(cx, cy, S * 0.28, cx, cy, S * 0.49);
  bg.addColorStop(0.0, 'rgba(220, 38, 46, 0.05)');
  bg.addColorStop(0.76, 'rgba(230, 56, 48, 0.24)');
  bg.addColorStop(0.95, 'rgba(255, 198, 96, 0.72)');
  bg.addColorStop(1.0, 'rgba(255, 198, 96, 0.0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Crisp double outer crimson-gold boundary rings
  ctx.strokeStyle = 'rgba(255, 224, 130, 0.96)';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.475, 0, Math.PI * 2); ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 58, 66, 0.92)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.445, 0, Math.PI * 2); ctx.stroke();

  // Ritual radial ticks around outer rim (distinct unparryable AOE danger language!)
  ctx.strokeStyle = 'rgba(255, 212, 118, 0.85)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * S * 0.415, cy + Math.sin(a) * S * 0.415);
    ctx.lineTo(cx + Math.cos(a) * S * 0.475, cy + Math.sin(a) * S * 0.475);
    ctx.stroke();
  }

  // Subtle inner inscribed octagon
  ctx.strokeStyle = 'rgba(255, 92, 76, 0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = cx + Math.cos(a) * S * 0.34;
    const y = cy + Math.sin(a) * S * 0.34;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  return toTexture(c, true, 1, 1, true);
}

function buildLotusSealTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  // Inner circle (r = 0..0.51) & Outer ring (0.51..0.96) matching 4.2m / 8.2m ratio!
  const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, S * 0.49);
  g.addColorStop(0.0, 'rgba(255, 68, 62, 0.35)');
  g.addColorStop(0.50, 'rgba(255, 198, 92, 0.58)');
  g.addColorStop(0.54, 'rgba(210, 34, 44, 0.14)');
  g.addColorStop(0.92, 'rgba(255, 96, 62, 0.48)');
  g.addColorStop(1.0, 'rgba(255, 180, 80, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Two bold concentric demarcation rings (inner 4.2m & outer 8.2m)
  ctx.strokeStyle = 'rgba(255, 224, 134, 0.96)';
  ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.48, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 72, 76, 0.96)';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.256, 0, Math.PI * 2); ctx.stroke();

  // 8 stylized Buddhist lotus mandala petals spanning both rings
  ctx.strokeStyle = 'rgba(255, 212, 122, 0.85)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -S * 0.08);
    ctx.quadraticCurveTo(S * 0.11, -S * 0.25, 0, -S * 0.465);
    ctx.quadraticCurveTo(-S * 0.11, -S * 0.25, 0, -S * 0.08);
    ctx.stroke();
    ctx.restore();
  }

  return toTexture(c, true, 1, 1, true);
}

function buildEclipseWebTexture() {
  const S = 512;
  const rng = createRng(66619);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  // Crimson-gold spiderweb perimeter halo
  const bg = ctx.createRadialGradient(cx, cy, 16, cx, cy, S * 0.49);
  bg.addColorStop(0.0, 'rgba(255, 198, 92, 0.48)');
  bg.addColorStop(0.45, 'rgba(204, 34, 44, 0.24)');
  bg.addColorStop(0.92, 'rgba(255, 92, 58, 0.55)');
  bg.addColorStop(1.0, 'rgba(255, 92, 58, 0.0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Outer containment eclipse ring
  ctx.strokeStyle = 'rgba(255, 224, 132, 0.96)';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(cx, cy, S * 0.48, 0, Math.PI * 2); ctx.stroke();

  // 14 branching crimson-gold floor cracks spiderwebbing outward across 10.5m
  for (let i = 0; i < 14; i++) {
    let ang = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    let px = cx;
    let py = cy;
    ctx.strokeStyle = 'rgba(255, 98, 66, 0.92)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let seg = 0; seg < 7; seg++) {
      ang += (rng() - 0.5) * 0.36;
      const step = 28 + rng() * 14;
      px += Math.cos(ang) * step;
      py += Math.sin(ang) * step;
      ctx.lineTo(px, py);
      if (seg === 3) {
        const ba = ang + (rng() > 0.5 ? 0.55 : -0.55);
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ba) * 48, py + Math.sin(ba) * 48);
        ctx.moveTo(px, py);
      }
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 240, 178, 0.95)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  return toTexture(c, true, 1, 1, true);
}

function buildDropShadowTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const h = S * 0.5;
  const g = ctx.createRadialGradient(h, h, 4, h, h, h - 2);
  g.addColorStop(0.0, 'rgba(8, 10, 14, 0.72)');
  g.addColorStop(0.58, 'rgba(10, 12, 16, 0.38)');
  g.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c, true, 1, 1, true);
}

/* --------------------------------------------------------------------------
   Shadow Shinobi Procedural PBR Textures:
   - Woven Palm-Leaf Conical Hat (Outer warm straw + Shaded inner underside)
   - Tier 1 Matte Black Cotton, Tier 2 Ribbed Charcoal Wraps, Tier 3 Gunmetal
   -------------------------------------------------------------------------- */
function buildPalmHatPBR(isInner = false) {
  const S = 512;
  const rng = createRng(isInner ? 99214 : 99107);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Base dried palm-leaf gradient (v=0 bottom brim -> v=1 apex on Three.js LatheGeometry!)
  // Remember Canvas Y=0 is top (v=1 apex), Y=S is bottom (v=0 brim)!
  const baseGrad = dctx.createLinearGradient(0, 0, 0, S);
  if (isInner) {
    baseGrad.addColorStop(0.0, '#4e3e28');
    baseGrad.addColorStop(0.55, '#604e34');
    baseGrad.addColorStop(1.0, '#685538');
  } else {
    baseGrad.addColorStop(0.0, '#ccb686'); // sun-bleached warm straw crown
    baseGrad.addColorStop(0.45, '#bfa574');
    baseGrad.addColorStop(0.84, '#9e8657');
    baseGrad.addColorStop(1.0, '#7c6844');  // subtle ash/rain weathering near brim
  }
  dctx.fillStyle = baseGrad;
  dctx.fillRect(0, 0, S, S);

  hctx.fillStyle = '#848484';
  hctx.fillRect(0, 0, S, S);
  // Matte straw roughness: 0.88–0.96 (#e0..#f5)
  rctx.fillStyle = '#eaeaea';
  rctx.fillRect(0, 0, S, S);

  // 28 overlapping radial dried palm-leaf strips (vertical bands in LatheGeometry u-space!)
  const strips = 28;
  const stripW = S / strips;
  for (let i = 0; i < strips; i++) {
    const x = i * stripW;
    const toneShift = (rng() - 0.5) * (isInner ? 14 : 24);
    const r = clampCol((isInner ? 96 : 188) + toneShift);
    const g = clampCol((isInner ? 78 : 162) + toneShift * 0.88);
    const b = clampCol((isInner ? 52 : 112) + toneShift * 0.65);

    const sg = dctx.createLinearGradient(x, 0, x + stripW, 0);
    sg.addColorStop(0.0, `rgba(${r - 34},${g - 30},${b - 24},0.52)`);
    sg.addColorStop(0.18, `rgba(${r + 12},${g + 10},${b + 6},0.35)`);
    sg.addColorStop(0.85, `rgba(${r},${g},${b},0.22)`);
    sg.addColorStop(1.0, `rgba(${r - 40},${g - 34},${b - 26},0.65)`);
    dctx.fillStyle = sg;
    dctx.fillRect(x, 0, stripW, S);

    // Sculpted overlapping leaf edge in height map
    const hg = hctx.createLinearGradient(x, 0, x + stripW, 0);
    hg.addColorStop(0.0, '#464646');
    hg.addColorStop(0.16, '#bdbdbd');
    hg.addColorStop(0.88, '#969696');
    hg.addColorStop(1.0, '#3a3a3a');
    hctx.fillStyle = hg;
    hctx.fillRect(x, 0, stripW, S);

    // Fine vertical fibrous leaf veins inside each palm strip
    for (let f = 0; f < 6; f++) {
      const fx = x + 2 + rng() * (stripW - 4);
      dctx.fillStyle = rng() > 0.5 ? 'rgba(255, 245, 215, 0.11)' : 'rgba(55, 42, 24, 0.16)';
      dctx.fillRect(fx, 0, 1.1, S);
      hctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
      hctx.fillRect(fx, 0, 1, S);
    }
  }

  // 14 concentric stitched bamboo ribs encircling the cone (horizontal rings in LatheGeometry v-space!)
  const ribs = isInner ? 11 : 14;
  for (let k = 1; k <= ribs; k++) {
    const y = (k / (ribs + 0.6)) * S;
    const ribH = isInner ? 5.5 : 4.2;

    // Shaded bamboo ring band
    dctx.fillStyle = isInner ? 'rgba(46, 36, 22, 0.72)' : 'rgba(116, 92, 54, 0.56)';
    dctx.fillRect(0, y - ribH * 0.5, S, ribH);
    dctx.fillStyle = isInner ? 'rgba(118, 96, 62, 0.40)' : 'rgba(226, 206, 158, 0.42)';
    dctx.fillRect(0, y - ribH * 0.5, S, 1.4);

    // Crisp raised bamboo rib ridge in height map (catches angled light cleanly!)
    hctx.fillStyle = '#e6e6e6';
    hctx.fillRect(0, y - ribH * 0.45, S, ribH * 0.9);
    hctx.fillStyle = '#363636';
    hctx.fillRect(0, y + ribH * 0.45, S, 2.0);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, y - ribH * 0.4, S, ribH * 0.8);

    // Crisp tiny stitch ties binding each palm strip to the concentric bamboo rib
    dctx.fillStyle = isInner ? 'rgba(32, 24, 15, 0.80)' : 'rgba(92, 72, 42, 0.78)';
    for (let i = 0; i < strips; i++) {
      const sx = (i + 0.5) * stripW;
      dctx.fillRect(sx - 1.2, y - 3.6, 2.4, 7.2);
      hctx.fillStyle = '#f8f8f8';
      hctx.fillRect(sx - 1.0, y - 3.2, 2.0, 6.4);
    }
  }

  // Subtle ash/rain weathering flecks near the outer bottom brim
  if (!isInner) {
    for (let w = 0; w < 160; w++) {
      const wx = rng() * S;
      const wy = S * (0.76 + rng() * 0.24);
      dctx.fillStyle = `rgba(38, 34, 30, ${0.06 + rng() * 0.14})`;
      dctx.fillRect(wx, wy, 3 + rng() * 7, 6 + rng() * 18);
    }
  }

  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 3.0), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function clampCol(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function buildShinobiCottonPBR() {
  const S = 256;
  const rng = createRng(41102);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Tier 1: Matte Black Heavy Cotton (#111317 base with crisp micro-weave so folds catch rim light)
  dctx.fillStyle = '#111317';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#eaeaea'; // ~0.92 roughness
  rctx.fillRect(0, 0, S, S);

  // Fine woven cotton warp/weft grid
  for (let y = 0; y < S; y += 4) {
    dctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
    dctx.fillRect(0, y, S, 1.5);
    hctx.fillStyle = '#9a9a9a';
    hctx.fillRect(0, y, S, 1.5);
  }
  for (let x = 0; x < S; x += 4) {
    dctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    dctx.fillRect(x, 0, 1.5, S);
    hctx.fillStyle = '#686868';
    hctx.fillRect(x, 0, 1.5, S);
  }

  // Soft vertical cloth drape folds (prevents flat black blob silhouette!)
  const folds = 6;
  for (let f = 0; f < folds; f++) {
    const fx = (f / folds) * S;
    const fw = S / folds;
    const fg = dctx.createLinearGradient(fx, 0, fx + fw, 0);
    fg.addColorStop(0.0, 'rgba(0,0,0,0.22)');
    fg.addColorStop(0.45, 'rgba(42,48,60,0.24)');
    fg.addColorStop(1.0, 'rgba(0,0,0,0.22)');
    dctx.fillStyle = fg;
    dctx.fillRect(fx, 0, fw, S);

    const hfg = hctx.createLinearGradient(fx, 0, fx + fw, 0);
    hfg.addColorStop(0.0, 'rgba(40,40,40,0.35)');
    hfg.addColorStop(0.5, 'rgba(210,210,210,0.35)');
    hfg.addColorStop(1.0, 'rgba(40,40,40,0.35)');
    hctx.fillStyle = hfg;
    hctx.fillRect(fx, 0, fw, S);
  }

  for (let i = 0; i < 650; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.07)';
    dctx.fillRect(x, y, 3, 1.5);
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.5), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildShinobiWrapPBR() {
  const S = 256;
  const rng = createRng(51908);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Tier 2: Charcoal-Slate Ribbed Cloth Wraps (#1D2026)
  dctx.fillStyle = '#1d2026';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#cccccc'; // ~0.80 roughness
  rctx.fillRect(0, 0, S, S);

  // Overlapping criss-cross wrap strips (reads super crisply on forearms, obi, scarf & kyahan!)
  const bands = 10;
  const bh = S / bands;
  for (let b = 0; b < bands; b++) {
    const y = b * bh;
    const g = dctx.createLinearGradient(0, y, 0, y + bh);
    g.addColorStop(0.0, '#2e333d');
    g.addColorStop(0.24, '#21252d');
    g.addColorStop(0.84, '#181b21');
    g.addColorStop(1.0, '#0d0f13');
    dctx.fillStyle = g;
    dctx.fillRect(0, y, S, bh);

    hctx.fillStyle = '#d4d4d4';
    hctx.fillRect(0, y + 1, S, 3);
    hctx.fillStyle = '#929292';
    hctx.fillRect(0, y + 4, S, bh - 7);
    hctx.fillStyle = '#222222';
    hctx.fillRect(0, y + bh - 3, S, 3);
  }

  for (let i = 0; i < 600; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(200,210,230,0.04)' : 'rgba(0,0,0,0.08)';
    dctx.fillRect(x, y, 4, 1);
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.8), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildShinobiGunmetalPBR() {
  const S = 256;
  const rng = createRng(63117);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Tier 3: Dark Worn Leather & Brushed Gunmetal (#1E2128, roughness 0.42-0.52)
  dctx.fillStyle = '#1e2128';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#868686';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#787878'; // ~0.47 roughness
  rctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 420; i++) {
    const x = rng() * S, y = rng() * S, w = 12 + rng() * 34;
    const bright = rng() > 0.45;
    dctx.fillStyle = bright ? 'rgba(130, 142, 162, 0.14)' : 'rgba(8, 10, 14, 0.18)';
    dctx.fillRect(x, y, w, 1.4);
    rctx.fillStyle = bright ? '#5c5c5c' : '#8a8a8a';
    rctx.fillRect(x, y, w, 1.4);
    hctx.fillStyle = bright ? '#a8a8a8' : '#646464';
    hctx.fillRect(x, y, w, 1.2);
  }

  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.2), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

/* --------------------------------------------------------------------------
   White Snake, Scarred Vanguard & Sanctuary of Pale Ash Procedural PBR Maps
   -------------------------------------------------------------------------- */
function buildWhiteSnakeLinenPBR() {
  const S = 256;
  const rng = createRng(71203);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Weathered ivory linen (#E6E3DC base, #C2BEB5 crevices, matte ~0.90 roughness)
  dctx.fillStyle = '#e0ddd6';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#828282';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e6e6e6';
  rctx.fillRect(0, 0, S, S);

  // Subtle vertical sculpted drapery folds so hood/cloak never read as flat white blobs!
  const folds = 7;
  for (let f = 0; f < folds; f++) {
    const fx = (f / folds) * S;
    const fw = S / folds;
    const fg = dctx.createLinearGradient(fx, 0, fx + fw, 0);
    fg.addColorStop(0.0, 'rgba(170,165,156,0.42)');
    fg.addColorStop(0.45, 'rgba(232,229,222,0.28)');
    fg.addColorStop(0.85, 'rgba(186,181,172,0.34)');
    fg.addColorStop(1.0, 'rgba(160,155,146,0.48)');
    dctx.fillStyle = fg;
    dctx.fillRect(fx, 0, fw, S);

    const hfg = hctx.createLinearGradient(fx, 0, fx + fw, 0);
    hfg.addColorStop(0.0, '#444444');
    hfg.addColorStop(0.5, '#d2d2d2');
    hfg.addColorStop(1.0, '#3e3e3e');
    hctx.fillStyle = hfg;
    hctx.fillRect(fx, 0, fw, S);
  }

  // Fine woven linen grid
  for (let y = 0; y < S; y += 5) {
    dctx.fillStyle = 'rgba(150, 145, 136, 0.14)';
    dctx.fillRect(0, y, S, 1.5);
    hctx.fillStyle = 'rgba(255,255,255,0.12)';
    hctx.fillRect(0, y, S, 1.2);
  }
  for (let x = 0; x < S; x += 5) {
    dctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    dctx.fillRect(x, 0, 1.5, S);
  }
  // Subtle lower ash weathering flecks
  for (let i = 0; i < 420; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.4 ? 'rgba(130, 128, 124, 0.09)' : 'rgba(240, 238, 232, 0.08)';
    dctx.fillRect(x, y, 3, 2);
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.3), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildWhiteSnakeMaskPBR() {
  const S = 256;
  const rng = createRng(72311);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Oxidized dark gunmetal-iron (#3A3F47, subtle hammered dimples & brushed sheen)
  dctx.fillStyle = '#3a3f47';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#848484';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#585858'; // ~0.34 roughness
  rctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 240; i++) {
    const x = rng() * S, y = rng() * S, r = 3 + rng() * 9;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(104, 114, 128, 0.16)' : 'rgba(24, 27, 32, 0.18)';
    dctx.beginPath(); dctx.arc(x, y, r, 0, Math.PI * 2); dctx.fill();
    hctx.fillStyle = rng() > 0.5 ? '#9c9c9c' : '#686868';
    hctx.beginPath(); hctx.arc(x, y, r, 0, Math.PI * 2); hctx.fill();
    rctx.fillStyle = rng() > 0.5 ? '#404040' : '#707070';
    rctx.beginPath(); rctx.arc(x, y, r, 0, Math.PI * 2); rctx.fill();
  }
  for (let s = 0; s < 160; s++) {
    const sx = rng() * S, sy = rng() * S, sw = 10 + rng() * 28;
    dctx.fillStyle = 'rgba(165, 178, 196, 0.11)';
    dctx.fillRect(sx, sy, sw, 1);
  }
  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 1.9), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function buildWhiteSnakeTrimPBR() {
  const S = 256;
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');

  // Solemn pale-gold / antique-silver embroidery on dark ivory panel
  dctx.fillStyle = '#d3cfc6';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#707070';
  hctx.fillRect(0, 0, S, S);

  // Outer antique-gold woven borders
  dctx.fillStyle = '#a89364';
  dctx.fillRect(10, 0, 14, S);
  dctx.fillRect(S - 24, 0, 14, S);
  dctx.fillStyle = '#7b7f86';
  dctx.fillRect(28, 0, 5, S);
  dctx.fillRect(S - 33, 0, 5, S);
  hctx.fillStyle = '#d8d8d8';
  hctx.fillRect(10, 0, 14, S);
  hctx.fillRect(S - 24, 0, 14, S);

  // Coiled geometric diamond/serpent embroidery motifs down center
  dctx.strokeStyle = '#9c8656';
  dctx.lineWidth = 4;
  hctx.strokeStyle = '#e8e8e8';
  hctx.lineWidth = 5;
  for (let y = 32; y < S; y += 64) {
    dctx.beginPath();
    dctx.moveTo(S * 0.5, y - 22);
    dctx.lineTo(S * 0.5 + 36, y);
    dctx.lineTo(S * 0.5, y + 22);
    dctx.lineTo(S * 0.5 - 36, y);
    dctx.closePath();
    dctx.stroke();

    hctx.beginPath();
    hctx.moveTo(S * 0.5, y - 22);
    hctx.lineTo(S * 0.5 + 36, y);
    hctx.lineTo(S * 0.5, y + 22);
    hctx.lineTo(S * 0.5 - 36, y);
    hctx.closePath();
    hctx.stroke();

    dctx.fillStyle = '#6f737b';
    dctx.beginPath(); dctx.arc(S * 0.5, y, 7, 0, Math.PI * 2); dctx.fill();
  }
  return {
    map: toTexture(diffC, true, 1, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.4), false, 1, 2)
  };
}

function buildVanguardPlatePBR() {
  const S = 256;
  const rng = createRng(82419);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Dark brushed hammered plate iron (#26292F, rivets & worn bright edges)
  dctx.fillStyle = '#26292f';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#848484';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#626262'; // ~0.38 roughness
  rctx.fillRect(0, 0, S, S);

  // Overlapping plate seams + hammered dimples + rivets
  for (let r = 0; r < 4; r++) {
    const y = r * 64;
    const g = dctx.createLinearGradient(0, y, 0, y + 64);
    g.addColorStop(0.0, '#3f444e');
    g.addColorStop(0.14, '#2a2e36');
    g.addColorStop(0.88, '#202329');
    g.addColorStop(1.0, '#121418');
    dctx.fillStyle = g;
    dctx.fillRect(0, y, S, 64);

    hctx.fillStyle = '#cfcfcf';
    hctx.fillRect(0, y + 1, S, 3);
    hctx.fillStyle = '#181818';
    hctx.fillRect(0, y + 60, S, 4);

    for (let x = 20; x < S; x += 42) {
      dctx.fillStyle = '#828b99';
      dctx.beginPath(); dctx.arc(x, y + 11, 2.8, 0, Math.PI * 2); dctx.fill();
      hctx.fillStyle = '#f8f8f8';
      hctx.beginPath(); hctx.arc(x, y + 11, 3.2, 0, Math.PI * 2); hctx.fill();
      rctx.fillStyle = '#2e2e2e';
      rctx.beginPath(); rctx.arc(x, y + 11, 3.0, 0, Math.PI * 2); rctx.fill();
    }
  }

  for (let s = 0; s < 260; s++) {
    const sx = rng() * S, sy = rng() * S, sw = 8 + rng() * 34;
    dctx.fillStyle = rng() > 0.35 ? 'rgba(176, 188, 206, 0.16)' : 'rgba(12, 14, 18, 0.22)';
    dctx.fillRect(sx, sy, sw, 1.2);
    rctx.fillStyle = '#343434';
    rctx.fillRect(sx, sy, sw, 1.2);
  }
  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.8), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function buildVanguardCloakPBR() {
  const S = 256;
  const rng = createRng(83901);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Weathered dark-red heavy linen (#61141B deep crimson, #34090D shadow folds)
  dctx.fillStyle = '#61141b';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, S, S);

  const folds = 6;
  for (let f = 0; f < folds; f++) {
    const fx = (f / folds) * S;
    const fw = S / folds;
    const fg = dctx.createLinearGradient(fx, 0, fx + fw, 0);
    fg.addColorStop(0.0, 'rgba(34, 6, 10, 0.62)');
    fg.addColorStop(0.45, 'rgba(116, 26, 34, 0.36)');
    fg.addColorStop(1.0, 'rgba(32, 6, 9, 0.64)');
    dctx.fillStyle = fg;
    dctx.fillRect(fx, 0, fw, S);

    const hfg = hctx.createLinearGradient(fx, 0, fx + fw, 0);
    hfg.addColorStop(0.0, '#363636');
    hfg.addColorStop(0.5, '#d4d4d4');
    hfg.addColorStop(1.0, '#363636');
    hctx.fillStyle = hfg;
    hctx.fillRect(fx, 0, fw, S);
  }
  for (let y = 0; y < S; y += 5) {
    dctx.fillStyle = 'rgba(20, 4, 6, 0.14)';
    dctx.fillRect(0, y, S, 1.5);
  }
  for (let i = 0; i < 480; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(15, 10, 10, 0.14)' : 'rgba(130, 38, 42, 0.10)';
    dctx.fillRect(x, y, 4, 2);
  }
  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.6), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function buildVanguardBladePBR() {
  const S = 256;
  const rng = createRng(84112);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Chipped weathered dark-iron slab center with bright brushed steel edge bevels!
  const g = dctx.createLinearGradient(0, 0, S, 0);
  g.addColorStop(0.0, '#9aa5b5');
  g.addColorStop(0.14, '#565d6a');
  g.addColorStop(0.24, '#2b2e35');
  g.addColorStop(0.76, '#2b2e35');
  g.addColorStop(0.86, '#565d6a');
  g.addColorStop(1.0, '#9aa5b5');
  dctx.fillStyle = g;
  dctx.fillRect(0, 0, S, S);

  const rg = rctx.createLinearGradient(0, 0, S, 0);
  rg.addColorStop(0.0, '#2e2e2e');
  rg.addColorStop(0.2, '#787878');
  rg.addColorStop(0.8, '#787878');
  rg.addColorStop(1.0, '#2e2e2e');
  rctx.fillStyle = rg;
  rctx.fillRect(0, 0, S, S);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    const x = rng() * S, y = rng() * S, len = 6 + rng() * 28;
    dctx.fillStyle = rng() > 0.45 ? 'rgba(180, 190, 206, 0.14)' : 'rgba(12, 13, 16, 0.28)';
    dctx.fillRect(x, y, 2, len);
    hctx.fillStyle = rng() > 0.5 ? '#b4b4b4' : '#424242';
    hctx.fillRect(x, y, 2, len);
  }
  return {
    map: toTexture(diffC, true, 1, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.5), false, 1, 2),
    roughnessMap: toTexture(roughC, false, 1, 2)
  };
}

function buildSanctuaryFloorTextures() {
  const S = 1024;
  const rng = createRng(918273);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Dark weathered cathedral slate & damp cobblestone flagstones (#424752-#555B66)
  // Mid-dark value ensures dark armor, dark-red cloak, white boss robes & violet hitbox strips ALL pop!
  dctx.fillStyle = '#424752';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#a8a8a8';
  rctx.fillRect(0, 0, S, S);

  const cx = S * 0.5;
  const cy = S * 0.5;
  const maxR = S * 0.49;
  const rings = 12;
  const ringStep = maxR / rings;

  // Central carved circular Gothic nave rose inlay
  dctx.fillStyle = '#494f5c';
  dctx.beginPath(); dctx.arc(cx, cy, ringStep * 1.15, 0, Math.PI * 2); dctx.fill();

  for (let r = 1; r < rings; r++) {
    const r0 = r * ringStep;
    const r1 = (r + 1) * ringStep;
    const segs = Math.max(10, Math.round((r + 0.5) * 6.8));
    const offset = (r % 2) * (Math.PI / segs);
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2 + offset;
      const a1 = ((s + 1) / segs) * Math.PI * 2 + offset;
      const shade = 74 + Math.floor((rng() - 0.5) * 18); // ~#424752 - #555B66
      const isOuter = r === rings - 1;
      dctx.fillStyle = isOuter
        ? `rgb(${shade - 18}, ${shade - 15}, ${shade - 10})`
        : `rgb(${shade - 4}, ${shade}, ${shade + 9})`;
      dctx.beginPath();
      dctx.arc(cx, cy, r1, a0, a1);
      dctx.arc(cx, cy, r0, a1, a0, true);
      dctx.closePath();
      dctx.fill();

      const hVal = 154 + Math.floor((rng() - 0.5) * 28);
      hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hctx.beginPath();
      hctx.arc(cx, cy, r1 - 2.5, a0 + 0.004, a1 - 0.004);
      hctx.arc(cx, cy, r0 + 2.5, a1 - 0.004, a0 + 0.004, true);
      hctx.closePath();
      hctx.fill();

      // Damp moonlight sheen patches on cobblestone flags
      const rVal = rng() < 0.36 ? 94 : 162 + Math.floor((rng() - 0.5) * 28);
      rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rctx.fill();

      dctx.strokeStyle = 'rgba(20, 24, 30, 0.85)';
      dctx.lineWidth = isOuter ? 3.8 : 2.3;
      dctx.stroke();
      hctx.strokeStyle = '#181818';
      hctx.lineWidth = 3.2;
      hctx.stroke();
    }
  }

  // Carved Gothic circular nave compass & trefoil ring inlays
  dctx.strokeStyle = 'rgba(104, 114, 132, 0.45)';
  dctx.lineWidth = 5;
  for (const frac of [0.24, 0.52, 0.82]) {
    dctx.beginPath();
    dctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
    dctx.stroke();
    hctx.strokeStyle = '#242424';
    hctx.lineWidth = 6;
    hctx.beginPath();
    hctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
    hctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    dctx.beginPath();
    dctx.moveTo(cx + Math.cos(a) * maxR * 0.24, cy + Math.sin(a) * maxR * 0.24);
    dctx.lineTo(cx + Math.cos(a) * maxR * 0.52, cy + Math.sin(a) * maxR * 0.52);
    dctx.stroke();
  }

  // Damp slate pitting & cracks
  for (let i = 0; i < 4200; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(190,205,230,0.04)' : 'rgba(0,0,0,0.09)';
    dctx.fillRect(x, y, 2, 2);
  }
  for (let c = 0; c < 42; c++) {
    let ang = rng() * Math.PI * 2;
    let rad = maxR * (0.12 + rng() * 0.82);
    let px = cx + Math.cos(ang) * rad;
    let py = cy + Math.sin(ang) * rad;
    let dir = rng() * Math.PI * 2;
    dctx.strokeStyle = 'rgba(16, 19, 24, 0.72)';
    dctx.lineWidth = 1.6 + rng() * 1.4;
    dctx.beginPath(); dctx.moveTo(px, py);
    for (let s = 0; s < 5; s++) {
      dir += (rng() - 0.5) * 0.7;
      px += Math.cos(dir) * (10 + rng() * 16);
      py += Math.sin(dir) * (10 + rng() * 16);
      dctx.lineTo(px, py);
    }
    dctx.stroke();
    hctx.strokeStyle = '#141414';
    hctx.lineWidth = 2.4;
    hctx.stroke();
  }

  // Subtle dark forest moss along outer seams
  for (let m = 0; m < 72; m++) {
    const ang = rng() * Math.PI * 2;
    const rad = maxR * (0.64 + rng() * 0.34);
    const mx = cx + Math.cos(ang) * rad;
    const my = cy + Math.sin(ang) * rad;
    const mr = 14 + rng() * 32;
    const mg = dctx.createRadialGradient(mx, my, 2, mx, my, mr);
    mg.addColorStop(0, 'rgba(34, 48, 38, 0.42)');
    mg.addColorStop(1, 'rgba(34, 48, 38, 0.0)');
    dctx.fillStyle = mg;
    dctx.beginPath(); dctx.arc(mx, my, mr, 0, Math.PI * 2); dctx.fill();
  }

  return {
    map: toTexture(diffC, true),
    normalMap: toTexture(heightToNormalCanvas(downsampleCanvas(heightC, 512), 2.7), false),
    roughnessMap: toTexture(downsampleCanvas(roughC, 512), false)
  };
}

function buildSanctuaryPanoramaTexture() {
  const W = 2048;
  const H = 512;
  const rng = createRng(621409);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Brooding stormy overcast night-twilight gradient (#0B0F17 zenith -> #1B2230 -> #2E3645 horizon)
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.00, '#0b0f17');
  sky.addColorStop(0.28, '#141a26');
  sky.addColorStop(0.52, '#1e2636');
  sky.addColorStop(0.72, '#2e3645');
  sky.addColorStop(0.86, '#1b212c');
  sky.addColorStop(1.00, '#1b212c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Pale obscured full moon glowing softly behind thinning storm clouds right above the cathedral spires!
  const moonX = 1104;
  const moonY = 236;
  const halo = ctx.createRadialGradient(moonX, moonY, 18, moonX, moonY, 270);
  halo.addColorStop(0.0, 'rgba(205, 220, 244, 0.56)');
  halo.addColorStop(0.25, 'rgba(136, 158, 192, 0.24)');
  halo.addColorStop(0.60, 'rgba(72, 88, 114, 0.08)');
  halo.addColorStop(1.0, 'rgba(27, 33, 44, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Obscured pale full moon disc
  const moonDisc = ctx.createRadialGradient(moonX - 4, moonY - 4, 4, moonX, moonY, 28);
  moonDisc.addColorStop(0.0, 'rgba(232, 238, 248, 0.92)');
  moonDisc.addColorStop(0.78, 'rgba(196, 210, 232, 0.78)');
  moonDisc.addColorStop(1.0, 'rgba(160, 178, 206, 0.0)');
  ctx.fillStyle = moonDisc;
  ctx.beginPath(); ctx.arc(moonX, moonY, 29, 0, Math.PI * 2); ctx.fill();

  // Brooding layered dark storm cloud bands veiling part of the moon
  for (let i = 0; i < 34; i++) {
    const x = rng() * W, y = 40 + rng() * 210;
    const rx = 120 + rng() * 260, ry = 12 + rng() * 24;
    const dark = rng() > 0.35;
    ctx.fillStyle = dark
      ? `rgba(14, 18, 26, ${0.28 + rng() * 0.24})`
      : `rgba(74, 86, 108, ${0.12 + rng() * 0.14})`;
    for (const off of [-W, 0, W]) {
      ctx.beginPath(); ctx.ellipse(x + off, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Thin wispy cloud veil drifting directly across the moon face
  ctx.fillStyle = 'rgba(22, 28, 40, 0.42)';
  ctx.beginPath(); ctx.ellipse(moonX - 10, moonY + 9, 86, 11, -0.08, 0, Math.PI * 2); ctx.fill();

  // Distant dark ridge silhouettes
  function paintHills(baseY, a1, a2, phase, col) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 14) {
      const a = (x / W) * Math.PI * 2;
      const y = baseY - Math.sin(a * 3 + phase) * a1 - Math.abs(Math.sin(a * 7 + phase)) * a2;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }
  paintHills(328, 36, 18, 0.5, 'rgba(24, 30, 42, 0.72)');

  // Distant silhouetted abbey spires rising from the far forest behind the church
  ctx.fillStyle = '#151b26';
  for (const [sx, sh, sw] of [[860, 128, 22], [1195, 112, 20], [1640, 96, 18], [410, 88, 16]]) {
    ctx.beginPath();
    ctx.moveTo(sx - sw, 365);
    ctx.lineTo(sx - sw * 0.55, 365 - sh * 0.52);
    ctx.lineTo(sx, 365 - sh);
    ctx.lineTo(sx + sw * 0.55, 365 - sh * 0.52);
    ctx.lineTo(sx + sw, 365);
    ctx.closePath();
    ctx.fill();
  }

  // Dense towering dark conifer forest silhouette encircling the horizon (leaving narrow gap at church x=1024)
  for (let i = 0; i < 190; i++) {
    const tx = rng() * W;
    if (Math.abs(tx - 1024) < 110) continue;
    const th = 70 + rng() * 115;
    const tw = 16 + rng() * 20;
    const base = 408;
    const shade = 14 + Math.floor(rng() * 12);
    ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    for (const off of [-W, 0, W]) {
      ctx.beginPath();
      ctx.moveTo(tx + off, base - th);
      ctx.lineTo(tx + off - tw, base);
      ctx.lineTo(tx + off + tw, base);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Seamless lower gloom fog blend matching FogExp2(0x1b212c)
  const fogFade = ctx.createLinearGradient(0, 340, 0, H);
  fogFade.addColorStop(0.0, 'rgba(27, 33, 44, 0.0)');
  fogFade.addColorStop(0.45, 'rgba(27, 33, 44, 0.58)');
  fogFade.addColorStop(0.78, 'rgba(27, 33, 44, 0.95)');
  fogFade.addColorStop(1.0, 'rgba(27, 33, 44, 1.0)');
  ctx.fillStyle = fogFade;
  ctx.fillRect(0, 340, W, H - 340);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  allTextures.push(tex);
  return tex;
}

/* --------------------------------------------------------------------------
   Gothic Cathedral Masonry, Glowing Stained-Glass Rose Window & Dark Forest Cards
   -------------------------------------------------------------------------- */
function buildCathedralAshlarPBR() {
  const S = 256;
  const rng = createRng(74129);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');

  dctx.fillStyle = '#3b414d';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#848484';
  hctx.fillRect(0, 0, S, S);

  const rows = 8;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4;
    const colW = S / cols;
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off;
      const shade = 56 + Math.floor((rng() - 0.5) * 18);
      dctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 11})`;
      dctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      const hv = 148 + Math.floor((rng() - 0.5) * 26);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      dctx.strokeStyle = 'rgba(18, 21, 27, 0.85)';
      dctx.lineWidth = 2.4;
      dctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
      hctx.strokeStyle = '#1b1b1b';
      hctx.lineWidth = 3.0;
      hctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
  }
  for (let i = 0; i < 650; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(200,214,238,0.04)' : 'rgba(0,0,0,0.09)';
    dctx.fillRect(x, y, 2, 2);
  }
  return {
    map: toTexture(diffC, true, 3, 3),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.8), false, 3, 3)
  };
}

function buildRoseWindowTexture() {
  const S = 512;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;
  const R = S * 0.47;

  ctx.clearRect(0, 0, S, S);

  // Dark stained-glass background base disc
  const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, R);
  bg.addColorStop(0.0, '#d8a64c');  // warm amber heart
  bg.addColorStop(0.26, '#8d2438'); // deep gothic crimson ring
  bg.addColorStop(0.58, '#284a8c'); // deep cathedral sapphire
  bg.addColorStop(0.88, '#4e246e'); // violet-sapphire rim
  bg.addColorStop(1.0, '#12151e');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();

  // 12 stained-glass lancet petals with alternating jewel tones (amber / crimson / sapphire)
  const petalCols = ['#c88b3a', '#9c2238', '#2a58a8', '#8a324e'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = petalCols[i % petalCols.length];
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.16);
    ctx.quadraticCurveTo(R * 0.13, -R * 0.52, 0, -R * 0.86);
    ctx.quadraticCurveTo(-R * 0.13, -R * 0.52, 0, -R * 0.16);
    ctx.closePath();
    ctx.fill();

    // Outer trefoil jewel medallion
    ctx.fillStyle = i % 2 === 0 ? '#e6ad4e' : '#3d74c8';
    ctx.beginPath(); ctx.arc(0, -R * 0.78, R * 0.085, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Heavy dark stone & leaded Gothic tracery ribs over the stained glass!
  ctx.strokeStyle = '#14171f';
  ctx.lineWidth = 10;
  for (const frac of [0.22, 0.56, 0.90, 0.98]) {
    ctx.beginPath(); ctx.arc(cx, cy, R * frac, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.lineWidth = 8;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R * 0.98, cy + Math.sin(a) * R * 0.98);
    ctx.stroke();

    // Pointed petal arch lead lines
    const aMid = a + Math.PI / 12;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(aMid) * R * 0.74, cy + Math.sin(aMid) * R * 0.74, R * 0.12, 0, Math.PI * 2);
    ctx.stroke();
  }
  return toTexture(c, true, 1, 1, true);
}

function buildConiferTierTexture() {
  const S = 256;
  const rng = createRng(52019);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Layered Gothic dark cypress / pine needle silhouette (shadowy charcoal-pine #13181F - #1F2730 + moon-rim tips)
  for (let b = 0; b < 56; b++) {
    const frac = b / 56;
    const y = 16 + frac * 226;
    const halfW = (12 + frac * 108) * (0.78 + rng() * 0.34);
    const side = b % 2 === 0 ? 1 : -1;
    const droop = 10 + rng() * 22;

    ctx.strokeStyle = rng() > 0.25 ? '#161c24' : '#242e3b';
    ctx.lineWidth = 6 + rng() * 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128, y - 6);
    ctx.quadraticCurveTo(128 + side * halfW * 0.55, y + droop * 0.3, 128 + side * halfW, y + droop);
    ctx.stroke();

    // Subtle cool moon-rim highlight on outer needle tips
    if (rng() > 0.45) {
      ctx.strokeStyle = 'rgba(130, 152, 184, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(128 + side * halfW * 0.65, y + droop * 0.4);
      ctx.lineTo(128 + side * halfW, y + droop);
      ctx.stroke();
    }
  }
  // Solid dark central spine
  ctx.fillStyle = '#10141b';
  ctx.beginPath();
  ctx.moveTo(128, 8);
  ctx.lineTo(106, 248);
  ctx.lineTo(150, 248);
  ctx.closePath();
  ctx.fill();
  return toTexture(c, true, 1, 1, true);
}

function buildDarkOakCanopyTexture() {
  const S = 256;
  const rng = createRng(58211);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  // Gnarled ancient dark branches + shadowy foliage clumps
  ctx.strokeStyle = '#13161d';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 244); ctx.quadraticCurveTo(122, 165, 128, 95);
  ctx.moveTo(125, 172); ctx.quadraticCurveTo(85, 140, 48, 108);
  ctx.moveTo(128, 162); ctx.quadraticCurveTo(170, 130, 208, 102);
  ctx.stroke();

  const tones = ['#13181f', '#192029', '#1f2730', '#293340'];
  for (let i = 0; i < 62; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.65) * 90;
    const x = 128 + Math.cos(a) * r;
    const y = 114 + Math.sin(a) * r * 0.78;
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
    ctx.beginPath();
    ctx.ellipse(x, y, 16 + rng() * 18, 10 + rng() * 13, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c, true, 1, 1, true);
}

function buildAshFlakeTexture() {
  const S = 128;
  const rng = createRng(99502);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#f2f4f8';
  ctx.beginPath();
  const cx = 64, cy = 64;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 24 + rng() * 28;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * 0.72;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  return toTexture(c, true, 1, 1, true);
}

function buildRiftWallTexture() {
  const W = 256;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Pitch-black abyssal ink slash sheet with razor-thin charcoal/silver edge trim (ZERO purple!)
  ctx.fillStyle = 'rgba(4, 4, 7, 0.94)';
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical black-ink slash grain streaks
  for (let i = 0; i < 24; i++) {
    const x = 14 + (i / 24) * (W - 28);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(24, 26, 32, 0.52)' : 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(x, 0, 4, H);
  }

  // Crisp thin pale-silver outer boundary hairline (strictly inside 0..W -> zero fog spill!)
  ctx.fillStyle = 'rgba(206, 210, 218, 0.84)';
  ctx.fillRect(0, 0, 7, H);
  ctx.fillRect(W - 7, 0, 7, H);
  ctx.fillStyle = 'rgba(42, 44, 52, 0.72)';
  ctx.fillRect(7, 0, 12, H);
  ctx.fillRect(W - 19, 0, 12, H);

  // Clean vertical top-edge taper so low black slash blades read razor-sharp against the courtyard
  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, H);
  gy.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  gy.addColorStop(0.14, 'rgba(255,255,255,0.95)');
  gy.addColorStop(0.95, 'rgba(255,255,255,1.0)');
  gy.addColorStop(1.0, 'rgba(255,255,255,0.55)');
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, W, H);
  return toTexture(c, true, 1, 1, true);
}

/* --------------------------------------------------------------------------
   White Snake Phase II — Articulated Serpent Tail Scale PBR Map
   Pale bone-ivory dorsal scales (#DCDAD3) blending along the flanks into
   dark abyssal obsidian-violet ventral belly scutes (#241E2E)!
   -------------------------------------------------------------------------- */
function buildSerpentScalePBR() {
  const S = 256;
  const rng = createRng(884217);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Base gradient across U (x = 0..256 wraps around cylinder circumference):
  // Dorsal ridge around center/flanks (#DCDAD3 bone-ivory), ventral belly near edges (#241E2E obsidian-violet)
  const bg = dctx.createLinearGradient(0, 0, S, 0);
  bg.addColorStop(0.00, '#241e2e');
  bg.addColorStop(0.18, '#3d354c');
  bg.addColorStop(0.32, '#bab6ae');
  bg.addColorStop(0.50, '#dcdad3');
  bg.addColorStop(0.68, '#bab6ae');
  bg.addColorStop(0.82, '#3d354c');
  bg.addColorStop(1.00, '#241e2e');
  dctx.fillStyle = bg;
  dctx.fillRect(0, 0, S, S);

  hctx.fillStyle = '#606060';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#888888'; // subtle iridescent reptilian sheen (~0.53 roughness)
  rctx.fillRect(0, 0, S, S);

  // Overlapping diamond serpent scales down the tail
  const cols = 16;
  const rows = 14;
  const cw = S / cols;
  const rh = S / rows;

  for (let r = -1; r <= rows; r++) {
    const offX = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const cx = c * cw + offX + cw * 0.5;
      const cy = r * rh + rh * 0.5;
      const uNorm = ((cx % S) + S) % S / S;
      const dorsalWeight = Math.max(0, 1 - Math.abs(uNorm - 0.5) * 3.1); // 1 on dorsal back, 0 on belly!

      // Draw pointed imbricated scale shield
      const drawScalePath = (ctx2) => {
        ctx2.beginPath();
        ctx2.moveTo(cx, cy - rh * 0.62);
        ctx2.quadraticCurveTo(cx + cw * 0.54, cy - rh * 0.12, cx + cw * 0.44, cy + rh * 0.42);
        ctx2.quadraticCurveTo(cx, cy + rh * 0.72, cx - cw * 0.44, cy + rh * 0.42);
        ctx2.quadraticCurveTo(cx - cw * 0.54, cy - rh * 0.12, cx, cy - rh * 0.62);
        ctx2.closePath();
      };

      const vShift = Math.floor((rng() - 0.5) * 14);
      const R = clampCol(36 + dorsalWeight * 184 + vShift);
      const G = clampCol(30 + dorsalWeight * 188 + vShift);
      const B = clampCol(46 + dorsalWeight * 165 + vShift);

      drawScalePath(dctx);
      dctx.fillStyle = `rgb(${R},${G},${B})`;
      dctx.fill();
      dctx.strokeStyle = dorsalWeight > 0.35 ? 'rgba(84, 78, 72, 0.72)' : 'rgba(14, 10, 22, 0.85)';
      dctx.lineWidth = 1.6;
      dctx.stroke();

      // Subtle dorsal scale keel ridge highlight
      dctx.strokeStyle = dorsalWeight > 0.35 ? 'rgba(246, 244, 238, 0.38)' : 'rgba(128, 92, 188, 0.28)';
      dctx.lineWidth = 1.0;
      dctx.beginPath();
      dctx.moveTo(cx, cy - rh * 0.38);
      dctx.lineTo(cx, cy + rh * 0.34);
      dctx.stroke();

      // Height map dome + recessed scale border for crisp Sobel normals!
      drawScalePath(hctx);
      const hg = hctx.createRadialGradient(cx, cy - rh * 0.1, 1, cx, cy + rh * 0.08, cw * 0.58);
      hg.addColorStop(0.0, '#f2f2f2');
      hg.addColorStop(0.7, '#a8a8a8');
      hg.addColorStop(1.0, '#2a2a2a');
      hctx.fillStyle = hg;
      hctx.fill();
      hctx.strokeStyle = '#181818';
      hctx.lineWidth = 1.8;
      hctx.stroke();

      // Slightly glossier obsidian flanks / satin ivory back
      drawScalePath(rctx);
      const rv = clampCol(115 + dorsalWeight * 55 + (rng() - 0.5) * 16);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fill();
    }
  }

  // Broad horizontal obsidian-violet ventral belly scutes at seam edges (x < 34 || x > S-34)
  for (let y = 0; y < S; y += 14) {
    for (const bx of [0, S - 36]) {
      dctx.fillStyle = '#201a2a';
      dctx.fillRect(bx, y, 36, 12);
      dctx.fillStyle = 'rgba(126, 94, 176, 0.24)';
      dctx.fillRect(bx, y + 1, 36, 2);
      hctx.fillStyle = '#c8c8c8';
      hctx.fillRect(bx, y + 1, 36, 10);
      hctx.fillStyle = '#1a1a1a';
      hctx.fillRect(bx, y + 11, 36, 3);
    }
  }

  return {
    map: toTexture(diffC, true, 1, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.8), false, 1, 2),
    roughnessMap: toTexture(roughC, false, 1, 2)
  };
}

/* --------------------------------------------------------------------------
   Arena #3 ("Neon Skyline Rooftop"), Fighter #3 ("The Nobody") & Boss #3 ("Vardar")
   -------------------------------------------------------------------------- */
function buildRooftopFloorTextures() {
  const S = 1024;
  const rng = createRng(931047);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Dark weathered charcoal concrete deck (#1A1F2B)
  dctx.fillStyle = '#1b212e';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#848484';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#c4c4c4'; // base concrete roughness ~0.76
  rctx.fillRect(0, 0, S, S);

  // Subtle concrete slab panel grid + expansion seams + rivets
  const step = 128;
  for (let y = 0; y < S; y += step) {
    for (let x = 0; x < S; x += step) {
      const shade = 25 + Math.floor(rng() * 14);
      dctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 14})`;
      dctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      dctx.strokeStyle = 'rgba(8, 10, 16, 0.86)';
      dctx.lineWidth = 3;
      dctx.strokeRect(x + 1, y + 1, step - 2, step - 2);

      hctx.strokeStyle = '#242424';
      hctx.lineWidth = 3.5;
      hctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
      // Corner anchor bolts
      dctx.fillStyle = '#364054';
      for (const [bx, by] of [[x + 10, y + 10], [x + step - 10, y + 10], [x + 10, y + step - 10], [x + step - 10, y + step - 10]]) {
        dctx.fillRect(bx - 2, by - 2, 4, 4);
        hctx.fillStyle = '#dadada';
        hctx.fillRect(bx - 2, by - 2, 4, 4);
      }
    }
  }

  // Bolted steel drainage grates at cardinal spokes
  const cx = S * 0.5, cy = S * 0.5;
  for (let g = 0; g < 8; g++) {
    const a = (g / 8) * Math.PI * 2;
    const gx = cx + Math.cos(a) * 330;
    const gy = cy + Math.sin(a) * 330;
    dctx.save();
    dctx.translate(gx, gy);
    dctx.rotate(a);
    dctx.fillStyle = '#121620';
    dctx.fillRect(-26, -42, 52, 84);
    dctx.strokeStyle = '#384359';
    dctx.lineWidth = 3;
    dctx.strokeRect(-26, -42, 52, 84);
    for (let sl = -34; sl <= 34; sl += 10) {
      dctx.fillStyle = '#07090d';
      dctx.fillRect(-18, sl - 2, 36, 4);
    }
    dctx.restore();
    hctx.save();
    hctx.translate(gx, gy);
    hctx.rotate(a);
    hctx.fillStyle = '#2e2e2e';
    hctx.fillRect(-24, -40, 48, 80);
    hctx.restore();
  }

  // Crisp painted white & cyan tactical rooftop helipad / duel deck markings!
  dctx.strokeStyle = 'rgba(210, 228, 245, 0.34)';
  dctx.lineWidth = 7;
  dctx.beginPath(); dctx.arc(cx, cy, 430, 0, Math.PI * 2); dctx.stroke();

  dctx.strokeStyle = 'rgba(43, 234, 255, 0.44)';
  dctx.lineWidth = 4;
  dctx.setLineDash([28, 18]);
  dctx.beginPath(); dctx.arc(cx, cy, 396, 0, Math.PI * 2); dctx.stroke();
  dctx.setLineDash([]);

  dctx.strokeStyle = 'rgba(210, 228, 245, 0.28)';
  dctx.lineWidth = 5;
  dctx.beginPath(); dctx.arc(cx, cy, 182, 0, Math.PI * 2); dctx.stroke();

  // Subtle center crosshair ticks + neon magenta/cyan subtle wash patches
  dctx.strokeStyle = 'rgba(43, 234, 255, 0.36)';
  dctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + Math.PI * 0.25;
    dctx.beginPath();
    dctx.moveTo(cx + Math.cos(a) * 195, cy + Math.sin(a) * 195);
    dctx.lineTo(cx + Math.cos(a) * 380, cy + Math.sin(a) * 380);
    dctx.stroke();
  }

  // Organic rain-slicked wet puddles (low roughness ~0.12 -> catches vivid neon city & blade reflections!)
  for (let p = 0; p < 34; p++) {
    const px = rng() * S, py = rng() * S;
    const rx = 42 + rng() * 96, ry = 30 + rng() * 78;
    const rot = rng() * Math.PI;
    const pg = rctx.createRadialGradient(px, py, 6, px, py, rx);
    pg.addColorStop(0.0, '#1e1e1e'); // ultra-glossy wet puddle (~0.12 roughness)
    pg.addColorStop(0.65, '#343434');
    pg.addColorStop(1.0, 'rgba(196,196,196,0)');
    rctx.save();
    rctx.translate(px, py); rctx.rotate(rot); rctx.scale(1, ry / rx);
    rctx.fillStyle = pg;
    rctx.beginPath(); rctx.arc(0, 0, rx, 0, Math.PI * 2); rctx.fill();
    rctx.restore();

    // Darken concrete slightly under wet puddles
    const dg = dctx.createRadialGradient(px, py, 6, px, py, rx);
    dg.addColorStop(0.0, 'rgba(10, 14, 24, 0.38)');
    dg.addColorStop(1.0, 'rgba(10, 14, 24, 0.0)');
    dctx.save();
    dctx.translate(px, py); dctx.rotate(rot); dctx.scale(1, ry / rx);
    dctx.fillStyle = dg;
    dctx.beginPath(); dctx.arc(0, 0, rx, 0, Math.PI * 2); dctx.fill();
    dctx.restore();
  }

  // Fine asphalt/concrete grit
  for (let i = 0; i < 4200; i++) {
    const x = rng() * S, y = rng() * S;
    dctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    dctx.fillRect(x, y, 2, 2);
  }

  return {
    map: toTexture(diffC, true),
    normalMap: toTexture(heightToNormalCanvas(downsampleCanvas(heightC, 512), 2.2), false),
    roughnessMap: toTexture(downsampleCanvas(roughC, 512), false)
  };
}

function buildCyberSkyscraperTexture(variant) {
  const W = 256, H = 512;
  const rng = createRng(70421 + variant * 1931);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Dark glass skyscraper shell
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0f1f');
  bg.addColorStop(0.55, '#12192e');
  bg.addColorStop(1, '#1a1a32');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Stacked glowing neon office window grids
  const cols = 8;
  const rows = 28;
  const cw = W / cols;
  const rh = H / rows;
  const winPalettes = [
    ['#36d4ff', '#6ae8ff', '#a8f0ff', '#ff4ca8'],
    ['#48b4ff', '#ff3488', '#ffd27a', '#64e6ff'],
    ['#32e8ff', '#ff2a54', '#b478ff', '#d8f4ff']
  ];
  const pal = winPalettes[variant % winPalettes.length];

  for (let r = 1; r < rows - 1; r++) {
    const floorLit = rng() > 0.28;
    for (let col = 0; col < cols; col++) {
      if (!floorLit || rng() < 0.36) continue;
      const colHex = pal[Math.floor(rng() * pal.length)];
      ctx.fillStyle = colHex;
      ctx.globalAlpha = 0.45 + rng() * 0.50;
      ctx.fillRect(col * cw + 4, r * rh + 4, cw - 8, rh - 8);
    }
  }
  ctx.globalAlpha = 1.0;

  // Vertical glowing neon kanji/katakana cyberpunk signage strip!
  const neonCols = ['#ff2e88', '#2beaff', '#ff2442'];
  const signCol = neonCols[variant % neonCols.length];
  const sx = variant === 1 ? 18 : W - 58;
  const sy = 44 + variant * 28;
  const sh = 260;
  ctx.fillStyle = 'rgba(8, 6, 16, 0.88)';
  ctx.fillRect(sx, sy, 40, sh);
  ctx.strokeStyle = signCol;
  ctx.lineWidth = 3;
  ctx.strokeRect(sx + 1, sy + 1, 38, sh - 2);

  // Stylized bold neon katakana/kanji bars inside vertical sign
  ctx.strokeStyle = '#ffffff';
  ctx.shadowColor = signCol;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3.2;
  for (let k = 0; k < 6; k++) {
    const gy = sy + 22 + k * 39;
    ctx.beginPath();
    if (k % 3 === 0) {
      ctx.moveTo(sx + 9, gy); ctx.lineTo(sx + 31, gy);
      ctx.moveTo(sx + 20, gy); ctx.lineTo(sx + 20, gy + 22);
      ctx.moveTo(sx + 11, gy + 12); ctx.lineTo(sx + 29, gy + 12);
    } else if (k % 3 === 1) {
      ctx.moveTo(sx + 10, gy); ctx.lineTo(sx + 30, gy);
      ctx.lineTo(sx + 14, gy + 22);
      ctx.moveTo(sx + 10, gy + 9); ctx.lineTo(sx + 28, gy + 9);
    } else {
      ctx.strokeRect(sx + 11, gy + 2, 18, 16);
      ctx.moveTo(sx + 20, gy - 2); ctx.lineTo(sx + 20, gy + 23);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Horizontal rooftop neon accent strip near top
  ctx.fillStyle = variant === 2 ? '#ff2442' : '#2beaff';
  ctx.fillRect(0, 12, W, 6);

  return toTexture(c, true, 1, 1);
}

function buildCyberPanoramaTexture() {
  const W = 2048, H = 512;
  const rng = createRng(808812);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Deep night zenith (#080B18) -> indigo smog (#1A234A) -> neon magenta-violet horizon (#40234E)!
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.00, '#080b18');
  sky.addColorStop(0.28, '#101730');
  sky.addColorStop(0.55, '#1a234a');
  sky.addColorStop(0.76, '#36214c');
  sky.addColorStop(0.90, '#2a1d42');
  sky.addColorStop(1.00, '#161c36');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Glowing neon city light-pollution domes along horizon (cyan & magenta blooms)
  for (let i = 0; i < 14; i++) {
    const gx = (i / 14) * W + rng() * 90;
    const gy = 345 + rng() * 50;
    const rad = 140 + rng() * 140;
    const isCyan = i % 2 === 0;
    const g = ctx.createRadialGradient(gx, gy, 10, gx, gy, rad);
    g.addColorStop(0, isCyan ? 'rgba(46, 212, 255, 0.28)' : 'rgba(255, 48, 136, 0.30)');
    g.addColorStop(1, 'rgba(22, 28, 54, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 180, W, H - 180);
  }

  // Distant layered misty mega-tower silhouettes across 360 deg skyline
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 58 : 42;
    const col = layer === 0 ? 'rgba(18, 22, 46, 0.80)' : 'rgba(12, 16, 34, 0.94)';
    for (let i = 0; i < count; i++) {
      const bx = rng() * W;
      const bw = 24 + rng() * 56;
      const bh = (layer === 0 ? 110 : 75) + rng() * (layer === 0 ? 165 : 130);
      const by = 430 - bh;
      for (const off of [-W, 0, W]) {
        ctx.fillStyle = col;
        ctx.fillRect(bx + off, by, bw, bh + 90);
        // Spire tip + red beacon
        if (rng() > 0.55) {
          ctx.fillRect(bx + off + bw * 0.45, by - 28, 3, 28);
          ctx.fillStyle = '#ff2846';
          ctx.fillRect(bx + off + bw * 0.45 - 1, by - 30, 5, 5);
        }
        // Tiny glowing distant window dots
        ctx.fillStyle = rng() > 0.45 ? 'rgba(66, 224, 255, 0.42)' : 'rgba(255, 68, 152, 0.42)';
        for (let wy = by + 10; wy < 410; wy += 12) {
          if (rng() > 0.55) ctx.fillRect(bx + off + 4, wy, bw - 8, 3);
        }
      }
    }
  }

  // Lower smog blend seamlessly matching FogExp2(0x161c36)
  const fogFade = ctx.createLinearGradient(0, 385, 0, H);
  fogFade.addColorStop(0.0, 'rgba(22, 28, 54, 0.0)');
  fogFade.addColorStop(0.65, 'rgba(22, 28, 54, 0.78)');
  fogFade.addColorStop(1.0, 'rgba(22, 28, 54, 1.0)');
  ctx.fillStyle = fogFade;
  ctx.fillRect(0, 385, W, H - 385);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  allTextures.push(tex);
  return tex;
}

function buildNobodyUndersuitPBR() {
  const S = 256;
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');

  // Matte black tactical carbon-weave undersuit (#14171D)
  dctx.fillStyle = '#14171d';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#707070';
  hctx.fillRect(0, 0, S, S);

  // Micro-hex / carbon-weave grid
  const step = 16;
  for (let y = 0; y < S; y += step) {
    const ox = ((y / step) % 2) * (step * 0.5);
    for (let x = -step; x < S + step; x += step) {
      dctx.strokeStyle = 'rgba(46, 56, 74, 0.42)';
      dctx.lineWidth = 1.4;
      dctx.strokeRect(x + ox + 2, y + 2, step - 4, step - 4);
      hctx.fillStyle = '#a8a8a8';
      hctx.fillRect(x + ox + 3, y + 3, step - 6, step - 6);
    }
  }
  return {
    map: toTexture(diffC, true, 3, 3),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.4), false, 3, 3)
  };
}

function buildNobodyGlyphTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const cx = S * 0.5, cy = S * 0.5;
  // Soft neon-red outer glow halo
  const g = ctx.createRadialGradient(cx, cy, 18, cx, cy, 118);
  g.addColorStop(0.0, 'rgba(255, 28, 54, 0.42)');
  g.addColorStop(0.6, 'rgba(255, 20, 48, 0.14)');
  g.addColorStop(1.0, 'rgba(255, 20, 48, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Razor-sharp neon-red Ø slashed-zero glyph!
  ctx.strokeStyle = '#ff2038';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 56, 74, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 72, cy + 78);
  ctx.lineTo(cx + 72, cy - 78);
  ctx.stroke();

  // Bright hot white-red inner core
  ctx.strokeStyle = '#ffd6dc';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 56, 74, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 70, cy + 76);
  ctx.lineTo(cx + 70, cy - 76);
  ctx.stroke();

  // Crisp horizontal digital glitch bars cutting through the glyph
  ctx.fillStyle = '#ff2038';
  ctx.fillRect(28, 92, 54, 5);
  ctx.fillRect(170, 154, 62, 6);
  ctx.fillStyle = '#ffe8ec';
  ctx.fillRect(160, 74, 34, 3);

  return toTexture(c, true, 1, 1, true);
}

function buildSentinelScalePBR() {
  const S = 256;
  const rng = createRng(554819);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Overlapping angular dark-titanium scale-armor (#1B2028 -> #404957, high-metallic low-roughness!)
  dctx.fillStyle = '#181d25';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#262626';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#484848'; // low roughness ~0.28 -> catches neon reflections vividly!
  rctx.fillRect(0, 0, S, S);

  const cols = 8;
  const rows = 10;
  const cw = S / cols;
  const rh = S / rows;

  for (let r = -1; r <= rows; r++) {
    const ox = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const cx = c * cw + ox + cw * 0.5;
      const cy = r * rh + rh * 0.5;
      const drawHexPlate = (ctx2) => {
        ctx2.beginPath();
        ctx2.moveTo(cx, cy - rh * 0.68);
        ctx2.lineTo(cx + cw * 0.48, cy - rh * 0.16);
        ctx2.lineTo(cx + cw * 0.36, cy + rh * 0.50);
        ctx2.lineTo(cx, cy + rh * 0.72);
        ctx2.lineTo(cx - cw * 0.36, cy + rh * 0.50);
        ctx2.lineTo(cx - cw * 0.48, cy - rh * 0.16);
        ctx2.closePath();
      };

      const v = Math.floor((rng() - 0.5) * 16);
      const pg = dctx.createLinearGradient(cx, cy - rh * 0.6, cx, cy + rh * 0.6);
      pg.addColorStop(0.0, `rgb(${64 + v}, ${73 + v}, ${87 + v})`);
      pg.addColorStop(0.55, `rgb(${40 + v}, ${46 + v}, ${58 + v})`);
      pg.addColorStop(1.0, `rgb(${24 + v}, ${29 + v}, ${38 + v})`);
      drawHexPlate(dctx);
      dctx.fillStyle = pg;
      dctx.fill();
      dctx.strokeStyle = '#0c0f15';
      dctx.lineWidth = 2.0;
      dctx.stroke();

      // Sharp metallic facet highlight edge
      dctx.strokeStyle = 'rgba(138, 162, 198, 0.38)';
      dctx.lineWidth = 1.0;
      dctx.beginPath();
      dctx.moveTo(cx - cw * 0.36, cy - rh * 0.16);
      dctx.lineTo(cx, cy - rh * 0.58);
      dctx.lineTo(cx + cw * 0.36, cy - rh * 0.16);
      dctx.stroke();

      // Crisp faceted height map
      drawHexPlate(hctx);
      const hg = hctx.createLinearGradient(cx, cy - rh * 0.6, cx, cy + rh * 0.6);
      hg.addColorStop(0.0, '#f2f2f2');
      hg.addColorStop(0.65, '#969696');
      hg.addColorStop(1.0, '#323232');
      hctx.fillStyle = hg;
      hctx.fill();
      hctx.strokeStyle = '#121212';
      hctx.lineWidth = 2.0;
      hctx.stroke();

      // Metallic sheen variation (roughness 0.24-0.34)
      drawHexPlate(rctx);
      const rv = clampCol(68 + (rng() - 0.5) * 20);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fill();
    }
  }

  return {
    map: toTexture(diffC, true, 2, 2),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.8), false, 2, 2),
    roughnessMap: toTexture(roughC, false, 2, 2)
  };
}

function buildHexShieldTexture() {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const cx = S * 0.5, cy = S * 0.5, R = 114;
  const hexPath = (x, y, rad) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI * 0.5;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Translucent shimmering crimson-magenta interior fill
  hexPath(cx, cy, R);
  const fg = ctx.createRadialGradient(cx, cy, 12, cx, cy, R);
  fg.addColorStop(0.0, 'rgba(255, 42, 86, 0.14)');
  fg.addColorStop(0.72, 'rgba(255, 24, 68, 0.28)');
  fg.addColorStop(1.0, 'rgba(255, 72, 128, 0.85)');
  ctx.fillStyle = fg;
  ctx.fill();

  // Inner hex honeycomb cells
  ctx.save();
  hexPath(cx, cy, R - 4);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 92, 142, 0.45)';
  ctx.lineWidth = 2.0;
  const cr = 26;
  for (let row = -4; row <= 4; row++) {
    for (let col = -4; col <= 4; col++) {
      const hx = cx + col * cr * 1.52;
      const hy = cy + row * cr * 1.74 + (Math.abs(col) % 2) * (cr * 0.87);
      hexPath(hx, hy, cr * 0.96);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Bright razor outer wireframe hex rim
  hexPath(cx, cy, R);
  ctx.strokeStyle = '#ff3868';
  ctx.lineWidth = 8;
  ctx.stroke();
  hexPath(cx, cy, R - 1);
  ctx.strokeStyle = '#ffe8ef';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  return toTexture(c, true, 1, 1, true);
}

function buildLaserChevronTexture() {
  const W = 256, H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  for (let i = 0; i < 3; i++) {
    const ox = 28 + i * 74;
    ctx.strokeStyle = '#ff2a44';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, 20);
    ctx.lineTo(ox + 44, 64);
    ctx.lineTo(ox, 108);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  return toTexture(c, true, 1, 1, true);
}

/* --------------------------------------------------------------------------
   Arena #4 ("The Sun's Realm"), Boss #4 ("The Sun King") & Fighter #4 ("The Crow")
   -------------------------------------------------------------------------- */
function buildSunRealmFloorTextures() {
  const S = 1024;
  const rng = createRng(941207);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  const cx = S * 0.5;
  const cy = S * 0.5;
  const R = S * 0.49;

  // Dark charcoal-obsidian weathered stone base (#2A2622 -> #3B342B) so BOTH white robes & black cloak pop!
  const bg = dctx.createRadialGradient(cx, cy, 24, cx, cy, R);
  bg.addColorStop(0.0, '#363029');
  bg.addColorStop(0.55, '#2e2924');
  bg.addColorStop(0.88, '#26221e');
  bg.addColorStop(1.0, '#1e1b18');
  dctx.fillStyle = bg;
  dctx.fillRect(0, 0, S, S);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#cfcfcf'; // matte stone ~0.81
  rctx.fillRect(0, 0, S, S);

  // Concentric radial flagstone masonry blocks
  const rings = [0.18, 0.34, 0.50, 0.66, 0.80, 0.92, 1.0];
  let prevFrac = 0.0;
  for (let ri = 0; ri < rings.length; ri++) {
    const r0 = prevFrac * R;
    const r1 = rings[ri] * R;
    const segs = Math.max(8, Math.round((ri + 1) * 8));
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2 + ri * 0.13;
      const a1 = ((s + 1) / segs) * Math.PI * 2 + ri * 0.13;
      const tone = (rng() - 0.5) * 20;
      const cr = clampCol(46 + tone);
      const cg = clampCol(41 + tone * 0.9);
      const cb = clampCol(35 + tone * 0.8);

      const drawSector = (ctx2) => {
        ctx2.beginPath();
        ctx2.arc(cx, cy, r1 - 2, a0, a1);
        ctx2.arc(cx, cy, Math.max(2, r0 + 2), a1, a0, true);
        ctx2.closePath();
      };
      drawSector(dctx);
      dctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      dctx.fill();
      dctx.strokeStyle = '#151210';
      dctx.lineWidth = 3.2;
      dctx.stroke();

      drawSector(hctx);
      const hv = clampCol(132 + tone * 1.4);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fill();
      hctx.strokeStyle = '#202020';
      hctx.lineWidth = 4.0;
      hctx.stroke();

      drawSector(rctx);
      const rv = clampCol(202 + (rng() - 0.5) * 32);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fill();
    }
    prevFrac = rings[ri];
  }

  // Subtle weathered stone pitting & warm sunlit patina specks
  for (let i = 0; i < 1800; i++) {
    const px = rng() * S, py = rng() * S;
    dctx.fillStyle = rng() > 0.55 ? 'rgba(148, 124, 86, 0.08)' : 'rgba(10, 9, 8, 0.14)';
    dctx.fillRect(px, py, 2 + rng() * 5, 2 + rng() * 4);
  }

  // Crisp Antique-Gold & Ivory Gothic Rose-Window + Trefoil Filigree Inlays!
  const drawGoldRing = (rad, width, col = '#c8a14a', hi = '#efe0b2') => {
    dctx.strokeStyle = '#181410';
    dctx.lineWidth = width + 5;
    dctx.beginPath(); dctx.arc(cx, cy, rad, 0, Math.PI * 2); dctx.stroke();

    dctx.strokeStyle = col;
    dctx.lineWidth = width;
    dctx.beginPath(); dctx.arc(cx, cy, rad, 0, Math.PI * 2); dctx.stroke();

    dctx.strokeStyle = hi;
    dctx.lineWidth = Math.max(1.5, width * 0.28);
    dctx.beginPath(); dctx.arc(cx, cy, rad, 0, Math.PI * 2); dctx.stroke();

    hctx.strokeStyle = '#e8e8e8';
    hctx.lineWidth = width;
    hctx.beginPath(); hctx.arc(cx, cy, rad, 0, Math.PI * 2); hctx.stroke();

    rctx.strokeStyle = '#5c5c5c'; // gleaming metallic gold inlay!
    rctx.lineWidth = width + 2;
    rctx.beginPath(); rctx.arc(cx, cy, rad, 0, Math.PI * 2); rctx.stroke();
  };

  drawGoldRing(R * 0.94, 8.5, '#c49b44', '#f0dfa8');
  drawGoldRing(R * 0.89, 3.5, '#a88438', '#e2cc92');
  drawGoldRing(R * 0.62, 6.5, '#c69e46', '#f2e2b2');
  drawGoldRing(R * 0.29, 6.0, '#c8a24a', '#f4e6b8');
  drawGoldRing(R * 0.11, 4.0, '#d0aa50', '#fff0c6');

  // 12 Radial Gothic Rose Spokes + Pointed Arch Trefoils
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    dctx.strokeStyle = '#b9923f';
    dctx.lineWidth = 4.2;
    dctx.beginPath();
    dctx.moveTo(cx + ca * R * 0.11, cy + sa * R * 0.11);
    dctx.lineTo(cx + ca * R * 0.94, cy + sa * R * 0.94);
    dctx.stroke();

    dctx.strokeStyle = '#ebd8a0';
    dctx.lineWidth = 1.4;
    dctx.stroke();

    hctx.strokeStyle = '#dcdcdc';
    hctx.lineWidth = 4.5;
    hctx.beginPath();
    hctx.moveTo(cx + ca * R * 0.11, cy + sa * R * 0.11);
    hctx.lineTo(cx + ca * R * 0.94, cy + sa * R * 0.94);
    hctx.stroke();

    rctx.strokeStyle = '#626262';
    rctx.lineWidth = 5;
    rctx.stroke();

    // Pointed Gothic Petal Arch between r = 0.29 and r = 0.62
    const aMid = ((i + 0.5) / 12) * Math.PI * 2;
    const aNext = ((i + 1) / 12) * Math.PI * 2;
    const tipX = cx + Math.cos(aMid) * R * 0.60;
    const tipY = cy + Math.sin(aMid) * R * 0.60;
    const b1X = cx + Math.cos(a) * R * 0.30;
    const b1Y = cy + Math.sin(a) * R * 0.30;
    const b2X = cx + Math.cos(aNext) * R * 0.30;
    const b2Y = cy + Math.sin(aNext) * R * 0.30;
    const ctrl1X = cx + Math.cos(a + 0.10) * R * 0.48;
    const ctrl1Y = cy + Math.sin(a + 0.10) * R * 0.48;
    const ctrl2X = cx + Math.cos(aNext - 0.10) * R * 0.48;
    const ctrl2Y = cy + Math.sin(aNext - 0.10) * R * 0.48;

    dctx.strokeStyle = '#c8a24a';
    dctx.lineWidth = 4.0;
    dctx.beginPath();
    dctx.moveTo(b1X, b1Y);
    dctx.quadraticCurveTo(ctrl1X, ctrl1Y, tipX, tipY);
    dctx.quadraticCurveTo(ctrl2X, ctrl2Y, b2X, b2Y);
    dctx.stroke();

    // Trefoil medallion dot in outer gothic frieze
    const tx = cx + Math.cos(aMid) * R * 0.915;
    const ty = cy + Math.sin(aMid) * R * 0.915;
    dctx.fillStyle = '#dec074';
    dctx.beginPath(); dctx.arc(tx, ty, 6.5, 0, Math.PI * 2); dctx.fill();
    rctx.fillStyle = '#565656';
    rctx.beginPath(); rctx.arc(tx, ty, 7.5, 0, Math.PI * 2); rctx.fill();
  }

  return {
    map: toTexture(diffC, true, 1, 1, true),
    normalMap: toTexture(heightToNormalCanvas(downsampleCanvas(heightC, 512), 2.5), false, 1, 1, true),
    roughnessMap: toTexture(downsampleCanvas(roughC, 512), false, 1, 1, true)
  };
}

function buildSunRealmPanoramaTexture() {
  const W = 2048, H = 512;
  const rng = createRng(947731);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  // Rich multi-grade bright yellow sky (strictly LDR so bloom never blows it out to flat white!):
  // cream-gold top -> radiant yellow -> luminous solar core horizon -> honey-gold -> amber-ochre -> burnt-gold abyss!
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.00, '#f8dc6c');
  sky.addColorStop(0.18, '#ffe04e');
  sky.addColorStop(0.38, '#fff2b0');
  sky.addColorStop(0.50, '#fff8d8');
  sky.addColorStop(0.62, '#f2b324');
  sky.addColorStop(0.78, '#a86214');
  sky.addColorStop(0.92, '#733e0e');
  sky.addColorStop(1.00, '#5a2f09');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Giant Divine Sun Halo & Radiating God-Rays behind The Sun King's spawn (-Z = u 0.50 = x 1024)!
  const sunX = W * 0.50;
  const sunY = H * 0.43;

  // Soft golden aura around solar center
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 440);
  sunGlow.addColorStop(0.00, 'rgba(255, 252, 232, 0.92)');
  sunGlow.addColorStop(0.22, 'rgba(255, 238, 152, 0.65)');
  sunGlow.addColorStop(0.55, 'rgba(248, 198, 62, 0.25)');
  sunGlow.addColorStop(1.00, 'rgba(242, 179, 36, 0.0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, W, H);

  // 18 Radiating Thin God-Ray Spokes
  ctx.save();
  ctx.translate(sunX, sunY);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const len = 340 + (i % 2) * 140;
    const w = i % 2 === 0 ? 18 : 9;
    ctx.save();
    ctx.rotate(a);
    const rg = ctx.createLinearGradient(0, 0, len, 0);
    rg.addColorStop(0.0, 'rgba(255, 250, 224, 0.36)');
    rg.addColorStop(0.55, 'rgba(255, 228, 118, 0.14)');
    rg.addColorStop(1.0, 'rgba(255, 214, 82, 0.0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(26, -w * 0.35);
    ctx.lineTo(len, -w);
    ctx.lineTo(len, w);
    ctx.lineTo(26, w * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Concentric Ornate Golden Sun-Halo Rings (Absolute Radiance divine crown aesthetic!)
  const drawHalo = (rad, lw, col) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(sunX, sunY, rad, 0, Math.PI * 2);
    ctx.stroke();
  };
  drawHalo(104, 5.5, 'rgba(255, 248, 216, 0.78)');
  drawHalo(118, 2.2, 'rgba(218, 152, 34, 0.52)');
  drawHalo(168, 7.5, 'rgba(255, 236, 148, 0.55)');
  drawHalo(184, 3.0, 'rgba(186, 114, 22, 0.45)');
  drawHalo(252, 4.0, 'rgba(255, 226, 116, 0.35)');
  // Delicate crown spikes around the mid halo ring
  ctx.strokeStyle = 'rgba(255, 246, 200, 0.62)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rIn = 118;
    const rOut = i % 2 === 0 ? 164 : 144;
    ctx.beginPath();
    ctx.moveTo(sunX + Math.cos(a) * rIn, sunY + Math.sin(a) * rIn);
    ctx.lineTo(sunX + Math.cos(a) * rOut, sunY + Math.sin(a) * rOut);
    ctx.stroke();
  }

  // Multi-Grade Layered Painterly Soft Cloud Strata across 360 deg (soft radial gradients, ZERO hard oval edges!)
  const cloudBands = [
    { yMin: 55,  yMax: 165, count: 42, rMin: 75, rMax: 165, core: 'rgba(255, 248, 206, 0.42)', mid: 'rgba(248, 208, 78, 0.22)' },
    { yMin: 165, yMax: 285, count: 48, rMin: 85, rMax: 195, core: 'rgba(255, 236, 148, 0.45)', mid: 'rgba(214, 142, 32, 0.28)' },
    { yMin: 270, yMax: 390, count: 54, rMin: 95, rMax: 210, core: 'rgba(222, 148, 34, 0.48)',  mid: 'rgba(146, 78, 14, 0.36)' },
    { yMin: 375, yMax: 500, count: 58, rMin: 105, rMax: 230, core: 'rgba(148, 82, 16, 0.56)',  mid: 'rgba(78, 38, 7, 0.58)' }
  ];
  for (const band of cloudBands) {
    for (let i = 0; i < band.count; i++) {
      const bx = rng() * W;
      const by = band.yMin + rng() * (band.yMax - band.yMin);
      const rx = band.rMin + rng() * (band.rMax - band.rMin);
      const ry = rx * (0.34 + rng() * 0.18);
      for (const off of [-W, 0, W]) {
        const px = bx + off;
        if (px + rx < 0 || px - rx > W) continue;
        ctx.save();
        ctx.translate(px, by);
        ctx.scale(1.0, ry / rx);
        const cg = ctx.createRadialGradient(0, -rx * 0.12, rx * 0.08, 0, 0, rx);
        cg.addColorStop(0.0, band.core);
        cg.addColorStop(0.55, band.mid);
        cg.addColorStop(1.0, 'rgba(242, 179, 36, 0.0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Distant atmospheric silhouetted golden-bronze Gothic spires emerging from the lower cloud banks
  ctx.fillStyle = 'rgba(116, 68, 16, 0.42)';
  for (let i = 0; i < 18; i++) {
    const sx = ((i + 0.5) / 18) * W + (rng() - 0.5) * 48;
    // Leave dead-center solar halo crystal clear
    if (Math.abs(sx - sunX) < 160) continue;
    const sw = 18 + rng() * 24;
    const sh = 65 + rng() * 95;
    const sy = 360 - sh * 0.4;
    ctx.beginPath();
    ctx.moveTo(sx - sw * 0.5, sy + sh);
    ctx.lineTo(sx - sw * 0.28, sy + sh * 0.28);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + sw * 0.28, sy + sh * 0.28);
    ctx.lineTo(sx + sw * 0.5, sy + sh);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  allTextures.push(tex);
  return tex;
}

function buildSunKingRobePBR() {
  const S = 256;
  const rng = createRng(951183);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // High-contrast Weathered Ivory Royal Linen (#E0D9C8 base, #A89C84 warm folds so robes stay crisp under sunlight!)
  dctx.fillStyle = '#e0d9c8';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e8e8e8'; // matte linen ~0.91
  rctx.fillRect(0, 0, S, S);

  // Sculpted vertical robe folds
  const folds = 6;
  for (let f = 0; f < folds; f++) {
    const fx = (f / folds) * S;
    const fw = S / folds;
    const fg = dctx.createLinearGradient(fx, 0, fx + fw, 0);
    fg.addColorStop(0.0, 'rgba(138, 126, 106, 0.52)');
    fg.addColorStop(0.48, 'rgba(232, 226, 212, 0.30)');
    fg.addColorStop(1.0, 'rgba(132, 120, 100, 0.56)');
    dctx.fillStyle = fg;
    dctx.fillRect(fx, 0, fw, S);

    const hfg = hctx.createLinearGradient(fx, 0, fx + fw, 0);
    hfg.addColorStop(0.0, '#444444');
    hfg.addColorStop(0.5, '#d4d4d4');
    hfg.addColorStop(1.0, '#3e3e3e');
    hctx.fillStyle = hfg;
    hctx.fillRect(fx, 0, fw, S);
  }

  // Fine linen cross-weave
  for (let y = 0; y < S; y += 4) {
    dctx.fillStyle = 'rgba(162, 152, 134, 0.12)';
    dctx.fillRect(0, y, S, 1.3);
  }
  for (let i = 0; i < 320; i++) {
    dctx.fillStyle = rng() > 0.5 ? 'rgba(142, 132, 114, 0.10)' : 'rgba(255, 252, 244, 0.08)';
    dctx.fillRect(rng() * S, rng() * S, 3, 2);
  }

  // Embossed Antique-Gold Geometric Brocade Border along lower hem!
  const hemY = S - 42;
  dctx.fillStyle = '#c59d40';
  dctx.fillRect(0, hemY, S, 6);
  dctx.fillRect(0, S - 10, S, 6);
  dctx.fillStyle = '#2d241b';
  dctx.fillRect(0, hemY + 6, S, 26);

  dctx.strokeStyle = '#dfba5c';
  dctx.lineWidth = 3.2;
  hctx.strokeStyle = '#f2f2f2';
  hctx.lineWidth = 4.0;
  rctx.fillStyle = '#585858';
  rctx.fillRect(0, hemY, S, 36);
  for (let x = 0; x < S; x += 32) {
    dctx.beginPath();
    dctx.moveTo(x, hemY + 19);
    dctx.lineTo(x + 16, hemY + 9);
    dctx.lineTo(x + 32, hemY + 19);
    dctx.lineTo(x + 16, hemY + 29);
    dctx.closePath();
    dctx.stroke();

    hctx.beginPath();
    hctx.moveTo(x, hemY + 19);
    hctx.lineTo(x + 16, hemY + 9);
    hctx.lineTo(x + 32, hemY + 19);
    hctx.lineTo(x + 16, hemY + 29);
    hctx.closePath();
    hctx.stroke();
  }

  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.3), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function buildCrowCloakPBR() {
  const S = 256;
  const rng = createRng(962211);
  const diffC = makeCanvas(S, S);
  const heightC = makeCanvas(S, S);
  const roughC = makeCanvas(S, S);
  const dctx = diffC.getContext('2d');
  const hctx = heightC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Obsidian-black weathered heavy hunter cloak (#111318 base, #20242C worn silver-charcoal trim)
  dctx.fillStyle = '#111318';
  dctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#7e7e7e';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e2e2e2';
  rctx.fillRect(0, 0, S, S);

  const folds = 7;
  for (let f = 0; f < folds; f++) {
    const fx = (f / folds) * S;
    const fw = S / folds;
    const fg = dctx.createLinearGradient(fx, 0, fx + fw, 0);
    fg.addColorStop(0.0, 'rgba(6, 7, 10, 0.35)');
    fg.addColorStop(0.45, 'rgba(42, 48, 60, 0.30)');
    fg.addColorStop(1.0, 'rgba(6, 7, 10, 0.35)');
    dctx.fillStyle = fg;
    dctx.fillRect(fx, 0, fw, S);

    const hfg = hctx.createLinearGradient(fx, 0, fx + fw, 0);
    hfg.addColorStop(0.0, '#363636');
    hfg.addColorStop(0.5, '#d6d6d6');
    hfg.addColorStop(1.0, '#363636');
    hctx.fillStyle = hfg;
    hctx.fillRect(fx, 0, fw, S);
  }

  // Worn subtle charcoal hem stitching
  dctx.fillStyle = '#242934';
  dctx.fillRect(0, S - 22, S, 5);
  dctx.fillStyle = '#1a1e26';
  dctx.fillRect(0, S - 14, S, 10);

  for (let i = 0; i < 480; i++) {
    dctx.fillStyle = rng() > 0.5 ? 'rgba(92, 104, 124, 0.08)' : 'rgba(0, 0, 0, 0.14)';
    dctx.fillRect(rng() * S, rng() * S, 3, 2);
  }

  return {
    map: toTexture(diffC, true, 1, 1),
    normalMap: toTexture(heightToNormalCanvas(heightC, 2.6), false, 1, 1),
    roughnessMap: toTexture(roughC, false, 1, 1)
  };
}

function buildCrowFeatherTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  ctx.save();
  ctx.translate(S * 0.5, S * 0.5);
  ctx.rotate(-0.18);

  // Sleek tapered raven/crow feather silhouette
  const grad = ctx.createLinearGradient(0, -52, 0, 52);
  grad.addColorStop(0.0, '#2a3242');
  grad.addColorStop(0.35, '#151922');
  grad.addColorStop(0.82, '#0d1016');
  grad.addColorStop(1.0, '#232833');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -54);
  ctx.bezierCurveTo(18, -36, 22, 12, 5, 42);
  ctx.lineTo(0, 54);
  ctx.lineTo(-4, 42);
  ctx.bezierCurveTo(-20, 14, -17, -34, 0, -54);
  ctx.closePath();
  ctx.fill();

  // Subtle metallic slate-blue barb sheen + central pale rachis quill
  ctx.strokeStyle = 'rgba(130, 148, 178, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(0, 56);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(98, 114, 142, 0.28)';
  ctx.lineWidth = 1.2;
  for (let y = -34; y <= 28; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(13, y - 7);
    ctx.moveTo(0, y); ctx.lineTo(-12, y - 7);
    ctx.stroke();
  }
  ctx.restore();
  return toTexture(c, true, 1, 1, true);
}

function buildSunMoteTexture() {
  const S = 64;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const h = S * 0.5;
  const g = ctx.createRadialGradient(h, h, 1, h, h, h - 2);
  g.addColorStop(0.0, 'rgba(255, 250, 214, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 214, 102, 0.72)');
  g.addColorStop(0.72, 'rgba(232, 148, 34, 0.22)');
  g.addColorStop(1.0, 'rgba(232, 148, 34, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return toTexture(c, true, 1, 1, true);
}

let cached = null;

export function getTextures() {
  if (cached) return cached;
  cached = {
    courtyard: buildCourtyardTextures(),
    panorama: buildPanoramaTexture(),
    singleLeaf: buildSingleMapleLeafTexture(),
    mapleCluster: buildMapleClusterTexture(),
    shinobiHatOuter: buildPalmHatPBR(false),
    shinobiHatInner: buildPalmHatPBR(true),
    shinobiCotton: buildShinobiCottonPBR(),
    shinobiWrap: buildShinobiWrapPBR(),
    shinobiGunmetal: buildShinobiGunmetalPBR(),
    kurodaArmor: buildLamellarIronPBR(),
    kurodaGold: buildHammeredGoldPBR(),
    whiteSnakeLinen: buildWhiteSnakeLinenPBR(),
    whiteSnakeMask: buildWhiteSnakeMaskPBR(),
    whiteSnakeTrim: buildWhiteSnakeTrimPBR(),
    serpentScale: buildSerpentScalePBR(),
    rooftopFloor: buildRooftopFloorTextures(),
    cyberTower0: buildCyberSkyscraperTexture(0),
    cyberTower1: buildCyberSkyscraperTexture(1),
    cyberTower2: buildCyberSkyscraperTexture(2),
    cyberPanorama: buildCyberPanoramaTexture(),
    nobodyUndersuit: buildNobodyUndersuitPBR(),
    nobodyGlyph: buildNobodyGlyphTexture(),
    sentinelScale: buildSentinelScalePBR(),
    hexShield: buildHexShieldTexture(),
    laserChevron: buildLaserChevronTexture(),
    sunRealmFloor: buildSunRealmFloorTextures(),
    sunRealmPanorama: buildSunRealmPanoramaTexture(),
    sunKingRobe: buildSunKingRobePBR(),
    crowCloak: buildCrowCloakPBR(),
    crowFeather: buildCrowFeatherTexture(),
    sunMote: buildSunMoteTexture(),
    vanguardPlate: buildVanguardPlatePBR(),
    vanguardCloak: buildVanguardCloakPBR(),
    vanguardBlade: buildVanguardBladePBR(),
    sanctuaryFloor: buildSanctuaryFloorTextures(),
    sanctuaryPanorama: buildSanctuaryPanoramaTexture(),
    cathedralAshlar: buildCathedralAshlarPBR(),
    roseWindow: buildRoseWindowTexture(),
    coniferTier: buildConiferTierTexture(),
    darkOakCanopy: buildDarkOakCanopyTexture(),
    ashFlake: buildAshFlakeTexture(),
    riftWall: buildRiftWallTexture(),
    bark: buildGrainPBR('#332728', '#1d1516', 2),
    templeWood: buildGrainPBR('#483732', '#2b201d', 2),
    stoneProp: buildClothPBR('#686e75', '#464b52', 14),
    smoke: buildSmokeSpriteTexture(),
    slashRibbon: buildSlashRibbonTexture(),
    starGlint: buildStarGlintTexture(),
    softGlow: buildSoftGlowTexture(),
    fogRing: buildFogRingTexture(),
    crackDecal: buildCrackDecalTexture(false),
    scorchCrack: buildCrackDecalTexture(true),
    fissureScorch: buildFissureScorchTexture(),
    sunShaft: buildSunShaftTexture(),
    aoeSigil: buildAoeSigilTexture(),
    lotusSeal: buildLotusSealTexture(),
    eclipseWeb: buildEclipseWebTexture(),
    dropShadow: buildDropShadowTexture()
  };
  return cached;
}
