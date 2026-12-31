/* ==========================================================================
   MIRAGE: SUN HIGHWAY — Procedural Web Audio Engine
   V10 hypercar harmonic synth, 6-speed gear shifts, turbo flutter, tire screech,
   nitro afterburner, wind rush, near-miss Doppler whoosh & checkpoint chimes.
   ========================================================================== */
(function (global) {
  'use strict';

  class MirageAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.muted = false;
      this.ready = false;
      this.master = null;
      this.engGain = null;
      this.osc1 = null;
      this.osc2 = null;
      this.oscSub = null;
      this.engFilter = null;
      this.windGain = null;
      this.screechGain = null;
      this.nitroGain = null;
    }

    unlock() {
      if (this.ready) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.42;
        this.master.connect(this.ctx.destination);

        // Soft waveshaper for rich exhaust grit
        const shaper = this.ctx.createWaveShaper();
        const curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
          const x = (i * 2) / 256 - 1;
          curve[i] = Math.tanh(x * 2.4);
        }
        shaper.curve = curve;

        this.engFilter = this.ctx.createBiquadFilter();
        this.engFilter.type = 'lowpass';
        this.engFilter.frequency.value = 600;
        this.engFilter.Q.value = 2.8;

        this.engGain = this.ctx.createGain();
        this.engGain.gain.value = 0.0;

        this.osc1 = this.ctx.createOscillator();
        this.osc1.type = 'sawtooth';
        this.osc2 = this.ctx.createOscillator();
        this.osc2.type = 'triangle';
        this.oscSub = this.ctx.createOscillator();
        this.oscSub.type = 'sine';

        const g1 = this.ctx.createGain(); g1.gain.value = 0.38;
        const g2 = this.ctx.createGain(); g2.gain.value = 0.28;
        const gs = this.ctx.createGain(); gs.gain.value = 0.35;

        this.osc1.connect(g1).connect(shaper);
        this.osc2.connect(g2).connect(shaper);
        this.oscSub.connect(gs).connect(shaper);
        shaper.connect(this.engFilter).connect(this.engGain).connect(this.master);

        this.osc1.start();
        this.osc2.start();
        this.oscSub.start();

        // Shared white noise buffer for wind, tire screech, and nitro jet
        const noiseLen = this.ctx.sampleRate * 2;
        const nBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
        const nData = nBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) {
          nData[i] = Math.random() * 2 - 1;
        }

        // Wind rush
        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = nBuf;
        windSrc.loop = true;
        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.frequency.value = 420;
        windFilter.Q.value = 0.9;
        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0;
        windSrc.connect(windFilter).connect(this.windGain).connect(this.master);
        windSrc.start();

        // Tire drift screech
        const scrSrc = this.ctx.createBufferSource();
        scrSrc.buffer = nBuf;
        scrSrc.loop = true;
        const scrFilter = this.ctx.createBiquadFilter();
        scrFilter.type = 'bandpass';
        scrFilter.frequency.value = 1480;
        scrFilter.Q.value = 7.5;
        this.screechGain = this.ctx.createGain();
        this.screechGain.gain.value = 0;
        scrSrc.connect(scrFilter).connect(this.screechGain).connect(this.master);
        scrSrc.start();

        // Nitro jet roar
        const nitSrc = this.ctx.createBufferSource();
        nitSrc.buffer = nBuf;
        nitSrc.loop = true;
        const nitFilter = this.ctx.createBiquadFilter();
        nitFilter.type = 'lowpass';
        nitFilter.frequency.value = 980;
        this.nitroGain = this.ctx.createGain();
        this.nitroGain.gain.value = 0;
        nitSrc.connect(nitFilter).connect(this.nitroGain).connect(this.master);
        nitSrc.start();

        this.ready = true;
      } catch (e) {
        this.ready = false;
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
      }
    }

    update(speedKmh, rpmNorm, driftIntensity, nitroActive, isPlaying) {
      if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const activeAmp = isPlaying ? 1.0 : 0.16;

      // V10 firing frequency feel (smooth resonant climb from 55Hz idle to 260Hz redline!)
      const baseFreq = 52 + rpmNorm * 195 + (nitroActive ? 28 : 0);
      this.osc1.frequency.setTargetAtTime(baseFreq, t, 0.03);
      this.osc2.frequency.setTargetAtTime(baseFreq * 1.502, t, 0.03);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.03);
      this.engFilter.frequency.setTargetAtTime(360 + rpmNorm * 1950 + (nitroActive ? 800 : 0), t, 0.04);
      this.engGain.gain.setTargetAtTime((0.16 + rpmNorm * 0.22) * activeAmp, t, 0.05);

      const speedNorm = Math.min(1, speedKmh / 350);
      this.windGain.gain.setTargetAtTime(Math.pow(speedNorm, 2.2) * 0.24 * activeAmp, t, 0.08);
      this.screechGain.gain.setTargetAtTime(Math.min(1, driftIntensity) * 0.14 * (isPlaying ? 1 : 0), t, 0.04);
      this.nitroGain.gain.setTargetAtTime(nitroActive && isPlaying ? 0.32 : 0.0, t, 0.05);
    }

    playGearShift() {
      if (!this.ready || this.muted || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.11);
    }

    playNearMiss() {
      if (!this.ready || this.muted || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.24);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.26);
    }

    playCheckpoint() {
      if (!this.ready || this.muted || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + i * 0.055);
        g.gain.setValueAtTime(0.001, t + i * 0.055);
        g.gain.linearRampToValueAtTime(0.18, t + i * 0.055 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.38);
        osc.connect(g).connect(this.master);
        osc.start(t + i * 0.055);
        osc.stop(t + i * 0.055 + 0.42);
      });
    }

    playCrash(intensity = 1.0) {
      if (!this.ready || this.muted || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.28);
      g.gain.setValueAtTime(0.45 * Math.min(1, intensity), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.34);
    }
  }

  global.MirageAudio = MirageAudio;
})(window);
