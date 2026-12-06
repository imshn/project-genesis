import { useSettings } from '../state/settings.ts';
import { MEDIA, probeMedia } from '../media.ts';

/**
 * Procedural audio. Ambience, weather, rover, interface cues and adaptive music are synthesised at
 * run time with the Web Audio API from oscillators, filtered noise and envelopes. The one recorded
 * piece is an optional main theme (generated once, public/audio/theme.mp3) that plays in the menus
 * and in space when it ships with the build; without it the generative score plays everywhere.
 *
 * Physics drives the mix where it matters: on a world without an atmosphere there is no medium to
 * carry sound, so outside sounds are silent and only structure-borne rover sounds remain.
 */

export type AudioScene = 'menu' | 'cosmic' | 'system' | 'surface' | 'life' | 'lab';

export interface PlanetSound {
  /** Whether the planet keeps an atmosphere (sound only travels through a medium). */
  atmosphere: boolean;
  /** 0..1 wind strength. */
  wind: number;
  /** Surface temperature, K. */
  temperature: number;
  rain: boolean;
  storms: boolean;
  lava: boolean;
  water: boolean;
}

export type Cue = 'click' | 'hover' | 'open' | 'close' | 'discovery' | 'objective' | 'theory' | 'rank' | 'scan' | 'collect' | 'hop' | 'land' | 'whoosh' | 'error' | 'step' | 'door' | 'bang';

