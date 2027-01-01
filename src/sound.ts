import type { City } from './cities';
import type { Judgement } from './rules';

/** Seconds of music planned ahead, so a slow frame leaves no gap. */
const LOOKAHEAD = 0.12;
const VOLUME = 0.8;
/** Sound cannot fade to exactly zero on a curve, so it fades to this. */
const SILENCE = 0.0008;
/** Which sixteenths of a bar the bass plays. */
const BASS = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];

interface Tone {
  type: OscillatorType;
  volume: number;
  /** Frequencies above this are softened. */
  cutoff: number;
  /** Seconds to reach full volume. */
  attack?: number;
  echo?: boolean;
  /** Where to send it. Music by default. */
  out?: AudioNode;
}

/** All sound is made here from oscillators and noise. Music layers follow how high the swing goes. */
export class Sound {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  /** Wind, rumble, rain and helicopter. Silent unless a ride is on. */
  private ambience!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private rumbleGain!: GainNode;
  private rainGain!: GainNode;
  private engineGain!: GainNode;
  private enginePan!: StereoPannerNode;
  private nextStep = 0;
  private stepIndex = 0;
  private energy = 0;
  private playing = false;
  private muted = false;

  constructor(private city: City) {}

  /** The time to play a single sound at, or null while sound is blocked, so blocked sounds do not pile up. */
  private get now(): number | null {
    return this.context?.state === 'running' ? this.context.currentTime : null;
  }

