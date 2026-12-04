// Tiny WebAudio sound effects, synthesised on the spot — no audio files, no
// network. The context is created on the first user gesture; before that every
// call is a silent no-op, which is also how the screenshot scenes stay quiet.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
  }

  scan() { this.tone(880, 0.35, 'sine', 0.1, 1760); }
  complete() { this.tone(1047, 0.15, 'sine', 0.1); setTimeout(() => this.tone(1319, 0.25, 'sine', 0.1), 110); }
  mine() { this.tone(1400, 0.08, 'square', 0.05); this.tone(900, 0.1, 'square', 0.04); }
  coin() { this.tone(660, 0.12, 'sine', 0.1); setTimeout(() => this.tone(990, 0.18, 'sine', 0.1), 90); }
  thud() { this.tone(120, 0.25, 'triangle', 0.16, 50); }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'sine', 0.12), i * 130));
  }
  click() { this.tone(1200, 0.05, 'sine', 0.06); }
}
