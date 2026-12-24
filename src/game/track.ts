import * as THREE from 'three';
import { GALI_SHORTCUT, PALETTE, PHYSICS, SECTORS } from './constants';
import { SeededRng } from './rng';
import { createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import type { TrackHazard, TrackSample } from './types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function curveX(s: number): number {
  const bazaar = Math.sin(s * 0.021) * 7.5 * (1 - smoothstep(310, 380, s));
  const metro = Math.sin((s - 300) * 0.011) * 14.0 * smoothstep(280, 390, s) * (1 - smoothstep(720, 810, s));
  const flyover = Math.sin((s - 700) * 0.0085) * 18.0 * smoothstep(690, 790, s) * (1 - smoothstep(1060, 1140, s));
  const cpProgress = smoothstep(1080, 1350, s);
  const cpArc = cpProgress * cpProgress * 58.0;
  return bazaar + metro + flyover + cpArc;
}

function elevationY(s: number): number {
  const flyoverRise = smoothstep(720, 835, s) * (1 - smoothstep(1040, 1135, s));
  const monsoonDip = smoothstep(420, 500, s) * (1 - smoothstep(640, 710, s));
  return flyoverRise * 6.2 - monsoonDip * 0.85;
}

function halfWidthAt(s: number): number {
  const s1ToS2 = smoothstep(310, 370, s);
  const s2ToS3 = smoothstep(720, 790, s);
  const s3ToS4 = smoothstep(1080, 1140, s);
  return 6.2 + s1ToS2 * 1.4 + s2ToS3 * 0.5 - s3ToS4 * 0.5;
}

export function getSectorIndex(s: number): number {
  for (let i = SECTORS.length - 1; i >= 0; i--) {
    if (s >= SECTORS[i].startS) return i;
  }
  return 0;
}

export function isInsideGaliShortcut(s: number, lat: number): boolean {
  return (
    s >= GALI_SHORTCUT.startS - 4 &&
    s <= GALI_SHORTCUT.endS + 4 &&
    lat <= GALI_SHORTCUT.latCenter + GALI_SHORTCUT.halfWidth + 0.6 &&
    lat >= GALI_SHORTCUT.latCenter - GALI_SHORTCUT.halfWidth - 0.6
  );
}

export function sampleTrack(s: number): TrackSample {
  const clampedS = Math.max(-25, Math.min(PHYSICS.TRACK_LENGTH + 180, s));
  const eps = 0.5;
  const x = curveX(clampedS);
  const y = elevationY(clampedS);
  const xNext = curveX(clampedS + eps);
  const yNext = elevationY(clampedS + eps);
  const dx = xNext - x;
  const dz = -eps;
  const heading = Math.atan2(dx, -dz);
  const slope = (yNext - y) / eps;

  return {
    s: clampedS,
    x,
    y,
    z: -clampedS,
    heading,
    halfWidth: halfWidthAt(clampedS),
    slope,
    sectorIndex: getSectorIndex(Math.max(0, clampedS)),
  };
}

export function trackToWorld(s: number, lat: number): { x: number; y: number; z: number; sample: TrackSample } {
  const sample = sampleTrack(s);
  const cosH = Math.cos(sample.heading);
  const sinH = Math.sin(sample.heading);
  return {
    x: sample.x + cosH * lat,
    y: sample.y,
    z: sample.z + sinH * lat,
    sample,
  };
}


export interface MetroViaductSample {
  s: number;
  x: number;
  deckY: number;
  groundY: number;
  z: number;
  heading: number;
  pitch: number;
  pillarX: number;
  pillarZ: number;
}

function smoothMax(a: number, b: number, k = 2.0): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

/**
 * Continuous elevated DMRC Metro Viaduct centerline along the left skyline (s = 120 .. 1440).
 * Sweeps in smoothly from behind Sector 1 buildings -> hugs Sector 2 Metro Corridor ->
 * elevates cleanly alongside ITO Flyover -> vanishes past Connaught Place into golden haze.
 */
