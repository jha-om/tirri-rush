import * as THREE from 'three';
import { PALETTE, TIRRI_SKINS, type SkinId, type TirriSkin } from './constants';
import { addInkOutline, type ProceduralTextureBundle } from './textures';

export interface TirriRigOptions {
  isRival?: boolean;
  hasSpoiler?: boolean;
  rivalColor?: number;
  rivalTarp?: number;
}

/** Stylized cel-shaded Delhi e-rickshaw ("tirri") with Bullbar, Overdrive & optional 6283-IC DVD Deck + Speakers. */
export class TirriRig {
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  readonly frontFork = new THREE.Group();

  private readonly wheels: THREE.Mesh[] = [];
  private readonly bodyMat: THREE.MeshToonMaterial;
  private readonly tarpMat: THREE.MeshToonMaterial;
  private readonly frameMat: THREE.MeshToonMaterial;
  private readonly accentMat: THREE.MeshToonMaterial;
  private readonly rearFlapMat: THREE.MeshToonMaterial;
  private readonly overdriveLedMat: THREE.MeshBasicMaterial;
  private readonly textures: ProceduralTextureBundle;

  private readonly bullbarGroup = new THREE.Group();
  private readonly dvdGroup = new THREE.Group();
  private readonly speakerMeshes: THREE.Mesh[] = [];
  private readonly dvdCabinLeds: THREE.MeshBasicMaterial[] = [];
  private readonly passengerSlots: Array<{ group: THREE.Group; shirtMat: THREE.MeshToonMaterial }> = [];

  private skinHopTimer = 0;
  private dvdAttached = true;

