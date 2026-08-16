/* =========================================================
 * main.js — 主循环 / 游戏状态机 / 相机 / 子系统装配
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.headless = !!opts.headless;
      this.state = 'menu';          // menu | playing | paused | dead
      this.time = 0;
      this.fps = 60;
      this.fpsTimer = 0;
      this.fpsFrames = 0;
      this.cameraYaw = opts.cameraYaw !== undefined ? opts.cameraYaw : -Math.PI / 2;
      this.cameraPitch = 0.36;
      this.shakeOffset = new THREE.Vector3();
      this._lockExitPending = false;
      this._lockExitTimer = null;
      // 性能监控 / 基准模式（F3 帧率表；?bench=1 输出基准数据到 DOM）
      this.fpsMeterOn = false;
      this.bench = { enabled: false, frames: 0, t0: 0, done: false, renderMsSum: 0 };
      // 画质分级（自动/高/中/低）：须在渲染器与场景构建前解析
      this.settings = new WK.Settings();
      this.settings.load();
      WK.KeyBinds.load();
      const qEarly = this.queryParams();
      if (qEarly.bench) this.bench.enabled = true;
      this.qualityTier = this.resolveQuality(qEarly, opts);
      this.bloom = null;

      // 战斗系统状态：时间缩放（子弹时间）、顿帧、锁定、投掷物
      this.timeScale = 1;
      this.slowT = 0;
      this.hitStopT = 0;
      this.lockTarget = null;
      this.lockReticle = null;
      this.projectiles = [];

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xa9c6d8);
      // 已取消场景灰雾：此前 ground fog 会在地面上形成大面积灰雾覆盖，现改用天空/远山做远景遮挡。
      this.scene.fog = null;
      this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 800);
      this.camera.position.set(0, 24, 28);

      if (!this.headless) {
        try {
          const QT = WK.CFG.quality[this.qualityTier] || WK.CFG.quality.medium;
          this.renderer = new THREE.WebGLRenderer({ antialias: QT.antialias, powerPreference: 'high-performance' });
          this.renderer.setPixelRatio(QT.pixelRatio);
          this.renderer.setSize(window.innerWidth, window.innerHeight);
          this.renderer.shadowMap.enabled = QT.shadow;
          this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
          this.renderer.toneMappingExposure = WK.CFG.bloomCfg.exposure;
          this.renderer.domElement.id = 'game-canvas';
          document.body.appendChild(this.renderer.domElement);
          // 软件渲染器（SwiftShader/llvmpipe）强制降级为低画质
          const gl = this.renderer.getContext();
          const gpu = String(gl && (gl.getParameter(gl.RENDERER) || '') || '').toLowerCase();
          if (gpu.indexOf('swiftshader') >= 0 || gpu.indexOf('llvmpipe') >= 0 || gpu.indexOf('software') >= 0) {
            if (this.qualityTier === 'auto') this.qualityTier = 'low';
          }
        } catch (e) {
          this.renderer = null;
          this.webglError = String((e && e.message) || e);
          const err = document.createElement('div');
          err.id = 'webgl-error';
          err.textContent = '浏览器不支持 WebGL 或初始化失败：' + this.webglError + '（请使用最新版 Chrome / Edge / Firefox）';
          document.body.appendChild(err);
        }
        // Bloom 后处理（按画质开启，设置面板可关闭）
        if (this.renderer) {
          const QT2 = WK.CFG.quality[this.qualityTier] || WK.CFG.quality.medium;
          if (QT2.bloom && this.settings.get('bloomOn') !== false) {
            const BC = WK.CFG.bloomCfg;
            this.bloom = new WK.Bloom(this.renderer, { strength: QT2.bloomStrength, threshold: BC.threshold, exposure: BC.exposure });
          }
        }
      }

      // 子系统装配（顺序敏感：world 依赖 scene，player 依赖 world）
      this.cheats = new WK.Cheats(this);
      this.world = new WK.World(this);
      this.combat = new WK.Combat(this);
      this.player = new WK.Player(this);
      this.spells = new WK.Spells(this);
      this.ui = new WK.UI(this);
      this.enemies = [];
      this.boss = null;
      this.currentRegion = 'huaguo';
      this.flags = { pansidongCleared: false, huoyanCleared: false };
      this.beadsCollected = 0;
      this.chestsOpened = 0;
      this.minimapOpen = false;
      this.codexOpen = false;
      this.codex = {};
      this.exp = 0;
      this.regionChangeCd = 0;
      this.shrineCd = 0;
      const qMid = this.queryParams();
      if (!qMid.noenemies) this.spawnEnemies(); // ?noenemies=1 跳过敌人生成（截图/基准 A/B 对比用）

      if (!this.headless) {
        this.ui.init();
        this.cheats.init();
        this.ui.syncState();
        if (this.renderer) {
          WK.input.attach(this.renderer.domElement);
          const self = this;
          WK.input.onLockChange = function (locked) { self.onLockChange(locked); };
          window.addEventListener('resize', function () { self.onResize(); });
          this.startLoop();
        }
        // 锁定标记（金色圆环）
        const tex = WK.util.makeRingTexture(64, '#ffd76a');
        this.lockReticle = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
        this.lockReticle.visible = false;
        this.scene.add(this.lockReticle);
        // 手机触屏控制
        this.touch = new WK.TouchControls(this);
        this.touch.init();
        // 点击面板外区域自动关闭面板（手机端友好）
        const self = this;
        const outsideClose = function (e) {
          const t = e.target;
          const inside = t && t.closest && (t.closest('#cheat-panel') || t.closest('#settings-panel') || t.closest('#tb-cheat') || t.closest('#tb-set'));
          if (inside) return;
          let changed = false;
          if (self.cheats.panelOpen) { self.cheats.togglePanel(false); changed = true; }
          if (self.ui.isSettingsOpen()) { self.ui.toggleSettingsPanel(false); changed = true; }
          if (changed && e.cancelable) e.preventDefault();
        };
        document.addEventListener('click', outsideClose);
        document.addEventListener('touchend', outsideClose);
      }

      // 调试参数：?autostart=1 直接开局（不抢指针）；?cheats=1 打开作弊面板；?help=1 打开帮助；?bench=1 基准模式
      const q = this.queryParams();
      if (q.autostart) this.startGame(false);
      if (q.cheats) this.cheats.togglePanel(true);
      if (q.help) this.ui.toggleHelp(true);
    }

    queryParams() {
      const out = {};
      if (!U.hasDOM() || !window.location || !window.location.search) return out;
      const s = window.location.search.replace(/^\?/, '');
      for (const pair of s.split('&')) {
        const kv = pair.split('=');
        if (kv[0]) out[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '1');
      }
      return out;
    }

    /* ---------- 画质分级 ---------- */
    resolveQuality(q, opts) {
      const valid = (v) => v === 'high' || v === 'medium' || v === 'low';
      if (opts && valid(opts.quality)) return opts.quality;
      if (q && valid(q.quality)) return q.quality;
      const saved = this.settings ? this.settings.get('quality') : 'auto';
      if (valid(saved)) return saved;
      if (!U.hasDOM()) return 'medium';
      return this.detectAutoQuality();
    }

    detectAutoQuality() {
      const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
      const mem = navigator.deviceMemory || 4;
      const cores = navigator.hardwareConcurrency || 4;
      const small = Math.min(window.innerWidth, window.innerHeight) < 520;
      if (touch || small) return (cores <= 4 || mem <= 4) ? 'low' : 'medium';
      return (cores >= 8 && mem >= 8) ? 'high' : 'medium';
    }

    applyQuality(tier) {
      const list = ['high', 'medium', 'low'];
      const t = tier === 'auto' ? (U.hasDOM() ? this.detectAutoQuality() : 'medium') : (list.indexOf(tier) >= 0 ? tier : 'medium');
      this.qualityTier = t;
      const QT = WK.CFG.quality[t];
      if (this.renderer) {
        this.renderer.setPixelRatio(QT.pixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = QT.shadow;
      }
      if (this.world && this.world.sun) this.world.sun.shadow.mapSize.set(QT.shadowSize, QT.shadowSize);
      if (this.world) {
        const systems = [this.world.dust, this.world.sparks, this.world.gore];
        for (const ps of systems) { if (ps) ps.scale = QT.particles; }
      }
      if (this.bloom) { this.bloom.dispose(); this.bloom = null; }
      const bloomWanted = QT.bloom && (this.settings ? this.settings.get('bloomOn') !== false : true);
      if (bloomWanted && this.renderer) {
        const BC = WK.CFG.bloomCfg;
        this.bloom = new WK.Bloom(this.renderer, { strength: QT.bloomStrength, threshold: BC.threshold, exposure: BC.exposure });
      }
      if (this.ui && this.ui.dom) this.ui.toast('画质：' + ({ high: '高', medium: '中', low: '低' }[t]) + '（草/碎石数量下次进入生效）');
    }

    /* ---------- 敌人出生（按区域刷新） ---------- */
    spawnEnemies() {
      this.spawnRegionEnemies(this.currentRegion);
    }

    spawnRegionEnemies(region) {
      const w = this.world;
      // 释放旧区域敌人
      for (const e of this.enemies) {
        if (e.root) this.scene.remove(e.root);
      }
      this.enemies = [];
      this.boss = null;

      const R = WK.CFG.world.regions;
      const cx = R[region].cx, cz = R[region].cz;
      const defs = {
        huaguo: [
          { type: 'wolf', count: 4, radius: 80 },
          { type: 'snake', count: 2, radius: 60 },
          { type: 'golem', count: 1, radius: 60 }
        ],
        pansidong: [
          { type: 'snake', count: 3, radius: 80 },
          { type: 'bat', count: 2, radius: 60 },
          { type: 'tiger', count: 1, radius: 60 }
        ],
        huoyan: [
          { type: 'bat', count: 2, radius: 60 },
          { type: 'bear', count: 1, radius: 60 },
          { type: 'wolf', count: 2, radius: 70 }
        ],
        shuilian: [
          { type: 'bull', count: 1, radius: 30 }
        ]
      };
      for (const def of (defs[region] || [])) {
        for (let i = 0; i < def.count; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = U.rand(def.radius * 0.3, def.radius);
          const x = cx + Math.sin(a) * r;
          const z = cz + Math.cos(a) * r;
          if (Math.abs(x) > WK.CFG.world.bounds - 10 || Math.abs(z) > WK.CFG.world.bounds - 10) continue;
          const pos = new THREE.Vector3(x, w.heightAt(x, z), z);
          if (def.type === 'wolf') this.enemies.push(new WK.WolfEnemy(this, pos, []));
          else if (def.type === 'snake') this.enemies.push(new WK.SnakeEnemy(this, pos, []));
          else if (def.type === 'bat') this.enemies.push(new WK.BatEnemy(this, pos, []));
          else if (def.type === 'tiger') this.enemies.push(new WK.TigerEnemy(this, pos, []));
          else if (def.type === 'bear') this.enemies.push(new WK.BearEnemy(this, pos, []));
          else if (def.type === 'golem') this.enemies.push(new WK.GolemEnemy(this, pos, []));
          else if (def.type === 'boss') {
            const boss = new WK.BossEnemy(this, pos, []);
            this.enemies.push(boss);
            this.boss = boss;
          } else if (def.type === 'bull') {
            const boss = new WK.BullBoss(this, pos, []);
            this.enemies.push(boss);
            this.boss = boss;
          } else if (def.type === 'baigu') {
            const boss = new WK.BoneBoss(this, pos, []);
            this.enemies.push(boss);
            this.boss = boss;
          } else if (def.type === 'huangfeng') {
            const boss = new WK.WindBoss(this, pos, []);
            this.enemies.push(boss);
            this.boss = boss;
          }
        }
      }
      if (this.world) this.world.setActiveRegion(region);
    }

    /* ---------- 状态切换 ---------- */
    startGame(requestLock) {
      if (this.state !== 'menu') return;
      this.state = 'playing';
      WK.input.flush();
      this.ui.syncState();
      WK.audio.ensure();
      if (requestLock !== false && !this.headless) {
        WK.input.requestLock();
        this.tryLockLandscape(); // 手机：尝试全屏 + 锁定横屏
      }
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.ui.syncState();
      if (!this.headless) {
        WK.input.exitLock();
        this._lockExitPending = true;
        const self = this;
        if (this._lockExitTimer) clearTimeout(this._lockExitTimer);
        this._lockExitTimer = setTimeout(function () { self._lockExitPending = false; }, 300);
      }
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      WK.input.flush();
      this.ui.syncState();
      if (!this.headless) {
        WK.input.requestLock();
        this.tryLockLandscape();
      }
    }

    /* ---------- 手机横屏：全屏 + 屏幕方向锁定（尽力而为） ---------- */
    tryLockLandscape() {
      if (!U.hasDOM()) return;
      if (!this.touch || !this.touch.active) return;
      const so = window.screen && window.screen.orientation;
      if (!so || !so.lock) return;
      const lock = () => {
        try {
          const p = so.lock('landscape');
          if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      };
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) {
        try {
          const p = el.requestFullscreen();
          if (p && p.then) { p.then(lock).catch(lock); } else { lock(); }
        } catch (e) { lock(); }
      } else {
        lock();
      }
    }

    onLockChange(locked) {
      if (!locked) {
        if (this._lockExitPending) { this._lockExitPending = false; return; }
        if (this.state === 'playing') this.pause();
      }
    }

    onPlayerDeath() {
      this.state = 'dead';
      this.ui.syncState();
      if (!this.headless) WK.input.exitLock();
    }

    respawn() {
      if (this.state !== 'dead') return;
      this.player.reset();
      this.state = 'playing';
      WK.input.flush();
      this.ui.syncState();
      if (!this.headless) WK.input.requestLock();
    }

    /* ---------- 全局按键 ---------- */
    handleGlobalKeys() {
      const input = WK.input;
      if (input.keyPressed('F1')) this.cheats.togglePanel();
      if (input.keyPressed('F3')) { this.fpsMeterOn = !this.fpsMeterOn; this.ui.toast('帧率显示：' + (this.fpsMeterOn ? '开' : '关')); }
      const KB = WK.KeyBinds;
      if (input.keyPressed(KB.get('helpKey'))) this.ui.toggleHelp();
      if (input.keyPressed(KB.get('minimapKey'))) { this.minimapOpen = !this.minimapOpen; this.ui.toggleMinimap(this.minimapOpen); }
      if (input.keyPressed(KB.get('codexKey'))) { this.codexOpen = !this.codexOpen; this.ui.toggleCodex(this.codexOpen); }
      if (input.keyPressed(KB.get('muteKey'))) { const m = WK.audio.toggleMute(); this.ui.toast(m ? '已静音' : '已取消静音'); }
      if (input.keyPressed(KB.get('lockKey'))) this.cycleLockTarget();
      if (input.keyPressed(KB.get('settingsKey'))) this.ui.toggleSettingsPanel();
      if (input.keyPressed(KB.get('gourdKey')) && this.state === 'dead') this.respawn();
      if (input.keyPressed('Escape')) {
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      for (let n = 0; n <= 9; n++) {
        const code = 'Digit' + n;
        if (input.keyPressed(code)) this.cheats.handleHotkey(code);
      }
    }

    /* ---------- 锁定系统（Q）---------- */
    cycleLockTarget() {
      const C = WK.CFG.lock;
      const p = this.player;
      const dist = (e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      const cands = this.enemies.filter(function (e) { return !e.dead && dist(e) < C.maxDist; });
      cands.sort(function (a, b) { return dist(a) - dist(b); });
      if (cands.length === 0) {
        if (this.lockTarget) { this.lockTarget = null; this.ui.toast('锁定解除'); }
        return;
      }
      if (!this.lockTarget || cands.indexOf(this.lockTarget) < 0) {
        this.lockTarget = cands[0];
      } else {
        const i = cands.indexOf(this.lockTarget);
        this.lockTarget = cands[(i + 1) % cands.length];
      }
      WK.audio.play('lockon');
      this.ui.toast('锁定：' + this.lockTarget.name());
    }

    updateLock(dt) {
      if (this.lockTarget && this.lockTarget.dead) this.lockTarget = null;
      if (this.lockReticle) {
        const t = this.lockTarget;
        if (t && !t.dead) {
          this.lockReticle.visible = true;
          const lockH = t.isBoss ? 4.4 : (t.type === 'wolf' ? 1.9 : 3.3);
          this.lockReticle.position.set(t.pos.x, t.pos.y + lockH, t.pos.z);
          const s = 1 + Math.sin(this.time * 6) * 0.08;
          this.lockReticle.scale.set(s, s, 1);
        } else {
          this.lockReticle.visible = false;
        }
      }
    }

    /* ---------- 手机辅助瞄准：攻击时自动锁定最近敌人 ---------- */
    autoLockMobile() {
      if (this.lockTarget && !this.lockTarget.dead) return;
      const p = this.player;
      let best = null, bestScore = Infinity;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 14) continue;
        const ang = Math.abs(U.angleDiff(Math.atan2(dx, dz), this.cameraYaw));
        const score = d + (ang > 1.0 ? 8 : 0); // 优先镜头前方
        if (score < bestScore) { bestScore = score; best = e; }
      }
      if (best) {
        this.lockTarget = best;
        this.ui.toast('自动锁定：' + best.name());
        WK.audio.play('lockon');
      }
    }

    /* ---------- 完美闪避：子弹时间 ---------- */
    triggerBulletTime() {
      this.slowT = WK.CFG.player.perfect.slowT;
      this.timeScale = WK.CFG.player.perfect.timeScale;
      WK.audio.play('perfect');
      this.ui.flashText('闪');
      this.ui.toast('完美闪避！');
      this.world.sparks.burst(new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.2, this.player.pos.z), new THREE.Color(1, 0.85, 0.4), 24, 5, 0.8, 1.5, 2);
      this.combat.addShake(0.2);
    }

    /* ---------- 区域传送 / 存档点 / 宝箱 / 佛珠 ---------- */
    regionUnlocked(to) {
      const need = WK.CFG.world.regions[to] && WK.CFG.world.regions[to].unlock;
      if (!need) return true;
      if (need === 'pansidong') return this.flags.pansidongCleared;
      if (need === 'huoyan') return this.flags.huoyanCleared;
      return true;
    }

    changeRegion(portal) {
      this.currentRegion = portal.to;
      this.player.pos.set(portal.targetX, this.world.heightAt(portal.targetX, portal.targetZ), portal.targetZ);
      this.player.vel.set(0, 0, 0);
      this.player.root.position.copy(this.player.pos);
      this.spawnRegionEnemies(this.currentRegion);
      this.world.setActiveRegion(this.currentRegion);
      this.ui.toast('进入：' + WK.CFG.world.regions[this.currentRegion].name);
      this.regionChangeCd = 1;
    }

    updateRegionInteractions(dt) {
      this.regionChangeCd = Math.max(0, this.regionChangeCd - dt);
      this.shrineCd = Math.max(0, this.shrineCd - dt);
      const p = this.player;
      // 传送门
      for (const pt of this.world.portals) {
        if (pt.from !== this.currentRegion) continue;
        const d = Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z);
        if (d < 3.5 && this.regionChangeCd <= 0) {
          if (!this.regionUnlocked(pt.to)) {
            const need = WK.CFG.world.regions[pt.to].unlock;
            const task = need === 'pansidong' ? '击败盘丝洞精英' : '击败火焰山 Boss';
            this.ui.toast('封印：需先' + task);
          } else {
            this.changeRegion(pt);
            return;
          }
        }
      }
      // 存档点：自动存档 + 回满酒葫芦
      for (const s of this.world.shrines) {
        if (s.region !== this.currentRegion) continue;
        const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        if (d < 3 && this.shrineCd <= 0) {
          this.shrineCd = 2;
          p.gourdCharges = WK.CFG.player.gourd.maxCharges;
          this.ui.toast('土地庙：已存档，酒葫芦补满');
          WK.audio.play('gourd');
        }
      }
      // 隐藏宝箱
      for (const c of this.world.chests) {
        if (c.region !== this.currentRegion || c.opened) continue;
        const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z);
        if (d < 2.5) {
          c.opened = true;
          c.mesh.visible = false;
          this.chestsOpened++;
          p.heal(20);
          this.ui.toast('打开宝箱！生命 +20');
          WK.audio.play('gourd');
        }
      }
      // 佛珠
      for (const b of this.world.beads) {
        if (b.taken) continue;
        const d = Math.hypot(p.pos.x - b.x, p.pos.z - b.z);
        if (d < 1.5) {
          b.taken = true;
          b.mesh.visible = false;
          this.beadsCollected++;
          this.ui.toast('获得佛珠（' + this.beadsCollected + '/' + WK.CFG.world.beadCount + '）');
          WK.audio.play('perfect');
        }
      }
    }

    /* ---------- 主更新 ---------- */
    update(dt) {
      this.time += dt;

      if (this.state === 'menu') {
        this.updateMenuCamera(dt);
        this.world.update(dt);
        WK.input.beginFrame(); // 帧末清空本帧已消费的按键事件
        return;
      }
      if (this.state === 'paused') { WK.input.beginFrame(); return; }

      // 子弹时间与顿帧：两者都作用于游戏世界，UI/相机保持实时
      if (this.slowT > 0) {
        this.slowT -= dt;
        if (this.slowT <= 0) this.slowT = 0;
      } else {
        this.timeScale = Math.min(1, this.timeScale + dt * 2.2);
      }
      let gdt = dt * this.timeScale;
      if (this.hitStopT > 0) {
        this.hitStopT -= dt;
        gdt *= 0.06;
      }

      this.handleGlobalKeys();
      this.updateLock(dt);
      this.player.update(gdt);
      this.updateRegionInteractions(dt);
      this.spells.update(gdt);
      for (const e of this.enemies) e.update(gdt);
      for (const pr of this.projectiles) pr.update(gdt);
      this.projectiles = this.projectiles.filter(function (pr) { return !pr.done; });
      this.combat.update(gdt);
      this.world.update(gdt);
      this.ui.update(dt);
      this.updateCamera(dt);
      WK.input.beginFrame();
    }

    /* ---------- 相机 ---------- */
    updateCamera(dt) {
      const C = WK.CFG.camera;
      const S = this.settings;
      const input = WK.input;
      const p = this.player;
      const t = this.lockTarget;
      const locked = !!(t && !t.dead);
      const fixed = S.get('fixedCamera');
      const ix = S.get('invertX') ? -1 : 1;
      const iy = S.get('invertY') ? -1 : 1;
      const sens = C.sens * S.get('sens');
      if (!fixed) {
        if (!locked) {
          // 标准方向：鼠标右移 → 视角右转（相机绕角色顺时针）
          this.cameraYaw -= input.mouseDX * sens * ix;
        }
        // 鼠标上移 → 视角抬升
        this.cameraPitch = U.clamp(this.cameraPitch + input.mouseDY * sens * iy, C.minPitch, C.maxPitch);
      }
      if (locked && !fixed) {
        // 锁定：视角自动朝向目标（镜头位于玩家背对目标一侧）
        const la = Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
        this.cameraYaw = U.dampAngle(this.cameraYaw, la, WK.CFG.lock.cameraSmooth, dt);
      }

      const dist = S.get('dist');
      const sinY = Math.sin(this.cameraYaw), cosY = Math.cos(this.cameraYaw);
      const sinP = Math.sin(this.cameraPitch), cosP = Math.cos(this.cameraPitch);
      // 相机位于角色背后（-朝向方向），俯仰抬升
      const target = new THREE.Vector3(
        p.pos.x - sinY * cosP * dist,
        p.pos.y + C.height + sinP * dist,
        p.pos.z - cosY * cosP * dist
      );
      // 碰撞拉近
      const head = new THREE.Vector3(p.pos.x, p.pos.y + 1.7, p.pos.z);
      if (this.world.rayBlocked(head.x, head.y, head.z, target.x, target.y, target.z, 0.4)) {
        let ok = false;
        for (let k = 10; k >= 1; k--) {
          const t = k / 10;
          const cx = U.lerp(head.x, target.x, t), cy = U.lerp(head.y, target.y, t), cz = U.lerp(head.z, target.z, t);
          if (!this.world.rayBlocked(head.x, head.y, head.z, cx, cy, cz, 0.4)) { target.set(cx, cy, cz); ok = true; break; }
        }
        if (!ok) target.copy(head);
      }
      const k = Math.min(1, C.smooth * dt);
      this.camera.position.lerp(target, k);
      this.combat.shakeOffset(this.shakeOffset);
      this.camera.position.add(this.shakeOffset);
      this.camera.lookAt(p.pos.x, p.pos.y + 1.6, p.pos.z);

      // 太阳阴影跟随玩家（保证任何位置都有阴影）
      if (this.world.sun) {
        this.world.sun.position.set(p.pos.x + 40, 90, p.pos.z + 30);
        this.world.sun.target.position.set(p.pos.x, 0, p.pos.z);
        this.world.sun.target.updateMatrixWorld();
      }
    }

    updateMenuCamera(dt) {
      const p = this.player;
      const t = this.time;
      this.cameraYaw = -Math.PI / 2 + Math.sin(t * 0.12) * 0.85;
      const sinY = Math.sin(this.cameraYaw), cosY = Math.cos(this.cameraYaw);
      const target = new THREE.Vector3(p.pos.x - sinY * 10.5, p.pos.y + 5 + Math.sin(t * 0.2) * 0.8, p.pos.z - cosY * 10.5);
      this.camera.position.lerp(target, Math.min(1, 3 * dt));
      this.camera.lookAt(p.pos.x, p.pos.y + 1.5, p.pos.z);
    }

    /* ---------- 渲染循环 ---------- */
    startLoop() {
      const self = this;
      let last = 0;
      // 单帧推进：update + render + 基准统计（真实时间用 Date.now，不受虚拟时钟影响）
      const tick = (dt) => {
        self.fpsFrames++;
        self.fpsTimer += dt;
        if (self.fpsTimer >= 0.5) { self.fps = self.fpsFrames / self.fpsTimer; self.fpsFrames = 0; self.fpsTimer = 0; }
        try {
          self.update(dt);
          if (self.renderer) {
            const t0 = Date.now();
            if (self.bloom && self.bloom.enabled) self.bloom.render(self.scene, self.camera);
            else self.renderer.render(self.scene, self.camera);
            if (self.bench.enabled && !self.bench.done) self.bench.renderMsSum += (Date.now() - t0);
          }
        } catch (err) {
          if (!self._errSent) {
            self._errSent = true;
            try {
              const ei = new Image();
              ei.src = 'http://127.0.0.1:8080/__bench?probe=loop-error&msg=' + encodeURIComponent(String((err && err.message) || err).slice(0, 140));
            } catch (e7) {}
          }
        }
        if (self.bench.enabled && !self.bench.done) {
          self.bench.frames++;
          if (self.bench.frames === 1) self.bench.t0 = Date.now();
          if (self.bench.frames >= 360) {
            self.bench.done = true;
            const secs = (Date.now() - self.bench.t0) / 1000;
            const fps = secs > 0 ? 360 / secs : 0;
            const rms = self.bench.renderMsSum / self.bench.frames;
            const info = self.renderer ? self.renderer.info.render : { calls: 0, triangles: 0 };
            const txt = fps.toFixed(1) + ' fps | ' + rms.toFixed(1) + 'ms/render | ' + info.calls + ' draw | ' + Math.round(info.triangles / 1000) + 'k tri | q=' + self.qualityTier;
            document.title = 'BENCH ' + txt;
            const el = document.createElement('div');
            el.id = 'bench-result';
            el.textContent = txt;
            document.body.appendChild(el);
            // 基准数据信标：发往本地服务器（Image 信标无 CORS 限制，服务器记录到日志）
            try {
              const img = new Image();
              img.src = 'http://127.0.0.1:8080/__bench?fps=' + fps.toFixed(1) + '&rms=' + rms.toFixed(1) +
                '&draw=' + info.calls + '&tri=' + Math.round(info.triangles / 1000) + '&q=' + self.qualityTier;
            } catch (e2) {}
          }
        }
      };
      if (self.bench.enabled) {
        // 基准模式：setTimeout 驱动（虚拟时间下确定性推进；--screenshot 模式下 RAF 只触发一次）
        // 16ms 步进 = 60fps 名义节奏：fps 反映"能否持续 60 帧"，rms 反映真实单帧渲染开销
        const benchLoop = () => { tick(1 / 60); setTimeout(benchLoop, 16); };
        setTimeout(benchLoop, 16);
      } else {
        const loop = (t) => {
          requestAnimationFrame(loop);
          let dt = (t - last) / 1000;
          last = t;
          if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
          if (dt > 0.05) dt = 0.05;
          tick(dt);
        };
        requestAnimationFrame(loop);
      }
    }

    onResize() {
      if (!this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.bloom) this.bloom.setSize(window.innerWidth, window.innerHeight);
    }

    /* ---------- 测试辅助 ---------- */
    debugSpawnEnemy(type, x, z) {
      const pos = new THREE.Vector3(x, this.world.heightAt(x, z), z);
      let e;
      if (type === 'wolf') e = new WK.WolfEnemy(this, pos, []);
      else if (type === 'snake') e = new WK.SnakeEnemy(this, pos, []);
      else if (type === 'bat') e = new WK.BatEnemy(this, pos, []);
      else if (type === 'tiger') e = new WK.TigerEnemy(this, pos, []);
      else if (type === 'bear') e = new WK.BearEnemy(this, pos, []);
      else if (type === 'golem') e = new WK.GolemEnemy(this, pos, []);
      else if (type === 'boss') { e = new WK.BossEnemy(this, pos, []); this.boss = e; }
      else if (type === 'bull') { e = new WK.BullBoss(this, pos, []); this.boss = e; }
      else if (type === 'baigu') { e = new WK.BoneBoss(this, pos, []); this.boss = e; }
      else if (type === 'huangfeng') { e = new WK.WindBoss(this, pos, []); this.boss = e; }
      else e = new WK.WolfEnemy(this, pos, []);
      this.enemies.push(e);
      return e;
    }
  }

  WK.Game = Game;

  /* ---------- 无头模式（Node 冒烟测试用）---------- */
  WK.createHeadlessGame = function (opts) {
    return new Game(Object.assign({ headless: true }, opts || {}));
  };

  /* ---------- 浏览器启动 ---------- */
  WK.boot = function () {
    if (!U.hasDOM()) return;
    try {
      // 确定性种子：?seed=N 使程序化世界完全可复现（截图 A/B 对比用）
      const sm = /[?&]seed=(\d+)/.exec(window.location.search);
      if (sm) Math.random = WK.util.seededRandom(parseInt(sm[1], 10) || 1);
      window.WK.game = new WK.Game();
    } catch (e) {
      console.error(e);
      const err = document.createElement('div');
      err.id = 'webgl-error';
      err.textContent = '游戏初始化失败：' + (e && e.message);
      document.body.appendChild(err);
    }
  };

  if (U.hasDOM()) {
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', WK.boot);
    } else {
      WK.boot();
    }
  }
})();
