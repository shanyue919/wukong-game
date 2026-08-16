/* =========================================================
 * test/smoke.js — 无头冒烟测试（Node 环境）
 * 用真实 three.js 构建完整游戏逻辑（不渲染），验证：
 * 移动/跳跃/战斗/敌人AI/法术/作弊系统/死亡重生，
 * 以及战斗增强：敌人连续攻击、身体碰撞、蓄力重击、
 * 棍花格挡弹反、远程攻击、完美闪避子弹时间、锁定系统、
 * 顿帧/硬直/击退/闪白等打击反馈
 * 运行：node test/smoke.js
 * ========================================================= */
'use strict';
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const THREE = require(path.join(ROOT, 'lib', 'three.min.js'));

const sandbox = {
  console,
  Math, JSON, Date, Object, Array, Number, String, Boolean,
  Infinity, NaN, undefined,
  parseInt, parseFloat, isNaN, isFinite,
  THREE,
  performance: { now: () => Date.now() }
};
vm.createContext(sandbox);
sandbox.window = sandbox; // 模拟浏览器：window 即全局对象

const FILES = ['config.js', 'util.js', 'audio.js', 'input.js', 'particles.js', 'scene.js',
  'player.js', 'enemies.js', 'combat.js', 'spell.js', 'cheat.js', 'settings.js', 'postfx.js', 'touch.js', 'ui.js', 'main.js'];
for (const f of FILES) {
  const code = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  try {
    vm.runInContext(code, sandbox, { filename: f });
  } catch (e) {
    console.error('✗ 模块加载失败: ' + f + ' — ' + e.message);
    process.exit(1);
  }
}

const WK = sandbox.window.WK;
if (!WK || !WK.Game) { console.error('✗ WK.Game 未定义'); process.exit(1); }

let pass = 0, fail = 0;
function check(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.error('  ✗ FAIL: ' + name); }
}

console.log('=== 悟空·行者 无头冒烟测试 ===\n');

// ---------- 初始化 ----------
const game = WK.createHeadlessGame();
const DT = 1 / 60;
game.startGame(false);
game.world.colliders = []; // 测试环境去掉随机树木/岩石碰撞，保证战斗判定稳定

function tick(n, cb) {
  for (let i = 0; i < n; i++) {
    if (cb) cb(i);
    game.update(DT); // Game.update 内部会调用 input.beginFrame()
  }
}
const P = game.player;
const wolf0 = game.enemies.find(e => e.type === 'wolf');
const golem = game.enemies.find(e => e.type === 'golem');

// 测试隔离工具：清空场上干扰敌人 / 关闭全部作弊
function clearEnemies() {
  for (const e of game.enemies) { e.dead = true; e.respawnT = 99999; e.hp = 0; e.frozenT = 0; }
}
function cheatsOff() {
  for (const d of game.cheats.defs) if (d.on) game.cheats.set(d.id, false, { quiet: true });
}

check(game.world.terrain !== undefined, '场景地形已生成');
check(P.root instanceof THREE.Object3D, '悟空模型已创建并加入场景');
check(game.enemies.length === 7, '敌人已生成（花果山：4 狼妖 + 2 蛇妖 + 1 石卫）');
check(game.cheats.defs.every(d => !d.on), '作弊功能默认全部关闭');
check(game.state === 'playing', 'startGame 后状态为 playing');

// ---------- 画质分级与实例化渲染 ----------
check(game.qualityTier === 'medium', '无头默认画质为中');
const QT0 = WK.CFG.quality[game.qualityTier];
check(game.world.treeTrunks instanceof THREE.InstancedMesh && game.world.treeTrunks.count === WK.CFG.world.treeCount, '树木实例化 (' + game.world.treeTrunks.count + ' 棵 = 1 draw call)');
check(game.world.rocksInst instanceof THREE.InstancedMesh && game.world.rocksInst.count >= 30 && game.world.rocksInst.count <= WK.CFG.world.rockCount, '岩石实例化 (' + game.world.rocksInst.count + ' 块)');
check(game.world.grass instanceof THREE.InstancedMesh && game.world.grass.count === QT0.grass, '草丛按画质实例化 (' + game.world.grass.count + ')');
check(game.world.sky !== undefined, '渐变天空穹顶已生成');
check(game.world.mountains instanceof THREE.InstancedMesh && game.world.mountains.count === 16, '远山轮廓已生成');
check(Math.abs(game.world.dust.scale - QT0.particles) < 0.001, '粒子倍率按画质设置 (' + QT0.particles + ')');
const gameLow = WK.createHeadlessGame({ quality: 'low' });
check(gameLow.qualityTier === 'low', '低画质显式指定生效');
check(gameLow.world.grass.count === WK.CFG.quality.low.grass, '低画质草量缩减 (' + gameLow.world.grass.count + ')');
check(Math.abs(gameLow.world.dust.scale - WK.CFG.quality.low.particles) < 0.001, '低画质粒子倍率 0.35');
check(gameLow.world.sun.castShadow === false, '低画质关闭阴影');

