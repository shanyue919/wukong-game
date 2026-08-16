/* =========================================================
 * touch.js — 手机触屏适配（自动检测触摸设备）
 *   · 左半屏：虚拟摇杆移动（动态原点）
 *   · 右半屏：拖动转视角
 *   · 右侧按钮：攻击/重击(按住蓄力)/闪避/跳跃/棍花/锁定/
 *     定身/分身/调息，顶部：暂停/作弊/设置
 *   · 攻击键按下时自动锁定最近敌人（辅助瞄准）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  class TouchControls {
    constructor(game) {
      this.game = game;
      this.active = false;
      this.dom = null;
      this.joyId = null;
      this.joyOrigin = { x: 0, y: 0 };
      this.camId = null;
      this.camLast = { x: 0, y: 0 };
      this.hintTimer = null;
      this.editMode = false;
      this.editDrag = null;
    }

    isTouchDevice() {
      if (!U.hasDOM()) return false;
      return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    }

    loadLayout() {
      try {
        return JSON.parse(window.localStorage.getItem('wk-touch-layout') || '{}');
      } catch (e) { return {}; }
    }

    saveLayout() {
      const layout = {};
      const btns = this.dom.layer.querySelectorAll('.tbtn');
      for (const el of btns) {
        const r = el.getBoundingClientRect();
        layout[el.id] = { left: Math.round(r.left), top: Math.round(r.top) };
      }
      try { window.localStorage.setItem('wk-touch-layout', JSON.stringify(layout)); } catch (e) {}
    }

    applyLayout() {
      const layout = this.loadLayout();
      const btns = this.dom.layer.querySelectorAll('.tbtn');
      for (const el of btns) {
        const p = layout[el.id];
        if (p) {
          el.style.left = p.left + 'px';
          el.style.top = p.top + 'px';
          el.style.right = 'auto';
          el.style.bottom = 'auto';
        }
      }
    }

    toggleLayout() {
      this.editMode = !this.editMode;
      this.dom.layer.classList.toggle('layout-edit', this.editMode);
      const hint = this.dom.layer.querySelector('#touch-hint');
      if (hint) hint.textContent = this.editMode ? '拖动按钮调整位置，再次点「排」完成' : '触屏模式：左侧拖动 = 移动 · 右侧拖动 = 视角';
      if (!this.editMode) this.saveLayout();
    }

    startEditDrag(e, el) {
      const t = e.changedTouches[0];
      const r = el.getBoundingClientRect();
      this.editDrag = { el, startLeft: r.left, startTop: r.top, tx: t.clientX, ty: t.clientY };
    }

    endEditDrag() {
      this.editDrag = null;
    }

    init() {
      if (!U.hasDOM()) return;
      // 触屏设备自动启用；也可用 ?mobile=1 强制开启（调试/桌面预览）
      const forced = this.game.queryParams().mobile === '1' || this.game.queryParams().mobile === 'true';
      if (!this.isTouchDevice() && !forced) return;
      this.active = true;
      document.body.classList.add('touch-mode');
      const input = WK.input;
      const game = this.game;

      const layer = document.createElement('div');
      layer.id = 'touch-layer';
      layer.innerHTML =
        '<div id="joy-base"><div id="joy-knob"></div></div>' +
        '<button class="tbtn small" id="tb-pause">II</button>' +
        '<button class="tbtn small" id="tb-cheat">F1</button>' +
        '<button class="tbtn small" id="tb-set">&#9881;</button>' +
        '<button class="tbtn small" id="tb-layout">排</button>' +
        '<button class="tbtn small" id="tb-codex">图</button>' +
        '<button class="tbtn" id="tb-light">攻</button>' +
        '<button class="tbtn" id="tb-heavy">重</button>' +
        '<button class="tbtn" id="tb-roll">闪</button>' +
        '<button class="tbtn" id="tb-jump">跳</button>' +
        '<button class="tbtn" id="tb-parry">铁</button>' +
        '<button class="tbtn" id="tb-lock">锁</button>' +
        '<button class="tbtn" id="tb-stance">式</button>' +
        '<button class="tbtn" id="tb-spell1">定</button>' +
        '<button class="tbtn" id="tb-spell2">分</button>' +
        '<button class="tbtn" id="tb-heal">酒</button>' +
        '<button class="tbtn small" id="tb-transform">变</button>' +
        '<button class="tbtn small" id="tb-treasure">换</button>' +
        '<button class="tbtn" id="tb-treasure-use">宝</button>' +
        '<div id="touch-hint">触屏模式：左侧拖动 = 移动 · 右侧拖动 = 视角</div>';
      document.body.appendChild(layer);
      this.dom = { layer, joyBase: layer.querySelector('#joy-base'), joyKnob: layer.querySelector('#joy-knob') };
      this.applyLayout();

      // ---- 按钮（touchstart 按下 / touchend 松开，阻止冒泡到摇杆/视角层）----
      const bindBtn = (id, downFn, upFn) => {
        const el = layer.querySelector(id);
        const prevent = (e) => { e.preventDefault(); e.stopPropagation(); };
        el.addEventListener('touchstart', (e) => {
          prevent(e);
          if (this.editMode && id !== '#tb-layout') {
            this.startEditDrag(e, el);
            return;
          }
          downFn();
        }, { passive: false });
        el.addEventListener('touchend', (e) => {
          prevent(e);
          if (this.editDrag && this.editDrag.el === el) { this.endEditDrag(); return; }
          if (upFn) upFn();
        });
        el.addEventListener('touchcancel', (e) => {
          prevent(e);
          if (this.editDrag && this.editDrag.el === el) { this.endEditDrag(); return; }
          if (upFn) upFn();
        });
      };
      bindBtn('#tb-light', () => { game.autoLockMobile(); input.simulateButton(0, true); }, () => input.simulateButton(0, false));
      bindBtn('#tb-heavy', () => { game.autoLockMobile(); input.simulateButton(2, true); }, () => input.simulateButton(2, false));
      bindBtn('#tb-roll', () => input.simulateKey('ShiftLeft', true), () => input.simulateKey('ShiftLeft', false));
      bindBtn('#tb-jump', () => input.simulateKey('Space', true), () => input.simulateKey('Space', false));
      bindBtn('#tb-parry', () => input.simulateKey('KeyF', true), () => input.simulateKey('KeyF', false));
      bindBtn('#tb-lock', () => input.simulateKey('KeyQ', true), () => input.simulateKey('KeyQ', false));
      bindBtn('#tb-stance', () => input.simulateKey('KeyX', true), () => input.simulateKey('KeyX', false));
      bindBtn('#tb-spell1', () => input.simulateKey('KeyC', true), () => input.simulateKey('KeyC', false));
      bindBtn('#tb-spell2', () => input.simulateKey('KeyE', true), () => input.simulateKey('KeyE', false));
      bindBtn('#tb-heal', () => input.simulateKey('KeyR', true), () => input.simulateKey('KeyR', false));
      bindBtn('#tb-pause', () => {
        if (game.state === 'playing') game.pause();
        else if (game.state === 'paused') game.resume();
      });
      bindBtn('#tb-cheat', () => game.cheats.togglePanel());
      bindBtn('#tb-set', () => game.ui.toggleSettingsPanel());
        bindBtn('#tb-transform', () => input.simulateKey('KeyV', true), () => input.simulateKey('KeyV', false));
        bindBtn('#tb-treasure', () => input.simulateKey('KeyY', true), () => input.simulateKey('KeyY', false));
        bindBtn('#tb-treasure-use', () => input.simulateKey('KeyT', true), () => input.simulateKey('KeyT', false));
        bindBtn('#tb-layout', () => this.toggleLayout(), null);
        bindBtn('#tb-codex', () => input.simulateKey('KeyG', true), () => input.simulateKey('KeyG', false));

      // ---- 摇杆 + 视角（多点触控，按 identifier 跟踪）----
      layer.addEventListener('touchstart', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (this.joyId === null && t.clientX < window.innerWidth * 0.45) {
            this.joyId = t.identifier;
            this.joyOrigin = { x: t.clientX, y: t.clientY };
            this.dom.joyBase.style.display = 'block';
            this.dom.joyBase.style.left = (t.clientX - 65) + 'px';
            this.dom.joyBase.style.top = (t.clientY - 65) + 'px';
            this.dom.joyKnob.style.left = '37px';
            this.dom.joyKnob.style.top = '37px';
          } else if (this.camId === null) {
            this.camId = t.identifier;
            this.camLast = { x: t.clientX, y: t.clientY };
          }
        }
      }, { passive: false });

      layer.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (this.editDrag) {
          for (const t of e.changedTouches) {
            const d = this.editDrag;
            d.el.style.left = (d.startLeft + (t.clientX - d.tx)) + 'px';
            d.el.style.top = (d.startTop + (t.clientY - d.ty)) + 'px';
            d.el.style.right = 'auto';
            d.el.style.bottom = 'auto';
          }
          return;
        }
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyId) {
            let dx = t.clientX - this.joyOrigin.x;
            let dy = t.clientY - this.joyOrigin.y;
            const len = Math.hypot(dx, dy);
            const max = 52;
            if (len > max) { dx = dx / len * max; dy = dy / len * max; }
            this.dom.joyKnob.style.left = (37 + dx) + 'px';
            this.dom.joyKnob.style.top = (37 + dy) + 'px';
            input.setVirtualMove(dx / max, -dy / max); // 上推 = 前进
          } else if (t.identifier === this.camId) {
            const dx = t.clientX - this.camLast.x;
            const dy = t.clientY - this.camLast.y;
            this.camLast = { x: t.clientX, y: t.clientY };
            input.simulateLook(dx * 0.8, dy * 0.8);
          }
        }
      }, { passive: false });

      const endTouch = (e) => {
        e.preventDefault();
        if (this.editDrag) this.editDrag = null;
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyId) {
            this.joyId = null;
            this.dom.joyBase.style.display = 'none';
            input.setVirtualMove(0, 0);
          } else if (t.identifier === this.camId) {
            this.camId = null;
          }
        }
      };
      layer.addEventListener('touchend', endTouch, { passive: false });
      layer.addEventListener('touchcancel', endTouch, { passive: false });

      // 提示（6 秒后淡出）
      this.hintTimer = setTimeout(() => {
        const h = layer.querySelector('#touch-hint');
        if (h) h.style.opacity = '0';
      }, 6000);
    }
  }

  WK.TouchControls = TouchControls;
})();
