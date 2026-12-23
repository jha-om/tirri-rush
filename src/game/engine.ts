import * as THREE from 'three';
import { DelhiTrafficSystem, type TrafficKind } from './ai';
import { TirriAudioEngine } from './audio';
import { PALETTE, PHYSICS, SECTORS, TIRRI_SKINS, type SkinId } from './constants';
import { DelhiScenery } from './delhiScenery';
import { TirriDvdPlayer } from './dvdPlayer';
import { InputController } from './input';
import { loadLocalRuns, saveLocalRun } from './localRuns';
import { DelhiPassengerSystem } from './passengers';
import { TirriPhysics } from './physics';
import { pickDelhiShout, resetShoutSequence, speakDelhiHindi } from './shouts';
import { createProceduralTextures, type ProceduralTextureBundle } from './textures';
import { TirriRig } from './tirriMesh';
import { DelhiTrack } from './track';
import type {
  CalloutEvent,
  FastFrameTelemetry,
  GamePhase,
  HudSnapshot,
  InputState,
  PhysicsEvent,
  SavedRunRecord,
  SectorDeltaEvent,
  ShakeProfile,
  StreetShout,
} from './types';
import { VfxPoolSystem } from './vfx';
import { DelhiWeaponSystem } from './weapons';
import { DelhiWorldArt } from './worldArt';

export interface EngineCallbacks {
  onHudSnapshot: (snapshot: HudSnapshot) => void;
  onFastFrame: (telemetry: FastFrameTelemetry) => void;
}

