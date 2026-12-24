import type { TirriAudioEngine } from './audio';
import { DEFAULT_DVD_PLAYLIST, type DvdTrackEntry } from './dvdPlaylist';
import type { DvdHudState } from './types';

/** Tiny valid 44-byte silent WAV data URI used solely to unlock the persistent HTMLAudioElement on iOS Safari. */
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

/**
 * Bulletproof Delhi Tirri 6283-IC DVD / USB Music Deck (Desktop + Android + iPhone Safari!):
 *  - Reuses ONE persistent `HTMLAudioElement` (`playsInline`) unlocked synchronously inside the
 *    very first user tap so iPhone Safari never throws `NotAllowedError` after track switches or `onended`.
 *  - Calls `.play()` synchronously inside button/key handlers (no `await` breaking iOS user activation).
 *  - Pre-probes all 10 `public/songs/track1..10.mp3` slots at boot, skips empty slots, and auto-advances.
 */
export class TirriDvdPlayer {
  private readonly audioEngine: TirriAudioEngine;
  private readonly onStateChange?: () => void;
  private readonly playlist: DvdTrackEntry[] = DEFAULT_DVD_PLAYLIST.map((t) => ({ ...t }));
  private readonly urlAvailability = new Map<string, boolean>();
  private readonly createdObjectUrls: string[] = [];

  private readonly audioEl: HTMLAudioElement;
  private iosElementUnlocked = false;
  private probeDone = false;
  private playGen = 0;

  private attached = true;
  private playing = false;
  private trackIndex = 0;
  private volume = 0.85;
  private sourceKind: 'custom-file' | 'placeholder-beat' = 'placeholder-beat';

  private beatTimer = 0;
  private beatStep = 0;
  private beatPulse = 0;

  constructor(audioEngine: TirriAudioEngine, onStateChange?: () => void) {
    this.audioEngine = audioEngine;
    this.onStateChange = onStateChange;

    const el = new Audio();
    el.preload = 'auto';
    el.loop = false;
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    this.audioEl = el;

    void this.probeAllSlots();
  }

  /**
   * Call synchronously inside any tap/click handler so iPhone Safari grants persistent
   * playback permission to `this.audioEl` before racing or switching tracks.
   */
  unlockFromGesture(): void {
    this.audioEngine.unlock();
    if (this.iosElementUnlocked) return;
    this.iosElementUnlocked = true;
    try {
      if (!this.playing) {
        this.audioEl.src = SILENT_WAV_DATA_URI;
        this.audioEl.volume = 0;
        const p = this.audioEl.play();
        if (p) {
          p.then(() => {
            if (!this.playing) {
              this.audioEl.pause();
            }
          }).catch(() => {
            this.iosElementUnlocked = false;
          });
        }
      }
    } catch {
      this.iosElementUnlocked = false;
    }
  }

  private async probeSingleUrl(url: string): Promise<boolean> {
    const cached = this.urlAvailability.get(url);
    if (cached !== undefined) return cached;

    try {
      const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const ok = res.ok && !ct.includes('text/html');
      this.urlAvailability.set(url, ok);
      return ok;
    } catch {
      this.urlAvailability.set(url, false);
      return false;
    }
  }

  private async probeAllSlots(): Promise<void> {
    await Promise.all(
      this.playlist.map(async (track) => {
        if (track.isUserUploaded) {
          this.urlAvailability.set(track.url, true);
          return;
        }
        await this.probeSingleUrl(track.url);
      })
    );
    this.probeDone = true;

    const realIndices = this.getRealTrackIndices();
    if (realIndices.length > 0 && !realIndices.includes(this.trackIndex)) {
      this.trackIndex = realIndices[0];
      if (this.playing && this.attached && this.sourceKind === 'placeholder-beat') {
        this.startCurrentTrackSync();
      }
    }
    this.onStateChange?.();
  }

  private getRealTrackIndices(): number[] {
    const indices: number[] = [];
    for (let i = 0; i < this.playlist.length; i++) {
      const t = this.playlist[i];
      if (t.isUserUploaded || this.urlAvailability.get(t.url) === true) {
        indices.push(i);
      }
    }
    return indices;
  }

  private hasAnyRealTrack(): boolean {
    return this.getRealTrackIndices().length > 0;
  }

  isPlayingMusic(): boolean {
    return this.attached && this.playing;
  }

  getState(): DvdHudState {
    const realIndices = this.getRealTrackIndices();
    const current = this.playlist[this.trackIndex] ?? this.playlist[0];
    const isReal = realIndices.length > 0;
    const displayPos = isReal ? Math.max(0, realIndices.indexOf(this.trackIndex)) : this.trackIndex;
    const displayCount = isReal ? realIndices.length : this.playlist.length;

    return {
      attached: this.attached,
      playing: this.attached && this.playing,
      trackIndex: displayPos,
      trackCount: displayCount,
      trackTitle: current ? current.title : 'NO DISC',
      sourceKind: isReal ? 'custom-file' : this.sourceKind,
      volume: this.volume,
      beatPulse: this.beatPulse,
    };
  }

