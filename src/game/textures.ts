import * as THREE from 'three';
import { type TirriSkin } from './constants';
import { createPbrSurfaceMaps, type PbrSurfaceMaps } from './pbrMaps';
import { SeededRng } from './rng';

export interface ProceduralTextureBundle {
  toonGradient: THREE.DataTexture;
  asphalt: THREE.CanvasTexture;
  shoulder: THREE.CanvasTexture;
  speedBreaker: THREE.CanvasTexture;
  puddle: THREE.CanvasTexture;
  finishBanner: THREE.CanvasTexture;
  rearFlaps: Map<string, THREE.CanvasTexture>;
  shopShutters: THREE.CanvasTexture[];
  plasterWalls: THREE.CanvasTexture[];
  pwdGantries: THREE.CanvasTexture[];
  cpColonnade: THREE.CanvasTexture;
  chaiTapriSign: THREE.CanvasTexture;
  jerseyBarrier: THREE.CanvasTexture;
  metroPillars: THREE.CanvasTexture[];
  galiSign: THREE.CanvasTexture;
  dvdFaceplate: THREE.CanvasTexture;
  speakerJali: THREE.CanvasTexture;
  pbr: PbrSurfaceMaps;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to initialize 2D canvas context');
  return [canvas, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeat = false,
  aniso = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = aniso;
  return tex;
}

function createToonGradientMap(): THREE.DataTexture {
  const data = new Uint8Array([
    118, 118, 118, 255,
    190, 190, 190, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rng = new SeededRng(4201);

  ctx.fillStyle = '#3d3b39';
  ctx.fillRect(0, 0, 512, 512);

  const leftDust = ctx.createLinearGradient(0, 0, 58, 0);
  leftDust.addColorStop(0, 'rgba(158, 134, 104, 0.72)');
  leftDust.addColorStop(1, 'rgba(158, 134, 104, 0)');
  ctx.fillStyle = leftDust;
  ctx.fillRect(0, 0, 58, 512);

  const rightDust = ctx.createLinearGradient(512, 0, 454, 0);
  rightDust.addColorStop(0, 'rgba(158, 134, 104, 0.72)');
  rightDust.addColorStop(1, 'rgba(158, 134, 104, 0)');
  ctx.fillStyle = rightDust;
  ctx.fillRect(454, 0, 58, 512);

  ctx.fillStyle = 'rgba(26, 24, 22, 0.22)';
  for (const gx of [128, 200, 312, 384]) {
    ctx.fillRect(gx - 18, 0, 36, 512);
  }

  ctx.fillStyle = '#292725';
  for (let i = 0; i < 6; i++) {
    ctx.globalAlpha = rng.range(0.45, 0.78);
    ctx.fillRect(rng.range(70, 400), rng.range(20, 440), rng.range(38, 92), rng.range(28, 76));
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = rng.next() > 0.5 ? '#524f4b' : '#2b2927';
    ctx.fillRect(rng.range(0, 512), rng.range(0, 512), 2, 2);
  }

  ctx.strokeStyle = '#201e1c';
  ctx.lineWidth = 2;
  for (let c = 0; c < 7; c++) {
    let cx = rng.range(60, 452);
    let cy = rng.range(0, 512);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += rng.range(-26, 26);
      cy += rng.range(10, 32);
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  ctx.fillStyle = '#d9cdb8';
  ctx.globalAlpha = 0.78;
  ctx.fillRect(36, 0, 10, 512);
  ctx.fillRect(466, 0, 10, 512);

  ctx.fillStyle = '#e3c76b';
  ctx.fillRect(249, 28, 14, 152);
  ctx.fillRect(249, 284, 14, 152);
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#3d3b39';
  for (let i = 0; i < 45; i++) {
    ctx.fillRect(247 + rng.range(0, 16), rng.range(0, 512), rng.range(3, 9), rng.range(4, 14));
  }

  return finalizeTex(canvas, true, 8);
}

function createShoulderTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rng = new SeededRng(7711);

  ctx.fillStyle = '#9e8668';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 2400; i++) {
    const r = rng.next();
    ctx.fillStyle = r < 0.45 ? '#877054' : r < 0.88 ? '#b39a79' : '#b85c42';
    ctx.fillRect(rng.range(0, 512), rng.range(0, 512), rng.range(2, 5), rng.range(2, 5));
  }

  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#e8dfd1' : '#262321';
    ctx.fillRect(0, y, 26, 64);
  }

  return finalizeTex(canvas, true, 4);
}

function createSpeedBreakerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#2c2a28';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#e8b92a';
  for (let x = 0; x < 512; x += 64) {
    ctx.fillRect(x, 0, 34, 128);
  }
  ctx.fillStyle = 'rgba(42, 39, 37, 0.35)';
  ctx.fillRect(90, 0, 52, 128);
  ctx.fillRect(340, 0, 60, 128);

