// audio.js — synthesised WebAudio only: engine hum, countdown beeps,
// skid hiss, scrape and boost whoosh. No audio files anywhere.

export function createAudio() {
  const audio = {
    ctx: null, muted: false,
    engineOsc: null, engineOsc2: null, engineGain: null,
    skidGain: null, skidSrc: null,

    // Called on the first user gesture; browsers block audio before that.
    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        // Engine: two detuned saws through a lowpass, gain follows speed.
        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'square';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        this.engineOsc.connect(filter);
        this.engineOsc2.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc.start();
        this.engineOsc2.start();
        // Skid: looped filtered noise, gain follows drift.
        const len = this.ctx.sampleRate * 1;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.skidSrc = this.ctx.createBufferSource();
        this.skidSrc.buffer = buf;
        this.skidSrc.loop = true;
        const skidFilter = this.ctx.createBiquadFilter();
        skidFilter.type = 'bandpass';
        skidFilter.frequency.value = 1100;
        this.skidGain = this.ctx.createGain();
        this.skidGain.gain.value = 0;
        this.skidSrc.connect(skidFilter);
        skidFilter.connect(this.skidGain);
        this.skidGain.connect(this.ctx.destination);
        this.skidSrc.start();
      } catch (e) { this.ctx = null; }
    },

    // speed 0..1, drifting 0..1. Called every frame while racing.
    engine(speed, drifting) {
      if (!this.ctx || this.muted) {
        if (this.engineGain) this.engineGain.gain.value = 0;
        if (this.skidGain) this.skidGain.gain.value = 0;
        return;
      }
      const t = this.ctx.currentTime;
      const f = 55 + speed * 165 + (drifting > 0.4 ? 22 : 0);
      this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
      this.engineGain.gain.setTargetAtTime(0.028 + speed * 0.05, t, 0.08);
      this.skidGain.gain.setTargetAtTime(drifting * 0.05, t, 0.06);
    },

    beep(final) {
      if (!this.ctx || this.muted) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = final ? 880 : 440;
      g.gain.setValueAtTime(0.18, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (final ? 0.5 : 0.22));
      o.connect(g); g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + (final ? 0.5 : 0.25));
    },

    thud() {
      if (!this.ctx || this.muted) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(160, this.ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 0.12);
      g.gain.setValueAtTime(0.22, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.14);
      o.connect(g); g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + 0.15);
    },

    whoosh() {
      if (!this.ctx || this.muted) return;
      const len = this.ctx.sampleRate * 0.4;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(400, this.ctx.currentTime);
      f.frequency.exponentialRampToValueAtTime(2400, this.ctx.currentTime + 0.35);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.4);
      src.connect(f); f.connect(g); g.connect(this.ctx.destination);
      src.start();
    },

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) this.engine(0, 0);
      return this.muted;
    },
  };
  return audio;
}
