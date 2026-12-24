import * as THREE from 'three';
import { DELHI_STOPS, PHYSICS, type MetroStopDef } from './constants';
import { createContactShadowMesh } from './pbrMaps';
import { createHdrEmissiveMat, createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import { sampleTrack, trackToWorld } from './track';
import type { PassengerTicket } from './types';

export interface PassengerWaiting {
  id: number;
  name: string;
  shirtColor: number;
  shirtHex: string;
  fare: number;
  s: number;
  lat: number;
  destStop: MetroStopDef;
  hindiAsk: string;
  hinglishAsk: string;
  boarded: boolean;
  fullShoutCooldown: number;
  mesh: THREE.Group;
  arm: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
}

interface OnboardPassenger {
  id: number;
  name: string;
  shirtColor: number;
  shirtHex: string;
  fare: number;
  destStop: MetroStopDef;
  warnedRokKe: boolean;
  needStopCooldown: number;
}

interface ExitingPassenger {
  mesh: THREE.Group;
  arm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  s: number;
  lat: number;
  targetLat: number;
  side: 1 | -1;
  age: number;
  maxAge: number;
  hopPhase: number;
}

export interface PassengerStepEvents {
  boarded: Array<{
    name: string;
    fare: number;
    destName: string;
    destShort: string;
    hindiAsk: string;
    hinglishAsk: string;
    x: number;
    y: number;
    z: number;
  }>;
  approachingWarnings: Array<{
    name: string;
    destName: string;
    destShort: string;
    x: number;
    y: number;
    z: number;
  }>;
  needToStopPrompts: Array<{
    name: string;
    destShort: string;
    x: number;
    y: number;
    z: number;
  }>;
  droppedOff: Array<{
    names: string[];
    count: number;
    fareEarned: number;
    standName: string;
    standShort: string;
    x: number;
    y: number;
    z: number;
  }>;
  fullRejections: Array<{ name: string; x: number; y: number; z: number }>;
}

export const MAX_TIRRI_PASSENGERS = 4;

/** Valid passenger drop-off stops: both 5 Metro Stations AND 6 random Delhi street/market stops. */
const DROPOFF_STOPS: readonly MetroStopDef[] = DELHI_STOPS.filter(
  (st) => st.isMetro || st.isStreetStop
);

function makeStreetSignTex(stop: MetroStopDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = stop.lineHex;
    ctx.fillRect(0, 0, 256, 112);
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 104);
    ctx.fillStyle = '#f7f3ea';
    ctx.font = '700 34px Teko, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stop.name, 128, 42);
    ctx.fillStyle = '#f4c430';
    ctx.font = '700 18px JetBrains Mono, monospace';
    ctx.fillText(`SAWAARI STOP • ${stop.shortCode}`, 128, 84);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DelhiPassengerSystem {
  readonly group = new THREE.Group();
  private readonly textures: ProceduralTextureBundle;
  private readonly waiting: PassengerWaiting[] = [];
  private readonly exiting: ExitingPassenger[] = [];
  private readonly standZones: Array<{ stop: MetroStopDef; lat: number; mesh: THREE.Group }> = [];
  private readonly extraTextures: THREE.Texture[] = [];

  private onboard: OnboardPassenger[] = [];
  private deliveredCount = 0;
  private totalFareEarned = 0;

  constructor(textures: ProceduralTextureBundle) {
    this.textures = textures;
    this.buildAllZones();
  }

  reset(): void {
    this.onboard = [];
    this.deliveredCount = 0;
    this.totalFareEarned = 0;
    this.assignRandomDestinations();
    for (const p of this.waiting) {
      p.boarded = false;
      p.fullShoutCooldown = 0;
      p.mesh.visible = true;
    }
    for (const ex of this.exiting) {
      this.group.remove(ex.mesh);
    }
    this.exiting.length = 0;
  }

  /**
   * Assigns each waiting passenger a varied destination ahead (mixing random street/market stops
   * AND Delhi Metro Stations across short, medium, and long hops so every run feels alive!).
   */
  private assignRandomDestinations(): void {
    for (let i = 0; i < this.waiting.length; i++) {
      const p = this.waiting[i];
      // Valid stops between 95m and 640m ahead of this passenger's pickup point
      const candidates = DROPOFF_STOPS.filter((st) => {
        const dist = st.s - p.s;
        return dist >= 95 && dist <= 640;
      });
      const fallback = DROPOFF_STOPS.filter((st) => st.s > p.s + 60);
      const pool = candidates.length > 0 ? candidates : fallback;
      if (pool.length === 0) continue;

      // Bias roughly half toward random street stops and half toward Metro stations
      const wantStreet = (i + Math.floor(Math.random() * 2)) % 2 === 0;
      const filtered = pool.filter((st) => (wantStreet ? Boolean(st.isStreetStop) : st.isMetro));
      const finalPool = filtered.length > 0 ? filtered : pool;
      const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];

      const dist = Math.max(90, chosen.s - p.s);
      p.destStop = chosen;
      p.fare = dist < 210 ? 15 : dist < 380 ? 25 : 35;
      const hopTag = dist < 210 ? 'SHORT' : dist < 380 ? 'MEDIUM' : 'LONG';
      p.hindiAsk = `भैया ${chosen.hindiName} छोड़ दो!`;
      p.hinglishAsk = `${chosen.name} CHHOD DO! (${hopTag})`;
      p.beaconMat.color.setHex(chosen.lineColor);
      p.beaconMat.emissive.setHex(chosen.lineColor);
    }
  }

  getOnboardColors(): number[] {
    return this.onboard.map((p) => p.shirtColor);
  }

  getOnboardCount(): number {
    return this.onboard.length;
  }

  getDeliveredCount(): number {
    return this.deliveredCount;
  }

  getTotalFare(): number {
    return this.totalFareEarned;
  }

  getOnboardTickets(playerS: number): PassengerTicket[] {
    return this.onboard.map((p) => {
      const dist = Math.round(p.destStop.s - playerS);
      return {
        id: p.id,
        name: p.name,
        shirtHex: p.shirtHex,
        destShort: p.destStop.shortCode,
        destColorHex: p.destStop.lineHex,
        distMeters: dist,
        fare: p.fare,
        nearStop: dist <= 58 && dist > 14,
        inDropZone: Math.abs(dist) <= 14,
        missedStop: dist < -14,
      };
    });
  }

  getLeftoverPassengers(): Array<{ name: string; destName: string }> {
    return this.onboard.map((p) => ({
      name: p.name,
      destName: p.destStop.name,
    }));
  }

  private buildAllZones(): void {
    const pickupSpecs: Array<{
      s: number;
      side: 1 | -1;
      name: string;
      shirtColor: number;
      shirtHex: string;
    }> = [
      { s: 68, side: 1, name: 'SHARMA UNCLE', shirtColor: 0xe67e22, shirtHex: '#e67e22' },
      { s: 148, side: -1, name: 'DU STUDENT', shirtColor: 0x2980b9, shirtHex: '#2980b9' },
      { s: 214, side: 1, name: 'BAZAAR DIDI', shirtColor: 0xd63031, shirtHex: '#d63031' },
      { s: 250, side: 1, name: 'METRO BABU', shirtColor: 0x27ae60, shirtHex: '#27ae60' },
      { s: 342, side: 1, name: 'COLLEGE BOY', shirtColor: 0x3b6ea5, shirtHex: '#3b6ea5' },
      { s: 470, side: 1, name: 'OFFICE BHAIYA', shirtColor: 0xd99116, shirtHex: '#d99116' },
      { s: 590, side: -1, name: 'CHACHA JI', shirtColor: 0x16a085, shirtHex: '#16a085' },
      { s: 710, side: 1, name: 'ISBT TRAVELER', shirtColor: 0xc0392b, shirtHex: '#c0392b' },
      { s: 830, side: -1, name: 'CLERK JI', shirtColor: 0x5f6a6a, shirtHex: '#5f6a6a' },
      { s: 996, side: 1, name: 'METRO SHOPPER', shirtColor: 0x197a4b, shirtHex: '#197a4b' },
    ];

    const defaultStop = DROPOFF_STOPS[0];
    let pid = 1;
    for (const spec of pickupSpecs) {
      const sample = sampleTrack(spec.s);
      const lat = spec.side * (sample.halfWidth - 0.85);
      const pos = trackToWorld(spec.s, lat);
      const { group, arm, beaconMat } = this.createWaitingPassengerMesh(
        spec.shirtColor,
        defaultStop.lineColor
      );
      group.position.set(pos.x, pos.y, pos.z);
      group.rotation.y = -pos.sample.heading + (spec.side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      this.group.add(group);

      this.waiting.push({
        id: pid++,
        name: spec.name,
        shirtColor: spec.shirtColor,
        shirtHex: spec.shirtHex,
        fare: 20,
        s: spec.s,
        lat,
        destStop: defaultStop,
        hindiAsk: '',
        hinglishAsk: '',
        boarded: false,
        fullShoutCooldown: 0,
        mesh: group,
        arm,
        beaconMat,
      });
    }

    this.assignRandomDestinations();

    // Build visible drop-off bays for ALL 11 stops (5 Metro Stations + 6 Street/Market Stops!)
    for (const stop of DROPOFF_STOPS) {
      const sample = sampleTrack(stop.s);
      const lat = stop.side * (sample.halfWidth - 1.35);
      const pos = trackToWorld(stop.s, lat);
      const bay = this.createDropoffBayMesh(stop);
      bay.position.set(pos.x, pos.y, pos.z);
      bay.rotation.y = -pos.sample.heading;
      this.group.add(bay);
      this.standZones.push({ stop, lat, mesh: bay });
    }
  }

  private createWaitingPassengerMesh(
    shirtColor: number,
    destColor: number
  ): { group: THREE.Group; arm: THREE.Mesh; beaconMat: THREE.MeshStandardMaterial } {
    const g = new THREE.Group();

    const padGeo = new THREE.RingGeometry(1.15, 1.55, 20);
    padGeo.rotateX(-Math.PI * 0.5);
    const pad = new THREE.Mesh(
      padGeo,
      new THREE.MeshBasicMaterial({ color: 0x2ecc71, side: THREE.DoubleSide })
    );
    pad.position.y = 0.06;
    g.add(pad);

    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 1.05, 1.05, 0.68));
    const shirtMat = createMattePbrMat(shirtColor, pbr, 'fabric');
    const pantsMat = createMattePbrMat(0x2b303a, pbr, 'fabric');
    const skinMat = createMattePbrMat(0xa6714d, pbr, 'organic', { roughness: 0.74 });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.26), pantsMat);
    legs.position.y = 0.36;
    addInkOutline(legs, 0.06);
    g.add(legs);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.66, 0.32), shirtMat);
    torso.position.y = 1.05;
    addInkOutline(torso, 0.06);
    g.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 1), skinMat);
    head.position.y = 1.62;
    addInkOutline(head, 0.08);
    g.add(head);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.14), shirtMat);
    arm.position.set(0.34, 1.48, 0);
    arm.rotation.z = -0.45;
    addInkOutline(arm, 0.08);
    g.add(arm);

    const beaconMat = createHdrEmissiveMat(destColor, 1.85);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), beaconMat);
    beacon.position.y = 2.45;
    addInkOutline(beacon, 0.08);
    g.add(beacon);

    return { group: g, arm, beaconMat };
  }

  private createDropoffBayMesh(stop: MetroStopDef): THREE.Group {
    const g = new THREE.Group();
    const zoneGeo = new THREE.PlaneGeometry(3.8, 14.0);
    zoneGeo.rotateX(-Math.PI * 0.5);
    const zone = new THREE.Mesh(
      zoneGeo,
      new THREE.MeshBasicMaterial({
        color: stop.lineColor,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
      })
    );
    zone.position.y = 0.06;
    g.add(zone);

    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.08, 14.0),
      new THREE.MeshBasicMaterial({ color: 0xf7f3ea })
    );
    strip.position.set(stop.side * 1.7, 0.07, 0);
    g.add(strip);

    // Add a crisp curbside signboard post for random street/market stops so they're unmistakable from 70m away!
    if (stop.isStreetStop) {
      const poleMat = createMetalMat(0x3a3d42, this.textures.pbr, 0.35, 0.78);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.4, 8), poleMat);
      pole.position.set(stop.side * 2.1, 1.7, 0);
      addInkOutline(pole, 0.05);

      const signTex = makeStreetSignTex(stop);
      this.extraTextures.push(signTex);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 0.25,
        roughness: 0.38,
        metalness: 0.14,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.05, 0.16), signMat);
      board.position.set(stop.side * 2.1, 3.35, 0);
      addInkOutline(board, 0.04);
      g.add(pole, board);
    }

    return g;
  }

  private spawnExitingPassenger(shirtColor: number, startS: number, startLat: number, side: 1 | -1): void {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 1.05, 1.05, 0.68));
    const shirtMat = createMattePbrMat(shirtColor, pbr, 'fabric');
    const pantsMat = createMattePbrMat(0x2b303a, pbr, 'fabric');
    const skinMat = createMattePbrMat(0xa6714d, pbr, 'organic', { roughness: 0.74 });

    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.2), pantsMat);
    leftLeg.position.set(-0.12, 0.34, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.2), pantsMat);
    rightLeg.position.set(0.12, 0.34, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.28), shirtMat);
    torso.position.y = 0.98;
    addInkOutline(torso, 0.06);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 1), skinMat);
    head.position.y = 1.54;
    addInkOutline(head, 0.08);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.54, 0.13), shirtMat);
    arm.position.set(0.32, 1.38, 0);
    arm.rotation.z = -2.4;

    const badge = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      createHdrEmissiveMat(0x2ecc71, 2.2)
    );
    badge.position.y = 2.28;
    addInkOutline(badge, 0.08);

    g.add(leftLeg, rightLeg, torso, head, arm, badge);
    this.group.add(g);

    const sample = sampleTrack(startS);
    this.exiting.push({
      mesh: g,
      arm,
      leftLeg,
      rightLeg,
      s: startS,
      lat: startLat,
      targetLat: side * (sample.halfWidth + 4.4),
      side,
      age: 0,
      maxAge: 3.4,
      hopPhase: Math.random() * Math.PI,
    });
  }

  step(
    dt: number,
    timeSec: number,
    playerS: number,
    playerLat: number,
    playerSpeed: number,
    isRacing: boolean
  ): PassengerStepEvents {
    const ev: PassengerStepEvents = {
      boarded: [],
      approachingWarnings: [],
      needToStopPrompts: [],
      droppedOff: [],
      fullRejections: [],
    };

    // 1. Animate 3D passengers walking off after getting dropped at a stopped tirri
    for (let i = this.exiting.length - 1; i >= 0; i--) {
      const ex = this.exiting[i];
      ex.age += dt;
      if (ex.age >= ex.maxAge) {
        this.group.remove(ex.mesh);
        this.exiting.splice(i, 1);
        continue;
      }

      const walkRate = ex.age < 0.35 ? 2.2 : 2.8;
      const dist = ex.targetLat - ex.lat;
      if (Math.abs(dist) > 0.1) {
        ex.lat += Math.sign(dist) * Math.min(Math.abs(dist), walkRate * dt);
      }

      const hopY =
        ex.age < 0.32
          ? Math.sin((ex.age / 0.32) * Math.PI) * 0.55
          : Math.abs(Math.sin(timeSec * 10 + ex.hopPhase)) * 0.08;
      const stride = Math.sin(timeSec * 11 + ex.hopPhase) * 0.45;
      ex.leftLeg.rotation.x = stride;
      ex.rightLeg.rotation.x = -stride;
      ex.arm.rotation.z = -2.3 + Math.sin(timeSec * 12) * 0.4;

      const pos = trackToWorld(ex.s, ex.lat);
      ex.mesh.position.set(pos.x, pos.y + hopY, pos.z);
      ex.mesh.rotation.y = -pos.sample.heading + (ex.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    }

    // 2. Waiting roadside passengers
    for (const p of this.waiting) {
      if (p.boarded) continue;
      if (p.fullShoutCooldown > 0) p.fullShoutCooldown = Math.max(0, p.fullShoutCooldown - dt);

      p.arm.rotation.z = -0.45 + Math.sin(timeSec * 8.5 + p.id) * 0.42;
      const beacon = p.mesh.children[p.mesh.children.length - 1];
      if (beacon) {
        beacon.rotation.y = timeSec * 2.4;
        beacon.position.y = 2.45 + Math.sin(timeSec * 4 + p.id) * 0.16;
      }

      if (!isRacing) continue;

      const ds = Math.abs(p.s - playerS);
      const dLat = Math.abs(p.lat - playerLat);

      if (this.onboard.length < MAX_TIRRI_PASSENGERS) {
        if (ds < 4.0 && dLat < 3.4) {
          p.boarded = true;
          p.mesh.visible = false;
          this.onboard.push({
            id: p.id,
            name: p.name,
            shirtColor: p.shirtColor,
            shirtHex: p.shirtHex,
            fare: p.fare,
            destStop: p.destStop,
            warnedRokKe: false,
            needStopCooldown: 0,
          });
          const pos = trackToWorld(p.s, p.lat);
          ev.boarded.push({
            name: p.name,
            fare: p.fare,
            destName: p.destStop.name,
            destShort: p.destStop.shortCode,
            hindiAsk: p.hindiAsk,
            hinglishAsk: p.hinglishAsk,
            x: pos.x,
            y: pos.y + 0.8,
            z: pos.z,
          });
        }
      } else {
        const haltedInFront = Math.abs(playerSpeed) < 3.2 && ds < 6.4 && dLat < 5.0;
        if (haltedInFront && p.fullShoutCooldown <= 0) {
          p.fullShoutCooldown = 3.2;
          const pos = trackToWorld(p.s, p.lat);
          ev.fullRejections.push({ name: p.name, x: pos.x, y: pos.y + 2.1, z: pos.z });
        }
      }
    }

    // 3. Pre-stop "भैया रोक के चलना!" warning ~55m ahead of ANY onboard passenger's destination!
    if (isRacing && this.onboard.length > 0) {
      const playerPos = trackToWorld(playerS, playerLat);
      for (const rider of this.onboard) {
        if (rider.needStopCooldown > 0) {
          rider.needStopCooldown = Math.max(0, rider.needStopCooldown - dt);
        }
        const distAhead = rider.destStop.s - playerS;
        if (!rider.warnedRokKe && distAhead <= 56 && distAhead > 10) {
          rider.warnedRokKe = true;
          ev.approachingWarnings.push({
            name: rider.name,
            destName: rider.destStop.name,
            destShort: rider.destStop.shortCode,
            x: playerPos.x,
            y: playerPos.y + 2.35,
            z: playerPos.z,
          });
        }
      }
    }

    // 4. Destination Drop-Off: PASSENGERS ONLY LEAVE ONCE THE RICKSHAW ACTUALLY STOPS (< 4 km/h)!
    if (isRacing && this.onboard.length > 0) {
      const isRickshawStopped = Math.abs(playerSpeed) < 1.1; // < ~4 km/h

      for (const zone of this.standZones) {
        const ds = Math.abs(zone.stop.s - playerS);
        const dLat = Math.abs(zone.lat - playerLat);
        if (ds > 13.0 || dLat > 7.2) continue;

        const matching = this.onboard.filter((p) => p.destStop.id === zone.stop.id);
        if (matching.length === 0) continue;

        if (!isRickshawStopped) {
          // Rickshaw is still moving -> DO NOT let passengers jump out! Shout to stop first!
          const caller = matching.find((m) => m.needStopCooldown <= 0);
          if (caller) {
            caller.needStopCooldown = 1.8;
            const playerPos = trackToWorld(playerS, playerLat);
            ev.needToStopPrompts.push({
              name: caller.name,
              destShort: zone.stop.shortCode,
              x: playerPos.x,
              y: playerPos.y + 2.35,
              z: playerPos.z,
            });
          }
          continue;
        }

        // Rickshaw is STOPPED cleanly at the passenger's destination -> let them step off!
        this.onboard = this.onboard.filter((p) => p.destStop.id !== zone.stop.id);
        let fareEarned = 0;
        const names: string[] = [];
        for (let idx = 0; idx < matching.length; idx++) {
          const rider = matching[idx];
          fareEarned += rider.fare;
          names.push(rider.name);
          this.spawnExitingPassenger(
            rider.shirtColor,
            playerS + idx * 0.75,
            playerLat + zone.stop.side * 0.9,
            zone.stop.side
          );
        }

        this.deliveredCount += matching.length;
        this.totalFareEarned += fareEarned;

        const pos = trackToWorld(zone.stop.s, zone.lat);
        ev.droppedOff.push({
          names,
          count: matching.length,
          fareEarned,
          standName: zone.stop.name,
          standShort: zone.stop.shortCode,
          x: pos.x,
          y: pos.y + 1.1,
          z: pos.z,
        });
      }
    }

    void PHYSICS.TRACK_LENGTH;
    return ev;
  }

  dispose(): void {
    this.extraTextures.forEach((t) => t.dispose());
  }
}