  const tex = finalizeTex(canvas, false, 4);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createPuddleTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  ctx.save();
  ctx.translate(256, 256);
  ctx.beginPath();
  ctx.moveTo(-185, -35);
  ctx.bezierCurveTo(-195, -140, -60, -195, 50, -170);
  ctx.bezierCurveTo(175, -150, 215, -45, 180, 60);
  ctx.bezierCurveTo(150, 165, 25, 200, -90, 165);
  ctx.bezierCurveTo(-180, 135, -205, 55, -185, -35);
  ctx.closePath();

  ctx.fillStyle = '#5c4b36';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#33291e';
  ctx.stroke();

  ctx.scale(0.8, 0.8);
  const grad = ctx.createLinearGradient(-140, -140, 140, 140);
  grad.addColorStop(0, '#c8a77e');
  grad.addColorStop(0.5, '#6e5c45');
  grad.addColorStop(1, '#8ba0aa');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.fillStyle = 'rgba(247, 232, 200, 0.55)';
  ctx.fillRect(-75, -55, 95, 16);
  ctx.fillRect(-20, -15, 65, 12);
  ctx.restore();

  return finalizeTex(canvas, false, 4);
}

function createFinishBannerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.fillStyle = '#ff8c1a';
  ctx.fillRect(0, 0, 1024, 26);
  ctx.fillRect(0, 230, 1024, 26);

  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1014, 246);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#1d1916' : '#f4c430';
      ctx.fillRect(16 + col * 36, 36 + row * 46, 36, 46);
      ctx.fillRect(1008 - (col + 1) * 36, 36 + row * 46, 36, 46);
    }
  }

  ctx.fillStyle = '#d63031';
  ctx.font = '700 104px Teko, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH — CHAI STOP', 512, 134);

  return finalizeTex(canvas, false, 4);
}

function paintRearFlapCanvas(ctx: CanvasRenderingContext2D, skin: TirriSkin): void {
  const W = 1024;
  const H = 512;

  // Heavy outer charcoal frame
  ctx.fillStyle = '#181512';
  ctx.fillRect(0, 0, W, H);

  // Rich skin-colored border rim
  ctx.fillStyle = skin.bodyHex;
  ctx.fillRect(18, 18, W - 36, H - 36);

  // Bright Delhi truck-art yellow inner border
  ctx.strokeStyle = skin.tarpHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(34, 34, W - 68, H - 68);

  // High-contrast dark backdrop behind the lettering so it reads razor-sharp from 10m away!
  ctx.fillStyle = 'rgba(20, 17, 14, 0.72)';
  ctx.fillRect(48, 48, W - 96, H - 96);

  // Decorative marigold corner dots
  ctx.fillStyle = '#ff8c1a';
  for (const [cx, cy] of [
    [76, 76],
    [W - 76, 76],
    [76, H - 76],
    [W - 76, H - 76],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Huge bold 2-line phrase ONLY — auto-fitted to 880px max width so zero clipping or squishing!
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const maxTextW = W - 140;

  // Line 1 (bright warm cream)
  ctx.font = '700 132px Teko, Impact, "Arial Black", sans-serif';
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#120f0d';
  ctx.strokeText(skin.rearLine1, W / 2, 182, maxTextW);
  ctx.fillStyle = '#fff9e6';
  ctx.fillText(skin.rearLine1, W / 2, 182, maxTextW);

  // Line 2 (bold high-visibility Delhi yellow)
  ctx.font = '700 132px Teko, Impact, "Arial Black", sans-serif';
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#120f0d';
  ctx.strokeText(skin.rearLine2, W / 2, 344, maxTextW);
  ctx.fillStyle = '#f4c430';
  ctx.fillText(skin.rearLine2, W / 2, 344, maxTextW);
}

function createRearFlapTexture(skin: TirriSkin): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  paintRearFlapCanvas(ctx, skin);
  const tex = finalizeTex(canvas, false, 8);

  // Re-paint cleanly once Google Fonts (Teko) finishes loading so it never stays on fallback font
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      paintRearFlapCanvas(ctx, skin);
      tex.needsUpdate = true;
    }).catch(() => {});
  }

  return tex;
}