export function sampleMetroViaduct(s: number): MetroViaductSample {
  const clamped = Math.max(100, Math.min(1490, s));
  const computePt = (sv: number) => {
    const road = sampleTrack(sv);
    const cosH = Math.cos(road.heading);
    const sinH = Math.sin(road.heading);

    // 1. S1 -> S2: sweeps in cleanly behind shops to hug the Metro Pillar Corridor
    // 2. S2 -> S3: steps gently outward past ITO Flyover parapets
    // 3. S3 -> S4: transitions smoothly BEFORE s=1114 (where CP colonnades begin) to sit
    //    cleanly behind the outer Georgian colonnade wall (zero building intersection or S-kink!)
    const s1In = smoothstep(180, 345, sv);
    const s3Out = smoothstep(715, 795, sv);
    const s4Out = smoothstep(980, 1105, sv);

    const extraOffset = (1 - s1In) * 11.8 + s3Out * 4.6 + s4Out * 10.5;
    const pillarOff = road.halfWidth + 2.55 + extraOffset;
    const deckOff = pillarOff;

    // C-infinity smooth elevation curve — zero vertical crease on flyover descent!
    const deckY = smoothMax(11.0, road.y + 7.4, 2.0);
    return {
      x: road.x - cosH * deckOff,
      deckY,
      groundY: Math.min(road.y, 0),
      z: road.z - sinH * deckOff,
      pillarX: road.x - cosH * pillarOff,
      pillarZ: road.z - sinH * pillarOff,
    };
  };

  const p0 = computePt(clamped);
  const p1 = computePt(clamped + 1.5);
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const dy = p1.deckY - p0.deckY;
  const horiz = Math.max(0.001, Math.hypot(dx, dz));
  const heading = Math.atan2(dx, -dz);
  const pitch = Math.atan2(dy, horiz);

  return {
    s: clamped,
    x: p0.x,
    deckY: p0.deckY,
    groundY: p0.groundY,
    z: p0.z,
    heading,
    pitch,
    pillarX: p0.pillarX,
    pillarZ: p0.pillarZ,
  };
}

export class DelhiTrack {
  readonly group = new THREE.Group();
  readonly hazards: TrackHazard[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureBundle) {
    this.buildRoadRibbon(textures);
    this.buildShoulderRibbons(textures);
    this.buildGaliShortcutPavement(textures);
    this.buildGantriesAndFinish(textures);
    this.populateDeterministicHazards(textures);
  }