type Voice = { stop(t?: number): void };

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Engine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<'music' | 'effects' | 'ambience', GainNode>;
  private noise: Record<'white' | 'pink' | 'brown', AudioBuffer> | null = null;
  private ambience: Voice[] = [];
  private music: { timer: number; voices: Voice[] } | null = null;
  private scene: AudioScene = 'menu';
  private planet: PlanetSound | null = null;
  private roverNodes: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; crunch: GainNode; crunchFilter: BiquadFilterNode } | null = null;
  private weatherTimer = 0;
  /** The generated main theme, when it ships with the build (undefined until probed). */
  private themeUrl: string | null | undefined;
  private theme: { el: HTMLAudioElement; gain: GainNode; pause: number } | null = null;

  /** Browsers only allow audio after a user gesture; call this from one. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = (this.ctx = new Ctor());
    // A gentle limiter so stacked cues never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.buses = { music: ctx.createGain(), effects: ctx.createGain(), ambience: ctx.createGain() };
    for (const b of Object.values(this.buses)) b.connect(this.master);
    this.noise = { white: this.makeNoise('white'), pink: this.makeNoise('pink'), brown: this.makeNoise('brown') };
    this.applyVolumes();
    useSettings.subscribe(() => this.applyVolumes());
    this.setScene(this.scene, this.planet ?? undefined);
    void probeMedia(MEDIA.theme).then((url) => {
      this.themeUrl = url;
      if (url) this.startMusic(this.scene, this.planet ?? undefined);
    });
  }

  /** Crossfades the recorded theme in or out; the generative score covers the rest. */
  private setTheme(on: boolean) {
    const ctx = this.ctx!;
    if (on && !this.theme && this.themeUrl) {
      const el = new Audio(this.themeUrl);
      el.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(el).connect(gain).connect(this.buses.music);
      this.theme = { el, gain, pause: 0 };
    }
    if (!this.theme) return;
    const t = ctx.currentTime;
    this.theme.gain.gain.cancelScheduledValues(t);
    this.theme.gain.gain.setTargetAtTime(on ? 1.4 : 0, t, on ? 1.2 : 0.8);
    clearTimeout(this.theme.pause);
    if (on) void this.theme.el.play().catch(() => {});
    else {
      const el = this.theme.el;
      this.theme.pause = window.setTimeout(() => el.pause(), 4000);
    }
  }

  get ready() {
    return !!this.ctx;
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const s = useSettings.getState();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, t, 0.05);
    this.buses.music.gain.setTargetAtTime(s.music * 0.5, t, 0.05);
    this.buses.effects.gain.setTargetAtTime(s.effects, t, 0.05);
    this.buses.ambience.gain.setTargetAtTime(s.ambience, t, 0.05);
  }

  private makeNoise(kind: 'white' | 'pink' | 'brown'): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        // Paul Kellet's economy pink filter.
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    return buf;
  }

  private noiseSource(kind: 'white' | 'pink' | 'brown') {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise![kind];
    src.loop = true;
    src.loopStart = Math.random() * 2;
    return src;
  }

  /** A looping layer that fades in, and fades out when stopped. */
  private layer(build: (out: GainNode) => AudioScheduledSourceNode[], level: number, bus: GainNode, fade = 2.5): Voice {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(level, ctx.currentTime, fade / 3);
    g.connect(bus);
    const sources = build(g);
    for (const s of sources) s.start();
    return {
      stop: (t = 1.5) => {
        const now = ctx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, t / 3);
        for (const s of sources) s.stop(now + t * 2);
        setTimeout(() => g.disconnect(), t * 2000 + 100);
      },
    };
  }

  private lfo(target: AudioParam, rate: number, depth: number): OscillatorNode {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    return o;
  }

  setScene(scene: AudioScene, planet?: PlanetSound) {
    const changed = scene !== this.scene || JSON.stringify(planet ?? null) !== JSON.stringify(this.planet);
    this.scene = scene;
    this.planet = planet ?? null;
    if (!this.ctx || !changed && this.ambience.length) return;
    for (const v of this.ambience) v.stop(2);
    this.ambience = [];
    clearInterval(this.weatherTimer);
    if (scene !== 'surface') this.stopRover();
    if (scene === 'cosmic' || scene === 'system' || scene === 'menu') this.cosmicAmbience(scene === 'system' ? 1.3 : 1);
    if (scene === 'surface' && planet) this.planetAmbience(planet);
    if (scene === 'life') this.labAmbience(0.7);
    if (scene === 'lab') this.labAmbience(1);
    this.startMusic(scene, planet);
  }

  private cosmicAmbience(brightness: number) {
    const ctx = this.ctx!;
    const amb = this.buses.ambience;
    // Deep drone: detuned low oscillators through a slowly breathing low-pass.
    this.ambience.push(
      this.layer((out) => {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 220 * brightness;
        lp.Q.value = 2;
        lp.connect(out);
        const oscs = [36.7, 55, 55.3, 82.4].map((f, i) => {
          const o = ctx.createOscillator();
          o.type = i % 2 ? 'sawtooth' : 'triangle';
          o.frequency.value = f;
          o.connect(lp);
          return o;
        });
        return [...oscs, this.lfo(lp.frequency, 0.05, 120 * brightness)];
      }, 0.16, amb),
    );
    // Solar-wind hiss: band-passed pink noise drifting in pitch.
    this.ambience.push(
      this.layer((out) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800;
        bp.Q.value = 0.7;
        bp.connect(out);
        const n = this.noiseSource('pink');
        n.connect(bp);
        return [n, this.lfo(bp.frequency, 0.03, 900)];
      }, 0.05, amb),
    );
  }

  private planetAmbience(p: PlanetSound) {
    const ctx = this.ctx!;
    const amb = this.buses.ambience;
    if (!p.atmosphere) {
      // Vacuum: no air to carry sound. Only a faint structure-borne hum through the rover.
      this.ambience.push(
        this.layer((out) => {
          const o = ctx.createOscillator();
          o.frequency.value = 48;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 120;
          o.connect(lp).connect(out);
          return [o];
        }, 0.05, amb),
      );
      return;
    }
    // Wind: brown noise through a band-pass whose centre and level gust slowly.
    const w = Math.max(0.15, p.wind);
    this.ambience.push(
      this.layer((out) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 350 + 500 * w;
        bp.Q.value = 0.9;
        const gust = ctx.createGain();
        gust.gain.value = 0.6;
        bp.connect(gust).connect(out);
        const n = this.noiseSource('brown');
        n.connect(bp);
        return [n, this.lfo(bp.frequency, 0.08 + 0.1 * w, 260 * w), this.lfo(gust.gain, 0.05 + 0.07 * w, 0.4)];
      }, 0.12 + 0.25 * w, amb),
    );
    if (p.rain) {
      this.ambience.push(
        this.layer((out) => {
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 2500;
          hp.connect(out);
          const n = this.noiseSource('pink');
          n.connect(hp);
          return [n];
        }, 0.12, amb),
      );
    }
    if (p.water) {
      // Distant surf: slow swells of low-passed noise.
      this.ambience.push(
        this.layer((out) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 600;
          const swell = ctx.createGain();
          swell.gain.value = 0.5;
          lp.connect(swell).connect(out);
          const n = this.noiseSource('pink');
          n.connect(lp);
          return [n, this.lfo(swell.gain, 0.09, 0.45)];
        }, 0.1, amb),
      );
    }
    if (p.lava) {
      this.ambience.push(
        this.layer((out) => {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 140;
          lp.connect(out);
          const n = this.noiseSource('brown');
          n.connect(lp);
          return [n];
        }, 0.35, amb),
      );
    }
    if (p.storms || p.lava) {
      this.weatherTimer = window.setInterval(() => {
        if (Math.random() < (p.storms ? 0.12 : 0.25)) this.thunder(p.lava ? 0.4 : 0.8);
      }, 2000);
    }
  }

  private labAmbience(level: number) {
    const ctx = this.ctx!;
    this.ambience.push(
      this.layer((out) => {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 400;
        lp.connect(out);
        const o1 = ctx.createOscillator();
        o1.frequency.value = 60;
        const o2 = ctx.createOscillator();
        o2.frequency.value = 120.4;
        o1.connect(lp);
        o2.connect(lp);
        const n = this.noiseSource('pink');
        const nf = ctx.createBiquadFilter();
        nf.type = 'lowpass';
        nf.frequency.value = 900;
        const ng = ctx.createGain();
        ng.gain.value = 0.25;
        n.connect(nf).connect(ng).connect(out);
        return [o1, o2, n];
      }, 0.04 * level, this.buses.ambience),
    );
  }

  private thunder(level: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const n = this.noiseSource('brown');
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(80, t + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.05 + Math.random() * 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.5);
    n.connect(lp).connect(g).connect(this.buses.ambience);
    n.start(t);
    n.stop(t + 4);
  }

  /** Generative score: slow pads on a scale chosen by the scene, with sparse bell notes. */
  private startMusic(scene: AudioScene, planet?: PlanetSound) {
    if (this.music) {
      clearInterval(this.music.timer);
      for (const v of this.music.voices) v.stop(4);
    }
    const recorded = !!this.themeUrl && (scene === 'menu' || scene === 'cosmic' || scene === 'system');
    this.setTheme(recorded);
    if (recorded) {
      this.music = null;
      return;
    }
    const ctx = this.ctx!;
    const modes: Record<string, number[]> = {
      lydian: [0, 2, 4, 6, 7, 9, 11],
      dorian: [0, 2, 3, 5, 7, 9, 10],
      aeolian: [0, 2, 3, 5, 7, 8, 10],
      ionian: [0, 2, 4, 5, 7, 9, 11],
      phrygian: [0, 1, 3, 5, 7, 8, 10],
    };
    let mode = modes.lydian;
    let root = 50;
    if (scene === 'surface' && planet) {
      if (planet.lava || planet.temperature > 600) [mode, root] = [modes.phrygian, 45];
      else if (planet.temperature < 230) [mode, root] = [modes.aeolian, 52];
      else if (planet.water) [mode, root] = [modes.ionian, 53];
      else [mode, root] = [modes.dorian, 48];
    } else if (scene === 'life') [mode, root] = [modes.ionian, 55];
    else if (scene === 'lab') [mode, root] = [modes.dorian, 57];
    const voices: Voice[] = [];
    const progression = [0, 5, 3, 4];
    let step = 0;
    const play = () => {
      if (!this.ctx) return;
      const degree = progression[step++ % progression.length];
      const chord = [0, 2, 4, 6].map((k) => {
        const idx = degree + k;
        return root + mode[idx % 7] + 12 * Math.floor(idx / 7);
      });
      const t = ctx.currentTime;
      for (const n of chord) this.pad(midi(n), t, 9, 0.05);
      // Sparse bell melody.
      for (let i = 0; i < 3; i++) {
        if (Math.random() < 0.55) {
          const n = root + 12 + mode[Math.floor(Math.random() * 7)];
          this.bell(midi(n), t + 1.5 + i * 2.2 + Math.random() * 0.6, 0.035, this.buses.music);
        }
      }
    };
    play();
    const timer = window.setInterval(play, 8000);
    this.music = { timer, voices };
  }

  private pad(freq: number, t: number, dur: number, level: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 2.5);
    g.gain.setValueAtTime(level, t + dur - 3);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.connect(g).connect(this.buses.music);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  private bell(freq: number, t: number, level: number, bus: GainNode) {
    const ctx = this.ctx!;
    // Two-operator FM bell.
    const car = ctx.createOscillator();
    car.frequency.value = freq;
    const mod = ctx.createOscillator();
    mod.frequency.value = freq * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * 2, t);
    mg.gain.exponentialRampToValueAtTime(1, t + 1.5);
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 2.5);
    car.connect(g).connect(bus);
    car.start(t);
    mod.start(t);
    car.stop(t + 2.6);
    mod.stop(t + 2.6);
  }

  private blip(freq: number, t: number, dur: number, level: number, type: OscillatorType = 'sine', endFreq?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.buses.effects);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(t: number, dur: number, level: number, from: number, to: number, kind: 'white' | 'pink' = 'white') {
    const ctx = this.ctx!;
    const n = this.noiseSource(kind);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    n.connect(bp).connect(g).connect(this.buses.effects);
    n.start(t);
    n.stop(t + dur + 0.05);
  }

  cue(c: Cue) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    const fx = this.buses.effects;
    switch (c) {
      case 'click':
        this.blip(1200, t, 0.06, 0.08, 'sine', 900);
        break;
      case 'hover':
        this.blip(2400, t, 0.03, 0.02);
        break;
      case 'open':
        this.blip(500, t, 0.18, 0.06, 'triangle', 900);
        break;
      case 'close':
        this.blip(900, t, 0.15, 0.05, 'triangle', 450);
        break;
      case 'scan':
        this.blip(300, t, 0.9, 0.05, 'sawtooth', 2400);
        this.burst(t, 0.9, 0.04, 400, 6000);
        break;
      case 'collect':
        this.burst(t, 0.25, 0.12, 1800, 400, 'pink');
        [72, 79].forEach((n, i) => this.bell(midi(n), t + 0.12 + i * 0.09, 0.06, fx));
        break;
      case 'discovery':
        [67, 71, 74, 79].forEach((n, i) => this.bell(midi(n), t + i * 0.11, 0.07, fx));
        break;
      case 'objective':
        [60, 64, 67, 72, 76].forEach((n, i) => this.bell(midi(n), t + i * 0.09, 0.08, fx));
        this.pad(midi(48), t, 3.5, 0.06);
        break;
      case 'theory':
        [69, 76, 81].forEach((n, i) => this.bell(midi(n), t + i * 0.16, 0.07, fx));
        break;
      case 'rank':
        [60, 67, 72, 79, 84].forEach((n, i) => this.bell(midi(n), t + i * 0.12, 0.08, fx));
        break;
      case 'hop':
        this.burst(t, 0.5, 0.18, 300, 1500);
        break;
      case 'land':
        this.blip(70, t, 0.4, 0.25, 'sine', 35);
        this.burst(t, 0.3, 0.1, 900, 200, 'pink');
        break;
      case 'whoosh':
        this.burst(t, 1.6, 0.16, 200, 3000, 'pink');
        break;
      case 'error':
        this.blip(220, t, 0.2, 0.08, 'square', 180);
        break;
      case 'step':
        this.burst(t, 0.09, 0.05, 1400, 300, 'pink');
        break;
      case 'bang':
        // a deep swelling roar rather than an explosion: the whole of space heating at once
        // crack, boom you can hear on laptop speakers, sub-bass, then a long rolling rumble
        this.burst(t, 0.5, 0.55, 9000, 900);
        this.blip(160, t, 2.8, 0.55, 'sine', 38);
        this.blip(110, t + 0.02, 3.5, 0.4, 'triangle', 30);
        this.blip(55, t, 5, 0.45, 'sine', 22);
        this.burst(t + 0.05, 7, 0.38, 1800, 70, 'pink');
        this.burst(t + 1.2, 6, 0.2, 500, 60, 'pink');
        this.pad(midi(36), t + 0.4, 9, 0.12);
        this.pad(midi(43), t + 1.5, 8, 0.08);
        break;
      case 'door':
        this.burst(t, 0.6, 0.08, 600, 2400);
        this.blip(180, t + 0.1, 0.3, 0.05, 'triangle', 120);
        break;
    }
  }

  /** Rover motor and wheel crunch, updated every frame. */
  rover(speed: number, grounded: boolean, outside: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.roverNodes) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      lp.connect(gain).connect(this.buses.effects);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 50;
      osc.connect(lp);
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 75;
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      osc2.connect(g2).connect(lp);
      const crunch = ctx.createGain();
      crunch.gain.value = 0;
      const crunchFilter = ctx.createBiquadFilter();
      crunchFilter.type = 'bandpass';
      crunchFilter.frequency.value = 900;
      crunchFilter.Q.value = 0.8;
      const n = this.noiseSource('pink');
      n.connect(crunchFilter).connect(crunch).connect(this.buses.effects);
      osc.start();
      osc2.start();
      n.start();
      this.roverNodes = { osc, osc2, gain, crunch, crunchFilter };
    }
    const r = this.roverNodes;
    const t = ctx.currentTime;
    const s = Math.min(1, Math.abs(speed) / 8);
    r.osc.frequency.setTargetAtTime(45 + 110 * s, t, 0.1);
    r.osc2.frequency.setTargetAtTime(68 + 160 * s, t, 0.1);
    r.gain.gain.setTargetAtTime(0.025 + 0.09 * s, t, 0.1);
    // Tyre crunch only reaches the microphone through air; in vacuum it is felt through the chassis (muffled).
    r.crunch.gain.setTargetAtTime(grounded ? (outside ? 0.12 : 0.05) * s : 0, t, 0.08);
    r.crunchFilter.frequency.setTargetAtTime(outside ? 700 + 900 * s : 250, t, 0.1);
  }

  stopRover() {
    if (!this.roverNodes || !this.ctx) return;
    const r = this.roverNodes;
    const t = this.ctx.currentTime;
    r.gain.gain.setTargetAtTime(0, t, 0.2);
    r.crunch.gain.setTargetAtTime(0, t, 0.2);
  }
}

export const audio = new Engine();

if (typeof window !== 'undefined') {
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  (window as unknown as { genesisAudio?: Engine }).genesisAudio = audio;
}
