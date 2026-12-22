/** Every sound is made here with Web Audio, except the horn you record yourself. */
export const HORNS = ['Beep', 'Bulb horn', 'Lorry tune', 'Cycle bell', 'Temple band', 'Whistle'];
const CLIP_RATE = 11025;

class Sound {
  on = true;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private engine: { a: OscillatorNode; b: OscillatorNode; g: GainNode; f: BiquadFilterNode } | null = null;

  /** Browsers only allow sound after a tap, so call this from one. */
  wake() {
    if (!this.ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
      this.out = this.ctx.createGain();
      const squash = this.ctx.createDynamicsCompressor();
      this.out.gain.value = 0.55;
      this.out.connect(squash).connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  private tone(type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  private hiss(at: number, len: number, vol: number, f0: number, f1: number) {
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), t = c.currentTime + at;
    s.buffer = this.noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out!);
    s.start(t, Math.random() * 0.5, len + 0.05);
  }
  play(kind: 'boom' | 'smash' | 'pick' | 'fire' | 'count' | 'go' | 'tap' | 'win', near = 1, what = '') {
    if (!this.on || !this.ctx || near < 0.04) return;
    const n = near * near;
    if (kind === 'boom') { this.hiss(0, 0.7, 0.9 * n, 1800, 60); this.tone('sine', 120, 34, 0, 0.5, 0.8 * n); }
    else if (kind === 'smash') { this.hiss(0, 0.35, 0.6 * n, 5000, 300); [0, 0.07, 0.15].forEach((t, i) => this.tone('square', 420 - i * 90, 160, t, 0.12, 0.14 * n)); }
    else if (kind === 'pick') [660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f, i * 0.06, 0.14, 0.24 * n));
    else if (kind === 'fire') {
      if (what === 'rocket') { this.hiss(0, 0.5, 0.45 * n, 900, 5200); this.tone('sawtooth', 300, 900, 0, 0.3, 0.08 * n); }
      else if (what === 'rapid') this.hiss(0, 0.06, 0.5 * n, 6000, 1500);
      else if (what === 'coconut') this.tone('sine', 220, 520, 0, 0.18, 0.4 * n);
      else if (what === 'star') [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, i * 0.07, 0.12, 0.1 * n));
      else this.tone('triangle', 300, 120, 0, 0.16, 0.35 * n);
    } else if (kind === 'count') this.tone('square', 440, 440, 0, 0.14, 0.14);
    else if (kind === 'go') { this.tone('square', 880, 880, 0, 0.4, 0.16); this.tone('square', 1108, 1108, 0, 0.4, 0.1); }
    else if (kind === 'win') [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, i * 0.12, 0.2, 0.28));
    else this.tone('triangle', 520, 620, 0, 0.06, 0.12);
  }
  horn(kind: number, clip: string, near = 1) {
    if (!this.on || !this.ctx || near < 0.04) return;
    const v = near * near;
    if (clip) { this.clip(clip, v); return; }
    if (kind === 1) for (const t of [0, 0.26]) this.tone('sawtooth', 210, 180, t, 0.2, 0.3 * v);
    else if (kind === 2) [392, 494, 587, 494, 659, 587].forEach((f, i) => { this.tone('sawtooth', f, f, i * 0.13, 0.13, 0.16 * v); this.tone('square', f / 2, f / 2, i * 0.13, 0.13, 0.08 * v); });
    else if (kind === 3) for (const t of [0, 0.16]) { this.tone('sine', 2100, 2060, t, 0.5, 0.2 * v); this.tone('sine', 3170, 3150, t, 0.35, 0.1 * v); }
    else if (kind === 4) { this.tone('sawtooth', 466, 466, 0, 0.7, 0.16 * v); this.tone('sawtooth', 698, 720, 0.1, 0.6, 0.12 * v); for (const t of [0, 0.2, 0.3, 0.5]) this.hiss(t, 0.08, 0.5 * v, 1200, 200); }
    else if (kind === 5) this.tone('sine', 1300, 2400, 0, 0.45, 0.3 * v);
    else { this.tone('square', 415, 415, 0, 0.28, 0.16 * v); this.tone('square', 523, 523, 0, 0.28, 0.12 * v); }
  }
  /** Engine note follows speed. Pass null to stop. */
  drive(speed: number | null) {
    if (!this.ctx) return;
    if (speed === null || !this.on) { this.engine?.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); return; }
    if (!this.engine) {
      const a = this.ctx.createOscillator(), b = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0;
      a.connect(f); b.connect(f); f.connect(g).connect(this.out!);
      a.start(); b.start();
      this.engine = { a, b, g, f };
    }
    const t = this.ctx.currentTime, p = 48 + speed * 5.2, e = this.engine;
    e.a.frequency.setTargetAtTime(p, t, 0.06);
    e.b.frequency.setTargetAtTime(p * 0.502, t, 0.06);
    e.f.frequency.setTargetAtTime(260 + speed * 42, t, 0.06);
    e.g.gain.setTargetAtTime(0.055 + Math.min(1, speed / 22) * 0.045, t, 0.08);
  }

  private clip(b64: string, vol: number) {
    const c = this.ctx!, raw = atob(b64), buf = c.createBuffer(1, Math.max(1, raw.length), CLIP_RATE), d = buf.getChannelData(0);
    for (let i = 0; i < raw.length; i++) d[i] = unsquash(raw.charCodeAt(i));
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf;
    g.gain.value = vol * 1.4;
    s.connect(g).connect(this.out!);
    s.start();
  }
  /** Records two seconds and packs them small enough to share with the room. */
  async record(onStart: () => void): Promise<string> {
    this.wake();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const rec = new MediaRecorder(stream), parts: Blob[] = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      const done = new Promise<void>((y) => { rec.onstop = () => y(); });
      rec.start();
      onStart();
      await new Promise((y) => setTimeout(y, 2000));
      rec.stop();
      await done;
      const full = await this.ctx!.decodeAudioData(await new Blob(parts).arrayBuffer());
      const off = new OfflineAudioContext(1, Math.floor(Math.min(2, full.duration) * CLIP_RATE), CLIP_RATE), s = off.createBufferSource();
      s.buffer = full;
      s.connect(off.destination);
      s.start();
      const d = (await off.startRendering()).getChannelData(0);
      const peak = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0.05);
      let out = '';
      for (const x of d) out += String.fromCharCode(squash((x / peak) * 0.95));
      return btoa(out);
    } finally { stream.getTracks().forEach((t) => t.stop()); }
  }
}

// Mu-law: eight bits a sample, which is telephone quality and small.
const squash = (x: number) => Math.round(((Math.sign(x) * Math.log1p(255 * Math.min(1, Math.abs(x)))) / Math.log1p(255) + 1) * 127.5);
const unsquash = (b: number) => { const y = b / 127.5 - 1; return (Math.sign(y) * (Math.pow(256, Math.abs(y)) - 1)) / 255; };

export const sound = new Sound();