// ---------- Boss：黑风大王 ----------
const boss = game.debugSpawnEnemy('boss', P.pos.x, P.pos.z + 2);
check(!!boss && boss.isBoss === true, '黑风大王 Boss 已生成');
check(game.boss === boss, 'game.boss 指向 Boss');
check(boss.phase === 1, 'Boss 初始阶段为 1');
// 定身术抵抗
boss.hp = boss.maxHp;
boss.frozenT = 0;
boss.pos.set(P.pos.x, P.pos.y, P.pos.z + 2);
boss.root.position.copy(boss.pos);
P.mp = P.maxMp;
game.cheats.set('infiniteMana', true, { quiet: true });
game.spells.cds.freeze = 0;
check(game.spells.cast('freeze') === true, 'Boss 定身术施放成功');
check(boss.frozenT > 0 && boss.frozenT < WK.CFG.spells.freeze.duration, 'Boss 定身时长减半 (' + boss.frozenT.toFixed(2) + 's)');
boss.frozenT = 0;
game.cheats.set('infiniteMana', false, { quiet: true });
game.spells.cds.freeze = 0;
// 二阶段切换
boss.hp = boss.maxHp * 0.5 + 1;
boss.takeHit(10, { x: 0, z: 1 }, 5, {});
check(boss.phase === 2, 'Boss 血量低于 50% 进入二阶段');
check(!boss.dead, 'Boss 二阶段仍存活');
// Boss 重踏攻击
boss.hp = boss.maxHp;
boss.phase = 1;
P.hp = P.maxHp;
game.cheats.set('invincible', false, { quiet: true });
boss.atkCd = 0;
boss.state = 'windup';
boss.windupT = 0.01;
boss.bossMove = 'slam';
tick(12);
check(P.hp < P.maxHp, 'Boss 重踏攻击造成伤害 (' + P.maxHp + ' → ' + P.hp.toFixed(1) + ')');
game.cheats.set('invincible', true, { quiet: true });
// 清掉 Boss 避免干扰后续测试
boss.dead = true;
boss.respawnT = 99999;
boss.hp = 0;


// ---------- 移动 ----------
game.cameraYaw = 0;
const x0 = P.pos.x, z0 = P.pos.z;
WK.input.simulateKey('KeyW', true);
tick(60);
WK.input.simulateKey('KeyW', false);
check(P.pos.z - z0 > 3, '按住 W 1 秒向前移动超过 3 米 (' + (P.pos.z - z0).toFixed(2) + 'm)');

// ---------- 跳跃 ----------
const yg = P.pos.y;
WK.input.simulateKey('Space', true);
tick(8);
WK.input.simulateKey('Space', false);
check(P.pos.y > yg + 0.5, '跳跃离地超过 0.5 米');

// ---------- 战斗：轻击命中 ----------
wolf0.dead = false; wolf0.hp = wolf0.maxHp; wolf0.frozenT = 0;
wolf0.pos.set(P.pos.x, P.pos.y, P.pos.z + 2);
wolf0.vel.set(0, 0, 0); wolf0.knockVel.set(0, 0, 0);
wolf0.aggroMemory = 0; wolf0.state = 'patrol'; wolf0.atkCd = 999; wolf0.freeze(5);
wolf0.root.position.copy(wolf0.pos);
game.cameraYaw = 0; P.yaw = 0;
const hpBefore = wolf0.hp;
WK.input.simulateButton(0, true);
tick(15);
WK.input.simulateButton(0, false);
tick(10);
check(wolf0.hp < hpBefore, '金箍棒轻击命中狼妖 (' + hpBefore + ' → ' + wolf0.hp.toFixed(1) + ')');

// ---------- 一击必杀 ----------
game.cheats.set('oneHit', true, { quiet: true });
wolf0.dead = false; wolf0.hp = wolf0.maxHp;
wolf0.pos.set(P.pos.x, P.pos.y, P.pos.z + 2);
wolf0.vel.set(0, 0, 0); wolf0.knockVel.set(0, 0, 0);
wolf0.aggroMemory = 0; wolf0.state = 'patrol'; wolf0.atkCd = 999; wolf0.freeze(5);
const killsBefore = game.combat.kills;
WK.input.simulateButton(0, true);
tick(15);
WK.input.simulateButton(0, false);
tick(5);
check(wolf0.dead === true, '一击必杀：狼妖被秒杀');
check(game.combat.kills === killsBefore + 1, '击杀数 +1');
game.cheats.set('oneHit', false, { quiet: true });

// ---------- F3 帧率显示 ----------
WK.input.simulateKey('F3', true);
tick(2);
WK.input.simulateKey('F3', false);
check(game.fpsMeterOn === true, 'F3 打开帧率显示');
WK.input.simulateKey('F3', true);
tick(2);
WK.input.simulateKey('F3', false);
check(game.fpsMeterOn === false, '再按 F3 关闭帧率显示');

// ---------- 无敌 ----------
game.cheats.set('invincible', true, { quiet: true });
P.hp = 50;
const wolfA = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 1.5);
wolfA.atkCd = 0;
tick(10);
wolfA.windupT = 0.01; wolfA.state = 'windup';
tick(20);
check(P.hp === 50, '无敌：狼妖攻击不掉血');

// ---------- 敌人攻击扣血（无敌关闭） ----------
game.cheats.set('invincible', false, { quiet: true });
const hp2 = P.hp;
wolfA.atkCd = 0; wolfA.windupT = 0.01; wolfA.state = 'windup';
tick(30);
check(P.hp < hp2, '关闭无敌后狼妖攻击会扣血 (' + hp2 + ' → ' + P.hp.toFixed(1) + ')');

