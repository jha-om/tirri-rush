import { GALI_SHORTCUT, MOBILE_PHYSICS, PHYSICS } from './constants';
import { isInsideGaliShortcut, sampleTrack, trackToWorld, type DelhiTrack } from './track';
import type { InputState, PhysicsEvent } from './types';

export interface TirriPhysicsState {
  s: number;
  lat: number;
  yOffset: number;
  vy: number;
  speed: number;
  topSpeed: number;
  yawOffset: number;
  steerSmooth: number;
  rollAngle: number;
  pitchAngle: number;
  squashY: number;
  squashVel: number;
  boostCharge: number;
  isBoosting: boolean;
  overdriveTimer: number;
  hasBullbar: boolean;
  twoWheelActive: boolean;
  balanceRisk: number;
  scrapeTimer: number;
  wipeoutTimer: number;
  airtimeCurrent: number;
  airtimeTotal: number;
  potholesHit: number;
  puddlesHit: number;
  cowPenalties: number;
  closeCalls: number;
  trafficHits: number;
  penaltyMs: number;
  elapsedMs: number;
  finished: boolean;
  enteredGali: boolean;
  nimbuAngle: number;
  nimbuAngVel: number;
  nimbuBounce: number;
  nimbuBounceVel: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  worldHeading: number;
  sectorIndex: number;
}

export class TirriPhysics {
  readonly state: TirriPhysicsState = this.createInitialState();
  private readonly isMobileSpeedProfile: boolean;
  private sparkEmitAccum = 0;
  private dustEmitAccum = 0;
  private stopHoldTimer = 0;

  constructor(isMobilePhone = false) {
    this.isMobileSpeedProfile = isMobilePhone;
  }

  getBaseMaxSpeed(): number {
    return this.isMobileSpeedProfile ? MOBILE_PHYSICS.BASE_MAX_SPEED : PHYSICS.BASE_MAX_SPEED;
  }

  private createInitialState(): TirriPhysicsState {
    const start = trackToWorld(0, 0);
    return {
      s: 0,
      lat: 0,
      yOffset: 0,
      vy: 0,
      speed: 0,
      topSpeed: 0,
      yawOffset: 0,
      steerSmooth: 0,
      rollAngle: 0,
      pitchAngle: 0,
      squashY: 1,
      squashVel: 0,
      boostCharge: 0.45,
      isBoosting: false,
      overdriveTimer: 0,
      hasBullbar: false,
      twoWheelActive: false,
      balanceRisk: 0,
      scrapeTimer: 0,
      wipeoutTimer: 0,
      airtimeCurrent: 0,
      airtimeTotal: 0,
      potholesHit: 0,
      puddlesHit: 0,
      cowPenalties: 0,
      closeCalls: 0,
      trafficHits: 0,
      penaltyMs: 0,
      elapsedMs: 0,
      finished: false,
      enteredGali: false,
      nimbuAngle: 0,
      nimbuAngVel: 0,
      nimbuBounce: 0,
      nimbuBounceVel: 0,
      worldX: start.x,
      worldY: start.y,
      worldZ: start.z,
      worldHeading: start.sample.heading,
      sectorIndex: 0,
    };
  }

  reset(): void {
    Object.assign(this.state, this.createInitialState());
    this.sparkEmitAccum = 0;
    this.dustEmitAccum = 0;
    this.stopHoldTimer = 0;
  }

  addBoost(amount: number): void {
    this.state.boostCharge = Math.min(1, this.state.boostCharge + amount);
  }

  applyChaiPickup(): void {
    this.state.boostCharge = Math.min(1, this.state.boostCharge + 0.35);
    this.state.balanceRisk = 0;
  }

  applyCopperWire(): void {
    this.state.overdriveTimer = PHYSICS.OVERDRIVE_DURATION;
    this.state.boostCharge = Math.min(1, this.state.boostCharge + 0.2);
  }

  applyBullbar(): void {
    this.state.hasBullbar = true;
  }

