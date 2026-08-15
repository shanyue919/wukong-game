/* =========================================================
 * cheat.js — 作弊/开发者模式（重点功能）
 *   · F1 呼出/隐藏面板
 *   · 10 项开关，状态实时显示（开/关），切换立即生效
 *   · 全部默认关闭；面板内可用数字键 1-0 快捷切换
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';

  const DEFS = [
    { id: 'invincible',     label: '无敌',         desc: '受到任何攻击不掉血',            hotkey: 'Digit1' },
    { id: 'infiniteHealth', label: '无限生命',     desc: '生命值锁定满值，不会死亡',      hotkey: 'Digit2' },
    { id: 'infiniteMana',   label: '无限法力',     desc: '法力锁定满值，施法不消耗',      hotkey: 'Digit3' },
    { id: 'oneHit',         label: '一击必杀',     desc: '所有攻击直接秒杀敌人',          hotkey: 'Digit4' },
    { id: 'noclip',         label: '穿墙',         desc: '穿越树木、岩石与洞壁',          hotkey: 'Digit5' },
    { id: 'fly',            label: '飞行模式',     desc: '无视重力（空格升 / Ctrl 降）',  hotkey: 'Digit6' },
    { id: 'speed2',         label: '加速 x2',      desc: '移动速度翻倍',                  hotkey: 'Digit7' },
    { id: 'speed5',         label: '加速 x5',      desc: '移动速度五倍（与 x2 取最高）',  hotkey: 'Digit8' },
    { id: 'infiniteJump',   label: '无限跳跃',     desc: '可无限次空中跳跃',              hotkey: 'Digit9' },
    { id: 'noCooldown',     label: '技能无冷却',   desc: '法术/重击/翻滚/棍花均无冷却',    hotkey: 'Digit0' }
  ];

  class Cheats {
    constructor(game) {
      this.game = game;
      this.defs = DEFS.map(function (d) { return Object.assign({}, d, { on: false }); });
      this.panelOpen = false;
      this.panelEl = null;
      this.rows = {};
    }

    isOn(id) {
      for (const d of this.defs) if (d.id === id) return d.on;
      return false;
    }

    set(id, on, opts) {
      opts = opts || {};
      for (const d of this.defs) {
        if (d.id !== id) continue;
        if (d.on === on) return;
        d.on = on;
        this.syncRow(d);
        if (!opts.quiet) {
          this.game.ui.toast((on ? '已开启：' : '已关闭：') + d.label);
          WK.audio.play('uiToggle');
        }
        if (this.game.ui) this.game.ui.onCheatChanged(d);
        return;
      }
    }

    toggle(id) {
      for (const d of this.defs) if (d.id === id) { this.set(id, !d.on); return; }
    }

    speedMultiplier() {
      let m = 1;
      if (this.isOn('speed2')) m = 2;
      if (this.isOn('speed5')) m = Math.max(m, 5);
      return m;
    }

    activeList() { return this.defs.filter(function (d) { return d.on; }); }

    resetAll() {
      let any = false;
      for (const d of this.defs) if (d.on) { d.on = false; this.syncRow(d); any = true; }
      if (any) this.game.ui.toast('全部作弊已关闭');
      else this.game.ui.toast('当前没有开启的作弊项');
      if (this.game.ui) this.game.ui.onCheatChanged(null);
    }

    /* ---------- 面板 ---------- */
    init() {
      if (!WK.util.hasDOM()) return;
      const self = this;
      const panel = document.createElement('div');
      panel.id = 'cheat-panel';
      panel.innerHTML =
        '<button class="panel-close" id="cp-close" title="关闭">&#10005;</button>' +
        '<div class="cp-title">开发者面板 <span class="cp-sub">F1 开关 · 数字键 1-0 快捷切换</span></div>' +
        '<div class="cp-rows"></div>' +
        '<button class="cp-reset" id="cp-reset">全部关闭</button>' +
        '<div class="cp-note">作弊功能默认全部关闭，开启后立即生效。</div>';
      document.body.appendChild(panel);
      this.panelEl = panel;
      panel.querySelector('#cp-close').addEventListener('click', function () { self.togglePanel(false); });
      const rowsEl = panel.querySelector('.cp-rows');
      for (const d of this.defs) {
        const row = document.createElement('button');
        row.className = 'cheat-row';
        row.innerHTML =
          '<span class="cr-left"><span class="cr-label">' + d.label + '</span>' +
          '<span class="cr-desc">' + d.desc + '</span></span>' +
          '<span class="cheat-status off" data-id="' + d.id + '">关</span>';
        row.addEventListener('click', function () { self.toggle(d.id); });
        rowsEl.appendChild(row);
        this.rows[d.id] = row.querySelector('.cheat-status');
      }
      panel.querySelector('#cp-reset').addEventListener('click', function () { self.resetAll(); });
    }

    togglePanel(force) {
      this.panelOpen = (force !== undefined) ? !!force : !this.panelOpen;
      if (this.panelEl) this.panelEl.classList.toggle('open', this.panelOpen);
      WK.audio.play('uiToggle');
    }

    handleHotkey(code) {
      if (!this.panelOpen) return false;
      for (const d of this.defs) {
        if (d.hotkey === code) { this.toggle(d.id); return true; }
      }
      return false;
    }

    syncRow(d) {
      const el = this.rows[d.id];
      if (!el) return;
      el.textContent = d.on ? '开' : '关';
      el.className = 'cheat-status ' + (d.on ? 'on' : 'off');
    }
  }

  WK.Cheats = Cheats;
})();