/** 512x512 Delhi corrugated rolling iron shutters with hand-painted shop signage. */
function createShopShutterTextures(): THREE.CanvasTexture[] {
  const shops = [
    { title: 'SHARMA TEA STALL', sub: 'SPECIAL KULHAD CHAI • SAMOSA', boardBg: '#f4c430', boardFg: '#c92a2a', shutter: '#5e7688' },
    { title: 'GUPTA TYRES & PUNCTURE', sub: 'TUBELESS • AIR • BATTERY CHARGE', boardBg: '#1f5fa8', boardFg: '#f7f3ea', shutter: '#6e7377' },
    { title: 'VERMA ELECTRONICS', sub: '6283-IC DECK • SPEAKERS • REPAIR', boardBg: '#c9382b', boardFg: '#f4c430', shutter: '#766b5f' },
    { title: 'RAJU WELDING WORKS', sub: 'BULLBAR • GATE • JUGAAD SPECIAL', boardBg: '#f7f3ea', boardFg: '#1d1916', shutter: '#586770' },
    { title: 'COACHING CLASSES', sub: '100% RESULT • SSC / JEE / BOARD', boardBg: '#197a4b', boardFg: '#f4c430', shutter: '#6d776b' },
  ];

  return shops.map((shop, idx) => {
    const [canvas, ctx] = makeCanvas(512, 512);
    const rng = new SeededRng(9100 + idx * 71);

    // Upper concrete fascia + painted signboard
    ctx.fillStyle = '#d9ccb8';
    ctx.fillRect(0, 0, 512, 165);
    ctx.fillStyle = shop.boardBg;
    ctx.fillRect(16, 16, 480, 128);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 8;
    ctx.strokeRect(16, 16, 480, 128);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = shop.boardFg;
    ctx.font = '700 52px Teko, sans-serif';
    ctx.fillText(shop.title, 256, 68);
    ctx.font = '700 20px JetBrains Mono, monospace';
    ctx.fillText(shop.sub, 256, 116);

    // Side concrete pillars
    ctx.fillStyle = '#c4b49a';
    ctx.fillRect(0, 165, 36, 347);
    ctx.fillRect(476, 165, 36, 347);

    // Corrugated rolling iron shutter ribs
    ctx.fillStyle = shop.shutter;
    ctx.fillRect(36, 165, 440, 347);
    for (let y = 170; y < 512; y += 16) {
      ctx.fillStyle = 'rgba(29, 25, 22, 0.32)';
      ctx.fillRect(36, y, 440, 5);
      ctx.fillStyle = 'rgba(247, 243, 234, 0.14)';
      ctx.fillRect(36, y + 5, 440, 3);
    }

    // Rust patches along lower shutter edge
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rng.next() > 0.4 ? 'rgba(138, 69, 36, 0.55)' : 'rgba(92, 48, 28, 0.45)';
      ctx.fillRect(rng.range(42, 420), rng.range(380, 495), rng.range(18, 64), rng.range(10, 34));
    }

    // Stenciled phone number / sticker on shutter
    ctx.fillStyle = '#f7f3ea';
    ctx.globalAlpha = 0.72;
    ctx.font = '700 26px JetBrains Mono, monospace';
    ctx.fillText('M: 98110-XXXXX', 256, 330);
    ctx.globalAlpha = 1;

    // Slight reddish paan-stain splash near lower pillar corner
    ctx.fillStyle = 'rgba(132, 34, 28, 0.46)';
    ctx.beginPath();
    ctx.arc(24, 486, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(488, 490, 14, 0, Math.PI * 2);
    ctx.fill();

    return finalizeTex(canvas, false, 4);
  });
}