// ---------- 回归：敌人攻击冷却递减（曾导致敌人只能攻击一次） ----------
clearEnemies();
P.hp = P.maxHp;
P.teleport(0, undefined, 10);
const wolfB = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfB.atkCd = 0;
wolfB.state = 'windup';
wolfB.windupT = 0.01;
tick(12);
const hpAfter1 = P.hp;
check(P.hp < P.maxHp, '敌人第一次攻击命中 (' + P.maxHp + ' → ' + hpAfter1.toFixed(1) + ')');
tick(Math.round(2.2 / DT));
check(P.hp < hpAfter1, '攻击冷却结束后敌人再次攻击（atkCd 递减修复，' + hpAfter1.toFixed(1) + ' → ' + P.hp.toFixed(1) + '）');
game.cheats.set('invincible', true, { quiet: true });
P.hp = P.maxHp;

// ---------- 定身术 ----------
const wolfF = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.y, P.pos.z + 2);
wolfF.hp = wolfF.maxHp;
game.cheats.set('infiniteMana', true, { quiet: true });
check(game.spells.cast('freeze') === true, '定身术施放成功');
check(wolfF.frozenT > 0, '定身术：狼妖被冰封');
tick(Math.round(4.5 / DT));
check(wolfF.frozenT <= 0, '定身术：4 秒后解冻');
// 定身滑行回归：给狼一个突进/击退速度再冻结，位置必须纹丝不动
wolfF.vel.set(8, 0, 8);
wolfF.knockVel.set(3, 0, 3);
const fpx = wolfF.pos.x, fpz = wolfF.pos.z;
wolfF.freeze(2);
tick(30);
check(Math.hypot(wolfF.pos.x - fpx, wolfF.pos.z - fpz) < 0.01, '定身瞬间清零速度（突进中定住不再滑行）');
wolfF.frozenT = 0;
game.cheats.set('infiniteMana', false, { quiet: true });
P.mp = 0;
check(game.spells.cast('freeze') === false, '法力不足时定身术施放失败');
P.mp = P.maxMp;

// ---------- 分身术（清场 + 冰封靶子确保分身锁定并追上） ----------
clearEnemies();
const wolfF2 = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.y, P.pos.z + 3);
wolfF2.hp = wolfF2.maxHp;
wolfF2.freeze(5);
const chp = wolfF2.hp;
game.spells.cds.clone = 0;
check(game.spells.cast('clone') === true, '分身术施放成功');
check(game.spells.clones.length === 1, '金色分身已生成');
tick(180); // 3 秒
check(wolfF2.hp < chp, '分身攻击命中敌人 (' + chp + ' → ' + wolfF2.hp.toFixed(1) + ')');
tick(Math.round(12 / DT));
check(game.spells.clones.length === 0, '分身 12 秒后消散');
wolfF2.frozenT = 0;

// ---------- 技能冷却 / 无冷却 ----------
P.mp = P.maxMp;
game.spells.cds.freeze = 0;
check(game.spells.cast('freeze') === true, '第一次定身术成功');
game.spells.cds.clone = 0;
check(game.spells.cast('freeze') === false, '冷却期内第二次定身术失败');
game.cheats.set('noCooldown', true, { quiet: true });
check(game.spells.cast('freeze') === true, '开启「技能无冷却」后立刻可再次施放');
game.cheats.set('noCooldown', false, { quiet: true });

// ---------- 加速 x5 ----------
clearEnemies();
game.cheats.set('speed5', true, { quiet: true });
check(game.cheats.speedMultiplier() === 5, 'speedMultiplier 返回 5');
game.cameraYaw = 0;
P.teleport(10, undefined, 10);
const za = P.pos.z;
WK.input.simulateKey('KeyW', true);
tick(45);
WK.input.simulateKey('KeyW', false);
const d1 = P.pos.z - za;
P.teleport(10, undefined, 10);
game.cheats.set('speed5', false, { quiet: true });
WK.input.simulateKey('KeyW', true);
tick(45);
WK.input.simulateKey('KeyW', false);
const d2 = P.pos.z - za;
check(d1 > d2 * 3.5, '加速 x5 生效（x5=' + d1.toFixed(1) + 'm / x1=' + d2.toFixed(1) + 'm）');
check(game.cheats.speedMultiplier() === 1, '关闭加速后倍率恢复 1');

// ---------- 无限跳跃 ----------
P.teleport(10, undefined, 10);
WK.input.simulateKey('Space', true); tick(2); WK.input.simulateKey('Space', false);
tick(10);
WK.input.simulateKey('Space', true); tick(2); WK.input.simulateKey('Space', false);
tick(1);
check(P.airJumps === 1, '二段跳消耗 1 次空中跳跃');
const vy3 = P.vel.y;
WK.input.simulateKey('Space', true); tick(2); WK.input.simulateKey('Space', false);
tick(2);
check(P.vel.y < vy3 + 0.05 && P.airJumps === 1, '普通模式第三次空中跳跃无效（未重置上升速度）');
game.cheats.set('infiniteJump', true, { quiet: true });
WK.input.simulateKey('Space', true); tick(2); WK.input.simulateKey('Space', false);
tick(1);
check(P.vel.y > 0, '无限跳跃：空中再次跳跃成功');
game.cheats.set('infiniteJump', false, { quiet: true });

// ---------- 穿墙 ----------
P.teleport(20, undefined, 20);
game.world.colliders.push({ type: 'circle', x: 20, z: 24, r: 1.2, solidPlayer: true, solidEnemy: true, solidRay: true });
game.cameraYaw = 0;
WK.input.simulateKey('KeyW', true);
tick(45);
const blockedZ = P.pos.z;
WK.input.simulateKey('KeyW', false);
check(24 - blockedZ > 1.0, '无穿墙时被碰撞体挡住 (' + blockedZ.toFixed(2) + ')');
game.cheats.set('noclip', true, { quiet: true });
WK.input.simulateKey('KeyW', true);
tick(45);
WK.input.simulateKey('KeyW', false);
check(P.pos.z > 25.2, '穿墙开启后穿过碰撞体 (' + P.pos.z.toFixed(2) + ')');
game.cheats.set('noclip', false, { quiet: true });

