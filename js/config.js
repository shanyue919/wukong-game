/* =========================================================
 * config.js — 全局配置（数值集中管理，便于平衡调整）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  WK.CFG = {
    world: {
      size: 200,            // 地形边长（米）
      seg: 100,             // 地形网格细分
      bounds: 92,           // 可活动边界（|x|、|z| 上限）
      arenaR: 26,           // 中央演武场压平半径（圆心 (0, 4)）
      cavePos: { x: -68, z: -6 },   // 洞府位置
      caveR: 17,            // 洞府前平地半径
      caveFloorH: 1.1,      // 洞府地面高度
      pondPos: { x: 42, z: -14 },   // 水潭位置
      pondR: 11,            // 水潭半径
      waterY: 0.55,         // 水面高度
      fogColor: 0xa9c6d8,
      fogNear: 45,
      fogFar: 175
    },
    player: {
      hp: 100, mp: 100, mpRegen: 5,
      killHeal: 10,          // 每击杀一名敌人回复的生命
      meditateHeal: 15,      // 调息回血（按住 B）：每秒回复生命
      walkSpeed: 6.5, accel: 12,
      jumpVel: 8.6, gravity: 22, airJumps: 1,
      rollSpeed: 13, rollDur: 0.42, rollIFrames: 0.32, rollCd: 1.0,
      radius: 0.42,
      light: [
        { dmg: 12, range: 2.9,  arc: Math.PI * 0.62, dur: 0.45, kb: 4.2, activeStart: 0.20, activeEnd: 0.55 },
        { dmg: 13, range: 3.0,  arc: Math.PI * 0.62, dur: 0.45, kb: 4.8, activeStart: 0.20, activeEnd: 0.55 },
        { dmg: 22, range: 3.25, arc: Math.PI * 0.72, dur: 0.55, kb: 8.5, activeStart: 0.22, activeEnd: 0.60 }
      ],
      // 重击（右键/K 按住蓄力，松开发动；蓄满 = 强化横扫）
      heavy:     { dmg: 36, range: 3.3, arc: Math.PI * 0.80, dur: 0.95, aoe: 2.7, kb: 10, cd: 1.6, activeStart: 0.30, activeEnd: 0.55 },
      heavyFull: { dmg: 55, range: 3.9, arc: Math.PI * 1.85, dur: 0.85, aoe: 3.4, kb: 14, cd: 1.6, activeStart: 0.28, activeEnd: 0.68, full: true },
      maxCharge: 0.9,       // 蓄满所需时间（秒）
      // 棍花格挡（R）：旋转棍花，反弹远程攻击
      parry: { key: 'KeyR', dur: 0.9, cd: 2.5, radius: 2.7, arc: Math.PI * 1.3, reflectDmg: 18, pushDmg: 6, pushR: 1.9 },
      // 完美闪避：攻击命中前窗口内闪避 → 子弹时间
      perfect: { window: 0.3, slowT: 2.0, timeScale: 0.25 },
      // 打击感：命中顿帧（秒）
      hitStop: 0.06
    },
    enemies: {
      wolf: {
        hp: 45, radius: 0.75, speed: 2.6, chaseSpeed: 7.0, dmg: 9,
        atkRange: 2.3, atkCd: 1.6, windup: 0.42, aggro: 18, lungeSpeed: 10, lungeTime: 0.30,
        // 妖风（远程风刃，可被棍花格挡）
        ranged: { range: [8, 14], windup: 0.5, speed: 14, dmg: 8, gravity: 0, color: 0x9fd8a0, size: 0.3, shape: 'wind' }
      },
      golem: {
        hp: 160, radius: 1.25, speed: 1.4, chaseSpeed: 3.4, dmg: 24,
        atkRange: 3.3, atkCd: 3.0, windup: 0.9, aggro: 22, aoe: 3.5, kb: 13,
        // 投石（抛物线远程，可被棍花格挡反弹）
        ranged: { range: [7, 17], windup: 0.7, speed: 15, dmg: 14, gravity: 8, color: 0x6d6d74, size: 0.32, shape: 'rock' }
      },
      respawnDelay: 9
    },
    spells: {
      freeze: { key: 'KeyC', mana: 30, cd: 8, radius: 12, duration: 4, bossDuration: 2.2 },
      clone:  { key: 'KeyE', mana: 50, cd: 12, duration: 8, dmg: 15, atkCd: 0.9, range: 2.4, max: 2, speed: 7.5 }
    },
    lock: {
      maxDist: 26,        // 锁定距离
      cameraSmooth: 10    // 锁定视角跟随速度
    },
    camera: {
      dist: 7.2, height: 2.7, minPitch: -0.30, maxPitch: 1.15,
      sens: 0.0022, smooth: 9
    }
  };
})();
