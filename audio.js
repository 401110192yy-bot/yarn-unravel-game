// Procedural Web Audio API sound engine (cheerful marimba BGM + tactile yarn SFX)
(function (global) {
  class YarnAudio {
    constructor() {
      this.ctx = null;
      this.sfxEnabled = true;
      this.bgmEnabled = true;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.unlocked = false;
      this.lastTickTime = 0;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.unlocked) {
        this.unlocked = true;
        if (this.bgmEnabled) this.startBGM();
      }
      return this.ctx;
    }

    setSfxEnabled(v) {
      this.sfxEnabled = !!v;
    }

    setBgmEnabled(v) {
      this.bgmEnabled = !!v;
      if (this.bgmEnabled && this.unlocked) {
        this.startBGM();
      } else {
        this.stopBGM();
      }
    }

    // Play a marimba-like wooden percussive note
    _marimbaNote(freq, time, dur = 0.22, vol = 0.06, type = 'triangle') {
      const ctx = this.ctx;
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 4, time); // bright woody 4th harmonic overtone

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(vol * 0.25, time);
      overGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(gain);
      osc2.connect(overGain);
      overGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(time);
      osc2.start(time);
      osc.stop(time + dur + 0.02);
      osc2.stop(time + 0.06);
    }

    startBGM() {
      if (this.bgmTimer || !this.bgmEnabled || !this.ctx) return;
      // Upbeat cheerful C-major / pentatonic 16-step marimba groove (~124 BPM)
      const melody = [
        523.25, 0, 659.25, 783.99, 659.25, 0, 587.33, 659.25,
        523.25, 0, 440.0, 523.25, 587.33, 659.25, 587.33, 0,
        523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
        587.33, 659.25, 523.25, 0, 392.0, 440.0, 523.25, 0,
      ];
      const bass = [
        130.81, 0, 0, 0, 196.0, 0, 0, 0,
        174.61, 0, 0, 0, 196.0, 0, 0, 0,
        130.81, 0, 0, 0, 164.81, 0, 0, 0,
        174.61, 0, 196.0, 0, 130.81, 0, 0, 0,
      ];
      const stepMs = 185;
      this.bgmTimer = setInterval(() => {
        if (!this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime + 0.02;
        const idx = this.bgmStep % melody.length;
        const m = melody[idx];
        const b = bass[idx];
        if (m > 0) this._marimbaNote(m, now, 0.22, 0.038, 'triangle');
        if (b > 0) this._marimbaNote(b, now, 0.3, 0.045, 'sine');
        this.bgmStep++;
      }, stepMs);
    }

    stopBGM() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    // Tactile pop when tapping an active spool into dock
    playPick() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.085);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    // Soft dull bonk when clicking blocked spool
    playBlocked() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    // Rhythmic knitted stitch unzipping tick (ASMR yarn-pulling feel!)
    playStitchTick(fillRatio = 0.5) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - this.lastTickTime < 0.055) return;
      this.lastTickTime = now;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = 440 + Math.min(1, Math.max(0, fillRatio)) * 420;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.032);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    // Mini pop when 1 of 3 blocks finishes on a spool
    playBlockDone(unitIndex = 1) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      const freq = notes[Math.min(2, Math.max(0, unitIndex - 1))];
      this._marimbaNote(freq, now, 0.14, 0.11, 'sine');
    }

    // Sparkling harmonic chime when a spool reaches 100% and clears!
    playSpoolComplete(combo = 1) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const semitoneShift = Math.min(combo - 1, 6);
      const mult = Math.pow(2, semitoneShift / 12);
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, idx) => {
        this._marimbaNote(f * mult, now + idx * 0.042, 0.28, 0.095, 'triangle');
      });
    }

    // Sparkle reveal chime for '?' mystery spools
    playReveal() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [660, 880, 1174.66].forEach((f, i) => {
        this._marimbaNote(f, now + i * 0.038, 0.18, 0.075, 'sine');
      });
    }

    // Dispenser tube eject pop
    playDispenser() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    // Metallic scissors double-snip for 一剪没
    playSnip() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [0, 0.11].forEach((offset) => {
        const bufferSize = Math.floor(ctx.sampleRate * 0.07);
        const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(3400, now + offset);
        filter.Q.setValueAtTime(3.2, now + offset);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.24, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now + offset);
      });
    }

    playUnlock() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [587.33, 783.99, 1046.5].forEach((f, i) => {
        this._marimbaNote(f, now + i * 0.055, 0.25, 0.1, 'triangle');
      });
    }

    playWin() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51];
      const times = [0, 0.09, 0.18, 0.27, 0.42, 0.52, 0.64];
      fanfare.forEach((f, i) => {
        this._marimbaNote(f, now + times[i], 0.4, 0.12, 'triangle');
      });
    }

    playLose() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [392.0, 369.99, 349.23, 311.13];
      notes.forEach((f, i) => {
        this._marimbaNote(f, now + i * 0.14, 0.3, 0.1, 'triangle');
      });
    }
  }

  global.YarnAudio = YarnAudio;
})(typeof window !== 'undefined' ? window : globalThis);