// ---------- 飞行 ----------
P.teleport(30, undefined, 30);
game.cheats.set('fly', true, { quiet: true });
const yf0 = P.pos.y;
WK.input.simulateKey('Space', true);
tick(60);
WK.input.simulateKey('Space', false);
check(P.pos.y > yf0 + 3, '飞行模式：按住空格上升超过 3 米');
game.cheats.set('fly', false, { quiet: true });

// ---------- F1 作弊面板与数字热键 ----------
check(game.cheats.panelOpen === false, '作弊面板默认关闭');
WK.input.simulateKey('F1', true);
tick(2);
WK.input.simulateKey('F1', false);
check(game.cheats.panelOpen === true, '按 F1 呼出作弊面板（逻辑状态切换）');
WK.input.simulateKey('Digit4', true);
tick(2);
WK.input.simulateKey('Digit4', false);
check(game.cheats.isOn('oneHit') === true, '面板开启时数字键 4 切换「一击必杀」');
WK.input.simulateKey('F1', true);
tick(2);
WK.input.simulateKey('F1', false);
check(game.cheats.panelOpen === false, '再按 F1 隐藏作弊面板');
WK.input.simulateKey('Digit4', true);
tick(2);
WK.input.simulateKey('Digit4', false);
check(game.cheats.isOn('oneHit') === true, '面板关闭时数字键不生效（一击必杀保持开启）');
game.cheats.set('oneHit', false, { quiet: true });

// ---------- 无限生命（临时关闭无敌，直接调用 takeDamage） ----------
game.cheats.set('invincible', false, { quiet: true });
game.cheats.set('infiniteHealth', true, { quiet: true });
P.hp = 30;
P.takeDamage(40, { x: 0, z: 1 }, 'test');
check(P.hp === P.maxHp, '无限生命：受伤后生命锁定满值');
game.cheats.set('infiniteHealth', false, { quiet: true });
game.cheats.set('invincible', true, { quiet: true });

// ---------- 死亡 / 重生 ----------
P.hp = 10;
game.cheats.set('invincible', false, { quiet: true });
P.takeDamage(99999, { x: 0, z: 1 }, 'test');
check(game.state === 'dead' && P.dead, '生命归零进入死亡状态');
game.respawn();
check(game.state === 'playing' && !P.dead && P.hp === P.maxHp, 'R 键重生：状态恢复、血量回满');
game.cheats.set('invincible', true, { quiet: true });

// ---------- 玩家与敌人碰撞体积 ----------
clearEnemies();
P.teleport(0, undefined, 0);
const wc = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 0.3);
wc.atkCd = 999;
tick(10);
const dSep = Math.hypot(P.pos.x - wc.pos.x, P.pos.z - wc.pos.z);
check(dSep > 0.8, '玩家与敌人有碰撞体积，无法重叠（间距 ' + dSep.toFixed(2) + 'm）');

// ---------- 棍式与棍势：劈棍蓄力重击（0/2/3 格棍势） ----------
check(P.stance === 'smash', '默认棍式为劈棍');
const g2 = game.debugSpawnEnemy('golem', P.pos.x, P.pos.z + 2.5);
g2.atkCd = 999;
g2.hp = g2.maxHp;
// 0 棍势：基础劈击
WK.input.simulateButton(2, true);
tick(6);
check(P.state === 'charge', '劈棍：按住右键进入蓄力状态');
WK.input.simulateButton(2, false);
tick(2);
check(P.attackStage === 3 && P.attackData && P.attackData.heavy && P.attackData.tier === 0, '0 棍势松开发动基础劈击');
tick(120); // 等冷却结束
// 2 棍势：蓄力劈击·破防
P.momentum = 2;
WK.input.simulateButton(2, true);
tick(60);
check(P.chargeT >= WK.CFG.player.stances.smash.maxCharge * 0.99, '蓄力到达满值');
const ghp0 = g2.hp;
WK.input.simulateButton(2, false);
tick(2);
check(P.attackStage === 3 && P.attackData && P.attackData.tier === 2 && P.attackData.guardBreak, '2 棍势释放蓄力劈击·破防');
tick(60);
check(g2.hp < ghp0, '破防劈击命中 (' + ghp0 + ' → ' + g2.hp.toFixed(1) + ')');
check(P.momentum === 0, '重击消耗全部棍势');
tick(120);
// 3 棍势：震荡波范围命中多敌
P.momentum = 3;
const wShock = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 3);
wShock.atkCd = 999;
wShock.hp = wShock.maxHp;
const wShockHp = wShock.hp;
const g2Hp2 = g2.hp;
WK.input.simulateButton(2, true);
tick(10);
WK.input.simulateButton(2, false);
tick(40);
check(wShock.hp < wShockHp || g2.hp < g2Hp2, '3 棍势震荡波范围命中');
check(P.momentum === 0, '震荡波后棍势清零');

