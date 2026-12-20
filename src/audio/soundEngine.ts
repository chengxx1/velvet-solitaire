/**
 * Procedural Web Audio synthesizer for Velvet Solitaire.
 * Produces tactile felt card slides, linen snaps, card flips, foundation chimes,
 * victory fanfares, and an optional subordinate jazz-lounge ambient bed.
 *
 * Strictly subordinate to YouTube Playables host audio state (`hostAudioEnabled`).
 * When muted by YouTube or paused, zero audio plays and in-game controls cannot override mute.
 */

const FOUNDATION_SCALE_HZ = [
  523.25, // A  - C5
  587.33, // 2  - D5
  659.25, // 3  - E5
  739.99, // 4  - F#5 / G5 blend
  783.99, // 5  - G5
  880.0,  // 6  - A5
  987.77, // 7  - B5
  1046.5, // 8  - C6
  1174.66,// 9  - D6
  1318.51,// 10 - E6
  1479.98,// J  - F#6
  1567.98,// Q  - G6
  1760.0, // K  - A6
];

// Cozy velvet lounge chord progression (Cmaj9 -> Am9 -> Dm9 -> G13)
const LOUNGE_CHORDS: number[][] = [
  [130.81, 196.0, 246.94, 293.66, 329.63],
  [110.0, 164.81, 196.0, 246.94, 261.63],
  [146.83, 220.0, 261.63, 329.63, 349.23],
  [98.0, 174.61, 220.0, 246.94, 329.63],
];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private hostAudioEnabled = true;
  private paused = false;
  private bgmPreference = false;
  private bgmTimer: number | null = null;
  private chordIndex = 0;

  private get canPlay(): boolean {
    return this.hostAudioEnabled && !this.paused;
  }

  public isHostAudioEnabled(): boolean {
    return this.hostAudioEnabled;
  }

  public isBgmPreferred(): boolean {
    return this.bgmPreference;
  }

  public isBgmActive(): boolean {
    return this.bgmPreference && this.canPlay;
  }

  public unlock(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.syncBgmScheduler();
  }

  public setHostAudioEnabled(enabled: boolean): void {
    this.hostAudioEnabled = Boolean(enabled);
    this.applyOutputState();
  }

  public setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
    this.applyOutputState();
  }

  public toggleBgm(): boolean {
    // Strictly subordinate: if YouTube host muted audio, never override mute or play audio.
    if (!this.hostAudioEnabled) {
      this.bgmPreference = false;
      this.stopBgmScheduler();
      return false;
    }
    this.bgmPreference = !this.bgmPreference;
    if (this.bgmPreference && this.canPlay) {
      this.unlock();
    }
    this.syncBgmScheduler();
    return this.bgmPreference;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.canPlay ? 0.72 : 0;
      master.connect(ctx.destination);

      const bgm = ctx.createGain();
      bgm.gain.value = 0.22;
      bgm.connect(master);

      this.ctx = ctx;
      this.masterGain = master;
      this.bgmGain = bgm;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft velvet pink-weighted noise
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buf;
  }

  private applyOutputState(): void {
    const active = this.canPlay;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(active ? 0.72 : 0, now, active ? 0.015 : 0.008);
        if (!active) {
          this.stopBgmScheduler();
          if (this.ctx.state === 'running') {
            this.ctx.suspend().catch(() => {});
          }
        } else {
          if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
          this.syncBgmScheduler();
        }
      } catch {
        // Ignore audio scheduling errors in restricted contexts
      }
    } else if (!active) {
      this.stopBgmScheduler();
    }
  }

  private syncBgmScheduler(): void {
    if (this.bgmPreference && this.canPlay) {
      if (this.bgmTimer === null) {
        this.playLoungeChord();
        this.bgmTimer = window.setInterval(() => {
          if (!this.bgmPreference || !this.canPlay) {
            this.stopBgmScheduler();
            return;
          }
          this.playLoungeChord();
        }, 3200);
      }
    } else {
      this.stopBgmScheduler();
    }
  }

  private stopBgmScheduler(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private playLoungeChord(): void {
    if (!this.canPlay || !this.bgmPreference) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain || ctx.state !== 'running') return;

    const chord = LOUNGE_CHORDS[this.chordIndex % LOUNGE_CHORDS.length];
    this.chordIndex += 1;
    const now = ctx.currentTime;

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      osc.detune.setValueAtTime((idx - 2) * 3.5, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(720, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 3.0);

      const peak = idx === 0 ? 0.08 : 0.042;
      env.gain.setValueAtTime(0.0001, now + idx * 0.055);
      env.gain.linearRampToValueAtTime(peak, now + idx * 0.055 + 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 3.15);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.bgmGain!);

      osc.start(now + idx * 0.055);
      osc.stop(now + 3.25);
    });
  }

  public playCardSlide(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.09);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now, Math.random() * 0.12, 0.13);
  }

  public playCardSnap(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;

    // Crisp linen snap transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2200, now);
    hp.Q.value = 2.0;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.26, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now, Math.random() * 0.15, 0.06);

    // Warm felt table thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.055);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.18, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playCardFlip(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.frequency.exponentialRampToValueAtTime(3600, now + 0.06);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now, Math.random() * 0.1, 0.085);
  }

  public playStockDraw(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(3200, now + 0.07);
    bp.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now, Math.random() * 0.1, 0.095);
  }

  public playRecycle(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.042;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1300 + i * 450, t);
      bp.Q.value = 1.5;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      noise.start(t, Math.random() * 0.1, 0.06);
    }
  }

  public playFoundationChime(rank: number): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const baseHz = FOUNDATION_SCALE_HZ[Math.max(0, Math.min(FOUNDATION_SCALE_HZ.length - 1, rank - 1))];

    // Fundamental warm harp tone + harmonic shimmer overtone
    const partials = [
      { ratio: 1, gain: 0.16, decay: 0.42, type: 'triangle' as OscillatorType },
      { ratio: 2, gain: 0.065, decay: 0.28, type: 'sine' as OscillatorType },
      { ratio: 3, gain: 0.025, decay: 0.18, type: 'sine' as OscillatorType },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.setValueAtTime(baseHz * p.ratio, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.gain, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // Also layer crisp placement snap
    this.playCardSnap();
  }

  public playHint(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const notes = [783.99, 1046.5];
    notes.forEach((hz, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(env);
      env.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playUndo(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.09);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.09, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playInvalid(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.11, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playVictoryFanfare(): void {
    if (!this.canPlay) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    // Regal ascending major-9th harp flourish + lush final chord
    const arp = [523.25, 659.25, 783.99, 987.77, 1046.5, 1174.66, 1318.51, 1567.98];
    arp.forEach((hz, i) => {
      const t = now + i * 0.072;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(hz * 2, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.14, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);

      const sEnv = ctx.createGain();
      sEnv.gain.setValueAtTime(0.0001, t);
      sEnv.gain.linearRampToValueAtTime(0.045, t + 0.015);
      sEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

      osc.connect(env);
      env.connect(this.masterGain!);
      shimmer.connect(sEnv);
      sEnv.connect(this.masterGain!);

      osc.start(t);
      osc.stop(t + 0.9);
      shimmer.start(t);
      shimmer.stop(t + 0.6);
    });
  }
}

export const soundEngine = new SoundEngine();