  /** Browsers only allow sound from a press: the way down for a mouse, the way up for a finger. Call it on both. */
  unlock(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const c = (this.context = new AudioContext());
    const limiter = new DynamicsCompressorNode(c, { threshold: -10, ratio: 8, attack: 0.004, release: 0.18 });
    this.master = new GainNode(c, { gain: this.muted ? 0 : VOLUME });
    this.master.connect(limiter).connect(c.destination);
    this.music = new GainNode(c, { gain: 0 });
    this.music.connect(this.master);
    this.echo = new DelayNode(c, { delayTime: 0.36, maxDelayTime: 1 });
    const feedback = new GainNode(c, { gain: 0.36 });
    const tone = new BiquadFilterNode(c, { type: 'lowpass', frequency: 2600 });
    this.echo.connect(tone).connect(feedback).connect(this.echo);
    tone.connect(this.master);

    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.ambience = new GainNode(c, { gain: 0 });
    this.ambience.connect(this.master);
    // One loop of noise, filtered four ways: wind, rumble, rain and a helicopter.
    const wind = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true });
    this.windFilter = new BiquadFilterNode(c, { type: 'bandpass', frequency: 300, Q: 0.7 });
    this.windGain = new GainNode(c, { gain: 0 });
    wind.connect(this.windFilter).connect(this.windGain).connect(this.ambience);
    const rumble = new BiquadFilterNode(c, { type: 'lowpass', frequency: 110 });
    this.rumbleGain = new GainNode(c, { gain: 0 });
    wind.connect(rumble).connect(this.rumbleGain).connect(this.ambience);
    const drops = new BiquadFilterNode(c, { type: 'highpass', frequency: 3800 });
    this.rainGain = new GainNode(c, { gain: 0 });
    wind.connect(drops).connect(this.rainGain).connect(this.ambience);
    // Rotor: low noise chopped eleven times a second.
    const rotor = new BiquadFilterNode(c, { type: 'lowpass', frequency: 420, Q: 1 });
    const chop = new GainNode(c, { gain: 0.5 });
    const chopper = new OscillatorNode(c, { type: 'sawtooth', frequency: 11 });
    this.engineGain = new GainNode(c, { gain: 0 });
    this.enginePan = new StereoPannerNode(c);
    chopper.connect(new GainNode(c, { gain: 0.5 })).connect(chop.gain);
    wind.connect(rotor).connect(chop).connect(this.engineGain).connect(this.enginePan).connect(this.ambience);
    chopper.start();
    wind.start();
    this.setCity(this.city);
  }

  setCity(city: City): void {
    this.city = city;
    if (this.context) this.rainGain.gain.setTargetAtTime(city.weather === 'rain' ? 0.05 : 0, this.context.currentTime, 0.4);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context) this.master.gain.setTargetAtTime(muted ? 0 : VOLUME, this.context.currentTime, 0.03);
  }

  pause(): void {
    void this.context?.suspend();
  }

  resume(): void {
    void this.context?.resume();
  }

  startMusic(): void {
    if (!this.context) return;
    this.playing = true;
    this.stepIndex = 0;
    this.nextStep = this.context.currentTime + 0.05;
    this.music.gain.setTargetAtTime(0.55, this.context.currentTime, 0.4);
  }

  stopMusic(): void {
    if (!this.context) return;
    this.playing = false;
    this.music.gain.setTargetAtTime(0, this.context.currentTime, 0.7);
  }

  /** `speed` and `energy` run from 0 to 1. `riding` is false on the title and the result, where the wind dies down. */
  update(speed: number, energy: number, riding: boolean): void {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    this.energy = energy;
    const now = c.currentTime;
    this.ambience.gain.setTargetAtTime(riding ? 1 : 0, now, riding ? 0.1 : 0.5);
    this.windGain.gain.setTargetAtTime(0.02 + 0.85 * speed ** 1.8, now, 0.06);
    this.windFilter.frequency.setTargetAtTime(220 + 1500 * speed ** 1.4, now, 0.06);
    this.rumbleGain.gain.setTargetAtTime(1.3 * speed ** 3, now, 0.05);
    if (!this.playing) return;
    const step = 60 / this.city.music.bpm / 4;
    // After a pause or a slow frame, pick up from now instead of playing everything missed.
    if (this.nextStep < now - 0.05) this.nextStep = now + 0.02;
    while (this.nextStep < now + LOOKAHEAD) {
      this.playStep(this.stepIndex++, this.nextStep, step);
      this.nextStep += step;
    }
  }

  /** Frequency of a step of the city's scale. Steps past its end go on into the next octave. */
  private note(degree: number, octave = 0): number {
    const { root, scale } = this.city.music;
    const n = scale.length;
    const semitone = scale[((degree % n) + n) % n]! + 12 * (Math.floor(degree / n) + octave);
    return 440 * 2 ** ((root + semitone - 69) / 12);
  }

  /** One sixteenth of a bar. The higher the energy, the more instruments join in. */
  private playStep(index: number, at: number, step: number): void {
    const s = index % 16;
    const bar = Math.floor(index / 16);
    const chord = [0, 0, 3, 2][Math.floor(bar / 2) % 4]!;
    const e = this.energy;

    if (s % 4 === 0) this.kick(at, 0.5 + 0.4 * Math.min(1, e * 2));
    if (e > 0.12 && s % 4 === 2) this.hiss(at, 0.05, 8000, 0.16);
    if (e > 0.45 && s % 2 === 1) this.hiss(at, 0.03, 9500, 0.07);
    if (e > 0.28 && (s === 4 || s === 12)) this.hiss(at, 0.16, 1900, 0.34);
    if (BASS[s]) this.tone(this.note(chord), at, step * 1.7, { type: 'sawtooth', volume: 0.3, cutoff: 260 + 1500 * e });
    if (s === 0 && bar % 2 === 0) {
      const pad: Tone = { type: 'sawtooth', volume: 0.035 + 0.03 * e, cutoff: 500 + 1800 * e, attack: 0.5 };
      for (const d of [0, 2, 4]) this.tone(this.note(chord + d, 1), at, step * 30, pad);
    }
    if (e > 0.2) {
      const degree = [0, 2, 4, 7, 4, 2, 5, 4][(index * 3) % 8]!;
      const lead: Tone = { type: 'square', volume: 0.1 * Math.min(1, (e - 0.2) * 3), cutoff: 900 + 4200 * e, attack: 0.004, echo: true };
      if (s % 2 === 0 || e > 0.6) this.tone(this.note(chord + degree, 2), at, step * 0.9, lead);
    }
  }

  private tone(frequency: number, at: number, length: number, options: Tone): OscillatorNode {
    const { type, volume, cutoff, attack = 0.005, echo = false, out = this.music } = options;
    const c = this.context!;
    const end = at + Math.max(length, attack + 0.02);
    const osc = new OscillatorNode(c, { type, frequency });
    const filter = new BiquadFilterNode(c, { type: 'lowpass', frequency: cutoff, Q: 1.5 });
    const gain = new GainNode(c, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, end);
    osc.connect(filter).connect(gain).connect(out);
    if (echo) gain.connect(this.echo);
    osc.start(at);
    osc.stop(end + 0.02);
    return osc;
  }

  private kick(at: number, volume: number): void {
    const osc = this.tone(150, at, 0.24, { type: 'sine', volume, cutoff: 4000, attack: 0.002 });
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.11);
  }

  /** A short burst of noise: hats, snare, creaks and pops. */
  private hiss(at: number, length: number, frequency: number, volume: number, out: AudioNode = this.music): void {
    const c = this.context!;
    const source = new AudioBufferSourceNode(c, { buffer: this.noise });
    const filter = new BiquadFilterNode(c, { type: frequency > 5000 ? 'highpass' : 'bandpass', frequency, Q: 0.8 });
    const gain = new GainNode(c, { gain: volume });
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(SILENCE, at + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random());
    source.stop(at + length + 0.02);
  }

  /** Notes climb the scale with the streak. */
  judged(judgement: Judgement, streak: number): void {
    const now = this.now;
    if (now === null) return;
    if (judgement === 'perfect') {
      const d = Math.min(streak, 9);
      const bell: Tone = { type: 'triangle', volume: 0.32, cutoff: 7000, attack: 0.003, echo: true, out: this.master };
      this.tone(this.note(d, 2), now, 0.5, bell);
      this.tone(this.note(d + 2, 2), now + 0.07, 0.6, { ...bell, volume: 0.28 });
    } else if (judgement === 'good') {
      this.tone(this.note(0, 2), now, 0.3, { type: 'triangle', volume: 0.22, cutoff: 4000, out: this.master });
    } else {
      const osc = this.tone(130, now, 0.4, { type: 'sawtooth', volume: 0.28, cutoff: 700, out: this.master });
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.36);
    }
  }

  /** The chains at a turn. `high` runs from 0 to 1. */
  creak(high: number): void {
    const now = this.now;
    if (now === null) return;
    for (let i = 0; i < 4; i++) {
      const at = now + i * 0.055 + Math.random() * 0.03;
      this.hiss(at, 0.05, 2300 + Math.random() * 1900, 0.12 + 0.14 * high, this.master);
    }
  }

  /** `level` is how close it is, 0 to 1. `pan` runs from -1 left to 1 right. */
  helicopter(level: number, pan: number): void {
    if (!this.context) return;
    this.engineGain.gain.setTargetAtTime(level * 1.5, this.context.currentTime, 0.05);
    this.enginePan.pan.setTargetAtTime(pan, this.context.currentTime, 0.05);
  }

  pop(): void {
    const now = this.now;
    if (now === null) return;
    for (let i = 0; i < 4; i++) this.hiss(now + i * 0.045, 0.07, 1500 + i * 500, 0.75, this.master);
    this.tone(this.note(this.stepIndex % 5, 3), now, 0.35, { type: 'triangle', volume: 0.16, cutoff: 8000, attack: 0.003, echo: true, out: this.master });
  }

  /** Falls when a shoe is lost and rises when it comes back. */
  shoe(back: boolean): void {
    const now = this.now;
    if (now === null) return;
    const osc = this.tone(back ? 260 : 620, now, 0.28, { type: 'sine', volume: 0.5, cutoff: 5000, out: this.master });
    osc.frequency.exponentialRampToValueAtTime(back ? 820 : 170, now + 0.2);
    if (back) this.hiss(now + 1, 0.07, 900, 0.7, this.master);
  }

  over(): void {
    const now = this.now;
    if (now === null) return;
    const chord: Tone = { type: 'sawtooth', volume: 0.11, cutoff: 3200, attack: 0.05, echo: true, out: this.master };
    [0, 2, 4, 5, 7].forEach((d, i) => this.tone(this.note(d, 1), now + i * 0.06, 3.4, chord));
    this.hiss(now, 2.6, 6000, 0.3, this.master);
  }

  failed(): void {
    const now = this.now;
    if (now === null) return;
    const sigh: Tone = { type: 'triangle', volume: 0.3, cutoff: 1800, attack: 0.01, echo: true, out: this.master };
    [4, 2, 1, 0].forEach((d, i) => this.tone(this.note(d, 1), now + i * 0.24, 0.5, sigh));
  }
}
