import { useEffect, useRef, useState, type RefObject } from 'react';
import { PHYSICS, TIRRI_SKINS, type SkinId } from '../game/constants';
import type { TouchHoldControl } from '../game/input';
import type { HudSnapshot } from '../game/types';
import { DvdDeck } from './DvdDeck';
import { EChallanModal } from './EChallanModal';
import { ShoutBubble } from './ShoutBubble';
import { TutorialModal } from './TutorialModal';

interface HudProps {
  snapshot: HudSnapshot;
  timerRef: RefObject<HTMLSpanElement>;
  speedLinesRef: RefObject<HTMLDivElement>;
  flashRef: RefObject<HTMLDivElement>;
  isTouchDevice: boolean;
  onStartRace: () => void;
  onRestart: () => void;
  onSelectSkin: (skinId: SkinId) => void;
  onToggleAutoThrottle: () => void;
  onToggleGyro: () => void;
  onToggleMute: () => void;
  onCycleGraphicsQuality: () => void;
  onFireScooter: () => void;
  onHonk: () => void;
  onToggleDvdAttached: () => void;
  onDvdPrev: () => void;
  onDvdTogglePlay: () => void;
  onDvdNext: () => void;
  onDvdCycleVolume: () => void;
  onDvdAddLocalFiles: (files: FileList) => void;
  onTouchControl: (control: TouchHoldControl, pressed: boolean) => void;
  onMultiTouchState: (next: Record<TouchHoldControl, boolean>) => void;
}

const EMPTY_TOUCH: Record<TouchHoldControl, boolean> = {
  steerLeft: false,
  steerRight: false,
  brake: false,
  drift: false,
  boost: false,
};

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function ScooterSvg({ filled }: { filled: boolean }) {
  return (
    <svg width="26" height="20" viewBox="0 0 28 22" fill="none" aria-hidden="true">
      <circle cx="7" cy="17" r="3.5" fill={filled ? '#1d1916' : '#c8bca7'} />
      <circle cx="21" cy="17" r="3.5" fill={filled ? '#1d1916' : '#c8bca7'} />
      <path
        d="M5 15 L10 10 L17 10 L19 5 L23 5 L21 15 Z"
        fill={filled ? '#ff8c1a' : 'transparent'}
        stroke="#1d1916"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {filled && <circle cx="23" cy="3.5" r="2.2" fill="#d63031" />}
    </svg>
  );
}

