// How often the chord scheduler wakes up to queue the next bar of music.
const MUSIC_TICK_MS = 600;

export class Audio {
  private ready = false;
  public muted = false;
  // Whether the game wants music playing, separately from whether the chord
  // scheduler is actually running (see syncMusicTimer).
  private musicOn = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextChord = 0;
  private chordIdx = 0;
  private ac!: AudioContext;
  private master!: GainNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private osc1!: OscillatorNode;
  private osc2!: OscillatorNode;
  private noiseBuf!: AudioBuffer;
  private windSrc!: AudioBufferSourceNode;
  private windFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  private musicGain!: GainNode;

  public init() {
    if (this.ready) return;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    this.ac = ac;

    this.master = ac.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ac.destination);

    this.engineGain = ac.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ac.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 500;
    this.osc1 = ac.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ac.createOscillator();
    this.osc2.type = 'sawtooth';
    this.osc2.detune.value = 9;
    this.osc1.connect(this.engineFilter);
    this.osc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.osc1.start();
    this.osc2.start();

    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.windSrc = ac.createBufferSource();
    this.windSrc.buffer = buf;
    this.windSrc.loop = true;
    this.windFilter = ac.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 900;
    this.windFilter.Q.value = 0.6;
    this.windGain = ac.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSrc.start();

    this.musicGain = ac.createGain();
    this.musicGain.gain.value = 0.11;
    this.musicGain.connect(this.master);

    this.ready = true;
    // The chord scheduler follows the clock: when the context unlocks, music
    // starts queuing again; if it gets suspended once more, the queue stops
    // with it instead of banking chords for later.
    ac.addEventListener('statechange', () => this.syncMusicTimer());
    // A browser parks a fresh context in 'suspended' until the page has taken a
    // user gesture, and init() runs from a menu click, so the ask is allowed
    // here. Without it, every gain the game set went into a clock that never
    // advanced and Skydrift was simply silent.
    this.ac.resume().catch(() => {
      // Still refused (no gesture yet): stay quiet, the next key press or click
      // asks again through resume().
    });
    this.setMusic(true);
  }

  /**
   * Re-unlock a context the browser suspended later — a tab hidden too long, a
   * reload that lost the gesture. Cheap enough to call on every key press.
   */
  public resume(): void {
    if (!this.ready || this.ac.state === 'running') return;
    this.ac.resume().catch(() => {
      // Refused again; the player has to interact first.
    });
  }

  public setMusic(on: boolean) {
    if (!this.ready) return;
    this.musicOn = on;
    this.musicGain.gain.setTargetAtTime(on ? 0.11 : 0, this.ac.currentTime, 0.3);
    this.syncMusicTimer();
  }

  /**
   * The chord scheduler only earns its keep while its notes can actually be
   * heard: with the master muted or the context suspended there is nothing to
   * hear, yet the interval kept creating four oscillators per chord every
   * 600 ms, and a suspended clock does not advance, so all of them were left
   * queued to fire on top of each other the moment it unlocked.
   */
  private syncMusicTimer(): void {
    const worthScheduling = this.musicOn && !this.muted && this.ac.state === 'running';
    if (this.musicTimer && !worthScheduling) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    } else if (!this.musicTimer && worthScheduling) {
      this.nextChord = this.ac.currentTime;
      this.musicTimer = setInterval(() => this.scheduleMusic(), MUSIC_TICK_MS);
    }
  }

  private scheduleMusic() {
    if (!this.ready) return;
    if (this.ac.state !== 'running') {
      // The clock froze (tab hidden, the policy stepping in): reset the queue
      // rather than let chords pile up for the moment it unlocks again.
      this.nextChord = this.ac.currentTime;
      return;
    }
    if (this.nextChord < this.ac.currentTime) this.nextChord = this.ac.currentTime;
    const roots = [110, 87.31, 130.81, 98.0];
    while (this.nextChord < this.ac.currentTime + 2) {
      const root = roots[this.chordIdx % roots.length];
      this.chordIdx++;
      const t = this.nextChord;
      this.nextChord += 8;
      for (const mult of [1, 1.5, 2, 2.5]) {
        const o = this.ac.createOscillator();
        o.type = 'triangle';
        o.frequency.value = root * mult;
        o.detune.value = (Math.random() * 2 - 1) * 6;
        const g = this.ac.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5 / mult, t + 2.5);
        g.gain.setValueAtTime(0.5 / mult, t + 5.5);
        g.gain.linearRampToValueAtTime(0, t + 8.6);
        o.connect(g);
        g.connect(this.musicGain);
        o.start(t);
        o.stop(t + 9);
      }
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.05);
    this.syncMusicTimer();
  }

  public setEngine(speed: number, throttle: number) {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const f = 55 + throttle * 90 + speed * 0.6;
    this.osc1.frequency.setTargetAtTime(f, t, 0.1);
    this.osc2.frequency.setTargetAtTime(f * 1.005, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 1600, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.055, t, 0.1);
    this.windGain.gain.setTargetAtTime((speed / 120) * 0.16, t, 0.15);
  }

  private blip(freq: number, dur: number, type?: OscillatorType, gain?: number, delay?: number) {
    if (!this.ready) return;
    const t = this.ac.currentTime + (delay || 0);
    const o = this.ac.createOscillator();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(gain || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  public click() {
    this.blip(700, 0.07, 'square', 0.12);
  }
  public ring() {
    this.blip(880, 0.35, 'sine', 0.25);
    this.blip(1318.5, 0.4, 'sine', 0.2, 0.09);
    this.blip(1760, 0.5, 'sine', 0.12, 0.18);
  }
  public stallBeep() {
    this.blip(620, 0.13, 'square', 0.1);
  }

  public crash() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(80, t + 0.6);
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.9);
    const o = this.ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.7);
    const og = this.ac.createGain();
    og.gain.setValueAtTime(0.5, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.9);
  }

  public silenceEngine() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.1);
    this.windGain.gain.setTargetAtTime(0, t, 0.1);
  }
}