// ---------- 棍花格挡：弹反投石 ----------
const g3 = game.debugSpawnEnemy('golem', P.pos.x + 8, P.pos.z);
g3.hp = g3.maxHp;
g3.atkCd = 999;
const ghp3b = g3.hp;
const from = new THREE.Vector3(P.pos.x + 3, P.pos.y + 2.2, P.pos.z);
const pr = new WK.Projectile(game, g3, from, new THREE.Vector3(-1, 0, 0), { projSpeed: 10, projDmg: 14, projGravity: 0, color: 0x6d6d74, size: 0.32, shape: 'rock' });
game.projectiles.push(pr);
WK.input.simulateKey('KeyF', true);
tick(2);
WK.input.simulateKey('KeyF', false);
check(P.parryT > 0, '铜头铁臂启动');
tick(30);
check(pr.parried === true, '铜头铁臂弹反投石');
tick(60);
check(g3.hp < ghp3b, '弹反的投石飞回命中投掷者 (' + ghp3b + ' → ' + g3.hp.toFixed(1) + ')');

// ---------- 敌人远程攻击（狼妖·妖风自动施放） ----------
const wolfW = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 10);
wolfW.atkCd = 0;
wolfW.hp = wolfW.maxHp;
const projBefore = game.projectiles.length;
tick(Math.round(1.0 / DT));
check(game.projectiles.length > projBefore, '狼妖在远程距离自动施放妖风');

// ---------- 完美闪避：子弹时间 ----------
const wolfC = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfC.atkCd = 999;
wolfC.state = 'windup';
wolfC.windupT = 0.2; // 命中前 0.2 秒
WK.input.simulateKey('ShiftLeft', true);
tick(2);
WK.input.simulateKey('ShiftLeft', false);
check(game.slowT > 0 && game.timeScale < 1, '完美闪避触发子弹时间（slowT=' + game.slowT.toFixed(2) + '）');
tick(170); // ~2.8 秒真实时间
check(Math.abs(game.timeScale - 1) < 0.01, '子弹时间结束后时间流速恢复');
P.counterT = 0; // 清除识破窗口，后续测试普通重击

// ---------- 锁定系统（Q） ----------
game.cycleLockTarget();
check(game.lockTarget !== null, 'Q 锁定最近敌人');
const lk = game.lockTarget;
lk.freeze(3); // 冻结目标保证其静止，验证视角收敛
tick(40);
const la = Math.atan2(lk.pos.x - P.pos.x, lk.pos.z - P.pos.z);
const camErr = Math.abs(WK.util.angleDiff(game.cameraYaw, la));
check(camErr < 0.5, '锁定后视角自动朝向目标（误差 ' + camErr.toFixed(2) + ' rad）');
game.cycleLockTarget();
check(game.lockTarget !== lk, '再按 Q 切换到另一个敌人');
game.lockTarget = null;

// ---------- 视角方向（标准第三人称，不再反转） ----------
game.settings.set('sens', 1.0);
game.cameraYaw = 0;
game.cameraPitch = 0.3;
WK.input.simulateLook(120, 0); // 鼠标右移
tick(1);
check(game.cameraYaw < 0, '鼠标右移 → 视角右转（修复左右反转，yaw=' + game.cameraYaw.toFixed(3) + '）');
const pitch0 = game.cameraPitch;
WK.input.simulateLook(0, 120); // 鼠标下移
tick(1);
check(game.cameraPitch > pitch0, '鼠标下移 → 视角下压（标准 Y 方向）');
// W 前进 = 远离镜头：相机在 -z 一侧，W 应朝 +z
game.cameraYaw = 0;
P.teleport(0, undefined, 0);
const zA = P.pos.z;
WK.input.simulateKey('KeyW', true);
tick(30);
WK.input.simulateKey('KeyW', false);
check(P.pos.z > zA + 1, 'W 前进方向正确（远离镜头，+' + (P.pos.z - zA).toFixed(1) + 'm）');

// ---------- 视角设置：反转 / 固定视角 ----------
game.settings.set('invertX', true);
game.cameraYaw = 0;
WK.input.simulateLook(120, 0);
tick(1);
check(game.cameraYaw > 0, '开启「反转 X 轴」后方向颠倒');
game.settings.set('invertX', false);
game.settings.set('fixedCamera', true);
const fy = game.cameraYaw;
WK.input.simulateLook(200, 80);
tick(1);
check(Math.abs(game.cameraYaw - fy) < 1e-9, '固定视角：鼠标不再转动镜头');
check(game.settings.get('fixedCamera') === true, '固定视角设置已保存到设置对象');
game.settings.set('fixedCamera', false);
game.settings.set('sens', 2.0);
game.cameraYaw = 0;
WK.input.simulateLook(120, 0);
tick(1);
const dSens = -0 - game.cameraYaw; // 灵敏度 2.0 时转幅约为 1.0 的两倍
check(dSens > 0.4, '灵敏度调节生效（转幅 ' + dSens.toFixed(3) + ' rad）');
game.settings.set('sens', 1.0);
game.settings.reset();
check(game.settings.get('sens') === 1.0 && game.settings.get('dist') === 7.2 && game.settings.get('fixedCamera') === false, '视角设置重置默认成功');

// ---------- 键盘左右平移（A/D 应为屏幕左右，不再反转） ----------
clearEnemies();
game.cameraYaw = 0; // 相机在 -z 侧，屏幕右方 = -x
P.teleport(0, undefined, 0);
const xD0 = P.pos.x;
WK.input.simulateKey('KeyD', true);
tick(30);
WK.input.simulateKey('KeyD', false);
check(P.pos.x < xD0 - 0.5, 'D 键向右平移（屏幕右方，Δx=' + (P.pos.x - xD0).toFixed(2) + '）');
const xA0 = P.pos.x;
WK.input.simulateKey('KeyA', true);
tick(30);
WK.input.simulateKey('KeyA', false);
check(P.pos.x > xA0 + 0.5, 'A 键向左平移（屏幕左方，Δx=' + (P.pos.x - xA0).toFixed(2) + '）');