  constructor(textures: ProceduralTextureBundle, initialSkin: SkinId, options?: TirriRigOptions) {
    this.textures = textures;
    const skin = this.resolveSkin(initialSkin);

    const bodyCol = options?.rivalColor ?? skin.body;
    const tarpCol = options?.rivalTarp ?? skin.tarp;

    this.bodyMat = new THREE.MeshToonMaterial({ color: bodyCol, gradientMap: textures.toonGradient });
    this.tarpMat = new THREE.MeshToonMaterial({ color: tarpCol, gradientMap: textures.toonGradient });
    this.frameMat = new THREE.MeshToonMaterial({ color: skin.frame, gradientMap: textures.toonGradient });
    this.accentMat = new THREE.MeshToonMaterial({ color: skin.accent, gradientMap: textures.toonGradient });
    this.rearFlapMat = new THREE.MeshToonMaterial({
      map: textures.rearFlaps.get(skin.id) ?? null,
      gradientMap: textures.toonGradient,
    });
    this.overdriveLedMat = new THREE.MeshBasicMaterial({ color: 0xffaa1d });

    const tireMat = new THREE.MeshToonMaterial({ color: 0x262321, gradientMap: textures.toonGradient });
    const rimMat = new THREE.MeshToonMaterial({ color: 0xd8d1c5, gradientMap: textures.toonGradient });
    const seatMat = new THREE.MeshToonMaterial({ color: 0x4b2f24, gradientMap: textures.toonGradient });
    const glassMat = new THREE.MeshToonMaterial({
      color: 0xcfe2e8,
      gradientMap: textures.toonGradient,
      transparent: true,
      opacity: 0.65,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0b3 });
    const tailMat = new THREE.MeshBasicMaterial({ color: PALETTE.challanRed });

    this.root.add(this.chassis);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 2.25), this.bodyMat);
    deck.position.set(0, 0.44, 0.12);
    deck.castShadow = true;
    addInkOutline(deck, 0.04);
    this.chassis.add(deck);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.88, 0.52), this.bodyMat);
    nose.position.set(0, 0.88, -0.82);
    nose.rotation.x = 0.14;
    nose.castShadow = true;
    addInkOutline(nose, 0.045);
    this.chassis.add(nose);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.68, 0.07), glassMat);
    windshield.position.set(0, 1.56, -0.78);
    windshield.rotation.x = 0.16;
    this.chassis.add(windshield);

    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 10), lampMat);
    lamp.rotation.x = Math.PI * 0.5;
    lamp.position.set(0, 0.94, -1.11);
    addInkOutline(lamp, 0.12);
    this.chassis.add(lamp);

    for (const side of [-1, 1] as const) {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 1.48), this.bodyMat);
      sidePanel.position.set(side * 0.58, 0.82, 0.48);
      sidePanel.castShadow = true;
      addInkOutline(sidePanel, 0.06);
      this.chassis.add(sidePanel);

      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 1.25), seatMat);
      cushion.position.set(side * 0.38, 0.68, 0.48);
      this.chassis.add(cushion);
    }

    const driverSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.46), seatMat);
    driverSeat.position.set(0, 0.72, -0.25);
    this.chassis.add(driverSeat);

    const driverTorso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.28), this.accentMat);
    driverTorso.position.set(0, 1.12, -0.24);
    driverTorso.rotation.x = -0.1;
    addInkOutline(driverTorso, 0.07);
    this.chassis.add(driverTorso);

    const driverHead = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18, 1),
      new THREE.MeshToonMaterial({ color: 0x9e6b4b, gradientMap: textures.toonGradient })
    );
    driverHead.position.set(0, 1.56, -0.22);
    addInkOutline(driverHead, 0.09);
    this.chassis.add(driverHead);

    const pillarGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.22, 6);
    const pillarCoords: Array<[number, number]> = [
      [-0.5, -0.74],
      [0.5, -0.74],
      [-0.55, 0.18],
      [0.55, 0.18],
      [-0.55, 1.16],
      [0.55, 1.16],
    ];
    for (const [px, pz] of pillarCoords) {
      const p = new THREE.Mesh(pillarGeo, this.frameMat);
      p.position.set(px, 1.38, pz);
      addInkOutline(p, 0.14);
      this.chassis.add(p);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.16, 2.26), this.tarpMat);
    roof.position.set(0, 2.02, 0.22);
    roof.castShadow = true;
    addInkOutline(roof, 0.035);
    this.chassis.add(roof);

    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 2.28), this.accentMat);
    roofStripe.position.set(0, 2.03, 0.22);
    this.chassis.add(roofStripe);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.14, 0.16), this.frameMat);
    rearBumper.position.set(0, 0.36, 1.28);
    addInkOutline(rearBumper, 0.08);
    this.chassis.add(rearBumper);

    for (const side of [-1, 1] as const) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), tailMat);
      tail.position.set(side * 0.48, 0.56, 1.27);
      this.chassis.add(tail);
    }

    // Rear Copper-Wire Overdrive LED strip
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.07), this.overdriveLedMat);
    ledStrip.position.set(0, 1.92, 1.36);
    this.chassis.add(ledStrip);

    const rearFlap = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.54), this.rearFlapMat);
    rearFlap.position.set(0, 0.86, 1.26);
    this.chassis.add(rearFlap);

    // Racing Rival custom roof spoiler
    if (options?.hasSpoiler) {
      const spoilerMat = new THREE.MeshToonMaterial({ color: 0x1d1916, gradientMap: textures.toonGradient });
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.32), spoilerMat);
      wing.position.set(0, 2.28, 1.2);
      wing.rotation.x = 0.24;
      this.chassis.add(wing);
      for (const sx of [-0.46, 0.46]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 0.12), spoilerMat);
        strut.position.set(sx, 2.15, 1.18);
        this.chassis.add(strut);
      }
    }

    // Welded Steel Bullbar (shown when Bullbar pickup shield is active)
    this.buildBullbarMesh();
    this.bullbarGroup.visible = false;
    this.chassis.add(this.bullbarGroup);

    // 4 Rear Bench Passenger Seats on ALL tirris so AI e-rickshaws visibly carry passengers too!
    this.buildPassengerSlots();

    // Delhi 6283-IC DVD Deck + Twin Black-and-Gold Jali Speakers (attachable option!)
    this.buildDvdSystemMesh();
    this.dvdGroup.visible = !options?.isRival;
    this.dvdAttached = !options?.isRival;
    this.chassis.add(this.dvdGroup);

    // 3 Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.19, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.21, 10);
    hubGeo.rotateZ(Math.PI * 0.5);

    const makeWheel = (): THREE.Mesh => {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = true;
      addInkOutline(tire, 0.07);
      const hub = new THREE.Mesh(hubGeo, rimMat);
      tire.add(hub);
      this.wheels.push(tire);
      return tire;
    };

    this.frontFork.position.set(0, 0.32, -1.04);
    this.frontFork.add(makeWheel());

    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.58), this.tarpMat);
    fender.position.set(0, 0.36, 0);
    this.frontFork.add(fender);
    this.root.add(this.frontFork);

    const rearL = makeWheel();
    rearL.position.set(-0.62, 0.32, 0.86);
    const rearR = makeWheel();
    rearR.position.set(0.62, 0.32, 0.86);
    this.chassis.add(rearL, rearR);
  }


  private buildPassengerSlots(): void {
    // 2 passengers on left bench, 2 on right bench facing inward!
    const seatCoords: Array<[number, number, number]> = [
      [-0.36, 0.78, 0.25],
      [0.36, 0.78, 0.25],
      [-0.36, 0.78, 0.82],
      [0.36, 0.78, 0.82],
    ];
    const skinMat = new THREE.MeshToonMaterial({
      color: 0xa6714d,
      gradientMap: this.textures.toonGradient,
    });

    for (const [sx, sy, sz] of seatCoords) {
      const group = new THREE.Group();
      group.position.set(sx, sy, sz);
      group.visible = false;

      const shirtMat = new THREE.MeshToonMaterial({
        color: 0xe67e22,
        gradientMap: this.textures.toonGradient,
      });
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.28), shirtMat);
      torso.position.y = 0.24;
      addInkOutline(torso, 0.08);
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 1), skinMat);
      head.position.y = 0.62;
      addInkOutline(head, 0.09);

      group.add(torso, head);
      this.chassis.add(group);
      this.passengerSlots.push({ group, shirtMat });
    }
  }

  setPassengerColors(colors: number[]): void {
    for (let i = 0; i < this.passengerSlots.length; i++) {
      const slot = this.passengerSlots[i];
      if (i < colors.length) {
        slot.group.visible = true;
        slot.shirtMat.color.setHex(colors[i]);
      } else {
        slot.group.visible = false;
      }
    }
  }

  private buildBullbarMesh(): void {
    const steelMat = new THREE.MeshToonMaterial({
      color: 0xd0cbc2,
      gradientMap: this.textures.toonGradient,
    });
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.11, 0.11), steelMat);
    crossBar.position.set(0, 0.66, -1.28);
    addInkOutline(crossBar, 0.08);
    const lowerBar = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.09, 0.09), steelMat);
    lowerBar.position.set(0, 0.42, -1.26);
    addInkOutline(lowerBar, 0.08);
    this.bullbarGroup.add(crossBar, lowerBar);

    for (const sx of [-0.52, -0.18, 0.18, 0.52]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.09), steelMat);
      upright.position.set(sx, 0.56, -1.27);
      addInkOutline(upright, 0.1);
      this.bullbarGroup.add(upright);
    }
  }

  /** Authentic Delhi tirri 6283-IC DVD/USB roof deck + twin black/gold square woofer boxes. */
  private buildDvdSystemMesh(): void {
    const boxMat = new THREE.MeshToonMaterial({
      color: 0x221f1c,
      gradientMap: this.textures.toonGradient,
    });
    const faceMat = new THREE.MeshBasicMaterial({ map: this.textures.dvdFaceplate });
    const speakerFaceMat = new THREE.MeshBasicMaterial({ map: this.textures.speakerJali });

    // Overhead canopy DVD / USB head unit right below front roof header
    const headUnit = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.2, 0.28),
      [boxMat, boxMat, boxMat, boxMat, faceMat, boxMat]
    );
    headUnit.position.set(0, 1.84, -0.52);
    addInkOutline(headUnit, 0.06);
    this.dvdGroup.add(headUnit);

    // Twin iconic square black-and-gold speakers bolted under the rear canopy corners (visible from chase cam!)
    const speakerGeo = new THREE.BoxGeometry(0.36, 0.34, 0.26);
    for (const side of [-1, 1] as const) {
      const spk = new THREE.Mesh(speakerGeo, [
        boxMat,
        boxMat,
        boxMat,
        boxMat,
        speakerFaceMat,
        speakerFaceMat,
      ]);
      spk.position.set(side * 0.42, 1.76, 1.12);
      spk.rotation.y = side * 0.14;
      addInkOutline(spk, 0.05);
      this.dvdGroup.add(spk);
      this.speakerMeshes.push(spk);

      // Subtle warm amber/red street indicator bulb beside each speaker
      const ledMat = new THREE.MeshBasicMaterial({ color: 0xffa01a });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.07), ledMat);
      led.position.set(side * 0.42, 1.94, 1.24);
      this.dvdGroup.add(led);
      this.dvdCabinLeds.push(ledMat);
    }
  }

  private resolveSkin(skinId: SkinId): TirriSkin {
    return TIRRI_SKINS.find((s) => s.id === skinId) ?? TIRRI_SKINS[0];
  }

  applySkin(skinId: SkinId, triggerHop = true): void {
    const skin = this.resolveSkin(skinId);
    this.bodyMat.color.setHex(skin.body);
    this.tarpMat.color.setHex(skin.tarp);
    this.frameMat.color.setHex(skin.frame);
    this.accentMat.color.setHex(skin.accent);
    this.rearFlapMat.map = this.textures.rearFlaps.get(skin.id) ?? null;
    this.rearFlapMat.needsUpdate = true;
    if (triggerHop) this.skinHopTimer = 0.32;
  }

  setBullbarVisible(active: boolean): void {
    this.bullbarGroup.visible = active;
  }

  setDvdAttached(attached: boolean, triggerHop = false): void {
    this.dvdAttached = attached;
    this.dvdGroup.visible = attached;
    if (triggerHop) this.skinHopTimer = 0.26;
  }

  updateVisuals(params: {
    dt: number;
    speed: number;
    steerVisual: number;
    rollAngle: number;
    pitchAngle: number;
    squashY: number;
    idleTime: number;
    isIdle: boolean;
    overdriveActive: boolean;
    beatPulse: number;
  }): void {
    const {
      dt,
      speed,
      steerVisual,
      rollAngle,
      pitchAngle,
      squashY,
      idleTime,
      isIdle,
      overdriveActive,
      beatPulse,
    } = params;

    const wheelDelta = (speed / 0.32) * dt;
    for (const w of this.wheels) {
      w.rotation.x -= wheelDelta;
    }

    this.frontFork.rotation.y = -steerVisual * 0.45;

    let hopOffset = 0;
    if (this.skinHopTimer > 0) {
      this.skinHopTimer = Math.max(0, this.skinHopTimer - dt);
      const t = 1 - this.skinHopTimer / 0.32;
      hopOffset = Math.sin(t * Math.PI) * 0.34;
    }

    const idleBob = isIdle ? Math.sin(idleTime * 11) * 0.012 : 0;

    this.chassis.rotation.z = rollAngle;
    this.chassis.rotation.x = pitchAngle;
    this.chassis.position.y = Math.abs(Math.sin(rollAngle)) * 0.32 + hopOffset + idleBob;

    const invSquash = 1 + (1 - squashY) * 0.45;
    this.chassis.scale.set(invSquash, squashY, invSquash);

    // Copper Wire Overdrive blazing warm yellow/red rear LED strip
    if (overdriveActive) {
      const flicker = Math.sin(performance.now() * 0.04) > 0 ? 0xff451a : 0xffdf40;
      this.overdriveLedMat.color.setHex(flicker);
    } else {
      this.overdriveLedMat.color.setHex(0x52311e);
    }

    // Pulse the 3D Delhi DVD speakers to the music beat!
    if (this.dvdAttached) {
      const pulseScale = 1 + beatPulse * 0.15;
      for (let i = 0; i < this.speakerMeshes.length; i++) {
        this.speakerMeshes[i].scale.set(pulseScale, pulseScale, 1 + beatPulse * 0.22);
      }
      if (this.dvdCabinLeds.length === 2) {
        const alt = beatPulse > 0.42;
        this.dvdCabinLeds[0].color.setHex(alt ? 0xff9f1a : 0x6b3a12);
        this.dvdCabinLeds[1].color.setHex(alt ? 0xd63031 : 0x6b3a12);
      }
    }
  }
}
