interface TutorialModalProps {
  isTouchDevice: boolean;
  onClose: () => void;
  onStartRace: () => void;
}

export function TutorialModal({ isTouchDevice, onClose, onStartRace }: TutorialModalProps) {
  return (
    <div className="tutorial-backdrop" role="dialog" aria-modal="true" aria-label="How to play Tirri Rush">
      <div className="tutorial-card">
        <div className="tutorial-header">
          <div>
            <span className="tut-badge">DELHI DRIVER PERMIT</span>
            <h2 className="tut-title">HOW TO PLAY TIRRI RUSH</h2>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close guide">
            ✕
          </button>
        </div>

        <div className="tut-grid">
          <div className="tut-item">
            <div className="tut-item-head">
              <span className="tut-num">01</span>
              <h3>DRIVE, STOP &amp; REVERSE</h3>
            </div>
            <p>
              {isTouchDevice ? (
                <>
                  Auto-gas is ON. Steer with <kbd>◀</kbd> <kbd>▶</kbd> (left thumb) or enable{' '}
                  <kbd className="k-gold">TILT: ON</kbd> to steer by tilting your phone! Hold{' '}
                  <kbd className="k-dark">STOP / REV</kbd> (right thumb) + <kbd>◀</kbd> <kbd>▶</kbd> together to{' '}
                  <strong>stop</strong> or <strong>steer in reverse</strong>.
                </>
              ) : (
                <>
                  Drive with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or Arrows. Hold{' '}
                  <kbd>S</kbd> to come to a <strong>full stop</strong>, or keep holding to <strong>reverse</strong>.
                  (On phones, use the <kbd className="k-dark">STOP / REV</kbd> button bottom-left.)
                </>
              )}
            </p>
          </div>

          <div className="tut-item">
            <div className="tut-item-head">
              <span className="tut-num">02</span>
              <h3>2-WHEEL LEAN &amp; BOOST</h3>
            </div>
            <p>
              Hold <kbd>SPACE</kbd> (or <kbd className="k-gold">2-WHL</kbd> on touch devices) while steering to tip onto{' '}
              <strong>two wheels</strong> &amp; charge Boost. Hold <kbd>SHIFT</kbd> / <kbd className="k-red">BOOST</kbd>{' '}
              to surge to 85 km/h! Don&apos;t over-tilt past the red bar.
            </p>
          </div>

          <div className="tut-item tut-highlight">
            <div className="tut-item-head">
              <span className="tut-num">03</span>
              <h3>SAWAARI RULE (WIN / LOSE!)</h3>
            </div>
            <p>
              Drive over <strong>green-ring</strong> waving passengers (max <strong>4/4</strong>). When they shout{' '}
              <em>&ldquo;भैया रोक के चलना!&rdquo;</em>, come to a <strong>FULL STOP</strong> inside their Metro or Street
              stop bay for <strong>₹ fare &amp; -1.5s</strong>. Crossing the finish with anyone still onboard ={' '}
              <strong className="tut-danger">YOU LOST!</strong>
            </p>
          </div>

          <div className="tut-item">
            <div className="tut-item-head">
              <span className="tut-num">04</span>
              <h3>SCOOTER BOMBS, HORN &amp; PICKUPS</h3>
            </div>
            <p>
              Collect parked scooters &amp; press <kbd>E</kbd> / Click / <kbd className="k-orange">BOOM</kbd> to blast
              buses &amp; SUVs (+25% Boost). Press <kbd>H</kbd> / <kbd className="k-green">HORN</kbd> to clear{' '}
              <strong>Sacred Cows</strong> (+2.0s fine if hit!). Grab <strong>Chai</strong> (+Boost),{' '}
              <strong>Copper Wire</strong> (Overdrive) &amp; <strong>Bullbar</strong> (Shield).
            </p>
          </div>

          <div className="tut-item tut-wide">
            <div className="tut-item-head">
              <span className="tut-num">05</span>
              <h3>6283-IC DVD MUSIC DECK &amp; SHORTCUTS</h3>
            </div>
            <p>
              Press <kbd>Q</kbd> / <kbd>N</kbd> / <kbd>P</kbd> (or tap the bottom-left deck) to switch songs, or click{' '}
              <kbd className="k-gold">+MP3</kbd> to play your own tracks. Look left in Sector 1 for the tight{' '}
              <strong>Gali Shortcut</strong>, and press <kbd>R</kbd> anytime for an instant restart.
            </p>
          </div>
        </div>

        <div className="tut-footer">
          <button type="button" className="paper-btn tut-skip-btn" onClick={onClose}>
            BACK TO TITLE
          </button>
          <button type="button" className="race-btn tut-go-btn" onClick={onStartRace}>
            GOT IT — START RACE {!isTouchDevice && <span className="key-cap">SPACE</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