// ---------- 触屏虚拟摇杆输入 ----------
P.teleport(0, undefined, 0);
WK.input.setVirtualMove(0, 1); // 上推 = 前进
tick(30);
WK.input.setVirtualMove(0, 0);
check(P.pos.z > 1.0, '虚拟摇杆上推 = 前进（+' + P.pos.z.toFixed(2) + 'm）');
const xv0 = P.pos.x;
WK.input.setVirtualMove(-1, 0); // 左推 = 屏幕左方（+x）
tick(30);
WK.input.setVirtualMove(0, 0);
check(P.pos.x > xv0 + 0.5, '虚拟摇杆左推 = 屏幕左方');

// ---------- 回血：击杀回血 + 调息回血 ----------
P.teleport(0, undefined, 0);
P.hp = 50;
const wolfH = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfH.atkCd = 999;
wolfH.hp = wolfH.maxHp;
game.autoLockMobile();
check(game.lockTarget === wolfH, '手机辅助瞄准：自动锁定最近敌人');
game.lockTarget = null;
game.cheats.set('oneHit', true, { quiet: true });
game.cameraYaw = 0; P.yaw = 0;
WK.input.simulateButton(0, true);
tick(20);
WK.input.simulateButton(0, false);
tick(5);
check(wolfH.dead === true, '一击必杀：目标死亡');
check(P.hp === 60, '击杀回血 +10（50 → ' + P.hp + '）');
game.cheats.set('oneHit', false, { quiet: true });
P.hp = 95;
const wolfH2 = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfH2.hp = 1; wolfH2.atkCd = 999;
WK.input.simulateButton(0, true);
tick(20);
WK.input.simulateButton(0, false);
tick(5);
check(P.hp === P.maxHp, '击杀回血不超过上限（95 → ' + P.hp + '）');
// 调息回血
P.hp = 40;
tick(10); // 等上一击收招结束
WK.input.simulateKey('KeyB', true);
tick(60); // 1 秒
check(P.hp >= 53, '调息回血：按住 B 每秒回复约 15（40 → ' + P.hp.toFixed(1) + '）');
WK.input.simulateKey('KeyB', false);
const hpM = P.hp;
WK.input.simulateKey('KeyB', true);
WK.input.simulateKey('KeyW', true); // 移动中断调息
tick(60);
WK.input.simulateKey('KeyB', false);
WK.input.simulateKey('KeyW', false);
check(Math.abs(P.hp - hpM) < 1, '移动时调息中断（不再回血）');
check(P.meditating === false, '移动后调息状态复位');

// ---------- 打击感：顿帧 + 受击反馈 ----------
clearEnemies();
P.teleport(0, undefined, 0); // 远离祭坛等碰撞体，保证敌人生成点空旷
game.cameraYaw = 0;
P.yaw = 0;
const wolfD = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfD.atkCd = 999;
wolfD.hp = wolfD.maxHp;
wolfD.frozenT = 0;
let hitFrame = -1;
WK.input.simulateButton(0, true);
for (let i = 0; i < 20 && hitFrame < 0; i++) {
  tick(1);
  if (wolfD.hp < wolfD.maxHp) hitFrame = i;
}
WK.input.simulateButton(0, false);
check(hitFrame >= 0, '轻击命中敌人');
check(game.hitStopT > 0, '命中触发顿帧 60ms（hitStopT=' + game.hitStopT.toFixed(3) + '）');
check(wolfD.staggerT > 0, '敌人受击进入硬直');
check(wolfD.knockVel.lengthSq() > 0, '敌人受击产生击退');
check(wolfD.flashT > 0, '敌人受击闪白');
tick(10);

// ---------- 四段连击 + 挑空 + 棍势积攒 ----------
clearEnemies();
game.cheats.set('invincible', true, { quiet: true });
P.teleport(0, undefined, 0);
game.cameraYaw = 0; P.yaw = 0;
const wolfCombo = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfCombo.atkCd = 999;
wolfCombo.hp = 9999; // 打不死，专注验证连招
P.momentum = 0;
let maxStage = 0, launched = false;
WK.input.simulateButton(0, true);
for (let f = 0; f < 140; f++) {
  tick(1);
  if (f % 6 === 0) WK.input.simulateButton(0, true);
  else if (f % 6 === 3) WK.input.simulateButton(0, false);
  if (P.attackStage > maxStage) maxStage = P.attackStage;
  if (wolfCombo.airborne) launched = true;
  if (f > 20 && P.attackStage === -1 && P.attackT <= 0) break;
}
WK.input.simulateButton(0, false);
check(maxStage === 3, '四段连击可完整打出（到达第四段）');
check(launched, '第四段挑空将敌人击飞（airborne）');
check(P.momentum === 3, '轻击命中积攒棍势至 3 格（满势）');

// ---------- 完美闪避积攒棍势 ----------
P.momentum = 0;
const wolfPD = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wolfPD.atkCd = 999;
wolfPD.state = 'windup';
wolfPD.windupT = 0.2;
WK.input.simulateKey('ShiftLeft', true);
tick(2);
WK.input.simulateKey('ShiftLeft', false);
check(P.momentum >= 1, '完美闪避积攒 1 格棍势（' + P.momentum + ' 格）');
tick(170); // 等子弹时间结束
P.counterT = 0; // 清除识破窗口，后续测试普通重击

