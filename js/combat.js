/* =========================================================
 * combat.js — 战斗模块：命中判定、伤害结算、伤害飘字、
 *             震屏、冲击波圆环、击杀计数
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  class Combat {
    constructor(game) {
      this.game = game;
      this.kills = 0;
      this.shake = 0;
      this.hitFlash = 0;
      this.dmgTexts = [];
      this.rings = [];
    }

    addKill() {
      this.kills++;
      if (this.game.ui) this.game.ui.onKill(this.kills);
    }

    /* 玩家挥击判定（棍弧）：轻击积攒棍势，第四段挑空；重击按棍式/棍势强化 */
    playerMelee(player, data) {
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > data.range + e.radius + 0.5) continue;
        // 空中（挑空）目标只有戳棍可及
        if (!data.airOK && (e.pos.y - player.pos.y) > 1.5) continue;
        const ang = Math.abs(U.angleDiff(Math.atan2(dx, dz), player.yaw));
        if (ang > data.arc / 2) continue;
        if (player.hitSet.has(e.id)) continue;
        player.hitSet.add(e.id);
        const d = dist || 1;
        this.hitEnemy(e, data.dmg, { x: dx / d, z: dz / d }, data.kb, { heavy: !!data.heavy, guardBreak: data.guardBreak, gainMomentum: !!data.light });
        if (data.launch) this.launchEnemy(e, data.launchVel);
        // 打击感：每次命中轻微震屏，重击更强
        this.addShake(data.heavy ? 0.35 : 0.16);
      }
    }

    /* 戳棍突刺：直线贯穿判定（可攻击空中敌人） */
    playerThrust(player, data) {
      const f = player.fwd;
      for (const e of this.game.enemies) {
        if (e.dead || player.hitSet.has(e.id)) continue;
        const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z;
        const along = dx * f.x + dz * f.z;
        if (along < 0 || along > data.range) continue;
        const lat = Math.abs(-dx * f.z + dz * f.x);
        if (lat > data.width + e.radius) continue;
        if (Math.abs(e.pos.y - player.pos.y) > 6) continue;
        player.hitSet.add(e.id);
        const dd = Math.hypot(dx, dz) || 1;
        this.hitEnemy(e, data.dmg, { x: dx / dd, z: dz / dd }, data.kb, { heavy: true, guardBreak: data.guardBreak, thrust: true });
        this.addShake(0.3);
      }
    }

    /* 挑空：敌人升空（狼妖全额，石卫减半） */
    launchEnemy(e, vel) {
      e.setAirborne(vel);
      this.game.world.dust.burst(new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z), new THREE.Color(0.82, 0.75, 0.55), 12, 4, 0.6, 2, 6);
      WK.audio.play('launch');
      this.addShake(0.22);
    }

    /* 重击落地震击（立棍横扫 / 劈棍震地；震荡波随 3 格棍势） */
    playerSlam(player, aoe, dmg, kb, opts) {
      opts = opts || {};
      for (const e of this.game.enemies) {
        if (e.dead) continue;
        const dist = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
        if (dist > aoe + e.radius) continue;
        if (Math.abs(e.pos.y - player.pos.y) > 6) continue;
        const d = dist || 1;
        this.hitEnemy(e, dmg, { x: (e.pos.x - player.pos.x) / d, z: (e.pos.z - player.pos.z) / d }, kb, { heavy: true, quiet: true, guardBreak: opts.guardBreak });
      }
      if (opts.shockwave) {
        this.spawnRing(new THREE.Vector3(player.pos.x, player.pos.y + 0.15, player.pos.z), Math.max(aoe, 5), 0xffcc66);
        this.spawnRing(new THREE.Vector3(player.pos.x, player.pos.y + 0.1, player.pos.z), Math.max(aoe, 5) * 0.6, 0xffffff);
        this.game.world.dust.burst(new THREE.Vector3(player.pos.x, player.pos.y + 0.3, player.pos.z), new THREE.Color(0.85, 0.75, 0.5), 34, 8, 1.1, 3, 6);
        WK.audio.play('shockwave');
        this.game.hitStopT = Math.max(this.game.hitStopT, 0.1);
      } else {
        this.spawnRing(new THREE.Vector3(player.pos.x, player.pos.y + 0.15, player.pos.z), aoe, 0xffcc66);
        WK.audio.play('slam');
      }
      player.dustPuff(1.6);
      this.addShake(opts.shockwave ? 0.75 : 0.55);
    }

    /* 对敌人造成伤害（一击必杀作弊在此生效） */
    hitEnemy(e, dmg, dir, kb, opts) {
      opts = opts || {};
      if (this.game.player.transformT > 0) dmg *= WK.CFG.spells.transform.dmgMul;
      let d = dmg;
      if (this.game.cheats.isOn('oneHit')) d = 99999;
      this.spawnDmgNumber(e, d, opts.heavy);
      if (!opts.quiet) WK.audio.play(opts.heavy ? 'heavyHit' : 'hit');
      this.spawnHitSparks(e.pos.x, e.pos.y + 1.0, e.pos.z);
      // 血迹粒子（受击反馈）
      this.game.world.gore.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z), new THREE.Color(0.55, 0.08, 0.06), opts.heavy ? 10 : 5, 2.5, 0.5, 1, 8);
      // 打击感：命中顿帧 60ms
      this.game.hitStopT = Math.max(this.game.hitStopT, WK.CFG.player.hitStop);
      const killed = e.takeHit(d, dir, kb, { guardBreak: opts.guardBreak });
      if (opts.guardBreak && !killed) {
        this.spawnFloatText(e.pos.x, e.pos.y + 2.4, e.pos.z, '破防!', '#ffd76a');
      }
      // 轻击命中积攒棍势
      if (opts.gainMomentum) this.game.player.addMomentum(WK.CFG.player.momentum.lightHitGain);
      if (killed) {
        this.addKill();
        this.addShake(0.3);
        // 击杀回血
        this.game.player.heal(WK.CFG.player.killHeal);
        // 精英/Boss 恢复酒葫芦次数
        if (e.isBoss || e.type === 'golem') this.game.player.addGourdCharge();
        // 图鉴解锁 + 掉落
        if (!this.game.codex[e.type]) {
          this.game.codex[e.type] = true;
          this.game.ui.toast('图鉴解锁：' + e.name());
        }
        const drop = (e.cfg && e.cfg.drop) || { exp: 10, item: ['兽皮','妖丹','碎骨'][Math.floor(Math.random()*3)] };
        this.game.exp += drop.exp || 0;
        let dropMsg = '掉落：' + (drop.item || '物品') + '（经验 +' + (drop.exp || 0) + '）';
        if (drop.skill) dropMsg += '，技能书「' + drop.skill + '」';
        this.game.ui.toast(dropMsg);
      }
    }

    /* 处决：低血量且处于定身/硬直/破防的敌人，近身按 E */
    tryExecute(player) {
      const EX = WK.CFG.player.execute;
      let target = null, best = EX.range;
      for (const e of this.game.enemies) {
        if (!e.canExecute || !e.canExecute()) continue;
        const d = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
        if (d < best + e.radius) {
          const ang = Math.abs(U.angleDiff(Math.atan2(e.pos.x - player.pos.x, e.pos.z - player.pos.z), player.yaw));
          if (ang < 1.2) {
            best = d; target = e;
          }
        }
      }
      if (!target) return false;
      const dir = new THREE.Vector3(target.pos.x - player.pos.x, 0, target.pos.z - player.pos.z).normalize();
      this.hitEnemy(target, EX.dmg, { x: dir.x, z: dir.z }, 20, { heavy: true, quiet: true });
      this.spawnFloatText(target.pos.x, target.pos.y + 2.4, target.pos.z, '处决!', '#ff5555');
      this.game.ui.flashText('斩');
      this.game.slowT = Math.max(this.game.slowT, 0.8);
      this.game.timeScale = Math.min(this.game.timeScale, 0.3);
      this.game.hitStopT = Math.max(this.game.hitStopT, 0.15);
      this.addShake(0.9);
      WK.audio.play('execute');
      return true;
    }

    /* 敌人（或投掷物）命中玩家；ground 为地面攻击（立棍腾空可躲避） */
    enemyHitPlayer(e, dmg, fromPos, opts) {
      const p = this.game.player;
      if (p.dead) return;
      if (opts && opts.ground && p.vaultT > 0) {
        // 立棍腾空：地面攻击落空
        this.game.world.sparks.burst(new THREE.Vector3(p.pos.x, p.pos.y + 0.5, p.pos.z), new THREE.Color(1, 0.9, 0.5), 6, 2, 0.4, 1, 4);
        return;
      }
      const ox = fromPos ? fromPos.x : (e ? e.pos.x : p.pos.x + 1);
      const oz = fromPos ? fromPos.z : (e ? e.pos.z : p.pos.z + 1);
      const dx = p.pos.x - ox, dz = p.pos.z - oz;
      const dist = Math.hypot(dx, dz) || 1;
      const applied = p.takeDamage(dmg, { x: dx / dist, z: dz / dist }, e ? e.type : 'projectile');
      if (applied) {
        WK.audio.play('playerHurt');
        this.addShake(0.4);
      }
    }

    onPlayerHurt(dmg) {
      this.hitFlash = 1;
      const p = this.game.player;
      if (U.hasDOM()) {
        const sp = U.makeTextSprite('-' + Math.round(dmg), { fontSize: 34, color: '#ff6b6b', strokeColor: 'rgba(0,0,0,0.85)', strokeWidth: 5 });
        sp.position.set(p.pos.x + U.rand(-0.5, 0.5), p.pos.y + 2.2, p.pos.z);
        this.game.scene.add(sp);
        this.dmgTexts.push({ sprite: sp, t: 0, life: 0.9 });
      }
    }

    spawnFloatText(x, y, z, text, color) {
      if (!U.hasDOM()) return;
      const sp = U.makeTextSprite(text, { fontSize: 30, color: color || '#ffffff', strokeColor: 'rgba(0,0,0,0.85)', strokeWidth: 5 });
      sp.position.set(x, y, z);
      this.game.scene.add(sp);
      this.dmgTexts.push({ sprite: sp, t: 0, life: 0.9 });
    }

    spawnDmgNumber(e, dmg, heavy) {
      if (!U.hasDOM()) return;
      const sp = U.makeTextSprite('-' + Math.round(dmg), {
        fontSize: heavy ? 38 : 28,
        color: heavy ? '#ffd76a' : '#ffffff',
        strokeColor: 'rgba(0,0,0,0.85)',
        strokeWidth: 5
      });
      const dmgY = e.isBoss ? 3.6 : (e.type === 'wolf' ? 1.6 : 2.6);
      sp.position.set(e.pos.x + U.rand(-0.4, 0.4), e.pos.y + dmgY, e.pos.z);
      this.game.scene.add(sp);
      this.dmgTexts.push({ sprite: sp, t: 0, life: 0.85 });
    }

    spawnHitSparks(x, y, z) {
      this.game.world.sparks.burst(new THREE.Vector3(x, y, z), new THREE.Color(1, 0.85, 0.4), 10, 5, 0.45, 1.5, 8);
    }

    spawnRing(pos, radius, color) {
      const geo = new THREE.RingGeometry(0.82, 1, 40);
      const mat = new THREE.MeshBasicMaterial({ color: color || 0xffcc66, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.copy(pos);
      this.game.scene.add(mesh);
      this.rings.push({ mesh, t: 0, life: 0.5, radius });
    }

    addShake(amount) {
      this.shake = Math.min(1, this.shake + amount);
    }

    shakeOffset(out) {
      const m = this.shake * 0.32;
      out.set(U.rand(-m, m), U.rand(-m, m), U.rand(-m, m));
    }

    update(dt) {
      this.shake = Math.max(0, this.shake - dt * 3.2);
      this.hitFlash = Math.max(0, this.hitFlash - dt * 2.6);

      for (let i = this.dmgTexts.length - 1; i >= 0; i--) {
        const d = this.dmgTexts[i];
        d.t += dt;
        const p = d.t / d.life;
        d.sprite.position.y += dt * 1.6;
        d.sprite.material.opacity = 1 - p;
        const s = 1 + U.easeOutQuad(Math.min(1, p * 3)) * 0.3;
        d.sprite.scale.set(d.sprite.scale.x, s * 0.016 * 26, 1);
        if (d.t >= d.life) {
          this.game.scene.remove(d.sprite);
          d.sprite.material.map.dispose();
          d.sprite.material.dispose();
          this.dmgTexts.splice(i, 1);
        }
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.t += dt;
        const p = r.t / r.life;
        const s = U.lerp(0.5, r.radius, U.easeOutQuad(p));
        r.mesh.scale.setScalar(s);
        r.mesh.material.opacity = 0.8 * (1 - p);
        if (r.t >= r.life) {
          this.game.scene.remove(r.mesh);
          r.mesh.geometry.dispose();
          r.mesh.material.dispose();
          this.rings.splice(i, 1);
        }
      }
    }
  }

  WK.Combat = Combat;
})();
