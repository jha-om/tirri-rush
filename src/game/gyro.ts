type DeviceOrientationPermissionFn = () => Promise<'granted' | 'denied'>;

interface DeviceOrientationEventWithPermission {
  requestPermission?: DeviceOrientationPermissionFn;
}

export type GyroToggleResult = 'enabled' | 'disabled' | 'denied' | 'unsupported';

/**
 * Smooth Gyroscopic / Tilt Steering controller for mobile phones (iOS Safari + Android Chrome).
 *  - Handles iOS 13+ `DeviceOrientationEvent.requestPermission()` inside user tap gesture.
 *  - Adapts automatically to portrait (0°/180°) and landscape (90°/-90°) screen orientations.
 *  - Auto-calibrates neutral zero angle on enable, applies deadzone + gentle response curve + smoothing.
 */
export class GyroSteerController {
  private enabled = false;
  private supported = false;
  private zeroOffsetDeg: number | null = null;
  private smoothedSteer = 0;

  constructor() {
    this.supported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  }

  isSupported(): boolean {
    return this.supported;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  readSteer(): number {
    return this.enabled ? this.smoothedSteer : 0;
  }

  recalibrate(): void {
    this.zeroOffsetDeg = null;
    this.smoothedSteer = 0;
  }

  disable(): void {
    if (!this.enabled) return;
    this.enabled = false;
    this.smoothedSteer = 0;
    this.zeroOffsetDeg = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.handleOrientation);
    }
  }

  /**
   * Must be called directly from a user tap/click handler so iOS Safari can show
   * the Motion & Orientation permission dialog.
   */
  async toggle(): Promise<GyroToggleResult> {
    if (!this.supported) return 'unsupported';
    if (this.enabled) {
      this.disable();
      return 'disabled';
    }

    try {
      const doe = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission | undefined;
      if (doe && typeof doe.requestPermission === 'function') {
        const res = await doe.requestPermission();
        if (res !== 'granted') {
          return 'denied';
        }
      }
    } catch {
      return 'denied';
    }

    this.enabled = true;
    this.zeroOffsetDeg = null;
    this.smoothedSteer = 0;
    window.addEventListener('deviceorientation', this.handleOrientation);
    return 'enabled';
  }

  private getScreenAngle(): number {
    if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
      return screen.orientation.angle;
    }
    const legacy = (window as unknown as { orientation?: number }).orientation;
    return typeof legacy === 'number' ? legacy : 0;
  }

  private handleOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.enabled) return;
    const gamma = e.gamma;
    const beta = e.beta;
    if (gamma === null && beta === null) return;

    const angle = ((this.getScreenAngle() % 360) + 360) % 360;
    let rawDeg = 0;
    if (angle === 90) {
      // Landscape-primary (home button / USB on right): tilting top-left/right maps to beta
      rawDeg = beta ?? 0;
    } else if (angle === 270) {
      // Landscape-secondary
      rawDeg = -(beta ?? 0);
    } else if (angle === 180) {
      // Upside-down portrait
      rawDeg = -(gamma ?? 0);
    } else {
      // Standard portrait upright: gamma negative = tilt left, positive = tilt right
      rawDeg = gamma ?? 0;
    }

    // Auto-calibrate resting hold angle on first sensor sample (clamped ±16° so extreme holds don't skew center)
    if (this.zeroOffsetDeg === null) {
      this.zeroOffsetDeg = Math.max(-16, Math.min(16, rawDeg));
    }

    const relDeg = rawDeg - this.zeroOffsetDeg;
    const deadzoneDeg = 3.5;
    const maxTiltDeg = 23.5;

    let targetSteer = 0;
    if (Math.abs(relDeg) > deadzoneDeg) {
      const sign = Math.sign(relDeg);
      const norm = Math.min(1, (Math.abs(relDeg) - deadzoneDeg) / (maxTiltDeg - deadzoneDeg));
      // Gentle progressive curve for rock-steady straight driving + responsive cornering
      targetSteer = sign * Math.pow(norm, 1.18);
    }

    this.smoothedSteer += (targetSteer - this.smoothedSteer) * 0.28;
    if (Math.abs(this.smoothedSteer) < 0.01) this.smoothedSteer = 0;
  };

  dispose(): void {
    this.disable();
  }
}
