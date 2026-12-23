export type SkinId = 'badmash-blue' | 'ncr-green' | 'shaadi-gold';

export interface TirriSkin {
  id: SkinId;
  name: string;
  body: number;
  bodyHex: string;
  tarp: number;
  tarpHex: string;
  frame: number;
  accent: number;
  rearSlogan: string;
}

export interface TrackSectorDef {
  index: number;
  name: string;
  startS: number;
  endS: number;
}

export interface MetroStopDef {
  id: string;
  name: string;
  shortCode: string;
  s: number;
  side: 1 | -1;
  lineColor: number;
  lineHex: string;
  lineName: string;
  isMetro: boolean;
}

/** Hardcoded Delhi Golden-Hour Design Tokens. */
export const PALETTE = {
  inkOutline: 0x1d1916,
  skyHorizon: 0xf0b97a,
  skyZenith: 0x9fb2bd,
  hazeFog: 0xe4b889,
  asphalt: 0x3d3b39,
  tarPatch: 0x292725,
  shoulder: 0x9e8668,
  laneDash: 0xd9cdb8,
  metroConcrete: 0x8d8a84,
  pwdGreen: 0x1a5c38,
  marigold: 0xff8c1a,
  challanRed: 0xd63031,
  dtcBusRed: 0xc9382b,
  autoGreen: 0x1e7d45,
  autoYellow: 0xf4c430,
  plasterCream: 0xe6dbc7,
  plasterTerracotta: 0xc97b5d,
  plasterSage: 0x8ea89c,
  plasterOchre: 0xd8b790,
  potholePit: 0x1e1a17,
  potholeRim: 0x6b6258,
  puddleMud: 0x5d4c37,
} as const;

export const TIRRI_SKINS: readonly TirriSkin[] = [
  {
    id: 'badmash-blue',
    name: 'Classic Badmash Blue',
    body: 0x1f5fa8,
    bodyHex: '#1f5fa8',
    tarp: 0xf4c430,
    tarpHex: '#f4c430',
    frame: 0xf7f3ea,
    accent: 0xd63031,
    rearSlogan: 'HORN OK PLEASE',
  },
  {
    id: 'ncr-green',
    name: 'NCR Racing Green',
    body: 0x197a4b,
    bodyHex: '#197a4b',
    tarp: 0xf5be2e,
    tarpHex: '#f5be2e',
    frame: 0xf7f3ea,
    accent: 0xf7f3ea,
    rearSlogan: 'SIDE DE BHAI',
  },
  {
    id: 'shaadi-gold',
    name: 'Shaadi Special Gold',
    body: 0xd99116,
    bodyHex: '#d99116',
    tarp: 0xb82e2e,
    tarpHex: '#b82e2e',
    frame: 0xf7f3ea,
    accent: 0xff8c1a,
    rearSlogan: 'BURI NAZAR WALE...',
  },
] as const;

export const SECTORS: readonly TrackSectorDef[] = [
  { index: 0, name: 'CHANDNI CHOWK BAZAAR', startS: 0, endS: 340 },
  { index: 1, name: 'METRO PILLAR CORRIDOR', startS: 340, endS: 740 },
  { index: 2, name: 'KASHMERE GATE — ITO FLYOVER', startS: 740, endS: 1105 },
  { index: 3, name: 'CONNAUGHT PLACE OUTER CIRCLE', startS: 1105, endS: 1350 },
] as const;

