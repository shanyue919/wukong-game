/* =========================================================
 * particles.js — 粒子系统（Points 实现，支持火花/尘土两类）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  class ParticleSystem {
    constructor(scene, max, size, color, opts) {
      opts = opts || {};
      this.max = max;
      this.scene = scene;
      this.pos = new Float32Array(max * 3);
      this.vel = new Float32Array(max * 3);
      this.life = new Float32Array(max);
      this.maxLife = new Float32Array(max);
      this.baseCol = new Float32Array(max * 3);
      this.col = new Float32Array(max * 3);
      this.grav = new Float32Array(max);
      this.drag = new Float32Array(max);
      this.cursor = 0;
      this.geo = new THREE.BufferGeometry();
      this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
      this.mat = new THREE.PointsMaterial({
        size: size,
        vertexColors: true,
        transparent: true,
        opacity: opts.opacity !== undefined ? opts.opacity : 0.95,
        depthWrite: false,
        blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        sizeAttenuation: true
      });
      this.points = new THREE.Points(this.geo, this.mat);
      this.points.frustumCulled = false;
      scene.add(this.points);
      this.defaultColor = color || new THREE.Color(0.8, 0.7, 0.55);
      this.defaultGrav = opts.grav !== undefined ? opts.grav : 9;
      this.scale = 1; // 画质分级粒子倍率
    }
    spawn(x, y, z, vx, vy, vz, life, color, grav, drag) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const i3 = i * 3;
      this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
      this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
      this.life[i] = life;
      this.maxLife[i] = life;
      const c = color || this.defaultColor;
      this.baseCol[i3] = c.r; this.baseCol[i3 + 1] = c.g; this.baseCol[i3 + 2] = c.b;
      this.col[i3] = c.r; this.col[i3 + 1] = c.g; this.col[i3 + 2] = c.b;
      this.grav[i] = grav !== undefined ? grav : this.defaultGrav;
      this.drag[i] = drag || 0;
    }
    burst(pos, color, count, speed, life, up, grav) {
      count = Math.max(1, Math.round(count * this.scale));
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const b = Math.random() * Math.PI - Math.PI / 2;
        const s = speed * (0.4 + Math.random() * 0.8);
        this.spawn(
          pos.x + (Math.random() - 0.5) * 0.4,
          pos.y + (Math.random() - 0.5) * 0.4,
          pos.z + (Math.random() - 0.5) * 0.4,
          Math.cos(a) * Math.cos(b) * s,
          Math.sin(b) * s + (up || 3),
          Math.sin(a) * Math.cos(b) * s,
          life * (0.6 + Math.random() * 0.7),
          color,
          grav
        );
      }
    }
    update(dt) {
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        const i3 = i * 3;
        if (this.life[i] <= 0) {
          this.pos[i3 + 1] = -9999;
          continue;
        }
        this.vel[i3 + 1] -= this.grav[i] * dt;
        const d = Math.max(0, 1 - this.drag[i] * dt);
        this.vel[i3] *= d; this.vel[i3 + 1] *= d; this.vel[i3 + 2] *= d;
        this.pos[i3] += this.vel[i3] * dt;
        this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
        this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
        const k = Math.max(0, this.life[i] / this.maxLife[i]);
        this.col[i3] = this.baseCol[i3] * k;
        this.col[i3 + 1] = this.baseCol[i3 + 1] * k;
        this.col[i3 + 2] = this.baseCol[i3 + 2] * k;
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
    }
  }
  WK.ParticleSystem = ParticleSystem;
})();