  isAttached(): boolean {
    return this.attached;
  }

  getBeatPulse(): number {
    return this.attached && this.playing ? this.beatPulse : 0;
  }

  setAttached(attached: boolean): void {
    this.attached = attached;
    if (!attached) {
      this.playGen += 1;
      this.stopHtmlAudio();
      this.playing = false;
      this.beatPulse = 0;
    }
  }

  togglePlay(): void {
    if (!this.attached) return;
    this.audioEngine.unlock();
    if (this.playing) {
      this.playing = false;
      this.playGen += 1;
      this.stopHtmlAudio();
      this.beatPulse = 0;
    } else {
      this.playing = true;
      this.startCurrentTrackSync();
    }
    this.onStateChange?.();
  }

  ensurePlayingIfAttached(): void {
    if (!this.attached) return;
    this.audioEngine.unlock();
    if (this.playing) {
      // On iOS, if audio paused due to lock screen or autoplay block, resume cleanly inside gesture
      if (this.sourceKind === 'custom-file' && this.audioEl.paused) {
        this.audioEl.volume = this.audioEngine.isMuted() ? 0 : this.volume;
        this.audioEl.play().catch(() => {});
      }
      return;
    }
    this.playing = true;
    this.startCurrentTrackSync();
  }

  private stepTrack(delta: 1 | -1): void {
    if (!this.attached || this.playlist.length === 0) return;
    this.audioEngine.unlock();

    const realIndices = this.getRealTrackIndices();
    if (realIndices.length > 0) {
      const pos = realIndices.indexOf(this.trackIndex);
      if (pos === -1) {
        this.trackIndex = delta > 0 ? realIndices[0] : realIndices[realIndices.length - 1];
      } else {
        const nextPos = (pos + delta + realIndices.length) % realIndices.length;
        this.trackIndex = realIndices[nextPos];
      }
    } else {
      this.trackIndex = (this.trackIndex + delta + this.playlist.length) % this.playlist.length;
    }

    this.playing = true;
    this.beatStep = 0;
    this.beatTimer = 0;
    this.startCurrentTrackSync();
    this.onStateChange?.();
  }

  nextTrack(): void {
    this.stepTrack(1);
  }

  prevTrack(): void {
    this.stepTrack(-1);
  }

  cycleVolume(): void {
    const levels = [0.5, 0.85, 1.0];
    const next = levels.find((l) => l > this.volume + 0.05) ?? levels[0];
    this.volume = next;
    this.audioEl.volume = this.audioEngine.isMuted() ? 0 : this.volume;
    this.onStateChange?.();
  }

  syncMute(): void {
    this.audioEl.volume = this.audioEngine.isMuted() ? 0 : this.volume;
  }

  addLocalFiles(files: FileList): void {
    if (files.length === 0) return;
    this.audioEngine.unlock();
    let firstAddedIdx = -1;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const objectUrl = URL.createObjectURL(file);
      this.createdObjectUrls.push(objectUrl);
      const cleanName = file.name.replace(/\.[^/.]+$/, '').toUpperCase();
      const entry: DvdTrackEntry = {
        id: `local-${Date.now()}-${i}`,
        title: `USB: ${cleanName}`,
        url: objectUrl,
        fallbackBpm: 128,
        fallbackPattern: (i % 4) as 0 | 1 | 2 | 3,
        isUserUploaded: true,
      };
      this.urlAvailability.set(objectUrl, true);
      if (firstAddedIdx === -1) firstAddedIdx = this.playlist.length;
      this.playlist.push(entry);
    }

