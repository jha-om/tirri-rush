import * as THREE from 'three';
import { SeededRng } from './rng';

export interface PbrSurfaceMaps {
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  puddleNormal: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  plasterRoughness: THREE.CanvasTexture;
  shutterNormal: THREE.CanvasTexture;
  shutterRoughness: THREE.CanvasTexture;
  paintNormal: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export interface DelhiHdriResult {
  envMap: THREE.Texture;
  sunDirection: THREE.Vector3;
  dispose: () => void;
}

/** Smooth value-noise helper for crisp procedural heightfields without external assets. */
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % freq) + freq) % freq;
  const iy0 = ((y0 % freq) + freq) % freq;
  const ix1 = (ix0 + 1) % freq;
  const iy1 = (iy0 + 1) % freq;

  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, freq, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Converts a scalar heightfield into a true tangent-space normal map (NoColorSpace). */
function heightToNormalTexture(
  size: number,
  heights: Float32Array,
  strength: number,
  repeat = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const at = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 3x3 Sobel operator for crisp artifact-free tangent normals
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function valuesToRoughnessTexture(
  size: number,
  values: Float32Array,
  repeat = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Dual-lobe soft ambient-occlusion contact shadow texture placed beneath vehicles, cows & props. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Outer soft ambient penumbra
  const outer = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  outer.addColorStop(0.0, 'rgba(18, 13, 9, 0.72)');
  outer.addColorStop(0.55, 'rgba(20, 14, 10, 0.44)');
  outer.addColorStop(0.82, 'rgba(22, 16, 11, 0.14)');
  outer.addColorStop(1.0, 'rgba(22, 16, 11, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, size, size);

  // Inner tight undercarriage contact occlusion core
  const inner = ctx.createRadialGradient(size / 2, size / 2, size * 0.02, size / 2, size / 2, size * 0.3);
  inner.addColorStop(0.0, 'rgba(10, 7, 5, 0.52)');
  inner.addColorStop(1.0, 'rgba(10, 7, 5, 0.0)');
  ctx.fillStyle = inner;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Generates all shared PBR Normal, Roughness, and Contact Shadow textures once at boot (~35ms). */
export function createPbrSurfaceMaps(): PbrSurfaceMaps {
  const size = 256;

  // 1. Crisp Sun-Baked Delhi Asphalt (fine micro-gravel aggregate — zero blotchy wet-foil noise!)
  const asphaltH = new Float32Array(size * size);
  const asphaltR = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // High-frequency fine asphalt stone grit (freq 48 & 96) instead of blotchy low-frequency waves
      const fineStone = tileNoise(u, v, 64, 101) * 0.6 + tileNoise(u, v, 128, 139) * 0.4;
      const microVar = tileNoise(u, v, 24, 203);
      const ridge = Math.abs(fbmTile(u, v, 10, 2, 307) - 0.5);
      const crack = ridge < 0.012 ? -0.35 : 0;
      asphaltH[y * size + x] = fineStone * 0.8 + microVar * 0.2 + crack;

      // Subtle tire-wear sheen (0.76) vs matte dry tarmac (0.88) & dusty shoulders (0.97)
      const g1 = Math.exp(-Math.pow((u - 0.25) / 0.065, 2));
      const g2 = Math.exp(-Math.pow((u - 0.39) / 0.065, 2));
      const g3 = Math.exp(-Math.pow((u - 0.61) / 0.065, 2));
      const g4 = Math.exp(-Math.pow((u - 0.75) / 0.065, 2));
      const tirePolish = Math.min(1, g1 + g2 + g3 + g4);
      const dustEdge = Math.max(0, 1 - u / 0.12) + Math.max(0, 1 - (1 - u) / 0.12);

      const rough = 0.88 - tirePolish * 0.12 + dustEdge * 0.10 + (fineStone - 0.5) * 0.08;
      asphaltR[y * size + x] = Math.max(0.72, Math.min(0.98, rough));
    }
  }

  // 2. Monsoon Puddle Ripple Normal Map (subtle capillary wind waves for realistic sky reflections)
  const puddleH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin((u * 6 + v * 3) * Math.PI * 2) * 0.35;
      const w2 = Math.cos((u * 4 - v * 7) * Math.PI * 2) * 0.25;
      const micro = fbmTile(u, v, 10, 2, 411) * 0.4;
      puddleH[y * size + x] = w1 + w2 + micro;
    }
  }

  // 3. Weathered Concrete (Metro pillars, viaduct, curbs, barriers)
  const concH = new Float32Array(size * size);
  const concR = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pits = fbmTile(u, v, 12, 3, 509);
      const streak = fbmTile(u, v * 0.25, 8, 2, 613);
      const seam = y % 64 < 2 ? -0.35 : 0;
      concH[y * size + x] = pits * 0.7 + streak * 0.3 + seam;
      concR[y * size + x] = Math.max(0.68, Math.min(0.96, 0.8 + (pits - 0.5) * 0.22));
    }
  }

  // 4. Plastered Facades & CP Stucco
  const plasterH = new Float32Array(size * size);
  const plasterR = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stucco = fbmTile(u, v, 14, 3, 719);
      const peel = fbmTile(u, v, 4, 2, 823) > 0.68 ? -0.3 : 0;
      plasterH[y * size + x] = stucco * 0.8 + peel;
      plasterR[y * size + x] = Math.max(0.76, Math.min(0.97, 0.86 + (stucco - 0.5) * 0.16));
    }
  }

  // 5. Corrugated Iron Rolling Shutters (crisp horizontal ribs + metallic vs rusty roughness!)
  const shutH = new Float32Array(size * size);
  const shutR = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rib = Math.sin(v * 32 * Math.PI * 2) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const rustMask = v > 0.7 ? fbmTile(u, v, 8, 2, 911) : 0;
      shutH[y * size + x] = rib * 0.85 + rustMask * 0.15;
      // Clean painted iron = semi-glossy 0.38; lower rusted edge = rough 0.92
      shutR[y * size + x] = Math.max(0.34, Math.min(0.94, 0.4 + rustMask * 0.52));
    }
  }

  // 6. Subtle Automotive Clearcoat Orange-Peel & Woven Canopy Fabric
  const paintH = new Float32Array(128 * 128);
  const fabricH = new Float32Array(128 * 128);
  const rng = new SeededRng(1337);
  for (let y = 0; y < 128; y++) {
    const v = y / 128;
    for (let x = 0; x < 128; x++) {
      const u = x / 128;
      paintH[y * 128 + x] = fbmTile(u, v, 16, 2, 1117) * 0.5 + rng.next() * 0.08;
      const weave = (Math.sin(u * 48 * Math.PI * 2) * Math.sin(v * 48 * Math.PI * 2)) * 0.5 + 0.5;
      fabricH[y * 128 + x] = weave * 0.65 + fbmTile(u, v, 8, 2, 1213) * 0.35;
    }
  }

  const asphaltNormal = heightToNormalTexture(size, asphaltH, 0.9, true);
  const asphaltRoughness = valuesToRoughnessTexture(size, asphaltR, true);
  const puddleNormal = heightToNormalTexture(size, puddleH, 0.42, true);
  const concreteNormal = heightToNormalTexture(size, concH, 1.8, true);
  const concreteRoughness = valuesToRoughnessTexture(size, concR, true);
  const plasterNormal = heightToNormalTexture(size, plasterH, 1.5, true);
  const plasterRoughness = valuesToRoughnessTexture(size, plasterR, true);
  const shutterNormal = heightToNormalTexture(size, shutH, 2.8, false);
  const shutterRoughness = valuesToRoughnessTexture(size, shutR, false);
  const paintNormal = heightToNormalTexture(128, paintH, 0.22, true);
  const fabricNormal = heightToNormalTexture(128, fabricH, 0.9, true);
  const contactShadow = createContactShadowTexture();

  return {
    asphaltNormal,
    asphaltRoughness,
    puddleNormal,
    concreteNormal,
    concreteRoughness,
    plasterNormal,
    plasterRoughness,
    shutterNormal,
    shutterRoughness,
    paintNormal,
    fabricNormal,
    contactShadow,
    dispose() {
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      puddleNormal.dispose();
      concreteNormal.dispose();
      concreteRoughness.dispose();
      plasterNormal.dispose();
      plasterRoughness.dispose();
      shutterNormal.dispose();
      shutterRoughness.dispose();
      paintNormal.dispose();
      fabricNormal.dispose();
      contactShadow.dispose();
    },
  };
}