/** 512x512 Delhi plastered upper-story facades with peeling paint, damp edges, paan stains & torn posters. */
function createPlasterWallTextures(): THREE.CanvasTexture[] {
  const baseColors = ['#e6dbc7', '#c97b5d', '#8ea89c', '#d8b790'];
  const posterTexts = ['TUITION', 'TO-LET', 'LOAN 24HR', 'MATA JAGRAN'];

  return baseColors.map((base, idx) => {
    const [canvas, ctx] = makeCanvas(512, 512);
    const rng = new SeededRng(6200 + idx * 97);

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);

    // Damp lower wall grime gradient
    const damp = ctx.createLinearGradient(0, 350, 0, 512);
    damp.addColorStop(0, 'rgba(66, 56, 44, 0)');
    damp.addColorStop(1, 'rgba(58, 49, 39, 0.58)');
    ctx.fillStyle = damp;
    ctx.fillRect(0, 350, 512, 162);

    // Peeling plaster patches revealing weathered grey mortar
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = 'rgba(116, 108, 98, 0.48)';
      ctx.fillRect(rng.range(18, 420), rng.range(30, 440), rng.range(24, 72), rng.range(16, 54));
    }

    // Two painted wooden shuttered windows with iron grille lines
    for (const wx of [76, 306]) {
      ctx.fillStyle = '#3c3129';
      ctx.fillRect(wx, 92, 130, 168);
      ctx.strokeStyle = '#1d1916';
      ctx.lineWidth = 6;
      ctx.strokeRect(wx, 92, 130, 168);

      // Painted wood shutters
      ctx.fillStyle = idx % 2 === 0 ? '#2f6a7d' : '#7b4933';
      ctx.fillRect(wx + 8, 100, 52, 152);
      ctx.fillRect(wx + 70, 100, 52, 152);

      // Chhajja sunshade ledge
      ctx.fillStyle = '#7c756c';
      ctx.fillRect(wx - 12, 76, 154, 18);
      ctx.strokeRect(wx - 12, 76, 154, 18);
    }

    // Torn pasted street poster
    const px = rng.range(60, 290);
    const py = 330;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rng.range(-0.08, 0.08));
    ctx.fillStyle = idx % 2 === 0 ? '#f4c430' : '#f7f3ea';
    ctx.fillRect(0, 0, 148, 92);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, 148, 92);
    ctx.fillStyle = '#d63031';
    ctx.font = '700 32px Teko, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(posterTexts[idx], 74, 48);
    ctx.fillStyle = '#1d1916';
    ctx.font = '700 15px JetBrains Mono, monospace';
    ctx.fillText('CALL NOW', 74, 76);
    ctx.restore();

    // Subtle reddish paan splash near bottom right corner
    ctx.fillStyle = 'rgba(130, 32, 26, 0.42)';
    ctx.beginPath();
    ctx.arc(472, 482, 22, 0, Math.PI * 2);
    ctx.fill();

    return finalizeTex(canvas, false, 4);
  });
}

/** Overhead PWD-style dark green directional highway gantries. */
function createPwdGantryTextures(): THREE.CanvasTexture[] {
  const signs = [
    { top: 'METRO CORRIDOR  |  KASHMERE GATE 1.2 KM', bottom: 'KEEP LEFT FOR CHAI   •   CAUTION: WATERLOGGING' },
    { top: 'ITO / CP  -->  YAMUNA FLYOVER', bottom: 'SLOW DOWN ON SPEED BREAKER   •   NO WRONG SIDE' },
    { top: 'OLD DELHI RLY STN  <--  |  CONNAUGHT PLACE', bottom: 'OUTER CIRCLE FINAL SPRINT  •  FINISH AHEAD' },
  ];

  return signs.map((s) => {
    const [canvas, ctx] = makeCanvas(1024, 256);
    ctx.fillStyle = '#1a5c38';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#f7f3ea';
    ctx.lineWidth = 14;
    ctx.strokeRect(14, 14, 996, 228);

    ctx.fillStyle = '#f7f3ea';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 72px Teko, sans-serif';
    ctx.fillText(s.top, 512, 102);

    ctx.fillStyle = '#f4c430';
    ctx.font = '700 30px JetBrains Mono, monospace';
    ctx.fillText(s.bottom, 512, 184);

    return finalizeTex(canvas, false, 4);
  });
}