  /** Applies exact non-clipping MTV pushback from solid vehicles or cows, then syncs world coords. */
  /**
   * Computes exact safe lateral bounds for the player's tirri at track coordinate `s`:
   *  - Sector 1 Gali Shortcut (s=190..262): opens left into the brick alley corridor.
   *  - Sector 3 ITO Flyover (s=734..1110): clamps strictly INSIDE the concrete parapet guardrails
   *    (except the ITO Metro entrance bay cutout at s=958..1002 on the right) so the tirri
   *    can NEVER clip into or straddle the flyover walls!
   */
  private getPlayerLateralBounds(s: number, halfWidth: number): { minLat: number; maxLat: number; onFlyover: boolean } {
    const inGaliWindow = s >= GALI_SHORTCUT.startS - 6 && s <= GALI_SHORTCUT.endS + 6;
    const onFlyover = s >= 734 && s <= 1110;

    if (onFlyover) {
      // Concrete parapet inner face is at ±(halfWidth + 0.12); tirri half-width is 0.64 -> clamp at halfWidth - 0.62
      const safeInside = halfWidth - 0.62;
      const atItoMetroCutout = s >= 958 && s <= 1002;
      return {
        minLat: -safeInside,
        maxLat: atItoMetroCutout ? halfWidth + 0.35 : safeInside,
        onFlyover: true,
      };
    }

    return {
      minLat: inGaliWindow
        ? GALI_SHORTCUT.latCenter - GALI_SHORTCUT.halfWidth + 0.45
        : -(halfWidth + 2.0),
      maxLat: halfWidth + 2.0,
      onFlyover: false,
    };
  }

  applySolidPush(
    newS: number,
    newLat: number,
    maxForwardSpeed: number | null,
    yawImpulse: number
  ): void {
    const st = this.state;
    const clampedS = Math.max(0, newS);
    const sample = sampleTrack(clampedS);
    const bounds = this.getPlayerLateralBounds(clampedS, sample.halfWidth);
    st.s = clampedS;
    st.lat = Math.max(bounds.minLat, Math.min(bounds.maxLat, newLat));
    if (maxForwardSpeed !== null) {
      st.speed = Math.min(st.speed, maxForwardSpeed);
    }
    st.yawOffset = Math.max(-0.55, Math.min(0.55, st.yawOffset + yawImpulse));
    this.syncWorldTransform();
  }

  applyCowPenalty(): void {
    const st = this.state;
    st.cowPenalties += 1;
    st.trafficHits += 1;
    st.penaltyMs += PHYSICS.COW_PENALTY_MS;
    st.speed = Math.min(st.speed * 0.45, 4.2);
    st.squashVel -= 2.6;
    st.nimbuBounceVel += 52;
    st.nimbuAngVel += 8;
  }

  applyTrafficBump(heavy: boolean): boolean {
    const st = this.state;
    if (st.hasBullbar) {
      st.hasBullbar = false;
      st.nimbuBounceVel += 22;
      return true;
    }
    st.trafficHits += 1;
    st.speed *= heavy ? 0.48 : 0.68;
    st.squashVel -= 2.4;
    st.nimbuBounceVel += 38;
    st.nimbuAngVel += (Math.random() > 0.5 ? 1 : -1) * 5.5;
    return false;
  }

  stepIdle(dt: number, idleTime: number): void {
    const breeze = Math.sin(idleTime * 2.1) * 0.16 + Math.cos(idleTime * 0.9) * 0.08;
    const acc = -16 * (this.state.nimbuAngle - breeze) - 3.6 * this.state.nimbuAngVel;
    this.state.nimbuAngVel += acc * dt;
    this.state.nimbuAngle += this.state.nimbuAngVel * dt;
    this.state.nimbuBounce *= 0.88;
  }

