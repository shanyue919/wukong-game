'use strict';
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const THREE = require(path.join(ROOT, 'lib', 'three.min.js'));
const sandbox = { console, Math, JSON, Date, Object, Array, Number, String, Boolean, Infinity, NaN, undefined, parseInt, parseFloat, isNaN, isFinite, THREE, performance: { now: () => Date.now() } };
vm.createContext(sandbox);
sandbox.window = sandbox;
const FILES = ['config.js', 'util.js', 'audio.js', 'input.js', 'particles.js', 'scene.js', 'player.js', 'enemies.js', 'combat.js', 'spell.js', 'cheat.js', 'settings.js', 'touch.js', 'ui.js', 'main.js'];
for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), sandbox, { filename: f });
const WK = sandbox.window.WK;
const game = WK.createHeadlessGame();
let draws = 0, tris = 0, instanced = 0, instCount = 0;
game.scene.traverse((o) => {
  if (o.isMesh || o.isPoints || o.isSprite || o.isLine) draws++;
  if (o.isMesh && o.geometry) {
    const pos = o.geometry.attributes.position;
    if (pos) tris += Math.floor(pos.count / 3);
    if (o.isInstancedMesh) { instanced++; instCount += o.count; }
  }
});
console.log('DRAW ' + draws + ' TRI ' + Math.round(tris / 1000) + 'k INSTANCED-MESHES ' + instanced + ' INSTANCE-COUNT ' + instCount);
