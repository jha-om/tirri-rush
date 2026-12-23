import * as THREE from 'three';
import { DELHI_STOPS, DTC_BUS_STOPS, PALETTE, PHYSICS, type BusStopDef, type MetroStopDef } from './constants';
import { SeededRng } from './rng';
import { createAutoPaintMat, createGlassMat, createHdrEmissiveMat, createMattePbrMat, createMetalMat } from './pbrMaterials';
import { addInkOutline, type ProceduralTextureBundle } from './textures';
import { sampleMetroViaduct, sampleTrack, trackToWorld } from './track';

function makeSignTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rich Handcrafted Delhi Scenery:
 *  - 5 Full Architectural DMRC Metro Stations (enclosed concourse, glass lobby, granite stairs + rails,
 *    ticket/X-ray foyer, LED next-train display, Gate No. 1 signage, Feeder Stand, 'M' pylon & waiting commuters)
 *  - Animated Silver-and-Red/Yellow DMRC Metro Train gliding along the Sector 2 viaduct overhead!
 *  - 4 Authentic Green DTC Bus Queue Shelters (BQS) paired with painted asphalt BUS STOP bays
 *  - Mother Dairy booths, NDMC painted neem trees, Delhi Police barricades, dustbins, vendor thelas, Sintex tanks
 */
export class DelhiScenery {
  readonly group = new THREE.Group();
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly texs: THREE.Texture[] = [];

  // Two articulated 4-coach one-way DMRC Metro Trains (each coach follows viaduct heading & slope!)
  private readonly metroCoachesNorth: THREE.Group[] = [];
  private readonly metroCoachesSouth: THREE.Group[] = [];
  private metroNorthS = 440;
  private metroSouthS = 960;

  constructor(textures: ProceduralTextureBundle) {
    this.buildMetroStations(textures);
    this.buildOverheadMetroTrain(textures);
    this.buildDtcBusShelters(textures);
    this.buildMotherDairyBooths(textures);
    this.buildPaintedTrees(textures);
    this.buildStreetClutter(textures);
    this.buildRooftopDetails(textures);
  }

  private g<T extends THREE.BufferGeometry>(geo: T): T {
    this.geos.push(geo);
    return geo;
  }

  private m<T extends THREE.Material>(mat: T): T {
    this.mats.push(mat);
    return mat;
  }

  private t(tex: THREE.Texture): THREE.Texture {
    this.texs.push(tex);
    return tex;
  }

  private buildMetroStations(textures: ProceduralTextureBundle): void {
    const concreteMat = this.m(createMattePbrMat(0xc8c3b8, textures.pbr, 'concrete'));
    const acpSilverMat = this.m(createMetalMat(0xc0cbd2, textures.pbr, 0.3, 0.65));
    const acpBlueMat = this.m(createAutoPaintMat(0x245687, textures.pbr, { roughness: 0.34, metalness: 0.32, clearcoat: 0.7 }));
    const darkTrimMat = this.m(createMetalMat(0x2b3036, textures.pbr, 0.42, 0.6));
    const glassMat = this.m(createGlassMat(0x6ba7c9, 0.64, 2.2));
    const foyerWarmMat = this.m(createHdrEmissiveMat(0xffe7b3, 1.9));
    const tactileMat = this.m(createMattePbrMat(0xf4c430, textures.pbr, 'concrete', { roughness: 0.78 }));
    const steelRailMat = this.m(createMetalMat(0xe6ebee, textures.pbr, 0.18, 0.92));

    const mTex = this.t(
      makeSignTexture(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#d63031';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f7f3ea';
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 76px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('M', w / 2, h / 2 + 6);
      })
    );
    const roundelMat = this.m(new THREE.MeshStandardMaterial({ map: mTex, emissive: new THREE.Color(0xd63031), emissiveMap: mTex, emissiveIntensity: 0.55, roughness: 0.32, side: THREE.DoubleSide }));