  step(dt: number, input: InputState, track: DelhiTrack, eventsOut: PhysicsEvent[]): void {
    const st = this.state;
    if (st.finished) {
      st.speed = Math.max(0, st.speed - 9.5 * dt);
      st.s += st.speed * dt;
      st.rollAngle *= 0.9;
      this.syncWorldTransform();
      this.updatePendulum(dt, 0, 0);
      return;
    }

    st.elapsedMs += dt * 1000;
    if (st.overdriveTimer > 0) st.overdriveTimer = Math.max(0, st.overdriveTimer - dt);

    for (const h of track.hazards) {
      if (h.triggeredCooldown > 0) {
        h.triggeredCooldown = Math.max(0, h.triggeredCooldown - dt);
      }
    }

    const wasScraping = st.scrapeTimer > 0;
    if (st.scrapeTimer > 0) st.scrapeTimer = Math.max(0, st.scrapeTimer - dt);
    if (st.wipeoutTimer > 0) st.wipeoutTimer = Math.max(0, st.wipeoutTimer - dt);

    const impaired = st.scrapeTimer > 0 || st.wipeoutTimer > 0;
    const digitalSteer = (input.steerRight ? 1 : 0) - (input.steerLeft ? 1 : 0);
    const rawSteer = digitalSteer !== 0 ? digitalSteer : Math.max(-1, Math.min(1, input.analogSteer));
    const steerResponsiveness = impaired ? 4.0 : 12.2;
    st.steerSmooth += (rawSteer - st.steerSmooth) * Math.min(1, steerResponsiveness * dt);

    const overdriveActive = st.overdriveTimer > 0;
    const wantsBoost = (input.boost && st.boostCharge > 0.02 && !impaired) || overdriveActive;
    st.isBoosting = wantsBoost;
    if (st.isBoosting && !overdriveActive) {
      st.boostCharge = Math.max(0, st.boostCharge - PHYSICS.BOOST_DRAIN_PER_SEC * dt);
    }

    const airborne = st.yOffset > 0.06;
    const canTwoWheel =
      input.drift && Math.abs(st.steerSmooth) > 0.2 && st.speed > 6.5 && !airborne && !impaired;
    st.twoWheelActive = canTwoWheel;

    const spd = this.isMobileSpeedProfile ? MOBILE_PHYSICS : PHYSICS;

    if (canTwoWheel) {
      st.boostCharge = Math.min(1, st.boostCharge + PHYSICS.DRIFT_CHARGE_PER_SEC * dt);
      const intensity = Math.min(1, Math.abs(st.steerSmooth) * (st.speed / spd.BASE_MAX_SPEED));
      st.balanceRisk = Math.min(1.02, st.balanceRisk + PHYSICS.BALANCE_RISE_PER_SEC * intensity * dt);

      if (st.balanceRisk >= 1.0) {
        st.scrapeTimer = PHYSICS.SCRAPE_RECOVERY_TIME;
        st.balanceRisk = 0;
        st.twoWheelActive = false;
        st.speed *= 0.68;
        st.nimbuAngVel += Math.sign(st.steerSmooth) * 7.5;
        st.nimbuBounceVel += 38;
        eventsOut.push({
          type: 'scrape_slide',
          x: st.worldX,
          y: st.worldY + 0.25,
          z: st.worldZ,
          intensity: 1,
        });
      }
    } else {
      st.balanceRisk = Math.max(0, st.balanceRisk - PHYSICS.BALANCE_FALL_PER_SEC * dt);
    }

    const roadSample = sampleTrack(st.s);
    const inGali = isInsideGaliShortcut(st.s, st.lat);
    if (inGali && !st.enteredGali) {
      st.enteredGali = true;
      eventsOut.push({
        type: 'gali_enter',
        x: st.worldX,
        y: st.worldY,
        z: st.worldZ,
        intensity: 1,
      });
    }

    const onShoulder = !inGali && Math.abs(st.lat) > roadSample.halfWidth - 0.55;

    let maxSpeed = overdriveActive
      ? spd.OVERDRIVE_MAX_SPEED
      : st.isBoosting
        ? spd.BOOST_MAX_SPEED
        : spd.BASE_MAX_SPEED;
    if (inGali) maxSpeed += GALI_SHORTCUT.speedBonus;
    if (onShoulder && !st.isBoosting) maxSpeed *= 0.78;
    if (st.wipeoutTimer > 0) maxSpeed *= 0.35;
    else if (st.scrapeTimer > 0) maxSpeed *= 0.64;

    const slopeAccel = -roadSample.slope * 9.5;

    if ((input.throttle || overdriveActive) && !impaired) {
      this.stopHoldTimer = 0;
      const accel = st.speed < 0 ? spd.BRAKE_DECEL : st.isBoosting ? spd.ACCEL_BOOST : spd.ACCEL_BASE;
      if (st.speed < maxSpeed) {
        st.speed = Math.min(maxSpeed, st.speed + (accel + slopeAccel) * dt);
      } else {
        st.speed = Math.max(maxSpeed, st.speed - 5.5 * dt);
      }
    } else if (input.brake && !impaired) {
      if (st.speed > 0.2) {
        st.speed = Math.max(0, st.speed - spd.BRAKE_DECEL * dt);
        this.stopHoldTimer = 0.28;
      } else if (this.stopHoldTimer > 0) {
        st.speed = 0;
        this.stopHoldTimer = Math.max(0, this.stopHoldTimer - dt);
      } else {
        st.speed = Math.max(spd.REVERSE_MAX_SPEED, st.speed - spd.REVERSE_ACCEL * dt);
      }
    } else {
      this.stopHoldTimer = 0;
      const drag = impaired ? PHYSICS.COAST_DRAG * 2.2 : PHYSICS.COAST_DRAG;
      if (st.speed > 0) {
        st.speed = Math.max(0, st.speed - drag * dt + slopeAccel * 0.4 * dt);
      } else if (st.speed < 0) {
        st.speed = Math.min(0, st.speed + drag * 1.8 * dt);
      }
    }

    st.speed = Math.min(spd.PEAK_MAX_SPEED, Math.max(spd.REVERSE_MAX_SPEED, st.speed));
    st.topSpeed = Math.max(st.topSpeed, Math.max(0, st.speed));

    const reversing = st.speed < -0.05;
    const speedFactor = Math.min(1, Math.abs(st.speed) / (reversing ? 3.5 : 6.5));
    const steerMult = st.twoWheelActive ? PHYSICS.DRIFT_STEER_MULT : 1.0;
    const airControl = airborne ? 0.38 : 1.0;
    // In reverse, pressing D/Right swings the tail toward +lat (right curb) naturally
    const targetYaw = reversing
      ? -st.steerSmooth * 0.42 * speedFactor
      : st.steerSmooth * 0.46 * steerMult * speedFactor;
    const grip = st.twoWheelActive ? PHYSICS.DRIFT_LATERAL_GRIP : PHYSICS.LATERAL_GRIP;
    st.yawOffset += (targetYaw - st.yawOffset) * Math.min(1, grip * airControl * dt);

    const ds = Math.cos(st.yawOffset) * st.speed * dt;
    const dLat = Math.sin(st.yawOffset) * st.speed * dt * 1.65;
    st.s = Math.max(0, st.s + ds);
    st.lat += dLat;

    const latBounds = this.getPlayerLateralBounds(st.s, roadSample.halfWidth);
    if (st.lat < latBounds.minLat) {
      st.lat = latBounds.minLat;
      st.yawOffset = Math.max(0.05, -st.yawOffset * 0.35);
      st.speed *= latBounds.onFlyover ? 0.88 : 0.92;
      if (latBounds.onFlyover && Math.abs(st.speed) > 3) {
        eventsOut.push({ type: 'two_wheel_spark', x: st.worldX, y: st.worldY + 0.35, z: st.worldZ, intensity: 0.9 });
      }
    } else if (st.lat > latBounds.maxLat) {
      st.lat = latBounds.maxLat;
      st.yawOffset = Math.min(-0.05, -st.yawOffset * 0.35);
      st.speed *= latBounds.onFlyover ? 0.88 : 0.92;
      if (latBounds.onFlyover && Math.abs(st.speed) > 3) {
        eventsOut.push({ type: 'two_wheel_spark', x: st.worldX, y: st.worldY + 0.35, z: st.worldZ, intensity: 0.9 });
      }
    }

    const wasAirborne = st.yOffset > 0.04;
    if (st.yOffset > 0 || st.vy > 0) {
      st.vy -= PHYSICS.GRAVITY * dt;
      st.yOffset += st.vy * dt;
      if (st.yOffset > 0.06) {
        st.airtimeCurrent += dt;
        st.airtimeTotal += dt;
      }
      if (st.yOffset <= 0) {
        st.yOffset = 0;
        const impactVel = Math.abs(st.vy);
        st.vy = 0;
        if (wasAirborne && impactVel > 3.5) {
          st.squashVel -= Math.min(3.4, impactVel * 0.24);
          st.nimbuBounceVel += Math.min(55, impactVel * 4.2);
          if (st.airtimeCurrent >= 0.26 && Math.abs(st.rollAngle) < 0.28) {
            st.boostCharge = Math.min(1, st.boostCharge + 0.14);
            st.speed = Math.min(spd.PEAK_MAX_SPEED, st.speed + 2.6);
            eventsOut.push({
              type: 'landing_boost',
              x: st.worldX,
              y: st.worldY + 0.1,
              z: st.worldZ,
              intensity: Math.min(1, st.airtimeCurrent),
            });
          }
        }
        st.airtimeCurrent = 0;
      }
    }

    let targetRoll = -st.steerSmooth * 0.16 * speedFactor;
    if (st.twoWheelActive) {
      targetRoll = -Math.sign(st.steerSmooth) * (0.34 + st.balanceRisk * 0.2);
    } else if (st.scrapeTimer > 0) {
      targetRoll = Math.sin(st.scrapeTimer * 28) * 0.32;
    } else if (st.wipeoutTimer > 0) {
      targetRoll = Math.sin(st.wipeoutTimer * 18) * 0.45;
    }
    st.rollAngle += (targetRoll - st.rollAngle) * Math.min(1, 11 * dt);

    const targetPitch = airborne
      ? Math.max(-0.24, Math.min(0.28, st.vy * 0.032))
      : st.isBoosting
        ? 0.075
        : input.brake
          ? -0.08
          : 0;
    st.pitchAngle += (targetPitch - st.pitchAngle) * Math.min(1, 10 * dt);

    const springAcc = (1 - st.squashY) * 140 - st.squashVel * 14;
    st.squashVel += springAcc * dt;
    st.squashY = Math.max(0.76, Math.min(1.18, st.squashY + st.squashVel * dt));

    this.syncWorldTransform();

    if (st.yOffset < 1.1) {
      this.resolveHazards(track, eventsOut);
    }

    if (st.twoWheelActive || wasScraping) {
      this.sparkEmitAccum += dt;
      if (this.sparkEmitAccum >= 0.03) {
        this.sparkEmitAccum = 0;
        eventsOut.push({
          type: 'two_wheel_spark',
          x: st.worldX,
          y: st.worldY + 0.12,
          z: st.worldZ,
          intensity: 0.7 + st.balanceRisk * 0.6,
        });
      }
    }

    if (st.isBoosting) {
      eventsOut.push({
        type: 'boost_spark',
        x: st.worldX,
        y: st.worldY + 0.4,
        z: st.worldZ,
        intensity: overdriveActive ? 1.4 : 1,
      });
    }

    if (onShoulder && !airborne && st.speed > 4) {
      this.dustEmitAccum += dt;
      if (this.dustEmitAccum >= 0.045) {
        this.dustEmitAccum = 0;
        eventsOut.push({
          type: 'shoulder_dust',
          x: st.worldX,
          y: st.worldY + 0.12,
          z: st.worldZ,
          intensity: Math.min(1, st.speed / 15),
        });
      }
    }

    const lateralG = st.steerSmooth * (st.speed / spd.BASE_MAX_SPEED) * (st.twoWheelActive ? 1.55 : 1.0);
    this.updatePendulum(dt, lateralG, st.isBoosting ? Math.sin(st.elapsedMs * 0.05) * 0.4 : 0);

    if (st.s >= PHYSICS.TRACK_LENGTH) {
      st.finished = true;
      eventsOut.push({
        type: 'finish',
        x: st.worldX,
        y: st.worldY,
        z: st.worldZ,
        intensity: 1,
      });
    }
  }

