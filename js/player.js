/* =========================================================
 * player.js — 角色模块：孙悟空（程序化建模、第三人称移动、
 *             跳跃/二段跳、翻滚闪避（完美闪避·子弹时间·积攒棍势）、
 *             四段连击（末段挑空）、三种棍式（劈/戳/立，X 切换）、
 *             棍势驱动的强化重击、棍花格挡、调息回血、身体碰撞）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  /* ---------- 程序化悟空模型（玩家与金色分身共用）---------- */
  function buildMonkeyMesh(opts) {
    opts = opts || {};
    const gold = !!opts.gold;
    const mat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({
      color, roughness: gold ? 0.45 : 0.85, metalness: gold ? 0.35 : 0.05,
      transparent: !!gold, opacity: gold ? 0.72 : 1
    }, o || {}));
    const fur = mat(0x8a5a2e);
    const fur2 = mat(0x6e4522);
    const skin = mat(0xe8b88a);
    const goldM = mat(0xd9b23c, { metalness: 0.7, roughness: 0.35 });
    const red = mat(0x9e2b25);
    const dark = mat(0x2b2b33);

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // 腿
    const legGeo = new THREE.CapsuleGeometry(0.11, 0.5, 4, 8);
    const makeLeg = (sx) => {
      const g = new THREE.Group();
      g.position.set(sx * 0.16, 0.74, 0);
      const m = new THREE.Mesh(legGeo, dark);
      m.position.y = -0.3;
      g.add(m);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), dark);
      foot.position.set(0, -0.6, 0.07);
      g.add(foot);
      body.add(g);
      return g;
    };
    const legL = makeLeg(-1), legR = makeLeg(1);

    // 躯干
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.62, 10), fur);
    torso.position.y = 1.05;
    body.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), fur2);
    chest.position.set(0, 1.16, 0);
    chest.scale.set(1, 0.85, 0.9);
    body.add(chest);
    // 护心镜
    const plate = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), goldM);
    plate.position.set(0, 1.14, 0.2);
    plate.scale.set(1.1, 0.9, 0.35);
    body.add(plate);
    // 战裙
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.34, 10, 1, true), red);
    skirt.position.y = 0.74;
    skirt.material.side = THREE.DoubleSide;
    body.add(skirt);
    // 披风
    const cape = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.95, 10, 1, true), red.clone());
    cape.position.set(0, 1.28, -0.2);
    cape.rotation.x = Math.PI;
    cape.scale.set(1, 1, 0.55);
    cape.material.side = THREE.DoubleSide;
    body.add(cape);

    // 头
    const headG = new THREE.Group();
    headG.position.y = 1.54;
    body.add(headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), fur);
    headG.add(head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin);
    face.position.set(0, -0.02, 0.16);
    face.scale.set(0.9, 0.8, 0.5);
    headG.add(face);
    const eyeGeo = new THREE.SphereGeometry(0.035, 8, 6);
    const eyeM = gold ? mat(0xffd27a, { emissive: 0xffaa33, emissiveIntensity: 1.4 }) : mat(0x1a1a1a, { emissive: 0x221100 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeM);
    eyeL.position.set(-0.09, 0.07, 0.22);
    headG.add(eyeL);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.09;
    headG.add(eyeR);
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), fur2);
    earL.position.set(-0.2, 0.1, 0);
    headG.add(earL);
    const earR = earL.clone();
    earR.position.x = 0.2;
    headG.add(earR);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), fur2);
    bun.position.set(0, 0.24, -0.04);
    headG.add(bun);
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.028, 10, 24), goldM);
    circlet.position.y = 0.1;
    circlet.rotation.x = Math.PI / 2;
    headG.add(circlet);

    // 手臂
    const armGeo = new THREE.CapsuleGeometry(0.09, 0.42, 4, 8);
    const makeArm = (sx) => {
      const g = new THREE.Group();
      g.position.set(sx * 0.34, 1.32, 0);
      const m = new THREE.Mesh(armGeo, fur);
      m.position.y = -0.27;
      g.add(m);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), skin);
      hand.position.y = -0.53;
      g.add(hand);
      body.add(g);
      return { group: g, hand };
    };
    const armL = makeArm(-1), armR = makeArm(1);

    // 金箍棒
    const staffPivot = new THREE.Group();
    staffPivot.position.set(0, -0.5, 0.02);
    armR.hand.add(staffPivot);
    const staffM = gold ? mat(0xffe08a, { metalness: 0.9, roughness: 0.2 }) : mat(0xd9b23c, { metalness: 0.8, roughness: 0.3, emissive: 0x2a1c00 });
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 10), staffM);
    staff.position.y = 0.5;
    staffPivot.add(staff);
    const tipGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.3, 10);
    const tip1 = new THREE.Mesh(tipGeo, staffM);
    tip1.position.y = 1.65;
    staffPivot.add(tip1);
    const tip2 = tip1.clone();
    tip2.position.y = -0.65;
    staffPivot.add(tip2);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.12, 10), red);
    band.position.y = 0.5;
    staffPivot.add(band);

    // 尾巴
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.25, -0.35),
      new THREE.Vector3(0, 0.55, -0.3),
      new THREE.Vector3(0, 0.75, -0.05)
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.045, 8, false), fur2);
    tail.position.set(0, 0.64, -0.3);
    body.add(tail);

    root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
    return { root, body, headG, legL, legR, armL, armR, staffPivot, staffM, tail };
  }
  WK.buildMonkey = buildMonkeyMesh;

  /* ---------- 玩家 ---------- */
  class Player {
    constructor(game) {
      this.game = game;
      this.world = game.world;
      const C = WK.CFG.player;
      this.maxHp = C.hp; this.hp = C.hp;
      this.maxMp = C.mp; this.mp = C.mp;

      const parts = buildMonkeyMesh({});
      this.root = parts.root;
      this.body = parts.body;
      this.headG = parts.headG;
      this.legL = parts.legL; this.legR = parts.legR;
      this.armL = parts.armL.group; this.armR = parts.armR.group;
      this.staffPivot = parts.staffPivot;
      this.staffMat = parts.staffM;
      this.tail = parts.tail;

      this.spawnPoint = new THREE.Vector3(0, this.world.heightAt(0, 10) + 0.05, 10);
      this.pos = this.spawnPoint.clone();
      this.vel = new THREE.Vector3();
      this.yaw = -Math.PI / 2;   // 面向 -x（洞府方向）
      this.grounded = false;
      this.airJumps = 0;

      // ---- 棍势与棍式 ----
      this.momentum = 0;         // 棍势 0..3 格
      this.stance = 'smash';     // smash 劈棍 | thrust 戳棍 | pillar 立棍

      this.attackStage = -1;     // -1 无 / 0..3 轻击四段 / 3 重击（attackData.heavy 区分）
      this.attackT = 0;
      this.attackData = null;
      this.combo = 0;
      this.comboBuffer = false;
      this.heavyCd = 0;
      this.hitSet = new Set();

      this.chargeT = 0;          // 劈棍蓄力进度
      this.vaultT = 0;           // 立棍腾空计时
      this.vaultHit = false;
      this.vaultData = null;
      this.parryT = 0;           // 棍花持续时间
      this.parryCd = 0;
      this.parryHitSet = new Set();

      this.rollT = 0; this.rollCd = 0; this.iFrames = 0; this.rollDir = new THREE.Vector3();
      this.hurtT = 0;
      this.dead = false;

      this.meditating = false;   // 调息回血中
      this.meditateT = 0;

      this.runPhase = 0;
      this.inWater = false;
      this.landImpact = 0;

      // 满棍势金色光环（低亮度：不参与 Bloom 泛光，避免被放大成环状光晕遮挡画面）
      this.aura = null;
      if (U.hasDOM()) {
        const tex = U.radialTexture(128, 'rgba(255,210,90,0.32)', 'rgba(255,170,40,0)');
        this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.aura.scale.setScalar(1.8);
        this.aura.visible = false;
        this.game.scene.add(this.aura);
      }

      this.root.position.copy(this.pos);
      this.game.scene.add(this.root);
    }

    get speedMult() { return this.game.cheats.speedMultiplier(); }
    get isFlying() { return this.game.cheats.isOn('fly'); }
    get isNoclip() { return this.game.cheats.isOn('noclip'); }
    get fwd() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

    /* 攻击朝向：锁定目标优先，否则镜头朝向 */
    aimYaw() {
      const t = this.game.lockTarget;
      if (t && !t.dead) return Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      return this.game.cameraYaw;
    }

    /* ---------- 棍势 ---------- */
    addMomentum(n) {
      if (this.dead || n <= 0) return;
      const C = WK.CFG.player.momentum;
      const before = this.momentum;
      this.momentum = Math.min(C.max, this.momentum + n);
      if (before < C.max && this.momentum >= C.max) {
        WK.audio.play('momentum');
        this.game.ui.flashText('势');
        this.game.ui.toast('棍势已满！重击释放强化一击');
        this.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.3, this.pos.z), new THREE.Color(1, 0.85, 0.4), 22, 4, 0.8, 1.5, 2);
      }
    }
    consumeMomentum() { this.momentum = 0; }

    /* ---------- 棍式切换（X）---------- */
    switchStance() {
      const order = ['smash', 'thrust', 'pillar'];
      this.stance = order[(order.indexOf(this.stance) + 1) % order.length];
      if (this.state === 'charge') { this.state = 'idle'; this.chargeT = 0; } // 切换取消蓄力（不消耗棍势）
      WK.audio.play('stance');
      this.game.ui.toast('棍式切换：' + WK.CFG.player.stances[this.stance].label);
      if (this.game.ui.onStanceChanged) this.game.ui.onStanceChanged();
    }

    /* ---------- 主更新 ---------- */
    update(dt) {
      const C = WK.CFG.player;
      this.heavyCd = Math.max(0, this.heavyCd - dt);
      this.rollCd = Math.max(0, this.rollCd - dt);
      this.parryCd = Math.max(0, this.parryCd - dt);
      this.iFrames = Math.max(0, this.iFrames - dt);
      this.hurtT = Math.max(0, this.hurtT - dt);
      this.landImpact = Math.max(0, this.landImpact - dt * 3);

      if (!this.dead) this.mp = Math.min(this.maxMp, this.mp + C.mpRegen * dt);

      if (this.dead) { this.updateModel(dt, new THREE.Vector3()); return; }

      const playing = this.game.state === 'playing';
      let wish = new THREE.Vector3();
      if (playing) wish = this.getMoveDir();

      // ---- 调息回血（按住 B，站立不动时持续回复生命）----
      const meditating = playing && !this.dead && this.grounded && this.hurtT <= 0 &&
        this.attackT <= 0 && this.rollT <= 0 && this.parryT <= 0 && this.vaultT <= 0 && this.state !== 'charge' &&
        WK.input.key('KeyB') && wish.lengthSq() < 0.01;
      this.meditating = meditating;
      if (meditating) {
        this.hp = Math.min(this.maxHp, this.hp + C.meditateHeal * dt);
        this.meditateT += dt;
        if (this.meditateT >= 0.5) { this.meditateT = 0; WK.audio.play('heal'); }
        if (Math.random() < dt * 14) {
          this.world.sparks.spawn(
            this.pos.x + U.rand(-0.4, 0.4), this.pos.y + U.rand(0.3, 1.7), this.pos.z + U.rand(-0.4, 0.4),
            0, 0.9, 0, 0.8, new THREE.Color(0.55, 1, 0.62), -0.3, 1.5
          );
        }
        wish.set(0, 0, 0);
      } else if (!WK.input.key('KeyB')) {
        this.meditateT = 0;
      }

      // ---- 立棍腾空（撑棍升空 + 空中横扫，可躲地面攻击）----
      if (this.vaultT > 0) {
        this.vaultT = Math.max(0, this.vaultT - dt);
        const V = C.stances.pillar.vault;
        const rising = this.vaultT > V.hangT;
        if (rising) this.vel.y = V.rise / V.riseT;
        if (!this.vaultHit && !rising) {
          this.vaultHit = true;
          this.vel.y = 0; // 顶点：结束上升惯性，开始下落
          const w = this.vaultData;
          this.game.combat.playerSlam(this, w.aoe, w.dmg, w.kb, { shockwave: w.shockwave, guardBreak: w.guardBreak });
          WK.audio.play('whoosh');
        }
        this.applyPhysics(dt, new THREE.Vector3(), 0);
        this.updateModel(dt, new THREE.Vector3());
        return;
      }

      // ---- 棍花格挡（原地，可被翻滚取消）----
      if (this.parryT > 0) {
        this.parryT -= dt;
        this.updateParry(dt);
        this.applyPhysics(dt, new THREE.Vector3(), 0);
        this.updateModel(dt, new THREE.Vector3());
        if (this.parryT <= 0) { this.parryT = 0; this.parryHitSet.clear(); }
        return;
      }

      // ---- 劈棍蓄力 ----
      if (this.state === 'charge') {
        this.updateCharge(dt, wish);
        return;
      }

      // 翻滚中：无法操作
      if (this.rollT > 0) {
        this.rollT -= dt;
        if (this.rollT <= 0) { this.rollT = 0; this.body.rotation.x = 0; }
        this.applyPhysics(dt, this.rollDir, C.rollSpeed);
        this.updateModel(dt, this.rollDir);
        return;
      }

      // 攻击状态机
      if (meditating) {
        this.attackStage = -1;
        this.attackData = null;
        this.hitSet.clear();
      } else if (this.attackT > 0) {
        this.updateAttack(dt, wish);
      } else {
        this.attackStage = -1;
        this.attackData = null;
        this.hitSet.clear();
      }

      if (playing && !meditating) this.handleInput(dt, wish);

      this.applyPhysics(dt, wish, C.walkSpeed * (this.attackT > 0 ? 0.4 : 1));
      this.updateModel(dt, wish);
    }

    /* ---------- 输入意图 ---------- */
    getMoveDir() {
      const input = WK.input;
      const yaw = this.game.cameraYaw;
      let fx = 0, fz = 0;
      if (input.virtualMove) {
        fx = U.clamp(input.virtualMove.fx, -1, 1);
        fz = U.clamp(input.virtualMove.fz, -1, 1);
      } else {
        if (input.key('KeyW') || input.key('ArrowUp')) fz += 1;
        if (input.key('KeyS') || input.key('ArrowDown')) fz -= 1;
        if (input.key('KeyA') || input.key('ArrowLeft')) fx -= 1;
        if (input.key('KeyD') || input.key('ArrowRight')) fx += 1;
      }
      let vy = 0;
      if (this.isFlying) {
        if (input.key('Space')) vy += 1;
        if (input.key('ControlLeft') || input.key('ControlRight')) vy -= 1;
      }
      if (fx === 0 && fz === 0 && vy === 0) return new THREE.Vector3();
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      if (!this.isFlying) {
        // F = (sin, cos) 为镜头前方（远离镜头）；R = (-cos, sin) 为屏幕右方
        return new THREE.Vector3(fz * sin - fx * cos, 0, fz * cos + fx * sin);
      }
      const pitch = this.game.cameraPitch;
      const fwd = new THREE.Vector3(sin * Math.cos(pitch), Math.sin(pitch), cos * Math.cos(pitch));
      const right = new THREE.Vector3(-cos, 0, sin);
      const v = fwd.multiplyScalar(fz).add(right.multiplyScalar(fx));
      v.y += vy;
      if (v.lengthSq() > 1) v.normalize();
      return v;
    }

    handleInput(dt, wish) {
      const C = WK.CFG.player;
      const input = WK.input;
      if (input.keyPressed(C.stanceKey)) this.switchStance();
      if (input.keyPressed('Space') && !this.isFlying) this.tryJump();
      if (input.keyPressed('ShiftLeft') || input.keyPressed('ShiftRight') || input.keyPressed('AltLeft')) this.tryRoll(wish);
      if (input.keyPressed(C.parry.key)) this.tryParry();
      if (input.btnPressed(0) || input.keyPressed('KeyJ')) this.tryLight();
      if (input.btnPressed(2) || input.keyPressed('KeyK')) this.tryHeavy();
    }

    tryJump() {
      const C = WK.CFG.player;
      const cheats = this.game.cheats;
      if (this.grounded) {
        this.vel.y = C.jumpVel;
        this.grounded = false;
        this.airJumps = 0;
        WK.audio.play('jump');
        this.dustPuff(0.6);
      } else if (this.airJumps < C.airJumps || cheats.isOn('infiniteJump')) {
        this.vel.y = C.jumpVel * 0.92;
        this.airJumps++;
        WK.audio.play('jump');
        this.dustPuff(0.5);
      }
    }

    /* ---------- 翻滚（完美闪避：子弹时间 + 积攒棍势）---------- */
    tryRoll(wish) {
      const C = WK.CFG.player;
      const cheats = this.game.cheats;
      if (this.rollCd > 0 || this.rollT > 0) return;
      if (!this.grounded) return;
      this.rollT = C.rollDur;
      this.iFrames = C.rollIFrames;
      this.rollCd = cheats.isOn('noCooldown') ? 0 : C.rollCd;
      this.attackT = 0; this.attackData = null; this.attackStage = -1; // 取消攻击
      if (this.state === 'charge') { this.state = 'idle'; this.chargeT = 0; }
      if (this.parryT > 0) { this.parryT = 0; this.parryHitSet.clear(); }
      if (wish.lengthSq() > 0.01) this.rollDir.copy(wish.normalize());
      else this.rollDir.copy(this.fwd);
      WK.audio.play('whoosh');
      this.dustPuff(0.9);
      if (this.checkPerfectDodge()) {
        this.addMomentum(C.momentum.perfectGain);
        this.game.triggerBulletTime();
      }
    }

    checkPerfectDodge() {
      const C = WK.CFG.player;
      const p = this.pos;
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        if (e.state === 'windup' && e.windupT <= C.perfect.window) {
          const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
          if (d < e.cfg.atkRange + e.radius + 2.0) return true;
        }
      }
      for (const pr of this.game.projectiles) {
        if (pr.owner !== 'enemy' || pr.parried || pr.done) continue;
        const d = Math.hypot(pr.pos.x - p.x, pr.pos.z - p.z);
        if (d < pr.speed * C.perfect.window + 1.2) return true;
      }
      return false;
    }

    /* ---------- 轻击四段连招（每段命中积攒棍势）---------- */
    startLight(stage) {
      const C = WK.CFG.player;
      this.attackStage = stage;
      this.attackData = C.light[stage];
      this.attackT = this.attackData.dur;
      this.hitSet.clear();
      this.combo = stage;
      WK.audio.play('whoosh');
    }

    tryLight() {
      if (this.rollT > 0 || this.parryT > 0 || this.vaultT > 0) return;
      if (this.state === 'charge') { this.state = 'idle'; this.chargeT = 0; } // 取消蓄力
      if (this.attackT > 0) {
        if (!this.attackData || this.attackData.heavy) return;
        const p = 1 - this.attackT / this.attackData.dur;
        if (p > 0.5 && this.attackStage < 3) this.comboBuffer = true; // 连击缓冲（最多四段）
        return;
      }
      this.startLight(this.comboBuffer ? Math.min(3, this.combo + 1) : 0);
      this.comboBuffer = false;
    }

    /* ---------- 重击：棍势驱动，按棍式分支 ---------- */
    tryHeavy() {
      const C = WK.CFG.player;
      if (this.heavyCd > 0 || this.rollT > 0 || this.parryT > 0 || this.vaultT > 0 || this.attackT > 0 || this.dead) return;
      const S = C.stances[this.stance];
      this.combo = 0;
      this.comboBuffer = false;
      this.hitSet.clear();
      if (S.charge) {
        // 劈棍：蓄力，松开发动
        if (this.state === 'charge') return;
        this.state = 'charge';
        this.chargeT = 0;
        WK.audio.play('charge');
      } else {
        // 戳棍 / 立棍：立即发动
        this.executeHeavy();
      }
    }

    updateCharge(dt, wish) {
      const C = WK.CFG.player;
      const S = C.stances.smash;
      const input = WK.input;
      if (this.hurtT > 0) { this.state = 'idle'; this.chargeT = 0; this.applyPhysics(dt, wish, C.walkSpeed); return; }
      if (input.keyPressed('ShiftLeft') || input.keyPressed('ShiftRight') || input.keyPressed('AltLeft')) { this.tryRoll(wish); return; }
      if (input.keyPressed(C.parry.key)) { this.tryParry(); return; }
      const held = input.btn(2) || input.key('KeyK');
      if (held && this.game.state === 'playing' && !this.dead) {
        const prev = this.chargeT;
        this.chargeT = Math.min(S.maxCharge, this.chargeT + dt);
        if (prev < S.maxCharge && this.chargeT >= S.maxCharge) {
          WK.audio.play('charge');
          this.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.5, this.pos.z), new THREE.Color(1, 0.85, 0.4), 16, 3.5, 0.6, 1, 1);
        }
        this.yaw = this.aimYaw();
        this.applyPhysics(dt, wish, C.walkSpeed * 0.3);
        this.updateModel(dt, wish);
      } else {
        this.releaseHeavy();
      }
    }

    releaseHeavy() {
      const C = WK.CFG.player;
      const S = C.stances.smash;
      const tier = Math.min(this.momentum, 3);
      const bonus = 1 + S.chargeBonus * U.clamp(this.chargeT / S.maxCharge, 0, 1);
      this.consumeMomentum();
      this.state = 'idle';
      this.chargeT = 0;
      const base = S.tiers[tier];
      this.attackStage = 3;
      this.attackData = Object.assign({}, base, { tier: tier, heavy: true, dmg: Math.round(base.dmg * bonus) });
      this.attackT = this.attackData.dur;
      this.heavyCd = this.game.cheats.isOn('noCooldown') ? 0 : C.heavyCd;
      WK.audio.play(base.shockwave ? 'shockwave' : (tier >= 2 ? 'heavyHit' : 'whoosh'));
      if (base.tag) this.game.ui.toast(base.tag + '！');
      if (base.shockwave) this.game.ui.flashText('震');
    }

    executeHeavy() {
      const C = WK.CFG.player;
      const S = C.stances[this.stance];
      const tier = Math.min(this.momentum, 3);
      this.consumeMomentum();
      this.heavyCd = this.game.cheats.isOn('noCooldown') ? 0 : C.heavyCd;
      const base = S.tiers[tier];
      if (base.tag) this.game.ui.toast(base.tag + '！');
      if (this.stance === 'thrust') {
        // 戳棍：远距离突刺（可攻击空中敌人）
        this.attackStage = 3;
        this.attackData = Object.assign({}, base, { tier: tier, heavy: true, thrust: true });
        this.attackT = base.dur;
        this.yaw = this.aimYaw();
        const fv = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        this.vel.x += fv.x * base.dash;
        this.vel.z += fv.z * base.dash;
        WK.audio.play('whoosh');
      } else {
        // 立棍：撑棍腾空
        this.startVault(Object.assign({}, base, { tier: tier, heavy: true }));
      }
    }

    startVault(data) {
      const V = WK.CFG.player.stances.pillar.vault;
      this.vaultT = V.riseT + V.hangT;
      this.vaultHit = false;
      this.vaultData = data;
      this.yaw = this.aimYaw();
      this.vel.x *= 0.3;
      this.vel.z *= 0.3;
      WK.audio.play('vault');
      this.dustPuff(0.8);
    }

    updateAttack(dt, wish) {
      this.attackT -= dt;
      const w = this.attackData;
      const p = 1 - this.attackT / w.dur;
      this.yaw = this.aimYaw(); // 出招朝向目标/镜头
      if (p >= w.activeStart && p <= w.activeEnd) {
        if (w.thrust) {
          this.game.combat.playerThrust(this, w);
        } else if (w.heavy) {
          this.game.combat.playerMelee(this, { dmg: w.dmg, range: w.range, arc: w.arc, kb: w.kb, heavy: true, guardBreak: w.guardBreak });
        } else {
          this.game.combat.playerMelee(this, { dmg: w.dmg, range: w.range, arc: w.arc, kb: w.kb, light: true, launch: w.launch, launchVel: w.launchVel });
        }
      }
      if (this.attackT <= 0) {
        if (this.attackStage === 3 && w.heavy && !w.thrust) {
          // 劈棍重击落地震击（震荡波/破防随棍势等级）
          this.game.combat.playerSlam(this, w.aoe, w.dmg, w.kb, { shockwave: w.shockwave, guardBreak: w.guardBreak });
        }
        this.attackStage = -1;
        this.attackT = 0;
        this.attackData = null;
        if (this.comboBuffer && this.combo < 3 && !w.heavy) {
          this.startLight(this.combo + 1);
        } else {
          this.combo = 0;
        }
        this.comboBuffer = false;
      }
    }

    /* ---------- 棍花格挡 ---------- */
    tryParry() {
      const C = WK.CFG.player;
      if (this.parryCd > 0 || this.parryT > 0 || this.rollT > 0 || this.dead) return;
      if (this.attackT > 0) { this.attackT = 0; this.attackData = null; this.attackStage = -1; } // 可取消攻击
      if (this.state === 'charge') { this.state = 'idle'; this.chargeT = 0; }
      this.parryT = C.parry.dur;
      this.parryCd = this.game.cheats.isOn('noCooldown') ? 0 : C.parry.cd;
      this.parryHitSet.clear();
      this.vel.x *= 0.2;
      this.vel.z *= 0.2;
      this.yaw = this.aimYaw();
      WK.audio.play('whoosh');
    }

    updateParry(dt) {
      const C = WK.CFG.player.parry;
      const p = this.pos;
      for (const pr of this.game.projectiles) {
        if (pr.owner !== 'enemy' || pr.parried || pr.done) continue;
        const d = Math.hypot(pr.pos.x - p.x, pr.pos.z - p.z);
        if (d < C.radius + 0.5) {
          const ang = Math.abs(U.angleDiff(Math.atan2(pr.pos.x - p.x, pr.pos.z - p.z), this.yaw));
          if (ang < C.arc / 2) pr.reflect();
        }
      }
      for (const e of this.game.enemies) {
        if (e.dead || this.parryHitSet.has(e.id)) continue;
        const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
        if (d < C.pushR + e.radius) {
          this.parryHitSet.add(e.id);
          const dx = e.pos.x - p.x, dz = e.pos.z - p.z;
          const dd = d || 1;
          this.game.combat.hitEnemy(e, C.pushDmg, { x: dx / dd, z: dz / dd }, 7, { quiet: true });
        }
      }
    }

    /* ---------- 物理 ---------- */
    applyPhysics(dt, wish, speed) {
      const C = WK.CFG.player;
      const cheats = this.game.cheats;
      let sp = speed * this.speedMult;
      if (this.inWater) sp *= 0.62;

      const target = wish.clone().multiplyScalar(sp);
      const k = Math.min(1, C.accel * dt);
      this.vel.x += (target.x - this.vel.x) * k;
      this.vel.z += (target.z - this.vel.z) * k;
      const vaultRising = this.vaultT > WK.CFG.player.stances.pillar.vault.hangT;
      if (this.isFlying) {
        this.vel.y += (target.y - this.vel.y) * k;
      } else if (!vaultRising) {
        this.vel.y -= C.gravity * dt;
      }

      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
      this.pos.z += this.vel.z * dt;

      // 水面
      const Cw = WK.CFG.world;
      const dp = Math.sqrt((this.pos.x - Cw.pondPos.x) ** 2 + (this.pos.z - Cw.pondPos.z) ** 2);
      const wasInWater = this.inWater;
      this.inWater = dp < Cw.pondR && !this.isFlying;
      if (this.inWater && this.pos.y < Cw.waterY) {
        if (!wasInWater) {
          this.world.sparks.burst(new THREE.Vector3(this.pos.x, Cw.waterY, this.pos.z), new THREE.Color(0.7, 0.9, 1), 18, 4, 0.8, 5, 8);
          WK.audio.play('land');
        }
        this.pos.y = Cw.waterY;
        this.vel.y = Math.max(0, this.vel.y);
      }

      // 地面
      if (!this.isFlying) {
        const gh = this.world.heightAt(this.pos.x, this.pos.z);
        if (this.pos.y <= gh) {
          if (!this.grounded && this.vel.y < -5) {
            this.dustPuff(1);
            WK.audio.play('land');
            this.landImpact = 1;
          }
          this.pos.y = gh;
          this.vel.y = 0;
          this.grounded = true;
          this.airJumps = 0;
        } else {
          this.grounded = false;
        }
      } else {
        this.grounded = false;
      }

      // 环境碰撞
      if (!this.isNoclip) {
        const r = this.world.resolveCircle(this.pos.x, this.pos.z, C.radius);
        this.pos.x = r.x;
        this.pos.z = r.z;
      }

      // 与敌人身体碰撞（互不穿透）
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z;
        const min = C.radius + e.radius * 0.85;
        const d2 = dx * dx + dz * dz;
        if (d2 > 1e-6 && d2 < min * min) {
          const d = Math.sqrt(d2);
          this.pos.x = e.pos.x + dx / d * min;
          this.pos.z = e.pos.z + dz / d * min;
        }
      }

      // 朝向：锁定目标 > 移动方向
      if (this.attackT <= 0 && this.rollT <= 0) {
        const t = this.game.lockTarget;
        if (t && !t.dead) {
          this.yaw = U.dampAngle(this.yaw, Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z), 14, dt);
        } else if (wish.lengthSq() > 0.02) {
          this.yaw = U.dampAngle(this.yaw, Math.atan2(wish.x, wish.z), 12, dt);
        }
      }

      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
    }

    dustPuff(strength) {
      this.world.dust.burst(
        new THREE.Vector3(this.pos.x, this.pos.y + 0.1, this.pos.z),
        new THREE.Color(0.68, 0.58, 0.45), Math.round(10 * strength), 2.4 * strength, 0.7, 1.2, 7
      );
    }

    /* ---------- 回复 ---------- */
    heal(amount) {
      if (this.dead) return 0;
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + amount);
      const gained = this.hp - before;
      if (gained > 0) {
        WK.audio.play('heal');
        this.game.combat.spawnFloatText(this.pos.x, this.pos.y + 2.2, this.pos.z, '+' + Math.round(gained), '#7CFC7C');
      }
      return gained;
    }

    /* ---------- 受伤/死亡 ---------- */
    takeDamage(dmg, dir, src) {
      if (this.dead || this.game.state !== 'playing') return false;
      const cheats = this.game.cheats;
      if (cheats.isOn('invincible')) {
        this.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.3, this.pos.z), new THREE.Color(1, 0.9, 0.5), 8, 3, 0.4, 1, 6);
        WK.audio.play('block');
        return false;
      }
      if (this.iFrames > 0) return false;
      this.hp -= dmg;
      if (cheats.isOn('infiniteHealth')) this.hp = this.maxHp;
      this.hurtT = 0.35;
      this.vel.x += (dir ? dir.x : 0) * 5;
      this.vel.z += (dir ? dir.z : 0) * 5;
      if (this.grounded) this.vel.y = Math.min(this.vel.y, 3.5);
      this.game.combat.onPlayerHurt(dmg);
      if (this.hp <= 0) {
        this.hp = 0;
        this.die();
      }
      return true;
    }

    die() {
      this.dead = true;
      this.attackT = 0;
      this.rollT = 0;
      this.parryT = 0;
      this.vaultT = 0;
      this.state = 'idle';
      this.chargeT = 0;
      WK.audio.play('death');
      this.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), new THREE.Color(0.9, 0.75, 0.55), 26, 4, 1.2, 3, 7);
      this.game.onPlayerDeath();
    }

    reset() {
      this.pos.copy(this.spawnPoint);
      this.vel.set(0, 0, 0);
      this.hp = this.maxHp;
      this.mp = this.maxMp;
      this.dead = false;
      this.hurtT = 0;
      this.rollT = 0;
      this.parryT = 0;
      this.vaultT = 0;
      this.chargeT = 0;
      this.momentum = 0;
      this.stance = 'smash';
      this.meditating = false;
      this.meditateT = 0;
      this.state = 'idle';
      this.attackT = 0;
      this.attackStage = -1;
      this.combo = 0;
      this.comboBuffer = false;
      this.yaw = -Math.PI / 2;
      this.body.rotation.set(0, 0, 0);
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
    }

    /* ---------- 模型动画（程序化）---------- */
    updateModel(dt, wish) {
      const t = this.game.time;
      const sp = Math.hypot(this.vel.x, this.vel.z);
      this.runPhase += dt * (4 + sp * 1.7);
      const swing = Math.sin(this.runPhase) * U.clamp(sp / 6, 0, 1);

      // 腿
      this.legL.rotation.x = swing * 0.9;
      this.legR.rotation.x = -swing * 0.9;
      // 手臂（蓄力/格挡/攻击时被覆盖）
      this.armL.rotation.x = -swing * 0.55;
      this.armL.rotation.z = 0.06;
      if (this.attackT <= 0 && this.state !== 'charge' && this.parryT <= 0 && this.vaultT <= 0) {
        this.armR.rotation.x = swing * 0.45;
        this.armR.rotation.z = -0.08;
      }

      // 身体起伏
      if (sp > 0.5) {
        this.body.position.y = Math.abs(Math.sin(this.runPhase)) * 0.06;
      } else if (this.grounded) {
        this.body.position.y = Math.sin(t * 2) * 0.02;
      } else {
        this.body.position.y = 0.05;
      }
      if (this.landImpact > 0) this.body.position.y -= this.landImpact * 0.12;
      // 尾巴
      this.tail.rotation.z = Math.sin(t * 3) * 0.18;
      this.tail.rotation.x = Math.sin(t * 2.2) * 0.1;

      // 满棍势金色光环
      if (this.aura) {
        const full = this.momentum >= WK.CFG.player.momentum.max;
        this.aura.visible = full;
        if (full) {
          this.aura.position.set(this.pos.x, this.pos.y + 1.2, this.pos.z);
          const s = 1.8 + Math.sin(t * 6) * 0.2;
          this.aura.scale.set(s, s * 0.6, 1);
          if (Math.random() < dt * 16) {
            this.world.sparks.spawn(
              this.pos.x + U.rand(-0.7, 0.7), this.pos.y + U.rand(0.2, 1.6), this.pos.z + U.rand(-0.7, 0.7),
              0, 1.2, 0, 0.7, new THREE.Color(1, 0.85, 0.4), -0.3, 1.5
            );
          }
        }
      }

      // 死亡倒下
      if (this.dead) {
        this.body.rotation.z = U.damp(this.body.rotation.z, 1.45, 6, dt);
        this.root.position.y = this.pos.y - 0.2;
        return;
      }

      // 立棍腾空姿态：棍撑地、身体空中蓄势旋转
      if (this.vaultT > 0) {
        this.staffPivot.rotation.x = Math.PI;
        this.staffPivot.rotation.z = 0;
        this.armR.rotation.x = -2.1;
        this.legL.rotation.x = -0.8;
        this.legR.rotation.x = 0.6;
        this.body.rotation.y += dt * 10;
        return;
      }

      // 翻滚：向前翻转
      if (this.rollT > 0) {
        const p = 1 - this.rollT / WK.CFG.player.rollDur;
        this.body.rotation.x = -p * Math.PI * 2;
        return;
      }
      this.body.rotation.x = U.damp(this.body.rotation.x, 0, 10, dt);
      this.body.rotation.y = U.damp(this.body.rotation.y, 0, 10, dt);

      // 受击后仰
      if (this.hurtT > 0) {
        this.body.rotation.x = U.damp(this.body.rotation.x, -0.45, 8, dt);
      }

      // ---- 蓄力姿态 ----
      if (this.state === 'charge') {
        const c = U.clamp(this.chargeT / WK.CFG.player.stances.smash.maxCharge, 0, 1);
        this.staffPivot.rotation.x = U.lerp(-0.6, 0.1, c);
        this.staffPivot.rotation.z = -0.15 - c * 0.55;
        this.armR.rotation.x = U.lerp(0, -2.35, c);
        this.staffMat.emissive.setHex(0x332200);
        this.staffMat.emissiveIntensity = 1 + c * 2.4;
        if (Math.random() < dt * 20 * (0.25 + c)) {
          this.game.world.sparks.spawn(
            this.pos.x + U.rand(-0.4, 0.4), this.pos.y + U.rand(1.2, 2.0), this.pos.z + U.rand(-0.4, 0.4),
            0, 1.1, 0, 0.55, new THREE.Color(1, 0.85, 0.4), -0.4, 2
          );
        }
        return;
      }

      // ---- 棍花格挡姿态 ----
      if (this.parryT > 0) {
        this.staffPivot.rotation.x = -1.25;
        this.staffPivot.rotation.z += dt * 42;
        this.armR.rotation.x = -1.9;
        if (Math.random() < dt * 14) {
          this.game.world.sparks.spawn(
            this.pos.x + Math.sin(this.yaw) * 1.1 + U.rand(-0.3, 0.3),
            this.pos.y + U.rand(0.9, 1.7),
            this.pos.z + Math.cos(this.yaw) * 1.1 + U.rand(-0.3, 0.3),
            0, 0.5, 0, 0.4, new THREE.Color(1, 0.85, 0.4), -0.2, 1.5
          );
        }
        return;
      }

      // 金箍棒常态发光复位
      this.staffMat.emissive.setHex(0x2a1c00);
      this.staffMat.emissiveIntensity = 1;

      // 攻击姿态
      if (this.attackT > 0 && this.attackData) {
        const w = this.attackData;
        const p = U.clamp(1 - this.attackT / w.dur, 0, 1);
        const sp2 = this.staffPivot;
        if (this.attackStage === 3 && w.heavy) {
          if (w.thrust) {
            // 戳棍：棒前指 + 身体前倾突刺
            sp2.rotation.x = U.lerp(-0.6, Math.PI / 2, U.easeOutQuad(p));
            sp2.rotation.z = 0;
            this.armR.rotation.x = U.lerp(0, -2.6, U.easeOutQuad(p));
            this.body.rotation.x = U.lerp(0, -0.3, U.easeOutQuad(p));
          } else if (w.tier === 1) {
            // 劈棍 1 格：快速横扫
            const e = U.easeOutQuad(p);
            sp2.rotation.x = U.lerp(-0.6, 1.7, e);
            sp2.rotation.z = U.lerp(0.6, -0.6, e);
            this.armR.rotation.x = U.lerp(0, -1.0, e);
          } else if (w.tier === 3) {
            // 劈棍 3 格：震荡波回旋
            this.body.rotation.y = -p * Math.PI * 2;
            sp2.rotation.x = U.lerp(-0.5, 1.2, U.easeOutQuad(p));
            sp2.rotation.z = U.lerp(0.5, -0.4, p);
            this.armR.rotation.x = U.lerp(-1.5, 0.3, U.easeOutQuad(p));
          } else {
            // 劈棍 0/2 格：举过头顶 → 奋力下劈（2 格为蓄力破防劈）
            const q = U.clamp((p - 0.28) / 0.72, 0, 1);
            const e = U.easeOutQuad(q);
            sp2.rotation.x = q > 0 ? U.lerp(0.15, 1.45, e) : U.lerp(-0.6, 0.15, U.easeOutQuad(U.clamp(p / 0.28, 0, 1)));
            sp2.rotation.z = -0.1;
            this.armR.rotation.x = q > 0 ? U.lerp(-2.1, 0.7, e) : U.lerp(0, -2.1, U.easeOutQuad(U.clamp(p / 0.28, 0, 1)));
          }
        } else if (this.attackStage === 3) {
          // 轻击第四段：挑空（上挑）
          const e = U.easeOutQuad(p);
          sp2.rotation.x = U.lerp(0.2, 2.4, e);
          sp2.rotation.z = 0.1;
          this.armR.rotation.x = U.lerp(-0.6, -1.4, e);
        } else {
          // 轻击 1/2/3 段：方向交替横扫（第三段大横扫）
          const dir = this.attackStage % 2 === 0 ? 1 : -1;
          const e = U.easeOutQuad(p);
          sp2.rotation.x = U.lerp(-0.6, 1.9, e);
          sp2.rotation.z = dir * U.lerp(0.55, -0.65, e);
          this.armR.rotation.x = U.lerp(0, -1.1, e);
        }
      } else {
        // 休息姿态：棒靠肩后，手臂回位
        this.staffPivot.rotation.x = U.damp(this.staffPivot.rotation.x, -0.6, 12, dt);
        this.staffPivot.rotation.z = U.damp(this.staffPivot.rotation.z, 0.05, 12, dt);
        this.armR.rotation.x = U.damp(this.armR.rotation.x, 0, 12, dt);
      }

      // 空中收腿
      if (!this.grounded && this.rollT <= 0 && this.attackT <= 0 && this.parryT <= 0 && this.vaultT <= 0) {
        this.legL.rotation.x = -0.5;
        this.legR.rotation.x = 0.45;
      }
    }

    /* ---------- 测试辅助 ---------- */
    teleport(x, y, z) {
      this.pos.set(x, y !== undefined ? y : this.world.heightAt(x, z), z);
      this.vel.set(0, 0, 0);
      this.root.position.copy(this.pos);
    }
  }

  WK.Player = Player;
})();