// ---------- 棍式切换（X 循环） ----------
WK.input.simulateKey('KeyX', true); tick(2); WK.input.simulateKey('KeyX', false);
check(P.stance === 'thrust', 'X 切换：劈棍 → 戳棍');
WK.input.simulateKey('KeyX', true); tick(2); WK.input.simulateKey('KeyX', false);
check(P.stance === 'pillar', 'X 切换：戳棍 → 立棍');
WK.input.simulateKey('KeyX', true); tick(2); WK.input.simulateKey('KeyX', false);
check(P.stance === 'smash', 'X 切换：立棍 → 劈棍（循环）');

// ---------- 戳棍：远程突刺 + 攻击空中敌人 ----------
clearEnemies();
P.teleport(10, undefined, 10); // 远离祭坛等碰撞体，保证空旷
P.stance = 'thrust';
P.momentum = 1;
game.cameraYaw = 0; P.yaw = 0;
const wFar = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 5);
wFar.atkCd = 999;
wFar.hp = wFar.maxHp;
const wFarHp = wFar.hp;
WK.input.simulateButton(2, true); tick(2); WK.input.simulateButton(2, false);
tick(30);
check(wFar.hp < wFarHp, '戳棍突刺命中 5 米外敌人 (' + wFarHp + ' → ' + wFar.hp.toFixed(1) + ')');
check(P.momentum === 0, '戳棍消耗棍势');
tick(110); // 等冷却
P.stance = 'thrust';
P.momentum = 1;
wFar.hp = 500;
wFar.pos.set(P.pos.x, P.pos.y, P.pos.z + 3);
wFar.setAirborne(7);
tick(8); // 升空
const wAirY = wFar.pos.y;
check(wFar.airborne && wAirY > P.pos.y + 0.5, '目标处于挑空浮空状态 (y=' + wAirY.toFixed(2) + ')');
const wAirHp = wFar.hp;
WK.input.simulateButton(2, true); tick(2); WK.input.simulateButton(2, false);
tick(25);
check(wFar.hp < wAirHp, '戳棍可攻击空中（挑空）敌人 (' + wAirHp + ' → ' + wFar.hp.toFixed(1) + ')');

// ---------- 立棍：撑棍腾空 + 地面攻击闪避 + 范围横扫 ----------
clearEnemies();
tick(110); // 等上一次重击冷却结束
P.teleport(0, undefined, 0);
P.stance = 'pillar';
P.momentum = 1;
game.cameraYaw = 0; P.yaw = 0;
const wVault = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wVault.atkCd = 999;
wVault.hp = wVault.maxHp;
const wVHp = wVault.hp;
WK.input.simulateButton(2, true); tick(2); WK.input.simulateButton(2, false);
tick(10); // 上升段
check(P.vaultT > 0 && P.pos.y > 2.0, '立棍撑棍腾空上升 (y=' + P.pos.y.toFixed(2) + 'm)');
// 腾空期间地面攻击落空
game.cheats.set('invincible', false, { quiet: true });
P.hp = P.maxHp;
wVault.atkCd = 0; wVault.windupT = 0.01; wVault.state = 'windup';
tick(5);
check(P.hp === P.maxHp, '立棍腾空期间地面攻击落空（不受伤）');
game.cheats.set('invincible', true, { quiet: true });
tick(55); // 空中横扫 + 落地
check(wVault.hp < wVHp, '立棍空中横扫命中敌人 (' + wVHp + ' → ' + wVault.hp.toFixed(1) + ')');
check(P.vaultT <= 0 && P.grounded === true, '立棍落地恢复');

// ---------- 破防：打断前摇 + 长硬直 ----------
tick(120); // 等重击冷却
P.stance = 'smash';
P.momentum = 2;
const wGB = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wGB.atkCd = 999;
wGB.hp = 500;
wGB.state = 'windup';
wGB.windupT = 0.5; // 前摇中
WK.input.simulateButton(2, true); tick(2); WK.input.simulateButton(2, false);
tick(30);
check(wGB.state !== 'windup', '破防打断敌人前摇');
check(wGB.staggerT > 0.3, '破防造成长硬直 (staggerT=' + wGB.staggerT.toFixed(2) + ')');
check(P.momentum === 0, '破防劈击消耗棍势');

// ---------- 酒葫芦 ----------
clearEnemies();
P.hp = 30;
const gourdBefore = P.gourdCharges;
WK.input.simulateKey('KeyR', true); tick(1); WK.input.simulateKey('KeyR', false);
check(P.gourdCharges === gourdBefore - 1 && P.hp > 30, '酒葫芦回血并消耗次数');
const gGolem = game.debugSpawnEnemy('golem', P.pos.x, P.pos.z + 2);
gGolem.hp = 1; gGolem.atkCd = 999;
game.cheats.set('oneHit', true, { quiet: true });
WK.input.simulateButton(0, true); tick(20); WK.input.simulateButton(0, false);
tick(5);
check(P.gourdCharges === gourdBefore, '击杀精英恢复酒葫芦次数');
game.cheats.set('oneHit', false, { quiet: true });