    const gateSignTex = this.t(
      makeSignTexture(256, 96, (ctx, w, h) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f7f3ea';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 38px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GATE NO. 1  •  ENTRY / EXIT', w / 2, 36);
        ctx.fillStyle = '#f4c430';
        ctx.font = '700 20px JetBrains Mono, monospace';
        ctx.fillText('LIFT  |  ESCALATOR  |  TOKEN', w / 2, 72);
      })
    );
    const gateSignMat = this.m(new THREE.MeshStandardMaterial({ map: gateSignTex, emissive: new THREE.Color(0xffffff), emissiveMap: gateSignTex, emissiveIntensity: 0.3, roughness: 0.35 }));

    const feederSignTex = this.t(
      makeSignTexture(256, 128, (ctx, w, h) => {
        ctx.fillStyle = '#197a4b';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f4c430';
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = '#f4c430';
        ctx.font = '700 42px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('E-RICKSHAW STAND', w / 2, 46);
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 22px JetBrains Mono, monospace';
        ctx.fillText('SAWAARI DROP / PICKUP', w / 2, 92);
      })
    );
    const feederSignMat = this.m(new THREE.MeshStandardMaterial({ map: feederSignTex, roughness: 0.42, metalness: 0.12 }));

    for (const stop of DELHI_STOPS) {
      if (!stop.isMetro) continue;
      this.placeFullMetroStation(stop, textures, {
        concreteMat,
        acpSilverMat,
        acpBlueMat,
        darkTrimMat,
        glassMat,
        foyerWarmMat,
        tactileMat,
        steelRailMat,
        roundelMat,
        gateSignMat,
        feederSignMat,
      });
    }
  }

  private placeFullMetroStation(
    stop: MetroStopDef,
    textures: ProceduralTextureBundle,
    m: Record<string, THREE.Material>
  ): void {
    const sample = sampleTrack(stop.s);
    const pos = trackToWorld(stop.s, stop.side * (sample.halfWidth + 7.2));
    const st = new THREE.Group();
    st.position.set(pos.x, pos.y, pos.z);
    // Face road (left in world -> +Z in local station space)
    st.rotation.y = -sample.heading - Math.PI * 0.5;

    // 1. Concrete Foundation Plinth (if ITO flyover is elevated y>2, extend concrete piers down to ground!)
    const base = new THREE.Mesh(this.g(new THREE.BoxGeometry(15.6, 0.75, 8.6)), m.concreteMat);
    base.position.set(0, 0.37, 0);
    st.add(base);

    if (pos.y > 1.5) {
      const pierGeo = this.g(new THREE.BoxGeometry(1.4, pos.y + 1.8, 1.4));
      for (const [px, pz] of [[-5.5, -2.5], [0, -2.5], [5.5, -2.5], [-5.5, 2.5], [5.5, 2.5]]) {
        const pier = new THREE.Mesh(pierGeo, m.concreteMat);
        pier.position.set(px, -pos.y * 0.5 - 0.5, pz);
        st.add(pier);
      }
    }

    // 2. Stepped Granite Entry Stairs + Yellow Tactile Guide Strip + Stainless Handrails
    for (let step = 0; step < 3; step++) {
      const stair = new THREE.Mesh(
        this.g(new THREE.BoxGeometry(8.8, 0.24, 0.55)),
        m.concreteMat
      );
      stair.position.set(0, 0.12 + step * 0.22, 4.75 - step * 0.42);
      st.add(stair);
    }

    const tactile = new THREE.Mesh(this.g(new THREE.BoxGeometry(14.8, 0.06, 0.44)), m.tactileMat);
    tactile.position.set(0, 0.77, 3.8);
    st.add(tactile);

    for (const rx of [-4.5, -1.6, 1.6, 4.5]) {
      const rail = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.1, 0.95, 1.8)), m.steelRailMat);
      rail.position.set(rx, 1.15, 4.1);
      st.add(rail);
    }

    // 3. Full Ground-Floor Station Lobby (solid side cladding walls, rear wall, warm lit interior foyer)
    const leftWall = new THREE.Mesh(this.g(new THREE.BoxGeometry(1.4, 4.4, 7.2)), m.acpSilverMat);
    leftWall.position.set(-6.8, 2.95, -0.4);
    addInkOutline(leftWall, 0.02);
    st.add(leftWall);

    const rightWall = new THREE.Mesh(this.g(new THREE.BoxGeometry(1.4, 4.4, 7.2)), m.acpSilverMat);
    rightWall.position.set(6.8, 2.95, -0.4);
    addInkOutline(rightWall, 0.02);
    st.add(rightWall);

    const backWall = new THREE.Mesh(this.g(new THREE.BoxGeometry(15.0, 4.4, 0.9)), m.concreteMat);
    backWall.position.set(0, 2.95, -3.7);
    st.add(backWall);

    // Warm lit interior concourse lobby floor + ceiling strip lights
    const foyerFloor = new THREE.Mesh(this.g(new THREE.BoxGeometry(12.2, 0.12, 6.2)), m.foyerWarmMat);
    foyerFloor.position.set(0, 0.8, -0.3);
    st.add(foyerFloor);

    for (const lx of [-3.5, 0, 3.5]) {
      const lightBar = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.4, 0.12, 0.35)), m.foyerWarmMat);
      lightBar.position.set(lx, 4.88, 1.2);
      st.add(lightBar);
    }

    // Glass Curtain Frontage flanking the central wide open Entry Portal
    for (const gx of [-4.4, 4.4]) {
      const glassPanel = new THREE.Mesh(this.g(new THREE.BoxGeometry(3.4, 3.8, 0.18)), m.glassMat);
      glassPanel.position.set(gx, 2.75, 2.7);
      st.add(glassPanel);
      const mullion = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.14, 3.8, 0.24)), m.darkTrimMat);
      mullion.position.set(gx, 2.75, 2.72);
      st.add(mullion);
    }

    // Interior Security Baggage X-Ray Scanner + AFC Ticket Turnstiles + Escalator Ramp!
    const xrayBody = new THREE.Mesh(this.g(new THREE.BoxGeometry(1.4, 1.35, 2.2)), m.darkTrimMat);
    xrayBody.position.set(-2.2, 1.45, -0.4);
    addInkOutline(xrayBody, 0.05);
    st.add(xrayBody);

    const ticketBooth = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.4, 2.2, 1.6)), m.acpBlueMat);
    ticketBooth.position.set(3.2, 1.9, -1.2);
    addInkOutline(ticketBooth, 0.04);
    st.add(ticketBooth);

    const afcGeo = this.g(new THREE.BoxGeometry(0.24, 1.0, 1.1));
    for (const ax of [-0.6, 0.2, 1.0]) {
      const gate = new THREE.Mesh(afcGeo, m.acpSilverMat);
      gate.position.set(ax, 1.3, -1.5);
      st.add(gate);
    }

    // Sloped Escalator housing ascending to upper concourse
    const escalator = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.0, 0.9, 5.2)), m.acpSilverMat);
    escalator.position.set(-4.1, 2.9, -1.6);
    escalator.rotation.x = -0.48;
    st.add(escalator);

    // 4. Upper Elevated Metro Concourse Building + Glass Ribbon Windows + Curved DMRC Vault Roof!
    const upperBox = new THREE.Mesh(this.g(new THREE.BoxGeometry(16.4, 3.2, 7.6)), m.acpSilverMat);
    upperBox.position.set(0, 6.75, -0.6);
    upperBox.castShadow = true;
    addInkOutline(upperBox, 0.018);
    st.add(upperBox);

    const upperWindows = new THREE.Mesh(this.g(new THREE.BoxGeometry(15.2, 1.55, 7.75)), m.glassMat);
    upperWindows.position.set(0, 6.95, -0.6);
    st.add(upperWindows);

    // Line-color DMRC accent band wrapping the upper concourse
    const lineBandMat = this.m(createHdrEmissiveMat(stop.lineColor, 0.65));
    const lineBand = new THREE.Mesh(this.g(new THREE.BoxGeometry(16.6, 0.45, 7.82)), lineBandMat);
    lineBand.position.set(0, 5.45, -0.6);
    st.add(lineBand);

    // Iconic DMRC Ribbed Curved Overhanging Roof Canopy
    const vaultGeo = this.g(new THREE.CylinderGeometry(3.8, 3.8, 17.6, 12, 1, false, 0, Math.PI));
    vaultGeo.rotateZ(Math.PI * 0.5);
    vaultGeo.scale(1, 0.36, 1.28);
    const vaultRoof = new THREE.Mesh(vaultGeo, m.acpBlueMat);
    vaultRoof.position.set(0, 8.35, -0.2);
    vaultRoof.castShadow = true;
    addInkOutline(vaultRoof, 0.016);
    st.add(vaultRoof);

    // Front Lower Entry Canopy + Heavy Columns
    const frontCanopy = new THREE.Mesh(this.g(new THREE.BoxGeometry(15.8, 0.42, 3.4)), m.acpSilverMat);
    frontCanopy.position.set(0, 5.05, 3.4);
    frontCanopy.rotation.x = 0.07;
    addInkOutline(frontCanopy, 0.02);
    st.add(frontCanopy);

    const colGeo = this.g(new THREE.CylinderGeometry(0.22, 0.25, 4.3, 8));
    for (const cx of [-6.4, -2.5, 2.5, 6.4]) {
      const col = new THREE.Mesh(colGeo, m.acpSilverMat);
      col.position.set(cx, 2.9, 4.2);
      addInkOutline(col, 0.05);
      st.add(col);
    }

    // 5. Crisp Station Fascia Signboard + Gate No. 1 Portal Sign + LED Next-Train Board
    const boardTex = this.t(
      makeSignTexture(512, 128, (ctx, w, h) => {
        ctx.fillStyle = stop.lineHex;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1d1916';
        ctx.fillRect(0, h - 18, w, 18);
        ctx.fillStyle = stop.lineHex === '#f4c430' ? '#1d1916' : '#f7f3ea';
        ctx.font = '700 46px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(stop.name, w / 2, 48);
        ctx.font = '700 20px JetBrains Mono, monospace';
        ctx.fillText(`DELHI METRO  •  ${stop.lineName}`, w / 2, 88);
      })
    );
    const signBoard = new THREE.Mesh(
      this.g(new THREE.BoxGeometry(14.8, 1.5, 0.3)),
      this.m(new THREE.MeshStandardMaterial({ map: boardTex, emissive: new THREE.Color(0xffffff), emissiveMap: boardTex, emissiveIntensity: 0.35, roughness: 0.36 }))
    );
    signBoard.position.set(0, 5.85, 5.02);
    addInkOutline(signBoard, 0.02);
    st.add(signBoard);

    const gateBoard = new THREE.Mesh(this.g(new THREE.BoxGeometry(4.6, 0.9, 0.2)), m.gateSignMat);
    gateBoard.position.set(0, 4.42, 4.92);
    st.add(gateBoard);

    // Tall DMRC "M" Roundel Pylon + Roadside E-Rickshaw Feeder Stand Sign
    const pylonPole = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.48, 8.8, 0.48)), m.darkTrimMat);
    pylonPole.position.set(-8.1, 4.4, 3.9);
    st.add(pylonPole);

    const roundel = new THREE.Mesh(this.g(new THREE.CircleGeometry(1.15, 22)), m.roundelMat);
    roundel.position.set(-8.1, 9.2, 4.2);
    st.add(roundel);

    const feederPole = new THREE.Mesh(this.g(new THREE.CylinderGeometry(0.07, 0.07, 3.1, 6)), m.darkTrimMat);
    feederPole.position.set(7.7, 1.55, 4.4);
    const feederBoard = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.1, 1.05, 0.16)), m.feederSignMat);
    feederBoard.position.set(7.7, 3.1, 4.4);
    st.add(feederPole, feederBoard);

    // 6. Static DMRC Commuters milling near station steps (visual life!)
    const commuterShirts = [0x1f5fa8, 0xd63031, 0xf4c430, 0x27ae60];
    for (let i = 0; i < 3; i++) {
      const cGroup = new THREE.Group();
      const sMat = this.m(
createMattePbrMat(commuterShirts[(i + stop.s) % commuterShirts.length], textures.pbr, 'fabric')
      );
      const pants = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.36, 0.7, 0.24)), m.darkTrimMat);
      pants.position.y = 0.35;
      const body = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.44, 0.62, 0.28)), sMat);
      body.position.y = 1.0;
      const head = new THREE.Mesh(
        this.g(new THREE.DodecahedronGeometry(0.18, 1)),
        this.m(createMattePbrMat(0xa26d49, textures.pbr, 'organic'))
      );
      head.position.y = 1.52;
      cGroup.add(pants, body, head);
      cGroup.position.set(-3.2 + i * 3.1, 0.75, 2.8 + (i % 2) * 0.7);
      st.add(cGroup);
    }


    // 7. Complete Elevated Metro Platform Shell + Enclosed Glass Foot-Overbridge (FOB) Skywalk
    //    connecting right-side street entry across the road to the left-side elevated viaduct!
    if (stop.id === 'chawri-metro' || stop.id === 'kg-metro') {
      const v = sampleMetroViaduct(stop.s);
      const dx = v.x - pos.x;
      const dz = v.z - pos.z;
      const spanLen = Math.hypot(dx, dz);

      // Enclosed elevated FOB skywalk spanning high over the traffic roadway (y = 7.4m)
      const fob = new THREE.Group();
      fob.position.set((pos.x + v.x) * 0.5, sample.y + 7.4, (pos.z + v.z) * 0.5);
      fob.rotation.y = -sample.heading;

      const fobFloor = new THREE.Mesh(this.g(new THREE.BoxGeometry(spanLen, 0.55, 3.6)), m.concreteMat);
      fobFloor.position.y = -1.3;
      const fobRoof = new THREE.Mesh(this.g(new THREE.BoxGeometry(spanLen + 0.4, 0.35, 4.0)), m.acpBlueMat);
      fobRoof.position.y = 1.45;
      addInkOutline(fobRoof, 0.015);
      const fobGlass = new THREE.Mesh(this.g(new THREE.BoxGeometry(spanLen - 1.2, 2.2, 3.4)), m.glassMat);
      fobGlass.position.y = 0.08;
      const fobBand = new THREE.Mesh(this.g(new THREE.BoxGeometry(spanLen, 0.35, 3.66)), lineBandMat);
      fobBand.position.y = -0.95;

      fob.add(fobFloor, fobRoof, fobGlass, fobBand);
      this.group.add(fob);

      // Elevated Station Platform Shed wrapping the viaduct tracks on the left!
      const plat = new THREE.Group();
      plat.position.set(v.x, v.deckY, v.z);
      plat.rotation.y = -v.heading;

      const platCanopy = new THREE.Mesh(this.g(new THREE.BoxGeometry(10.6, 0.45, 30.0)), m.acpBlueMat);
      platCanopy.position.y = 5.4;
      addInkOutline(platCanopy, 0.014);
      const platUnder = new THREE.Mesh(this.g(new THREE.BoxGeometry(10.4, 0.35, 29.6)), m.acpSilverMat);
      platUnder.position.y = 5.05;
      for (const sideS of [-1, 1] as const) {
        const wall = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.32, 3.4, 28.0)), m.acpSilverMat);
        wall.position.set(sideS * 4.85, 2.5, 0);
        const stripe = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.38, 0.48, 28.2)), lineBandMat);
        stripe.position.set(sideS * 4.86, 4.1, 0);
        plat.add(wall, stripe);
      }
      plat.add(platCanopy, platUnder);
      this.group.add(plat);
    }

    this.group.add(st);
  }

  private buildOverheadMetroTrain(textures: ProceduralTextureBundle): void {
    const silverMat = this.m(createAutoPaintMat(0xdce2e6, textures.pbr, { roughness: 0.22, metalness: 0.78, clearcoat: 0.75 }));
    const yellowStripeMat = this.m(createAutoPaintMat(0xf4c430, textures.pbr, { roughness: 0.3, metalness: 0.2 }));
    const redStripeMat = this.m(createAutoPaintMat(0xd63031, textures.pbr, { roughness: 0.3, metalness: 0.2 }));
    const windowMat = this.m(createGlassMat(0x1b262e, 0.96, 2.2));
    const headLightMat = this.m(createHdrEmissiveMat(0xfff1ba, 3.6));

    const coachLen = 11.4;
    const bodyGeo = this.g(new THREE.BoxGeometry(2.62, 2.7, coachLen));
    const winGeo = this.g(new THREE.BoxGeometry(2.68, 0.88, coachLen - 0.8));
    const lowGeo = this.g(new THREE.BoxGeometry(2.7, 0.26, coachLen));
    const topGeo = this.g(new THREE.BoxGeometry(2.7, 0.16, coachLen));
    const lampGeo = this.g(new THREE.BoxGeometry(1.7, 0.34, 0.14));

    const buildArticulatedSet = (out: THREE.Group[], accentMat: THREE.Material) => {
      for (let c = 0; c < 4; c++) {
        const coach = new THREE.Group();
        coach.rotation.order = 'YXZ';
        const body = new THREE.Mesh(bodyGeo, silverMat);
        body.position.y = 1.45;
        addInkOutline(body, 0.018);
        const winBand = new THREE.Mesh(winGeo, windowMat);
        winBand.position.y = 1.7;
        const lowStripe = new THREE.Mesh(lowGeo, accentMat);
        lowStripe.position.y = 0.92;
        const topStripe = new THREE.Mesh(topGeo, redStripeMat);
        topStripe.position.y = 2.48;
        coach.add(body, winBand, lowStripe, topStripe);

        if (c === 0) {
          const frontLamp = new THREE.Mesh(lampGeo, headLightMat);
          frontLamp.position.set(0, 0.92, -coachLen * 0.5 - 0.05);
          coach.add(frontLamp);
        }
        this.group.add(coach);
        out.push(coach);
      }
    };

    buildArticulatedSet(this.metroCoachesNorth, yellowStripeMat);
    buildArticulatedSet(this.metroCoachesSouth, redStripeMat);
  }

  /** Authentic Green DTC Bus Queue Shelters (BQS) + Painted Asphalt BUS STOP Bays synced with DTC_BUS_STOPS. */
  private buildDtcBusShelters(textures: ProceduralTextureBundle): void {
    const steelMat = this.m(createMetalMat(PALETTE.pwdGreen, textures.pbr, 0.34, 0.65));
    const roofTrimMat = this.m(createAutoPaintMat(0xf4c430, textures.pbr, { roughness: 0.34, metalness: 0.2 }));
    const benchMat = this.m(createMetalMat(0x9a9c9e, textures.pbr, 0.35, 0.75));
    const adPanelMat = this.m(createHdrEmissiveMat(0xf7f0dd, 0.45));

    const bayTex = this.t(
      makeSignTexture(256, 512, (ctx, w, h) => {
        ctx.fillStyle = 'rgba(244, 196, 48, 0.24)';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f4c430';
        ctx.lineWidth = 14;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        // Zig-zag bus bay kerb stripes
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 68px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(-Math.PI * 0.5);
        ctx.fillText('DTC BUS STOP', 0, 0);
        ctx.restore();
      })
    );
    const bayMat = this.m(
      new THREE.MeshBasicMaterial({ map: bayTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );

    for (const stop of DTC_BUS_STOPS) {
      this.placeBusShelter(stop, steelMat, roofTrimMat, benchMat, adPanelMat, bayMat);
    }
  }

  private placeBusShelter(
    stop: BusStopDef,
    steelMat: THREE.Material,
    roofTrimMat: THREE.Material,
    benchMat: THREE.Material,
    adPanelMat: THREE.Material,
    bayMat: THREE.Material
  ): void {
    const sample = sampleTrack(stop.s);

    // 1. Painted yellow "DTC BUS STOP" asphalt bay right along the left bus-lane curb
    const bayLat = stop.side * (sample.halfWidth - 1.55);
    const bayPos = trackToWorld(stop.s, bayLat);
    const bayGeo = this.g(new THREE.PlaneGeometry(3.0, 12.8));
    bayGeo.rotateX(-Math.PI * 0.5);
    const bayMesh = new THREE.Mesh(bayGeo, bayMat);
    bayMesh.position.set(bayPos.x, bayPos.y + 0.055, bayPos.z);
    bayMesh.rotation.y = -sample.heading;
    this.group.add(bayMesh);

    // 2. Green stainless-steel DTC Bus Queue Shelter (BQS) on footpath right behind the bay
    const pos = trackToWorld(stop.s, stop.side * (sample.halfWidth + 2.85));
    const bqs = new THREE.Group();
    bqs.position.set(pos.x, pos.y, pos.z);
    bqs.rotation.y = -sample.heading + (stop.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

    const floor = new THREE.Mesh(this.g(new THREE.BoxGeometry(6.8, 0.22, 2.5)), benchMat);
    floor.position.y = 0.11;
    const roof = new THREE.Mesh(this.g(new THREE.BoxGeometry(7.2, 0.26, 2.4)), steelMat);
    roof.position.y = 2.8;
    addInkOutline(roof, 0.035);
    const yellowEdge = new THREE.Mesh(this.g(new THREE.BoxGeometry(7.26, 0.14, 0.18)), roofTrimMat);
    yellowEdge.position.set(0, 2.75, 1.18);
    const back = new THREE.Mesh(this.g(new THREE.BoxGeometry(6.6, 2.35, 0.18)), steelMat);
    back.position.set(0, 1.45, -1.0);
    const sideAd = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.18, 2.1, 1.8)), adPanelMat);
    sideAd.position.set(-3.2, 1.4, -0.1);
    const bench = new THREE.Mesh(this.g(new THREE.BoxGeometry(5.2, 0.22, 0.65)), benchMat);
    bench.position.set(0.2, 0.68, -0.45);

    const postGeo = this.g(new THREE.CylinderGeometry(0.08, 0.08, 2.7, 6));
    for (const px of [-3.1, 0, 3.1]) {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(px, 1.45, 0.95);
      bqs.add(p);
    }

    const rTex = this.t(
      makeSignTexture(512, 112, (ctx, w, h) => {
        ctx.fillStyle = '#197a4b';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f4c430';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#f4c430';
        ctx.font = '700 40px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`DTC BUS STOP  •  ${stop.name}`, w / 2, 40);
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 22px JetBrains Mono, monospace';
        ctx.fillText(`ROUTES: ${stop.routes}`, w / 2, 82);
      })
    );
    const board = new THREE.Mesh(
      this.g(new THREE.BoxGeometry(6.8, 0.88, 0.2)),
      this.m(new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.4, metalness: 0.12 }))
    );
    board.position.set(0, 3.24, 1.05);
    addInkOutline(board, 0.03);

    bqs.add(floor, roof, yellowEdge, back, sideAd, bench, board);
    this.group.add(bqs);
  }

  private buildMotherDairyBooths(textures: ProceduralTextureBundle): void {
    const mdTex = this.t(
      makeSignTexture(256, 128, (ctx, w, h) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f7f3ea';
        ctx.fillRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#1f5fa8';
        ctx.font = '700 44px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MOTHER DAIRY', w / 2, 50);
        ctx.fillStyle = '#d63031';
        ctx.font = '700 18px JetBrains Mono, monospace';
        ctx.fillText('TOKEN MILK • SAFAL', w / 2, 94);
      })
    );

    const wallMat = this.m(createMattePbrMat(0xf4f0e6, textures.pbr, 'plaster'));
    const blueRoofMat = this.m(createAutoPaintMat(0x1f5fa8, textures.pbr, { roughness: 0.36, metalness: 0.25 }));
    const signMat = this.m(new THREE.MeshStandardMaterial({ map: mdTex, roughness: 0.4, metalness: 0.1 }));

    for (const spec of [
      { s: 64, side: -1 as const },
      { s: 540, side: 1 as const },
    ]) {
      const sample = sampleTrack(spec.s);
      const pos = trackToWorld(spec.s, spec.side * (sample.halfWidth + 3.9));
      const booth = new THREE.Group();
      booth.position.set(pos.x, pos.y, pos.z);
      booth.rotation.y = -sample.heading + (spec.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

      const body = new THREE.Mesh(this.g(new THREE.BoxGeometry(3.4, 2.5, 2.4)), wallMat);
      body.position.y = 1.25;
      addInkOutline(body, 0.04);
      const roof = new THREE.Mesh(this.g(new THREE.BoxGeometry(3.8, 0.35, 2.8)), blueRoofMat);
      roof.position.y = 2.65;
      const sign = new THREE.Mesh(this.g(new THREE.BoxGeometry(3.0, 0.85, 0.14)), signMat);
      sign.position.set(0, 2.15, 1.24);
      booth.add(body, roof, sign);
      this.group.add(booth);
    }
  }

  private buildPaintedTrees(textures: ProceduralTextureBundle): void {
    const whiteMat = this.m(createMattePbrMat(0xf4eee0, textures.pbr, 'plaster'));
    const terraMat = this.m(createMattePbrMat(0xc25438, textures.pbr, 'plaster'));
    const barkMat = this.m(createMattePbrMat(0x5c412b, textures.pbr, 'wood'));
    const leafMat = this.m(createMattePbrMat(0x337a3f, textures.pbr, 'organic', { roughness: 0.8 }));

    const baseGeo = this.g(new THREE.CylinderGeometry(0.28, 0.34, 0.6, 7));
    const midGeo = this.g(new THREE.CylinderGeometry(0.26, 0.28, 0.55, 7));
    const topGeo = this.g(new THREE.CylinderGeometry(0.22, 0.26, 2.0, 7));
    const crownGeo = this.g(new THREE.DodecahedronGeometry(2.05, 0));

    const treePositions: Array<{ s: number; side: 1 | -1 }> = [
      { s: 44, side: 1 }, { s: 118, side: 1 }, { s: 184, side: -1 }, { s: 288, side: 1 },
      { s: 388, side: 1 }, { s: 416, side: 1 }, { s: 510, side: 1 }, { s: 582, side: 1 },
      { s: 650, side: 1 }, { s: 736, side: 1 },
    ];

    for (const tp of treePositions) {
      const sample = sampleTrack(tp.s);
      const pos = trackToWorld(tp.s, tp.side * (sample.halfWidth + 3.2));
      const tree = new THREE.Group();
      tree.position.set(pos.x, pos.y, pos.z);

      const t1 = new THREE.Mesh(baseGeo, whiteMat);
      t1.position.y = 0.3;
      const t2 = new THREE.Mesh(midGeo, terraMat);
      t2.position.y = 0.87;
      const t3 = new THREE.Mesh(topGeo, barkMat);
      t3.position.y = 2.15;
      const crown = new THREE.Mesh(crownGeo, leafMat);
      crown.position.y = 4.25;
      addInkOutline(crown, 0.05);
      tree.add(t1, t2, t3, crown);
      this.group.add(tree);
    }
  }

  private buildStreetClutter(textures: ProceduralTextureBundle): void {
    const rng = new SeededRng(PHYSICS.TRACK_SEED + 888);
    const blueBinMat = this.m(createAutoPaintMat(0x1f5fa8, textures.pbr, { roughness: 0.44, metalness: 0.08, clearcoat: 0.35 }));
    const greenBinMat = this.m(createAutoPaintMat(0x197a4b, textures.pbr, { roughness: 0.44, metalness: 0.08, clearcoat: 0.35 }));
    const policeYellowMat = this.m(createMetalMat(0xf4c430, textures.pbr, 0.38, 0.55));
    const inkMat = this.m(createMetalMat(0x302e2b, textures.pbr, 0.42, 0.72));
    const umbrellaColors = [0xd63031, 0x1f5fa8, 0xff8c1a, 0x197a4b];

    const policeTex = this.t(
      makeSignTexture(256, 96, (ctx, w, h) => {
        ctx.fillStyle = '#f4c430';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1d1916';
        ctx.fillRect(0, 0, w, 12);
        ctx.fillRect(0, h - 12, w, 12);
        ctx.font = '700 42px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DELHI POLICE', w / 2, h / 2 + 2);
      })
    );
    const policeFaceMat = this.m(new THREE.MeshStandardMaterial({ map: policeTex, roughness: 0.42, metalness: 0.35 }));

    const streetSignTex = this.t(
      makeSignTexture(256, 96, (ctx, w, h) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f7f3ea';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#f7f3ea';
        ctx.font = '700 32px Teko, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('NETAJI SUBHASH MARG', w / 2, 36);
        ctx.font = '700 20px JetBrains Mono, monospace';
        ctx.fillText('NEW DELHI • NDMC', w / 2, 70);
      })
    );
    const streetSignMat = this.m(new THREE.MeshStandardMaterial({ map: streetSignTex, roughness: 0.35, metalness: 0.25 }));

    for (let s = 48; s < 1300; s += 88) {
      if (DELHI_STOPS.some((st) => Math.abs(st.s - s) < 24)) continue;
      if (DTC_BUS_STOPS.some((st) => Math.abs(st.s - s) < 22)) continue;
      const sample = sampleTrack(s);
      const side: 1 | -1 = Math.floor(s / 88) % 2 === 0 ? 1 : -1;
      const pos = trackToWorld(s, side * (sample.halfWidth + 2.4));

      const binGroup = new THREE.Group();
      binGroup.position.set(pos.x, pos.y, pos.z);
      const b1 = new THREE.Mesh(this.g(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 8)), blueBinMat);
      b1.position.set(-0.3, 0.36, 0);
      const b2 = new THREE.Mesh(this.g(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 8)), greenBinMat);
      b2.position.set(0.3, 0.36, 0);
      binGroup.add(b1, b2);
      this.group.add(binGroup);

      if (s % 176 === 48) {
        const bp = trackToWorld(s + 14, -side * (sample.halfWidth + 2.2));
        const bar = new THREE.Group();
        bar.position.set(bp.x, bp.y, bp.z);
        bar.rotation.y = -sample.heading + 0.15;
        const panel = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.1, 0.8, 0.12)), policeFaceMat);
        panel.position.y = 0.78;
        const l1 = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.1, 0.9, 0.5)), policeYellowMat);
        l1.position.set(-0.9, 0.45, 0);
        const l2 = new THREE.Mesh(this.g(new THREE.BoxGeometry(0.1, 0.9, 0.5)), policeYellowMat);
        l2.position.set(0.9, 0.45, 0);
        bar.add(panel, l1, l2);
        this.group.add(bar);
      }

      if (s < 320 || s > 1130) {
        const tp = trackToWorld(s + 24, side * (sample.halfWidth + 2.65));
        const cart = new THREE.Group();
        cart.position.set(tp.x, tp.y, tp.z);
        cart.rotation.y = -sample.heading;
        const base = new THREE.Mesh(
          this.g(new THREE.BoxGeometry(1.15, 0.85, 1.9)),
          this.m(createMattePbrMat(0x7d5836, textures.pbr, 'wood'))
        );
        base.position.y = 0.55;
        addInkOutline(base, 0.05);
        const pole = new THREE.Mesh(this.g(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6)), inkMat);
        pole.position.y = 1.65;
        const umbCol = umbrellaColors[Math.floor(rng.next() * umbrellaColors.length)];
        const umbrella = new THREE.Mesh(
          this.g(new THREE.ConeGeometry(1.35, 0.55, 8)),
          this.m(createMattePbrMat(umbCol, textures.pbr, 'fabric'))
        );
        umbrella.position.y = 2.85;
        addInkOutline(umbrella, 0.04);
        cart.add(base, pole, umbrella);
        this.group.add(cart);
      }

      if (s === 400 || s === 1192) {
        const sp = trackToWorld(s - 10, side * (sample.halfWidth + 2.3));
        const post = new THREE.Mesh(this.g(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6)), inkMat);
        post.position.set(sp.x, sp.y + 1.6, sp.z);
        const plate = new THREE.Mesh(this.g(new THREE.BoxGeometry(2.1, 0.72, 0.12)), streetSignMat);
        plate.position.set(sp.x, sp.y + 3.05, sp.z);
        plate.rotation.y = -sample.heading;
        this.group.add(post, plate);
      }
    }
  }

  private buildRooftopDetails(textures: ProceduralTextureBundle): void {
    const tankMat = this.m(createAutoPaintMat(0x222326, textures.pbr, { roughness: 0.48, metalness: 0.06, clearcoat: 0.35 }));
    const acMat = this.m(createMetalMat(0xd9d4c7, textures.pbr, 0.42, 0.48));
    const tankGeo = this.g(new THREE.CylinderGeometry(0.68, 0.68, 1.35, 10));
    const acGeo = this.g(new THREE.BoxGeometry(0.92, 0.68, 0.42));

    for (let s = 26; s < 320; s += 19) {
      const sample = sampleTrack(s);
      for (const side of [-1, 1] as const) {
        if (side === -1 && s >= 186 && s <= 268) continue;
        if (side === -1 && s >= 118 && s <= 148) continue;
        if (side === 1 && s >= 216 && s <= 254) continue;
        const pos = trackToWorld(s, side * (sample.halfWidth + 5.6));
        const tank = new THREE.Mesh(tankGeo, tankMat);
        tank.position.set(pos.x, pos.y + 9.0, pos.z);
        this.group.add(tank);

        const acPos = trackToWorld(s + 3, side * (sample.halfWidth + 2.45));
        const ac = new THREE.Mesh(acGeo, acMat);
        ac.position.set(acPos.x, acPos.y + 4.9, acPos.z);
        ac.rotation.y = -sample.heading;
        this.group.add(ac);
      }
    }
  }

  /** Articulated one-way DMRC Metro trains hugging every curve & grade cleanly! */
  update(dt: number): void {
    const spacing = 12.1;

    // Northbound train on right viaduct rail (s: 160 -> 1450)
    this.metroNorthS += 24.0 * dt;
    if (this.metroNorthS > 1450) {
      this.metroNorthS = 160;
    }
    for (let c = 0; c < this.metroCoachesNorth.length; c++) {
      const coach = this.metroCoachesNorth[c];
      const cs = this.metroNorthS - c * spacing;
      const v = sampleMetroViaduct(cs);
      const cosH = Math.cos(v.heading);
      const sinH = Math.sin(v.heading);
      coach.position.set(v.x + cosH * 1.65, v.deckY + 0.14, v.z + sinH * 1.65);
      coach.rotation.set(v.pitch, -v.heading, 0);
    }

    // Southbound train on left viaduct rail (s: 1450 -> 160)
    this.metroSouthS -= 22.0 * dt;
    if (this.metroSouthS < 160) {
      this.metroSouthS = 1450;
    }
    for (let c = 0; c < this.metroCoachesSouth.length; c++) {
      const coach = this.metroCoachesSouth[c];
      const cs = this.metroSouthS + c * spacing;
      const v = sampleMetroViaduct(cs);
      const cosH = Math.cos(v.heading);
      const sinH = Math.sin(v.heading);
      coach.position.set(v.x - cosH * 1.65, v.deckY + 0.14, v.z - sinH * 1.65);
      coach.rotation.set(-v.pitch, -v.heading + Math.PI, 0);
    }
  }

  dispose(): void {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.texs.forEach((t) => t.dispose());
  }
}
