/* =========================================================
 * settings.js — 视角/操作设置（可持久化到 localStorage）
 *   · 鼠标灵敏度、反转 X/Y 轴
 *   · 固定视角：关闭鼠标转向，保持当前视角方向
 *   · 镜头距离
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const DEFAULTS = {
    sens: 1.0,          // 灵敏度倍率 0.2 ~ 3.0
    invertX: false,     // 反转左右
    invertY: false,     // 反转上下
    fixedCamera: false, // 固定视角
    dist: 7.2,          // 镜头距离 4 ~ 12
    quality: 'auto',    // 画质：auto | high | medium | low
    bloomOn: true       // 泛光开关（关掉后画质分级不再开启 Bloom）
  };
  const LIMITS = {
    sens: [0.2, 3.0],
    dist: [4.0, 12.0]
  };

  class Settings {
    constructor() {
      this.values = Object.assign({}, DEFAULTS);
    }
    load() {
      if (!WK.util.hasDOM()) return;
      try {
        const raw = window.localStorage.getItem('wk-settings');
        if (raw) Object.assign(this.values, JSON.parse(raw));
      } catch (e) {}
    }
    save() {
      if (!WK.util.hasDOM()) return;
      try { window.localStorage.setItem('wk-settings', JSON.stringify(this.values)); } catch (e) {}
    }
    get(key) {
      return this.values[key] !== undefined ? this.values[key] : DEFAULTS[key];
    }
    set(key, v) {
      if (!(key in DEFAULTS)) return;
      if (LIMITS[key]) {
        v = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], v));
      }
      this.values[key] = v;
      this.save();
    }
    reset() {
      this.values = Object.assign({}, DEFAULTS);
      this.save();
    }
  }

  WK.Settings = Settings;

  /* ---------- 自定义按键（localStorage 持久化） ---------- */
  const KEY_DEFAULTS = {
    lightKey: 'KeyJ',
    heavyKey: 'KeyK',
    rollKey: 'ShiftLeft',
    jumpKey: 'Space',
    parryKey: 'KeyF',
    stanceKey: 'KeyX',
    lockKey: 'KeyQ',
    freezeKey: 'KeyC',
    cloneKey: 'KeyE',
    transformKey: 'KeyV',
    gourdKey: 'KeyR',
    treasureSwitchKey: 'KeyY',
    treasureUseKey: 'KeyT',
    codexKey: 'KeyG',
    minimapKey: 'KeyM',
    muteKey: 'KeyN',
    helpKey: 'KeyH',
    settingsKey: 'KeyO'
  };

  class KeyBinds {
    constructor() {
      this.keys = Object.assign({}, KEY_DEFAULTS);
    }
    load() {
      if (!WK.util.hasDOM()) return;
      try {
        const raw = window.localStorage.getItem('wk-keybinds');
        if (raw) Object.assign(this.keys, JSON.parse(raw));
      } catch (e) {}
    }
    save() {
      if (!WK.util.hasDOM()) return;
      try { window.localStorage.setItem('wk-keybinds', JSON.stringify(this.keys)); } catch (e) {}
    }
    get(name) { return this.keys[name] !== undefined ? this.keys[name] : KEY_DEFAULTS[name]; }
    set(name, code) {
      this.keys[name] = code;
      this.save();
    }
    reset() {
      this.keys = Object.assign({}, KEY_DEFAULTS);
      this.save();
    }
  }
  WK.KeyBinds = new KeyBinds();
})();