/** Connaught Place iconic Georgian cream-white colonnaded arch facade. */
function createCpColonnadeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#f2eadc';
  ctx.fillRect(0, 0, 512, 512);

  // Roof parapet & cornice molding
  ctx.fillStyle = '#ded3be';
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = '#1d1916';
  ctx.fillRect(0, 52, 512, 6);

  // Upper floor Georgian windows
  for (const wx of [56, 212, 368]) {
    ctx.fillStyle = '#32424d';
    ctx.fillRect(wx, 88, 88, 128);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 5;
    ctx.strokeRect(wx, 88, 88, 128);
    // White muntin bars
    ctx.fillStyle = '#f2eadc';
    ctx.fillRect(wx + 42, 88, 4, 128);
    ctx.fillRect(wx, 150, 88, 4);
  }

  // Black-and-white uniform CP shop fascia band
  ctx.fillStyle = '#1d1916';
  ctx.fillRect(0, 236, 512, 46);
  ctx.fillStyle = '#f7f3ea';
  ctx.font = '700 32px Teko, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CONNAUGHT PLACE  •  BLOCK B  •  NEW DELHI', 256, 260);

  // Ground-floor colonnade pillars & deep warm shaded arches
  ctx.fillStyle = '#2d2823';
  for (const ax of [34, 194, 354]) {
    ctx.beginPath();
    ctx.moveTo(ax, 512);
    ctx.lineTo(ax, 344);
    ctx.arc(ax + 62, 344, 62, Math.PI, 0, false);
    ctx.lineTo(ax + 124, 512);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1d1916';
    ctx.stroke();
  }

  return finalizeTex(canvas, false, 4);
}

function createChaiTapriSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#f4c430';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 500, 148);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c92a2a';
  ctx.font = '700 62px Teko, sans-serif';
  ctx.fillText('SHARMA CHAI TAPRI', 256, 62);
  ctx.fillStyle = '#1d1916';
  ctx.font = '700 24px JetBrains Mono, monospace';
  ctx.fillText('GARAM KULHAD • BUN MASKA', 256, 120);

  return finalizeTex(canvas, false, 4);
}

function createJerseyBarrierTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#f26419';
  for (let x = -64; x < 320; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 34, 0);
    ctx.lineTo(x + 12, 128);
    ctx.lineTo(x - 22, 128);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);

  return finalizeTex(canvas, false, 4);
}

function createMetroPillarTextures(): THREE.CanvasTexture[] {
  const nums = ['P-104', 'P-105', 'P-106', 'P-107'];
  return nums.map((code, idx) => {
    const [canvas, ctx] = makeCanvas(256, 512);
    const rng = new SeededRng(3300 + idx * 31);
    ctx.fillStyle = '#8d8a84';
    ctx.fillRect(0, 0, 256, 512);

    // Weathered concrete streaks
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = rng.next() > 0.5 ? '#7c7872' : '#9c9891';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 512), 4, rng.range(6, 22));
    }

    // Yellow & black reflective safety chevron band
    ctx.fillStyle = '#f4c430';
    ctx.fillRect(0, 340, 256, 68);
    ctx.fillStyle = '#1d1916';
    for (let x = 0; x < 256; x += 48) {
      ctx.fillRect(x, 340, 22, 68);
    }

    // Stenciled DMRC pillar number plate
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(42, 236, 172, 66);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 236, 172, 66);

    ctx.fillStyle = '#1d1916';
    ctx.font = '700 44px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, 128, 271);

    return finalizeTex(canvas, false, 4);
  });
}

function createGaliSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#1f5fa8';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f4c430';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#f7f3ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 66px Teko, sans-serif';
  ctx.fillText('<-- GALI SHORTCUT', 256, 64);
  ctx.fillStyle = '#f4c430';
  ctx.font = '700 22px JetBrains Mono, monospace';
  ctx.fillText('TIGHT FIT • FREE KULHAD CHAI', 256, 122);
  return finalizeTex(canvas, false, 4);
}

