import * as THREE from 'three';
import { GALI_SHORTCUT, PALETTE, PHYSICS } from './constants';
import type { DelhiTrafficSystem, RoadActor } from './ai';
import { createContactShadowMesh } from './pbrMaps';
import { createAutoPaintMat, createHdrEmissiveMat, createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import { trackToWorld } from './track';
import type { PickupKind } from './types';

interface WorldPickup {
  id: number;
  kind: PickupKind;
  s: number;
  lat: number;
  mesh: THREE.Group;
  collected: boolean;
}

interface LaunchedScooter {
  mesh: THREE.Group;
  s: number;
  lat: number;
  speed: number;
  life: number;
  wobblePhase: number;
}

export interface WeaponStepEvents {
  pickupsCollected: Array<{ kind: PickupKind; x: number; y: number; z: number }>;
  scooterExplosions: Array<{ x: number; y: number; z: number; hitActor: RoadActor | null }>;
  scooterSmokePos: Array<{ x: number; y: number; z: number }>;
}

export class DelhiWeaponSystem {
  readonly group = new THREE.Group();
  private readonly textures: ProceduralTextureBundle;
  private readonly pickups: WorldPickup[] = [];
  private readonly projectiles: LaunchedScooter[] = [];
  private readonly hornRingMesh: THREE.Mesh;
  private hornRingTimer = 0;

  constructor(textures: ProceduralTextureBundle) {
    this.textures = textures;

    // Stylized 3D expanding comic sound ring for Delhi Musical Horn ("PEEP-PEEP!")
    const ringGeo = new THREE.RingGeometry(1.1, 1.55, 28);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = createHdrEmissiveMat(PALETTE.autoYellow, 2.6, {
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.hornRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.hornRingMesh.visible = false;
    this.group.add(this.hornRingMesh);

    this.populatePickups();
  }

  reset(): void {
    for (const p of this.pickups) {
      p.collected = false;
      p.mesh.visible = true;
    }
    for (const proj of this.projectiles) {
      this.group.remove(proj.mesh);
    }
    this.projectiles.length = 0;
    this.hornRingTimer = 0;
    this.hornRingMesh.visible = false;
  }

  private populatePickups(): void {
    const specs: Array<{ kind: PickupKind; s: number; lat: number }> = [
      // Sector 1 — Chandni Chowk (including reward Kulhad Chai inside the Gali Shortcut!)
      { kind: 'scooter', s: 96, lat: -2.6 },
      { kind: 'chai', s: 140, lat: 2.9 },
      { kind: 'chai', s: (GALI_SHORTCUT.startS + GALI_SHORTCUT.endS) * 0.5, lat: GALI_SHORTCUT.latCenter },
      { kind: 'bullbar', s: 285, lat: -2.5 },
      // Sector 2 — Metro Corridor
      { kind: 'scooter', s: 380, lat: 3.2 },
      { kind: 'copper_wire', s: 465, lat: -3.0 },
      { kind: 'chai', s: 560, lat: 3.1 },
      { kind: 'scooter', s: 655, lat: -2.6 },
      // Sector 3 — Kashmere Gate -> ITO Flyover (high-speed exploding-scooter battle zone!)
      { kind: 'scooter', s: 775, lat: 2.8 },
      { kind: 'bullbar', s: 855, lat: -3.2 },
      { kind: 'chai', s: 935, lat: 3.0 },
      { kind: 'copper_wire', s: 1005, lat: -2.4 },
      { kind: 'scooter', s: 1065, lat: 2.6 },
      // Sector 4 — Connaught Place Outer Circle
      { kind: 'chai', s: 1165, lat: -2.6 },
      { kind: 'scooter', s: 1230, lat: 2.2 },
    ];

    let id = 1;
    for (const spec of specs) {
      const pos = trackToWorld(spec.s, spec.lat);
      const mesh = this.createPickupMesh(spec.kind);
      mesh.position.set(pos.x, pos.y + 0.05, pos.z);
      this.group.add(mesh);
      this.pickups.push({
        id: id++,
        kind: spec.kind,
        s: spec.s,
        lat: spec.lat,
        mesh,
        collected: false,
      });
    }
  }

  triggerHornRing(worldX: number, worldY: number, worldZ: number): void {
    this.hornRingTimer = 0.55;
    this.hornRingMesh.visible = true;
    this.hornRingMesh.position.set(worldX, worldY + 0.35, worldZ);
    this.hornRingMesh.scale.setScalar(1);
  }

  launchExplodingScooter(s: number, lat: number, playerSpeed: number): void {
    const mesh = this.createRustedScooterModel(false);
    const pos = trackToWorld(s + 2.0, lat);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.group.add(mesh);
    this.projectiles.push({
      mesh,
      s: s + 2.0,
      lat,
      speed: Math.max(26, playerSpeed + 14),
      life: 2.4,
      wobblePhase: 0,
    });
  }

  step(
    dt: number,
    timeSec: number,
    playerS: number,
    playerLat: number,
    playerWorldX: number,
    playerWorldY: number,
    playerWorldZ: number,
    traffic: DelhiTrafficSystem
  ): WeaponStepEvents {
    const ev: WeaponStepEvents = {
      pickupsCollected: [],
      scooterExplosions: [],
      scooterSmokePos: [],
    };

    // 1. Animate & check pickups
    for (const p of this.pickups) {
      if (p.collected) continue;
      const item = p.mesh.children[1];
      if (item) {
        item.rotation.y = timeSec * 2.1 + p.id;
        item.position.y = 0.85 + Math.sin(timeSec * 4.0 + p.id) * 0.14;
      }

      const ds = Math.abs(p.s - playerS);
      const dLat = Math.abs(p.lat - playerLat);
      if (ds < 2.2 && dLat < 1.85) {
        p.collected = true;
        p.mesh.visible = false;
        const pos = trackToWorld(p.s, p.lat);
        ev.pickupsCollected.push({ kind: p.kind, x: pos.x, y: pos.y + 0.6, z: pos.z });
      }
    }

    // 2. Update expanding Musical Horn Sound Ring
    if (this.hornRingTimer > 0) {
      this.hornRingTimer = Math.max(0, this.hornRingTimer - dt);
      const t = 1 - this.hornRingTimer / 0.55;
      this.hornRingMesh.position.set(playerWorldX, playerWorldY + 0.35, playerWorldZ);
      this.hornRingMesh.scale.setScalar(1 + t * 14.5);
      (this.hornRingMesh.material as THREE.MeshStandardMaterial).opacity = (1 - t) * 0.85;
      if (this.hornRingTimer === 0) {
        this.hornRingMesh.visible = false;
      }
    }

    // 3. Advance Exploding Scooters with subtle magnetic lane-assist toward nearest target in forward cone
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      proj.wobblePhase += dt * 24;
      proj.s += proj.speed * dt;

      // Subtle forward-cone magnetic homing toward nearest traffic/rival vehicle (never cows!)
      let bestTarget: RoadActor | null = null;
      let bestDist = 48;
      for (const a of traffic.actors) {
        if (a.blasted || a.kind === 'cow' || a.kind === 'dog') continue;
        const ds = a.s - proj.s;
        if (ds > 0 && ds < bestDist && Math.abs(a.lat - proj.lat) < 4.8) {
          bestDist = ds;
          bestTarget = a;
        }
      }
      if (bestTarget) {
        proj.lat += (bestTarget.lat - proj.lat) * Math.min(1, 5.2 * dt);
      }

      const pos = trackToWorld(proj.s, proj.lat);
      proj.mesh.position.set(pos.x, pos.y + 0.08, pos.z);
      proj.mesh.rotation.set(0, -pos.sample.heading, Math.sin(proj.wobblePhase) * 0.28);

      ev.scooterSmokePos.push({ x: pos.x, y: pos.y + 0.55, z: pos.z });

      // Check impact against any vehicle actor
      let hitActor: RoadActor | null = null;
      for (const a of traffic.actors) {
        if (a.blasted || a.kind === 'cow' || a.kind === 'dog') continue;
        if (Math.abs(a.s - proj.s) < a.halfLen + 1.4 && Math.abs(a.lat - proj.lat) < a.halfWidth + 1.15) {
          hitActor = a;
          break;
        }
      }

      if (hitActor || proj.life <= 0 || proj.s >= PHYSICS.TRACK_LENGTH) {
        let ex = pos.x;
        let ey = pos.y + 0.5;
        let ez = pos.z;
        if (hitActor) {
          const blastedPos = traffic.blastActor(hitActor);
          ex = blastedPos.x;
          ey = blastedPos.y;
          ez = blastedPos.z;
        }
        ev.scooterExplosions.push({ x: ex, y: ey, z: ez, hitActor });
        this.group.remove(proj.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    return ev;
  }

  private createPickupMesh(kind: PickupKind): THREE.Group {
    const holder = new THREE.Group();

    // Painted yellow ground ring (grounded Delhi street aesthetic — no glowing sci-fi orbs!)
    const ringGeo = new THREE.RingGeometry(0.95, 1.25, 18);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringColor =
      kind === 'scooter'
        ? 0xf4c430
        : kind === 'chai'
          ? 0xff8c1a
          : kind === 'copper_wire'
            ? 0xd63031
            : 0xd9d4c7;
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide })
    );
    ring.position.y = 0.05;
    holder.add(ring);

    const visual = new THREE.Group();
    visual.position.y = 0.85;

    if (kind === 'scooter') {
      const sc = this.createRustedScooterModel(true);
      sc.scale.setScalar(0.82);
      sc.position.y = -0.3;
      visual.add(sc);
    } else if (kind === 'chai') {
      // Wooden crate + steaming terracotta Kulhad cup
      const crateMat = createMattePbrMat(0x8a613c, this.textures.pbr, 'wood');
      const clayMat = createMattePbrMat(0xc2693e, this.textures.pbr, 'plaster', { roughness: 0.86 });
      const teaMat = createAutoPaintMat(0xd89d58, this.textures.pbr, { roughness: 0.14, metalness: 0.05, clearcoat: 0.9 });
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.76), crateMat);
      crate.position.y = -0.32;
      addInkOutline(crate, 0.06);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.42, 10), clayMat);
      cup.position.y = 0.16;
      addInkOutline(cup, 0.08);
      const top = new THREE.Mesh(new THREE.CircleGeometry(0.21, 10), teaMat);
      top.rotation.x = -Math.PI * 0.5;
      top.position.y = 0.38;
      visual.add(crate, cup, top);
    } else if (kind === 'copper_wire') {
      // Spool of coiled Jugaad Copper Wire
      const copperMat = createMetalMat(0xe87b35, this.textures.pbr, 0.2, 0.94);
      const spoolMat = createMattePbrMat(0x2f2a27, this.textures.pbr, 'rubber');
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.14, 8, 14), copperMat);
      addInkOutline(coil, 0.08);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 10), spoolMat);
      core.rotation.x = Math.PI * 0.5;
      visual.add(coil, core);
    } else {
      // Welded Steel Bullbar pickup icon
      const steelMat = createMetalMat(0xdcd8cf, this.textures.pbr, 0.18, 0.94);
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.14), steelMat);
      bar1.position.y = 0.16;
      addInkOutline(bar1, 0.08);
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.12), steelMat);
      bar2.position.y = -0.14;
      addInkOutline(bar2, 0.08);
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), steelMat);
      postL.position.x = -0.35;
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), steelMat);
      postR.position.x = 0.35;
      visual.add(bar1, bar2, postL, postR);
    }

    holder.add(visual);
    return holder;
  }

  private createRustedScooterModel(withFuseWarning: boolean): THREE.Group {
    const g = new THREE.Group();
    g.add(createContactShadowMesh(this.textures.pbr.contactShadow, 1.15, 2.0, 0.72));
    const rustMat = createAutoPaintMat(0xb55a30, this.textures.pbr, { roughness: 0.56, metalness: 0.42, clearcoat: 0.3 });
    const trimMat = createMetalMat(0xf4c430, this.textures.pbr, 0.34, 0.55);
    const tireMat = createMattePbrMat(0x201e1c, this.textures.pbr, 'rubber');

    // Classic Bajaj/Chetak vintage metal scooter silhouette
    const rearCowl = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.92), rustMat);
    rearCowl.position.set(0, 0.48, 0.36);
    addInkOutline(rearCowl, 0.07);
    g.add(rearCowl);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.95), rustMat);
    floor.position.set(0, 0.28, -0.2);
    g.add(floor);

    const legShield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.16), rustMat);
    legShield.position.set(0, 0.68, -0.62);
    legShield.rotation.x = 0.18;
    addInkOutline(legShield, 0.07);
    g.add(legShield);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.16), trimMat);
    handle.position.set(0, 1.08, -0.58);
    addInkOutline(handle, 0.08);
    g.add(handle);

    if (withFuseWarning) {
      const sparkCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), createHdrEmissiveMat(0xff521a, 3.6));
      sparkCap.position.set(0, 1.24, -0.58);
      g.add(sparkCap);
    }

    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const wF = new THREE.Mesh(wheelGeo, tireMat);
    wF.position.set(0, 0.24, -0.66);
    const wR = new THREE.Mesh(wheelGeo, tireMat);
    wR.position.set(0, 0.24, 0.56);
    g.add(wF, wR);
    return g;
  }
}
