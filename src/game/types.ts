import type { GraphicsQuality } from './aaaPipeline';
import type { SkinId } from './constants';

export type GamePhase = 'title' | 'racing' | 'finished';

export interface InputState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  drift: boolean;
  boost: boolean;
  autoThrottle: boolean;
  /** Continuous analog steering in [-1, 1] from phone gyroscope tilt (0 when inactive). */
  analogSteer: number;
}

export interface TrackSample {
  s: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  halfWidth: number;
  slope: number;
  sectorIndex: number;
}

export type HazardKind = 'dry' | 'puddle' | 'manhole' | 'speedbreaker' | 'barrier';

export interface TrackHazard {
  id: number;
  kind: HazardKind;
  s: number;
  lat: number;
  radius: number;
  width?: number;
  triggeredCooldown: number;
}

export type PickupKind = 'scooter' | 'chai' | 'copper_wire' | 'bullbar';

export type PhysicsEventType =
  | 'pothole_dry'
  | 'puddle_hit'
  | 'manhole_wipeout'
  | 'barrier_bump'
  | 'bullbar_save'
  | 'speedbreaker_jump'
  | 'landing_boost'
  | 'scrape_slide'
  | 'two_wheel_spark'
  | 'boost_spark'
  | 'shoulder_dust'
  | 'gali_enter'
  | 'finish';

export interface PhysicsEvent {
  type: PhysicsEventType;
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export type ShakeProfile = 'pothole' | 'puddle' | 'scrape' | 'manhole' | 'landing' | 'explosion' | 'shove';

export interface CalloutEvent {
  id: number;
  text: string;
  tone: 'gold' | 'red' | 'green';
}

export interface SectorDeltaEvent {
  id: number;
  sectorIndex: number;
  deltaMs: number;
  splitMs: number;
}

export interface StreetShout {
  id: number;
  hindi: string;
  hinglish: string;
  speaker: string;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  ttl: number;
}

export interface PassengerTicket {
  id: number;
  name: string;
  shirtHex: string;
  destShort: string;
  destColorHex: string;
  distMeters: number;
  fare: number;
  nearStop: boolean;
  inDropZone: boolean;
  missedStop: boolean;
}

export interface SavedRunRecord {
  id: string;
  createdAt: string;
  driverLabel: string;
  timeMs: number;
  sectorSplitsMs: number[];
  scootersDestroyed: number;
  potholesHit: number;
  potholesTotal: number;
  cowPenalties: number;
  cowsTotal: number;
  closeCalls: number;
  passengersDelivered: number;
  fareEarnedInr: number;
  topSpeedKmh: number;
  airtimeSec: number;
  racePosition: number;
  totalRacers: number;
  skinId: SkinId;
  trafficHits: number;
  isNewPb: boolean;
  lostRun: boolean;
  leftoverPassengers: Array<{ name: string; destName: string }>;
}

export interface DvdHudState {
  attached: boolean;
  playing: boolean;
  trackIndex: number;
  trackCount: number;
  trackTitle: string;
  sourceKind: 'custom-file' | 'placeholder-beat';
  volume: number;
  beatPulse: number;
}

export interface FastFrameTelemetry {
  elapsedMs: number;
  nimbuAngleRad: number;
  nimbuBouncePx: number;
  speedLinesAlpha: number;
  flashAlpha: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  isReversing: boolean;
  topSpeedKmh: number;
  boostCharge: number;
  isBoosting: boolean;
  overdriveTimer: number;
  hasBullbar: boolean;
  scootersAmmo: number;
  scooterKills: number;
  scooterTargetAhead: boolean;
  hornCooldownRatio: number;
  racePosition: number;
  totalRacers: number;
  passengersOnboard: number;
  passengersDelivered: number;
  fareEarnedInr: number;
  passengerTickets: PassengerTicket[];
  twoWheelActive: boolean;
  balanceRisk: number;
  isScraping: boolean;
  isWipedOut: boolean;
  airborne: boolean;
  sectorIndex: number;
  sectorName: string;
  progress: number;
  potholesHit: number;
  puddlesHit: number;
  cowPenalties: number;
  closeCalls: number;
  airtimeTotal: number;
  penaltyMs: number;
  finalTimeMs: number | null;
  bestTimeMs: number | null;
  skinId: SkinId;
  autoThrottle: boolean;
  gyroEnabled: boolean;
  gyroSupported: boolean;
  muted: boolean;
  audioActive: boolean;
  graphicsQuality: GraphicsQuality;
  mudStampId: number;
  callout: CalloutEvent | null;
  sectorDelta: SectorDeltaEvent | null;
  activeShout: StreetShout | null;
  lastRunSummary: SavedRunRecord | null;
  localHistory: SavedRunRecord[];
  dvd: DvdHudState;
}
