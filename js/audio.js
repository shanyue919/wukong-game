/* =========================================================
 * audio.js — 程序化音效（WebAudio 振荡器/噪声合成，无外部素材）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  class AudioFX {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.ambientGain = null;
    }
    ensure() {
      if (!this.ctx && WK.util.hasDOM()) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.5;
          this.master.connect(this.ctx.destination);
          this.startAmbient();
        } catch (e) { this.ctx = null; }
      }
      if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
      return this.ctx;
    }
    startAmbient() {
      try {
        const ctx = this.ctx;
        const len = ctx.sampleRate * 4;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf; src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.6;
        const g = ctx.createGain(); g.gain.value = 0.045;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
        const lg = ctx.createGain(); lg.gain.value = 0.022;
        lfo.connect(lg); lg.connect(g.gain);
        src.connect(bp); bp.connect(g); g.connect(this.master);
        src.start(); lfo.start();
        this.ambientGain = g;
      } catch (e) {}
    }
    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
      return this.muted;
    }
    _tone(freq, dur, type, vol, freqEnd) {
      try {
        const ctx = this.ctx;
        const o = ctx.createOscillator();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, ctx.currentTime);
        if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), ctx.currentTime + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        o.connect(g); g.connect(this.master);
        o.start(); o.stop(ctx.currentTime + dur + 0.02);
      } catch (e) {}
    }
    _noise(dur, vol, freq, q, freqEnd) {
      try {
        const ctx = this.ctx;
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.setValueAtTime(freq, ctx.currentTime); f.Q.value = q || 1;
        if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), ctx.currentTime + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        src.connect(f); f.connect(g); g.connect(this.master);
        src.start(); src.stop(ctx.currentTime + dur + 0.02);
      } catch (e) {}
    }
    play(name) {
      if (!this.ensure() || this.muted) return;
      switch (name) {
        case 'hit':      this._noise(0.1, 0.45, 1600, 0.8, 300); this._tone(180, 0.09, 'square', 0.16, 90); break;
        case 'heavyHit': this._noise(0.22, 0.65, 900, 1, 120); this._tone(120, 0.2, 'sine', 0.45, 50); break;
        case 'slam':     this._noise(0.35, 0.75, 400, 0.7, 80); this._tone(70, 0.3, 'sine', 0.5, 40); break;
        case 'whoosh':   this._noise(0.16, 0.22, 2400, 1.6, 500); break;
        case 'block':    this._tone(520, 0.08, 'triangle', 0.18, 260); break;
        case 'freeze':   this._tone(880, 0.5, 'sine', 0.22, 1320); this._tone(1320, 0.6, 'sine', 0.18, 1760); this._noise(0.4, 0.1, 4000, 3, 2000); break;
        case 'clone':    this._tone(660, 0.3, 'sine', 0.18, 990); this._tone(990, 0.4, 'sine', 0.16, 1320); break;
        case 'deny':     this._tone(220, 0.15, 'square', 0.14, 180); break;
        case 'jump':     this._tone(300, 0.12, 'sine', 0.1, 500); break;
        case 'land':     this._noise(0.08, 0.22, 300, 1); break;
        case 'playerHurt': this._noise(0.25, 0.45, 500, 0.8, 150); this._tone(140, 0.2, 'sawtooth', 0.18, 70); break;
        case 'enemyDie': this._tone(200, 0.5, 'sawtooth', 0.22, 45); this._noise(0.4, 0.3, 800, 0.6, 100); break;
        case 'growl':    this._tone(85, 0.5, 'sawtooth', 0.25, 60); this._tone(120, 0.5, 'square', 0.1, 80); break;
        case 'uiToggle': this._tone(600, 0.05, 'square', 0.07, 700); break;
        case 'death':    this._tone(300, 1.2, 'sine', 0.28, 60); break;
        case 'perfect':  this._tone(1320, 0.22, 'sine', 0.2, 1760); this._tone(1760, 0.5, 'sine', 0.18, 2640); break;
        case 'reflect':  this._tone(1100, 0.12, 'triangle', 0.24, 1500); this._noise(0.08, 0.14, 3000, 2, 1200); break;
        case 'charge':   this._tone(220, 0.3, 'sine', 0.14, 660); break;
        case 'lockon':   this._tone(880, 0.06, 'square', 0.09, 990); break;
        case 'rockThrow': this._noise(0.35, 0.28, 500, 0.7, 1600); this._tone(140, 0.3, 'sawtooth', 0.11, 90); break;
        case 'heal':      this._tone(660, 0.22, 'sine', 0.11, 880); this._tone(880, 0.3, 'sine', 0.09, 1320); break;
        case 'stance':    this._tone(520, 0.06, 'square', 0.08, 620); this._tone(780, 0.07, 'square', 0.06, 880); break;
        case 'launch':    this._noise(0.3, 0.25, 1800, 1.2, 2600); this._tone(240, 0.28, 'sine', 0.16, 900); break;
        case 'shockwave': this._noise(0.5, 0.75, 260, 0.6, 60); this._tone(60, 0.5, 'sine', 0.55, 35); break;
        case 'guardBreak': this._noise(0.2, 0.55, 2600, 1.5, 900); this._tone(1100, 0.15, 'square', 0.18, 400); break;
        case 'momentum':  this._tone(880, 0.16, 'sine', 0.16, 1170); this._tone(1170, 0.28, 'sine', 0.14, 1560); break;
        case 'vault':     this._noise(0.3, 0.3, 900, 1, 2600); this._tone(300, 0.25, 'sine', 0.14, 700); break;
        case 'parry':     this._noise(0.08, 0.4, 3500, 2, 1400); this._tone(1200, 0.12, 'square', 0.22, 500); break;
        case 'gourd':     this._tone(520, 0.15, 'sine', 0.18, 780); this._tone(780, 0.25, 'sine', 0.16, 1040); break;
        case 'execute':   this._noise(0.3, 0.7, 1200, 1.5, 200); this._tone(200, 0.4, 'sawtooth', 0.3, 50); break;
        case 'transform': this._noise(0.6, 0.8, 180, 0.8, 60); this._tone(80, 0.6, 'sawtooth', 0.35, 40); break;
        case 'transformEnd': this._tone(400, 0.3, 'sine', 0.2, 120); break;
        case 'fan':       this._noise(0.5, 0.5, 700, 1.2, 100); this._tone(200, 0.4, 'sine', 0.2, 60); break;
        case 'pearl':     this._tone(900, 0.3, 'sine', 0.16, 1400); this._tone(1400, 0.4, 'sine', 0.14, 1800); break;
      }
    }
  }
  WK.audio = new AudioFX();
})();
