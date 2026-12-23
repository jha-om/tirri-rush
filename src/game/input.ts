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

export class InputController {
  private readonly keys = new Set<string>();
  private readonly touch: Partial<Record<keyof InputState, boolean>> = {};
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
    canvasEl.addEventListener('pointerdown', this.handleCanvasPointerDown);
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstGesture();
    // Left click directly on the 3D canvas launches an Exploding Scooter while racing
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
      // Delhi Tirri DVD Deck keyboard shortcuts: [ / Q (Prev), ] / N (Next), P (Play/Pause)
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
  };

  setTouchControl(control: keyof InputState, pressed: boolean): void {
    this.callbacks.onFirstGesture();
    this.touch[control] = pressed;
  }

  setAutoThrottle(enabled: boolean): void {
    this.autoThrottle = enabled;
  }

  getAutoThrottle(): boolean {
    return this.autoThrottle;
  }

  read(): InputState {
    const throttleKey = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const brakeKey = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    return {
      throttle: throttleKey || Boolean(this.touch.throttle) || (this.autoThrottle && !brakeKey),
      brake: brakeKey || Boolean(this.touch.brake),
      steerLeft: this.keys.has('KeyA') || this.keys.has('ArrowLeft') || Boolean(this.touch.steerLeft),
      steerRight: this.keys.has('KeyD') || this.keys.has('ArrowRight') || Boolean(this.touch.steerRight),
      drift: this.keys.has('Space') || Boolean(this.touch.drift),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.touch.boost),
      autoThrottle: this.autoThrottle,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvasEl.removeEventListener('pointerdown', this.handleCanvasPointerDown);
  }
}
