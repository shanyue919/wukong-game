/* =========================================================
 * config.js — 全局配置（数值集中管理，便于平衡调整）
 * 战斗体系：「棍势」驱动 —— 轻击命中/完美闪避积攒棍势（3 格），
 * 重击一次性消耗全部棍势，按棍式释放强化攻击。
 * 三种棍式（X 循环）：劈棍（蓄力重击）/ 戳棍（远程突刺）/ 立棍（撑棍腾空横扫）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  WK.CFG = {
    world: {
        size: 600,            // 总地图边长（米）
        seg: 120,             // 地形网格细分（600/120=5m 一格，兼顾性能）
        bounds: 290,          // 可活动边界
        arenaR: 26,
        cavePos: { x: -150, z: -150 },
        caveR: 17,
        caveFloorH: 0.8,
        pondPos: { x: -120, z: -190 },
        pondR: 15,
        waterY: 0.5,
        fogColor: 0xb8cfe0,
        fogNear: 120,
        fogFar: 520,
        treeCount: 160,       // 树木数量（实例化渲染）
        rockCount: 80,        // 散落岩石数量
        bambooCount: 80,      // 竹林数量
        // 四区域：象限划分，每块约 300×300
        regions: {
          huaguo:    { name: '花果山', cx: -150, cz: -150, color: 0x4a8a3a, start: true, unlock: null },
          pansidong: { name: '盘丝洞', cx: 150,  cz: -150, color: 0x6a3a6a, unlock: null },
          huoyan:    { name: '火焰山', cx: -150, cz: 150,  color: 0xb34a2a, unlock: 'pansidong' },
          shuilian:  { name: '水帘洞·天庭入口', cx: 150, cz: 150, color: 0x3a6a9a, unlock: 'huoyan' }
        },
        portals: [
          { from: 'huaguo',    to: 'pansidong', x: 0,  z: -150, targetX: 40,  targetZ: -150 },
          { from: 'pansidong', to: 'huaguo',    x: 0,  z: -150, targetX: -40, targetZ: -150 },
          { from: 'huaguo',    to: 'huoyan',    x: -150, z: 0, targetX: -150, targetZ: 40 },
          { from: 'huoyan',    to: 'huaguo',    x: -150, z: 0, targetX: -150, targetZ: -40 },
          { from: 'pansidong', to: 'shuilian',  x: 150, z: 0, targetX: 150, targetZ: 40 },
          { from: 'shuilian',  to: 'pansidong', x: 150, z: 0, targetX: 150, targetZ: -40 },
          { from: 'huoyan',    to: 'shuilian',  x: 0,  z: 150, targetX: 40,  targetZ: 150 },
          { from: 'shuilian',  to: 'huoyan',    x: 0,  z: 150, targetX: -40, targetZ: 150 }
        ],
        chestsPerRegion: 3,
        beadCount: 10
      },
    player: {
      hp: 100, mp: 100, mpRegen: 5,
      killHeal: 10,          // 每击杀一名敌人回复的生命
      meditateHeal: 15,      // 调息回血（按住 B）：每秒回复生命
      walkSpeed: 6.5, accel: 12,
      jumpVel: 8.6, gravity: 22, airJumps: 1,
      rollSpeed: 13, rollDur: 0.42, rollIFrames: 0.32, rollCd: 1.0,
      radius: 0.42,
      heavyCd: 1.6,          // 重击公共冷却
      stanceKey: 'KeyX',     // 切换棍式
      // 轻攻击四段连招：快、快、横扫、挑空 —— 每段命中积攒 1 格棍势
      light: [
        { dmg: 10, range: 2.9,  arc: Math.PI * 0.55, dur: 0.32, kb: 3.5, activeStart: 0.18, activeEnd: 0.55, name: '快' },
        { dmg: 11, range: 3.0,  arc: Math.PI * 0.55, dur: 0.32, kb: 4.0, activeStart: 0.18, activeEnd: 0.55, name: '快' },
        { dmg: 18, range: 3.3,  arc: Math.PI * 1.30, dur: 0.50, kb: 7.0, activeStart: 0.20, activeEnd: 0.60, name: '横扫' },
        { dmg: 20, range: 3.1,  arc: Math.PI * 1.10, dur: 0.55, kb: 9.0, activeStart: 0.22, activeEnd: 0.60, name: '挑空', launch: true, launchVel: 7.5 }
      ],
      // 棍势：上限 3 格；轻击命中 +1、完美闪避 +1；重击一次性消耗全部
      momentum: { max: 3, lightHitGain: 1, perfectGain: 1 },
      // 三种棍式：tiers[0..3] 对应消耗 0/1/2/3 格棍势的强化等级
      stances: {
        // 劈棍：蓄力重击，单体高伤；2 格破防；3 格大范围震荡波
        smash: {
          label: '劈棍', charge: true, maxCharge: 0.9, chargeBonus: 0.35,
          tiers: [
            { dmg: 32, range: 3.3, arc: Math.PI * 0.80, dur: 0.95, aoe: 2.7, kb: 10, activeStart: 0.30, activeEnd: 0.55 },
            { dmg: 40, range: 3.6, arc: Math.PI * 1.85, dur: 0.45, aoe: 3.0, kb: 9,  activeStart: 0.15, activeEnd: 0.55, tag: '快速横扫' },
            { dmg: 62, range: 3.5, arc: Math.PI * 0.75, dur: 0.95, aoe: 2.8, kb: 12, activeStart: 0.30, activeEnd: 0.55, guardBreak: true, tag: '蓄力劈击·破防' },
            { dmg: 55, range: 3.5, arc: Math.PI * 1.90, dur: 0.90, aoe: 5.5, kb: 14, activeStart: 0.25, activeEnd: 0.60, shockwave: true, tag: '震荡波' }
          ]
        },
        // 戳棍：远距离突刺，可攻击空中敌人；3 格贯穿一线
        thrust: {
          label: '戳棍', charge: false,
          tiers: [
            { dmg: 28, range: 5.0, width: 1.3, dur: 0.45, kb: 6,  dash: 8,  airOK: true, activeStart: 0.15, activeEnd: 0.55 },
            { dmg: 42, range: 5.5, width: 1.4, dur: 0.45, kb: 8,  dash: 9,  airOK: true, tag: '强化突刺', activeStart: 0.15, activeEnd: 0.55 },
            { dmg: 58, range: 6.0, width: 1.5, dur: 0.50, kb: 11, dash: 10, airOK: true, guardBreak: true, tag: '破防突刺', activeStart: 0.15, activeEnd: 0.55 },
            { dmg: 72, range: 7.0, width: 1.6, dur: 0.55, kb: 13, dash: 12, airOK: true, tag: '贯穿突刺', activeStart: 0.15, activeEnd: 0.55 }
          ]
        },
        // 立棍：以棍撑地腾空，范围横扫；腾空期间可躲地面攻击
        pillar: {
          label: '立棍', charge: false,
          vault: { rise: 4.4, riseT: 0.22, hangT: 0.55 },
          tiers: [
            { dmg: 30, aoe: 3.0, kb: 8,  dur: 0.50 },
            { dmg: 42, aoe: 3.4, kb: 9,  dur: 0.45, tag: '疾风横扫' },
            { dmg: 55, aoe: 3.8, kb: 12, dur: 0.55, guardBreak: true, tag: '破防横扫' },
            { dmg: 60, aoe: 6.0, kb: 15, dur: 0.60, shockwave: true, tag: '崩山震荡' }
          ]
        }
      },
      // 铜头铁臂（F）：格挡/弹反；成功震开敌人 + 硬直 + 2 格棍势，失败扣法力并受少量伤害
      parry: { key: 'KeyF', dur: 0.75, cd: 2.0, radius: 2.4, arc: Math.PI * 1.3, reflectDmg: 12, pushDmg: 6, pushR: 1.8, manaCost: 15, failDmg: 3 },
      // 完美闪避：攻击命中前窗口内闪避 → 残影 + 子弹时间 1.5s + 1 格棍势
      perfect: { window: 0.3, slowT: 1.5, timeScale: 0.25, counterWindow: 2.0 },
      // 酒葫芦（R）：回血，初始 3 次，击杀精英/Boss 恢复 1 次
      gourd: { key: 'KeyR', maxCharges: 3, heal: 40 },
      // 处决：敌人 <15% 且处于定身/硬直/破防时近身按 E
      execute: { key: 'KeyE', hpThreshold: 0.15, range: 2.2, dmg: 150 },
      // 打击感：命中顿帧（秒）
      hitStop: 0.06
    },
    enemies: {
      wolf: {
        hp: 45, radius: 0.75, speed: 2.6, chaseSpeed: 7.0, dmg: 9,
        atkRange: 2.3, atkCd: 1.6, windup: 0.42, aggro: 18, lungeSpeed: 10, lungeTime: 0.30,
        launchScale: 1.0,
        poiseMax: 18, poiseRegenDelay: 2.2, poiseRecover: 0.9,
        // 妖风（远程风刃，可被棍花格挡）
        ranged: { range: [8, 14], windup: 0.5, speed: 14, dmg: 8, gravity: 0, color: 0x9fd8a0, size: 0.3, shape: 'wind' }
      },
      golem: {
        hp: 160, radius: 1.25, speed: 1.4, chaseSpeed: 3.4, dmg: 24,
        atkRange: 3.3, atkCd: 3.0, windup: 0.9, aggro: 22, aoe: 3.5, kb: 13,
        launchScale: 0.55,
        poiseMax: 40, poiseRegenDelay: 3.2, poiseRecover: 1.5,
        // 投石（抛物线远程，可被棍花格挡反弹）
        ranged: { range: [7, 17], windup: 0.7, speed: 15, dmg: 14, gravity: 8, color: 0x6d6d74, size: 0.32, shape: 'rock' }
      },
      // 黑风大王（Boss）：独立血条、二阶段、招式循环
      boss: {
        label: '黑风大王',
        hp: 900, radius: 1.4, speed: 1.0, chaseSpeed: 3.6, dmg: 20,
        atkRange: 3.8, atkCd: 2.0, windup: 0.5, aggro: 30, aoe: 5.0, kb: 15,
        launchScale: 0.12,
        poiseMax: 120, poiseRegenDelay: 4.0, poiseRecover: 1.6,
        phase2Hp: 0.5,             // 血量 ≤50% 进入二阶段
        phase2: { atkCdMul: 0.7, chaseSpeedMul: 1.35, dmgMul: 1.3 },
        // 黑风弹（远程，可被棍花格挡反弹）
        ranged: { range: [5, 20], windup: 0.55, speed: 16, dmg: 12, gravity: 0, color: 0x5b3a6b, size: 0.42, shape: 'wind' },
        // 二阶段召唤小妖上限（黑风大王咆哮唤来狼妖助战）
        summon: { interval: 12, max: 2, count: 2 }
      },
      // 蛇妖：毒液喷射，附带中毒 debuff
      snake: {
        label: '蛇妖', hp: 50, radius: 0.65, speed: 2.2, chaseSpeed: 6.0, dmg: 8,
        atkRange: 2.4, atkCd: 2.0, windup: 0.5, aggro: 16, lungeSpeed: 8, lungeTime: 0.25,
        launchScale: 1.0, poiseMax: 16, poiseRegenDelay: 2.0, poiseRecover: 0.8,
        ranged: { range: [4, 12], windup: 0.6, speed: 13, dmg: 6, gravity: 0, color: 0x7ac94a, size: 0.28, shape: 'wind', poisonDps: 4, poisonDur: 3 }
      },
      // 蝙蝠妖：空中俯冲，红色前摇
      bat: {
        label: '蝙蝠妖', hp: 35, radius: 0.6, speed: 1.6, chaseSpeed: 5.0, dmg: 10,
        atkRange: 1.8, atkCd: 2.4, windup: 0.55, aggro: 18, lungeSpeed: 14, lungeTime: 0.35,
        launchScale: 1.0, poiseMax: 12, poiseRegenDelay: 1.8, poiseRecover: 0.7, fly: true
      },
      // 虎先锋：迅捷三段爪击+扑击，精英
      tiger: {
        label: '虎先锋', hp: 300, radius: 1.0, speed: 2.8, chaseSpeed: 7.0, dmg: 15,
        atkRange: 3.2, atkCd: 1.8, windup: 0.4, aggro: 24, lungeSpeed: 12, lungeTime: 0.4,
        launchScale: 0.6, poiseMax: 60, poiseRegenDelay: 2.8, poiseRecover: 1.2, elite: true,
        drop: { exp: 60, item: '虎骨', skill: '猛虎三段' }
      },
      // 黑熊精：重甲慢速、范围砸地、背后弱点，精英
      bear: {
        label: '黑熊精', hp: 450, radius: 1.3, speed: 1.1, chaseSpeed: 3.0, dmg: 28,
        atkRange: 3.4, atkCd: 3.2, windup: 0.9, aggro: 22, aoe: 4.5, kb: 14,
        launchScale: 0.4, poiseMax: 90, poiseRegenDelay: 3.5, poiseRecover: 1.5, elite: true,
        backWeak: true, drop: { exp: 100, item: '熊胆', skill: '黑熊重甲' }
      },
      // 牛魔王（Boss）：火焰棍法 → 牛形态冲锋/喷火
      bull: {
        label: '牛魔王', hp: 1200, radius: 1.5, speed: 1.0, chaseSpeed: 4.0, dmg: 25,
        atkRange: 4.0, atkCd: 2.2, windup: 0.6, aggro: 32, aoe: 5.5, kb: 16,
        launchScale: 0.1, poiseMax: 160, poiseRegenDelay: 4.0, poiseRecover: 1.8,
        phase2Hp: 0.5, phase2: { atkCdMul: 0.65, chaseSpeedMul: 1.5, dmgMul: 1.35 },
        ranged: { range: [5, 20], windup: 0.7, speed: 16, dmg: 14, gravity: 0, color: 0xff6633, size: 0.45, shape: 'wind' },
        drop: { exp: 500, item: '避水金睛兽鬃毛', skill: '火焰棍法' }
      },
      // 白骨精（Boss）：分身、白骨飞弹
      baigu: {
        label: '白骨精', hp: 900, radius: 1.0, speed: 1.4, chaseSpeed: 4.5, dmg: 18,
        atkRange: 3.2, atkCd: 2.0, windup: 0.55, aggro: 30, aoe: 4.0, kb: 10,
        launchScale: 0.3, poiseMax: 100, poiseRegenDelay: 3.5, poiseRecover: 1.4,
        phase2Hp: 0.5, phase2: { atkCdMul: 0.7, chaseSpeedMul: 1.3, dmgMul: 1.2 },
        ranged: { range: [4, 18], windup: 0.6, speed: 17, dmg: 12, gravity: 0, color: 0xdddddd, size: 0.3, shape: 'rock' },
        summon: { interval: 10, max: 2, count: 2 },
        drop: { exp: 400, item: '白骨令', skill: '白骨分身' }
      },
      // 黄风怪（Boss）：龙卷风全场技能、三昧神风 AOE
      huangfeng: {
        label: '黄风怪', hp: 1000, radius: 1.2, speed: 1.2, chaseSpeed: 3.8, dmg: 22,
        atkRange: 3.5, atkCd: 2.4, windup: 0.8, aggro: 30, aoe: 6.0, kb: 15,
        launchScale: 0.2, poiseMax: 130, poiseRegenDelay: 4.0, poiseRecover: 1.6,
        phase2Hp: 0.5, phase2: { atkCdMul: 0.7, chaseSpeedMul: 1.3, dmgMul: 1.25 },
        ranged: { range: [4, 20], windup: 0.8, speed: 15, dmg: 13, gravity: 0, color: 0xffcc55, size: 0.5, shape: 'wind' },
        drop: { exp: 450, item: '三昧神风残卷', skill: '三昧神风' }
      },
      respawnDelay: 9
    },
    spells: {
      freeze: { key: 'KeyC', mana: 30, cd: 8, radius: 12, duration: 2.5, bossDuration: 1.0 },
      clone:  { key: 'KeyE', mana: 50, cd: 14, duration: 12, dmg: 12, dmgScale: 0.3, atkCd: 0.9, range: 2.4, max: 3, speed: 7.5 },
      transform: { key: 'KeyV', mana: 50, cd: 90, duration: 20, hp: 300, dmgMul: 2 }
    },
    treasures: {
      key: 'KeyY',           // 与 Q 锁定不冲突，Y 切换法宝槽
      useKey: 'KeyT',        // T 使用当前法宝
      list: [
        { id: 'fan', label: '芭蕉扇', cd: 12, range: 8, arc: Math.PI * 0.5, kb: 22, dmg: 12 },
        { id: 'pearl', label: '定风珠', cd: 25, duration: 10 }
      ]
    },
    lock: {
      maxDist: 26,        // 锁定距离
      cameraSmooth: 10    // 锁定视角跟随速度
    },
    camera: {
      dist: 7.2, height: 2.7, minPitch: -0.30, maxPitch: 1.15,
      sens: 0.0022, smooth: 9
    },
    // 画质分级：自动检测 / ?quality= 覆盖 / 设置面板切换
    quality: {
      high:   { pixelRatio: 2,   antialias: true,  shadow: true,  shadowSize: 2048, bloom: true,  bloomStrength: 0.35, particles: 1.0,  grass: 350, pebbles: 150 },
      medium: { pixelRatio: 1,   antialias: true,  shadow: true,  shadowSize: 1024, bloom: true,  bloomStrength: 0.25, particles: 0.6,  grass: 200, pebbles: 80 },
      low:    { pixelRatio: 0.7, antialias: false, shadow: false, shadowSize: 512,  bloom: false, bloomStrength: 0,    particles: 0.35, grass: 80,  pebbles: 30 }
    },
    // 泛光阈值按线性 HDR 空间设定：普通受光面 0.8~1.5，只有强发光体（火把/水晶 2.2+）超过 1.8
    bloomCfg: { threshold: 1.8, exposure: 1.12 }
  };
})();