    if (firstAddedIdx !== -1) {
      this.attached = true;
      this.trackIndex = firstAddedIdx;
      this.playing = true;
      this.startCurrentTrackSync();
      this.onStateChange?.();
    }
  }

  /**
   * Synchronous track start (ZERO `await` before `.play()`) so iPhone Safari
   * executes audio playback directly within the user gesture stack!
   */
  private startCurrentTrackSync(): void {
    const myGen = ++this.playGen;
    this.stopHtmlAudio();

    if (!this.attached || !this.playing) return;

    const realIndices = this.getRealTrackIndices();
    if (realIndices.length > 0 && !realIndices.includes(this.trackIndex)) {
      this.trackIndex = realIndices[0];
    }

    const track = this.playlist[this.trackIndex];
    if (!track) return;

    const knownStatus = track.isUserUploaded ? true : this.urlAvailability.get(track.url);

    // If explicitly known missing after boot probe, fall back cleanly to procedural street groove
    if (knownStatus === false) {
      this.sourceKind = 'placeholder-beat';
      this.onStateChange?.();
      return;
    }

    // Attempt synchronous HTMLAudio playback (works immediately when knownStatus === true OR while probe is finishing)
    this.sourceKind = 'custom-file';
    const el = this.audioEl;
    el.loop = false;
    el.volume = this.audioEngine.isMuted() ? 0 : this.volume;

    el.onended = () => {
      if (myGen !== this.playGen || !this.playing || !this.attached) return;
      this.nextTrack();
    };

    el.onerror = () => {
      if (myGen !== this.playGen) return;
      this.urlAvailability.set(track.url, false);
      this.stopHtmlAudio();
      if (this.hasAnyRealTrack()) {
        this.nextTrack();
      } else {
        this.sourceKind = 'placeholder-beat';
        this.onStateChange?.();
      }
    };

    el.src = track.url;
    this.iosElementUnlocked = true;

    const playPromise = el.play();
    if (playPromise) {
      playPromise.catch(() => {
        if (myGen !== this.playGen) return;
        // If probe confirmed missing file, fall back to built-in beat cleanly
        if (this.probeDone && this.urlAvailability.get(track.url) === false && !this.hasAnyRealTrack()) {
          this.sourceKind = 'placeholder-beat';
          this.onStateChange?.();
        }
      });
    }
    this.onStateChange?.();
  }

  private stopHtmlAudio(): void {
    const el = this.audioEl;
    el.onended = null;
    el.onerror = null;
    try {
      el.pause();
    } catch {
      // Ignore abort cleanup exceptions
    }
  }

  update(dt: number): void {
    if (!this.attached || !this.playing) {
      this.beatPulse *= 0.85;
      return;
    }

    const track = this.playlist[this.trackIndex] ?? this.playlist[0];
    const bpm = track?.fallbackBpm ?? 128;
    const stepDuration = 60 / bpm / 2;

    this.beatPulse = Math.max(0, this.beatPulse - dt * 4.2);
    this.beatTimer += dt;

    if (this.beatTimer >= stepDuration) {
      this.beatTimer -= stepDuration;
      const step = this.beatStep % 8;
      this.beatStep += 1;

      if (step % 2 === 0) {
        this.beatPulse = 1.0;
      }

      if (
        this.sourceKind === 'placeholder-beat' &&
        !this.hasAnyRealTrack() &&
        !this.audioEngine.isMuted()
      ) {
        this.triggerPlaceholderBeatStep(step, track?.fallbackPattern ?? 0);
      }
    }
  }

  private triggerPlaceholderBeatStep(step: number, pattern: 0 | 1 | 2 | 3): void {
    const ctx = this.audioEngine.getContext();
    const master = this.audioEngine.getMasterGain();
    if (!ctx || !master || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const gainScale = this.volume * 0.36;

    const kickMask =
      pattern === 0
        ? [1, 0, 0, 1, 1, 0, 1, 0]
        : pattern === 1
          ? [1, 0, 1, 0, 1, 0, 1, 1]
          : pattern === 2
            ? [1, 0, 0, 1, 0, 1, 1, 0]
            : [1, 1, 0, 1, 1, 0, 1, 0];

    if (kickMask[step]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118 + pattern * 8, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainScale * 1.25, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    if (step === 2 || step === 6) {
      const tap = ctx.createOscillator();
      tap.type = 'triangle';
      tap.frequency.setValueAtTime(340 + pattern * 30, now);
      tap.frequency.exponentialRampToValueAtTime(150, now + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainScale * 0.65, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      tap.connect(g);
      g.connect(master);
      tap.start(now);
      tap.stop(now + 0.08);
    }

    const riffs: number[][] = [
      [293.66, 0, 329.63, 349.23, 0, 329.63, 293.66, 261.63],
      [329.63, 392.0, 0, 440.0, 392.0, 0, 349.23, 329.63],
      [261.63, 0, 293.66, 0, 349.23, 329.63, 293.66, 0],
      [392.0, 392.0, 440.0, 0, 493.88, 440.0, 392.0, 329.63],
    ];
    const freq = riffs[pattern][step];
    if (freq > 0) {
      const lead = ctx.createOscillator();
      lead.type = 'sawtooth';
      lead.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1150;
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(gainScale * 0.5, now);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      lead.connect(lp);
      lp.connect(lg);
      lg.connect(master);
      lead.start(now);
      lead.stop(now + 0.16);
    }
  }

  dispose(): void {
    this.playGen += 1;
    this.stopHtmlAudio();
    this.audioEl.removeAttribute('src');
    for (const url of this.createdObjectUrls) {
      URL.revokeObjectURL(url);
    }
    this.createdObjectUrls.length = 0;
  }
}
