/**
 * Procedural Web Audio API sound engine for TIRRI RUSH.
 * - Attaches global capture-phase gesture listeners so Chromium/Firefox/Safari
 *   on Linux, Windows, macOS & mobile unlock AudioContext reliably on first click/key.
 * - Routes through a master DynamicsCompressorNode for loud, punchy, distortion-free sound.
 * - Includes `loadSample(key, url)` for dropping in real .mp3/.wav street recordings later.
 */
export class TirriAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private motorOscA: OscillatorNode | null = null;
  private motorOscB: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private sparkGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly customSamples = new Map<string, AudioBuffer>();

  private muted = false;
  private initialized = false;
  private iosPrimed = false;
  private lastRevBeepTime = 0;
  private hornClickCount = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.handleGestureUnlock, true);
      window.addEventListener('keydown', this.handleGestureUnlock, true);
      window.addEventListener('touchstart', this.handleGestureUnlock, true);
      window.addEventListener('touchend', this.handleGestureUnlock, true);
      window.addEventListener('click', this.handleGestureUnlock, true);
      document.addEventListener('visibilitychange', this.handleVisibilityResume);
    }
  }

  private handleVisibilityResume = (): void => {
    if (!document.hidden && this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
  };

  private handleGestureUnlock = (): void => {
    this.unlock();
  };

  unlock(): void {
    try {
      // iOS 17+ Safari AudioSession API: enables game audio even when iPhone hardware Silent switch is ON!
      const navAny = navigator as unknown as { audioSession?: { type: string } };
      if (navAny.audioSession && navAny.audioSession.type !== 'playback') {
        try {
          navAny.audioSession.type = 'playback';
        } catch {
          // Ignore unsupported browser
        }
      }

      if (!this.initialized) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.95;
        master.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.compressor = compressor;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
        this.setupContinuousLoops(ctx, master);
        this.initialized = true;
      }

      if (this.ctx) {
        // iOS Safari can pause AudioContext in 'suspended' OR 'interrupted' state
        const stateStr = String(this.ctx.state);
        if (stateStr !== 'running') {
          this.ctx.resume().catch(() => {});
        }
        // Synchronously fire a 1-sample silent buffer inside user gesture (required by iOS WebKit!)
        if (!this.iosPrimed) {
          const silent = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = silent;
          src.connect(this.ctx.destination);
          src.start(0);
          this.iosPrimed = true;
        }
      }
    } catch {
      // Ignore in restricted environments
    }
  }

  isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  getMasterGain(): GainNode | null {
    return this.masterGain;
  }

  private ensureReady(): AudioContext | null {
    if (this.muted) return null;
    if (!this.initialized) this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async loadSample(key: string, url: string): Promise<boolean> {
    const ctx = this.ensureReady();
    if (!ctx) return false;
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/html')) return false;
      const buf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf);
      this.customSamples.set(key, decoded);
      return true;
    } catch {
      return false;
    }
  }

  private playCustomSample(key: string, volume = 0.9): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const sample = this.customSamples.get(key);
    if (!sample) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = sample;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    return true;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupContinuousLoops(ctx: AudioContext, master: GainNode): void {
    // 1. Soft, realistic Brushless DC E-Rickshaw hum (tucked cleanly underneath DVD music!)
    const motorGain = ctx.createGain();
    motorGain.gain.value = 0.0001;
    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 820;
    motorGain.connect(motorFilter);
    motorFilter.connect(master);

    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.value = 88;
    const subGainA = ctx.createGain();
    subGainA.gain.value = 0.28;
    oscA.connect(subGainA);
    subGainA.connect(motorGain);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 260;
    const whineSubGain = ctx.createGain();
    whineSubGain.gain.value = 0.14;
    oscB.connect(whineSubGain);
    whineSubGain.connect(motorGain);

    oscA.start();
    oscB.start();
    this.motorOscA = oscA;
    this.motorOscB = oscB;
    this.motorGain = motorGain;

    // 2. Continuous 2-wheel lean spark hiss
    if (this.noiseBuffer) {
      const sparkSrc = ctx.createBufferSource();
      sparkSrc.buffer = this.noiseBuffer;
      sparkSrc.loop = true;
      const sparkFilter = ctx.createBiquadFilter();
      sparkFilter.type = 'bandpass';
      sparkFilter.frequency.value = 4200;
      sparkFilter.Q.value = 1.2;
      const sparkGain = ctx.createGain();
      sparkGain.gain.value = 0.0001;
      sparkSrc.connect(sparkFilter);
      sparkFilter.connect(sparkGain);
      sparkGain.connect(master);
      sparkSrc.start();
      this.sparkGain = sparkGain;

      // 3. Subtle warm Delhi street bed + Metro viaduct echo
      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = this.noiseBuffer;
      ambSrc.loop = true;
      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 380;
      const ambGain = ctx.createGain();
      ambGain.gain.value = 0.0001;
      ambSrc.connect(ambFilter);
      ambFilter.connect(ambGain);
      ambGain.connect(master);
      ambSrc.start();
      this.ambienceGain = ambGain;
      this.ambienceFilter = ambFilter;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) this.unlock();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.95, this.ctx.currentTime, 0.02);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateContinuous(params: {
    speedKmh: number;
    isBoosting: boolean;
    overdriveActive: boolean;
    twoWheelActive: boolean;
    balanceRisk: number;
    isScraping: boolean;
    inMetroSector: boolean;
    isRacing: boolean;
    isReversing?: boolean;
    musicPlaying?: boolean;
  }): void {
    if (!this.ctx || !this.motorOscA || !this.motorOscB || !this.motorGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const norm = Math.min(1.5, Math.abs(params.speedKmh) / 55);

    // Authentic Delhi e-rickshaw reverse warning beeper ("PEEP... PEEP...")!
    if (params.isRacing && params.isReversing && now - this.lastRevBeepTime > 0.48) {
      this.lastRevBeepTime = now;
      this.playReverseBeep();
    }

    const wobble = params.isBoosting || params.overdriveActive ? Math.sin(now * 58) * 20 : 0;
    const baseHz = 78 + norm * 225 + (params.isBoosting ? 75 : 0) + wobble;
    this.motorOscA.frequency.setTargetAtTime(baseHz, now, 0.035);
    this.motorOscB.frequency.setTargetAtTime(baseHz * 3.15 + 130, now, 0.035);

    // Gentle rickshaw hum that ducks smoothly whenever DVD music is playing
    const musicDuck = params.musicPlaying ? 0.58 : 1.0;
    const targetMotorVol =
      (params.isRacing
        ? 0.026 + Math.min(0.046, norm * 0.036) + (params.isBoosting ? 0.02 : 0)
        : 0.008) * musicDuck;
    this.motorGain.gain.setTargetAtTime(targetMotorVol, now, 0.05);

    if (this.sparkGain) {
      const sparkVol = params.isScraping
        ? 0.24
        : params.twoWheelActive
          ? 0.09 + params.balanceRisk * 0.12
          : 0.0001;
      this.sparkGain.gain.setTargetAtTime(sparkVol, now, 0.03);
    }

    if (this.ambienceGain && this.ambienceFilter) {
      this.ambienceGain.gain.setTargetAtTime(
        (params.inMetroSector && params.isRacing ? 0.052 : params.isRacing ? 0.022 : 0.01) * musicDuck,
        now,
        0.12
      );
      this.ambienceFilter.frequency.setTargetAtTime(params.inMetroSector ? 220 : 380, now, 0.12);
    }
  }

  /**
   * Instant repeatable Delhi street horn (ZERO cooldown — spam H / HORN freely!).
   * Alternates between a crisp punchy street double-honk and the classic Delhi musical riff.
   */
  playMusicalHorn(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    if (this.playCustomSample('horn', 0.95)) return;

    const now = ctx.currentTime;
    const patternIdx = this.hornClickCount % 3;
    this.hornClickCount += 1;

    const notes: Array<{ t: number; dur: number; f1: number; f2: number }> =
      patternIdx === 0
        ? [
            { t: 0.0, dur: 0.09, f1: 523.25, f2: 659.25 },
            { t: 0.11, dur: 0.09, f1: 659.25, f2: 783.99 },
            { t: 0.22, dur: 0.16, f1: 783.99, f2: 987.77 },
          ]
        : patternIdx === 1
          ? [
              { t: 0.0, dur: 0.09, f1: 587.33, f2: 739.99 },
              { t: 0.11, dur: 0.15, f1: 587.33, f2: 739.99 },
            ]
          : [
              { t: 0.0, dur: 0.08, f1: 659.25, f2: 830.61 },
              { t: 0.09, dur: 0.08, f1: 587.33, f2: 739.99 },
              { t: 0.19, dur: 0.15, f1: 783.99, f2: 987.77 },
            ];

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1520;
    bandpass.Q.value = 0.9;
    bandpass.connect(this.masterGain);

    for (const n of notes) {
      for (const freq of [n.f1, n.f2]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + n.t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now + n.t);
        g.gain.linearRampToValueAtTime(0.28, now + n.t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);
        osc.connect(g);
        g.connect(bandpass);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.dur + 0.025);
      }
    }
  }

  /** Distinct horns blown by AI vehicles stuck behind the player (DTC Bus air-horn, SUV horn, Auto peep!). */
  playAiVehicleHorn(kind: 'bus' | 'suv' | 'auto'): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const cfg =
      kind === 'bus'
        ? { freqs: [164.8, 207.65], bpHz: 520, bursts: [[0, 0.34]], gain: 0.34 }
        : kind === 'suv'
          ? { freqs: [415.3, 523.25], bpHz: 1180, bursts: [[0, 0.13], [0.16, 0.16]], gain: 0.28 }
          : { freqs: [560, 705], bpHz: 1480, bursts: [[0, 0.09], [0.12, 0.09]], gain: 0.24 };

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = cfg.bpHz;
    bp.Q.value = 1.05;
    bp.connect(this.masterGain);

    for (const [startOff, dur] of cfg.bursts) {
      for (const freq of cfg.freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + startOff);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now + startOff);
        g.gain.linearRampToValueAtTime(cfg.gain, now + startOff + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + startOff + dur);
        osc.connect(g);
        g.connect(bp);
        osc.start(now + startOff);
        osc.stop(now + startOff + dur + 0.03);
      }
    }
  }

  playPotholeThud(heavy = false): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 135 : 115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.28 : 0.17));
    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.72 : 0.52, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.19));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);

    const clank = ctx.createOscillator();
    clank.type = 'square';
    clank.frequency.setValueAtTime(heavy ? 480 : 640, now);
    clank.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.24, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    clank.connect(cg);
    cg.connect(this.masterGain);
    clank.start(now);
    clank.stop(now + 0.17);
  }

  playPuddleSplash(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    filter.Q.value = 0.7;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  playScooterLaunch(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(640, now + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playScooterExplosion(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    if (this.playCustomSample('explosion', 0.95)) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.48);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.85, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.52);

    if (this.noiseBuffer) {
      const blast = ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, now);
      lp.frequency.exponentialRampToValueAtTime(260, now + 0.58);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.72, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      blast.connect(lp);
      lp.connect(bg);
      bg.connect(this.masterGain);
      blast.start(now);
      blast.stop(now + 0.62);
    }

    for (let i = 0; i < 4; i++) {
      const t = now + 0.08 + i * 0.075;
      const ping = ctx.createOscillator();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(920 + i * 240, t);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.2, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      ping.connect(pg);
      pg.connect(this.masterGain);
      ping.start(t);
      ping.stop(t + 0.1);
    }
  }

  playPickup(kind: 'chai' | 'scooter' | 'copper_wire' | 'bullbar'): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const freqs =
      kind === 'chai'
        ? [523, 659, 784]
        : kind === 'copper_wire'
          ? [440, 660, 880, 1174]
          : kind === 'bullbar'
            ? [330, 440, 554]
            : [392, 523, 659];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = kind === 'copper_wire' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.15);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.17);
    });
  }

  /** Friendly tirri passenger boarding chime or coin fare drop-off jingle! */

  /** Friendly double-tap bell cue when a passenger says "bhaiya rok ke chalna!" ahead of their stop. */
  playApproachingBell(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (const [offset, freq] of [[0, 880], [0.11, 1174.66]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.24, now + offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  playPassengerChime(isDropoff: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const freqs = isDropoff ? [784, 988, 1318, 1568] : [587, 784, 988];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.24);
    });
  }

  playBullbarClang(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (const freq of [420, 685, 1140]) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.27);
    }
  }

  playCloseCall(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(700, now);
    osc.frequency.exponentialRampToValueAtTime(1260, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playCowWhistle(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    // Angry traffic whistle trill + low cow moo!
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2450, now);
    osc.frequency.setValueAtTime(2150, now + 0.06);
    osc.frequency.setValueAtTime(2550, now + 0.12);
    osc.frequency.setValueAtTime(2200, now + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);

    // Cow "MOOO" formant
    const moo = ctx.createOscillator();
    moo.type = 'sawtooth';
    moo.frequency.setValueAtTime(155, now + 0.05);
    moo.frequency.exponentialRampToValueAtTime(118, now + 0.48);
    const mf = ctx.createBiquadFilter();
    mf.type = 'bandpass';
    mf.frequency.value = 420;
    mf.Q.value = 2.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.38, now + 0.05);
    mg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    moo.connect(mf);
    mf.connect(mg);
    mg.connect(this.masterGain);
    moo.start(now + 0.05);
    moo.stop(now + 0.52);
  }

  playDogYap(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.13]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now + offset);
      osc.frequency.exponentialRampToValueAtTime(800, now + offset + 0.045);
      osc.frequency.exponentialRampToValueAtTime(320, now + offset + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    }
  }

  /** Loud angry double street horn + vocal-formant "OYE!" shout (works even on Linux without OS TTS!). */
  playAngryTrafficShout(isHeavy = false): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    if (this.playCustomSample('shout', 0.95)) return;

    const now = ctx.currentTime;
    const baseFreq = isHeavy ? 195 : 380;

    // 1. Loud double angry horn ("PAAAMP-PAAAMP!")
    for (const startOff of [0, 0.16]) {
      for (const mult of [1, 1.25]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq * mult, now + startOff);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = isHeavy ? 680 : 1280;
        bp.Q.value = 1.0;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now + startOff);
        g.gain.linearRampToValueAtTime(0.32, now + startOff + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + startOff + 0.14);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.masterGain);
        osc.start(now + startOff);
        osc.stop(now + startOff + 0.16);
      }
    }

    // 2. Synthesized vocal-formant "OYE!" shout burst (vowel glide O -> Y -> E)
    const voice = ctx.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(isHeavy ? 145 : 190, now + 0.04);
    voice.frequency.linearRampToValueAtTime(isHeavy ? 180 : 245, now + 0.18);
    voice.frequency.exponentialRampToValueAtTime(isHeavy ? 120 : 155, now + 0.34);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(520, now + 0.04); // "O"
    formant.frequency.linearRampToValueAtTime(1650, now + 0.22); // "YE!"
    formant.Q.value = 3.2;

    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0.001, now + 0.04);
    vg.gain.linearRampToValueAtTime(0.38, now + 0.08);
    vg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    voice.connect(formant);
    formant.connect(vg);
    vg.connect(this.masterGain);
    voice.start(now + 0.04);
    voice.stop(now + 0.38);
  }

  /** Quick passing horn beep when an AI vehicle swerves cleanly around your stopped tirri! */
  playPassingBeep(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }


  private playReverseBeep(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1680, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Playful descending 2-tone street cue when a passenger says "bhaiya jgah kaha hai?!" */
  playFullRejectTone(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = [
      { t: 0, f: 520, dur: 0.11 },
      { t: 0.13, f: 390, dur: 0.18 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.3, now + n.t);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.02);
    }
  }


  /** Descending "wah-wah-waaah" buzzer when crossing finish line with passengers still stuck onboard! */
  playLoseBuzzer(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = [
      { t: 0.0, f: 349.23, dur: 0.22 },
      { t: 0.24, f: 329.63, dur: 0.22 },
      { t: 0.48, f: 311.13, dur: 0.24 },
      { t: 0.74, f: 261.63, dur: 0.55 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      if (n.dur > 0.4) {
        osc.frequency.linearRampToValueAtTime(n.f * 0.88, now + n.t + n.dur);
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.3, now + n.t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.04);
    }
  }

  playFinishFanfare(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.34, now + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.45);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.48);
    });

    if (this.noiseBuffer) {
      const steam = ctx.createBufferSource();
      steam.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.001, now + 0.3);
      sg.gain.linearRampToValueAtTime(0.22, now + 0.45);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      steam.connect(hp);
      hp.connect(sg);
      sg.connect(this.masterGain);
      steam.start(now + 0.3);
      steam.stop(now + 1.15);
    }
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleGestureUnlock, true);
      window.removeEventListener('keydown', this.handleGestureUnlock, true);
      window.removeEventListener('touchstart', this.handleGestureUnlock, true);
      window.removeEventListener('touchend', this.handleGestureUnlock, true);
      window.removeEventListener('click', this.handleGestureUnlock, true);
      document.removeEventListener('visibilitychange', this.handleVisibilityResume);
    }
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
