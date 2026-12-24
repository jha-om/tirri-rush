import { GyroSteerController, type GyroToggleResult } from './gyro';
import type { InputState } from './types';

export interface InputCallbacks {
  onFirstGesture: () => void;
  onRestart: () => void;
  onStartRace: () => void;
  onFireScooter: () => void;
  onHonk: () => void;
  onToggleMute: () => void;
  onDvdPrev: () => void;
  onDvdNext: () => void;
  onDvdTogglePlay: () => void;
}

export type TouchHoldControl = 'steerLeft' | 'steerRight' | 'brake' | 'drift' | 'boost';

export class InputController {
  private readonly keys = new Set<string>();
  private readonly touch: Record<TouchHoldControl, boolean> = {
    steerLeft: false,
    steerRight: false,
    brake: false,
    drift: false,
    boost: false,
  };
  private readonly gyro = new GyroSteerController();
  private autoThrottle: boolean;
  private readonly callbacks: InputCallbacks;
  private readonly canvasEl: HTMLElement;

  constructor(canvasEl: HTMLElement, callbacks: InputCallbacks, isTouchDevice: boolean) {
    this.canvasEl = canvasEl;
    this.callbacks = callbacks;
    this.autoThrottle = isTouchDevice;

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    canvasEl.addEventListener('pointerdown', this.handleCanvasPointerDown);
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstGesture();
    if (e.button === 0 && e.pointerType === 'mouse') {
      this.callbacks.onFireScooter();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstGesture();
    const code = e.code;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyR') {
        this.callbacks.onRestart();
        return;
      }
      if (code === 'Space' || code === 'Enter') {
        this.callbacks.onStartRace();
      }
      if (code === 'KeyE' || code === 'KeyF') {
        this.callbacks.onFireScooter();
      }
      if (code === 'KeyH') {
        this.callbacks.onHonk();
      }
      if (code === 'KeyM') {
        this.callbacks.onToggleMute();
      }
      if (code === 'BracketLeft' || code === 'KeyQ') {
        this.callbacks.onDvdPrev();
      }
      if (code === 'BracketRight' || code === 'KeyN') {
        this.callbacks.onDvdNext();
      }
      if (code === 'KeyP') {
        this.callbacks.onDvdTogglePlay();
      }
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.clearTouch();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.clearTouch();
    }
  };

  clearTouch(): void {
    this.touch.brake = false;
    this.touch.steerLeft = false;
    this.touch.steerRight = false;
    this.touch.drift = false;
    this.touch.boost = false;
  }

  /** Atomically updates all held multi-touch controls from active TouchList fingers. */
  setMultiTouchState(next: Record<TouchHoldControl, boolean>): void {
    this.callbacks.onFirstGesture();
    this.touch.steerLeft = next.steerLeft;
    this.touch.steerRight = next.steerRight;
    this.touch.brake = next.brake;
    this.touch.drift = next.drift;
    this.touch.boost = next.boost;
  }

  setTouchControl(control: TouchHoldControl, pressed: boolean): void {
    this.callbacks.onFirstGesture();
    this.touch[control] = pressed;
  }

  setAutoThrottle(enabled: boolean): void {
    this.autoThrottle = enabled;
  }

  getAutoThrottle(): boolean {
    return this.autoThrottle;
  }

  isGyroSupported(): boolean {
    return this.gyro.isSupported();
  }

  isGyroEnabled(): boolean {
    return this.gyro.isEnabled();
  }

  recalibrateGyro(): void {
    this.gyro.recalibrate();
  }

  async toggleGyro(): Promise<GyroToggleResult> {
    this.callbacks.onFirstGesture();
    return this.gyro.toggle();
  }

  read(): InputState {
    const throttleKey = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const brakeKey = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const anyBrake = brakeKey || this.touch.brake;
    const steerLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.steerLeft;
    const steerRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.steerRight;
    const analogSteer = steerLeft || steerRight ? 0 : this.gyro.readSteer();

    return {
      throttle: (throttleKey || this.autoThrottle) && !anyBrake,
      brake: anyBrake,
      steerLeft,
      steerRight,
      drift: this.keys.has('Space') || this.touch.drift,
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.boost,
      autoThrottle: this.autoThrottle,
      analogSteer,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.canvasEl.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.gyro.dispose();
  }
}