/** Authentic Delhi 6283-IC 12V DVD/USB/FM tirri head unit faceplate. */
function createDvdFaceplateTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 96);
  ctx.fillStyle = '#1a1816';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#d99116';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 88);

  // Amber-red 7-segment style LED readout
  ctx.fillStyle = '#2c100a';
  ctx.fillRect(16, 18, 120, 42);
  ctx.fillStyle = '#ff9922';
  ctx.font = '700 26px JetBrains Mono, monospace';
  ctx.fillText('DVD 01', 26, 48);

  // USB slot + silver rotary volume knob
  ctx.fillStyle = '#52504c';
  ctx.fillRect(148, 26, 26, 14);
  ctx.fillStyle = '#e6dccb';
  ctx.beginPath();
  ctx.arc(214, 48, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d1916';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#f4c430';
  ctx.font = '700 14px JetBrains Mono, monospace';
  ctx.fillText('6283-IC SUPER BASS', 18, 78);

  return finalizeTex(canvas, false, 4);
}

/** Black-and-gold square Delhi e-rickshaw speaker jali grille. */
function createSpeakerJaliTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1c1917';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#d99116';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);

  // Concentric speaker woofer cone
  ctx.fillStyle = '#2d2926';
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f4c430';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#d99116';
  ctx.beginPath();
  ctx.arc(128, 128, 28, 0, Math.PI * 2);
  ctx.fill();

  // Cross fibre jali mesh bars
  ctx.strokeStyle = 'rgba(29, 25, 22, 0.72)';
  ctx.lineWidth = 5;
  for (let i = 24; i < 236; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 18);
    ctx.lineTo(i, 238);
    ctx.stroke();
  }

  return finalizeTex(canvas, false, 4);
}

export function createProceduralTextures(skins: readonly TirriSkin[]): ProceduralTextureBundle {
  const toonGradient = createToonGradientMap();
  const asphalt = createAsphaltTexture();
  const shoulder = createShoulderTexture();
  const speedBreaker = createSpeedBreakerTexture();
  const puddle = createPuddleTexture();
  const finishBanner = createFinishBannerTexture();
  const rearFlaps = new Map<string, THREE.CanvasTexture>();
  for (const skin of skins) {
    rearFlaps.set(skin.id, createRearFlapTexture(skin));
  }
  const shopShutters = createShopShutterTextures();
  const plasterWalls = createPlasterWallTextures();
  const pwdGantries = createPwdGantryTextures();
  const cpColonnade = createCpColonnadeTexture();
  const chaiTapriSign = createChaiTapriSignTexture();
  const jerseyBarrier = createJerseyBarrierTexture();
  const metroPillars = createMetroPillarTextures();
  const galiSign = createGaliSignTexture();
  const dvdFaceplate = createDvdFaceplateTexture();
  const speakerJali = createSpeakerJaliTexture();
  const pbr = createPbrSurfaceMaps();

  return {
    toonGradient,
    asphalt,
    shoulder,
    speedBreaker,
    puddle,
    finishBanner,
    rearFlaps,
    shopShutters,
    plasterWalls,
    pwdGantries,
    cpColonnade,
    chaiTapriSign,
    jerseyBarrier,
    metroPillars,
    galiSign,
    dvdFaceplate,
    speakerJali,
    pbr,
    dispose() {
      toonGradient.dispose();
      asphalt.dispose();
      shoulder.dispose();
      speedBreaker.dispose();
      puddle.dispose();
      finishBanner.dispose();
      rearFlaps.forEach((t) => t.dispose());
      shopShutters.forEach((t) => t.dispose());
      plasterWalls.forEach((t) => t.dispose());
      pwdGantries.forEach((t) => t.dispose());
      cpColonnade.dispose();
      chaiTapriSign.dispose();
      jerseyBarrier.dispose();
      metroPillars.forEach((t) => t.dispose());
      galiSign.dispose();
      dvdFaceplate.dispose();
      speakerJali.dispose();
      pbr.dispose();
    },
  };
}

/**
 * AAA PBR upgrade: replaces legacy cel-shaded black inverted-hull outlines with
 * clean hardware shadow casting & receiving (also cuts scene draw calls nearly in half!).
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  _scalePadding = 0.045,
  _color?: number
): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
