// Procedural cockpit audio: wind rush, electric motor whine, variometer
// beeps that quicken in lift, and short event chimes. No audio files.

export class CockpitAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beepAt = 0;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass"; this.windFilter.frequency.value = 620; this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    noise.start();

    // Motor: a soft two-oscillator whine under the wind.
    this.motorOsc = ctx.createOscillator(); this.motorOsc.type = "triangle"; this.motorOsc.frequency.value = 90;
    this.motorGain = ctx.createGain(); this.motorGain.gain.value = 0;
    this.motorOsc.connect(this.motorGain).connect(this.master);
    this.motorOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  update(p, now) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rush = Math.min(0.34, Math.max(0, (p.speed - 12) / 190));
    this.windGain.gain.setTargetAtTime(p.onGround ? rush * 0.4 : rush, t, 0.12);
    this.windFilter.frequency.setTargetAtTime(420 + p.speed * 11, t, 0.15);
    this.motorGain.gain.setTargetAtTime(p.throttle * 0.055, t, 0.1);
    this.motorOsc.frequency.setTargetAtTime(80 + p.throttle * 190 + p.speed * 0.7, t, 0.1);
    // Variometer: beeps climb in pitch and rate inside a thermal.
    if (!p.onGround && p.lift > 0.7 && now > this.beepAt) {
      this.beepAt = now + Math.max(0.14, 0.62 - p.lift * 0.09);
      this.tone(620 + p.lift * 130, 0.07, 0.045, "sine");
    }
  }

  tone(freq, dur, vol, type = "sine", slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  event(name) {
    if (!this.ctx) return;
    if (name === "drop") this.tone(340, 0.28, 0.08, "sine", 150);
    else if (name === "delivered") { this.tone(784, 0.16, 0.1); setTimeout(() => this.tone(1175, 0.24, 0.1), 130); }
    else if (name === "missed") this.tone(220, 0.3, 0.07, "triangle", 160);
    else if (name === "touchdown") this.tone(120, 0.22, 0.14, "triangle", 70);
    else if (name === "crash" || name === "spire") this.tone(90, 0.5, 0.2, "sawtooth", 45);
    else if (name === "hail") this.tone(1500 + Math.random() * 700, 0.05, 0.03, "square");
    else if (name === "liftoff") { this.tone(523, 0.14, 0.07); setTimeout(() => this.tone(784, 0.2, 0.07), 120); }
    else if (name === "win") [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.34, 0.1), i * 150));
  }
}
