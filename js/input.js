/* =========================================================
 * input.js — 键盘/鼠标输入与指针锁定（含无 DOM 测试模拟接口）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  class Input {
    constructor() {
      this.keys = new Set();
      this.pressed = new Set();
      this.released = new Set();
      this.buttons = { 0: false, 1: false, 2: false };
      this.buttonPressed = new Set();
      this.buttonReleased = new Set();
      this.mouseDX = 0;
      this.mouseDY = 0;
      this.pointerLocked = false;
      this.fallbackLook = false;
      this.virtualMove = null; // 触屏虚拟摇杆 {fx, fz}
      this._rbDown = false;
      this._rbMoved = 0;
      this.attached = false;
      this.canvas = null;
      this.onLockChange = null;
    }
    attach(canvas) {
      if (!WK.util.hasDOM() || this.attached) return;
      this.attached = true;
      this.canvas = canvas;
      const self = this;
      window.addEventListener('keydown', function (e) { self._key(e, true); });
      window.addEventListener('keyup', function (e) { self._key(e, false); });
      window.addEventListener('mousemove', function (e) { self._mouse(e); });
      window.addEventListener('mousedown', function (e) { self._down(e); });
      window.addEventListener('mouseup', function (e) { self._up(e); });
      window.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      document.addEventListener('pointerlockchange', function () {
        self.pointerLocked = document.pointerLockElement === canvas;
        if (self.onLockChange) self.onLockChange(self.pointerLocked);
      });
      document.addEventListener('pointerlockerror', function () { self.fallbackLook = true; });
    }
    _key(e, down) {
      const code = e.code || '';
      if (e.repeat) { e.preventDefault(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F1'].indexOf(code) >= 0) e.preventDefault();
      if (down) {
        if (!this.keys.has(code)) { this.keys.add(code); this.pressed.add(code); }
      } else {
        this.keys.delete(code);
        this.released.add(code);
      }
    }
    _mouse(e) {
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
      if (this._rbDown) this._rbMoved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    }
    _down(e) {
      const b = e.button;
      this.buttons[b] = true;
      if (b === 2) { this._rbDown = true; this._rbMoved = 0; }
      if (b === 0 || (b === 2 && this.pointerLocked)) this.buttonPressed.add(b);
    }
    _up(e) {
      const b = e.button;
      this.buttons[b] = false;
      this.buttonReleased.add(b);
      if (b === 2) {
        if (this._rbMoved < 5) this.buttonPressed.add(2); // 未拖动视为重击点击
        this._rbDown = false;
      }
    }
    beginFrame() {
      this.pressed.clear();
      this.released.clear();
      this.buttonPressed.clear();
      this.buttonReleased.clear();
      this.mouseDX = 0;
      this.mouseDY = 0;
    }
    flush() {
      this.keys.clear();
      this.beginFrame();
      this.buttons[0] = this.buttons[1] = this.buttons[2] = false;
    }
    key(code) { return this.keys.has(code); }
    keyPressed(code) { return this.pressed.has(code); }
      consumePressed(code) { return this.pressed.delete(code); }
    btn(button) { return !!this.buttons[button]; }
    btnPressed(button) { return this.buttonPressed.has(button); }
    requestLock() {
      if (this.canvas && this.canvas.requestPointerLock) {
        try {
          const p = this.canvas.requestPointerLock();
          if (p && p.catch) p.catch(function () { this.fallbackLook = true; }.bind(this));
        } catch (err) { this.fallbackLook = true; }
      }
    }
    exitLock() {
      if (typeof document !== 'undefined' && document && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch (e) {}
      }
    }
    // ---- 测试辅助（无 DOM 环境模拟输入）----
    simulateKey(code, down) {
      if (down) {
        if (!this.keys.has(code)) { this.keys.add(code); this.pressed.add(code); }
      } else {
        this.keys.delete(code);
        this.released.add(code);
      }
    }
    simulateButton(b, down) {
      if (down) { this.buttons[b] = true; this.buttonPressed.add(b); }
      else { this.buttons[b] = false; this.buttonReleased.add(b); }
    }
    simulateLook(dx, dy) {
      this.mouseDX += dx;
      this.mouseDY += dy;
    }
    setVirtualMove(fx, fz) {
      if (Math.abs(fx) < 0.05 && Math.abs(fz) < 0.05) this.virtualMove = null;
      else this.virtualMove = { fx, fz };
    }
  }
  WK.input = new Input();
})();