/** Authentic Delhi Metro stations & stops along the route (short, medium & long hops). */
export const DELHI_STOPS: readonly MetroStopDef[] = [
  {
    id: 'cc-metro',
    name: 'CHANDNI CHOWK METRO',
    shortCode: 'CC METRO',
    s: 235,
    side: 1,
    lineColor: 0xf4c430,
    lineHex: '#f4c430',
    lineName: 'YELLOW LINE',
    isMetro: true,
  },
  {
    id: 'chawri-metro',
    name: 'CHAWRI BAZAR METRO',
    shortCode: 'CHAWRI M',
    s: 455,
    side: 1,
    lineColor: 0xf4c430,
    lineHex: '#f4c430',
    lineName: 'YELLOW LINE',
    isMetro: true,
  },
  {
    id: 'kg-metro',
    name: 'KASHMERE GATE METRO',
    shortCode: 'K. GATE M',
    s: 695,
    side: 1,
    lineColor: 0xc9382b,
    lineHex: '#c9382b',
    lineName: 'RED / YELLOW',
    isMetro: true,
  },
  {
    id: 'ito-metro',
    name: 'ITO METRO STATION',
    shortCode: 'ITO METRO',
    s: 980,
    side: 1,
    lineColor: 0x1f5fa8,
    lineHex: '#1f5fa8',
    lineName: 'GATE 2 • ITO',
    isMetro: true,
  },
  {
    id: 'rc-metro',
    name: 'RAJIV CHOWK METRO',
    shortCode: 'RAJIV CHWK',
    s: 1230,
    side: 1,
    lineColor: 0x1f5fa8,
    lineHex: '#1f5fa8',
    lineName: 'BLUE / YELLOW',
    isMetro: true,
  },
  {
    id: 'cp-finish',
    name: 'CONNAUGHT PLACE CHAI STOP',
    shortCode: 'CP FINISH',
    s: 1350,
    side: 1,
    lineColor: 0xff8c1a,
    lineHex: '#ff8c1a',
    lineName: 'FINAL STOP',
    isMetro: false,
  },
] as const;


export interface BusStopDef {
  id: string;
  name: string;
  routes: string;
  s: number;
  side: 1 | -1;
}

/** Authentic Delhi DTC Bus Queue Shelters (BQS) on the left bus lane where DTC buses stop to board riders. */
export const DTC_BUS_STOPS: readonly BusStopDef[] = [
  { id: 'bqs-lalqila', name: 'LAL QILA / CHANDNI CHOWK', routes: '374 • 405', s: 132, side: -1 },
  { id: 'bqs-ajmeri', name: 'AJMERI GATE / CHAWRI', routes: '181 • 502', s: 365, side: -1 },
  { id: 'bqs-isbt', name: 'KASHMERE GATE ISBT', routes: 'MUDRIKA • 212', s: 599, side: -1 },
  { id: 'bqs-cp', name: 'CONNAUGHT PLACE OUTER', routes: '405 • MUDRIKA', s: 1185, side: -1 },
] as const;

/** Sector 1 Gali Shortcut coordinates (flush against widened 6.2m road). */
export const GALI_SHORTCUT = {
  startS: 196,
  endS: 256,
  latCenter: -7.75,
  halfWidth: 1.55,
  speedBonus: 2.8,
} as const;

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  TRACK_LENGTH: 1350,
  TRACK_SEED: 20261100,
  BASE_MAX_SPEED: 55 / 3.6,
  BOOST_MAX_SPEED: 85 / 3.6,
  PEAK_MAX_SPEED: 95 / 3.6,
  OVERDRIVE_MAX_SPEED: 92 / 3.6,
  ACCEL_BASE: 10.6,
  ACCEL_BOOST: 20.0,
  BRAKE_DECEL: 24.0,
  REVERSE_MAX_SPEED: -18 / 3.6,
  REVERSE_ACCEL: 11.5,
  COAST_DRAG: 3.8,
  LATERAL_GRIP: 9.8,
  DRIFT_LATERAL_GRIP: 6.5,
  DRIFT_STEER_MULT: 1.38,
  BOOST_DRAIN_PER_SEC: 0.25,
  DRIFT_CHARGE_PER_SEC: 0.35,
  BALANCE_RISE_PER_SEC: 0.6,
  BALANCE_FALL_PER_SEC: 1.35,
  SCRAPE_RECOVERY_TIME: 0.7,
  MANHOLE_RECOVERY_TIME: 1.75,
  GRAVITY: 22.0,
  HORN_COOLDOWN: 2.5,
  MAX_SCOOTERS: 3,
  OVERDRIVE_DURATION: 4.0,
  COW_PENALTY_MS: 2000,
} as const;
