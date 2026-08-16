/* =========================================================
 * util.js — 通用工具：数学、程序化噪声、Canvas 纹理等
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = {
    clamp(v, a, b) { return v < a ? a : (v > b ? b : v); },
    lerp(a, b, t) { return a + (b - a) * t; },
    damp(cur, target, lambda, dt) { return U.lerp(cur, target, 1 - Math.exp(-lambda * dt)); },
    rand(a, b) { return a + Math.random() * (b - a); },
    randInt(a, b) { return Math.floor(U.rand(a, b + 0.9999)); },
    pick(arr) { return arr[(Math.random() * arr.length) | 0]; },
    hasDOM() { return typeof document !== 'undefined' && document !== null && !!document.createElement; },
    easeOutQuad(t) { return 1 - (1 - t) * (1 - t); },
    easeInQuad(t) { return t * t; },
    smoothstep(a, b, x) { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },
    hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); },
    noise(x, z) {
      const xi = Math.floor(x), zi = Math.floor(z);
      const xf = x - xi, zf = z - zi;
      const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
      const a = U.hash(xi, zi), b = U.hash(xi + 1, zi);
      const c = U.hash(xi, zi + 1), d = U.hash(xi + 1, zi + 1);
      return U.lerp(U.lerp(a, b, u), U.lerp(c, d, u), v);
    },
    fbm(x, z, oct) {
      oct = oct || 4;
      let v = 0, amp = 0.5, f = 1;
      for (let i = 0; i < oct; i++) { v += U.noise(x * f, z * f) * amp; amp *= 0.5; f *= 2.03; }
      return v;
    },
    angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; },
    dampAngle(cur, target, lambda, dt) { return cur + U.angleDiff(target, cur) * Math.min(1, lambda * dt); },

    // ---- Canvas 纹理工具（仅浏览器环境）----
    makeCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    },
    canvasTexture(c) {
      const t = new THREE.CanvasTexture(c);
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    },
    radialTexture(size, inner, outer) {
      const c = U.makeCanvas(size, size);
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      return U.canvasTexture(c);
    },
    makeTextSprite(text, opts) {
      opts = opts || {};
      const fontSize = opts.fontSize || 30;
      const font = (opts.font || 'bold {s}px "Microsoft YaHei", "PingFang SC", sans-serif').replace('{s}', fontSize);
      const pad = 10;
      const c = U.makeCanvas(8, 8);
      const ctx = c.getContext('2d');
      ctx.font = font;
      const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
      const h = Math.ceil(fontSize * 1.5);
      c.width = w; c.height = h;
      const ctx2 = c.getContext('2d');
      ctx2.font = font;
      ctx2.textAlign = 'center';
      ctx2.textBaseline = 'middle';
      if (opts.strokeColor) { ctx2.lineWidth = opts.strokeWidth || 4; ctx2.strokeStyle = opts.strokeColor; ctx2.strokeText(text, w / 2, h / 2); }
      ctx2.fillStyle = opts.color || '#ffffff';
      ctx2.fillText(text, w / 2, h / 2);
      const tex = U.canvasTexture(c);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.scale.set(w * 0.016, h * 0.016, 1);
      return sp;
    },
    /* 确定性伪随机（mulberry32）：?seed=N 时替换 Math.random，用于截图 A/B 对比 */
    seededRandom(seed) {
      let a = seed >>> 0;
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    makeRingTexture(size, color) {
      const c = U.makeCanvas(size, size);
      const ctx = c.getContext('2d');
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, size * 0.08);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      return U.canvasTexture(c);
    },
    makeBarTexture(pct, w, h, fill) {
      const c = U.makeCanvas(w || 64, h || 8);
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = fill || '#59e04a';
      ctx.fillRect(1, 1, Math.max(1, (c.width - 2) * U.clamp(pct, 0, 1)), c.height - 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, c.width - 1, c.height - 1);
      return U.canvasTexture(c);
    }
  };
  WK.util = U;
})();