/**
 * Generates a true linear floating-point HDRI Equirectangular Environment Map of
 * Delhi at late-afternoon Golden Hour and prefilters it with PMREMGenerator for GGX IBL!
 */
export function createDelhiGoldenHourHDRI(renderer: THREE.WebGLRenderer): DelhiHdriResult {
  const width = 512;
  const height = 256;
  const data = new Float32Array(width * height * 4);

  // Flattering 3/4 late-afternoon Delhi sun angle (rakes across tirri flank, shops & Metro pillars!)
  const sunDirection = new THREE.Vector3(0.74, 0.48, -0.47).normalize();

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const theta = (1 - v) * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const phi = u * Math.PI * 2;
      const dirX = -Math.cos(phi) * sinTheta;
      const dirY = cosTheta;
      const dirZ = -Math.sin(phi) * sinTheta;

      const sunDot = Math.max(0, dirX * sunDirection.x + dirY * sunDirection.y + dirZ * sunDirection.z);

      let r: number;
      let g: number;
      let b: number;

      if (dirY >= 0) {
        // Physically balanced Golden-Hour sky (rich warm amber horizon -> cool slate-blue zenith)
        const elev = Math.pow(dirY, 0.56);
        r = 0.78 * (1 - elev) + 0.13 * elev;
        g = 0.46 * (1 - elev) + 0.27 * elev;
        b = 0.21 * (1 - elev) + 0.48 * elev;

        // Focused Mie halo + crisp HDR solar disc for clearcoat/glass/puddle speculars without washing diffuse!
        const mieBroad = Math.pow(sunDot, 10.0) * 0.52;
        const mieTight = Math.pow(sunDot, 64.0) * 1.85;
        const sunDisc = sunDot > 0.9972 ? 9.5 : 0.0;

        r += mieBroad * 1.1 + mieTight * 1.2 + sunDisc * 1.15;
        g += mieBroad * 0.68 + mieTight * 0.85 + sunDisc * 0.92;
        b += mieBroad * 0.30 + mieTight * 0.45 + sunDisc * 0.62;

        // Soft sunlit clouds for natural reflection breakup on windshields & hoods
        const cloud = Math.max(0, fbmTile(u * 2, v * 2, 5, 3, 2026) - 0.55) * 1.15 * Math.sin(elev * Math.PI);
        r += cloud * 0.42;
        g += cloud * 0.28;
        b += cloud * 0.16;

        // Urban skyline silhouette band at horizon for realistic car body reflections
        const cityH = 0.055 + 0.04 * Math.floor(tileNoise(u, 0.5, 28, 999) * 3) / 3;
        if (dirY < cityH) {
          r *= 0.35;
          g *= 0.35;
          b *= 0.35;
        }
      } else {
        // Deep grounded asphalt/earth lower bounce (preserves shadow contrast under vehicles!)
        const depth = Math.min(1, -dirY * 3.2);
        r = 0.24 * (1 - depth) + 0.08 * depth;
        g = 0.17 * (1 - depth) + 0.065 * depth;
        b = 0.11 * (1 - depth) + 0.05 * depth;
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrEquirect = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  hdrEquirect.mapping = THREE.EquirectangularReflectionMapping;
  hdrEquirect.colorSpace = THREE.LinearSRGBColorSpace;
  hdrEquirect.magFilter = THREE.LinearFilter;
  hdrEquirect.minFilter = THREE.LinearFilter;
  hdrEquirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(hdrEquirect);
  hdrEquirect.dispose();
  pmrem.dispose();

  return {
    envMap: envRT.texture,
    sunDirection,
    dispose() {
      envRT.dispose();
    },
  };
}

/** Creates a grounded soft contact-shadow mesh to place tightly under vehicles, animals & props. */
export function createContactShadowMesh(
  contactTex: THREE.CanvasTexture,
  width: number,
  length: number,
  opacity = 0.78
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.035;
  mesh.renderOrder = 1;
  return mesh;
}
