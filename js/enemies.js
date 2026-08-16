/* =========================================================
 * enemies.js — 敌人模块：狼妖 / 石卫 / 黑风大王（Boss）
 *             巡逻(waypoint)、追击(感知+LOS)、攻击(前摇+命中)
 *             受击/击退/死亡/重生、冰封状态、血条
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;
  let NEXT_ID = 1;

  class EnemyBase {
    constructor(game, type, pos, waypoints) {
      this.game = game;
      this.world = game.world;
      this.type = type;
      this.id = NEXT_ID++;
      const C = WK.CFG.enemies[type];
      this.cfg = C;
      this.maxHp = C.hp;
      this.hp = C.hp;
      this.radius = C.radius;
      this.pos = pos.clone();
      this.spawnPoint = pos.clone();
      this.yaw = Math.random() * Math.PI * 2;
      this.vel = new THREE.Vector3();
      this.knockVel = new THREE.Vector3();
      this.waypoints = waypoints || [];
      this.wpIndex = 0;
      this.wpPause = 0;

      this.state = 'patrol';     // patrol | chase | windup | recover
      this.stateT = 0;
      this.windupT = 0;
      this.windupRanged = false;
      this.recoverT = 0;
      this.atkCd = 1 + Math.random() * 1.2;
      this.aggroMemory = 0;
      this.frozenT = 0;
      this.dead = false;
      this.deathT = 0;
      this.respawnT = 0;
      this.flashT = 0;
      this.staggerT = 0;
      this.lungeT = 0;
      this.lungeHit = false;
      this.slamT = 0;
      this.respawnAnim = 0;
      this.velFriction = 0;
      this.windupRanged = false;
      this.throwT = 0;
      this.runPhase = 0;
      this.materials = [];
      // 挑空状态（第四段轻击挑空 / 立棍等）
      this.airborne = false;
      this.velY = 0;
      // Boss/精英标记与阶段（普通敌人保持默认）
      this.isBoss = type === 'boss' || type === 'bull' || type === 'baigu' || type === 'huangfeng';
      this.isElite = !!C.elite;
      this.phase = 1;
      this.bossMove = null;

      // 韧性/破防：连续受击降低韧性，归零进入可处决硬直
      this.poiseMax = C.poiseMax || 100;
      this.poise = this.poiseMax;
      this.poiseRegenDelay = C.poiseRegenDelay || 3;
      this.poiseRecover = C.poiseRecover || 1;
      this.poiseRegenT = 0;
      this.brokenT = 0;

      this.buildMesh();
      this.buildHpBar();
      this.game.scene.add(this.root);
      this.root.position.copy(this.pos);
    }

    buildHpBar() {
      if (!U.hasDOM()) return;
      const tex = U.makeBarTexture(1, 64, 8, '#59e04a');
      this.hpTex = tex;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true }));
      sp.scale.set(1.35, 0.17, 1);
      sp.position.y = this.isBoss ? 4.6 : (this.type === 'wolf' ? 1.7 : 3.15);
      this.root.add(sp);
      this.hpSprite = sp;
      this.updateHpBar();
    }
    updateHpBar() {
      if (!this.hpSprite) return;
      const ctx = this.hpTex.image.getContext('2d');
      ctx.clearRect(0, 0, 64, 8);
      const pct = U.clamp(this.hp / this.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(0, 0, 64, 8);
      ctx.fillStyle = pct > 0.5 ? '#59e04a' : (pct > 0.25 ? '#e0c53a' : '#e05a4a');
      ctx.fillRect(1, 1, Math.max(1, 62 * pct), 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 63, 7);
      this.hpTex.needsUpdate = true;
    }

    /* ---------- 挑空（第四段轻击挑空，石卫按 launchScale 减半） ---------- */
    setAirborne(vel) {
      if (this.dead) return;
      const scale = this.cfg.launchScale !== undefined ? this.cfg.launchScale : 1;
      this.airborne = true;
      this.velY = vel * scale;
      this.vel.set(0, 0, 0);      // 清空水平速度，保证垂直挑空
      this.knockVel.set(0, 0, 0);
      if (this.state === 'windup') { this.state = 'chase'; this.windupT = 0; this.windupRanged = false; }
      this.staggerT = Math.max(this.staggerT, 0.15);
      WK.audio.play('launch');
    }

    /* ---------- 冰封 ---------- */
    freeze(duration) {
      this.frozenT = duration;
      // 定身瞬间清零速度：突进/击退中的敌人立即静止，不再滑行
      this.vel.set(0, 0, 0);
      this.knockVel.set(0, 0, 0);
      this.lungeT = 0;
      if (this.state === 'windup') { this.state = 'chase'; this.windupT = 0; this.atkCd = Math.max(this.atkCd, 0.8); }
      this.setFrozenTint(true);
      this.game.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1.2, this.pos.z), new THREE.Color(0.6, 0.9, 1), 14, 3, 0.8, 1, 2);
    }
    setFrozenTint(on) {
      for (const m of this.materials) {
        if (!m) continue;
        if (on) { m.emissive.setHex(0x3366aa); m.emissiveIntensity = 0.9; }
        else { m.emissive.setHex(0x000000); m.emissiveIntensity = 1; }
      }
    }

    /* ---------- 主更新 ---------- */
    update(dt) {
      // 重生动画
      if (this.respawnAnim > 0) {
        this.respawnAnim -= dt;
        const k = U.clamp(1 - this.respawnAnim / 0.4, 0, 1);
        this.root.scale.setScalar(k);
      }
      if (this.dead) {
        this.deathT += dt;
        if (this.deathT > 0.5) {
          const p = U.clamp(1 - (this.deathT - 0.5) / 0.8, 0, 1);
          this.root.rotation.z += dt * 1.6;
          this.root.scale.setScalar(Math.max(0.01, p));
        }
        if (this.deathT > 1.5) this.root.visible = false;
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.respawn();
        return;
      }

      this.flashT = Math.max(0, this.flashT - dt);
      if (this.flashT <= 0) this.setFlash(false);
      // 攻击冷却递减（此前缺失导致敌人只能攻击一次 —— 重要修复）
      this.atkCd = Math.max(0, this.atkCd - dt);

      // 韧性恢复：脱离受击一段时间后慢慢回满
      this.poiseRegenT += dt;
      if (this.poiseRegenT > this.poiseRegenDelay && this.poise < this.poiseMax) {
        this.poise = Math.min(this.poiseMax, this.poise + this.poiseMax * 0.35 * dt);
      }

      // 冰封：完全静止（每帧保持速度清零，杜绝滑行）
      if (this.frozenT > 0) {
        this.frozenT -= dt;
        if (this.frozenT <= 0) this.setFrozenTint(false);
        this.vel.set(0, 0, 0);
        this.knockVel.set(0, 0, 0);
        this.integrate(dt, new THREE.Vector3(), 0);
        this.updateModel(dt, 0);
        return;
      }

      // 挑空浮空：竖直物理 + 落地硬直（浮空期间跳过 AI）
      if (this.airborne) {
        this.velY -= 22 * dt;
        this.pos.y += this.velY * dt;
        const gh = this.world.heightAt(this.pos.x, this.pos.z);
        if (this.pos.y <= gh) {
          this.pos.y = gh;
          this.airborne = false;
          this.velY = 0;
          this.staggerT = Math.max(this.staggerT, 0.25);
          this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), new THREE.Color(0.6, 0.56, 0.48), 10, 3, 0.5, 1, 6);
        }
        this.root.position.copy(this.pos);
        this.updateModel(dt, 0);
        return;
      }

      // 受击硬直
      if (this.staggerT > 0) {
        this.staggerT -= dt;
        this.integrate(dt, new THREE.Vector3(), 0);
        this.updateModel(dt, 0);
        return;
      }

      const p = this.game.player;
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      const C = this.cfg;

      // 感知
      const playerActive = this.game.state === 'playing' && !p.dead;
      let visible = false;
      if (playerActive && dist < C.aggro) {
        visible = dist < 10 || !this.world.rayBlocked(this.pos.x, this.pos.y + 0.9, this.pos.z, p.pos.x, p.pos.y + 0.9, p.pos.z, 0.4);
      }
      if (visible) this.aggroMemory = 3.5;
      else this.aggroMemory = Math.max(0, this.aggroMemory - dt);

      const chasing = this.aggroMemory > 0;
      if (!chasing && this.state !== 'windup') this.state = 'patrol';

      // 攻击前摇
      if (this.state === 'windup') {
        this.windupT -= dt;
        this.faceToward(p.pos, 8, dt);
        if (this.windupT <= 0) {
          this.executeStrike(p, dist);
        } else if (!this.windupRanged) {
          this.moveToward(p.pos, C.chaseSpeed * 0.3, dt); // 近战前摇逼近；远程施法原地不动
        }
        this.updateModel(dt, Math.hypot(this.vel.x, this.vel.z));
        return;
      }
      if (this.state === 'recover') {
        this.recoverT -= dt;
        this.velFriction = 8; // 突进后刹车
        this.integrate(dt, new THREE.Vector3(), 0);
        this.updateModel(dt, 0);
        if (this.recoverT <= 0) this.state = 'chase';
        return;
      }

      if (chasing) {
        this.state = 'chase';
        const wantMelee = dist < C.atkRange + this.radius;
        // 远程攻击（狼妖·妖风 / 石卫·投石），有视线要求
        let wantRanged = false;
        if (C.ranged && !wantMelee) {
          wantRanged = dist >= C.ranged.range[0] && dist <= C.ranged.range[1] &&
            !this.world.rayBlocked(this.pos.x, this.pos.y + 1.2, this.pos.z, p.pos.x, p.pos.y + 1.2, p.pos.z, 0.5);
        }
        const atkChoice = this.chooseAttack ? this.chooseAttack(p, dist, wantMelee, wantRanged) : null;
        if (this.atkCd <= 0 && (atkChoice || wantMelee || wantRanged)) {
          const useChoice = atkChoice || { ranged: wantRanged, windup: wantRanged ? C.ranged.windup : C.windup };
          this.state = 'windup';
          this.windupRanged = !!useChoice.ranged;
          this.windupT = useChoice.windup !== undefined ? useChoice.windup : (useChoice.ranged ? C.ranged.windup : C.windup);
          this.bossMove = useChoice.move || null;
          WK.audio.play(useChoice.sound || 'growl');
          this.updateModel(dt, 0);
          return;
        }
        this.moveToward(p.pos, C.chaseSpeed, dt);
      } else {
        this.patrol(dt);
      }
      this.updateModel(dt, Math.hypot(this.vel.x, this.vel.z));
    }

    patrol(dt) {
      const C = this.cfg;
      if (this.waypoints.length === 0) { this.integrate(dt, new THREE.Vector3(), 0); return; }
      if (this.wpPause > 0) {
        this.wpPause -= dt;
        this.integrate(dt, new THREE.Vector3(), 0);
        return;
      }
      const wp = this.waypoints[this.wpIndex];
      const d = Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z);
      if (d < 1.4) {
        this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
        this.wpPause = U.rand(0.8, 2.4);
        this.integrate(dt, new THREE.Vector3(), 0);
      } else {
        this.moveToward(wp, C.speed, dt);
      }
    }

    moveToward(target, speed, dt) {
      this.velFriction = 0;
      const base = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
      // 避障：探测正前方与两侧（含垂直方向滑行），最后才反向
      let best = null;
      for (const off of [0, 0.55, -0.55, 1.05, -1.05, 1.57, -1.57]) {
        const a = base + off;
        const px = this.pos.x + Math.sin(a) * 1.6;
        const pz = this.pos.z + Math.cos(a) * 1.6;
        if (!this.world.pointBlocked(px, pz, this.radius * 0.9)) { best = a; break; }
      }
      if (best === null) best = base + Math.PI;
      const dir = new THREE.Vector3(Math.sin(best), 0, Math.cos(best));
      const k = Math.min(1, 10 * dt);
      this.vel.x += (dir.x * speed - this.vel.x) * k;
      this.vel.z += (dir.z * speed - this.vel.z) * k;
      this.faceToward({ x: this.pos.x + dir.x, z: this.pos.z + dir.z }, 10, dt);
      this.integrate(dt, new THREE.Vector3(), 0);
    }

    integrate(dt) {
      // 击退
      this.knockVel.multiplyScalar(Math.max(0, 1 - 8 * dt));
      // 状态摩擦（如突进后收势）
      if (this.velFriction > 0) {
        this.vel.multiplyScalar(Math.max(0, 1 - this.velFriction * dt));
        this.velFriction = 0;
      }
      // 与其他敌人分离（冰封时完全静止，不做推挤）
      const sep = new THREE.Vector3();
      if (this.frozenT <= 0) {
        for (const o of this.game.enemies) {
          if (o === this || o.dead) continue;
          const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
          const d2 = dx * dx + dz * dz;
          const min = (this.radius + o.radius) * 0.9;
          if (d2 < min * min && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            sep.x += dx / d * (min - d);
            sep.z += dz / d * (min - d);
          }
        }
      }
      this.pos.x += (this.vel.x + this.knockVel.x + sep.x * 4) * dt;
      this.pos.z += (this.vel.z + this.knockVel.z + sep.z * 4) * dt;
      // 碰撞
      const r = this.world.resolveCircle(this.pos.x, this.pos.z, this.radius * 0.7);
      this.pos.x = r.x;
      this.pos.z = r.z;
      // 地面
      const gh = this.world.heightAt(this.pos.x, this.pos.z);
      this.pos.y = U.damp(this.pos.y, gh, 10, dt);
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
    }

    faceToward(target, lambda, dt) {
      const ty = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
      this.yaw = U.dampAngle(this.yaw, ty, lambda, dt);
    }

    /* ---------- 攻击 ---------- */
    executeStrike(player, dist) {
      const C = this.cfg;
      this.atkCd = C.atkCd;
      this.state = 'recover';
      this.recoverT = 0.6;
      if (this.windupRanged) {
        // 远程：妖风 / 投石
        this.windupRanged = false;
        this.throwT = 0.25;
        this.launchProjectile(player);
        return;
      }
      if (this.type === 'wolf') {
        this.lungeT = C.lungeTime;
        this.lungeHit = false;
        const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
        this.vel.copy(dir.multiplyScalar(C.lungeSpeed));
        WK.audio.play('whoosh');
      } else {
        // 石卫：范围砸地（实时距离判定）
        this.slamT = 0.35;
        const nowDist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
        WK.audio.play('slam');
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), C.aoe, 0x88ddff);
        this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.3, this.pos.z), new THREE.Color(0.6, 0.58, 0.5), 22, 5, 1, 2, 8);
        this.game.combat.addShake(0.65);
        if (nowDist < C.aoe + 0.8 && !this.world.rayBlocked(this.pos.x, this.pos.y + 1, this.pos.z, player.pos.x, player.pos.y + 1, player.pos.z, 0.5)) {
          this.game.combat.enemyHitPlayer(this, C.dmg, null, { ground: true }); // 地面砸击（立棍腾空可躲）
        }
      }
    }

    launchProjectile(player) {
      const C = this.cfg;
      const rc = C.ranged;
      const from = new THREE.Vector3(this.pos.x, this.pos.y + (this.type === 'wolf' ? 0.9 : 2.2), this.pos.z);
      // 预判玩家走位
      const dist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      const t = dist / rc.speed;
      const tx = player.pos.x + player.vel.x * t;
      const tz = player.pos.z + player.vel.z * t;
      const dir = new THREE.Vector3(tx - from.x, 0, tz - from.z);
      if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
      dir.normalize();
      const pr = new WK.Projectile(this.game, this, from, dir, rc);
      this.game.projectiles.push(pr);
      WK.audio.play(this.type === 'wolf' ? 'whoosh' : 'rockThrow');
    }

    /* ---------- 受击 ---------- */
    takeHit(dmg, dir, kb, opts) {
      opts = opts || {};
      if (this.dead) return false;
      this.hp -= dmg;
      this.flashT = 0.16;
      this.setFlash(true);
      // 韧性削减：破防后进入可处决硬直
      this.poiseRegenT = 0;
      if (this.poise > 0) {
        this.poise = Math.max(0, this.poise - (dmg * 0.6 + (kb || 0) * 2));
        if (this.poise <= 0) {
          this.poise = 0;
          this.brokenT = this.poiseRecover;
          this.staggerT = Math.max(this.staggerT, this.brokenT);
        }
      }
      if (dir) {
        this.knockVel.x += dir.x * (kb || 3);
        this.knockVel.z += dir.z * (kb || 3);
      }
      if (opts.guardBreak) {
        // 破防：长硬直 + 强制打断前摇 + 更强击退
        this.staggerT = Math.max(this.staggerT, 0.9);
        this.knockVel.x += (dir ? dir.x : 0) * 6;
        this.knockVel.z += (dir ? dir.z : 0) * 6;
        if (this.state === 'windup') { this.state = 'chase'; this.windupT = 0; this.windupRanged = false; }
        this.atkCd = Math.max(this.atkCd, 1.0);
        WK.audio.play('guardBreak');
      } else if ((kb || 0) >= 1) {
        // 受击硬直：轻击短暂硬直，重击硬直更长并可打断前摇
        this.staggerT = Math.max(this.staggerT, kb >= 6 ? 0.3 : 0.13);
        if (kb >= 6 && this.state === 'windup') {
          this.state = 'chase';
          this.windupT = 0;
          this.windupRanged = false;
          this.atkCd = Math.max(this.atkCd, 0.8);
        }
      }
      this.updateHpBar();
      if (this.hp <= 0) {
        this.hp = 0;
        this.die();
        return true;
      }
      return false;
    }

    setFlash(on) {
      for (const m of this.materials) {
        if (!m) continue;
        if (on) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 0.65; }
        else if (this.frozenT > 0) { m.emissive.setHex(0x3366aa); m.emissiveIntensity = 0.9; }
        else { m.emissive.setHex(0x000000); m.emissiveIntensity = 1; }
      }
    }

    die() {
      this.dead = true;
      this.deathT = 0;
      this.respawnT = WK.CFG.enemies.respawnDelay;
      this.frozenT = 0;
      this.setFrozenTint(false);
      WK.audio.play('enemyDie');
      const col = this.type === 'wolf' ? new THREE.Color(0.45, 0.42, 0.5) : new THREE.Color(0.6, 0.58, 0.5);
      this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), col, 24, 5, 1.1, 3, 7);
      this.game.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), new THREE.Color(1, 0.7, 0.3), 12, 6, 0.6, 2, 4);
    }

    respawn() {
      this.dead = false;
      this.hp = this.maxHp;
      this.poise = this.poiseMax;
      this.brokenT = 0;
      this.poiseRegenT = 0;
      this.pos.copy(this.spawnPoint);
      this.vel.set(0, 0, 0);
      this.knockVel.set(0, 0, 0);
      this.state = 'patrol';
      this.wpIndex = 0;
      this.wpPause = 0.5;
      this.atkCd = 1 + Math.random();
      this.aggroMemory = 0;
      this.root.visible = true;
      this.root.rotation.set(0, Math.random() * 6, 0);
      this.root.scale.setScalar(0.01);
      this.respawnAnim = 0.4;
      this.updateHpBar();
      this.setFrozenTint(false);
      this.root.position.copy(this.pos);
    }

    /* ---------- 子类实现 ---------- */
    buildMesh() {}
    updateModel() {}

    name() { return this.cfg.label || (this.type === 'wolf' ? '狼妖' : '石卫'); }

    /* 是否可被处决：低血量 + 定身/硬直/破防 */
    canExecute() {
      if (this.dead) return false;
      const EX = WK.CFG.player.execute;
      return (this.hp / this.maxHp) < EX.hpThreshold &&
        (this.frozenT > 0 || this.staggerT > 0 || this.brokenT > 0);
    }
  }

  /* ================= 狼妖 ================= */
  class WolfEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'wolf', pos, waypoints); }

    buildMesh() {
      const fur = new THREE.MeshStandardMaterial({ color: 0x3f3a44, roughness: 0.9, flatShading: true });
      const fur2 = new THREE.MeshStandardMaterial({ color: 0x2e2a33, roughness: 0.9, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xff3322, emissiveIntensity: 1.6 });
      this.materials = [fur, fur2, eyeM];
      const root = new THREE.Group();

      const bodyGeo = new THREE.CapsuleGeometry(0.3, 0.95, 6, 10);
      bodyGeo.rotateX(Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, fur);
      body.position.y = 0.6;
      root.add(body);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), fur2);
      belly.position.set(0, 0.5, 0);
      belly.scale.set(0.8, 0.7, 1.1);
      root.add(belly);

      const headG = new THREE.Group();
      headG.position.set(0, 0.72, 0.8);
      root.add(headG);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.36), fur);
      headG.add(head);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 8), fur2);
      snout.rotation.x = Math.PI / 2;
      snout.position.z = 0.3;
      headG.add(snout);
      const earGeo = new THREE.ConeGeometry(0.09, 0.22, 6);
      const earL = new THREE.Mesh(earGeo, fur2);
      earL.position.set(-0.1, 0.24, 0);
      headG.add(earL);
      const earR = earL.clone();
      earR.position.x = 0.1;
      headG.add(earR);
      const eyeGeo = new THREE.SphereGeometry(0.045, 8, 6);
      const eyeL = new THREE.Mesh(eyeGeo, eyeM);
      eyeL.position.set(-0.1, 0.04, 0.17);
      headG.add(eyeL);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.1;
      headG.add(eyeR);

      // 四腿
      const legGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.62, 6);
      this.legs = [];
      const legPos = [[-0.17, 0.52], [0.17, 0.52], [-0.17, -0.52], [0.17, -0.52]];
      for (const lp of legPos) {
        const g = new THREE.Group();
        g.position.set(lp[0], 0.62, lp[1]);
        const m = new THREE.Mesh(legGeo, fur2);
        m.position.y = -0.31;
        g.add(m);
        root.add(g);
        this.legs.push(g);
      }
      // 尾巴
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.55, -0.7),
        new THREE.Vector3(0, 0.9, -1.05),
        new THREE.Vector3(0, 1.15, -1.15)
      ]);
      this.tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 8, 0.06, 6, false), fur);
      root.add(this.tail);

      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.bodyMesh = body;
      this.headMesh = headG;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (6 + speed * 3.2);
      const s = Math.sin(this.runPhase) * U.clamp(speed / 5, 0.3, 1);
      for (let i = 0; i < 4; i++) {
        this.legs[i].rotation.x = s * ((i % 2 === 0) ? 0.9 : -0.9) + (i < 2 ? 0.3 : -0.3);
      }
      this.bodyMesh.position.y = 0.6 + Math.abs(Math.sin(this.runPhase)) * 0.05 * U.clamp(speed / 3, 0, 1);
      this.tail.rotation.z = Math.sin(this.game.time * 4) * 0.15;

      if (this.state === 'windup') {
        // 蓄力下蹲
        this.bodyMesh.scale.y = U.lerp(this.bodyMesh.scale.y, 0.8, 0.2);
        this.headMesh.position.y = 0.62;
      } else {
        this.bodyMesh.scale.y = U.lerp(this.bodyMesh.scale.y, 1, 0.2);
        this.headMesh.position.y = 0.72;
      }
      if (this.lungeT > 0 && !this.dead) {
        this.bodyMesh.rotation.x = -0.5;
      } else {
        this.bodyMesh.rotation.x = U.lerp(this.bodyMesh.rotation.x, 0, 0.25);
      }
    }
  }

  /* ================= 黑风大王（Boss） ================= */
  class BossEnemy extends EnemyBase {
    constructor(game, posOrType, waypointsOrPos, maybeWaypoints) {
      let type = 'boss', pos = posOrType, waypoints = waypointsOrPos;
      if (typeof posOrType === 'string') {
        type = posOrType;
        pos = waypointsOrPos;
        waypoints = maybeWaypoints;
      }
      super(game, type, pos, waypoints);
      this.isBoss = true;
      this.phase = 1;
      this.summonT = 8;
      this.minions = [];
      this.updatePhase();
    }

    buildMesh() {
      const fur = new THREE.MeshStandardMaterial({ color: 0x2b2228, roughness: 0.95, flatShading: true });
      const fur2 = new THREE.MeshStandardMaterial({ color: 0x1c161b, roughness: 0.95, flatShading: true });
      const armor = new THREE.MeshStandardMaterial({ color: 0x4a3f45, roughness: 0.7, metalness: 0.3, flatShading: true });
      const gold = new THREE.MeshStandardMaterial({ color: 0xc9a84a, roughness: 0.4, metalness: 0.8 });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff3322, emissiveIntensity: 1.8 });
      this.materials = [fur, fur2, armor, gold, eyeM];
      const root = new THREE.Group();

      // 巨大黑熊/妖王躯干
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 1.6, 8, 12), fur);
      torso.position.y = 2.15;
      root.add(torso);
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), fur2);
      chest.position.set(0, 2.25, 0.12);
      chest.scale.set(1.05, 0.9, 0.75);
      root.add(chest);
      // 金色护腰/肩甲
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.95, 0.5, 10), gold);
      belt.position.y = 1.28;
      root.add(belt);
      const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), armor);
      pauldronL.position.set(-1.05, 2.75, 0);
      pauldronL.scale.set(1, 0.8, 0.8);
      root.add(pauldronL);
      const pauldronR = pauldronL.clone();
      pauldronR.position.x = 1.05;
      root.add(pauldronR);

      // 头：黑熊吻部 + 红眼
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), fur);
      head.position.y = 3.25;
      head.scale.set(1, 0.9, 0.9);
      root.add(head);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.5), fur2);
      snout.position.set(0, 3.08, 0.5);
      root.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeM);
      nose.position.set(0, 3.12, 0.78);
      root.add(nose);
      const earGeo = new THREE.SphereGeometry(0.13, 8, 6);
      const earL = new THREE.Mesh(earGeo, fur2);
      earL.position.set(-0.35, 3.62, 0);
      earL.scale.set(1, 0.6, 0.6);
      root.add(earL);
      const earR = earL.clone();
      earR.position.x = 0.35;
      root.add(earR);
      const eyeGeo = new THREE.SphereGeometry(0.07, 8, 6);
      const eyeL = new THREE.Mesh(eyeGeo, eyeM);
      eyeL.position.set(-0.18, 3.34, 0.44);
      root.add(eyeL);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.18;
      root.add(eyeR);

      // 手臂（巨爪）
      const armGeo = new THREE.CapsuleGeometry(0.3, 1.1, 6, 8);
      this.arms = [];
      for (const sx of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(sx * 1.15, 2.65, 0);
        const a = new THREE.Mesh(armGeo, fur);
        a.position.y = -0.65;
        g.add(a);
        const claw = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), fur2);
        claw.position.y = -1.35;
        claw.scale.set(1.1, 0.8, 1.2);
        g.add(claw);
        root.add(g);
        this.arms.push(g);
      }

      // 腿
      const legGeo = new THREE.CylinderGeometry(0.35, 0.45, 1.2, 8);
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, fur2);
        leg.position.set(sx * 0.55, 0.6, 0);
        root.add(leg);
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), fur);
        foot.position.set(sx * 0.55, 0.12, 0.15);
        foot.scale.set(1.1, 0.45, 1.4);
        root.add(foot);
      }

      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.torsoMesh = torso;
      this.headMesh = head;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (2.0 + speed * 1.8);
      const s = Math.sin(this.runPhase) * U.clamp(speed / 3, 0.15, 1);
      this.torsoMesh.position.y = 2.15 + Math.abs(s) * 0.12;
      this.torsoMesh.rotation.z = s * 0.04;
      if (this.summonT > 0) this.summonT -= dt;

      if (this.state === 'windup') {
        // 蓄力：双臂后摆
        for (const a of this.arms) a.rotation.x = U.damp(a.rotation.x, -2.2, 10, dt);
      } else if (this.throwT > 0) {
        const q = U.clamp(1 - this.throwT / 0.3, 0, 1);
        for (const a of this.arms) a.rotation.x = U.lerp(-2.2, 0.7, U.easeOutQuad(q));
        this.throwT -= dt;
      } else if (this.slamT > 0) {
        const p = 1 - this.slamT / 0.55;
        for (const a of this.arms) a.rotation.x = U.lerp(-2.2, 0.5, U.easeOutQuad(U.clamp(p, 0, 1)));
      } else {
        for (const a of this.arms) {
          a.rotation.x = U.damp(a.rotation.x, s * 0.5, 7, dt);
        }
      }
      if (this.slamT > 0) this.slamT -= dt;
      if (this.lungeT > 0) this.lungeT -= dt;
    }

    name() { return this.cfg.label || WK.CFG.enemies.boss.label; }

    moveToward(target, speed, dt) {
      if (this.phase >= 2) speed *= this.cfg.phase2.chaseSpeedMul;
      super.moveToward(target, speed, dt);
    }


    chooseAttack(player, dist, wantMelee, wantRanged) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      if (p2 && this.summonT <= 0) {
        return { ranged: false, move: 'summon', windup: 0.8, sound: 'growl' };
      }
      // 中远程：黑风弹
      if (wantRanged || (dist > C.atkRange + this.radius + 2 && dist <= C.ranged.range[1])) {
        return { ranged: true, move: 'wind', windup: C.ranged.windup, sound: 'growl' };
      }
      if (p2) {
        const roll = Math.random();
        if (roll < 0.4) return { ranged: false, move: 'claw', windup: 0.38, sound: 'whoosh' };
        if (roll < 0.7) return { ranged: false, move: 'slam', windup: 0.8, sound: 'growl' };
        return { ranged: false, move: 'vortex', windup: 0.95, sound: 'growl' };
      }
      const roll = Math.random();
      if (roll < 0.55) return { ranged: false, move: 'claw', windup: 0.38, sound: 'whoosh' };
      return { ranged: false, move: 'slam', windup: 0.8, sound: 'growl' };
    }

    executeStrike(player, dist) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      this.atkCd = C.atkCd * (p2 ? C.phase2.atkCdMul : 1);
      this.state = 'recover';
      this.recoverT = p2 ? 0.5 : 0.65;
      const move = this.bossMove || (dist <= C.atkRange + this.radius ? 'claw' : 'wind');
      this.bossMove = null;
      this.windupRanged = false;

      if (move === 'wind') {
        this.throwT = 0.3;
        this.launchBossProjectiles(player);
        return;
      }
      if (move === 'summon') {
        this.summonT = C.summon.interval;
        this.doSummon();
        return;
      }
      if (move === 'slam') {
        this.slamT = 0.55;
        const dmg = C.dmg * (p2 ? C.phase2.dmgMul : 1);
        const nowDist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
        WK.audio.play('slam');
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), C.aoe, 0xcc88ff);
        this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.4, this.pos.z), new THREE.Color(0.35, 0.25, 0.3), 30, 6, 1.1, 3, 8);
        this.game.combat.addShake(0.8);
        if (nowDist < C.aoe + this.radius) {
          this.game.combat.enemyHitPlayer(this, dmg, null, { ground: true });
        }
        return;
      }
      if (move === 'vortex') {
        this.slamT = 0.65;
        const dmg = C.dmg * (p2 ? C.phase2.dmgMul : 1);
        const aoe = C.aoe + 1.6;
        WK.audio.play('shockwave');
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), aoe, 0xaa55cc);
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.15, this.pos.z), aoe * 0.6, 0xff66aa);
        this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.4, this.pos.z), new THREE.Color(0.25, 0.18, 0.28), 40, 8, 1.2, 3, 10);
        this.game.combat.addShake(1.0);
        const nowDist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
        if (nowDist < aoe + this.radius) {
          this.game.combat.enemyHitPlayer(this, dmg, null, { ground: true });
        }
        // 向外扩散黑风弹
        for (let i = 0; i < 4; i++) {
          const ang = i / 4 * Math.PI * 2 + Math.random() * 0.4;
          const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
          const from = new THREE.Vector3(this.pos.x, this.pos.y + 2.0, this.pos.z);
          this.game.projectiles.push(new WK.Projectile(this.game, this, from, dir, C.ranged));
        }
        return;
      }
      // 默认：黑风爪击（突进）
      this.lungeDmg = C.dmg * (p2 ? C.phase2.dmgMul : 1);
      this.lungeT = 0.4;
      this.lungeHit = false;
      const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
      this.vel.copy(dir.multiplyScalar(C.chaseSpeed * 3.2));
      WK.audio.play('whoosh');
    }

    launchBossProjectiles(player) {
      const C = this.cfg;
      const rc = C.ranged;
      const from = new THREE.Vector3(this.pos.x, this.pos.y + 2.0, this.pos.z);
      const dist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      const t = dist / rc.speed;
      const tx = player.pos.x + player.vel.x * t;
      const tz = player.pos.z + player.vel.z * t;
      const dir = new THREE.Vector3(tx - from.x, 0, tz - from.z);
      if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
      dir.normalize();
      // 黑风大王一次喷出三枚黑风弹（扇形）
      for (const off of [-0.22, 0, 0.22]) {
        const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), off);
        this.game.projectiles.push(new WK.Projectile(this.game, this, from, d, rc));
      }
      WK.audio.play('whoosh');
    }

    doSummon() {
      const C = this.cfg;
      const alive = this.minions.filter(function (m) { return !m.dead; }).length;
      let spawned = 0;
      for (let i = 0; i < C.summon.count && alive + spawned < C.summon.max; i++) {
        let sx = this.pos.x, sz = this.pos.z;
        for (let tries = 0; tries < 8; tries++) {
          const a = Math.random() * Math.PI * 2;
          sx = this.pos.x + Math.sin(a) * 4.5;
          sz = this.pos.z + Math.cos(a) * 4.5;
          if (!this.world.pointBlocked(sx, sz, 1.0)) break;
        }
        const sy = this.world.heightAt(sx, sz);
        const w = new WK.WolfEnemy(this.game, new THREE.Vector3(sx, sy, sz), []);
        w.aggroMemory = 3.5;
        w.state = 'chase';
        this.game.enemies.push(w);
        this.minions.push(w);
        spawned++;
      }
      WK.audio.play('growl');
      this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), 4, 0xaa77ff);
      this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.5, this.pos.z), new THREE.Color(0.4, 0.3, 0.4), 20, 5, 1, 2, 7);
      if (this.game.ui) this.game.ui.toast('黑风大王咆哮：狼妖听令！');
    }

    updatePhase() {
      const target = this.hp / this.maxHp <= (this.cfg.phase2Hp || 0.5) ? 2 : 1;
      if (target !== this.phase) {
        this.phase = target;
        if (target === 2) this.onPhase2();
      }
    }

    onPhase2() {
      WK.audio.play('growl');
      this.game.combat.addShake(0.9);
      this.game.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 2, this.pos.z), new THREE.Color(1, 0.3, 0.3), 30, 7, 1.2, 3, 8);
      this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 2, this.pos.z), new THREE.Color(0.3, 0.18, 0.2), 24, 6, 1, 2, 8);
      if (this.game.ui) this.game.ui.toast('黑风大王暴怒！进入二阶段');
    }

    takeHit(dmg, dir, kb, opts) {
      const ret = super.takeHit(dmg, dir, kb, opts);
      if (!this.dead) this.updatePhase();
      return ret;
    }

    die() {
      super.die();
      this.respawnT = 999999;
      if (this.game.ui) this.game.ui.toast('黑风大王已被击败！');
    }
  }

  /* ================= 石卫 ================= */
  class GolemEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'golem', pos, waypoints); }

    buildMesh() {
      const stone = new THREE.MeshStandardMaterial({ color: 0x8b8f98, roughness: 1, flatShading: true });
      const stone2 = new THREE.MeshStandardMaterial({ color: 0x767a84, roughness: 1, flatShading: true });
      const moss = new THREE.MeshStandardMaterial({ color: 0x4a6b3a, roughness: 1, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x0a1a1a, emissive: 0x66ffee, emissiveIntensity: 1.5 });
      this.materials = [stone, stone2, moss, eyeM];
      const root = new THREE.Group();

      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 1.1), stone);
      torso.position.y = 1.35;
      root.add(torso);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.4, 1.16), stone2);
      belt.position.y = 0.62;
      root.add(belt);
      // 苔藓
      const moss1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.7), moss);
      moss1.position.set(0.1, 2.28, 0.1);
      moss1.rotation.z = 0.12;
      root.add(moss1);
      const moss2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.4), moss);
      moss2.position.set(-0.62, 2.1, -0.2);
      root.add(moss2);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.55, 0.58), stone2);
      head.position.y = 2.6;
      root.add(head);
      const eyeGeo = new THREE.SphereGeometry(0.07, 8, 6);
      const eyeL = new THREE.Mesh(eyeGeo, eyeM);
      eyeL.position.set(-0.16, 2.66, 0.3);
      root.add(eyeL);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.16;
      root.add(eyeR);

      // 手臂（肩部枢轴）
      const armGeo = new THREE.BoxGeometry(0.45, 1.25, 0.45);
      this.arms = [];
      for (const sx of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(sx * 0.95, 2.05, 0);
        const a = new THREE.Mesh(armGeo, stone);
        a.position.y = -0.62;
        g.add(a);
        const fist = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), stone2);
        fist.position.y = -1.28;
        g.add(fist);
        root.add(g);
        this.arms.push(g);
      }
      // 腿
      const legGeo = new THREE.BoxGeometry(0.55, 0.75, 0.55);
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, stone2);
        leg.position.set(sx * 0.38, 0.38, 0);
        root.add(leg);
      }

      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.torsoMesh = torso;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (2.5 + speed * 2.2);
      const s = Math.sin(this.runPhase) * U.clamp(speed / 3, 0.15, 1);
      this.torsoMesh.position.y = 1.35 + Math.abs(s) * 0.1;
      this.torsoMesh.rotation.z = s * 0.06;

      if (this.state === 'windup') {
        for (const a of this.arms) a.rotation.x = U.damp(a.rotation.x, -2.6, 12, dt);
      } else if (this.throwT > 0) {
        // 投石甩臂
        const q = U.clamp(1 - this.throwT / 0.25, 0, 1);
        for (const a of this.arms) a.rotation.x = U.lerp(-2.6, 0.6, U.easeOutQuad(q));
        this.throwT -= dt;
      } else if (this.slamT > 0) {
        const p = 1 - this.slamT / 0.35;
        for (const a of this.arms) a.rotation.x = U.lerp(-2.6, 0.35, U.easeOutQuad(U.clamp(p, 0, 1)));
      } else {
        for (const a of this.arms) {
          a.rotation.x = U.damp(a.rotation.x, s * 0.5, 8, dt);
        }
      }
      if (this.slamT > 0) this.slamT -= dt;
      if (this.lungeT > 0) this.lungeT -= dt;
    }
  }

  /* ================= 蛇妖（毒液/中毒） ================= */
  class SnakeEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'snake', pos, waypoints); }

    buildMesh() {
      const green = new THREE.MeshStandardMaterial({ color: 0x3f9e4a, roughness: 0.8, flatShading: true });
      const belly = new THREE.MeshStandardMaterial({ color: 0xc8e6a0, roughness: 0.8, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xffcc33, emissiveIntensity: 1.2 });
      this.materials = [green, belly, eyeM];
      const root = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 1.0, 6, 8), green);
      body.rotation.x = Math.PI / 2;
      body.position.y = 0.35;
      root.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), green);
      head.position.set(0, 0.55, 0.7);
      root.add(head);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), eyeM);
      eyeL.position.set(-0.1, 0.68, 0.86);
      root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.1; root.add(eyeR);
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.bodyMesh = body;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (3 + speed * 2);
      this.bodyMesh.rotation.z = Math.sin(this.runPhase) * 0.25;
      if (this.state === 'windup') this.bodyMesh.scale.y = 0.8;
      else this.bodyMesh.scale.y = U.damp(this.bodyMesh.scale.y, 1, 8, dt);
    }

    executeStrike(player, dist) {
      if (this.windupRanged) {
        this.throwT = 0.25;
        this.launchProjectile(player);
        this.state = 'recover';
        this.recoverT = 0.5;
        this.atkCd = this.cfg.atkCd;
        return;
      }
      this.lungeT = this.cfg.lungeTime;
      this.lungeHit = false;
      const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
      this.vel.copy(dir.multiplyScalar(this.cfg.lungeSpeed));
      this.state = 'recover';
      this.recoverT = 0.4;
      this.atkCd = this.cfg.atkCd;
      WK.audio.play('whoosh');
    }
  }

  /* ================= 蝙蝠妖（俯冲/红前摇） ================= */
  class BatEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'bat', pos, waypoints); }

    buildMesh() {
      const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a3a, roughness: 0.9, flatShading: true });
      const wingM = new THREE.MeshStandardMaterial({ color: 0x2a1a2a, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xff3322, emissiveIntensity: 1.5 });
      this.materials = [dark, wingM, eyeM];
      const root = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), dark);
      body.position.y = 0.6;
      root.add(body);
      const wingGeo = new THREE.PlaneGeometry(0.8, 0.5);
      const wingL = new THREE.Mesh(wingGeo, wingM);
      wingL.position.set(-0.45, 0.7, 0); wingL.rotation.z = 0.4;
      root.add(wingL);
      const wingR = wingL.clone(); wingR.position.x = 0.45; wingR.rotation.z = -0.4; root.add(wingR);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), eyeM); eyeL.position.set(-0.1, 0.72, 0.18); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.1; root.add(eyeR);
      this.wings = [wingL, wingR];
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.bodyMesh = body;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (6 + speed);
      const flap = Math.sin(this.runPhase * 6) * 0.6;
      for (const w of this.wings) w.rotation.z += (w.position.x < 0 ? 0.3 : -0.3) * Math.sin(this.runPhase * 6) * dt * 10;
      this.bodyMesh.position.y = 0.6 + Math.sin(this.game.time * 3) * 0.15;
      if (this.state === 'windup') {
        if (Math.random() < dt * 20) {
          this.game.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.8, this.pos.z), new THREE.Color(1, 0.1, 0.1), 4, 2, 0.4, 1, 5);
        }
      }
    }

    executeStrike(player, dist) {
      this.lungeT = this.cfg.lungeTime;
      this.lungeHit = false;
      const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
      this.vel.copy(dir.multiplyScalar(this.cfg.lungeSpeed));
      this.state = 'recover';
      this.recoverT = 0.5;
      this.atkCd = this.cfg.atkCd;
      this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.8, this.pos.z), 1.2, 0xff2222);
      WK.audio.play('whoosh');
    }
  }

  /* ================= 虎先锋（精英） ================= */
  class TigerEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'tiger', pos, waypoints); }

    buildMesh() {
      const fur = new THREE.MeshStandardMaterial({ color: 0xc46a2a, roughness: 0.9, flatShading: true });
      const fur2 = new THREE.MeshStandardMaterial({ color: 0x8a4520, roughness: 0.9, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xffaa33, emissiveIntensity: 1.5 });
      this.materials = [fur, fur2, eyeM];
      const root = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.1, 6, 10), fur);
      body.rotation.x = Math.PI / 2;
      body.position.y = 0.7;
      root.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.5), fur);
      head.position.set(0, 0.85, 0.9);
      root.add(head);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), eyeM); eyeL.position.set(-0.12, 0.95, 1.1); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.12; root.add(eyeR);
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.bodyMesh = body;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (5 + speed * 2.5);
      const s = Math.sin(this.runPhase) * U.clamp(speed / 4, 0.2, 1);
      this.bodyMesh.position.y = 0.7 + Math.abs(s) * 0.05;
      if (this.state === 'windup') this.bodyMesh.scale.y = 0.82;
      else this.bodyMesh.scale.y = U.damp(this.bodyMesh.scale.y, 1, 8, dt);
    }

    executeStrike(player, dist) {
      this.lungeT = this.cfg.lungeTime;
      this.lungeHit = false;
      const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
      this.vel.copy(dir.multiplyScalar(this.cfg.lungeSpeed));
      this.state = 'recover';
      this.recoverT = 0.4;
      this.atkCd = this.cfg.atkCd;
      WK.audio.play('growl');
    }
  }

  /* ================= 黑熊精（精英/背后弱点） ================= */
  class BearEnemy extends EnemyBase {
    constructor(game, pos, waypoints) { super(game, 'bear', pos, waypoints); }

    buildMesh() {
      const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, roughness: 1, flatShading: true });
      const dark2 = new THREE.MeshStandardMaterial({ color: 0x2a1a1a, roughness: 1, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xff3322, emissiveIntensity: 1.5 });
      this.materials = [dark, dark2, eyeM];
      const root = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 1.3, 8, 10), dark);
      torso.position.y = 1.4;
      root.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), dark2);
      head.position.set(0, 2.2, 0.5);
      root.add(head);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), eyeM); eyeL.position.set(-0.18, 2.3, 0.8); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.18; root.add(eyeR);
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root;
      this.torsoMesh = torso;
    }

    updateModel(dt, speed) {
      this.runPhase += dt * (2 + speed * 2);
      const s = Math.sin(this.runPhase) * U.clamp(speed / 3, 0.1, 1);
      this.torsoMesh.position.y = 1.4 + Math.abs(s) * 0.08;
      if (this.state === 'windup') this.torsoMesh.rotation.x = U.damp(this.torsoMesh.rotation.x, -0.4, 8, dt);
      else this.torsoMesh.rotation.x = U.damp(this.torsoMesh.rotation.x, 0, 6, dt);
    }

    executeStrike(player, dist) {
      const C = this.cfg;
      this.slamT = 0.5;
      this.state = 'recover';
      this.recoverT = 0.7;
      this.atkCd = C.atkCd;
      WK.audio.play('slam');
      this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), C.aoe, 0xffaa66);
      this.game.combat.addShake(0.8);
      const nowDist = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      if (nowDist < C.aoe + this.radius) {
        this.game.combat.enemyHitPlayer(this, C.dmg, null, { ground: true });
      }
    }

    takeHit(dmg, dir, kb, opts) {
      if (this.cfg.backWeak && dir) {
        const fw = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const atk = new THREE.Vector3(dir.x, 0, dir.z);
        if (fw.dot(atk) > 0.25) dmg = Math.round(dmg * 1.5);
      }
      return super.takeHit(dmg, dir, kb, opts);
    }
  }

  /* ================= 牛魔王 / 白骨精 / 黄风怪（Boss 外观/机制简化） ================= */
  class BullBoss extends BossEnemy {
    constructor(game, pos, waypoints) { super(game, 'bull', pos, waypoints); }
    buildMesh() {
      const red = new THREE.MeshStandardMaterial({ color: 0x8a2a1a, roughness: 0.8, flatShading: true });
      const dark = new THREE.MeshStandardMaterial({ color: 0x3a1a1a, roughness: 0.9, flatShading: true });
      const gold = new THREE.MeshStandardMaterial({ color: 0xc9a84a, roughness: 0.5, metalness: 0.7 });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff4422, emissiveIntensity: 1.6 });
      this.materials = [red, dark, gold, eyeM];
      const root = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.8, 1.6, 8, 10), red);
      torso.position.y = 2.0; root.add(torso);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.9), dark);
      head.position.set(0, 2.7, 0.9); root.add(head);
      const hornGeo = new THREE.ConeGeometry(0.16, 0.8, 6);
      const hornL = new THREE.Mesh(hornGeo, gold); hornL.position.set(-0.35, 3.2, 0.8); hornL.rotation.z = 0.3; root.add(hornL);
      const hornR = hornL.clone(); hornR.position.x = 0.35; hornR.rotation.z = -0.3; root.add(hornR);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), eyeM); eyeL.position.set(-0.2, 2.9, 1.2); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.2; root.add(eyeR);
      this.arms = [new THREE.Group(), new THREE.Group()];
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root; this.torsoMesh = torso; this.headMesh = head;
    }

    chooseAttack(player, dist, wantMelee, wantRanged) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      if (p2 && Math.random() < 0.35) return { ranged: false, move: 'charge', windup: 0.5, sound: 'growl' };
      if (wantRanged || dist > C.atkRange + this.radius + 1) return { ranged: true, move: 'firebreath', windup: 0.7, sound: 'growl' };
      return { ranged: false, move: 'claw', windup: 0.4, sound: 'whoosh' };
    }

    executeStrike(player, dist) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      this.atkCd = C.atkCd * (p2 ? C.phase2.atkCdMul : 1);
      this.state = 'recover';
      this.recoverT = p2 ? 0.5 : 0.65;
      const move = this.bossMove || 'claw';
      this.bossMove = null;
      if (move === 'charge') {
        this.lungeDmg = C.dmg * (p2 ? C.phase2.dmgMul : 1);
        this.lungeT = 0.55;
        this.lungeHit = false;
        const dir = new THREE.Vector3(player.pos.x - this.pos.x, 0, player.pos.z - this.pos.z).normalize();
        this.vel.copy(dir.multiplyScalar(C.chaseSpeed * 4.5));
        WK.audio.play('whoosh');
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.5, this.pos.z), 2, 0xff6633);
        return;
      }
      if (move === 'firebreath') {
        this.throwT = 0.3;
        this.launchBossProjectiles(player);
        return;
      }
      return super.executeStrike(player, dist);
    }
  }

  class BoneBoss extends BossEnemy {
    constructor(game, pos, waypoints) { super(game, 'baigu', pos, waypoints); }
    buildMesh() {
      const bone = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.9, flatShading: true });
      const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a3a, roughness: 0.9, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x0a0a1a, emissive: 0x88ccff, emissiveIntensity: 1.6 });
      this.materials = [bone, dark, eyeM];
      const root = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.5), bone);
      torso.position.y = 1.8; root.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), bone);
      head.position.set(0, 2.9, 0.1); root.add(head);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), eyeM); eyeL.position.set(-0.14, 2.95, 0.32); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.14; root.add(eyeR);
      this.arms = [new THREE.Group(), new THREE.Group()];
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root; this.torsoMesh = torso; this.headMesh = head;
    }

    chooseAttack(player, dist, wantMelee, wantRanged) {
      const C = this.cfg;
      if (this.summonT <= 0) return { ranged: false, move: 'summon', windup: 0.8, sound: 'growl' };
      if (wantRanged || dist > C.atkRange + this.radius + 1) return { ranged: true, move: 'bone', windup: 0.6, sound: 'growl' };
      return { ranged: false, move: 'claw', windup: 0.4, sound: 'whoosh' };
    }

    executeStrike(player, dist) {
      const C = this.cfg;
      this.atkCd = C.atkCd * (this.phase >= 2 ? C.phase2.atkCdMul : 1);
      this.state = 'recover';
      this.recoverT = this.phase >= 2 ? 0.5 : 0.65;
      const move = this.bossMove || 'claw';
      this.bossMove = null;
      if (move === 'bone') {
        this.throwT = 0.3;
        this.launchBossProjectiles(player);
        return;
      }
      if (move === 'summon') {
        this.summonT = C.summon.interval;
        this.doSummon();
        return;
      }
      return super.executeStrike(player, dist);
    }
  }

  class WindBoss extends BossEnemy {
    constructor(game, pos, waypoints) { super(game, 'huangfeng', pos, waypoints); }
    buildMesh() {
      const yellow = new THREE.MeshStandardMaterial({ color: 0xc9a84a, roughness: 0.8, flatShading: true });
      const dark = new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 0.9, flatShading: true });
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x1a0a0a, emissive: 0xffcc33, emissiveIntensity: 1.6 });
      this.materials = [yellow, dark, eyeM];
      const root = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.7, 1.5, 8, 10), yellow);
      torso.position.y = 1.9; root.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), dark);
      head.position.set(0, 2.7, 0.6); root.add(head);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), eyeM); eyeL.position.set(-0.18, 2.8, 0.85); root.add(eyeL);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.18; root.add(eyeR);
      this.arms = [new THREE.Group(), new THREE.Group()];
      root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.root = root; this.torsoMesh = torso; this.headMesh = head;
    }

    chooseAttack(player, dist, wantMelee, wantRanged) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      if (p2 && Math.random() < 0.4) return { ranged: false, move: 'tornado', windup: 0.9, sound: 'growl' };
      if (wantRanged || dist > C.atkRange + this.radius + 1) return { ranged: true, move: 'wind', windup: 0.7, sound: 'growl' };
      return { ranged: false, move: 'claw', windup: 0.5, sound: 'whoosh' };
    }

    executeStrike(player, dist) {
      const C = this.cfg;
      const p2 = this.phase >= 2;
      this.atkCd = C.atkCd * (p2 ? C.phase2.atkCdMul : 1);
      this.state = 'recover';
      this.recoverT = p2 ? 0.55 : 0.7;
      const move = this.bossMove || 'claw';
      this.bossMove = null;
      if (move === 'tornado') {
        const aoe = C.aoe + 2;
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.3, this.pos.z), aoe, 0xffcc55);
        this.game.combat.spawnRing(new THREE.Vector3(this.pos.x, this.pos.y + 0.25, this.pos.z), aoe * 0.6, 0xffaa33);
        this.game.combat.addShake(1);
        if (Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z) < aoe + this.radius) {
          this.game.combat.enemyHitPlayer(this, C.dmg * (p2 ? C.phase2.dmgMul : 1), null, { ground: true });
        }
        for (let i = 0; i < 6; i++) {
          const ang = i / 6 * Math.PI * 2 + Math.random() * 0.5;
          const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
          const from = new THREE.Vector3(this.pos.x, this.pos.y + 2, this.pos.z);
          this.game.projectiles.push(new WK.Projectile(this.game, this, from, dir, C.ranged));
        }
        return;
      }
      return super.executeStrike(player, dist);
    }
  }


  // 狼妖的突进命中在基类 update 中处理
  const origUpdate = EnemyBase.prototype.update;
  EnemyBase.prototype.update = function (dt) {
    // 突进判定
    if (this.lungeT > 0 && !this.dead && this.frozenT <= 0) {
      this.lungeT -= dt;
      const p = this.game.player;
      const dist = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      if (!this.lungeHit && dist < 2.4 && this.game.state === 'playing') {
        this.lungeHit = true;
        this.game.combat.enemyHitPlayer(this, this.lungeDmg !== undefined ? this.lungeDmg : this.cfg.dmg, null, { ground: true }); // 地面撕咬（立棍腾空可躲）
      }
    }
    origUpdate.call(this, dt);
  };

  WK.EnemyBase = EnemyBase;
  WK.WolfEnemy = WolfEnemy;
  WK.GolemEnemy = GolemEnemy;
  WK.BossEnemy = BossEnemy;
  WK.SnakeEnemy = SnakeEnemy;
  WK.BatEnemy = BatEnemy;
  WK.TigerEnemy = TigerEnemy;
  WK.BearEnemy = BearEnemy;
  WK.BullBoss = BullBoss;
  WK.BoneBoss = BoneBoss;
  WK.WindBoss = WindBoss;

  /* ================= 远程投掷物（妖风/投石，可被棍花弹反） ================= */
  class Projectile {
    constructor(game, source, from, dir, rc) {
      this.game = game;
      this.source = source;          // 投掷者（反弹目标）
      this.owner = 'enemy';          // enemy | player（弹反后归玩家）
      this.parried = false;
      this.done = false;
      this.life = 6;
      this.speed = rc.speed || 12;
      this.gravity = rc.gravity || 0;
      this.dmg = rc.dmg || 10;
      this.poisonDps = rc.poisonDps || 0;
      this.poisonDur = rc.poisonDur || 0;
      this.pos = from.clone();
      this.vel = dir.clone().multiplyScalar(this.speed);
      this.vel.y = rc.gravity ? 4.2 : 0;

      const isWind = rc.shape === 'wind';
      const mat = new THREE.MeshStandardMaterial({
        color: rc.color || 0x6d6d74,
        roughness: isWind ? 0.3 : 1,
        flatShading: !isWind,
        transparent: isWind,
        opacity: isWind ? 0.85 : 1,
        emissive: isWind ? rc.color : 0x000000,
        emissiveIntensity: isWind ? 0.7 : 0
      });
      this.mat = mat;
      let geo;
      if (isWind) {
        geo = new THREE.SphereGeometry(rc.size || 0.3, 10, 8);
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.scale.set(1.5, 0.5, 1);
      } else {
        geo = new THREE.DodecahedronGeometry(rc.size || 0.32, 0);
        this.mesh = new THREE.Mesh(geo, mat);
      }
      this.mesh.castShadow = true;
      this.mesh.position.copy(this.pos);
      game.scene.add(this.mesh);
    }

    /* 棍花弹反：投掷物变成玩家所有，飞回投掷者 */
    reflect() {
      if (this.parried) return;
      this.parried = true;
      this.owner = 'player';
      const t = this.source && !this.source.dead ? this.source.pos : null;
      if (t) {
        const d = new THREE.Vector3(t.x - this.pos.x, 0, t.z - this.pos.z);
        if (d.lengthSq() < 0.01) d.set(1, 0, 0);
        d.normalize();
        this.vel.copy(d.multiplyScalar(this.speed * 1.15));
      }
      this.vel.y = 2.5;
      this.mat.color.setHex(0xffcc55);
      this.mat.emissive.setHex(0xffaa22);
      this.mat.emissiveIntensity = 1.2;
      WK.audio.play('reflect');
      this.game.world.sparks.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), new THREE.Color(1, 0.85, 0.4), 18, 5, 0.6, 1, 3);
      this.game.combat.addShake(0.15);
    }

    update(dt) {
      this.life -= dt;
      this.vel.y -= this.gravity * dt;
      this.pos.addScaledVector(this.vel, dt);
      this.mesh.position.copy(this.pos);
      this.mesh.rotation.x += dt * 9;
      this.mesh.rotation.z += dt * 7;

      const gh = this.game.world.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < gh + 0.2) { this.burst(); return; }

      if (this.owner === 'enemy') {
        const p = this.game.player;
        if (!p.dead && this.game.state === 'playing') {
          const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
          const dy = (p.pos.y + 1) - this.pos.y;
          if (dx * dx + dz * dz < 0.75 * 0.75 && Math.abs(dy) < 1.7) {
            this.game.combat.enemyHitPlayer(this.source, this.dmg, this.pos);
            if (this.poisonDur > 0) this.game.player.applyPoison(this.poisonDps, this.poisonDur);
            this.burst();
          }
        }
      } else {
        // 弹反后命中敌人
        for (const e of this.game.enemies) {
          if (e.dead) continue;
          const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z;
          const dy = (e.pos.y + 1.2) - this.pos.y;
          if (dx * dx + dz * dz < (e.radius + 0.4) * (e.radius + 0.4) && Math.abs(dy) < 2.4) {
            const d = Math.hypot(dx, dz) || 1;
            this.game.combat.hitEnemy(e, WK.CFG.player.parry.reflectDmg, { x: dx / d, z: dz / d }, 6, {});
            this.burst();
            break;
          }
        }
      }
      if (this.life <= 0) this.burst();
    }

    burst() {
      if (this.done) return;
      this.done = true;
      this.game.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.game.world.dust.burst(new THREE.Vector3(this.pos.x, this.pos.y + 0.2, this.pos.z), new THREE.Color(0.62, 0.58, 0.5), 8, 3, 0.6, 1, 7);
    }
  }
  WK.Projectile = Projectile;
})();
