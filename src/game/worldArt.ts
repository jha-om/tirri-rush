import * as THREE from 'three';
import { GALI_SHORTCUT, PALETTE, PHYSICS } from './constants';
import { SeededRng } from './rng';
import { createHdrEmissiveMat, createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import { sampleMetroViaduct, sampleTrack, trackToWorld } from './track';

/**
 * Handcrafted 4-sector Delhi environment:
 *  S1 Chandni Chowk Bazaar (shops, awnings, tangled cables, marigold swags, Gali Shortcut, Start Chai Tapri)
 *  S2 Metro Pillar Corridor (numbered DMRC viaduct pillars + elevated concrete deck)
 *  S3 Kashmere Gate -> ITO Yamuna Flyover (parapets, lamp posts, smog skyline towers, bridge trusses, pylons)
 *  S4 Connaught Place Outer Circle (Georgian cream-white colonnades + Finish Chai Tapri)
 */
export class DelhiWorldArt {
  readonly group = new THREE.Group();
  private readonly animatedSwags: THREE.Mesh[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureBundle) {
    this.buildChaiTapri(textures, 2.5, 7.6, -1); // Start Chai Tapri beside idling tirri
    this.buildChaiTapri(textures, PHYSICS.TRACK_LENGTH + 9, 7.8, -1); // Victory Finish Chai Tapri
    this.buildSector1ChandniChowk(textures);
    this.buildSector2MetroCorridor(textures);
    this.buildSector3ItoFlyover(textures);
    this.buildSector4ConnaughtPlace(textures);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeometries.push(g);
    return g;
  }

  private mat<T extends THREE.Material>(m: T): T {
    this.disposableMaterials.push(m);
    return m;
  }

  private buildChaiTapri(
    textures: ProceduralTextureBundle,
    s: number,
    lat: number,
    facingSign: 1 | -1
  ): void {
    const pos = trackToWorld(s, lat);
    const stall = new THREE.Group();
    stall.position.set(pos.x, pos.y, pos.z);
    stall.rotation.y = -pos.sample.heading + (facingSign < 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

    const woodMat = this.mat(createMattePbrMat(0x7b5233, textures.pbr, 'wood'));
    const tarpMat = this.mat(createMattePbrMat(0x265d91, textures.pbr, 'fabric'));
    const steelMat = this.mat(createMetalMat(0xe2ded4, textures.pbr, 0.2, 0.9));
    const signMat = this.mat(
      new THREE.MeshStandardMaterial({ map: textures.chaiTapriSign, roughness: 0.45, metalness: 0.12 })
    );
    const bulbMat = this.mat(createHdrEmissiveMat(0xffd875, 3.6));

    const counter = new THREE.Mesh(this.geo(new THREE.BoxGeometry(3.4, 1.1, 1.4)), woodMat);
    counter.position.set(0, 0.55, 0);
    counter.castShadow = true;
    addInkOutline(counter, 0.04);
    stall.add(counter);

    const poleGeo = this.geo(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 6));
    for (const [px, pz] of [[-1.55, -0.6], [1.55, -0.6], [-1.55, 0.6], [1.55, 0.6]]) {
      const pole = new THREE.Mesh(poleGeo, woodMat);
      pole.position.set(px, 1.35, pz);
      stall.add(pole);
    }

    const roof = new THREE.Mesh(this.geo(new THREE.BoxGeometry(3.9, 0.16, 2.0)), tarpMat);
    roof.position.set(0, 2.75, 0.08);
    roof.rotation.x = 0.12;
    addInkOutline(roof, 0.04);
    stall.add(roof);

    const sign = new THREE.Mesh(this.geo(new THREE.BoxGeometry(3.2, 0.82, 0.12)), signMat);
    sign.position.set(0, 2.88, 0.96);
    addInkOutline(sign, 0.04);
    stall.add(sign);

    // Aluminum chai patila + kettle on counter
    const kettle = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.18, 0.24, 0.34, 10)), steelMat);
    kettle.position.set(-0.5, 1.28, 0.1);
    addInkOutline(kettle, 0.08);
    stall.add(kettle);

    const bulb = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.14, 10, 10)), bulbMat);
    bulb.position.set(0, 2.38, 0.55);
    const warmLamp = new THREE.PointLight(0xffb85c, 4.2, 16, 1.8);
    warmLamp.position.set(0, 2.25, 0.85);
    stall.add(bulb, warmLamp);

    this.group.add(stall);
  }

  private buildSector1ChandniChowk(textures: ProceduralTextureBundle): void {
    const rng = new SeededRng(1101);
    const shutterMats = textures.shopShutters.map((t) =>
      this.mat(
        new THREE.MeshStandardMaterial({
          map: t,
          normalMap: textures.pbr.shutterNormal,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: textures.pbr.shutterRoughness,
          roughness: 1.0,
          metalness: 0.42,
          envMapIntensity: 1.05,
        })
      )
    );
    const plasterMats = textures.plasterWalls.map((t) =>
      this.mat(
        new THREE.MeshStandardMaterial({
          map: t,
          normalMap: textures.pbr.plasterNormal,
          normalScale: new THREE.Vector2(0.65, 0.65),
          roughnessMap: textures.pbr.plasterRoughness,
          roughness: 1.0,
          metalness: 0.02,
          envMapIntensity: 0.72,
        })
      )
    );
    const awningColors = [0xd63031, 0x1f5fa8, 0x197a4b, 0xd99116];
    const awningMats = awningColors.map((c) => this.mat(createMattePbrMat(c, textures.pbr, 'fabric')));
    const cableMat = this.mat(createMattePbrMat(0x1d1916, textures.pbr, 'rubber'));
    const marigoldMat = this.mat(createMattePbrMat(PALETTE.marigold, textures.pbr, 'organic', { roughness: 0.76 }));
    const cartWoodMat = this.mat(createMattePbrMat(0x7d5836, textures.pbr, 'wood'));

    const groundShopGeo = this.geo(new THREE.BoxGeometry(6.2, 4.2, 7.6));
    const upperStoryGeo = this.geo(new THREE.BoxGeometry(6.0, 4.4, 7.5));
    const awningGeo = this.geo(new THREE.BoxGeometry(1.75, 0.14, 6.2));
    const poleGeo = this.geo(new THREE.CylinderGeometry(0.09, 0.11, 7.2, 6));

    // Dense bazaar buildings along both sides (leaving a clean opening on Left for Gali Shortcut!)
    for (let s = 14; s < 332; s += 9.4) {
      const sample = sampleTrack(s);
      const cosH = Math.cos(sample.heading);
      const sinH = Math.sin(sample.heading);

      for (const side of [-1, 1] as const) {
        // Leave alley mouth open for Gali Shortcut on left side
        if (side === -1 && s >= GALI_SHORTCUT.startS - 10 && s <= GALI_SHORTCUT.endS + 10) {
          continue;
        }
        // Leave room for the Start Chai Tapri on right near s=2..14
        if (side === 1 && s < 16) continue;
        if (side === 1 && s >= 216 && s <= 254) continue;
        if (side === -1 && s >= 120 && s <= 146) continue;

        const offset = side * (sample.halfWidth + 5.6);
        const building = new THREE.Group();
        building.position.set(sample.x + cosH * offset, sample.y, sample.z + sinH * offset);
        building.rotation.y = -sample.heading;

        const shutterMat = rng.pick(shutterMats);
        const plasterMat = rng.pick(plasterMats);
        const sideWallMat = plasterMat;

        // Ground floor shop with corrugated rolling shutter facing the road
        const faceMats =
          side === 1
            ? [sideWallMat, shutterMat, sideWallMat, sideWallMat, sideWallMat, sideWallMat]
            : [shutterMat, sideWallMat, sideWallMat, sideWallMat, sideWallMat, sideWallMat];
        const shop = new THREE.Mesh(groundShopGeo, faceMats);
        shop.position.y = 2.1;
        shop.castShadow = true;
        building.add(shop);

        // 1 or 2 plastered upper floors
        const stories = rng.next() > 0.35 ? 2 : 1;
        for (let st = 0; st < stories; st++) {
          const upper = new THREE.Mesh(upperStoryGeo, rng.pick(plasterMats));
          upper.position.y = 4.2 + st * 4.2 + 2.1;
          building.add(upper);
        }

        // Projecting cloth shop awning
        const awning = new THREE.Mesh(awningGeo, rng.pick(awningMats));
        awning.position.set(-side * 3.7, 3.3, 0);
        awning.rotation.z = side * 0.22;
        building.add(awning);

        this.group.add(building);

        // Occasional roadside wooden thela (pushcart) on shoulder
        if (rng.next() < 0.28 && s > 30) {
          const cartOffset = side * (sample.halfWidth + 1.65);
          const cart = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.15, 0.9, 1.9)), cartWoodMat);
          cart.position.set(sample.x + cosH * cartOffset, sample.y + 0.55, sample.z + sinH * cartOffset);
          cart.rotation.y = -sample.heading + rng.range(-0.12, 0.12);
          addInkOutline(cart, 0.05);
          this.group.add(cart);
        }
      }

      // Tangled overhead black power cables & fluttering marigold swags every ~28m
      if (Math.floor(s) % 28 < 10) {
        const span = sample.halfWidth * 2 + 4.4;
        const leftP = new THREE.Mesh(poleGeo, cableMat);
        leftP.position.set(sample.x - cosH * (span * 0.5), sample.y + 3.6, sample.z - sinH * (span * 0.5));
        const rightP = new THREE.Mesh(poleGeo, cableMat);
        rightP.position.set(sample.x + cosH * (span * 0.5), sample.y + 3.6, sample.z + sinH * (span * 0.5));
        this.group.add(leftP, rightP);

        for (let c = 0; c < 3; c++) {
          const wire = new THREE.Mesh(
            this.geo(new THREE.BoxGeometry(span, 0.06, 0.06)),
            cableMat
          );
          wire.position.set(sample.x, sample.y + 6.2 + c * 0.35, sample.z + (c - 1) * 0.45);
          wire.rotation.y = -sample.heading;
          wire.rotation.z = (c - 1) * 0.03;
          this.group.add(wire);
        }

        // Fluttering marigold garland swag
        const swag = new THREE.Mesh(
          this.geo(new THREE.CylinderGeometry(0.14, 0.14, span * 0.92, 6)),
          marigoldMat
        );
        swag.rotation.z = Math.PI * 0.5;
        swag.position.set(sample.x, sample.y + 5.65, sample.z);
        swag.rotation.y = -sample.heading;
        this.group.add(swag);
        this.animatedSwags.push(swag);
      }
    }

    // Gali Shortcut Archway & outer alley brick wall
    const archStart = trackToWorld(GALI_SHORTCUT.startS - 2, GALI_SHORTCUT.latCenter);
    const archGroup = new THREE.Group();
    archGroup.position.set(archStart.x, archStart.y, archStart.z);
    archGroup.rotation.y = -archStart.sample.heading;

    const archWallMat = plasterMats[1];
    const archSignMat = this.mat(new THREE.MeshStandardMaterial({ map: textures.galiSign, roughness: 0.42, metalness: 0.2 }));
    const archLeft = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.9, 4.8, 1.2)), archWallMat);
    archLeft.position.set(-GALI_SHORTCUT.halfWidth - 0.45, 2.4, 0);
    const archRight = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.9, 4.8, 1.2)), archWallMat);
    archRight.position.set(GALI_SHORTCUT.halfWidth + 0.45, 2.4, 0);
    const archTop = new THREE.Mesh(this.geo(new THREE.BoxGeometry(GALI_SHORTCUT.halfWidth * 2 + 2.2, 1.2, 1.2)), archSignMat);
    archTop.position.set(0, 4.5, 0);
    addInkOutline(archTop, 0.04);
    archGroup.add(archLeft, archRight, archTop);
    this.group.add(archGroup);

    // Outer alley wall framing the Gali Shortcut corridor
    const alleyWallGeo = this.geo(new THREE.BoxGeometry(1.2, 5.2, 9.2));
    for (let s = GALI_SHORTCUT.startS; s <= GALI_SHORTCUT.endS; s += 9) {
      const p = trackToWorld(s, GALI_SHORTCUT.latCenter - GALI_SHORTCUT.halfWidth - 0.9);
      const wall = new THREE.Mesh(alleyWallGeo, rng.pick(plasterMats));
      wall.position.set(p.x, p.y + 2.6, p.z);
      wall.rotation.y = -p.sample.heading;
      this.group.add(wall);
    }
  }

  private buildSector2MetroCorridor(textures: ProceduralTextureBundle): void {
    const rng = new SeededRng(2202);
    const concreteMat = this.mat(createMattePbrMat(PALETTE.metroConcrete, textures.pbr, 'concrete', { side: THREE.DoubleSide }));
    const soffitConcreteMat = this.mat(createMattePbrMat(0x76736d, textures.pbr, 'concrete', { side: THREE.DoubleSide }));
    const darkRailBedMat = this.mat(createMattePbrMat(0x3b3835, textures.pbr, 'concrete', { side: THREE.DoubleSide, roughness: 0.94 }));
    const parapetMat = this.mat(createMattePbrMat(0xa7a39c, textures.pbr, 'concrete', { side: THREE.DoubleSide }));
    const steelMastMat = this.mat(createMetalMat(0x5d646b, textures.pbr, 0.36, 0.82));
    const railSteelMat = this.mat(createMetalMat(0xd4dce2, textures.pbr, 0.22, 0.92));
    railSteelMat.side = THREE.DoubleSide;
    const pillarMats = textures.metroPillars.map((t) =>
      this.mat(
        new THREE.MeshStandardMaterial({
          map: t,
          normalMap: textures.pbr.concreteNormal,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughnessMap: textures.pbr.concreteRoughness,
          roughness: 1.0,
          metalness: 0.04,
        })
      )
    );
    const plasterMats = textures.plasterWalls.map((t) =>
      this.mat(
        new THREE.MeshStandardMaterial({
          map: t,
          normalMap: textures.pbr.plasterNormal,
          normalScale: new THREE.Vector2(0.6, 0.6),
          roughnessMap: textures.pbr.plasterRoughness,
          roughness: 1.0,
          metalness: 0.02,
        })
      )
    );

    // 1. SOLID CLOSED 3D TRAPEZOIDAL BOX-GIRDER METRO VIADUCT (s = 120 .. 1440)
    //    Explicitly wound for both UPWARD top deck AND DOWNWARD underside soffit so looking up is 100% solid!
    const startS = 120;
    const endS = 1440;
    const step = 6;
    const deckHalfW = 3.95;
    const girderBotHalfW = 2.45;
    const deckThickness = 1.45;
    const count = Math.floor((endS - startS) / step) + 1;

    const addQuadsAlongViaduct = (
      latA: number,
      yA: number,
      latB: number,
      yB: number,
      flipWinding: boolean,
      mat: THREE.Material,
      castShadow = false
    ) => {
      const positions = new Float32Array(count * 2 * 3);
      const indices: number[] = [];
      for (let i = 0; i < count; i++) {
        const s = startS + i * step;
        const v = sampleMetroViaduct(s);
        const cosH = Math.cos(v.heading);
        const sinH = Math.sin(v.heading);
        const baseV = i * 2;

        positions[baseV * 3] = v.x + cosH * latA;
        positions[baseV * 3 + 1] = v.deckY + yA;
        positions[baseV * 3 + 2] = v.z + sinH * latA;

        positions[(baseV + 1) * 3] = v.x + cosH * latB;
        positions[(baseV + 1) * 3 + 1] = v.deckY + yB;
        positions[(baseV + 1) * 3 + 2] = v.z + sinH * latB;

        if (i < count - 1) {
          if (flipWinding) {
            indices.push(baseV, baseV + 2, baseV + 1, baseV + 1, baseV + 2, baseV + 3);
          } else {
            indices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
          }
        }
      }
      const geo = this.geo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      this.group.add(mesh);
    };

    // Solid bottom underside soffit (facing DOWN toward street!)
    addQuadsAlongViaduct(-girderBotHalfW, -deckThickness, girderBotHalfW, -deckThickness, true, soffitConcreteMat, true);
    // Sloped trapezoidal box-girder underside wings connecting bottom girder out to full deck edges
    addQuadsAlongViaduct(-deckHalfW, -0.35, -girderBotHalfW, -deckThickness, true, concreteMat, false);
    addQuadsAlongViaduct(girderBotHalfW, -deckThickness, deckHalfW, -0.35, true, concreteMat, false);
    // Top ballast track bed (facing UP)
    addQuadsAlongViaduct(-deckHalfW + 0.2, 0.02, deckHalfW - 0.2, 0.02, false, darkRailBedMat, false);
    // Outer & inner vertical concrete parapet walls + top parapet coping
    addQuadsAlongViaduct(-deckHalfW, -0.35, -deckHalfW, 1.05, false, parapetMat, true);
    addQuadsAlongViaduct(deckHalfW, -0.35, deckHalfW, 1.05, true, parapetMat, true);
    addQuadsAlongViaduct(-deckHalfW, 1.05, -deckHalfW + 0.3, 1.05, false, concreteMat, false);
    addQuadsAlongViaduct(deckHalfW - 0.3, 1.05, deckHalfW, 1.05, false, concreteMat, false);
    // Steel track rails on top of the deck
    for (const rLat of [-2.25, -1.05, 1.05, 2.25]) {
      addQuadsAlongViaduct(rLat - 0.07, 0.09, rLat + 0.07, 0.09, false, railSteelMat, false);
    }

    // 2. COMPLETE CONCRETE PIERS, FLUSH T-HEAD PIER CAPS & OHE CATENARY MASTS (s = 140 .. 1420)
    const pierCapGeo = this.geo(new THREE.BoxGeometry(6.6, 1.15, 2.5));
    const mastPoleGeo = this.geo(new THREE.BoxGeometry(0.18, 4.4, 0.18));
    const mastArmGeo = this.geo(new THREE.BoxGeometry(4.4, 0.14, 0.14));

    let pIndex = 0;
    for (let s = 140; s <= 1420; s += 26) {
      const v = sampleMetroViaduct(s);
      const pMat = pillarMats[pIndex % pillarMats.length];
      pIndex += 1;

      const baseY = v.groundY - 2.4;
      const topY = v.deckY - deckThickness + 0.12; // Slight overlap into box-girder = zero gap!
      const height = Math.max(4, topY - baseY);

      const pillar = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1.75, height, 1.75)), pMat);
      pillar.position.set(v.pillarX, baseY + height * 0.5, v.pillarZ);
      pillar.rotation.y = -v.heading;
      pillar.castShadow = true;
      addInkOutline(pillar, 0.03);
      this.group.add(pillar);

      // Flush concrete T-head pier cap seated directly under the box-girder!
      const cap = new THREE.Mesh(pierCapGeo, concreteMat);
      cap.position.set(v.x, topY - 0.45, v.z);
      cap.rotation.y = -v.heading;
      addInkOutline(cap, 0.02);
      this.group.add(cap);

      if (pIndex % 2 === 0) {
        const mast = new THREE.Group();
        mast.position.set(v.x, v.deckY + 0.05, v.z);
        mast.rotation.y = -v.heading;
        const pole = new THREE.Mesh(mastPoleGeo, steelMastMat);
        pole.position.y = 2.2;
        const arm = new THREE.Mesh(mastArmGeo, steelMastMat);
        arm.position.y = 4.15;
        mast.add(pole, arm);
        this.group.add(mast);
      }
    }

    // 3. Commercial Delhi buildings along the right side of Sector 2 Metro Boulevard
    const roadsideBlockGeo = this.geo(new THREE.BoxGeometry(7.5, 9.2, 11.5));
    for (let s = 352; s <= 730; s += 26) {
      if (Math.abs(s - 455) <= 22 || Math.abs(s - 695) <= 24) continue;
      const sample = sampleTrack(s);
      const cosH = Math.cos(sample.heading);
      const sinH = Math.sin(sample.heading);
      const rightOff = sample.halfWidth + 8.8;
      const block = new THREE.Mesh(roadsideBlockGeo, rng.pick(plasterMats));
      block.position.set(sample.x + cosH * rightOff, sample.y + 4.6, sample.z + sinH * rightOff);
      block.rotation.y = -sample.heading;
      this.group.add(block);
    }
  }

  private buildSector3ItoFlyover(textures: ProceduralTextureBundle): void {
    const rng = new SeededRng(3303);
    const parapetMat = this.mat(createMattePbrMat(0xc9b99b, textures.pbr, 'concrete'));
    const poleMat = this.mat(createMetalMat(0x696d70, textures.pbr, 0.34, 0.8));
    const lampBulbMat = this.mat(createHdrEmissiveMat(0xffdca0, 2.8));
    const hazeTowerMat = this.mat(createMattePbrMat(0xb9a087, textures.pbr, 'plaster', { roughness: 0.92 }));
    const bridgeSteelMat = this.mat(createMetalMat(0x9a8670, textures.pbr, 0.5, 0.6));

    const railGeo = this.geo(new THREE.BoxGeometry(0.46, 0.98, 14.5));
    const lampPoleGeo = this.geo(new THREE.CylinderGeometry(0.08, 0.12, 7.6, 6));
    const lampArmGeo = this.geo(new THREE.BoxGeometry(1.7, 0.1, 0.14));
    const lampHeadGeo = this.geo(new THREE.BoxGeometry(0.55, 0.14, 0.24));

    for (let s = 742; s <= 1102; s += 14) {
      const sample = sampleTrack(s);
      const cosH = Math.cos(sample.heading);
      const sinH = Math.sin(sample.heading);

      for (const side of [-1, 1] as const) {
        if (side === 1 && s >= 960 && s <= 1000) continue;
        const rail = new THREE.Mesh(railGeo, parapetMat);
        const offset = side * (sample.halfWidth + 0.35);
        rail.position.set(sample.x + cosH * offset, sample.y + 0.48, sample.z + sinH * offset);
        rail.rotation.y = -sample.heading;
        this.group.add(rail);

        if (s % 28 === 0) {
          const lp = new THREE.Group();
          lp.position.set(sample.x + cosH * (offset + side * 0.45), sample.y, sample.z + sinH * (offset + side * 0.45));
          lp.rotation.y = -sample.heading;

          const shaft = new THREE.Mesh(lampPoleGeo, poleMat);
          shaft.position.y = 3.8;
          const arm = new THREE.Mesh(lampArmGeo, poleMat);
          arm.position.set(-side * 0.85, 7.5, 0);
          const head = new THREE.Mesh(lampHeadGeo, lampBulbMat);
          head.position.set(-side * 1.55, 7.42, 0);
          lp.add(shaft, arm, head);
          this.group.add(lp);
        }
      }
    }

    // Golden-hour Delhi smog skyline silhouettes (ITO office towers, Yamuna bridge arches, transmission pylons)
    for (let s = 760; s <= 1090; s += 38) {
      const sample = sampleTrack(s);
      for (const side of [-1, 1] as const) {
        const dist = side * rng.range(36, 78);
        const h = rng.range(18, 44);
        const w = rng.range(10, 22);
        const tower = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, w * 0.8)), hazeTowerMat);
        tower.position.set(sample.x + dist, h * 0.5 - 2, sample.z - rng.range(-12, 12));
        this.group.add(tower);
      }

      // Steel power transmission pylon silhouette on right side overlooking Yamuna floodplain
      if (s % 76 === 0) {
        const pylon = new THREE.Mesh(this.geo(new THREE.ConeGeometry(2.8, 32, 4)), bridgeSteelMat);
        pylon.position.set(sample.x + 48, 14, sample.z);
        this.group.add(pylon);
      }
    }
  }

  private buildSector4ConnaughtPlace(textures: ProceduralTextureBundle): void {
    const cpMat = this.mat(
      new THREE.MeshStandardMaterial({
        map: textures.cpColonnade,
        normalMap: textures.pbr.plasterNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.pbr.plasterRoughness,
        roughness: 1.0,
        metalness: 0.03,
        envMapIntensity: 0.85,
      })
    );
    const creamMat = this.mat(createMattePbrMat(0xf2eadc, textures.pbr, 'plaster'));
    const trunkMat = this.mat(createMattePbrMat(0x62462d, textures.pbr, 'wood'));
    const canopyMat = this.mat(createMattePbrMat(0x2f753e, textures.pbr, 'organic', { roughness: 0.8 }));

    const blockGeo = this.geo(new THREE.BoxGeometry(8.5, 9.8, 12.6));
    const trunkGeo = this.geo(new THREE.CylinderGeometry(0.28, 0.38, 3.0, 6));
    const crownGeo = this.geo(new THREE.DodecahedronGeometry(2.15, 0));

    for (let s = 1114; s <= PHYSICS.TRACK_LENGTH + 26; s += 13.4) {
      const sample = sampleTrack(s);
      const cosH = Math.cos(sample.heading);
      const sinH = Math.sin(sample.heading);

      // Outer Circle cream-white Georgian colonnades on outer (left) curve (leave bay for CP BQS)
      const outerOff = -(sample.halfWidth + 7.2);
      if (Math.abs(s - 1185) > 12) {
      const cpBlock = new THREE.Mesh(blockGeo, [
        cpMat,
        creamMat,
        creamMat,
        creamMat,
        creamMat,
        creamMat,
      ]);
      cpBlock.position.set(sample.x + cosH * outerOff, sample.y + 4.9, sample.z + sinH * outerOff);
      cpBlock.rotation.y = -sample.heading;
      cpBlock.castShadow = true;
      addInkOutline(cpBlock, 0.015);
      this.group.add(cpBlock);
      }

      // Inner Central Park neem trees & colonnade hints on right side (leave clear near finish Chai Tapri)
      if (s < PHYSICS.TRACK_LENGTH - 8 && Math.abs(s - 1230) > 22) {
        const innerOff = sample.halfWidth + 4.6;
        const tree = new THREE.Group();
        tree.position.set(sample.x + cosH * innerOff, sample.y, sample.z + sinH * innerOff);
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.5;
        const crown = new THREE.Mesh(crownGeo, canopyMat);
        crown.position.y = 4.2;
        addInkOutline(crown, 0.06);
        tree.add(trunk, crown);
        this.group.add(tree);
      }
    }
  }

  update(timeSec: number): void {
    // Gentle breeze flutter on Chandni Chowk marigold swags
    for (let i = 0; i < this.animatedSwags.length; i++) {
      this.animatedSwags[i].rotation.x = Math.sin(timeSec * 3.1 + i * 1.4) * 0.14;
    }
  }

  dispose(): void {
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
  }
}
