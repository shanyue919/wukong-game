/* =========================================================
 * spell.js — 技能模块：定身术（Q）、分身术（E）
 *             法力消耗 + 冷却机制（作弊可无限法力/无冷却）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  class Spells {
    constructor(game) {
      this.game = game;
      this.cds = { freeze: 0, clone: 0 };
      this.clones = [];
    }

    ready(id) {
      return this.cds[id] <= 0 || this.game.cheats.isOn('noCooldown');
    }

    cooldownPct(id) {
      const cfg = WK.CFG.spells[id];
      return U.clamp(this.cds[id] / cfg.cd, 0, 1);
    }

    update(dt) {
      for (const k in this.cds) this.cds[k] = Math.max(0, this.cds[k] - dt);
      for (const c of this.clones) c.update(dt);
      this.clones = this.clones.filter(function (c) { return !c.done; });

      if (this.game.state !== 'playing' || this.game.player.dead) return;
      const input = WK.input;
      if (input.keyPressed(WK.KeyBinds.get('freezeKey'))) this.cast('freeze');
      if (input.keyPressed(WK.KeyBinds.get('cloneKey'))) this.cast('clone');
    }

    cast(id) {
      const S = WK.CFG.spells[id];
      const cheats = this.game.cheats;
      const player = this.game.player;
      if (!this.ready(id)) return false;
      const needMana = cheats.isOn('infiniteMana') ? 0 : S.mana;
      if (player.mp < needMana) {
        this.game.ui.toast('法力不足！');
        WK.audio.play('deny');
        return false;
      }
      player.mp -= needMana;
      if (id === 'freeze') { this.doFreeze(S); }
      else { this.doClone(S); }
      if (!cheats.isOn('noCooldown')) this.cds[id] = S.cd;
      return true;
    }

    doFreeze(S) {
      const player = this.game.player;
      let count = 0;
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
        if (d < S.radius) {
          e.freeze((e.type === 'golem' || e.isBoss) ? S.bossDuration : S.duration);
          count++;
        }
      }
      WK.audio.play('freeze');
      this.game.combat.spawnRing(new THREE.Vector3(player.pos.x, player.pos.y + 0.15, player.pos.z), S.radius, 0x88ddff);
      this.game.combat.addShake(0.18);
      this.game.ui.flashText('定');
      this.game.ui.toast(count > 0 ? '定身术！定住 ' + count + ' 名妖物' : '定身术！附近没有妖物');
    }

    doClone(S) {
      const player = this.game.player;
      if (this.clones.length >= S.max) {
        this.game.ui.toast('分身已达上限');
        WK.audio.play('deny');
        return;
      }
      let target = null;
      let best = 30;
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
        if (d < best) { best = d; target = e; }
      }
      const spawnPos = player.pos.clone().add(player.fwd.multiplyScalar(1.8));
      spawnPos.y = this.game.world.heightAt(spawnPos.x, spawnPos.z) + 0.05;
      this.clones.push(new WK.Clone(this.game, spawnPos, target, S));
      WK.audio.play('clone');
      this.game.world.sparks.burst(new THREE.Vector3(spawnPos.x, spawnPos.y + 1.2, spawnPos.z), new THREE.Color(1, 0.85, 0.4), 22, 4, 0.9, 1.5, 2);
      this.game.ui.flashText('分');
      this.game.ui.toast(target ? '分身术！' : '分身术！（附近没有目标）');
    }
  }

  /* ================= 金色分身 ================= */
  class Clone {
    constructor(game, pos, target, S) {
      this.game = game;
      this.S = S;
      this.life = S.duration;
      this.atkT = 0.4;
      this.swingT = 0;
      this.done = false;
      this.pos = pos.clone();
      this.yaw = 0;
      this.target = target;
      this.dmg = S.dmgScale ? Math.max(2, Math.round(S.dmg * S.dmgScale)) : S.dmg;
      this.baseOpacities = [];

      const parts = WK.buildMonkey({ gold: true });
      this.root = parts.root;
      this.body = parts.body;
      this.legL = parts.legL;
      this.legR = parts.legR;
      this.staffPivot = parts.staffPivot;
      this.root.scale.setScalar(0.92);
      this.root.position.copy(this.pos);
      this.root.traverse((o) => {
        if (o.isMesh && o.material) {
          this.baseOpacities.push({ m: o.material, o: o.material.opacity });
        }
      });
      this.game.scene.add(this.root);
    }

    nearestEnemy() {
      let best = null, bd = 40;
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }

    update(dt) {
      this.life -= dt;
      const fade = U.clamp(this.life / 1.2, 0, 1);
      for (const b of this.baseOpacities) b.m.opacity = b.o * fade;
      if (this.life <= 0) {
        this.done = true;
        this.game.scene.remove(this.root);
        return;
      }
      if (!this.target || this.target.dead) this.target = this.nearestEnemy();

      if (this.target) {
        const dx = this.target.pos.x - this.pos.x, dz = this.target.pos.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        const dir = new THREE.Vector3(dx / (dist || 1), 0, dz / (dist || 1));
        if (dist > 1.9) {
          this.pos.x += dir.x * this.S.speed * dt;
          this.pos.z += dir.z * this.S.speed * dt;
          this.yaw = U.dampAngle(this.yaw, Math.atan2(dir.x, dir.z), 10, dt);
        } else {
          this.yaw = U.dampAngle(this.yaw, Math.atan2(dir.x, dir.z), 14, dt);
          this.atkT -= dt;
          if (this.atkT <= 0) {
            this.atkT = this.S.atkCd;
            this.swingT = 0.35;
            const d2 = dist || 1;
            this.game.combat.hitEnemy(this.target, this.dmg, { x: dx / d2, z: dz / d2 }, 3, { quiet: true });
            WK.audio.play('whoosh');
          }
        }
      } else {
        // 无目标：原地待命
        this.yaw = U.dampAngle(this.yaw, this.game.player.yaw, 3, dt);
      }

      const gh = this.game.world.heightAt(this.pos.x, this.pos.z);
      this.pos.y = U.damp(this.pos.y, gh + 0.05, 12, dt);
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;

      // 简易动画
      const t = this.game.time;
      this.body.position.y = Math.sin(t * 5) * 0.03;
      this.legL.rotation.x = Math.sin(t * 7) * 0.2;
      this.legR.rotation.x = -Math.sin(t * 7) * 0.2;
      if (this.swingT > 0) {
        this.swingT -= dt;
        const p = U.clamp(1 - this.swingT / 0.35, 0, 1);
        this.staffPivot.rotation.x = U.lerp(-0.6, 1.9, U.easeOutQuad(p));
      } else {
        this.staffPivot.rotation.x = U.damp(this.staffPivot.rotation.x, -0.6, 10, dt);
      }
      // 分身周身金光微粒
      if (Math.random() < 0.3) {
        this.game.world.sparks.spawn(
          this.pos.x + U.rand(-0.4, 0.4), this.pos.y + U.rand(0.2, 1.8), this.pos.z + U.rand(-0.4, 0.4),
          0, 0.6, 0, 1.2, new THREE.Color(1, 0.85, 0.4), -0.1, 1
        );
      }
    }
  }

  WK.Spells = Spells;
  WK.Clone = Clone;
})();