export class TirriGameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sun: THREE.DirectionalLight;

  private readonly textures: ProceduralTextureBundle;
  private readonly track: DelhiTrack;
  private readonly worldArt: DelhiWorldArt;
  private readonly delhiScenery: DelhiScenery;
  private readonly tirri: TirriRig;
  private readonly physics = new TirriPhysics();
  private readonly traffic: DelhiTrafficSystem;
  private readonly passengers: DelhiPassengerSystem;
  private readonly weapons: DelhiWeaponSystem;
  private readonly vfx = new VfxPoolSystem();
  private readonly audio = new TirriAudioEngine();
  private readonly dvd: TirriDvdPlayer;
  private readonly input: InputController;

  private readonly projVec = new THREE.Vector3();

  private phase: GamePhase = 'title';
  private skinId: SkinId = 'badmash-blue';
  private localHistory: SavedRunRecord[] = [];
  private lastRunSummary: SavedRunRecord | null = null;
  private bestTimeMs: number | null = null;
  private finalTimeMs: number | null = null;

  private scootersAmmo = 1;
  private scooterKills = 0;
  private hornCooldown = 0;

  private currentSectorSplitsMs: number[] = [];
  private highestSectorCrossed = 0;
  private sectorDeltaId = 0;
  private activeSectorDelta: SectorDeltaEvent | null = null;
  private sectorDeltaTimer = 0;

  private shoutId = 0;
  private activeShout: StreetShout | null = null;

  private rafId = 0;
  private lastTimestamp = 0;
  private accumulator = 0;
  private simTimeSec = 0;
  private idleTime = 0;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private flashAlpha = 0;

  private shakeTimer = 0;
  private shakeDuration = 0.2;
  private shakeMagY = 0;
  private shakeMagX = 0;
  private currentFov = 58;
  private cameraRoll = 0;

  private calloutId = 0;
  private activeCallout: CalloutEvent | null = null;
  private calloutTimer = 0;
  private mudStampId = 0;
  private readonly eventScratch: PhysicsEvent[] = [];

  constructor(container: HTMLElement, callbacks: EngineCallbacks, isTouchDevice: boolean) {
    this.container = container;
    this.callbacks = callbacks;

    this.localHistory = loadLocalRuns();
    if (this.localHistory.length > 0) {
      this.bestTimeMs = this.localHistory[0].timeMs;
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.skyHorizon);
    this.scene.fog = new THREE.FogExp2(PALETTE.hazeFog, 0.0062);

    this.camera = new THREE.PerspectiveCamera(
      58,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      360
    );

    this.sun = this.buildSkyAndLighting();

    this.textures = createProceduralTextures(TIRRI_SKINS);
    this.track = new DelhiTrack(this.textures);
    this.worldArt = new DelhiWorldArt(this.textures);
    this.delhiScenery = new DelhiScenery(this.textures);
    this.tirri = new TirriRig(this.textures, this.skinId);
    this.traffic = new DelhiTrafficSystem(this.textures);
    this.passengers = new DelhiPassengerSystem(this.textures);
    this.weapons = new DelhiWeaponSystem(this.textures);
    this.dvd = new TirriDvdPlayer(this.audio, () => this.emitHudSnapshot());

    this.scene.add(this.track.group);
    this.scene.add(this.worldArt.group);
    this.scene.add(this.delhiScenery.group);
    this.scene.add(this.tirri.root);
    this.scene.add(this.traffic.group);
    this.scene.add(this.passengers.group);
    this.scene.add(this.weapons.group);
    this.scene.add(this.vfx.group);

    this.input = new InputController(
      this.renderer.domElement,
      {
        onFirstGesture: () => this.audio.unlock(),
        onRestart: () => {
          if (this.phase !== 'title') this.restartRun();
        },
        onStartRace: () => {
          if (this.phase === 'title') this.startRace();
        },
        onFireScooter: () => this.fireScooter(),
        onHonk: () => this.honkHorn(),
        onToggleMute: () => this.toggleMute(),
        onDvdPrev: () => this.dvdPrevTrack(),
        onDvdNext: () => this.dvdNextTrack(),
        onDvdTogglePlay: () => this.dvdTogglePlay(),
      },
      isTouchDevice
    );

    window.addEventListener('resize', this.handleResize);

    this.syncTirriPose(0.016);
    this.updateCamera(0.016);
    this.emitHudSnapshot();

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private buildSkyAndLighting(): THREE.DirectionalLight {
    const skyGeo = new THREE.SphereGeometry(240, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(PALETTE.skyZenith) },
        bottomColor: { value: new THREE.Color(PALETTE.skyHorizon) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y * 1.85, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.72)), 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 3200),
      new THREE.MeshBasicMaterial({ color: 0x8f795d })
    );
    ground.rotation.x = -Math.PI * 0.5;
    ground.position.set(0, -1.6, -700);
    this.scene.add(ground);

    const hemi = new THREE.HemisphereLight(0xfde3bd, 0x7c674f, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffdfb0, 1.35);
    sun.position.set(32, 48, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    this.scene.add(sun);
    this.scene.add(sun.target);
    return sun;
  }

  startRace(): void {
    this.audio.unlock();
    this.phase = 'racing';
    this.resetRunState();
    this.dvd.ensurePlayingIfAttached();
    this.audio.playMusicalHorn();
    this.pushCallout('CHAL BETA! PICK SAWAARI FOR METRO STOPS!', 'gold');
    this.emitHudSnapshot();
  }

  restartRun(): void {
    this.audio.unlock();
    this.phase = 'racing';
    this.resetRunState();
    this.pushCallout('RESET — DOBAARA MARO!', 'gold');
    this.emitHudSnapshot();
  }

  private resetRunState(): void {
    this.finalTimeMs = null;
    this.lastRunSummary = null;
    this.hitstopTimer = 0;
    this.flashAlpha = 0;
    this.shakeTimer = 0;
    this.accumulator = 0;
    this.scootersAmmo = 1;
    this.scooterKills = 0;
    this.hornCooldown = 0;
    this.currentSectorSplitsMs = [];
    this.highestSectorCrossed = 0;
    this.activeSectorDelta = null;
    this.sectorDeltaTimer = 0;
    this.activeShout = null;
    resetShoutSequence();

    this.physics.reset();
    this.track.resetHazardCooldowns();
    this.traffic.reset();
    this.passengers.reset();
    this.weapons.reset();
    this.vfx.reset();
    this.tirri.setBullbarVisible(false);
    this.tirri.setPassengerColors([]);
  }

  selectSkin(skinId: SkinId): void {
    this.audio.unlock();
    this.skinId = skinId;
    this.tirri.applySkin(skinId, true);
    this.audio.playCloseCall();
    this.emitHudSnapshot();
  }

  setAutoThrottle(enabled: boolean): void {
    this.input.setAutoThrottle(enabled);
    this.emitHudSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    const nextMuted = !this.audio.isMuted();
    this.audio.setMuted(nextMuted);
    this.dvd.syncMute();
    if (!nextMuted) {
      this.audio.playPassingBeep();
    }
    this.emitHudSnapshot();
  }

  toggleDvdAttached(): void {
    this.audio.unlock();
    const next = !this.dvd.isAttached();
    this.dvd.setAttached(next);
    this.tirri.setDvdAttached(next, true);
    this.pushCallout(next ? '6283-IC DVD ATTACHED!' : 'DVD SYSTEM REMOVED', 'gold');
    this.emitHudSnapshot();
  }

  dvdTogglePlay(): void {
    if (!this.dvd.isAttached()) return;
    this.dvd.togglePlay();
    this.emitHudSnapshot();
  }

  dvdNextTrack(): void {
    if (!this.dvd.isAttached()) return;
    this.dvd.nextTrack();
    const st = this.dvd.getState();
    this.pushCallout(`DVD >> TRACK ${st.trackIndex + 1}`, 'gold');
    this.emitHudSnapshot();
  }

  dvdPrevTrack(): void {
    if (!this.dvd.isAttached()) return;
    this.dvd.prevTrack();
    const st = this.dvd.getState();
    this.pushCallout(`DVD << TRACK ${st.trackIndex + 1}`, 'gold');
    this.emitHudSnapshot();
  }

  dvdCycleVolume(): void {
    if (!this.dvd.isAttached()) return;
    this.dvd.cycleVolume();
    this.emitHudSnapshot();
  }

  dvdAddLocalFiles(files: FileList): void {
    this.dvd.addLocalFiles(files);
    this.tirri.setDvdAttached(true, true);
    this.pushCallout('USB SONG LOADED!', 'green');
    this.emitHudSnapshot();
  }

  fireScooter(): void {
    if (this.phase !== 'racing' || this.scootersAmmo <= 0) return;
    this.audio.unlock();
    this.scootersAmmo -= 1;
    const st = this.physics.state;
    this.weapons.launchExplodingScooter(st.s, st.lat, st.speed);
    this.audio.playScooterLaunch();
    this.vfx.emitSparks(st.worldX, st.worldY + 0.4, st.worldZ - 1.2, 8, false);
    this.emitHudSnapshot();
  }

  honkHorn(): void {
    if (this.phase !== 'racing' || this.hornCooldown > 0) return;
    this.audio.unlock();
    this.hornCooldown = PHYSICS.HORN_COOLDOWN;
    const st = this.physics.state;
    this.audio.playMusicalHorn();
    this.weapons.triggerHornRing(st.worldX, st.worldY, st.worldZ);
    const affected = this.traffic.applyHornScatter(st.s, st.lat);
    this.pushCallout(affected > 0 ? 'PEEP-PEEP! SIDE DE BHAI!' : 'HORN OK PLEASE!', 'gold');
    this.emitHudSnapshot();
  }

  setTouchControl(control: keyof InputState, pressed: boolean): void {
    this.input.setTouchControl(control, pressed);
  }

  private triggerDelhiShout(
    target: TrafficKind | 'barrier',
    worldX: number,
    worldY: number,
    worldZ: number
  ): void {
    const line = pickDelhiShout(target);
    this.shoutId += 1;
    const projected = this.projectWorldToScreenPct(worldX, worldY, worldZ);

    this.activeShout = {
      id: this.shoutId,
      hindi: line.hindi,
      hinglish: line.hinglish,
      speaker: line.speaker,
      screenX: projected.x,
      screenY: projected.y,
      worldX,
      worldY,
      worldZ,
      ttl: 1.95,
    };

    speakDelhiHindi(line.hindi, this.audio.isMuted());
    this.audio.playAngryTrafficShout(target === 'dtc_bus' || target === 'wrong_suv');
  }

  private triggerCustomShout(
    speaker: string,
    hindi: string,
    hinglish: string,
    worldX: number,
    worldY: number,
    worldZ: number
  ): void {
    this.shoutId += 1;
    const projected = this.projectWorldToScreenPct(worldX, worldY, worldZ);
    this.activeShout = {
      id: this.shoutId,
      hindi,
      hinglish,
      speaker,
      screenX: projected.x,
      screenY: projected.y,
      worldX,
      worldY,
      worldZ,
      ttl: 1.85,
    };
  }

  private projectWorldToScreenPct(wx: number, wy: number, wz: number): { x: number; y: number } {
    this.projVec.set(wx, wy, wz).project(this.camera);
    const rawX = (this.projVec.x * 0.5 + 0.5) * 100;
    const rawY = (-this.projVec.y * 0.5 + 0.5) * 100;
    const behind = this.projVec.z > 1;
    return {
      x: Math.max(20, Math.min(80, behind ? 50 : rawX)),
      y: Math.max(18, Math.min(54, behind ? 30 : rawY - 6)),
    };
  }

  private triggerHitstop(durationSec = 0.045): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, durationSec);
  }

  private triggerShake(profile: ShakeProfile): void {
    switch (profile) {
      case 'pothole':
        this.shakeDuration = 0.22;
        this.shakeMagX = 0.09;
        this.shakeMagY = 0.34;
        break;
      case 'puddle':
        this.shakeDuration = 0.18;
        this.shakeMagX = 0.14;
        this.shakeMagY = 0.08;
        break;
      case 'scrape':
        this.shakeDuration = 0.32;
        this.shakeMagX = 0.28;
        this.shakeMagY = 0.14;
        break;
      case 'manhole':
        this.shakeDuration = 0.42;
        this.shakeMagX = 0.38;
        this.shakeMagY = 0.48;
        break;
      case 'landing':
        this.shakeDuration = 0.16;
        this.shakeMagX = 0.05;
        this.shakeMagY = 0.2;
        break;
      case 'explosion':
        this.shakeDuration = 0.44;
        this.shakeMagX = 0.45;
        this.shakeMagY = 0.45;
        break;
      case 'shove':
        this.shakeDuration = 0.24;
        this.shakeMagX = 0.3;
        this.shakeMagY = 0.14;
        break;
    }
    this.shakeTimer = this.shakeDuration;
  }

  private pushCallout(text: string, tone: CalloutEvent['tone']): void {
    this.calloutId += 1;
    this.activeCallout = { id: this.calloutId, text, tone };
    this.calloutTimer = 1.45;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const clampedDt = Math.min(PHYSICS.MAX_FRAME_DT, Math.max(0, rawDt));

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - clampedDt * 8.5);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - clampedDt);
      this.renderer.render(this.scene, this.camera);
      this.emitFastFrame();
      return;
    }

    this.accumulator += clampedDt;
    const fixedDt = PHYSICS.FIXED_DT;

    while (this.accumulator >= fixedDt) {
      this.fixedStep(fixedDt);
      this.accumulator -= fixedDt;
    }

    this.syncTirriPose(clampedDt);
    this.worldArt.update(this.simTimeSec);
    this.delhiScenery.update(clampedDt);
    this.vfx.update(clampedDt);
    this.dvd.update(clampedDt);

    const st = this.physics.state;
    this.updateCamera(clampedDt);

    if (this.activeShout) {
      const p = this.projectWorldToScreenPct(
        this.activeShout.worldX,
        this.activeShout.worldY,
        this.activeShout.worldZ
      );
      this.activeShout.screenX = p.x;
      this.activeShout.screenY = p.y;
    }

    this.renderer.render(this.scene, this.camera);

    this.audio.updateContinuous({
      speedKmh: st.speed * 3.6,
      isBoosting: st.isBoosting,
      overdriveActive: st.overdriveTimer > 0,
      twoWheelActive: st.twoWheelActive,
      balanceRisk: st.balanceRisk,
      isScraping: st.scrapeTimer > 0,
      inMetroSector: st.sectorIndex === 1,
      isRacing: this.phase === 'racing',
      isReversing: st.speed < -0.25,
      musicPlaying: this.dvd.isPlayingMusic(),
    });

    this.emitFastFrame();

    this.hudEmitAccum += clampedDt;
    if (this.hudEmitAccum >= 0.055) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  };

  private emitFastFrame(): void {
    const st = this.physics.state;
    const speedLinesAlpha =
      this.phase === 'racing' && st.speed > 17.5
        ? Math.min(1, (st.speed - 17.5) / 8.0)
        : 0;
    this.callbacks.onFastFrame({
      elapsedMs: this.finalTimeMs ?? Math.max(0, st.elapsedMs + st.penaltyMs),
      nimbuAngleRad: st.nimbuAngle,
      nimbuBouncePx: st.nimbuBounce,
      speedLinesAlpha,
      flashAlpha: this.flashAlpha,
    });
  }

  private fixedStep(dt: number): void {
    this.simTimeSec += dt;

    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer === 0) this.activeCallout = null;
    }
    if (this.sectorDeltaTimer > 0) {
      this.sectorDeltaTimer = Math.max(0, this.sectorDeltaTimer - dt);
      if (this.sectorDeltaTimer === 0) this.activeSectorDelta = null;
    }
    if (this.activeShout) {
      this.activeShout.ttl -= dt;
      if (this.activeShout.ttl <= 0) this.activeShout = null;
    }
    if (this.hornCooldown > 0) {
      this.hornCooldown = Math.max(0, this.hornCooldown - dt);
    }

    if (this.phase === 'title') {
      this.idleTime += dt;
      this.physics.stepIdle(dt, this.idleTime);
      this.traffic.step(dt, this.simTimeSec, 0, 0, 0, 0, this.track.hazards, false);
      this.passengers.step(dt, this.simTimeSec, 0, 0, 0, false);
      return;
    }

    const inputState = this.input.read();
    this.eventScratch.length = 0;
    this.physics.step(dt, inputState, this.track, this.eventScratch);

    for (const ev of this.eventScratch) {
      this.handlePhysicsEvent(ev);
    }

    const st = this.physics.state;

    if (this.phase === 'racing' && st.sectorIndex > this.highestSectorCrossed) {
      const crossedIdx = this.highestSectorCrossed;
      this.highestSectorCrossed = st.sectorIndex;
      const splitMs = Math.round(Math.max(0, st.elapsedMs + st.penaltyMs));
      this.currentSectorSplitsMs[crossedIdx] = splitMs;

      const refRun = this.localHistory[0] ?? null;
      if (refRun && typeof refRun.sectorSplitsMs[crossedIdx] === 'number') {
        this.sectorDeltaId += 1;
        this.activeSectorDelta = {
          id: this.sectorDeltaId,
          sectorIndex: crossedIdx,
          deltaMs: splitMs - refRun.sectorSplitsMs[crossedIdx],
          splitMs,
        };
        this.sectorDeltaTimer = 2.6;
      }
    }

    const pEv = this.passengers.step(
      dt,
      this.simTimeSec,
      st.s,
      st.lat,
      st.speed,
      this.phase === 'racing'
    );
    for (const b of pEv.boarded) {
      this.tirri.setPassengerColors(this.passengers.getOnboardColors());
      this.audio.playPassengerChime(false);
      this.physics.addBoost(0.15);
      this.vfx.emitSparks(b.x, b.y, b.z, 10, true);
      this.pushCallout(`${b.name} -> ${b.destShort} (+₹${b.fare})`, 'green');
      this.triggerCustomShout(b.name, b.hindiAsk, b.hinglishAsk, b.x, b.y + 1.2, b.z);
    }
    for (const d of pEv.droppedOff) {
      this.tirri.setPassengerColors(this.passengers.getOnboardColors());
      this.audio.playPassengerChime(true);
      this.physics.addBoost(0.25 * d.count);
      st.penaltyMs -= d.count * 1000;
      this.vfx.emitSparks(d.x, d.y, d.z, 18, true);
      this.pushCallout(
        `LEFT RICKSHAW: ${d.count} @ ${d.standShort} (+₹${d.fareEarned})`,
        'green'
      );
      this.triggerCustomShout(
        d.standName,
        `धन्यवाद भैया! ${d.standShort} उतर गया ✓`,
        `DHANYAVAAD BHAIYA! ${d.names.join(', ')} LEFT ✓`,
        d.x,
        d.y + 1.2,
        d.z
      );
    }
    for (const rej of pEv.fullRejections) {
      this.audio.playFullRejectTone();
      speakDelhiHindi('भैया जगह कहाँ है', this.audio.isMuted());
      this.pushCallout('TIRRI FULL (4/4)! DROP AT METRO STOP!', 'gold');
      this.triggerCustomShout(
        rej.name,
        'भैया जगह कहाँ है?!',
        'BHAIYA JGAH KAHA HAI?!',
        rej.x,
        rej.y,
        rej.z
      );
    }

    const aiEv = this.traffic.step(
      dt,
      this.simTimeSec,
      st.s,
      st.lat,
      st.yOffset,
      st.speed,
      this.track.hazards,
      this.phase === 'racing'
    );

    if (aiEv.closeCalls > 0) {
      st.closeCalls += aiEv.closeCalls;
      this.physics.addBoost(0.12 * aiEv.closeCalls);
      this.audio.playCloseCall();
      this.pushCallout('CUTTING CLOSE! +BOOST', 'green');
    }

    if (aiEv.dogBarks > 0) {
      this.audio.playDogYap();
    }

    if (aiEv.passingBeeps > 0) {
      this.audio.playPassingBeep();
    }

    for (const col of aiEv.collisions) {
      const kind = col.actor.kind;

      if (col.isNewImpact && kind !== 'cow' && st.hasBullbar) {
        this.physics.applyTrafficBump(false);
        this.traffic.shoveActorWithBullbar(col.actor, st.lat);
        this.tirri.setBullbarVisible(false);
        this.audio.playBullbarClang();
        this.triggerShake('shove');
        this.vfx.emitSparks(col.impactX, col.impactY - 1.2, col.impactZ, 18, false);
        this.pushCallout('BULLBAR SHOVE! CLANG!', 'gold');
        this.triggerDelhiShout(kind, col.impactX, col.impactY, col.impactZ);
        continue;
      }

      this.physics.applySolidPush(col.newS, col.newLat, col.maxForwardSpeed, col.yawImpulse);

      if (col.isNewImpact) {
        if (kind === 'cow') {
          this.physics.applyCowPenalty();
          this.audio.playCowWhistle();
          this.triggerShake('manhole');
          this.pushCallout('OYE! GAI HAI! +2.0s', 'red');
          const pedAnchor = this.traffic.triggerNearestPedestrianCowReaction(
            col.actor.s,
            col.actor.lat
          );
          this.triggerDelhiShout('cow', pedAnchor.x, pedAnchor.y, pedAnchor.z);
        } else {
          const heavy = kind === 'dtc_bus' || kind === 'wrong_suv';
          this.physics.applyTrafficBump(heavy);
          this.audio.playPotholeThud(heavy);
          this.triggerShake(heavy ? 'manhole' : 'scrape');
          this.vfx.emitSparks(col.impactX, col.impactY - 1.3, col.impactZ, heavy ? 16 : 10, false);
          this.triggerDelhiShout(kind, col.impactX, col.impactY, col.impactZ);
        }
      }
    }

    const wEv = this.weapons.step(
      dt,
      this.simTimeSec,
      st.s,
      st.lat,
      st.worldX,
      st.worldY,
      st.worldZ,
      this.traffic
    );

    for (const p of wEv.pickupsCollected) {
      this.audio.playPickup(p.kind);
      if (p.kind === 'scooter') {
        this.scootersAmmo = Math.min(PHYSICS.MAX_SCOOTERS, this.scootersAmmo + 1);
        this.pushCallout('SCOOTER AMMO +1! PRESS [E] TO BLAST TRAFFIC!', 'gold');
      } else if (p.kind === 'chai') {
        this.physics.applyChaiPickup();
        this.pushCallout('GARAM KULHAD CHAI! +35% BOOST', 'green');
      } else if (p.kind === 'copper_wire') {
        this.physics.applyCopperWire();
        this.pushCallout('JUGAAD OVERDRIVE! 4s', 'gold');
      } else if (p.kind === 'bullbar') {
        this.physics.applyBullbar();
        this.tirri.setBullbarVisible(true);
        this.pushCallout('WELDED BULLBAR EQUIPPED!', 'green');
      }
      this.vfx.emitSparks(p.x, p.y, p.z, 12, p.kind === 'copper_wire');
    }

    for (const sm of wEv.scooterSmokePos) {
      if (Math.random() < 0.55) {
        this.vfx.emitPuffs(sm.x, sm.y, sm.z, 1, 'smoke');
        this.vfx.emitSparks(sm.x, sm.y, sm.z, 1, false);
      }
    }

    for (const boom of wEv.scooterExplosions) {
      this.vfx.emitExplosion(boom.x, boom.y, boom.z);
      this.audio.playScooterExplosion();
      this.triggerShake('explosion');
      if (boom.hitActor) {
        this.flashAlpha = 0.72;
        this.triggerHitstop(0.045);
        this.scooterKills += 1;
        this.physics.addBoost(0.25);
        this.physics.state.nimbuBounceVel += 48;
        const msg =
          boom.hitActor.kind === 'dtc_bus'
            ? 'DTC BUS BLASTED! +25% BOOST'
            : boom.hitActor.kind === 'wrong_suv'
              ? 'WRONG-SIDE SUV BOOM! +25%'
              : 'SCOOTER BOOM! +25% BOOST';
        this.pushCallout(msg, 'gold');
      }
    }
  }

  private handlePhysicsEvent(ev: PhysicsEvent): void {
    switch (ev.type) {
      case 'pothole_dry':
        this.audio.playPotholeThud(false);
        this.triggerShake('pothole');
        this.vfx.emitPuffs(ev.x, ev.y, ev.z, 7, 'dust');
        this.pushCallout('DHADAK! POTHOLE!', 'red');
        break;
      case 'puddle_hit':
        this.audio.playPuddleSplash();
        this.triggerShake('puddle');
        this.vfx.emitPuffs(ev.x, ev.y, ev.z, 12, 'mud');
        this.mudStampId += 1;
        break;
      case 'manhole_wipeout':
        this.audio.playPotholeThud(true);
        this.triggerHitstop(0.045);
        this.triggerShake('manhole');
        this.vfx.emitSparks(ev.x, ev.y + 0.3, ev.z, 18, false);
        this.vfx.emitPuffs(ev.x, ev.y, ev.z, 12, 'smoke');
        this.pushCallout('ARRE! OPEN MANHOLE!', 'red');
        break;
      case 'barrier_bump':
        this.audio.playPotholeThud(true);
        this.triggerShake('scrape');
        this.vfx.emitSparks(ev.x, ev.y - 1.0, ev.z, 12, false);
        this.triggerDelhiShout('barrier', ev.x, ev.y, ev.z);
        break;
      case 'bullbar_save':
        this.tirri.setBullbarVisible(false);
        this.audio.playBullbarClang();
        this.triggerShake('shove');
        this.vfx.emitSparks(ev.x, ev.y, ev.z, 18, false);
        this.pushCallout('BULLBAR SAVED YOU!', 'green');
        break;
      case 'speedbreaker_jump':
        this.vfx.emitPuffs(ev.x, ev.y, ev.z, 5, 'dust');
        this.pushCallout('UDAAN! AIRTIME!', 'gold');
        break;
      case 'landing_boost':
        this.audio.playCloseCall();
        this.triggerShake('landing');
        this.vfx.emitSparks(ev.x, ev.y, ev.z, 10, true);
        this.pushCallout('CLEAN LANDING! +BOOST', 'green');
        break;
      case 'scrape_slide':
        this.audio.playPotholeThud(false);
        this.triggerShake('scrape');
        this.vfx.emitSparks(ev.x, ev.y, ev.z, 20, false);
        this.pushCallout('ZYADA TILT HO GAYA!', 'red');
        break;
      case 'two_wheel_spark':
        this.vfx.emitSparks(ev.x, ev.y, ev.z, 2, false);
        break;
      case 'boost_spark':
        this.vfx.emitSparks(ev.x, ev.y, ev.z + 0.9, 2, true);
        break;
      case 'shoulder_dust':
        this.vfx.emitPuffs(ev.x, ev.y, ev.z + 0.7, 2, 'dust');
        break;
      case 'gali_enter':
        this.audio.playCloseCall();
        this.pushCallout('GALI SHORTCUT! FULL WASOOL!', 'green');
        break;
      case 'finish': {
        this.completeRun(ev.x, ev.y, ev.z);
        break;
      }
    }
  }

  private completeRun(fx: number, fy: number, fz: number): void {
    const st = this.physics.state;
    this.phase = 'finished';

    // RULE: If ANY passenger is still left in the rickshaw after crossing the finish line -> YOU LOST!
    const leftoverPassengers = this.passengers.getLeftoverPassengers();
    const lostRun = leftoverPassengers.length > 0;

    const totalMs = Math.max(1000, Math.round(st.elapsedMs + st.penaltyMs));
    this.finalTimeMs = totalMs;

    for (let i = 0; i < 3; i++) {
      if (typeof this.currentSectorSplitsMs[i] !== 'number') {
        this.currentSectorSplitsMs[i] = Math.round(totalMs * ((i + 1) / 4));
      }
    }
    this.currentSectorSplitsMs[3] = totalMs;

    const isNewPb = !lostRun && (this.bestTimeMs === null || totalMs < this.bestTimeMs);
    if (lostRun) {
      this.audio.playLoseBuzzer();
      speakDelhiHindi('अरे भैया! मेरा स्टेशन निकल गया! आप हार गए!', this.audio.isMuted());
      this.pushCallout(`YOU LOST! ${leftoverPassengers.length} SAWAARI LEFT ONBOARD!`, 'red');
    } else {
      this.audio.playFinishFanfare();
      if (isNewPb) {
        this.bestTimeMs = totalMs;
        this.pushCallout('NEW PERSONAL BEST!', 'green');
      } else {
        this.pushCallout('CHAI STOP REACHED!', 'gold');
      }
    }

    const rank = this.traffic.getRacePosition(st.s);
    const totalPotholes = this.track.hazards.filter((h) => h.kind === 'dry' || h.kind === 'manhole').length;

    const record: SavedRunRecord = {
      id: `run-${Date.now()}`,
      createdAt: new Date().toISOString(),
      driverLabel: 'UNVERIFIED RIDER',
      timeMs: totalMs,
      sectorSplitsMs: this.currentSectorSplitsMs.slice(0, 4),
      scootersDestroyed: this.scooterKills,
      potholesHit: st.potholesHit,
      potholesTotal: totalPotholes,
      cowPenalties: st.cowPenalties,
      cowsTotal: this.traffic.getTotalCows(),
      closeCalls: st.closeCalls,
      passengersDelivered: this.passengers.getDeliveredCount(),
      fareEarnedInr: this.passengers.getTotalFare(),
      topSpeedKmh: Math.round(st.topSpeed * 3.6),
      airtimeSec: Number(st.airtimeTotal.toFixed(2)),
      racePosition: rank.position,
      totalRacers: rank.total,
      skinId: this.skinId,
      trafficHits: st.trafficHits,
      isNewPb,
      lostRun,
      leftoverPassengers,
    };

    this.lastRunSummary = record;
    if (!lostRun) {
      this.localHistory = saveLocalRun(record);
    }

    this.vfx.emitPuffs(fx, fy + 0.2, fz, 18, 'smoke');
    this.emitHudSnapshot();
  }

  private syncTirriPose(dt: number): void {
    const st = this.physics.state;
    this.tirri.root.position.set(st.worldX, st.worldY, st.worldZ);
    this.tirri.root.rotation.y = -st.worldHeading;
    this.tirri.updateVisuals({
      dt,
      speed: st.speed,
      steerVisual: st.steerSmooth,
      rollAngle: st.rollAngle,
      pitchAngle: st.pitchAngle,
      squashY: st.squashY,
      idleTime: this.idleTime,
      isIdle: this.phase === 'title',
      overdriveActive: st.overdriveTimer > 0,
      beatPulse: this.dvd.getBeatPulse(),
    });

    this.sun.position.set(st.worldX + 26, st.worldY + 42, st.worldZ + 18);
    this.sun.target.position.set(st.worldX, st.worldY, st.worldZ - 10);
  }

  private updateCamera(dt: number): void {
    const st = this.physics.state;

    if (this.phase === 'title') {
      const orbitAngle = Math.sin(this.idleTime * 0.35) * 0.32 + 0.62;
      const dist = 5.8;
      this.camera.position.set(
        st.worldX + Math.sin(orbitAngle) * dist,
        st.worldY + 2.35,
        st.worldZ + Math.cos(orbitAngle) * dist
      );
      this.camera.lookAt(st.worldX + 0.6, st.worldY + 1.15, st.worldZ - 0.8);
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      return;
    }

    const targetFov = st.isBoosting ? 72 : 58 + Math.min(6, (st.speed / PHYSICS.BASE_MAX_SPEED) * 4);
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, 6.5 * dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const airPullback = Math.min(2.2, st.yOffset * 0.7);
    const revPullback = st.speed < -0.25 ? 1.5 : 0;
    const chaseDist = 6.5 + airPullback + revPullback + (st.isBoosting ? 0.55 : 0);
    const chaseHeight = 3.3 + airPullback * 0.35 + (st.speed < -0.25 ? 0.35 : 0);

    const sinH = Math.sin(st.worldHeading);
    const cosH = Math.cos(st.worldHeading);
    const desiredX = st.worldX - sinH * chaseDist;
    const desiredY = st.worldY + chaseHeight;
    const desiredZ = st.worldZ + cosH * chaseDist;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / Math.max(0.01, this.shakeDuration);
      shakeX = (Math.random() - 0.5) * 2 * this.shakeMagX * decay;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeMagY * decay;
    }

    const lerpRate = Math.min(1, 10.5 * dt);
    this.camera.position.x += (desiredX + shakeX - this.camera.position.x) * lerpRate;
    this.camera.position.y += (desiredY + shakeY - this.camera.position.y) * lerpRate;
    this.camera.position.z += (desiredZ - this.camera.position.z) * lerpRate;

    const lookAhead = 14.5;
    this.camera.lookAt(
      st.worldX + sinH * lookAhead,
      st.worldY + 1.25,
      st.worldZ - cosH * lookAhead
    );

    const targetCamRoll = st.rollAngle * 0.24;
    this.cameraRoll += (targetCamRoll - this.cameraRoll) * Math.min(1, 8 * dt);
    this.camera.rotation.z += this.cameraRoll;
  }

  private emitHudSnapshot(): void {
    const st = this.physics.state;
    const sector = SECTORS[st.sectorIndex] ?? SECTORS[0];
    const rank = this.traffic.getRacePosition(st.s);
    const scooterTargetAhead =
      this.phase === 'racing' &&
      this.scootersAmmo > 0 &&
      this.traffic.hasScooterTargetAhead(st.s, st.lat);

    this.callbacks.onHudSnapshot({
      phase: this.phase,
      speedKmh: Math.round(Math.abs(st.speed) * 3.6),
      isReversing: st.speed < -0.25,
      topSpeedKmh: Math.round(st.topSpeed * 3.6),
      boostCharge: st.boostCharge,
      isBoosting: st.isBoosting,
      overdriveTimer: st.overdriveTimer,
      hasBullbar: st.hasBullbar,
      scootersAmmo: this.scootersAmmo,
      scooterKills: this.scooterKills,
      scooterTargetAhead,
      hornCooldownRatio: Math.max(0, Math.min(1, this.hornCooldown / PHYSICS.HORN_COOLDOWN)),
      racePosition: rank.position,
      totalRacers: rank.total,
      passengersOnboard: this.passengers.getOnboardCount(),
      passengersDelivered: this.passengers.getDeliveredCount(),
      fareEarnedInr: this.passengers.getTotalFare(),
      passengerTickets: this.passengers.getOnboardTickets(st.s),
      twoWheelActive: st.twoWheelActive,
      balanceRisk: st.balanceRisk,
      isScraping: st.scrapeTimer > 0,
      isWipedOut: st.wipeoutTimer > 0,
      airborne: st.yOffset > 0.12,
      sectorIndex: st.sectorIndex,
      sectorName: sector.name,
      progress: Math.max(0, Math.min(1, st.s / PHYSICS.TRACK_LENGTH)),
      potholesHit: st.potholesHit,
      puddlesHit: st.puddlesHit,
      cowPenalties: st.cowPenalties,
      closeCalls: st.closeCalls,
      airtimeTotal: Number(st.airtimeTotal.toFixed(2)),
      penaltyMs: st.penaltyMs,
      finalTimeMs: this.finalTimeMs,
      bestTimeMs: this.bestTimeMs,
      skinId: this.skinId,
      autoThrottle: this.input.getAutoThrottle(),
      muted: this.audio.isMuted(),
      audioActive: this.audio.isRunning(),
      mudStampId: this.mudStampId,
      callout: this.activeCallout,
      sectorDelta: this.activeSectorDelta,
      activeShout: this.activeShout ? { ...this.activeShout } : null,
      lastRunSummary: this.lastRunSummary,
      localHistory: this.localHistory,
      dvd: this.dvd.getState(),
    });
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.dvd.dispose();
    this.audio.dispose();
    this.track.dispose();
    this.worldArt.dispose();
    this.delhiScenery.dispose();
    this.vfx.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
