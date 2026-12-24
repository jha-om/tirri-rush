import * as THREE from 'three';
import { DELHI_STOPS, DTC_BUS_STOPS, PALETTE, PHYSICS, type BusStopDef } from './constants';
import { SeededRng } from './rng';
import { createContactShadowMesh } from './pbrMaps';
import { createAutoPaintMat, createGlassMat, createHdrEmissiveMat, createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import { TirriRig } from './tirriMesh';
import { sampleTrack, trackToWorld } from './track';
import type { TrackHazard } from './types';

export type TrafficKind =
  | 'rival_tirri'
  | 'dtc_bus'
  | 'wrong_suv'
  | 'auto'
  | 'delivery_scooter'
  | 'cow'
  | 'dog';

type BusStopPhase = 'cruising' | 'pulling_in' | 'boarding' | 'departing';
type TirriSawaariPhase = 'cruising' | 'pulling_in' | 'loading' | 'dropping';

export interface RoadActor {
  id: number;
  kind: TrafficKind;
  isRacer?: boolean;
  mesh: THREE.Group;
  rig?: TirriRig;
  s: number;
  lat: number;
  homeLat: number;
  targetLat: number;
  latVel: number;
  visualYaw: number;
  commitUntilS: number | null;
  laneDecisionCooldown: number;
  baseSpeed: number;
  speed: number;
  radius: number;
  halfLen: number;
  halfWidth: number;
  visualHalfWidth: number;
  blasted: boolean;
  blastVy: number;
  blastVlat: number;
  blastSpinX: number;
  blastSpinZ: number;
  yOffset: number;
  hitCooldown: number;
  closeCallAwarded: boolean;
  honkedTimer: number;
  dodgeBeepCooldown: number;
  hornBehindCooldown: number;
  highBeamMats?: THREE.MeshStandardMaterial[];
  barked?: boolean;
  // DTC Bus Stop Boarding State
  busStopPhase?: BusStopPhase;
  activeStopId?: string | null;
  boardingTimer?: number;
  visitedStops?: Set<string>;
  busDoorMesh?: THREE.Mesh;
  busBlinkMats?: THREE.MeshStandardMaterial[];
  busBoardingSign?: THREE.Mesh;
  busRiders?: THREE.Mesh[];
  busRiderCount?: number;
  // AI E-Rickshaw Sawaari Pickup & Drop-off State
  tirriPhase?: TirriSawaariPhase;
  tirriStopTimer?: number;
  tirriTargetCommuterId?: number | null;
  tirriTargetStopId?: string | null;
  tirriPassengerColors?: number[];
  tirriVisitedStops?: Set<string>;
}

interface BusStopCommuter {
  id: number;
  stop: BusStopDef;
  slotIdx: number;
  baseS: number;
  baseLat: number;
  s: number;
  lat: number;
  state: 'waiting' | 'boarding' | 'boarded';
  boardingBusId: number | null;
  respawnTimer: number;
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  arm: THREE.Mesh;
}

/** Roadside waiting passengers dedicated to AI e-rickshaws (so AI tirris carry real visible sawaari!). */
interface AiTirriCommuter {
  id: number;
  s: number;
  baseLat: number;
  lat: number;
  side: 1 | -1;
  shirtColor: number;
  state: 'waiting' | 'boarding' | 'boarded';
  claimedByActorId: number | null;
  respawnTimer: number;
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  arm: THREE.Mesh;
}

interface AiExitingRider {
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  arm: THREE.Mesh;
  s: number;
  lat: number;
  targetLat: number;
  age: number;
}

export interface StreetPedestrian {
  id: number;
  s: number;
  baseLat: number;
  lat: number;
  side: 1 | -1;
  walkDir: 1 | -1;
  walkSpeed: number;
  shoutTimer: number;
  mesh: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
}

export interface SolidPushResolution {
  newS: number;
  newLat: number;
  maxForwardSpeed: number | null;
  yawImpulse: number;
  actor: RoadActor;
  isNewImpact: boolean;
  impactX: number;
  impactY: number;
  impactZ: number;
  axis: 's' | 'lat';
}

export interface AiHornEvent {
  hornKind: 'bus' | 'suv' | 'auto';
  speaker: string;
  x: number;
  y: number;
  z: number;
}

export interface AiStepEvents {
  closeCalls: number;
  dogBarks: number;
  passingBeeps: number;
  aiHorns: AiHornEvent[];
  collisions: SolidPushResolution[];
}

const PLAYER_HALF_LEN = 1.12;
const PLAYER_HALF_W = 0.64;

export class DelhiTrafficSystem {
  readonly group = new THREE.Group();
  readonly actors: RoadActor[] = [];
  readonly pedestrians: StreetPedestrian[] = [];
  private readonly busCommuters: BusStopCommuter[] = [];
  private readonly aiTirriCommuters: AiTirriCommuter[] = [];
  private readonly aiExitingRiders: AiExitingRider[] = [];
  private readonly textures: ProceduralTextureBundle;
  private nextId = 1;

  constructor(textures: ProceduralTextureBundle) {
    this.textures = textures;
    this.populateAllActors();
    this.populateBusStopCommuters();
    this.populateAiTirriCommuters();
    this.populateStreetPedestrians();
  }

  reset(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.actors.length = 0;
    this.pedestrians.length = 0;
    this.busCommuters.length = 0;
    this.aiTirriCommuters.length = 0;
    this.aiExitingRiders.length = 0;
    this.nextId = 1;
    this.populateAllActors();
    this.populateBusStopCommuters();
    this.populateAiTirriCommuters();
    this.populateStreetPedestrians();
  }

  getTotalCows(): number {
    return this.actors.filter((a) => a.kind === 'cow').length;
  }

  private getStrictBounds(
    visualHalfW: number,
    roadHalfWidth: number,
    extraPad = 0.32
  ): { min: number; max: number } {
    const usable = Math.max(0.5, roadHalfWidth - (visualHalfW + extraPad));
    return { min: -usable, max: usable };
  }

  private clampToAsphalt(lat: number, visualHalfW: number, roadHalfWidth: number): number {
    const b = this.getStrictBounds(visualHalfW, roadHalfWidth);
    return Math.max(b.min, Math.min(b.max, lat));
  }

  hasScooterTargetAhead(playerS: number, playerLat: number): boolean {
    for (const a of this.actors) {
      if (a.blasted || a.kind === 'cow' || a.kind === 'dog') continue;
      const ds = a.s - playerS;
      if (ds > 2 && ds < 46 && Math.abs(a.lat - playerLat) < 4.5) {
        return true;
      }
    }
    return false;
  }

  triggerNearestPedestrianCowReaction(cowS: number, cowLat: number): { x: number; y: number; z: number } {
    let best: StreetPedestrian | null = null;
    let bestDist = Infinity;
    for (const ped of this.pedestrians) {
      const d = Math.abs(ped.s - cowS);
      if (d < bestDist) {
        bestDist = d;
        best = ped;
      }
    }
    if (best && bestDist < 70) {
      best.shoutTimer = 2.2;
      const pos = trackToWorld(best.s, best.lat);
      return { x: pos.x, y: pos.y + 2.2, z: pos.z };
    }
    const fallback = trackToWorld(cowS, cowLat);
    return { x: fallback.x, y: fallback.y + 2.2, z: fallback.z };
  }

  private populateAllActors(): void {
    const rng = new SeededRng(PHYSICS.TRACK_SEED + 777);

    // 1. EIGHT AI E-RICKSHAWS across Delhi (3 Racing Rivals + 5 Local Sawaari E-Rickshaws = 9 total with player!)
    //    All 8 visibly pick up roadside passengers, seat them on their rear benches, and drop them at Metro stops!
    const tirriFleet: Array<{
      s: number;
      lat: number;
      color: number;
      tarp: number;
      speed: number;
      isRacer: boolean;
      initialRiders: number[];
    }> = [
      // 3 Competitive Racers spaced generously ahead so launch runway (s=0..45) is wide open!
      { s: 46, lat: -2.2, color: 0xc9382b, tarp: 0xf4c430, speed: 14.2, isRacer: true, initialRiders: [0x2980b9] },
      { s: 94, lat: 2.4, color: 0x2a7c8a, tarp: 0xf7f3ea, speed: 14.9, isRacer: true, initialRiders: [0xe67e22, 0x27ae60] },
      { s: 142, lat: -1.1, color: 0x8d5a2b, tarp: 0xf5be2e, speed: 15.6, isRacer: true, initialRiders: [0xd63031] },
      // 5 Local Delhi Sawaari E-Rickshaws operating across all 4 sectors (starting past opening stretch)
      { s: 228, lat: 2.5, color: 0x1f5fa8, tarp: 0xf4c430, speed: 11.4, isRacer: false, initialRiders: [0xf4c430] },
      { s: 345, lat: 3.1, color: 0x197a4b, tarp: 0xf5be2e, speed: 11.8, isRacer: false, initialRiders: [0xd63031, 0x1f5fa8] },
      { s: 565, lat: -2.0, color: 0xd99116, tarp: 0xb82e2e, speed: 11.6, isRacer: false, initialRiders: [0x27ae60] },
      { s: 825, lat: 2.9, color: 0x23648a, tarp: 0xf7f3ea, speed: 12.2, isRacer: false, initialRiders: [0xe67e22, 0x8e44ad] },
      { s: 1085, lat: 2.6, color: 0xb83b2b, tarp: 0xf4c430, speed: 11.9, isRacer: false, initialRiders: [0x2980b9] },
    ];

    for (const tc of tirriFleet) {
      const rig = new TirriRig(this.textures, 'badmash-blue', {
        isRival: true,
        hasSpoiler: tc.isRacer,
        rivalColor: tc.color,
        rivalTarp: tc.tarp,
      });
      rig.setPassengerColors(tc.initialRiders);
      const hw = sampleTrack(tc.s).halfWidth;
      this.registerActor({
        kind: 'rival_tirri',
        isRacer: tc.isRacer,
        mesh: rig.root,
        rig,
        s: tc.s,
        lat: this.clampToAsphalt(tc.lat, 0.78, hw),
        baseSpeed: tc.speed,
        radius: 1.3,
        halfLen: 1.32,
        halfWidth: 0.72,
        visualHalfWidth: 0.78,
        initialPassengerColors: tc.initialRiders,
      });
    }

    // 2. 4 Well-Spaced DTC Buses (one per sector, each stopping at its left-side DTC Bus Queue Shelter!)
    const busSpawns: Array<{ s: number; lat: number; green?: boolean; speed: number }> = [
      { s: 106, lat: -3.9, speed: 8.6 },
      { s: 320, lat: -3.8, green: true, speed: 8.8 },
      { s: 555, lat: -3.9, speed: 8.5 },
      { s: 1135, lat: -3.7, green: true, speed: 8.7 },
    ];
    for (const b of busSpawns) {
      const hw = sampleTrack(b.s).halfWidth;
      const safeLat = this.clampToAsphalt(b.lat, 1.44, hw);
      const built = this.createDtcBusMesh(Boolean(b.green));
      this.registerActor({
        kind: 'dtc_bus',
        mesh: built.mesh,
        s: b.s,
        lat: safeLat,
        baseSpeed: b.speed,
        radius: 2.4,
        halfLen: 4.25,
        halfWidth: 1.32,
        visualHalfWidth: 1.44,
        busDoorMesh: built.doorMesh,
        busBlinkMats: built.blinkMats,
        busBoardingSign: built.boardingSign,
        busRiders: built.riderMeshes,
      });
    }

    // 3. 4 Well-Spaced Wrong-Side White SUVs in dedicated right lane
    const suvSpawns = [
      { s: 300, lat: 3.1 },
      { s: 615, lat: 3.9 },
      { s: 895, lat: 4.0 },
      { s: 1210, lat: 3.6 },
    ];
    for (const suv of suvSpawns) {
      const hw = sampleTrack(suv.s).halfWidth;
      const { mesh, beamMats } = this.createWrongSideSuvMesh();
      this.registerActor({
        kind: 'wrong_suv',
        mesh,
        s: suv.s,
        lat: this.clampToAsphalt(suv.lat, 1.12, hw),
        baseSpeed: -10.2,
        radius: 1.7,
        halfLen: 2.25,
        halfWidth: 1.02,
        visualHalfWidth: 1.12,
        highBeamMats: beamMats,
      });
    }

    // 4. Green-Yellow Delhi Autos placed cleanly in right cruising lane (+2.4m, clear of center barricades!)
    for (let s = 185; s < 1260; s += rng.range(190, 235)) {
      const sample = sampleTrack(s);
      const laneLat = 2.45;
      this.registerActor({
        kind: 'auto',
        mesh: this.createAutoMesh(),
        s,
        lat: this.clampToAsphalt(laneLat, 0.78, sample.halfWidth),
        baseSpeed: rng.range(10.0, 11.4),
        radius: 1.25,
        halfLen: 1.25,
        halfWidth: 0.72,
        visualHalfWidth: 0.78,
      });
    }

    // 5. Delivery Scooters in clean inner-left lane (-2.2m)
    for (let s = 235; s < 1240; s += rng.range(215, 265)) {
      const sample = sampleTrack(s);
      const laneLat = -2.2;
      this.registerActor({
        kind: 'delivery_scooter',
        mesh: this.createDeliveryScooterMesh(),
        s,
        lat: this.clampToAsphalt(laneLat, 0.56, sample.halfWidth),
        baseSpeed: 13.0,
        radius: 0.95,
        halfLen: 0.95,
        halfWidth: 0.5,
        visualHalfWidth: 0.56,
      });
    }

    // 6. Sacred Cows
    const cowSpawns = [
      { s: 206, lat: 1.2 },
      { s: 318, lat: 0.5 },
      { s: 525, lat: 1.4 },
      { s: 735, lat: 0.4 },
      { s: 1170, lat: 1.2 },
    ];
    for (const c of cowSpawns) {
      this.registerActor({
        kind: 'cow',
        mesh: this.createCowMesh(),
        s: c.s,
        lat: c.lat,
        baseSpeed: 0.45,
        radius: 1.2,
        halfLen: 1.12,
        halfWidth: 0.6,
        visualHalfWidth: 0.64,
      });
    }

    const dogSpawns = [92, 286, 558, 1140];
    for (let i = 0; i < dogSpawns.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sample = sampleTrack(dogSpawns[i]);
      this.registerActor({
        kind: 'dog',
        mesh: this.createStrayDogMesh(),
        s: dogSpawns[i],
        lat: side * (sample.halfWidth + 1.2),
        baseSpeed: 1.6,
        radius: 0.6,
        halfLen: 0.6,
        halfWidth: 0.35,
        visualHalfWidth: 0.38,
      });
    }

    this.syncActorTransforms(0.016, 0);
  }

  private populateBusStopCommuters(): void {
    const shirtPalette = [0x1f5fa8, 0xe67e22, 0xd63031, 0x197a4b, 0xf4c430, 0x7d5a3b];
    let cid = 1;
    for (const stop of DTC_BUS_STOPS) {
      const sample = sampleTrack(stop.s);
      for (let slot = 0; slot < 3; slot++) {
        const baseS = stop.s - 2.0 + slot * 1.9;
        const baseLat = stop.side * (sample.halfWidth + 1.55);
        const built = this.createCommuterFigureMesh(shirtPalette[(cid + slot) % shirtPalette.length], false);
        const pos = trackToWorld(baseS, baseLat);
        built.mesh.position.set(pos.x, pos.y, pos.z);
        built.mesh.rotation.y = -pos.sample.heading + (stop.side < 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        this.group.add(built.mesh);

        this.busCommuters.push({
          id: cid++,
          stop,
          slotIdx: slot,
          baseS,
          baseLat,
          s: baseS,
          lat: baseLat,
          state: 'waiting',
          boardingBusId: null,
          respawnTimer: 0,
          mesh: built.mesh,
          leftLeg: built.leftLeg,
          rightLeg: built.rightLeg,
          arm: built.arm,
        });
      }
    }
  }

  /** Spawns 12 waving roadside commuters specifically for the 8 AI e-rickshaws to stop and pick up! */
  private populateAiTirriCommuters(): void {
    const spots: Array<{ s: number; side: 1 | -1; color: number }> = [
      { s: 196, side: 1, color: 0xe67e22 },
      { s: 274, side: 1, color: 0x2980b9 },
      { s: 332, side: 1, color: 0xd63031 },
      { s: 378, side: 1, color: 0x27ae60 },
      { s: 492, side: 1, color: 0xf4c430 },
      { s: 610, side: 1, color: 0x8e44ad },
      { s: 748, side: 1, color: 0x16a085 },
      { s: 865, side: 1, color: 0xc0392b },
      { s: 942, side: 1, color: 0x1f5fa8 },
      { s: 1055, side: 1, color: 0xd99116 },
      { s: 1125, side: 1, color: 0x197a4b },
      { s: 1192, side: 1, color: 0xe67e22 },
    ];

    let id = 1;
    for (const sp of spots) {
      const sample = sampleTrack(sp.s);
      const baseLat = sp.side * (sample.halfWidth + 0.55);
      const built = this.createCommuterFigureMesh(sp.color, true);
      const pos = trackToWorld(sp.s, baseLat);
      built.mesh.position.set(pos.x, pos.y, pos.z);
      built.mesh.rotation.y = -pos.sample.heading + Math.PI * 0.5;
      this.group.add(built.mesh);

      this.aiTirriCommuters.push({
        id: id++,
        s: sp.s,
        baseLat,
        lat: baseLat,
        side: sp.side,
        shirtColor: sp.color,
        state: 'waiting',
        claimedByActorId: null,
        respawnTimer: 0,
        mesh: built.mesh,
        leftLeg: built.leftLeg,
        rightLeg: built.rightLeg,
        arm: built.arm,
      });
    }
  }

  private populateStreetPedestrians(): void {
    const rng = new SeededRng(PHYSICS.TRACK_SEED + 303);
    const shirtPalette = [0xd63031, 0x1f5fa8, 0xf4c430, 0x197a4b, 0xff8c1a, 0xe8dfd1, 0x7d5a3b];
    const pedPositions: Array<{ s: number; side: 1 | -1 }> = [
      { s: 34, side: 1 }, { s: 76, side: -1 }, { s: 158, side: 1 }, { s: 175, side: -1 },
      { s: 266, side: -1 }, { s: 308, side: -1 }, { s: 328, side: -1 }, { s: 392, side: 1 },
      { s: 512, side: 1 }, { s: 536, side: -1 }, { s: 625, side: 1 }, { s: 726, side: -1 },
      { s: 742, side: 1 }, { s: 860, side: 1 }, { s: 1030, side: 1 }, { s: 1158, side: 1 },
      { s: 1212, side: -1 }, { s: 1295, side: 1 },
    ];

    let pid = 1;
    for (let i = 0; i < pedPositions.length; i++) {
      const { s, side } = pedPositions[i];
      const sample = sampleTrack(s);
      const baseLat = side * (sample.halfWidth + 1.95);
      const shirtColor = shirtPalette[i % shirtPalette.length];
      const { mesh, leftArm, rightArm } = this.createPedestrianMesh(shirtColor);
      const pos = trackToWorld(s, baseLat);
      mesh.position.set(pos.x, pos.y, pos.z);
      this.group.add(mesh);

      this.pedestrians.push({
        id: pid++,
        s,
        baseLat,
        lat: baseLat,
        side,
        walkDir: rng.next() > 0.5 ? 1 : -1,
        walkSpeed: rng.range(0.9, 1.55),
        shoutTimer: 0,
        mesh,
        leftArm,
        rightArm,
      });
    }
  }

  private registerActor(cfg: {
    kind: TrafficKind;
    isRacer?: boolean;
    mesh: THREE.Group;
    rig?: TirriRig;
    s: number;
    lat: number;
    baseSpeed: number;
    radius: number;
    halfLen: number;
    halfWidth: number;
    visualHalfWidth: number;
    highBeamMats?: THREE.MeshStandardMaterial[];
    busDoorMesh?: THREE.Mesh;
    busBlinkMats?: THREE.MeshStandardMaterial[];
    busBoardingSign?: THREE.Mesh;
    busRiders?: THREE.Mesh[];
    initialPassengerColors?: number[];
  }): void {
    const actor: RoadActor = {
      id: this.nextId++,
      kind: cfg.kind,
      isRacer: cfg.isRacer,
      mesh: cfg.mesh,
      rig: cfg.rig,
      s: cfg.s,
      lat: cfg.lat,
      homeLat: cfg.lat,
      targetLat: cfg.lat,
      latVel: 0,
      visualYaw: 0,
      commitUntilS: null,
      laneDecisionCooldown: 0,
      baseSpeed: cfg.baseSpeed,
      speed: cfg.baseSpeed,
      radius: cfg.radius,
      halfLen: cfg.halfLen,
      halfWidth: cfg.halfWidth,
      visualHalfWidth: cfg.visualHalfWidth,
      blasted: false,
      blastVy: 0,
      blastVlat: 0,
      blastSpinX: 0,
      blastSpinZ: 0,
      yOffset: 0,
      hitCooldown: 0,
      closeCallAwarded: false,
      honkedTimer: 0,
      dodgeBeepCooldown: 0,
      hornBehindCooldown: 0,
      highBeamMats: cfg.highBeamMats,
      barked: false,
      busStopPhase: cfg.kind === 'dtc_bus' ? 'cruising' : undefined,
      activeStopId: null,
      boardingTimer: 0,
      visitedStops: cfg.kind === 'dtc_bus' ? new Set<string>() : undefined,
      busDoorMesh: cfg.busDoorMesh,
      busBlinkMats: cfg.busBlinkMats,
      busBoardingSign: cfg.busBoardingSign,
      busRiders: cfg.busRiders,
      busRiderCount: cfg.kind === 'dtc_bus' ? 2 : 0,
      tirriPhase: cfg.kind === 'rival_tirri' ? 'cruising' : undefined,
      tirriStopTimer: 0,
      tirriTargetCommuterId: null,
      tirriTargetStopId: null,
      tirriPassengerColors: cfg.initialPassengerColors ? [...cfg.initialPassengerColors] : [],
      tirriVisitedStops: cfg.kind === 'rival_tirri' ? new Set<string>() : undefined,
    };
    this.actors.push(actor);
    this.group.add(cfg.mesh);
  }

  applyHornScatter(playerS: number, playerLat: number): number {
    let affected = 0;
    for (const a of this.actors) {
      if (a.blasted || a.kind === 'dtc_bus') continue;
      const ds = a.s - playerS;
      if (ds < -6 || ds > 42) continue;

      const sample = sampleTrack(a.s);
      const bounds = this.getStrictBounds(a.visualHalfWidth, sample.halfWidth);
      const awaySign = a.lat >= playerLat ? 1 : -1;

      if (a.kind === 'cow') {
        a.targetLat = Math.max(bounds.min, Math.min(bounds.max, awaySign * (sample.halfWidth - 1.1)));
        a.honkedTimer = 3.2;
        affected += 1;
      } else if (a.kind === 'auto') {
        const nextL = Math.max(bounds.min, Math.min(bounds.max, a.lat + awaySign * 2.0));
        a.targetLat = nextL;
        a.homeLat = nextL;
        a.honkedTimer = 2.4;
        affected += 1;
      } else if (a.kind === 'dog') {
        a.targetLat = Math.sign(a.lat || 1) * (sample.halfWidth + 2.1);
        a.honkedTimer = 2.0;
        affected += 1;
      } else if (a.kind === 'rival_tirri' || a.kind === 'delivery_scooter') {
        if (a.tirriPhase === 'loading' || a.tirriPhase === 'dropping') continue;
        const nextL = Math.max(bounds.min, Math.min(bounds.max, a.lat + awaySign * 1.4));
        a.targetLat = nextL;
        a.homeLat = nextL;
        a.honkedTimer = 1.2;
        affected += 1;
      }
    }

    for (const ped of this.pedestrians) {
      if (Math.abs(ped.s - playerS) < 28) {
        ped.lat = ped.baseLat + ped.side * 0.7;
      }
    }
    return affected;
  }

  blastActor(actor: RoadActor): { x: number; y: number; z: number } {
    const pos = trackToWorld(actor.s, actor.lat);
    if (actor.kind === 'dtc_bus') {
      const sample = sampleTrack(actor.s);
      const bounds = this.getStrictBounds(actor.visualHalfWidth, sample.halfWidth);
      const shoveSide = actor.lat >= 0 ? -1 : 1;
      const nextL = Math.max(bounds.min, Math.min(bounds.max, actor.lat + shoveSide * 1.6));
      actor.targetLat = nextL;
      actor.homeLat = nextL;
      actor.speed *= 0.45;
      actor.hitCooldown = 1.4;
      actor.busStopPhase = 'cruising';
      actor.activeStopId = null;
      return { x: pos.x, y: pos.y + 1.4, z: pos.z };
    }

    actor.blasted = true;
    actor.blastVy = 13.5;
    actor.blastVlat = (actor.lat >= 0 ? 1 : -1) * 7.5;
    actor.blastSpinX = 8.5;
    actor.blastSpinZ = 9.5;
    return { x: pos.x, y: pos.y + 0.9, z: pos.z };
  }

  shoveActorWithBullbar(actor: RoadActor, playerLat: number): void {
    const sample = sampleTrack(actor.s);
    const bounds = this.getStrictBounds(actor.visualHalfWidth, sample.halfWidth);
    const away = actor.lat >= playerLat ? 1 : -1;
    const pushed = Math.max(bounds.min, Math.min(bounds.max, actor.lat + away * 2.0));
    actor.targetLat = pushed;
    actor.homeLat = pushed;
    actor.speed *= 0.55;
    actor.hitCooldown = 1.2;
  }

  getRacePosition(playerS: number): { position: number; total: number } {
    let ahead = 0;
    let totalRacers = 0;
    for (const a of this.actors) {
      if (a.kind !== 'rival_tirri' || !a.isRacer) continue;
      totalRacers += 1;
      if (!a.blasted && a.s > playerS) ahead += 1;
    }
    return { position: ahead + 1, total: totalRacers + 1 };
  }

  /** Spawns a visible 3D passenger hopping out of an AI e-rickshaw at a Metro Station! */
  private spawnAiExitingRider(shirtColor: number, startS: number, startLat: number, side: 1 | -1): void {
    const built = this.createCommuterFigureMesh(shirtColor, false);
    this.group.add(built.mesh);
    const sample = sampleTrack(startS);
    this.aiExitingRiders.push({
      mesh: built.mesh,
      leftLeg: built.leftLeg,
      rightLeg: built.rightLeg,
      arm: built.arm,
      s: startS,
      lat: startLat,
      targetLat: side * (sample.halfWidth + 4.0),
      age: 0,
    });
  }

  /**
   * AI E-Rickshaw Sawaari State Machine:
   *  - Pulls smoothly to the right curb for waiting AI commuters, loads them visibly onto its rear benches
   *  - Pulls into Metro Station drop-off bays to let 1-2 seated passengers visibly walk off toward the gate!
   */
  private updateAiTirriSawaari(
    a: RoadActor,
    dt: number,
    roadHalfWidth: number
  ): boolean {
    if (a.kind !== 'rival_tirri' || !a.tirriPassengerColors || !a.tirriVisitedStops) return false;
    const bounds = this.getStrictBounds(a.visualHalfWidth, roadHalfWidth);

    // 1. Scan for upcoming Metro Station drop-off OR waiting AI commuter pickup
    if (a.tirriPhase === 'cruising' || !a.tirriPhase) {
      // Check Metro Station drop-off (EXCLUSIVE lock: never let 2 AI tirris pile into the same stop!)
      if (a.tirriPassengerColors.length > 0) {
        for (const stop of DELHI_STOPS) {
          if (!stop.isMetro || a.tirriVisitedStops.has(stop.id)) continue;
          const dist = stop.s - a.s;
          if (dist > 6 && dist < 32) {
            const stopBusy = this.actors.some(
              (other) =>
                other.id !== a.id &&
                !other.blasted &&
                ((other.tirriTargetStopId === stop.id && other.tirriPhase !== 'cruising') ||
                  (Math.abs(other.s - stop.s) < 9.5 && other.lat > roadHalfWidth - 3.6))
            );
            if (!stopBusy) {
              a.tirriPhase = 'pulling_in';
              a.tirriTargetStopId = stop.id;
              a.tirriTargetCommuterId = null;
              break;
            }
          }
        }
      }

      // Otherwise check waiting roadside AI commuters if seats available (< 4) and curb is clear
      if (a.tirriPhase === 'cruising' && a.tirriPassengerColors.length < 4) {
        for (const comm of this.aiTirriCommuters) {
          if (comm.state !== 'waiting') continue;
          const dist = comm.s - a.s;
          if (dist > 6 && dist < 30) {
            const curbBusy = this.actors.some(
              (other) =>
                other.id !== a.id &&
                !other.blasted &&
                Math.abs(other.s - comm.s) < 9.0 &&
                Math.abs(other.lat - comm.side * (roadHalfWidth - 1.5)) < 2.4
            );
            if (!curbBusy) {
              comm.state = 'boarding';
              comm.claimedByActorId = a.id;
              a.tirriPhase = 'pulling_in';
              a.tirriTargetCommuterId = comm.id;
              a.tirriTargetStopId = null;
              break;
            }
          }
        }
      }
    }

    // 2. Smooth pull-in toward curb stop (with live forward collision check so we NEVER ram another vehicle!)
    if (a.tirriPhase === 'pulling_in') {
      let targetS: number | null = null;
      let curbLat = bounds.max - 0.15;

      if (a.tirriTargetStopId) {
        const stop = DELHI_STOPS.find((st) => st.id === a.tirriTargetStopId);
        if (stop) {
          targetS = stop.s;
          curbLat = stop.side > 0 ? bounds.max - 0.25 : bounds.min + 0.25;
        }
      } else if (a.tirriTargetCommuterId !== null) {
        const comm = this.aiTirriCommuters.find((c) => c.id === a.tirriTargetCommuterId);
        if (comm && comm.state === 'boarding') {
          targetS = comm.s;
          curbLat = comm.side > 0 ? bounds.max - 0.2 : bounds.min + 0.2;
        }
      }

      if (targetS === null) {
        a.tirriPhase = 'cruising';
        return false;
      }

      // Abort pull-in cleanly if another vehicle blocks the path ahead instead of colliding!
      const pathBlocked = this.actors.some((other) => {
        if (other.id === a.id || other.blasted || other.kind === 'dog') return false;
        const ahead = other.s - a.s;
        if (ahead < -1.0 || ahead > 12.0) return false;
        const laneConflict =
          Math.abs(other.lat - a.lat) < a.visualHalfWidth + other.visualHalfWidth + 0.65 ||
          Math.abs(other.lat - curbLat) < a.visualHalfWidth + other.visualHalfWidth + 0.65;
        return laneConflict;
      });

      if (pathBlocked) {
        if (a.tirriTargetCommuterId !== null) {
          const comm = this.aiTirriCommuters.find((c) => c.id === a.tirriTargetCommuterId);
          if (comm && comm.claimedByActorId === a.id) {
            comm.state = 'waiting';
            comm.claimedByActorId = null;
          }
        }
        a.tirriPhase = 'cruising';
        a.tirriTargetStopId = null;
        a.tirriTargetCommuterId = null;
        return false;
      }

      const dist = targetS - a.s;
      a.targetLat = curbLat;
      const desiredSpd = dist > 10 ? Math.min(a.baseSpeed, 9.0) : Math.max(1.8, dist * 0.65);
      a.speed += (desiredSpd - a.speed) * Math.min(1, 5.0 * dt);
      a.s += a.speed * dt;
      this.stepLateralKinematic(a, dt, roadHalfWidth, true);

      if (dist <= 1.2) {
        a.speed = 0;
        a.latVel = 0;
        if (a.tirriTargetStopId) {
          a.tirriPhase = 'dropping';
          a.tirriStopTimer = 1.6;
          a.tirriVisitedStops.add(a.tirriTargetStopId);
          // Drop off 1-2 passengers visibly walking to the Metro gate!
          const dropCount = Math.min(a.tirriPassengerColors.length, a.tirriPassengerColors.length >= 3 ? 2 : 1);
          for (let d = 0; d < dropCount; d++) {
            const popped = a.tirriPassengerColors.pop();
            if (popped !== undefined) {
              this.spawnAiExitingRider(popped, a.s + d * 0.7, a.lat + 0.8, 1);
            }
          }
          a.rig?.setPassengerColors(a.tirriPassengerColors);
        } else {
          a.tirriPhase = 'loading';
          a.tirriStopTimer = 1.8;
        }
      }
      return true;
    }

    // 3. Loading a roadside commuter (wait briefly until commuter walks in or timer finishes)
    if (a.tirriPhase === 'loading') {
      a.speed = 0;
      a.latVel = 0;
      a.tirriStopTimer = Math.max(0, (a.tirriStopTimer ?? 0) - dt);
      const comm = this.aiTirriCommuters.find((c) => c.id === a.tirriTargetCommuterId);
      if (!comm || comm.state === 'boarded' || a.tirriStopTimer <= 0) {
        // Ensure commuter boards cleanly if timer finished
        if (comm && comm.state === 'boarding') {
          comm.state = 'boarded';
          comm.respawnTimer = 16;
          comm.mesh.visible = false;
          if (a.tirriPassengerColors.length < 4) {
            a.tirriPassengerColors.push(comm.shirtColor);
            a.rig?.setPassengerColors(a.tirriPassengerColors);
          }
        }
        a.tirriPhase = 'cruising';
        a.tirriTargetCommuterId = null;
        // Set steady cruising lane slightly off the curb so we merge smoothly
        const mergeLane = Math.max(bounds.min, Math.min(bounds.max, 2.3));
        a.targetLat = mergeLane;
        a.homeLat = mergeLane;
        a.laneDecisionCooldown = 1.0;
      }
      return true;
    }

    // 4. Dropping off at Metro station
    if (a.tirriPhase === 'dropping') {
      a.speed = 0;
      a.latVel = 0;
      a.tirriStopTimer = Math.max(0, (a.tirriStopTimer ?? 0) - dt);
      if (a.tirriStopTimer <= 0) {
        a.tirriPhase = 'cruising';
        a.tirriTargetStopId = null;
        const mergeLane = Math.max(bounds.min, Math.min(bounds.max, 2.1));
        a.targetLat = mergeLane;
        a.homeLat = mergeLane;
        a.laneDecisionCooldown = 1.0;
      }
      return true;
    }

    return false;
  }

  private stepAiTirriCommuters(dt: number, timeSec: number): void {
    for (const c of this.aiTirriCommuters) {
      if (c.state === 'boarded') {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.state = 'waiting';
          c.claimedByActorId = null;
          c.lat = c.baseLat;
          c.mesh.visible = true;
        }
        continue;
      }

      if (c.state === 'boarding') {
        const tirri = this.actors.find((a) => a.id === c.claimedByActorId && !a.blasted);
        if (!tirri || (tirri.tirriPhase !== 'pulling_in' && tirri.tirriPhase !== 'loading')) {
          c.state = 'waiting';
          c.claimedByActorId = null;
          continue;
        }

        if (tirri.tirriPhase === 'loading') {
          const targetLat = tirri.lat + 0.55;
          const dLat = targetLat - c.lat;
          if (Math.abs(dLat) < 0.35) {
            c.state = 'boarded';
            c.respawnTimer = 16;
            c.mesh.visible = false;
            if (tirri.tirriPassengerColors && tirri.tirriPassengerColors.length < 4) {
              tirri.tirriPassengerColors.push(c.shirtColor);
              tirri.rig?.setPassengerColors(tirri.tirriPassengerColors);
            }
            continue;
          }
          c.lat += Math.sign(dLat) * Math.min(Math.abs(dLat), 2.4 * dt);
          const stride = Math.sin(timeSec * 12 + c.id) * 0.45;
          c.leftLeg.rotation.x = stride;
          c.rightLeg.rotation.x = -stride;
        } else {
          c.arm.rotation.z = -2.2 + Math.sin(timeSec * 10 + c.id) * 0.4;
        }
      } else {
        c.leftLeg.rotation.x = 0;
        c.rightLeg.rotation.x = 0;
        c.arm.rotation.z = -0.55 + Math.sin(timeSec * 6.5 + c.id) * 0.32;
      }

      const pos = trackToWorld(c.s, c.lat);
      c.mesh.position.set(pos.x, pos.y, pos.z);
      c.mesh.rotation.y = -pos.sample.heading + Math.PI * 0.5;
    }

    // Animate exiting AI tirri passengers walking off toward the Metro gate
    for (let i = this.aiExitingRiders.length - 1; i >= 0; i--) {
      const ex = this.aiExitingRiders[i];
      ex.age += dt;
      if (ex.age >= 2.8) {
        this.group.remove(ex.mesh);
        this.aiExitingRiders.splice(i, 1);
        continue;
      }
      const dist = ex.targetLat - ex.lat;
      if (Math.abs(dist) > 0.1) {
        ex.lat += Math.sign(dist) * Math.min(Math.abs(dist), 2.4 * dt);
      }
      const stride = Math.sin(timeSec * 11 + i) * 0.45;
      ex.leftLeg.rotation.x = stride;
      ex.rightLeg.rotation.x = -stride;
      ex.arm.rotation.z = -2.1 + Math.sin(timeSec * 10) * 0.35;
      const pos = trackToWorld(ex.s, ex.lat);
      ex.mesh.position.set(pos.x, pos.y + Math.abs(Math.sin(timeSec * 11)) * 0.06, pos.z);
      ex.mesh.rotation.y = -pos.sample.heading - Math.PI * 0.5;
    }
  }

  private updateDtcBusBoarding(
    bus: RoadActor,
    dt: number,
    timeSec: number,
    roadHalfWidth: number
  ): boolean {
    if (bus.kind !== 'dtc_bus' || !bus.visitedStops) return false;
    const bounds = this.getStrictBounds(bus.visualHalfWidth, roadHalfWidth);

    if (bus.busStopPhase === 'cruising' || !bus.busStopPhase) {
      for (const stop of DTC_BUS_STOPS) {
        if (bus.visitedStops.has(stop.id)) continue;
        const distToStop = stop.s - bus.s;
        if (distToStop > 4 && distToStop < 58) {
          const busy = this.actors.some(
            (other) =>
              other.id !== bus.id &&
              other.kind === 'dtc_bus' &&
              other.activeStopId === stop.id &&
              (other.busStopPhase === 'pulling_in' || other.busStopPhase === 'boarding')
          );
          if (!busy) {
            bus.busStopPhase = 'pulling_in';
            bus.activeStopId = stop.id;
            break;
          }
        }
      }
    }

    const activeStop = bus.activeStopId
      ? DTC_BUS_STOPS.find((st) => st.id === bus.activeStopId) ?? null
      : null;

    const blinkOn =
      (bus.busStopPhase === 'pulling_in' || bus.busStopPhase === 'boarding') &&
      Math.sin(timeSec * 14) > 0;
    if (bus.busBlinkMats) {
      const hex = blinkOn ? 0xffaa00 : 0x3b2609;
      for (const bm of bus.busBlinkMats) {
        bm.color.setHex(hex);
        bm.emissive.setHex(hex);
        bm.emissiveIntensity = blinkOn ? 3.2 : 0.1;
      }
    }

    if (bus.busDoorMesh) {
      const targetDoorZ = bus.busStopPhase === 'boarding' ? -0.95 : -2.2;
      bus.busDoorMesh.position.z += (targetDoorZ - bus.busDoorMesh.position.z) * Math.min(1, 8 * dt);
    }

    if (bus.busBoardingSign) {
      bus.busBoardingSign.visible = bus.busStopPhase === 'boarding';
    }

    if (bus.busRiders) {
      const count = bus.busRiderCount ?? 2;
      for (let i = 0; i < bus.busRiders.length; i++) {
        bus.busRiders[i].visible = i < count;
      }
    }

    if (bus.busStopPhase === 'pulling_in' && activeStop) {
      const dist = activeStop.s - bus.s;
      // Exact flush bus-bay curb coordinate (strictly on asphalt right alongside the BQS shelter!)
      const curbLat = activeStop.side < 0 ? bounds.min : bounds.max;
      bus.targetLat = curbLat;
      const latGap = Math.abs(bus.lat - curbLat);

      // Slow smoothly while giving strong dedicated lateral merge authority so bus ALWAYS reaches the curb bay!
      const desiredSpd =
        dist > 20
          ? bus.baseSpeed * 0.78
          : dist > 4
            ? Math.max(2.2, dist * 0.34)
            : latGap > 0.35
              ? 0.45
              : Math.max(0.6, dist * 0.45);
      bus.speed += (desiredSpd - bus.speed) * Math.min(1, 5.5 * dt);
      bus.s += Math.min(Math.max(0, dist + 0.5), Math.max(0, bus.speed * dt));

      // Dedicated smooth bus-bay merge steering (never stalls laterally at low speed!)
      const mergeVel = Math.max(-2.6, Math.min(2.6, (curbLat - bus.lat) * 2.4));
      const maxDv = 6.5 * dt;
      const dv = mergeVel - bus.latVel;
      bus.latVel = Math.abs(dv) <= maxDv ? mergeVel : bus.latVel + Math.sign(dv) * maxDv;
      bus.lat = Math.max(bounds.min, Math.min(bounds.max, bus.lat + bus.latVel * dt));

      const remainingDist = activeStop.s - bus.s;
      const alignedAtCurb = Math.abs(bus.lat - curbLat) <= 0.32;

      // Only stop for boarding ONCE flush at the left bus-stop curb bay (never in the middle lane!)
      if (remainingDist <= 1.2 && alignedAtCurb) {
        bus.s = activeStop.s;
        bus.lat = curbLat;
        bus.speed = 0;
        bus.latVel = 0;
        bus.busStopPhase = 'boarding';
        bus.boardingTimer = 3.2;

        for (const comm of this.busCommuters) {
          if (comm.stop.id === activeStop.id && comm.state === 'waiting') {
            comm.state = 'boarding';
            comm.boardingBusId = bus.id;
          }
        }
      }
      return true;
    }

    if (bus.busStopPhase === 'boarding' && activeStop) {
      bus.speed = 0;
      bus.latVel = 0;
      bus.boardingTimer = Math.max(0, (bus.boardingTimer ?? 0) - dt);
      if (bus.boardingTimer <= 0) {
        bus.visitedStops.add(activeStop.id);
        bus.busStopPhase = 'departing';
      }
      return true;
    }

    if (bus.busStopPhase === 'departing') {
      bus.targetLat = Math.max(bounds.min, Math.min(bounds.max, bus.homeLat));
      bus.speed += (bus.baseSpeed - bus.speed) * Math.min(1, 3.0 * dt);
      bus.s += bus.speed * dt;
      this.stepLateralKinematic(bus, dt, roadHalfWidth, false);
      if (bus.speed >= bus.baseSpeed * 0.85) {
        bus.busStopPhase = 'cruising';
        bus.activeStopId = null;
      }
      return true;
    }

    return false;
  }

  private stepBusStopCommuters(dt: number, timeSec: number): void {
    for (const c of this.busCommuters) {
      if (c.state === 'boarded') {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.state = 'waiting';
          c.boardingBusId = null;
          c.s = c.baseS;
          c.lat = c.baseLat;
          c.mesh.visible = true;
        }
        continue;
      }

      if (c.state === 'boarding') {
        const bus = this.actors.find((a) => a.id === c.boardingBusId && !a.blasted);
        if (!bus || bus.busStopPhase !== 'boarding') {
          c.state = 'waiting';
          c.boardingBusId = null;
          continue;
        }

        const doorS = bus.s + 2.0;
        const doorLat = bus.lat - 1.28;
        const ds = doorS - c.s;
        const dLat = doorLat - c.lat;
        const dist = Math.hypot(ds, dLat);

        if (dist < 0.45) {
          c.state = 'boarded';
          c.respawnTimer = 11.0;
          c.mesh.visible = false;
          bus.busRiderCount = Math.min(6, (bus.busRiderCount ?? 2) + 1);
          continue;
        }

        const stepDist = Math.min(dist, 2.3 * dt);
        c.s += (ds / dist) * stepDist;
        c.lat += (dLat / dist) * stepDist;

        const stride = Math.sin(timeSec * 12 + c.id) * 0.5;
        c.leftLeg.rotation.x = stride;
        c.rightLeg.rotation.x = -stride;
        c.arm.rotation.z = -0.35;

        const pos = trackToWorld(c.s, c.lat);
        c.mesh.position.set(pos.x, pos.y + Math.abs(Math.sin(timeSec * 12 + c.id)) * 0.06, pos.z);
        c.mesh.rotation.y = -pos.sample.heading - Math.PI * 0.5;
      } else {
        const busApproaching = this.actors.some(
          (a) =>
            a.kind === 'dtc_bus' &&
            !a.blasted &&
            a.activeStopId === c.stop.id &&
            a.busStopPhase === 'pulling_in'
        );
        c.leftLeg.rotation.x = 0;
        c.rightLeg.rotation.x = 0;
        c.arm.rotation.z = busApproaching ? -2.2 + Math.sin(timeSec * 10 + c.id) * 0.35 : -0.15;

        c.s += (c.baseS - c.s) * Math.min(1, 3 * dt);
        c.lat += (c.baseLat - c.lat) * Math.min(1, 3 * dt);
        const pos = trackToWorld(c.s, c.lat);
        c.mesh.position.set(pos.x, pos.y, pos.z);
        c.mesh.rotation.y = -pos.sample.heading - Math.PI * 0.5;
      }
    }
  }

  /**
   * Deadlock-free, Zero-Zig-Zag 4-Lane Highway Planner:
   *  - Uses 4 natural asphalt lanes ([-3.7, -2.0, +2.2, +3.9] clamped inside curb bounds)
   *  - Spots barricades 44m ahead -> shifts calmly ONE lane over & ADOPTS that new lane as `homeLat`
   *    (so vehicles NEVER zig-zag back and forth after passing an obstacle!)
   *  - NEVER brakes to 0 in front of a static barricade (keeps rolling maneuver speed >= 3.8 m/s)!
   */
  private updateLanePlanner(
    a: RoadActor,
    dt: number,
    hazards: readonly TrackHazard[],
    playerS: number,
    playerLat: number,
    playerSpeed: number,
    roadHalfWidth: number
  ): { speedCap: number | null; dodgingPlayer: boolean; maneuveringAroundStatic: boolean } {
    if (a.laneDecisionCooldown > 0) {
      a.laneDecisionCooldown = Math.max(0, a.laneDecisionCooldown - dt);
    }

    const dir = a.baseSpeed >= 0 ? 1 : -1;
    const bounds = this.getStrictBounds(a.visualHalfWidth, roadHalfWidth);
    const lookahead = a.kind === 'wrong_suv' ? 48 : 38;

    interface Threat {
      s: number;
      lat: number;
      halfLen: number;
      halfW: number;
      gap: number;
      isPlayer: boolean;
      isBus: boolean;
      isStatic: boolean;
      speed: number;
    }

    const threats: Threat[] = [];
    const addThreat = (
      obsS: number,
      obsLat: number,
      obsHalfLen: number,
      obsHalfW: number,
      isPlayer: boolean,
      isBus: boolean,
      isStatic: boolean,
      obsSpeed: number
    ) => {
      const forwardDist = (obsS - a.s) * dir;
      const sumLen = a.halfLen + obsHalfLen;
      const gap = forwardDist - sumLen;
      const maxGap = isStatic ? 44 : lookahead;
      if (gap < -(sumLen * 2 + 2.0) || gap > maxGap) return;
      threats.push({ s: obsS, lat: obsLat, halfLen: obsHalfLen, halfW: obsHalfW, gap, isPlayer, isBus, isStatic, speed: obsSpeed });
    };

    // 1. Stopped / slow player tirri
    const playerSlow = Math.abs(playerSpeed) < 2.6;
    if (dir < 0) {
      const oncomingDist = a.s - playerS;
      if (oncomingDist > -4 && oncomingDist < 42) {
        addThreat(playerS, playerLat, PLAYER_HALF_LEN, PLAYER_HALF_W, true, false, false, 0);
      }
    } else if (playerSlow || Math.abs(a.baseSpeed) > playerSpeed + 1.5) {
      addThreat(playerS, playerLat, PLAYER_HALF_LEN, PLAYER_HALF_W, true, false, false, Math.max(0, playerSpeed));
    }

    // 2. Metro construction barriers & open manholes (spotted 44m ahead!)
    for (const h of hazards) {
      if (h.kind === 'barrier') {
        addThreat(h.s, h.lat, 0.65, 1.52, false, false, true, 0);
      } else if (h.kind === 'manhole' && a.kind !== 'dtc_bus') {
        addThreat(h.s, h.lat, h.radius, h.radius, false, false, true, 0);
      }
    }

    // 3. Other road vehicles & cows
    for (const other of this.actors) {
      if (other.id === a.id || other.blasted || other.kind === 'dog') continue;
      if (a.kind === 'dtc_bus' && other.baseSpeed < 0) continue;
      const isCow = other.kind === 'cow';
      const otherSpd = isCow ? 0 : other.speed * dir > 0 ? Math.abs(other.speed) : 0;
      addThreat(other.s, other.lat, other.halfLen, other.visualHalfWidth, false, other.kind === 'dtc_bus', isCow, otherSpd);
    }

    const findForwardBlocker = (candLat: number, margin = 0.52): Threat | null => {
      let closest: Threat | null = null;
      for (const th of threats) {
        if (th.gap < -0.5) continue;
        const needed = a.visualHalfWidth + th.halfW + (th.isStatic ? 0.68 : th.isBus ? 0.85 : margin);
        if (Math.abs(candLat - th.lat) < needed) {
          if (!closest || th.gap < closest.gap) closest = th;
        }
      }
      return closest;
    };

    const scoreCandidateLane = (candLat: number): number => {
      let cost = Math.abs(candLat - a.lat) * 1.4;
      for (const th of threats) {
        const needed = a.visualHalfWidth + th.halfW + (th.isBus ? 0.95 : th.isStatic ? 0.72 : 0.65);
        const dist = Math.abs(candLat - th.lat);
        if (dist < needed) {
          const overlap = (needed - dist) / needed;
          const weight = th.isStatic ? 2000 : th.isBus ? 1500 : 500;
          cost += overlap * weight * (1 + 8 / (Math.max(0.5, th.gap) + 4));
        }
      }
      return cost;
    };

    const blocker = findForwardBlocker(a.targetLat);
    let dodgingPlayer = false;
    let maneuveringAroundStatic = false;
    let speedCap: number | null = null;

    if (blocker) {
      if (blocker.isPlayer) dodgingPlayer = true;
      if (blocker.isStatic) maneuveringAroundStatic = true;

      const urgentStatic = blocker.isStatic && blocker.gap < 18;
      if (a.laneDecisionCooldown <= 0 || urgentStatic) {
        // 4 natural road lanes (never extreme full-width swings!)
        const naturalLanes = [
          Math.max(bounds.min, -3.7),
          Math.max(bounds.min, -2.0),
          Math.min(bounds.max, 2.3),
          Math.min(bounds.max, 4.1),
        ];

        let bestLane = a.targetLat;
        let bestCost = scoreCandidateLane(a.targetLat);

        for (const cand of naturalLanes) {
          const c = scoreCandidateLane(cand);
          if (c < bestCost - 5) {
            bestCost = c;
            bestLane = cand;
          }
        }

        if (Math.abs(bestLane - a.targetLat) > 0.4) {
          a.targetLat = bestLane;
          // Keep DTC buses biased to the left bus lane; other vehicles adopt their clear lane cleanly
          if (a.kind !== 'dtc_bus') {
            a.homeLat = bestLane;
          }
          a.laneDecisionCooldown = urgentStatic ? 0.45 : 1.5;
        }
      }

      const stillAligned = Math.abs(a.lat - blocker.lat) < a.visualHalfWidth + blocker.halfW + 0.4;
      if (stillAligned && blocker.gap < 11.0) {
        if (blocker.isStatic) {
          // CRITICAL FIX: NEVER drop speed to 0 in front of a barricade/manhole — keep rolling >= 3.8 m/s so it steers past cleanly!
          speedCap = Math.max(3.8, Math.abs(a.baseSpeed) * 0.55);
        } else if (dir > 0) {
          // Smoothly match speed & halt cleanly if a vehicle ahead is stopped and no overtake lane is open
          speedCap =
            blocker.gap < 3.2
              ? Math.max(0, blocker.speed * 0.5)
              : Math.max(0.4, blocker.speed * 0.92);
        } else {
          speedCap = blocker.gap < 4.5 ? 2.5 : 5.0;
        }
      }
    }

    if (!blocker && a.kind === 'dtc_bus' && a.laneDecisionCooldown <= 0) {
      const leftBusLane = Math.max(bounds.min, Math.min(bounds.max, bounds.min + 0.15));
      if (Math.abs(a.targetLat - leftBusLane) > 0.45 && !findForwardBlocker(leftBusLane, 0.7)) {
        a.targetLat = leftBusLane;
        a.laneDecisionCooldown = 1.2;
      }
    }

    a.targetLat = Math.max(bounds.min, Math.min(bounds.max, a.targetLat));
    return { speedCap, dodgingPlayer, maneuveringAroundStatic };
  }

  /**
   * Kinematic bicycle lateral step with minimum low-speed maneuver floor so no vehicle
   * can ever get stuck/paralyzed when steering around a barricade or pulling to a curb!
   */
  private stepLateralKinematic(
    a: RoadActor,
    dt: number,
    roadHalfWidth: number,
    allowCreepSteer: boolean
  ): void {
    const bounds = this.getStrictBounds(a.visualHalfWidth, roadHalfWidth);
    const safeTarget = Math.max(bounds.min, Math.min(bounds.max, a.targetLat));
    a.targetLat = safeTarget;

    const absSpeed = Math.abs(a.speed);
    const baseCap = absSpeed * (a.kind === 'dtc_bus' ? 0.16 : 0.24);
    const kinematicCap = allowCreepSteer ? Math.max(baseCap, 1.55) : baseCap;
    const maxLatAccel = a.kind === 'dtc_bus' ? 3.2 : 5.6;

    const err = safeTarget - a.lat;
    const desiredVel = Math.max(-kinematicCap, Math.min(kinematicCap, err * 1.55));
    const maxDv = maxLatAccel * dt;
    const dv = desiredVel - a.latVel;

    if (Math.abs(dv) <= maxDv) {
      a.latVel = desiredVel;
    } else {
      a.latVel += Math.sign(dv) * maxDv;
    }

    a.lat += a.latVel * dt;

    if (a.lat < bounds.min) {
      a.lat = bounds.min;
      if (a.latVel < 0) a.latVel = 0;
    } else if (a.lat > bounds.max) {
      a.lat = bounds.max;
      if (a.latVel > 0) a.latVel = 0;
    }
  }

  /** Smooth anti-hang barrier clearance & bumper spacing. */
  private enforceBumperSpacing(hazards: readonly TrackHazard[]): void {
    // 1. AI vs static Metro barriers: if any vehicle ever clips a barrier edge, smoothly slide it clear laterally!
    for (const a of this.actors) {
      if (a.blasted || a.kind === 'dog') continue;
      for (const h of hazards) {
        if (h.kind !== 'barrier') continue;
        const ds = a.s - h.s;
        const dLat = a.lat - h.lat;
        const hitLen = a.halfLen + 0.55;
        const hitW = a.visualHalfWidth + 1.5;
        if (Math.abs(ds) < hitLen && Math.abs(dLat) < hitW) {
          const sample = sampleTrack(a.s);
          const bounds = this.getStrictBounds(a.visualHalfWidth, sample.halfWidth);
          const openSign = dLat >= 0 ? 1 : -1;
          const clearLat = Math.max(bounds.min, Math.min(bounds.max, h.lat + openSign * (hitW + 0.45)));
          a.targetLat = clearLat;
          a.homeLat = clearLat;
          // Slide cleanly off the barrier face instead of hanging dead in front of it!
          a.lat += Math.sign(clearLat - a.lat) * Math.min(Math.abs(clearLat - a.lat), 0.28);
          a.speed = Math.max(a.speed, 3.6) * (a.baseSpeed >= 0 ? 1 : -1);
        }
      }
    }

    // 2. Smooth MTV AI-vs-AI separation (ZERO sudden teleporting or side-by-side glitch snapping!)
    const n = this.actors.length;
    for (let i = 0; i < n; i++) {
      const a = this.actors[i];
      if (a.blasted || !a.mesh.visible || a.kind === 'dog') continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.actors[j];
        if (b.blasted || !b.mesh.visible || b.kind === 'dog') continue;

        const ds = a.s - b.s;
        const dLat = a.lat - b.lat;
        const hitLen = a.halfLen + b.halfLen + 0.32;
        const hitW = a.visualHalfWidth + b.visualHalfWidth + 0.18;
        const penS = hitLen - Math.abs(ds);
        const penLat = hitW - Math.abs(dLat);
        if (penS <= 0 || penLat <= 0) continue;

        const aStatic = a.kind === 'dtc_bus' || a.kind === 'cow' || Math.abs(a.speed) < 0.2;
        const bStatic = b.kind === 'dtc_bus' || b.kind === 'cow' || Math.abs(b.speed) < 0.2;

        if (penLat < penS * 1.1) {
          // Side-by-side graze -> gently ease laterally apart (capped at 0.11m/step = butter smooth!)
          const pushDir = dLat >= 0 ? 1 : -1;
          const step = Math.min(penLat * 0.55 + 0.02, 0.11);
          const sampleA = sampleTrack(a.s);
          const sampleB = sampleTrack(b.s);
          const boundsA = this.getStrictBounds(a.visualHalfWidth, sampleA.halfWidth);
          const boundsB = this.getStrictBounds(b.visualHalfWidth, sampleB.halfWidth);

          if (!aStatic) {
            a.lat = Math.max(boundsA.min, Math.min(boundsA.max, a.lat + pushDir * step));
            a.targetLat = Math.max(boundsA.min, Math.min(boundsA.max, a.lat + pushDir * 0.65));
            a.homeLat = a.targetLat;
          }
          if (!bStatic) {
            b.lat = Math.max(boundsB.min, Math.min(boundsB.max, b.lat - pushDir * step));
            b.targetLat = Math.max(boundsB.min, Math.min(boundsB.max, b.lat - pushDir * 0.65));
            b.homeLat = b.targetLat;
          }
        } else if (a.baseSpeed > 0 && b.baseSpeed > 0) {
          // Genuine nose-to-tail overlap -> smoothly match speed & cap separation step (never jump 3m!)
          const trailing = a.s < b.s ? a : b;
          const lead = a.s < b.s ? b : a;
          const backStep = Math.min(penS + 0.04, 0.22);
          trailing.s -= backStep;
          trailing.speed = Math.min(trailing.speed, Math.max(0, lead.speed - 0.3));
          // Gently steer trailing vehicle into an open adjacent lane
          const sampleT = sampleTrack(trailing.s);
          const boundsT = this.getStrictBounds(trailing.visualHalfWidth, sampleT.halfWidth);
          const passSign = lead.lat > 0 ? -1 : 1;
          const passLat = Math.max(boundsT.min, Math.min(boundsT.max, lead.lat + passSign * (hitW + 0.55)));
          trailing.targetLat = passLat;
          trailing.homeLat = passLat;
        } else {
          // Opposing pair (SUV vs forward vehicle): non-bus eases smoothly toward open curb
          const mover = a.kind === 'dtc_bus' ? b : a;
          const fixed = mover === a ? b : a;
          const sample = sampleTrack(mover.s);
          const bounds = this.getStrictBounds(mover.visualHalfWidth, sample.halfWidth);
          const side = fixed.lat < 0 ? bounds.max : bounds.min;
          mover.targetLat = side;
          mover.homeLat = side;
          mover.lat += Math.sign(side - mover.lat) * Math.min(Math.abs(side - mover.lat), 0.14);
        }
      }
    }
  }

  step(
    dt: number,
    timeSec: number,
    playerS: number,
    playerLat: number,
    playerYOffset: number,
    playerSpeed: number,
    hazards: readonly TrackHazard[],
    isRacing: boolean
  ): AiStepEvents {
    const ev: AiStepEvents = { closeCalls: 0, dogBarks: 0, passingBeeps: 0, aiHorns: [], collisions: [] };

    let curS = playerS;
    let curLat = playerLat;

    this.stepBusStopCommuters(dt, timeSec);
    this.stepAiTirriCommuters(dt, timeSec);

    for (const ped of this.pedestrians) {
      if (ped.shoutTimer > 0) {
        ped.shoutTimer = Math.max(0, ped.shoutTimer - dt);
        ped.leftArm.rotation.z = 2.6 + Math.sin(timeSec * 18) * 0.4;
        ped.rightArm.rotation.z = -2.6 - Math.sin(timeSec * 18) * 0.4;
      } else {
        ped.s += ped.walkDir * ped.walkSpeed * dt;
        const sample = sampleTrack(ped.s);
        ped.baseLat = ped.side * (sample.halfWidth + 1.95);
        ped.lat += (ped.baseLat - ped.lat) * Math.min(1, 2.5 * dt);
        const swing = Math.sin(timeSec * 6.5 + ped.id) * 0.55;
        ped.leftArm.rotation.z = 0.15;
        ped.rightArm.rotation.z = -0.15;
        ped.leftArm.rotation.x = swing;
        ped.rightArm.rotation.x = -swing;
      }

      const pos = trackToWorld(ped.s, ped.lat);
      const hopY =
        ped.shoutTimer > 0
          ? Math.abs(Math.sin(timeSec * 14)) * 0.28
          : Math.abs(Math.sin(timeSec * 6.5 + ped.id)) * 0.06;
      ped.mesh.position.set(pos.x, pos.y + hopY, pos.z);
      ped.mesh.rotation.y =
        -pos.sample.heading +
        (ped.shoutTimer > 0
          ? ped.side > 0
            ? Math.PI * 0.5
            : -Math.PI * 0.5
          : ped.walkDir > 0
            ? 0
            : Math.PI);
    }

    for (const a of this.actors) {
      if (a.hitCooldown > 0) a.hitCooldown = Math.max(0, a.hitCooldown - dt);
      if (a.honkedTimer > 0) a.honkedTimer = Math.max(0, a.honkedTimer - dt);
      if (a.dodgeBeepCooldown > 0) a.dodgeBeepCooldown = Math.max(0, a.dodgeBeepCooldown - dt);
      if (a.hornBehindCooldown > 0) a.hornBehindCooldown = Math.max(0, a.hornBehindCooldown - dt);

      if (a.blasted) {
        a.blastVy -= 22 * dt;
        a.yOffset += a.blastVy * dt;
        a.lat += a.blastVlat * dt;
        a.s += 6 * dt;
        a.mesh.rotation.x += a.blastSpinX * dt;
        a.mesh.rotation.z += a.blastSpinZ * dt;
        if (a.yOffset < -8) a.mesh.visible = false;
        continue;
      }

      const sample = sampleTrack(a.s);

      if (!isRacing) {
        if (a.kind === 'auto' || a.kind === 'dtc_bus') {
          a.s += a.baseSpeed * 0.35 * dt;
          if (a.s > PHYSICS.TRACK_LENGTH) a.s = 50;
          a.lat = this.clampToAsphalt(a.lat, a.visualHalfWidth, sample.halfWidth);
        }
        continue;
      }

      if (a.kind === 'dtc_bus') {
        const handledByBusStop = this.updateDtcBusBoarding(a, dt, timeSec, sample.halfWidth);
        if (handledByBusStop) continue;
      }

      if (a.kind === 'rival_tirri') {
        const handledBySawaari = this.updateAiTirriSawaari(a, dt, sample.halfWidth);
        if (handledBySawaari) continue;
      }

      const isDriven =
        a.kind === 'rival_tirri' ||
        a.kind === 'dtc_bus' ||
        a.kind === 'wrong_suv' ||
        a.kind === 'auto' ||
        a.kind === 'delivery_scooter';

      if (isDriven) {
        const { speedCap, dodgingPlayer, maneuveringAroundStatic } = this.updateLanePlanner(
          a,
          dt,
          hazards,
          curS,
          curLat,
          playerSpeed,
          sample.halfWidth
        );

        if (dodgingPlayer && Math.abs(playerSpeed) < 2.5 && a.dodgeBeepCooldown <= 0) {
          a.dodgeBeepCooldown = 3.5;
          ev.passingBeeps += 1;
        }

        // Other vehicles blow their own horn whenever the player is driving/stopped in front of them!
        if (a.hornBehindCooldown <= 0) {
          const lateralAligned = Math.abs(a.lat - curLat) < a.visualHalfWidth + PLAYER_HALF_W + 1.45;
          const behindPlayer = a.baseSpeed > 0 && curS - a.s > 3.2 && curS - a.s < 25.0 && a.speed > playerSpeed - 0.8;
          const oncomingPlayer = a.kind === 'wrong_suv' && a.s - curS > 7.0 && a.s - curS < 36.0;

          if (lateralAligned && (behindPlayer || oncomingPlayer)) {
            a.hornBehindCooldown = 2.6 + (a.id % 3) * 0.6;
            const hPos = trackToWorld(a.s, a.lat);
            const hornKind: 'bus' | 'suv' | 'auto' =
              a.kind === 'dtc_bus' ? 'bus' : a.kind === 'wrong_suv' ? 'suv' : 'auto';
            const speaker =
              a.kind === 'dtc_bus'
                ? 'DTC BUS'
                : a.kind === 'wrong_suv'
                  ? 'WHITE SUV'
                  : a.kind === 'rival_tirri'
                    ? 'RIVAL TIRRI'
                    : a.kind === 'delivery_scooter'
                      ? 'DELIVERY RIDER'
                      : 'AUTO WALA';
            ev.aiHorns.push({
              hornKind,
              speaker,
              x: hPos.x,
              y: hPos.y + (a.kind === 'dtc_bus' ? 3.1 : 2.1),
              z: hPos.z,
            });
          }
        }

        if (a.kind === 'rival_tirri') {
          let desiredSpeed = a.baseSpeed;
          if (a.isRacer) {
            const gap = curS - a.s;
            if (gap > 35) desiredSpeed += 2.6;
            else if (gap < -48) desiredSpeed -= 2.0;
          }
          if (speedCap !== null) desiredSpeed = Math.min(desiredSpeed, speedCap);
          a.speed += (desiredSpeed - a.speed) * Math.min(1, 4.5 * dt);
          a.s += a.speed * dt;
          if (a.s > PHYSICS.TRACK_LENGTH + 72) a.mesh.visible = false;
          this.stepLateralKinematic(a, dt, sample.halfWidth, maneuveringAroundStatic);
        } else if (a.kind === 'wrong_suv') {
          const distAhead = a.s - curS;
          if (distAhead < 145 && distAhead > -45) {
            const targetSpd = speedCap !== null ? -Math.min(Math.abs(a.baseSpeed), speedCap) : a.baseSpeed;
            a.speed += (targetSpd - a.speed) * Math.min(1, 5.0 * dt);
            a.s += a.speed * dt;
            this.stepLateralKinematic(a, dt, sample.halfWidth, maneuveringAroundStatic);
          } else {
            a.latVel *= 0.85;
          }
          if (a.highBeamMats) {
            const on = Math.sin(timeSec * 22 + a.id) > 0;
            const flash = on ? 0xffffff : 0xffdf99;
            for (const m of a.highBeamMats) {
              m.color.setHex(flash);
              m.emissive.setHex(flash);
              m.emissiveIntensity = on ? 4.2 : 1.5;
            }
          }
        } else {
          const desiredSpd = speedCap !== null ? Math.min(a.baseSpeed, speedCap) : a.baseSpeed;
          a.speed += (desiredSpd - a.speed) * Math.min(1, 4.2 * dt);
          a.s += a.speed * dt;
          if (a.s > PHYSICS.TRACK_LENGTH + 72) a.mesh.visible = false;
          this.stepLateralKinematic(a, dt, sample.halfWidth, maneuveringAroundStatic);
        }
      } else if (a.kind === 'cow') {
        const moveRate = a.honkedTimer > 0 ? 2.1 : 0.35;
        const prevLat = a.lat;
        a.lat += (a.targetLat - a.lat) * Math.min(1, moveRate * dt);
        a.latVel = (a.lat - prevLat) / Math.max(0.001, dt);
      } else if (a.kind === 'dog') {
        const dist = a.s - curS;
        if (dist < 22 && dist > -10 && a.honkedTimer <= 0) {
          a.s += Math.max(2, playerSpeed * 0.65) * dt;
          a.targetLat = Math.sign(a.lat) * (sample.halfWidth + 1.35);
          if (!a.barked) {
            a.barked = true;
            ev.dogBarks += 1;
          }
        }
        a.lat += (a.targetLat - a.lat) * Math.min(1, 3.5 * dt);
      }
    }

    if (isRacing) {
      this.enforceBumperSpacing(hazards);

      for (const a of this.actors) {
        if (a.blasted || a.kind === 'dog') continue;
        const clearanceHeight = a.kind === 'dtc_bus' ? 2.9 : 1.7;
        if (playerYOffset >= clearanceHeight) continue;

        const ds = curS - a.s;
        const dLat = curLat - a.lat;
        const hitLen = a.halfLen + PLAYER_HALF_LEN;
        const hitW = a.halfWidth + PLAYER_HALF_W;

        const penS = hitLen - Math.abs(ds);
        const penLat = hitW - Math.abs(dLat);

        if (penS > 0 && penLat > 0) {
          const isNewImpact = a.hitCooldown <= 0;
          if (isNewImpact) a.hitCooldown = 0.85;

          const axis: 's' | 'lat' = penLat < penS * 1.15 ? 'lat' : 's';
          let yawImpulse = 0;
          let maxForwardSpeed: number | null = null;
          const pushSignLat = dLat >= 0 ? 1 : -1;
          const pushSignS = ds >= 0 ? 1 : -1;
          const sample = sampleTrack(a.s);

          if (axis === 'lat') {
            curLat = a.lat + pushSignLat * (hitW + 0.08);
            yawImpulse = pushSignLat * 0.24;
          } else {
            curS = a.s + pushSignS * (hitLen + 0.14);
            if (pushSignS < 0) {
              if (a.kind === 'wrong_suv') {
                maxForwardSpeed = 2.0;
                curLat += pushSignLat * 0.65;
                yawImpulse = pushSignLat * 0.32;
                a.s -= 0.4;
              } else if (a.kind === 'cow') {
                maxForwardSpeed = 3.2;
                curLat += pushSignLat * 0.55;
                yawImpulse = pushSignLat * 0.25;
                a.targetLat = -pushSignLat * (sample.halfWidth - 1.1);
                a.honkedTimer = 2.6;
              } else {
                maxForwardSpeed = Math.max(1.5, a.speed * 0.78);
                curLat += pushSignLat * 0.32;
                yawImpulse = pushSignLat * 0.18;
              }
            }
          }

          const pos = trackToWorld(a.s, a.lat);
          ev.collisions.push({
            newS: curS,
            newLat: curLat,
            maxForwardSpeed,
            yawImpulse,
            actor: a,
            isNewImpact,
            impactX: pos.x,
            impactY: pos.y + (a.kind === 'dtc_bus' ? 2.8 : 2.1),
            impactZ: pos.z,
            axis,
          });
        } else if (
          !a.closeCallAwarded &&
          playerSpeed > 12.5 &&
          (a.kind === 'dtc_bus' || a.kind === 'cow' || a.kind === 'wrong_suv') &&
          Math.abs(ds) < hitLen + 0.8 &&
          Math.abs(dLat) >= hitW &&
          Math.abs(dLat) < hitW + 1.35
        ) {
          a.closeCallAwarded = true;
          ev.closeCalls += 1;
        }
      }
    }

    this.syncActorTransforms(dt, timeSec);
    return ev;
  }

  private syncActorTransforms(dt: number, timeSec: number): void {
    for (const a of this.actors) {
      if (!a.mesh.visible) continue;
      const pos = trackToWorld(a.s, a.lat);
      a.mesh.position.set(pos.x, pos.y + Math.max(0, a.yOffset), pos.z);
      if (!a.blasted) {
        const dirSign = a.baseSpeed >= 0 ? 1 : -1;
        const flip = dirSign > 0 ? 0 : Math.PI;
        const absSpd = Math.abs(a.speed);
        const targetYaw =
          a.kind === 'cow' || a.kind === 'dog' || absSpd < 0.4
            ? 0
            : Math.max(-0.22, Math.min(0.22, dirSign * Math.atan2(a.latVel, Math.max(2.0, absSpd))));
        a.visualYaw += (targetYaw - a.visualYaw) * Math.min(1, 9.0 * dt);
        a.mesh.rotation.set(0, -pos.sample.heading + flip - a.visualYaw, 0);

        if (a.rig) {
          a.rig.updateVisuals({
            dt,
            speed: a.speed,
            steerVisual: Math.max(-1, Math.min(1, a.latVel * 0.22)),
            rollAngle: Math.max(-0.12, Math.min(0.12, -a.latVel * 0.03)),
            pitchAngle: 0,
            squashY: 1,
            idleTime: timeSec,
            isIdle: false,
            overdriveActive: false,
            beatPulse: 0,
          });
        }
      }
    }
  }

  private createDtcBusMesh(isGreenNonAc = false): {
    mesh: THREE.Group;
    doorMesh: THREE.Mesh;
    blinkMats: THREE.MeshStandardMaterial[];
    boardingSign: THREE.Mesh;
    riderMeshes: THREE.Mesh[];
  } {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 3.6, 9.6, 0.85));

    const mainColor = isGreenNonAc ? 0x1d8348 : PALETTE.dtcBusRed;
    const bodyMat = createAutoPaintMat(mainColor, pbr, { roughness: 0.28, metalness: 0.22, clearcoat: 0.9 });
    const creamMat = createAutoPaintMat(0xf4eee0, pbr, { roughness: 0.32, metalness: 0.14, clearcoat: 0.85 });
    const glassMat = createGlassMat(0x22323b, 0.78, 2.2);
    const wheelMat = createMattePbrMat(0x1f1d1b, pbr, 'rubber');

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.52, 2.75, 8.4), bodyMat);
    body.position.y = 1.72;
    body.castShadow = true;
    addInkOutline(body, 0.025);
    g.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.34, 8.44), creamMat);
    stripe.position.y = 1.25;
    g.add(stripe);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.92, 7.6), glassMat);
    windows.position.y = 2.15;
    g.add(windows);

    const interiorGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.95, 1.15),
      createHdrEmissiveMat(0xffe099, 2.2)
    );
    interiorGlow.position.set(-1.24, 1.4, -2.2);
    g.add(interiorGlow);

    const doorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.96, 1.22),
      createMetalMat(0x3b444b, pbr, 0.36, 0.65)
    );
    doorMesh.position.set(-1.28, 1.4, -2.2);
    g.add(doorMesh);

    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 256;
    boardCanvas.height = 64;
    const bctx = boardCanvas.getContext('2d');
    if (bctx) {
      bctx.fillStyle = '#197a4b';
      bctx.fillRect(0, 0, 256, 64);
      bctx.strokeStyle = '#f4c430';
      bctx.lineWidth = 6;
      bctx.strokeRect(3, 3, 250, 58);
      bctx.fillStyle = '#f4c430';
      bctx.font = '700 38px Teko, sans-serif';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillText('BUS STOP • BOARDING', 128, 34);
    }
    const boardTex = new THREE.CanvasTexture(boardCanvas);
    boardTex.colorSpace = THREE.SRGBColorSpace;
    const boardingSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.52, 0.14),
      new THREE.MeshStandardMaterial({ map: boardTex, emissive: new THREE.Color(0xf4c430), emissiveMap: boardTex, emissiveIntensity: 0.75, roughness: 0.35 })
    );
    boardingSign.position.set(0, 3.45, 3.2);
    boardingSign.visible = false;
    g.add(boardingSign);

    const destBoard = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.36, 0.1), createHdrEmissiveMat(0xffb703, 2.8));
    destBoard.position.set(0, 2.82, -4.22);
    g.add(destBoard);

    const blinkMats: THREE.MeshStandardMaterial[] = [];
    for (const [bx, by, bz] of [[-1.12, 0.95, 4.23], [-1.12, 0.95, -4.23], [-1.29, 2.75, -1.2]]) {
      const bm = createHdrEmissiveMat(0x3b2609, 0.1);
      blinkMats.push(bm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.16), bm);
      lamp.position.set(bx, by, bz);
      g.add(lamp);
    }

    const riderMeshes: THREE.Mesh[] = [];
    const riderGeo = new THREE.BoxGeometry(2.6, 0.45, 0.42);
    const riderColors = [0xf4c430, 0x3b82c4, 0xe67e22, 0xe8dfd1, 0xd63031, 0x2ecc71];
    for (let i = 0; i < 6; i++) {
      const rm = new THREE.Mesh(
        riderGeo,
        createMattePbrMat(riderColors[i % riderColors.length], pbr, 'fabric')
      );
      rm.position.set(0, 2.02, -0.6 + i * 0.88);
      rm.visible = i < 2;
      g.add(rm);
      riderMeshes.push(rm);
    }

    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 12);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [[-1.18, -2.6], [1.18, -2.6], [-1.18, 2.6], [1.18, 2.6]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.48, wz);
      g.add(w);
    }
    return { mesh: g, doorMesh, blinkMats, boardingSign, riderMeshes };
  }

  private createCommuterFigureMesh(
    shirtColor: number,
    withAmberRing: boolean
  ): {
    mesh: THREE.Group;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    arm: THREE.Mesh;
  } {
    const g = new THREE.Group();
    if (withAmberRing) {
      const ringGeo = new THREE.RingGeometry(0.75, 1.02, 16);
      ringGeo.rotateX(-Math.PI * 0.5);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xf4c430, side: THREE.DoubleSide })
      );
      ring.position.y = 0.05;
      g.add(ring);
    }

    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 0.95, 0.95, 0.65));
    const shirtMat = createMattePbrMat(shirtColor, pbr, 'fabric');
    const pantsMat = createMattePbrMat(0x262a30, pbr, 'fabric');
    const skinMat = createMattePbrMat(0xa06b48, pbr, 'organic', { roughness: 0.72 });

    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.18), pantsMat);
    leftLeg.position.set(-0.11, 0.34, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.18), pantsMat);
    rightLeg.position.set(0.11, 0.34, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.26), shirtMat);
    torso.position.y = 0.98;
    addInkOutline(torso, 0.06);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.19, 1), skinMat);
    head.position.y = 1.52;
    addInkOutline(head, 0.08);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), shirtMat);
    arm.position.set(0.3, 1.08, 0);
    g.add(leftLeg, rightLeg, torso, head, arm);
    return { mesh: g, leftLeg, rightLeg, arm };
  }

  private createWrongSideSuvMesh(): { mesh: THREE.Group; beamMats: THREE.MeshStandardMaterial[] } {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 2.9, 5.4, 0.84));
    const whiteMat = createAutoPaintMat(0xf4f2ed, pbr, { roughness: 0.22, metalness: 0.28, clearcoat: 1.0 });
    const glassMat = createGlassMat(0x182026, 0.95, 2.5);
    const wheelMat = createMattePbrMat(0x1f1d1b, pbr, 'rubber');

    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.9, 4.4), whiteMat);
    lower.position.y = 0.82;
    lower.castShadow = true;
    addInkOutline(lower, 0.035);
    g.add(lower);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.78, 2.5), whiteMat);
    cabin.position.set(0, 1.56, 0.2);
    addInkOutline(cabin, 0.035);
    g.add(cabin);

    const tint = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 2.3), glassMat);
    tint.position.set(0, 1.55, 0.2);
    g.add(tint);

    const beamMats: THREE.MeshStandardMaterial[] = [];
    for (const sx of [-0.65, 0.65]) {
      const bm = createHdrEmissiveMat(0xffffff, 3.6);
      beamMats.push(bm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.14), bm);
      lamp.position.set(sx, 0.92, -2.22);
      g.add(lamp);
    }

    const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.28, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [[-0.95, -1.35], [0.95, -1.35], [-0.95, 1.35], [0.95, 1.35]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.4, wz);
      g.add(w);
    }
    return { mesh: g, beamMats };
  }

  private createAutoMesh(): THREE.Group {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 2.05, 3.2, 0.8));
    const greenMat = createAutoPaintMat(PALETTE.autoGreen, pbr, { roughness: 0.28, metalness: 0.22, clearcoat: 0.9 });
    const yellowMat = createAutoPaintMat(PALETTE.autoYellow, pbr, { roughness: 0.34, metalness: 0.14, clearcoat: 0.78 });
    const wheelMat = createMattePbrMat(0x1f1d1b, pbr, 'rubber');

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.85, 2.4), greenMat);
    body.position.y = 0.72;
    body.castShadow = true;
    addInkOutline(body, 0.045);
    g.add(body);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.72, 1.85), yellowMat);
    canopy.position.set(0, 1.48, 0.12);
    addInkOutline(canopy, 0.045);
    g.add(canopy);

    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [[0, -0.95], [-0.62, 0.8], [0.62, 0.8]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.28, wz);
      g.add(w);
    }
    return g;
  }

  private createDeliveryScooterMesh(): THREE.Group {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 1.15, 2.2, 0.74));
    const bodyMat = createAutoPaintMat(0x2d4b73, pbr, { roughness: 0.3, metalness: 0.3, clearcoat: 0.85 });
    const bagMat = createMattePbrMat(0xe63946, pbr, 'fabric', { roughness: 0.62 });
    const riderMat = createMattePbrMat(0x2a2724, pbr, 'fabric');

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 1.65), bodyMat);
    chassis.position.y = 0.48;
    addInkOutline(chassis, 0.06);
    g.add(chassis);

    const rider = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 0.35), riderMat);
    rider.position.set(0, 1.05, 0.05);
    addInkOutline(rider, 0.06);
    g.add(rider);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.52), bagMat);
    box.position.set(0, 1.12, 0.5);
    addInkOutline(box, 0.06);
    g.add(box);
    return g;
  }

  private createCowMesh(): THREE.Group {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 1.65, 2.65, 0.78));
    const creamMat = createMattePbrMat(0xf4ece0, pbr, 'organic', { roughness: 0.86 });
    const spotMat = createMattePbrMat(0x7a573e, pbr, 'organic', { roughness: 0.88 });
    const hornMat = createMattePbrMat(0x3b332c, pbr, 'organic', { roughness: 0.52 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.82, 1.85), creamMat);
    torso.position.set(0, 1.08, 0);
    torso.castShadow = true;
    addInkOutline(torso, 0.05);
    g.add(torso);

    const hump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), spotMat);
    hump.position.set(0, 1.56, -0.42);
    addInkOutline(hump, 0.08);
    g.add(hump);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.5, 0.62), creamMat);
    head.position.set(0, 1.24, -1.16);
    head.rotation.x = 0.2;
    addInkOutline(head, 0.06);
    g.add(head);

    for (const sx of [-0.22, 0.22]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 6), hornMat);
      horn.position.set(sx, 1.56, -1.14);
      horn.rotation.z = -sx * 1.4;
      g.add(horn);
    }

    const legGeo = new THREE.BoxGeometry(0.18, 0.75, 0.18);
    for (const [lx, lz] of [[-0.28, -0.65], [0.28, -0.65], [-0.28, 0.65], [0.28, 0.65]]) {
      const leg = new THREE.Mesh(legGeo, creamMat);
      leg.position.set(lx, 0.37, lz);
      addInkOutline(leg, 0.08);
      g.add(leg);
    }
    return g;
  }

  private createStrayDogMesh(): THREE.Group {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 0.75, 1.15, 0.65));
    const furMat = createMattePbrMat(0xc59356, pbr, 'organic', { roughness: 0.88 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.78), furMat);
    body.position.set(0, 0.42, 0);
    addInkOutline(body, 0.08);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.3), furMat);
    head.position.set(0, 0.6, -0.46);
    addInkOutline(head, 0.08);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), furMat);
    tail.position.set(0, 0.62, 0.42);
    tail.rotation.x = -0.5;
    g.add(body, head, tail);
    return g;
  }

  private createPedestrianMesh(shirtColor: number): {
    mesh: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
  } {
    const g = new THREE.Group();
    const pbr = this.textures.pbr;
    g.add(createContactShadowMesh(pbr.contactShadow, 0.92, 0.92, 0.64));
    const shirtMat = createMattePbrMat(shirtColor, pbr, 'fabric');
    const pantsMat = createMattePbrMat(0x2b2d30, pbr, 'fabric');
    const skinMat = createMattePbrMat(0x9f6b47, pbr, 'organic', { roughness: 0.74 });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.72, 0.24), pantsMat);
    legs.position.y = 0.36;
    addInkOutline(legs, 0.06);
    g.add(legs);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.28), shirtMat);
    torso.position.y = 1.04;
    addInkOutline(torso, 0.06);
    g.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.19, 1), skinMat);
    head.position.y = 1.58;
    addInkOutline(head, 0.08);
    g.add(head);

    const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.13);
    const leftArm = new THREE.Mesh(armGeo, shirtMat);
    leftArm.position.set(-0.31, 1.04, 0);
    const rightArm = new THREE.Mesh(armGeo, shirtMat);
    rightArm.position.set(0.31, 1.04, 0);
    g.add(leftArm, rightArm);

    return { mesh: g, leftArm, rightArm };
  }
}