export function Hud({
  snapshot,
  timerRef,
  speedLinesRef,
  flashRef,
  isTouchDevice,
  onStartRace,
  onRestart,
  onSelectSkin,
  onToggleAutoThrottle,
  onToggleGyro,
  onToggleMute,
  onCycleGraphicsQuality,
  onFireScooter,
  onHonk,
  onToggleDvdAttached,
  onDvdPrev,
  onDvdTogglePlay,
  onDvdNext,
  onDvdCycleVolume,
  onDvdAddLocalFiles,
  onTouchControl,
  onMultiTouchState,
}: HudProps) {
  const [mudVisible, setMudVisible] = useState(false);
  const [openPanel, setOpenPanel] = useState<'none' | 'leaderboard' | 'tutorial'>('tutorial');
  const [showLiveCoach, setShowLiveCoach] = useState<boolean>(true);
  const [pressedPads, setPressedPads] = useState<Record<TouchHoldControl, boolean>>(EMPTY_TOUCH);

  const touchControlsRef = useRef<HTMLDivElement>(null);
  const latestCallbacks = useRef({ onMultiTouchState, onHonk, onFireScooter });
  latestCallbacks.current = { onMultiTouchState, onHonk, onFireScooter };

  const dismissTutorial = () => {
    setOpenPanel('none');
  };

  useEffect(() => {
    if (snapshot.mudStampId === 0) return;
    setMudVisible(true);
    const id = window.setTimeout(() => setMudVisible(false), 1250);
    return () => window.clearTimeout(id);
  }, [snapshot.mudStampId]);

  useEffect(() => {
    if (snapshot.phase !== 'title') {
      setOpenPanel('none');
    }
    if (snapshot.phase !== 'racing') {
      setPressedPads(EMPTY_TOUCH);
      latestCallbacks.current.onMultiTouchState(EMPTY_TOUCH);
    }
  }, [snapshot.phase]);

  /**
   * True Multi-Touch Controller (2, 3, or 4 Simultaneous Fingers on iOS Safari & Android Chrome):
   *  - Evaluates EVERY active finger in `e.touches` against pad bounding rects (+8px forgiving hit zone)
   *    so holding STOP/REV + ◀/▶ (or 2-WHL + ◀/▶, or BOOST + ◀/▶ + HORN) works flawlessly simultaneously.
   *  - Blocks iOS pinch-zoom `gesturestart`/`gesturechange` while racing so a 2nd finger NEVER cancels finger #1!
   */
  useEffect(() => {
    if (!isTouchDevice || snapshot.phase !== 'racing') return;
    const container = touchControlsRef.current;
    if (!container) return;

    const hitPad = (x: number, y: number): HTMLElement | null => {
      const pads = container.querySelectorAll<HTMLElement>('[data-touch-hold],[data-touch-tap]');
      const padMargin = 8;
      for (let i = 0; i < pads.length; i++) {
        const el = pads[i];
        const r = el.getBoundingClientRect();
        if (
          x >= r.left - padMargin &&
          x <= r.right + padMargin &&
          y >= r.top - padMargin &&
          y <= r.bottom + padMargin
        ) {
          return el;
        }
      }
      return null;
    };

    const syncActiveTouches = (touches: TouchList) => {
      const next: Record<TouchHoldControl, boolean> = {
        steerLeft: false,
        steerRight: false,
        brake: false,
        drift: false,
        boost: false,
      };
      for (let i = 0; i < touches.length; i++) {
        const t = touches[i];
        const el = hitPad(t.clientX, t.clientY);
        const holdKey = el?.dataset.touchHold as TouchHoldControl | undefined;
        if (holdKey && holdKey in next) {
          next[holdKey] = true;
        }
      }
      latestCallbacks.current.onMultiTouchState(next);
      setPressedPads((prev) =>
        prev.steerLeft === next.steerLeft &&
        prev.steerRight === next.steerRight &&
        prev.brake === next.brake &&
        prev.drift === next.drift &&
        prev.boost === next.boost
          ? prev
          : next
      );
    };

    const handleTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      // Trigger one-shot tap actions (HORN / BOOM) for each newly placed finger!
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        const el = hitPad(t.clientX, t.clientY);
        const tapAction = el?.dataset.touchTap;
        if (tapAction === 'horn') latestCallbacks.current.onHonk();
        else if (tapAction === 'scooter') latestCallbacks.current.onFireScooter();
      }
      syncActiveTouches(e.touches);
    };

    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      syncActiveTouches(e.touches);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      syncActiveTouches(e.touches);
    };

    const blockGesture = (e: Event) => {
      e.preventDefault();
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: false });
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd, { passive: false });
    container.addEventListener('touchcancel', handleTouchEnd, { passive: false });
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    document.addEventListener('gesturechange', blockGesture, { passive: false });

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
    };
  }, [isTouchDevice, snapshot.phase]);

  // Progressive non-blocking first-run live coach hint along the open starting runway (s = 0..215m)
  const liveCoachText = (() => {
    if (!showLiveCoach || snapshot.phase !== 'racing') return null;
    const approxS = snapshot.progress * PHYSICS.TRACK_LENGTH;
    if (approxS < 62) {
      return isTouchDevice
        ? 'TIP 1/3: Steer with ◀ ▶ (or tap TILT top-right for Gyro!) to pick up waving passengers!'
        : 'TIP 1/3: Drive with WASD / Arrows — pick up the green-ring passenger ahead!';
    }
    if (approxS < 132) {
      return isTouchDevice
        ? 'TIP 2/3: Hold 2-WHL + steer to lean & charge Boost — 2 fingers work together!'
        : 'TIP 2/3: Hold SPACE + A/D to lean onto 2 wheels & charge Boost (SHIFT)!';
    }
    if (approxS < 215) {
      return isTouchDevice
        ? 'TIP 3/3: Hold STOP/REV (right thumb) + ◀ ▶ (left thumb) to brake or steer in reverse!'
        : 'TIP 3/3: Check tickets top-left — hold S to come to a FULL STOP at their stop bay!';
    }
    return null;
  })();

  const boostPct = Math.round(snapshot.boostCharge * 100);
  const balancePct = Math.round(snapshot.balanceRisk * 100);
  const arcCircumference = 2 * Math.PI * 44;
  const arcOffset = arcCircumference * (1 - snapshot.boostCharge * 0.72);
  const hornReady = snapshot.hornCooldownRatio <= 0.01;

  // Mouse fallback for DevTools touch-emulator testing on desktop
  const bindMouseFallback = (control: TouchHoldControl) => ({
    onMouseDown: () => {
      onTouchControl(control, true);
      setPressedPads((p) => ({ ...p, [control]: true }));
    },
    onMouseUp: () => {
      onTouchControl(control, false);
      setPressedPads((p) => ({ ...p, [control]: false }));
    },
    onMouseLeave: () => {
      onTouchControl(control, false);
      setPressedPads((p) => ({ ...p, [control]: false }));
    },
  });

  return (
    <div className="hud-root">
      <div className="speed-lines" ref={speedLinesRef} aria-hidden="true" />
      <div className="impact-flash" ref={flashRef} aria-hidden="true" />

      <div className={`mud-splatter ${mudVisible ? 'is-visible' : ''}`} aria-hidden="true">
        <span className="mud-drop d1" />
        <span className="mud-drop d2" />
        <span className="mud-drop d3" />
      </div>

      {/* 3D-PROJECTED DELHI HINDI SHOUT / PASSENGER BUBBLE */}
      {snapshot.phase === 'racing' && <ShoutBubble shout={snapshot.activeShout} />}

      {/* FRAMELESS TITLE SCREEN OVER LIVE 3D CHAI TAPRI & TIRRI */}
      {snapshot.phase === 'title' && (
        <div className="title-overlay">
          <div className="title-top-actions">
            <button
              type="button"
              className={`icon-stamp ${openPanel === 'leaderboard' ? 'restart-stamp' : ''}`}
              onClick={() => setOpenPanel(openPanel === 'leaderboard' ? 'none' : 'leaderboard')}
            >
              BEST TIMES
            </button>
            <button
              type="button"
              className={`icon-stamp ${openPanel === 'tutorial' ? 'restart-stamp' : ''}`}
              onClick={() => setOpenPanel(openPanel === 'tutorial' ? 'none' : 'tutorial')}
            >
              HOW TO PLAY
            </button>
            {isTouchDevice && snapshot.gyroSupported && (
              <button
                type="button"
                className={`icon-stamp ${snapshot.gyroEnabled ? 'restart-stamp' : ''}`}
                onClick={onToggleGyro}
                title="Tilt your phone left/right to steer"
              >
                TILT: {snapshot.gyroEnabled ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              className="icon-stamp"
              onClick={onCycleGraphicsQuality}
              title="Switch AAA Graphics Preset (HIGH / ULTRA / FAST)"
            >
              GFX: {snapshot.graphicsQuality.toUpperCase()}
            </button>
            <button type="button" className="icon-stamp" onClick={onToggleMute}>
              SFX: {snapshot.muted ? 'OFF' : 'ON'}
            </button>
          </div>

          <div className="tin-plate">
            <h1 className="game-title">TIRRI RUSH</h1>
            <p className="game-tagline">HORN OK PLEASE. BRAKES OPTIONAL.</p>
          </div>

          {openPanel === 'leaderboard' && (
            <div className="sheet-drawer">
              <div className="sheet-header">
                <span>LOCAL PB BOARD</span>
                <button type="button" className="sheet-close" onClick={() => setOpenPanel('none')}>
                  ✕
                </button>
              </div>
              <p className="sheet-notice">
                Your fastest Delhi runs saved in this browser.
              </p>
              {snapshot.localHistory.length === 0 ? (
                <div className="empty-board">
                  No runs recorded yet. Hit <strong>RACE</strong> to set the first Delhi time!
                </div>
              ) : (
                <div className="board-rows">
                  {snapshot.localHistory.map((run, idx) => (
                    <div key={run.id} className="board-row">
                      <span className="b-rank">#{idx + 1}</span>
                      <span className="b-time">{formatTimeMs(run.timeMs)}</span>
                      <span className="b-meta">
                        ₹{run.fareEarnedInr} • {run.passengersDelivered} sawaari • {run.scootersDestroyed}💥
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {openPanel === 'tutorial' && (
            <TutorialModal
              isTouchDevice={isTouchDevice}
              onClose={dismissTutorial}
              onStartRace={() => {
                dismissTutorial();
                onStartRace();
              }}
            />
          )}

          <div className="title-bottom-dock">
            <div className="customization-row">
              <div className="skin-picker" role="radiogroup" aria-label="Tirri Paint">
                {TIRRI_SKINS.map((skin) => {
                  const active = snapshot.skinId === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      className={`skin-swatch ${active ? 'active' : ''}`}
                      onClick={() => onSelectSkin(skin.id)}
                      title={skin.name}
                    >
                      <span
                        className="swatch-chip"
                        style={{
                          background: `linear-gradient(135deg, ${skin.bodyHex} 55%, ${skin.tarpHex} 55%)`,
                        }}
                      />
                      <span className="swatch-label">{skin.name.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`dvd-attach-btn ${snapshot.dvd.attached ? 'is-on' : ''}`}
                onClick={onToggleDvdAttached}
                title="Attach/Detach 6283-IC DVD Deck & Twin Speakers on Tirri"
              >
                <span className="dvd-led-dot" />
                DVD DECK: {snapshot.dvd.attached ? 'ATTACHED' : 'OFF'}
              </button>
            </div>

            <button type="button" className="race-btn" onClick={onStartRace}>
              {isTouchDevice ? 'TAP TO RACE' : 'RACE'} {!isTouchDevice && <span className="key-cap">SPACE</span>}
            </button>
          </div>
        </div>
      )}

      {/* IN-GAME DIEGETIC HUD */}
      {snapshot.phase !== 'title' && (
        <>
          <div className="hud-top-left">
            <div className="timer-plate">
              <span className="timer-value" ref={timerRef}>
                00:00.00
              </span>
              {snapshot.sectorDelta && (
                <span
                  key={snapshot.sectorDelta.id}
                  className={`sector-delta ${snapshot.sectorDelta.deltaMs <= 0 ? 'ahead' : 'behind'}`}
                >
                  {snapshot.sectorDelta.deltaMs <= 0 ? '' : '+'}
                  {(snapshot.sectorDelta.deltaMs / 1000).toFixed(2)}s
                </span>
              )}
              {snapshot.penaltyMs !== 0 && (
                <span className={`penalty-tag ${snapshot.penaltyMs < 0 ? 'is-bonus' : ''}`}>
                  {snapshot.penaltyMs > 0 ? '+' : ''}
                  {(snapshot.penaltyMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            <div className="sector-strip">
              <span className="sector-num">S{snapshot.sectorIndex + 1}/4</span>
              <span className="sector-name">{snapshot.sectorName}</span>
            </div>
            <div className="progress-rail">
              <div className="progress-fill" style={{ width: `${Math.round(snapshot.progress * 100)}%` }} />
            </div>

            <div className="buff-strip">
              <span
                className="buff-badge sawaari-pill"
                title="Pick up waving passengers & come to a full stop at their Metro or Street bay!"
              >
                SAWAARI {snapshot.passengersOnboard}/4 • ₹{snapshot.fareEarnedInr}
              </span>
              {snapshot.bestTimeMs !== null && (
                <span className="buff-badge pb-pill">PB {formatTimeMs(snapshot.bestTimeMs)}</span>
              )}
              {snapshot.hasBullbar && <span className="buff-badge bullbar">BULLBAR SHIELD</span>}
              {snapshot.overdriveTimer > 0 && (
                <span className="buff-badge overdrive">
                  OVERDRIVE {snapshot.overdriveTimer.toFixed(1)}s
                </span>
              )}
            </div>

            {snapshot.passengerTickets.length > 0 && (
              <div className="ticket-strip">
                {snapshot.passengerTickets.map((tk) => (
                  <span
                    key={tk.id}
                    className={`ticket-chip ${tk.missedStop ? 'is-missed' : tk.inDropZone ? 'is-stop-now' : tk.nearStop ? 'is-near' : ''}`}
                    style={{ borderLeftColor: tk.destColorHex }}
                  >
                    <span className="ticket-dot" style={{ background: tk.shirtHex }} />
                    {tk.destShort}{' '}
                    {tk.missedStop
                      ? 'MISSED! REV [S]'
                      : tk.inDropZone
                        ? 'STOP [S]!'
                        : `${Math.max(0, tk.distMeters)}m`}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="hud-top-right">
            <div className="pos-badge" title="Race Position">
              <span className="pos-big">{snapshot.racePosition}</span>
              <span className="pos-small">/{snapshot.totalRacers}</span>
            </div>
            {isTouchDevice && snapshot.gyroSupported && (
              <button
                type="button"
                className={`icon-stamp ${snapshot.gyroEnabled ? 'restart-stamp' : ''}`}
                onClick={onToggleGyro}
                title="Toggle Gyroscope Tilt Steering"
              >
                TILT: {snapshot.gyroEnabled ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              className="icon-stamp hide-xs"
              onClick={onCycleGraphicsQuality}
              title="Switch AAA Graphics Preset (HIGH / ULTRA / FAST)"
            >
              GFX: {snapshot.graphicsQuality.toUpperCase()}
            </button>
            <button type="button" className="icon-stamp hide-xs" onClick={onToggleDvdAttached} title="Toggle Tirri DVD Deck">
              DVD: {snapshot.dvd.attached ? 'ON' : 'OFF'}
            </button>
            <button type="button" className="icon-stamp hide-xs" onClick={onToggleAutoThrottle}>
              AUTO: {snapshot.autoThrottle ? 'ON' : 'OFF'}
            </button>
            <button type="button" className="icon-stamp" onClick={onToggleMute} title="Mute Audio (M)">
              {snapshot.muted ? 'SFX: OFF' : snapshot.audioActive ? 'SFX: ON' : 'TAP SFX'}
            </button>
            <button type="button" className="icon-stamp restart-stamp" onClick={onRestart} title="Instant Restart (R)">
              [R]
            </button>
          </div>

          {snapshot.callout && (
            <div key={snapshot.callout.id} className={`street-callout tone-${snapshot.callout.tone}`}>
              {snapshot.callout.text}
            </div>
          )}

          {liveCoachText && !(snapshot.twoWheelActive || balancePct > 5) && (
            <div className="live-coach-pill">
              <span>{liveCoachText}</span>
              <button
                type="button"
                className="coach-dismiss"
                onClick={() => setShowLiveCoach(false)}
                aria-label="Dismiss tip"
              >
                ✕
              </button>
            </div>
          )}

          {(snapshot.twoWheelActive || balancePct > 5) && (
            <div className="balance-meter">
              <span className="balance-label">
                {balancePct > 72 ? 'TOO MUCH LEAN!' : '2-WHEEL CHARGE'}
              </span>
              <div className="balance-track">
                <div
                  className={`balance-fill ${balancePct > 72 ? 'danger' : ''}`}
                  style={{ width: `${Math.min(100, balancePct)}%` }}
                />
              </div>
            </div>
          )}

          <div className="bottom-left-stack">
            <DvdDeck
              dvd={snapshot.dvd}
              isTouchDevice={isTouchDevice}
              onPrev={onDvdPrev}
              onTogglePlay={onDvdTogglePlay}
              onNext={onDvdNext}
              onCycleVolume={onDvdCycleVolume}
              onAddLocalFiles={onDvdAddLocalFiles}
            />

            <div className="weapon-sticker">
              <button
                type="button"
                className={`scooter-slot ${snapshot.scootersAmmo > 0 ? 'ready' : ''} ${snapshot.scooterTargetAhead ? 'target-lock' : ''}`}
                onClick={onFireScooter}
                title="Launch Exploding Scooter (E / F / Click) to blast buses, SUVs & rivals out of your lane!"
              >
                <span className="slot-tag">
                  {snapshot.scooterTargetAhead ? 'BLAST TRAFFIC [E]!' : 'SCOOTER BOMB [E]'}
                </span>
                <div className="scooter-icons">
                  {Array.from({ length: PHYSICS.MAX_SCOOTERS }).map((_, idx) => (
                    <ScooterSvg key={idx} filled={idx < snapshot.scootersAmmo} />
                  ))}
                </div>
              </button>

              <button
                type="button"
                className={`horn-slot ready ${!hornReady ? 'is-honking' : ''}`}
                onClick={onHonk}
                title="Delhi Musical Horn (H — tap freely anytime!)"
              >
                <svg width="38" height="38" viewBox="0 0 38 38">
                  <circle cx="19" cy="19" r="16" fill="#f7f3ea" stroke="#1d1916" strokeWidth="2.5" />
                </svg>
                <span className="horn-label">H</span>
              </button>
            </div>
          </div>

          <div className="speedo-dock">
            <svg className="speedo-svg" viewBox="0 0 112 112" aria-hidden="true">
              <circle cx="56" cy="56" r="44" fill="#f7f3ea" stroke="#1d1916" strokeWidth="4" />
              <circle
                cx="56"
                cy="56"
                r="44"
                fill="none"
                stroke="#d8ccb6"
                strokeWidth="7"
                strokeDasharray={`${arcCircumference * 0.72} ${arcCircumference}`}
                transform="rotate(140 56 56)"
              />
              <circle
                cx="56"
                cy="56"
                r="44"
                fill="none"
                stroke={snapshot.overdriveTimer > 0 ? '#d63031' : snapshot.isBoosting ? '#e04f16' : '#ff8c1a'}
                strokeWidth="7"
                strokeDasharray={`${arcCircumference}`}
                strokeDashoffset={arcOffset}
                strokeLinecap="butt"
                transform="rotate(140 56 56)"
              />
            </svg>
            <div className="speedo-readout">
              <span className={`speedo-num ${snapshot.isReversing ? 'is-rev' : ''}`}>
                {snapshot.speedKmh}
              </span>
              <span className={`speedo-unit ${snapshot.isReversing ? 'is-rev' : ''}`}>
                {snapshot.isReversing ? 'REV KM/H' : 'KM/H'}
              </span>
              <span className="boost-readout">
                {snapshot.overdriveTimer > 0 ? 'JUGAAD MAX' : `BOOST ${boostPct}%`}
              </span>
            </div>
          </div>
        </>
      )}

      {snapshot.phase === 'finished' && snapshot.lastRunSummary && (
        <EChallanModal run={snapshot.lastRunSummary} onRestart={onRestart} />
      )}

      {/* ERGONOMIC MULTI-TOUCH THUMB CONTROLS: Left Thumb = ◀ ▶ Steer, Right Thumb = STOP/REV + BOOST + 2-WHL + BOOM + HORN */}
      {isTouchDevice && snapshot.phase === 'racing' && (
        <div className="touch-controls" ref={touchControlsRef}>
          <div className="touch-cluster left-steer-row">
            <button
              type="button"
              data-touch-hold="steerLeft"
              className={`touch-pad steer-pad ${pressedPads.steerLeft ? 'is-pressed' : ''}`}
              {...bindMouseFallback('steerLeft')}
            >
              ◀
            </button>
            <button
              type="button"
              data-touch-hold="steerRight"
              className={`touch-pad steer-pad ${pressedPads.steerRight ? 'is-pressed' : ''}`}
              {...bindMouseFallback('steerRight')}
            >
              ▶
            </button>
          </div>

          <div className="touch-cluster right-stack">
            <div className="right-top-row">
              <button
                type="button"
                data-touch-tap="horn"
                className="touch-pad mini-pad action-horn"
                onMouseDown={onHonk}
              >
                HORN
              </button>
              <button
                type="button"
                data-touch-tap="scooter"
                className="touch-pad mini-pad action-scooter"
                onMouseDown={onFireScooter}
              >
                BOOM {snapshot.scootersAmmo}
              </button>
              <button
                type="button"
                data-touch-hold="drift"
                className={`touch-pad mini-pad action-drift ${pressedPads.drift ? 'is-pressed' : ''}`}
                {...bindMouseFallback('drift')}
              >
                2-WHL
              </button>
            </div>
            <div className="right-bottom-row">
              <button
                type="button"
                data-touch-hold="brake"
                className={`touch-pad action-rev rev-pad ${pressedPads.brake ? 'is-pressed' : ''}`}
                {...bindMouseFallback('brake')}
              >
                STOP / REV
              </button>
              <button
                type="button"
                data-touch-hold="boost"
                className={`touch-pad action-boost boost-pad ${pressedPads.boost ? 'is-pressed' : ''}`}
                {...bindMouseFallback('boost')}
              >
                BOOST
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
