// Dustline GP — audio.js: every sound is synthesized with WebAudio — an engine
// hum that follows speed, a skid hiss, countdown beeps and a finish chime.
// No audio files, no network. Silent until the player first interacts.
export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.engine = null;
    this.engineGain = null;
    this.skid = null;
    this.skidGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      // Engine: two detuned sawtooths through a low-pass filter.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 900;
      const o1 = this.ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
      const o2 = this.ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 71.5;
      o1.connect(filter); o2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      o1.start(); o2.start();
      this.engineOsc = [o1, o2];
      // Skid: looped white noise through a band-pass.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      src.connect(bp); bp.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      src.start();
    } catch {
      this.ctx = null;
    }
  }

  // Called every frame while racing: speed 0..1, drifting true/false.
  update(speed01, drifting, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speed01 * 0.05 : 0, t, 0.1);
    const freq = 55 + speed01 * 165;
    this.engineOsc[0].frequency.setTargetAtTime(freq, t, 0.08);
    this.engineOsc[1].frequency.setTargetAtTime(freq * 1.02, t, 0.08);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.05);
  }

  beep(freq = 880, dur = 0.12, vol = 0.12) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + dur);
  }

  chime() {
    this.beep(523, 0.16); setTimeout(() => this.beep(659, 0.16), 140);
    setTimeout(() => this.beep(784, 0.3), 280);
  }
}
