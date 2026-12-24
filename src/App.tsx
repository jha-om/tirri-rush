import { useEffect, useMemo, useRef, useState } from 'react';
import { SECTORS, type SkinId } from './game/constants';
import { TirriGameEngine } from './game/engine';
import type { TouchHoldControl } from './game/input';
import type { HudSnapshot } from './game/types';
import { formatTimeMs, Hud } from './ui/Hud';
import { NimbuMirchi } from './ui/NimbuMirchi';

const INITIAL_SNAPSHOT: HudSnapshot = {
  phase: 'title',
  speedKmh: 0,
  isReversing: false,
  topSpeedKmh: 0,
  boostCharge: 0.45,
  isBoosting: false,
  overdriveTimer: 0,
  hasBullbar: false,
  scootersAmmo: 1,
  scooterKills: 0,
  scooterTargetAhead: false,
  hornCooldownRatio: 0,
  racePosition: 4,
  totalRacers: 4,
  passengersOnboard: 0,
  passengersDelivered: 0,
  fareEarnedInr: 0,
  passengerTickets: [],
  twoWheelActive: false,
  balanceRisk: 0,
  isScraping: false,
  isWipedOut: false,
  airborne: false,
  sectorIndex: 0,
  sectorName: SECTORS[0].name,
  progress: 0,
  potholesHit: 0,
  puddlesHit: 0,
  cowPenalties: 0,
  closeCalls: 0,
  airtimeTotal: 0,
  penaltyMs: 0,
  finalTimeMs: null,
  bestTimeMs: null,
  skinId: 'badmash-blue',
  autoThrottle: false,
  gyroEnabled: false,
  gyroSupported: false,
  muted: false,
  audioActive: false,
  graphicsQuality: 'high',
  mudStampId: 0,
  callout: null,
  sectorDelta: null,
  activeShout: null,
  lastRunSummary: null,
  localHistory: [],
  dvd: {
    attached: true,
    playing: false,
    trackIndex: 0,
    trackCount: 10,
    trackTitle: 'TRACK 01 (public/songs/track1.mp3)',
    sourceKind: 'placeholder-beat',
    volume: 0.85,
    beatPulse: 0,
  },
};

function detectDeviceProfile(): { isTouchDevice: boolean; isMobilePhone: boolean } {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isTouchDevice: false, isMobilePhone: false };
  }
  const ua = navigator.userAgent || '';
  const isWindows = /Windows/i.test(ua);
  const isIPad = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isIPad;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  // Windows PCs (even touchscreen laptops) strictly stay on desktop 55 km/h profile!
  const isMobilePhone = !isWindows && (isMobileUa || (hasTouch && coarsePointer));
  const isTouchDevice = isMobilePhone || (hasTouch && coarsePointer);
  return { isTouchDevice, isMobilePhone };
}

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<TirriGameEngine | null>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const nimbuRef = useRef<HTMLDivElement>(null);
  const speedLinesRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);

  const [snapshot, setSnapshot] = useState<HudSnapshot>(INITIAL_SNAPSHOT);
  const [webglError, setWebglError] = useState<string | null>(null);

  const { isTouchDevice, isMobilePhone } = useMemo(() => detectDeviceProfile(), []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let engine: TirriGameEngine | null = null;
    try {
      engine = new TirriGameEngine(
        container,
        {
          onHudSnapshot: (next) => setSnapshot(next),
          onFastFrame: ({ elapsedMs, nimbuAngleRad, nimbuBouncePx, speedLinesAlpha, flashAlpha }) => {
            if (timerRef.current) {
              timerRef.current.textContent = formatTimeMs(elapsedMs);
            }
            if (nimbuRef.current) {
              nimbuRef.current.style.transform = `translateY(${nimbuBouncePx.toFixed(1)}px) rotate(${nimbuAngleRad.toFixed(3)}rad)`;
            }
            if (speedLinesRef.current) {
              speedLinesRef.current.style.opacity = speedLinesAlpha.toFixed(2);
            }
            if (flashRef.current) {
              flashRef.current.style.opacity = flashAlpha.toFixed(2);
            }
          },
        },
        isTouchDevice,
        isMobilePhone
      );
      engineRef.current = engine;
      setWebglError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize WebGL2 renderer.';
      setWebglError(msg);
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, [isTouchDevice, isMobilePhone]);

  return (
    <main className="viewport-shell">
      <div className="canvas-mount" ref={mountRef} />
      {webglError && (
        <div className="finish-overlay">
          <div className="finish-receipt">
            <div className="receipt-header">
              <span>TIRRI RUSH</span>
              <span className="receipt-stamp">WEBGL REQUIRED</span>
            </div>
            <p className="action-sub" style={{ marginTop: 12 }}>
              Hardware-accelerated WebGL2 could not start in this browser ({webglError}). Enable graphics acceleration or try Chrome/Firefox/Safari.
            </p>
          </div>
        </div>
      )}
      <NimbuMirchi ref={nimbuRef} />
      <Hud
        snapshot={snapshot}
        timerRef={timerRef}
        speedLinesRef={speedLinesRef}
        flashRef={flashRef}
        isTouchDevice={isTouchDevice}
        onStartRace={() => engineRef.current?.startRace()}
        onRestart={() => engineRef.current?.restartRun()}
        onSelectSkin={(id: SkinId) => engineRef.current?.selectSkin(id)}
        onToggleAutoThrottle={() => engineRef.current?.setAutoThrottle(!snapshot.autoThrottle)}
        onToggleGyro={() => {
          void engineRef.current?.toggleGyro();
        }}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onCycleGraphicsQuality={() => engineRef.current?.cycleGraphicsQuality()}
        onFireScooter={() => engineRef.current?.fireScooter()}
        onHonk={() => engineRef.current?.honkHorn()}
        onToggleDvdAttached={() => engineRef.current?.toggleDvdAttached()}
        onDvdPrev={() => engineRef.current?.dvdPrevTrack()}
        onDvdTogglePlay={() => engineRef.current?.dvdTogglePlay()}
        onDvdNext={() => engineRef.current?.dvdNextTrack()}
        onDvdCycleVolume={() => engineRef.current?.dvdCycleVolume()}
        onDvdAddLocalFiles={(files) => engineRef.current?.dvdAddLocalFiles(files)}
        onTouchControl={(control: TouchHoldControl, pressed: boolean) =>
          engineRef.current?.setTouchControl(control, pressed)
        }
        onMultiTouchState={(next: Record<TouchHoldControl, boolean>) =>
          engineRef.current?.setMultiTouchState(next)
        }
      />
    </main>
  );
}