// ---------- 变身术 ----------
game.cheats.set('infiniteMana', true, { quiet: true });
game.cheats.set('invincible', false, { quiet: true });
P.mp = P.maxMp;
WK.input.simulateKey('KeyV', true); tick(1); WK.input.simulateKey('KeyV', false);
check(P.transformT > 0 && P.transformHp > 0, '变身巨猿激活');
const bodyHp = P.hp;
P.takeDamage(50, { x: 0, z: 1 }, 'test');
check(P.hp === bodyHp && P.transformHp < P.transformMaxHp, '变身期间受伤不扣本体');
P.endTransform();
game.cheats.set('invincible', true, { quiet: true });
game.cheats.set('infiniteMana', false, { quiet: true });

// ---------- 法宝 ----------
const treasureIdx0 = P.treasureIndex;
WK.input.simulateKey('KeyY', true); tick(1); WK.input.simulateKey('KeyY', false);
check(P.treasureIndex === (treasureIdx0 + 1) % WK.CFG.treasures.list.length, '法宝槽切换');
const wTreasure = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 3);
wTreasure.hp = 50; wTreasure.atkCd = 999;
const wTreasureHp = wTreasure.hp;
P.treasureIndex = 0; // 芭蕉扇
P.treasureCd = 0;
WK.input.simulateKey('KeyT', true); tick(1); WK.input.simulateKey('KeyT', false);
tick(5);
check(wTreasure.hp < wTreasureHp, '芭蕉扇吹飞/伤害前方敌人');

// ---------- 处决 ----------
clearEnemies();
P.teleport(0, undefined, 10);
game.cameraYaw = 0; P.yaw = 0;
const wExec = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 1.5);
wExec.hp = 1; wExec.freeze(2);
const execHp = wExec.hp;
WK.input.simulateKey('KeyE', true); tick(1); WK.input.simulateKey('KeyE', false);
tick(5);
check(wExec.dead === true, '处决击杀低血量定身敌人');

// ---------- 识破反击 ----------
P.counterT = 2;
P.heavyCd = 0;
P.attackT = 0;
P.attackStage = -1;
P.attackData = null;
P.momentum = 3;
const wCounter = game.debugSpawnEnemy('wolf', P.pos.x, P.pos.z + 2);
wCounter.hp = 500; wCounter.atkCd = 999;
WK.input.simulateButton(2, true); tick(1); WK.input.simulateButton(2, false);
tick(2);
check(P.counterT === 0 && P.attackData && P.attackData.counter === true, '识破反击触发（完美闪避/弹反后重击）');

// ---------- 妖怪图鉴 / 新妖怪类型 ----------
clearEnemies();
P.teleport(0, undefined, 0);
P.attackT = 0; P.attackStage = -1; P.attackData = null;
game.cameraYaw = 0; P.yaw = 0;
const wSnake = game.debugSpawnEnemy('snake', P.pos.x, P.pos.z + 2);
wSnake.hp = 1; wSnake.atkCd = 999; wSnake.freeze(5);
game.cheats.set('oneHit', true, { quiet: true });
WK.input.simulateButton(0, true); tick(10); WK.input.simulateButton(0, false); tick(5);
check(game.codex.snake === true && game.exp > 0, '击败蛇妖解锁图鉴并获取经验');
game.cheats.set('oneHit', false, { quiet: true });
const wTiger = game.debugSpawnEnemy('tiger', P.pos.x, P.pos.z + 2);
check(wTiger.isElite === true && wTiger.name() === '虎先锋', '虎先锋精英生成');
const wBear = game.debugSpawnEnemy('bear', P.pos.x, P.pos.z + 2);
check(wBear.cfg.backWeak === true, '黑熊精背后弱点配置');
const wBull = game.debugSpawnEnemy('bull', P.pos.x, P.pos.z + 2);
check(wBull.name() === '牛魔王' && wBull.isBoss, '牛魔王 Boss 生成');
const wBone = game.debugSpawnEnemy('baigu', P.pos.x, P.pos.z + 2);
check(wBone.name() === '白骨精' && wBone.isBoss, '白骨精 Boss 生成');
const wWind = game.debugSpawnEnemy('huangfeng', P.pos.x, P.pos.z + 2);
check(wWind.name() === '黄风怪' && wWind.isBoss, '黄风怪 Boss 生成');

// ---------- 自定义按键 ----------
WK.KeyBinds.set('jumpKey', 'KeyU');
check(WK.KeyBinds.get('jumpKey') === 'KeyU', '自定义按键保存/读取');
WK.KeyBinds.reset();
check(WK.KeyBinds.get('jumpKey') === 'Space', '自定义按键恢复默认');

// ---------- AI 长跑稳定性 ----------
let stable = true;
tick(600, (i) => {
  if (i === 100) { // 走到狼群中间引战
    P.teleport(4, undefined, 8);
  }
  for (const e of game.enemies) {
    if (!isFinite(e.pos.x) || !isFinite(e.pos.y) || !isFinite(e.pos.z)) stable = false;
  }
  for (const pr of game.projectiles) {
    if (!isFinite(pr.pos.x) || !isFinite(pr.pos.y) || !isFinite(pr.pos.z)) stable = false;
  }
  if (!isFinite(P.pos.x) || !isFinite(P.pos.y) || !isFinite(P.pos.z)) stable = false;
});
check(stable, '10 秒混战（引怪+法术+远程+弹反）后所有实体坐标有限（无 NaN）');
check(game.cheats.isOn('invincible'), '作弊状态在测试中保持开启');
game.cheats.resetAll();
check(game.cheats.defs.every(d => !d.on), '「全部关闭」后所有作弊复位');

console.log('\n=== 结果：' + pass + ' 通过 / ' + fail + ' 失败 ===');
process.exit(fail > 0 ? 1 : 0);