  private resolveHazards(track: DelhiTrack, eventsOut: PhysicsEvent[]): void {
    const st = this.state;
    const overdriveActive = st.overdriveTimer > 0;

    for (const h of track.hazards) {
      // Solid Metro Jersey Barriers ALWAYS block physically (never pass through!)
      if (h.kind === 'barrier') {
        const ds = st.s - h.s;
        const dLat = st.lat - h.lat;
        const hitLen = 0.45 + 1.12;
        const hitW = 1.42 + 0.64;
        const penS = hitLen - Math.abs(ds);
        const penLat = hitW - Math.abs(dLat);

        if (penS > 0 && penLat > 0) {
          const isNew = h.triggeredCooldown <= 0;
          if (isNew) h.triggeredCooldown = 0.9;

          if (isNew && st.hasBullbar) {
            st.hasBullbar = false;
            st.lat += (dLat >= 0 ? 1 : -1) * (penLat + 0.25);
            this.syncWorldTransform();
            eventsOut.push({ type: 'bullbar_save', x: st.worldX, y: st.worldY + 0.4, z: st.worldZ, intensity: 1 });
            continue;
          }

          if (penLat < penS) {
            st.lat = h.lat + (dLat >= 0 ? 1 : -1) * (hitW + 0.08);
            st.yawOffset += (dLat >= 0 ? 1 : -1) * 0.2;
          } else {
            st.s = h.s + (ds >= 0 ? 1 : -1) * (hitLen + 0.14);
            st.lat += (dLat >= 0 ? 1 : -1) * 0.48; // Smooth deflect off edge so you never wedge
            st.speed = Math.min(st.speed * 0.55, 4.5);
          }
          this.syncWorldTransform();

          if (isNew) {
            st.trafficHits += 1;
            st.nimbuBounceVel += 34;
            eventsOut.push({ type: 'barrier_bump', x: st.worldX, y: st.worldY + 1.5, z: st.worldZ, intensity: 0.9 });
          }
        }
        continue;
      }

      if (st.yOffset > 0.44 || h.triggeredCooldown > 0) continue;
      const ds = Math.abs(st.s - h.s);
      if (ds > h.radius + 1.2) continue;

      if (h.kind === 'speedbreaker') {
        const withinRoad = Math.abs(st.lat) <= (h.width ?? 6);
        if (withinRoad && ds < 1.1 && st.speed > 7.5 && st.yOffset < 0.25) {
          h.triggeredCooldown = 1.0;
          st.vy = 5.4 + st.speed * 0.19;
          st.yOffset = 0.08;
          st.squashVel -= 1.6;
          st.nimbuBounceVel += 34;
          eventsOut.push({
            type: 'speedbreaker_jump',
            x: st.worldX,
            y: st.worldY + 0.15,
            z: st.worldZ,
            intensity: Math.min(1, st.speed / 20),
          });
        }
        continue;
      }

      const dLat = Math.abs(st.lat - h.lat);
      const distSq = ds * ds + dLat * dLat;
      const hitRadius = h.radius + 0.45;
      if (distSq > hitRadius * hitRadius) continue;

      if (h.kind === 'dry') {
        h.triggeredCooldown = 1.2;
        if (overdriveActive) continue;
        if (st.hasBullbar) {
          st.hasBullbar = false;
          eventsOut.push({ type: 'bullbar_save', x: st.worldX, y: st.worldY + 0.3, z: st.worldZ, intensity: 1 });
          continue;
        }
        st.potholesHit += 1;
        st.speed *= 0.84;
        st.vy = Math.max(st.vy, 3.8);
        st.yOffset = Math.max(st.yOffset, 0.06);
        st.yawOffset += (st.lat >= h.lat ? 1 : -1) * 0.16;
        st.squashVel -= 2.4;
        st.nimbuBounceVel += 42;
        st.nimbuAngVel += (st.lat >= h.lat ? 1 : -1) * 6.0;
        eventsOut.push({ type: 'pothole_dry', x: st.worldX, y: st.worldY + 0.1, z: st.worldZ, intensity: 0.85 });
      } else if (h.kind === 'puddle') {
        h.triggeredCooldown = 0.45;
        st.puddlesHit += 1;
        st.speed *= overdriveActive ? 0.92 : 0.78;
        st.nimbuBounceVel += 22;
        eventsOut.push({ type: 'puddle_hit', x: st.worldX, y: st.worldY + 0.12, z: st.worldZ, intensity: 0.9 });
      } else if (h.kind === 'manhole') {
        h.triggeredCooldown = 2.5;
        if (st.hasBullbar) {
          st.hasBullbar = false;
          eventsOut.push({ type: 'bullbar_save', x: st.worldX, y: st.worldY + 0.3, z: st.worldZ, intensity: 1 });
          continue;
        }
        st.potholesHit += 1;
        st.wipeoutTimer = PHYSICS.MANHOLE_RECOVERY_TIME;
        st.speed *= 0.35;
        st.vy = 7.4;
        st.yOffset = 0.1;
        st.squashVel -= 3.2;
        st.nimbuBounceVel += 68;
        st.nimbuAngVel += 11.0;
        eventsOut.push({ type: 'manhole_wipeout', x: st.worldX, y: st.worldY + 0.15, z: st.worldZ, intensity: 1 });
      }
    }
  }

  private updatePendulum(dt: number, lateralG: number, vibration: number): void {
    const st = this.state;
    const acc = -28 * st.nimbuAngle - 4.4 * st.nimbuAngVel - lateralG * 13.5 + vibration;
    st.nimbuAngVel += acc * dt;
    st.nimbuAngle = Math.max(-0.85, Math.min(0.85, st.nimbuAngle + st.nimbuAngVel * dt));

    const bounceAcc = -110 * st.nimbuBounce - 11 * st.nimbuBounceVel;
    st.nimbuBounceVel += bounceAcc * dt;
    st.nimbuBounce = Math.max(-18, Math.min(28, st.nimbuBounce + st.nimbuBounceVel * dt));
  }

  private syncWorldTransform(): void {
    const st = this.state;
    const world = trackToWorld(st.s, st.lat);
    st.worldX = world.x;
    st.worldY = world.y + st.yOffset;
    st.worldZ = world.z;
    st.worldHeading = world.sample.heading + st.yawOffset;
    st.sectorIndex = world.sample.sectorIndex;
  }
}