  resetHazardCooldowns(): void {
    for (const h of this.hazards) {
      h.triggeredCooldown = 0;
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMaterials.push(m);
    return m;
  }

  private buildRoadRibbon(textures: ProceduralTextureBundle): void {
    const startS = -20;
    const endS = PHYSICS.TRACK_LENGTH + 65;
    const step = 3;
    const count = Math.floor((endS - startS) / step) + 1;

    const positions = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const s = startS + i * step;
      const sample = sampleTrack(s);
      const cosH = Math.cos(sample.heading);
      const sinH = Math.sin(sample.heading);
      const hw = sample.halfWidth;

      const baseV = i * 2;
      positions[baseV * 3] = sample.x - cosH * hw;
      positions[baseV * 3 + 1] = sample.y;
      positions[baseV * 3 + 2] = sample.z - sinH * hw;

      positions[(baseV + 1) * 3] = sample.x + cosH * hw;
      positions[(baseV + 1) * 3 + 1] = sample.y;
      positions[(baseV + 1) * 3 + 2] = sample.z + sinH * hw;

      const vCoord = s / 11;
      uvs[baseV * 2] = 0;
      uvs[baseV * 2 + 1] = vCoord;
      uvs[(baseV + 1) * 2] = 1;
      uvs[(baseV + 1) * 2 + 1] = vCoord;

      if (i < count - 1) {
        const a = baseV;
        const b = baseV + 1;
        const c = baseV + 2;
        const d = baseV + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.asphalt,
        normalMap: textures.pbr.asphaltNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: textures.pbr.asphaltRoughness,
        roughness: 1.0,
        metalness: 0.02,
        envMapIntensity: 0.42,
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildShoulderRibbons(textures: ProceduralTextureBundle): void {
    const startS = -20;
    const endS = PHYSICS.TRACK_LENGTH + 65;
    const step = 4;
    const count = Math.floor((endS - startS) / step) + 1;
    const shoulderW = 4.5;

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.shoulder,
        normalMap: textures.pbr.concreteNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: textures.pbr.concreteRoughness,
        roughness: 1.0,
        metalness: 0.02,
        envMapIntensity: 0.65,
      })
    );

    for (const side of [-1, 1] as const) {
      const positions = new Float32Array(count * 2 * 3);
      const uvs = new Float32Array(count * 2 * 2);
      const indices: number[] = [];

      for (let i = 0; i < count; i++) {
        const s = startS + i * step;
        const sample = sampleTrack(s);
        const cosH = Math.cos(sample.heading);
        const sinH = Math.sin(sample.heading);

        const innerOffset = side * sample.halfWidth;
        const outerOffset = side * (sample.halfWidth + shoulderW);

        const ix = sample.x + cosH * innerOffset;
        const iz = sample.z + sinH * innerOffset;
        const ox = sample.x + cosH * outerOffset;
        const oz = sample.z + sinH * outerOffset;

        const baseV = i * 2;
        if (side === 1) {
          positions[baseV * 3] = ix;
          positions[baseV * 3 + 1] = sample.y + 0.04;
          positions[baseV * 3 + 2] = iz;
          positions[(baseV + 1) * 3] = ox;
          positions[(baseV + 1) * 3 + 1] = sample.y - 0.12;
          positions[(baseV + 1) * 3 + 2] = oz;
        } else {
          positions[baseV * 3] = ox;
          positions[baseV * 3 + 1] = sample.y - 0.12;
          positions[baseV * 3 + 2] = oz;
          positions[(baseV + 1) * 3] = ix;
          positions[(baseV + 1) * 3 + 1] = sample.y + 0.04;
          positions[(baseV + 1) * 3 + 2] = iz;
        }

        const vCoord = s / 10;
        uvs[baseV * 2] = side === 1 ? 0 : 1;
        uvs[baseV * 2 + 1] = vCoord;
        uvs[(baseV + 1) * 2] = side === 1 ? 1 : 0;
        uvs[(baseV + 1) * 2 + 1] = vCoord;

        if (i < count - 1) {
          const a = baseV;
          const b = baseV + 1;
          const c = baseV + 2;
          const d = baseV + 3;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = this.trackGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Paved tight brick alley for Sector 1 Chandni Chowk Gali Shortcut. */
  private buildGaliShortcutPavement(textures: ProceduralTextureBundle): void {
    const mat = this.trackMat(createMattePbrMat(0x62584d, textures.pbr, 'concrete'));
    const tileGeo = this.trackGeo(new THREE.PlaneGeometry(GALI_SHORTCUT.halfWidth * 2 + 0.8, 7.5));
    tileGeo.rotateX(-Math.PI * 0.5);

    for (let s = GALI_SHORTCUT.startS - 4; s <= GALI_SHORTCUT.endS + 4; s += 6) {
      const pos = trackToWorld(s, GALI_SHORTCUT.latCenter);
      const tile = new THREE.Mesh(tileGeo, mat);
      tile.position.set(pos.x, pos.y + 0.06, pos.z);
      tile.rotation.y = -pos.sample.heading;
      this.group.add(tile);
    }
  }

  private buildGantriesAndFinish(textures: ProceduralTextureBundle): void {
    const steelMat = this.trackMat(createMetalMat(0x9ea2a6, textures.pbr, 0.34, 0.78));
    const poleGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 7.4, 0.45));

    // Authentic textured PWD overhead gantries marking Sectors 2, 3, and 4
    let gantryIdx = 0;
    for (const sector of SECTORS) {
      if (sector.startS === 0) continue;
      const sample = sampleTrack(sector.startS);
      const gantry = new THREE.Group();
      gantry.position.set(sample.x, sample.y, sample.z);
      gantry.rotation.y = -sample.heading;

      const span = sample.halfWidth * 2 + 2.0;
      const leftPole = new THREE.Mesh(poleGeo, steelMat);
      leftPole.position.set(-span * 0.5, 3.7, 0);
      addInkOutline(leftPole, 0.04);

      const rightPole = new THREE.Mesh(poleGeo, steelMat);
      rightPole.position.set(span * 0.5, 3.7, 0);
      addInkOutline(rightPole, 0.04);

      const signTex = textures.pwdGantries[gantryIdx % textures.pwdGantries.length];
      gantryIdx += 1;
      const signFaceMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.42,
          metalness: 0.16,
          envMapIntensity: 1.0,
        })
      );
      const signBackMat = this.trackMat(createMetalMat(0x3a423e, textures.pbr, 0.48, 0.65));
      const signBoard = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(span + 0.8, 1.85, 0.32)),
        [signBackMat, signBackMat, signBackMat, signBackMat, signFaceMat, signFaceMat]
      );
      signBoard.position.set(0, 6.5, 0);
      addInkOutline(signBoard, 0.025);

      gantry.add(leftPole, rightPole, signBoard);
      this.group.add(gantry);
    }

    // Finish Banner at 1350m
    const fin = sampleTrack(PHYSICS.TRACK_LENGTH);
    const finGroup = new THREE.Group();
    finGroup.position.set(fin.x, fin.y, fin.z);
    finGroup.rotation.y = -fin.heading;

    const finSpan = fin.halfWidth * 2 + 1.8;
    const finPoleMat = this.trackMat(createMetalMat(PALETTE.pwdGreen, textures.pbr, 0.36, 0.6));
    const finLeft = new THREE.Mesh(poleGeo, finPoleMat);
    finLeft.position.set(-finSpan * 0.5, 3.7, 0);
    addInkOutline(finLeft, 0.04);
    const finRight = new THREE.Mesh(poleGeo, finPoleMat);
    finRight.position.set(finSpan * 0.5, 3.7, 0);
    addInkOutline(finRight, 0.04);

    const bannerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.finishBanner,
        normalMap: textures.pbr.fabricNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.85,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const bannerMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(finSpan, 2.0)),
      bannerMat
    );
    bannerMesh.position.set(0, 5.8, 0);
    finGroup.add(finLeft, finRight, bannerMesh);
    this.group.add(finGroup);
  }

  private populateDeterministicHazards(textures: ProceduralTextureBundle): void {
    const rng = new SeededRng(PHYSICS.TRACK_SEED);
    let nextId = 1;

    const craterPitMat = this.trackMat(createMattePbrMat(PALETTE.potholePit, textures.pbr, 'concrete', { roughness: 0.96 }));
    const craterRimMat = this.trackMat(createMattePbrMat(PALETTE.potholeRim, textures.pbr, 'concrete'));
    // Physically accurate reflective water puddles mirroring the golden-hour HDRI sky & sun!
    const puddleMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.puddle,
        normalMap: textures.pbr.puddleNormal,
        normalScale: new THREE.Vector2(0.26, 0.26),
        roughness: 0.05,
        metalness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        reflectivity: 0.98,
        envMapIntensity: 2.5,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    const branchBarkMat = this.trackMat(createMattePbrMat(0x5d4129, textures.pbr, 'wood'));
    const leafMat = this.trackMat(createMattePbrMat(0x3b8a3e, textures.pbr, 'organic', { roughness: 0.78 }));
    const speedBreakerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.speedBreaker,
        normalMap: textures.pbr.asphaltNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.66,
        metalness: 0.04,
      })
    );
    const barrierMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.jerseyBarrier,
        normalMap: textures.pbr.concreteNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.pbr.concreteRoughness,
        roughness: 1.0,
        metalness: 0.03,
      })
    );

    // 1. Speed Breakers (airtime jump ramps)
    const speedBreakerPositions = [185, 470, 665, 840, 955, 1050, 1215];
    for (const s of speedBreakerPositions) {
      const sample = sampleTrack(s);
      const width = sample.halfWidth * 1.9;
      const geo = this.trackGeo(new THREE.CylinderGeometry(0.45, 0.45, width, 8, 1, false, 0, Math.PI));
      geo.rotateZ(Math.PI * 0.5);
      geo.scale(1, 0.58, 1.85);

      const mesh = new THREE.Mesh(geo, speedBreakerMat);
      mesh.position.set(sample.x, sample.y + 0.02, sample.z);
      mesh.rotation.y = -sample.heading;
      this.group.add(mesh);

      this.hazards.push({
        id: nextId++,
        kind: 'speedbreaker',
        s,
        lat: 0,
        radius: 1.45,
        width: sample.halfWidth,
        triggeredCooldown: 0,
      });
    }

    // 2. Sector 2 Orange-and-White Metro Construction Jersey Barriers forcing S-curves
    // Center-divider Metro construction barriers (leaves left DTC bus lane & right lane wide open!)
    const barrierSpec: Array<{ s: number; lat: number }> = [
      { s: 392, lat: -0.3 },
      { s: 432, lat: 0.4 },
      { s: 515, lat: -0.2 },
      { s: 575, lat: 0.3 },
      { s: 642, lat: -0.3 },
    ];
    const barrierGeo = this.trackGeo(new THREE.BoxGeometry(2.8, 1.05, 0.85));
    for (const b of barrierSpec) {
      const pos = trackToWorld(b.s, b.lat);
      const mesh = new THREE.Mesh(barrierGeo, barrierMat);
      mesh.position.set(pos.x, pos.y + 0.52, pos.z);
      mesh.rotation.y = -pos.sample.heading;
      mesh.castShadow = true;
      addInkOutline(mesh, 0.04);
      this.group.add(mesh);

      this.hazards.push({
        id: nextId++,
        kind: 'barrier',
        s: b.s,
        lat: b.lat,
        radius: 1.55,
        triggeredCooldown: 0,
      });
    }

    // 3. Open Manholes with Vertical Tree Branch shoved inside
    const manholePositions: Array<{ s: number; latBias: number }> = [
      { s: 268, latBias: 0.32 },
      { s: 545, latBias: -0.22 },
      { s: 662, latBias: -0.22 },
      { s: 915, latBias: -0.35 },
      { s: 1175, latBias: 0.18 },
    ];

    const rimGeo = this.trackGeo(new THREE.RingGeometry(0.68, 1.05, 14));
    rimGeo.rotateX(-Math.PI / 2);
    const pitGeo = this.trackGeo(new THREE.CircleGeometry(0.72, 14));
    pitGeo.rotateX(-Math.PI / 2);
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 1.9, 6));
    const twigGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 0.72, 5));
    const leafGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.3, 0));

    for (const mh of manholePositions) {
      const sample = sampleTrack(mh.s);
      const lat = mh.latBias * sample.halfWidth;
      const pos = trackToWorld(mh.s, lat);

      const holder = new THREE.Group();
      holder.position.set(pos.x, pos.y + 0.04, pos.z);

      const rim = new THREE.Mesh(rimGeo, craterRimMat);
      const pit = new THREE.Mesh(pitGeo, craterPitMat);
      pit.position.y = 0.01;

      const trunk = new THREE.Mesh(trunkGeo, branchBarkMat);
      trunk.position.set(0.05, 0.9, 0);
      trunk.rotation.z = 0.14;
      addInkOutline(trunk, 0.12);

      const twig = new THREE.Mesh(twigGeo, branchBarkMat);
      twig.position.set(0.26, 1.28, 0.06);
      twig.rotation.z = -0.68;

      const foliage1 = new THREE.Mesh(leafGeo, leafMat);
      foliage1.position.set(-0.08, 1.82, 0.04);
      addInkOutline(foliage1, 0.09);

      const foliage2 = new THREE.Mesh(leafGeo, leafMat);
      foliage2.scale.setScalar(0.8);
      foliage2.position.set(0.45, 1.5, 0.1);
      addInkOutline(foliage2, 0.09);

      holder.add(rim, pit, trunk, twig, foliage1, foliage2);
      this.group.add(holder);

      this.hazards.push({
        id: nextId++,
        kind: 'manhole',
        s: mh.s,
        lat,
        radius: 1.05,
        triggeredCooldown: 0,
      });
    }

    // 4. Dry Cracked Potholes & Monsoon Slush Puddles
    const dryRimGeo = this.trackGeo(new THREE.CircleGeometry(1.18, 7));
    dryRimGeo.rotateX(-Math.PI / 2);
    const dryPitGeo = this.trackGeo(new THREE.CircleGeometry(0.86, 7));
    dryPitGeo.rotateX(-Math.PI / 2);
    const puddleGeo = this.trackGeo(new THREE.PlaneGeometry(4.4, 4.4));
    puddleGeo.rotateX(-Math.PI / 2);

    for (let s = 118; s < PHYSICS.TRACK_LENGTH - 32; s += rng.range(26, 40)) {
      if (this.hazards.some((h) => Math.abs(h.s - s) < 13)) continue;
      if ([165, 235, 305, 455, 540, 695, 790, 980, 1055, 1155, 1230, 132, 365, 599, 1185].some((ms) => Math.abs(ms - s) < 15)) continue;

      const sample = sampleTrack(s);
      const isMonsoonSector = sample.sectorIndex === 1;
      const isPuddle = isMonsoonSector ? rng.next() < 0.62 : rng.next() < 0.25;
      const usableHalf = sample.halfWidth - (isPuddle ? 2.1 : 1.3);
      const lat = rng.range(-usableHalf, usableHalf);
      const pos = trackToWorld(s, lat);

      if (isPuddle) {
        const mesh = new THREE.Mesh(puddleGeo, puddleMat);
        const scaleX = rng.range(0.85, 1.25);
        const scaleZ = rng.range(0.95, 1.35);
        mesh.scale.set(scaleX, 1, scaleZ);
        mesh.position.set(pos.x, pos.y + 0.04, pos.z);
        mesh.rotation.y = rng.range(0, Math.PI * 2);
        this.group.add(mesh);

        this.hazards.push({
          id: nextId++,
          kind: 'puddle',
          s,
          lat,
          radius: 1.95 * Math.max(scaleX, scaleZ),
          triggeredCooldown: 0,
        });
      } else {
        const group = new THREE.Group();
        group.position.set(pos.x, pos.y + 0.035, pos.z);
        group.rotation.y = rng.range(0, Math.PI * 2);

        const rim = new THREE.Mesh(dryRimGeo, craterRimMat);
        const pit = new THREE.Mesh(dryPitGeo, craterPitMat);
        pit.position.y = 0.012;
        group.add(rim, pit);
        this.group.add(group);

        this.hazards.push({
          id: nextId++,
          kind: 'dry',
          s,
          lat,
          radius: 1.08,
          triggeredCooldown: 0,
        });
      }
    }
  }

  dispose(): void {
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
  }
}
