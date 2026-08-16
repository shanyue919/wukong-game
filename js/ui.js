/* =========================================================
 * ui.js — UI 模块：HUD（生命/法力/技能冷却/击杀数）、
 *         准星、受击红屏、飘字提示、开始/暂停/死亡/帮助界面
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  const HELP_HTML =
    '<h3 class="ov-sub">操作说明</h3>' +
    '<div class="controls"><table>' +
    '<tr><td>W / A / S / D</td><td>移动（方向键亦可）</td></tr>' +
    '<tr><td>鼠标</td><td>转动视角（指针锁定）</td></tr>' +
    '<tr><td>鼠标左键 / J</td><td>金箍棒四段连击（快·快·横扫·挑空，命中积攒棍势）</td></tr>' +
    '<tr><td>鼠标右键 / K</td><td>重击：消耗全部棍势释放强化攻击（劈棍按住蓄力）</td></tr>' +
    '<tr><td>X</td><td>切换棍式：劈棍（蓄力重击）→ 戳棍（远程突刺）→ 立棍（撑棍腾空横扫）</td></tr>' +
    '<tr><td>F</td><td>铜头铁臂：格挡/弹反，成功震开敌人 + 2 格棍势</td></tr>' +
    '<tr><td>R</td><td>酒葫芦回血（初始 3 次，击杀精英/Boss 恢复 1 次）</td></tr>' +
    '<tr><td>Shift</td><td>翻滚闪避（命中前 0.3 秒内闪避触发残影 + 子弹时间 1.5 秒）</td></tr>' +
    '<tr><td>空格</td><td>跳跃 / 二段跳</td></tr>' +
    '<tr><td>Q</td><td>锁定 / 切换最近敌人（视角跟随）</td></tr>' +
    '<tr><td>C</td><td>定身术（消耗 30 法力，冷却 8 秒，Boss 1 秒）</td></tr>' +
    '<tr><td>E</td><td>处决（低血量+定身/硬直）/ 毫毛分身（3 个分身 12 秒）</td></tr>' +
    '<tr><td>V</td><td>变身术：巨猿 20 秒独立血条，攻击翻倍</td></tr>' +
    '<tr><td>Y / T</td><td>法宝：Y 切换 / T 使用（芭蕉扇、定风珠）</td></tr>' +
    '<tr><td>G</td><td>妖怪图鉴：查看已击败妖怪</td></tr>' +
    '<tr><td>B（按住）</td><td>调息回血：站立不动时每秒回复 15 生命</td></tr>' +
    '<tr><td>—</td><td>每击杀一名敌人回复 10 点生命</td></tr>' +
    '<tr><td>F1</td><td>呼出 / 隐藏作弊菜单</td></tr>' +
    '<tr><td>O</td><td>视角设置（灵敏度 / 反转 / 固定视角，自动保存）</td></tr>' +
    '<tr><td>H</td><td>显示 / 隐藏本帮助</td></tr>' +
    '<tr><td>M</td><td>静音开关</td></tr>' +
    '<tr><td>Esc</td><td>暂停 / 释放鼠标（点击画面继续）</td></tr>' +
    '<tr><td>R</td><td>死亡后重生</td></tr>' +
    '</table></div>' +
    '<div class="ov-hint">点击任意处关闭</div>';

  class UI {
    constructor(game) {
      this.game = game;
      this.dom = null;
      this.toastCount = 0;
      this.flashTimer = null;
      this.fpsTimer = 0;
    }

    init() {
      if (!U.hasDOM()) return;
      const self = this;
      this.dom = {};
      const d = this.dom;

      const hud = document.createElement('div');
      hud.id = 'hud';
      hud.innerHTML =
        '<div class="bar-wrap"><div class="bar-label"><span>齐天大圣</span><span id="hp-text">100/100</span></div>' +
        '<div class="bar"><div class="bar-fill hp" id="hp-fill"></div></div></div>' +
        '<div class="bar-wrap"><div class="bar-label"><span>法力</span><span id="mp-text">100/100</span></div>' +
        '<div class="bar"><div class="bar-fill mp" id="mp-fill"></div></div></div>' +
        '<div class="stat-line"><span class="chip">斩妖 <b id="kill-count">0</b></span>' +
        '<span class="chip">第 <b id="wave-count">1</b> 波</span>' +
        '<span class="chip" id="stance-chip">棍式：<b id="stance-name">劈棍</b></span>' +
        '<span class="chip hidden" id="lock-chip">锁定：<b id="lock-name">-</b></span>' +
        '<span class="chip" id="gourd-chip">葫芦 <b id="gourd-count">3/3</b></span>' +
          '<span class="chip" id="treasure-chip">法宝：<b id="treasure-name">芭蕉扇</b></span>' +
          '<span class="chip hidden" id="meditate-chip">调息回血中…</span>' +
        '<span class="chip hidden" id="speed-chip">速度 x<b id="speed-val">1</b></span>' +
        '<span class="chip hidden" id="fps-chip"><b id="fps-val">60</b> FPS</span></div>' +
        '<div class="cheat-badges" id="cheat-badges"></div>';
      document.body.appendChild(hud);
      d.hpFill = hud.querySelector('#hp-fill');
      d.hpText = hud.querySelector('#hp-text');
      d.mpFill = hud.querySelector('#mp-fill');
      d.mpText = hud.querySelector('#mp-text');
      d.killCount = hud.querySelector('#kill-count');
      d.waveCount = hud.querySelector('#wave-count');
      d.lockChip = hud.querySelector('#lock-chip');
      d.lockName = hud.querySelector('#lock-name');
      d.stanceChip = hud.querySelector('#stance-chip');
      d.stanceName = hud.querySelector('#stance-name');
      d.meditateChip = hud.querySelector('#meditate-chip');
      d.speedChip = hud.querySelector('#speed-chip');
      d.speedVal = hud.querySelector('#speed-val');
      d.fpsChip = hud.querySelector('#fps-chip');
      d.fpsVal = hud.querySelector('#fps-val');
      d.badges = hud.querySelector('#cheat-badges');
      d.gourdCount = hud.querySelector('#gourd-count');
      d.gourdChip = hud.querySelector('#gourd-chip');
      d.treasureName = hud.querySelector('#treasure-name');
      d.treasureChip = hud.querySelector('#treasure-chip');

      // Boss 独立血条（黑风大王）
      const bossBar = document.createElement('div');
      bossBar.id = 'boss-bar';
      bossBar.className = 'hidden';
      bossBar.innerHTML =
        '<div class="boss-name" id="boss-name">黑风大王</div>' +
        '<div class="boss-bar"><div class="boss-fill" id="boss-fill"></div></div>' +
        '<div class="boss-phase" id="boss-phase">一阶段</div>';
      document.body.appendChild(bossBar);
      d.bossBar = bossBar;
      d.bossName = bossBar.querySelector('#boss-name');
      d.bossFill = bossBar.querySelector('#boss-fill');
      d.bossPhase = bossBar.querySelector('#boss-phase');

      // 变身巨猿独立血条
      const transformBar = document.createElement('div');
      transformBar.id = 'transform-bar';
      transformBar.className = 'hidden';
      transformBar.innerHTML =
        '<div class="boss-name">巨猿变身</div>' +
        '<div class="boss-bar transform"><div class="boss-fill transform-fill" id="transform-fill"></div></div>' +
        '<div class="boss-phase" id="transform-time">20.0s</div>';
      document.body.appendChild(transformBar);
      d.transformBar = transformBar;
      d.transformFill = transformBar.querySelector('#transform-fill');
      d.transformTime = transformBar.querySelector('#transform-time');

      // 当前区域名称
      const regionName = document.createElement('div');
      regionName.id = 'region-name';
      regionName.textContent = '花果山';
      document.body.appendChild(regionName);
      d.regionName = regionName;

      // 小地图（M 开关）
      const minimap = document.createElement('div');
      minimap.id = 'minimap';
      minimap.className = 'hidden';
      minimap.innerHTML = '<canvas id="minimap-canvas" width="240" height="240"></canvas>';
      document.body.appendChild(minimap);
      d.minimap = minimap;
      d.minimapCanvas = minimap.querySelector('#minimap-canvas');
      d.minimapCtx = d.minimapCanvas.getContext('2d');

      // 妖怪图鉴（G 开关）
      const codexPanel = document.createElement('div');
      codexPanel.id = 'codex-panel';
      codexPanel.className = 'hidden';
      codexPanel.innerHTML =
        '<div class="cp-title">妖怪图鉴 <span class="cp-sub">G 开关 · 击败解锁</span></div>' +
        '<div class="codex-list" id="codex-list"></div>';
      document.body.appendChild(codexPanel);
      d.codexPanel = codexPanel;
      d.codexList = codexPanel.querySelector('#codex-list');

      // 自定义按键面板
      const keysPanel = document.createElement('div');
      keysPanel.id = 'keys-panel';
      keysPanel.className = 'hidden';
      keysPanel.innerHTML =
        '<div class="cp-title">自定义按键 <span class="cp-sub">点击条目后按下新键</span></div>' +
        '<div class="keys-list" id="keys-list"></div>' +
        '<button class="cp-reset" id="keys-reset">恢复默认</button>' +
        '<button class="cp-reset" id="keys-close" style="background:rgba(255,107,107,0.12);color:#ff9a9a;border-color:rgba(255,107,107,0.4);">关闭</button>';
      document.body.appendChild(keysPanel);
      d.keysPanel = keysPanel;
      d.keysList = keysPanel.querySelector('#keys-list');
      keysPanel.querySelector('#keys-reset').addEventListener('click', function () {
        WK.KeyBinds.reset();
        self.refreshKeysPanel();
        self.toast('按键已恢复默认');
      });
      keysPanel.querySelector('#keys-close').addEventListener('click', function () { self.toggleKeysPanel(false); });

      const spellBar = document.createElement('div');
      spellBar.id = 'spell-bar';
      spellBar.innerHTML =
        '<div class="spell" id="spell-freeze"><div class="cd" id="cd-freeze"></div><div class="spell-glyph">定</div>' +
        '<div class="spell-name">定身术</div><div class="spell-key">C</div></div>' +
        '<div class="spell" id="spell-clone"><div class="cd" id="cd-clone"></div><div class="spell-glyph">分</div>' +
        '<div class="spell-name">分身术</div><div class="spell-key">E</div></div>' +
        '<div class="spell" id="spell-transform"><div class="cd" id="cd-transform"></div><div class="spell-glyph">变</div>' +
        '<div class="spell-name">变身术</div><div class="spell-key">V</div></div>';
      document.body.appendChild(spellBar);
      // 技能键位从配置读取
      const keyLabel = function (code) { return String(code || '').replace('Key', ''); };
      spellBar.querySelector('#spell-freeze .spell-key').textContent = keyLabel(WK.CFG.spells.freeze.key);
      spellBar.querySelector('#spell-clone .spell-key').textContent = keyLabel(WK.CFG.spells.clone.key);
      spellBar.querySelector('#spell-transform .spell-key').textContent = keyLabel(WK.CFG.spells.transform.key);
      d.spellFreeze = spellBar.querySelector('#spell-freeze');
      d.spellClone = spellBar.querySelector('#spell-clone');
      d.spellTransform = spellBar.querySelector('#spell-transform');
      d.cdFreeze = spellBar.querySelector('#cd-freeze');
      d.cdClone = spellBar.querySelector('#cd-clone');
      d.cdTransform = spellBar.querySelector('#cd-transform');

      const chargeBar = document.createElement('div');
      chargeBar.id = 'charge-bar';
      chargeBar.className = 'hidden';
      chargeBar.innerHTML = '<div id="charge-fill"></div>';
      document.body.appendChild(chargeBar);
      d.chargeBar = chargeBar;
      d.chargeFill = chargeBar.querySelector('#charge-fill');

      // 棍势三格指示
      const pips = document.createElement('div');
      pips.id = 'momentum-pips';
      pips.innerHTML = '<span class="pip"></span><span class="pip"></span><span class="pip"></span>';
      document.body.appendChild(pips);
      d.momentumPips = pips;
      d.pipEls = pips.querySelectorAll('.pip');

      const crosshair = document.createElement('div');
      crosshair.id = 'crosshair';
      document.body.appendChild(crosshair);

      const vignette = document.createElement('div');
      vignette.id = 'vignette';
      document.body.appendChild(vignette);
      d.vignette = vignette;

      const flash = document.createElement('div');
      flash.id = 'flash-text';
      document.body.appendChild(flash);
      d.flash = flash;

      const toasts = document.createElement('div');
      toasts.id = 'toasts';
      document.body.appendChild(toasts);
      d.toasts = toasts;

      // 横屏提示（竖屏 + 触屏模式时由 CSS 显示）
      const rotate = document.createElement('div');
      rotate.id = 'rotate-overlay';
      rotate.innerHTML =
        '<div class="rot-icon">&#128241;</div>' +
        '<div>请将手机<b>横屏</b>游玩</div>' +
        '<div style="font-size:13px;color:#9a9484;letter-spacing:1px">旋转设备后自动开始</div>';
      document.body.appendChild(rotate);

      // 开始界面
      const start = document.createElement('div');
      start.id = 'overlay-start';
      start.className = 'overlay';
      start.innerHTML =
        '<div class="ov-title">悟空 · 行者</div>' +
        '<div class="ov-sub">黑风山试炼 · 原创程序化同人动作游戏（Three.js）</div>' +
        HELP_HTML.replace('<h3 class="ov-sub">操作说明</h3>', '<h3 class="ov-sub">操作说明</h3>') +
        '<div class="ov-start-btn">点 击 开 始（锁定鼠标）</div>' +
        '<div class="ov-note">本作为致敬《黑神话：悟空》题材的原创作品，模型、场景、音效均为程序化生成，不含任何第三方游戏资产。</div>';
      start.addEventListener('click', function () { self.game.startGame(); });
      document.body.appendChild(start);
      d.start = start;

      const pause = document.createElement('div');
      pause.id = 'overlay-pause';
      pause.className = 'overlay hidden';
      pause.innerHTML = '<div class="ov-title small">游 戏 暂 停</div><div class="ov-hint">点击任意处继续（重新锁定鼠标）</div>';
      pause.addEventListener('click', function () { self.game.resume(); });
      document.body.appendChild(pause);
      d.pause = pause;

      const death = document.createElement('div');
      death.id = 'overlay-death';
      death.className = 'overlay hidden';
      death.innerHTML = '<div class="ov-title small death">魂 归 地 府</div>' +
        '<div class="ov-sub">妖风难渡，且回阳间再战！</div>' +
        '<div class="ov-start-btn">按 R 键 或 点击重生</div>';
      death.addEventListener('click', function () { self.game.respawn(); });
      document.body.appendChild(death);
      d.death = death;

      const help = document.createElement('div');
      help.id = 'overlay-help';
      help.className = 'overlay hidden';
      help.innerHTML = HELP_HTML;
      help.addEventListener('click', function () { self.toggleHelp(false); });
      document.body.appendChild(help);
      d.help = help;

      // 视角设置面板（O）
      const setPanel = document.createElement('div');
      setPanel.id = 'settings-panel';
      setPanel.innerHTML =
        '<button class="panel-close" id="set-close" title="关闭">&#10005;</button>' +
        '<div class="cp-title">视角设置 <span class="cp-sub">O 键开关 · 设置自动保存在本地浏览器</span></div>' +
        '<div class="set-rows">' +
        '<div class="set-row"><span class="cr-left"><span class="cr-label">鼠标灵敏度</span><span class="cr-desc">转向速度倍率</span></span>' +
        '<span class="set-ctrl"><button class="set-btn" data-act="sens-">-</button><b class="set-val" id="set-sens">1.0</b><button class="set-btn" data-act="sens+">+</button></span></div>' +
        '<button class="cheat-row set-toggle" data-act="invertX"><span class="cr-left"><span class="cr-label">反转 X 轴</span><span class="cr-desc">鼠标左右反向</span></span><span class="cheat-status off" id="set-invertX">关</span></button>' +
        '<button class="cheat-row set-toggle" data-act="invertY"><span class="cr-left"><span class="cr-label">反转 Y 轴</span><span class="cr-desc">鼠标上下反向</span></span><span class="cheat-status off" id="set-invertY">关</span></button>' +
        '<button class="cheat-row set-toggle" data-act="fixedCamera"><span class="cr-left"><span class="cr-label">固定视角</span><span class="cr-desc">关闭鼠标转向，保持当前视角方向</span></span><span class="cheat-status off" id="set-fixed">关</span></button>' +
        '<div class="set-row"><span class="cr-left"><span class="cr-label">镜头距离</span><span class="cr-desc">4 ~ 12 米</span></span>' +
        '<span class="set-ctrl"><button class="set-btn" data-act="dist-">-</button><b class="set-val" id="set-dist">7.2</b><button class="set-btn" data-act="dist+">+</button></span></div>' +
        '<div class="set-row"><span class="cr-left"><span class="cr-label">画质</span><span class="cr-desc">后处理/阴影/粒子/草量自动分级</span></span>' +
        '<span class="set-ctrl"><button class="set-btn" data-act="q-auto" style="width:auto;padding:0 8px">自动</button>' +
        '<button class="set-btn" data-act="q-high" style="width:auto;padding:0 8px">高</button>' +
        '<button class="set-btn" data-act="q-medium" style="width:auto;padding:0 8px">中</button>' +
        '<button class="set-btn" data-act="q-low" style="width:auto;padding:0 8px">低</button></span></div>' +
        '<button class="cheat-row set-toggle" data-act="bloomOn"><span class="cr-left"><span class="cr-label">泛光（Bloom）</span><span class="cr-desc">关闭可排查/消除画面光晕遮挡</span></span><span class="cheat-status on" id="set-bloom">开</span></button>' +
        '</div>' +
        '<button class="cp-reset" id="set-keys" style="margin-top:6px;background:rgba(212,175,55,0.12);color:#ffd76a;border-color:#d4af37;">自定义按键</button>' +
        '<button class="cp-reset" id="set-reset">重置默认</button>' +
        '<div class="cp-note">固定视角开启时自动解除锁定（Q）；WASD 仍相对视角移动。</div>';
      document.body.appendChild(setPanel);
      d.settingsPanel = setPanel;
      d.setSens = setPanel.querySelector('#set-sens');
      d.setDist = setPanel.querySelector('#set-dist');
      d.setInvertX = setPanel.querySelector('#set-invertX');
      d.setInvertY = setPanel.querySelector('#set-invertY');
      d.setFixed = setPanel.querySelector('#set-fixed');
      d.setBloom = setPanel.querySelector('#set-bloom');
      setPanel.querySelectorAll('.set-btn').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          self.onSettingAction(btn.getAttribute('data-act'));
        });
      });
      setPanel.querySelectorAll('.set-toggle').forEach(function (btn) {
        btn.addEventListener('click', function () { self.onSettingAction(btn.getAttribute('data-act')); });
      });
      setPanel.querySelector('#set-reset').addEventListener('click', function () {
        self.game.settings.reset();
        self.refreshSettingsPanel();
        self.toast('视角设置已重置');
      });
      setPanel.querySelector('#set-keys').addEventListener('click', function () { self.toggleKeysPanel(true); });
      setPanel.querySelector('#set-close').addEventListener('click', function () { self.toggleSettingsPanel(false); });
      this.refreshSettingsPanel();
    }

    isSettingsOpen() {
      return !!(this.dom && this.dom.settingsPanel && this.dom.settingsPanel.classList.contains('open'));
    }

    /* ---------- 视角设置 ---------- */
    onSettingAction(act) {
      const S = this.game.settings;
      switch (act) {
        case 'sens+': S.set('sens', Math.round((S.get('sens') + 0.2) * 10) / 10); break;
        case 'sens-': S.set('sens', Math.round((S.get('sens') - 0.2) * 10) / 10); break;
        case 'dist+': S.set('dist', Math.round(S.get('dist') + 1)); break;
        case 'dist-': S.set('dist', Math.round(S.get('dist') - 1)); break;
        case 'invertX': S.set('invertX', !S.get('invertX')); break;
        case 'invertY': S.set('invertY', !S.get('invertY')); break;
        case 'fixedCamera':
          S.set('fixedCamera', !S.get('fixedCamera'));
          if (S.get('fixedCamera')) this.game.lockTarget = null; // 固定视角下解除锁定
          break;
        case 'q-auto': S.set('quality', 'auto'); this.game.applyQuality('auto'); break;
        case 'q-high': S.set('quality', 'high'); this.game.applyQuality('high'); break;
        case 'q-medium': S.set('quality', 'medium'); this.game.applyQuality('medium'); break;
        case 'q-low': S.set('quality', 'low'); this.game.applyQuality('low'); break;
        case 'bloomOn':
          S.set('bloomOn', !S.get('bloomOn'));
          this.game.applyQuality(this.game.qualityTier);
          break;
      }
      WK.audio.play('uiToggle');
      this.refreshSettingsPanel();
    }

    refreshSettingsPanel() {
      if (!this.dom) return;
      const S = this.game.settings;
      const d = this.dom;
      d.setSens.textContent = S.get('sens').toFixed(1);
      d.setDist.textContent = S.get('dist').toFixed(1);
      const sync = (el, on) => { el.textContent = on ? '开' : '关'; el.className = 'cheat-status ' + (on ? 'on' : 'off'); };
      sync(d.setInvertX, S.get('invertX'));
      sync(d.setInvertY, S.get('invertY'));
      sync(d.setFixed, S.get('fixedCamera'));
      sync(d.setBloom, S.get('bloomOn'));
    }

    toggleSettingsPanel(force) {
      if (!this.dom) return;
      const el = this.dom.settingsPanel;
      const show = force !== undefined ? !!force : !el.classList.contains('open');
      el.classList.toggle('open', show);
      WK.audio.play('uiToggle');
    }

    toggleMinimap(open) {
      if (!this.dom) return;
      this.dom.minimap.classList.toggle('hidden', !open);
      if (open) this.drawMinimap();
    }

    drawMinimap() {
      if (!this.dom || !this.dom.minimapCtx) return;
      const ctx = this.dom.minimapCtx;
      const S = 240, half = S / 2;
      const g = this.game, w = g.world, R = WK.CFG.world.regions;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(8,10,16,0.85)';
      ctx.fillRect(0, 0, S, S);
      // 四区域底色
      const keys = Object.keys(R);
      for (const key of keys) {
        const reg = R[key];
        const x0 = half + reg.cx * 0.35, y0 = half + reg.cz * 0.35;
        ctx.fillStyle = '#' + reg.color.toString(16).padStart(6, '0');
        ctx.globalAlpha = 0.35;
        ctx.fillRect(x0 - 52, y0 - 52, 104, 104);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.fillText(reg.name, x0 - 30, y0);
      }
      // 玩家箭头
      const px = half + g.player.pos.x * 0.35, py = half + g.player.pos.z * 0.35;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(g.player.yaw);
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(-6, 6); ctx.closePath();
      ctx.fill();
      ctx.restore();
      // 佛珠/宝箱/存档点
      for (const b of w.beads) { if (!b.taken) { ctx.fillStyle = '#ffaa33'; ctx.fillRect(half + b.x * 0.35 - 2, half + b.z * 0.35 - 2, 4, 4); } }
      for (const c of w.chests) { if (!c.opened) { ctx.fillStyle = '#d4af37'; ctx.fillRect(half + c.x * 0.35 - 3, half + c.z * 0.35 - 3, 6, 6); } }
      for (const s of w.shrines) { ctx.fillStyle = '#7CFC00'; ctx.fillRect(half + s.x * 0.35 - 3, half + s.z * 0.35 - 3, 6, 6); }
    }

    toggleCodex(open) {
      if (!this.dom) return;
      this.dom.codexPanel.classList.toggle('hidden', !open);
      if (open) this.refreshCodex();
    }

    refreshCodex() {
      if (!this.dom) return;
      const list = this.dom.codexList;
      list.innerHTML = '';
      const names = {
        wolf: ['狼妖', '山林小妖，成群撕咬，速度快'], snake: ['蛇妖', '毒液喷射，使目标中毒'],
        bat: ['蝙蝠妖', '空中俯冲，攻击前有红色前摇'], tiger: ['虎先锋', '迅捷三段爪击+扑击'],
        bear: ['黑熊精', '重甲慢速，背后是弱点'], golem: ['石卫', '洞府守将，重锤砸地'],
        boss: ['黑风大王', '黑风山妖王，二阶段狂暴'], bull: ['牛魔王', '火焰棍法，半血后牛形态'],
        baigu: ['白骨精', '召唤分身，白骨飞弹'], huangfeng: ['黄风怪', '龙卷风全场技能']
      };
      const all = Object.keys(WK.CFG.enemies).filter(k => names[k]);
      for (const k of all) {
        const unlocked = this.game.codex[k];
        const row = document.createElement('div');
        row.className = 'codex-entry' + (unlocked ? '' : ' locked');
        row.innerHTML = unlocked
          ? '<b>' + names[k][0] + '</b><span>' + names[k][1] + '</span>'
          : '<b>？？？</b><span>尚未击败，无法解锁</span>';
        list.appendChild(row);
      }
      this.dom.codexList.insertAdjacentHTML('afterbegin', '<div class="codex-hint">收集进度：' + Object.keys(this.game.codex).length + ' / ' + all.length + '</div>');
    }

    toggleKeysPanel(open) {
      if (!this.dom) return;
      const show = open !== undefined ? !!open : !this.dom.keysPanel.classList.contains('hidden');
      this.dom.keysPanel.classList.toggle('hidden', !show);
      if (show) this.refreshKeysPanel();
    }

    refreshKeysPanel() {
      if (!this.dom) return;
      const list = this.dom.keysList;
      list.innerHTML = '';
      const labels = {
        lightKey: '轻击（键盘）', heavyKey: '重击（键盘）', rollKey: '闪避', jumpKey: '跳跃',
        parryKey: '铜头铁臂', stanceKey: '切换棍式', lockKey: '锁定', freezeKey: '定身术',
        cloneKey: '处决/分身', transformKey: '变身术', gourdKey: '酒葫芦', treasureSwitchKey: '切换法宝',
        treasureUseKey: '使用法宝', codexKey: '妖怪图鉴', minimapKey: '小地图', muteKey: '静音',
        helpKey: '帮助', settingsKey: '设置'
      };
      const self = this;
      for (const key in labels) {
        const row = document.createElement('button');
        row.className = 'cheat-row key-row';
        row.innerHTML = '<span class="cr-left"><span class="cr-label">' + labels[key] + '</span></span>' +
          '<span class="cheat-status on key-val">' + String(WK.KeyBinds.get(key) || '').replace('Key', '').replace('Digit', '') + '</span>';
        row.addEventListener('click', function () { self.startKeyCapture(key, row); });
        list.appendChild(row);
      }
    }

    startKeyCapture(action, row) {
      if (!this.dom) return;
      const self = this;
      const val = row.querySelector('.key-val');
      val.textContent = '按下新键...';
      const onKey = function (e) {
        const code = e.code || '';
        if (!code || code === 'Escape') { self.refreshKeysPanel(); return; }
        WK.KeyBinds.set(action, code);
        self.refreshKeysPanel();
        window.removeEventListener('keydown', onKey);
        e.preventDefault();
      };
      window.addEventListener('keydown', onKey);
    }

    /* ---------- 每帧刷新 ---------- */
    update(dt) {
      if (!this.dom) return;
      const p = this.game.player;
      const d = this.dom;
      const reg = WK.CFG.world.regions[this.game.currentRegion];
      d.regionName.textContent = reg ? reg.name : '';
      if (this.game.minimapOpen) this.drawMinimap();

      const hpPct = U.clamp(p.hp / p.maxHp, 0, 1);
      d.hpFill.style.width = (hpPct * 100).toFixed(1) + '%';
      d.hpFill.classList.toggle('low', hpPct < 0.3);
      d.hpText.textContent = Math.ceil(p.hp) + '/' + p.maxHp;
      const mpPct = U.clamp(p.mp / p.maxMp, 0, 1);
      d.mpFill.style.width = (mpPct * 100).toFixed(1) + '%';
      d.mpText.textContent = Math.ceil(p.mp) + '/' + p.maxMp;

      // Boss/精英独立血条
      const boss = this.game.boss && !this.game.boss.dead ? this.game.boss : null;
      const lockElite = (!boss && this.game.lockTarget && this.game.lockTarget.isElite && !this.game.lockTarget.dead) ? this.game.lockTarget : null;
      const barTarget = boss || lockElite;
      if (barTarget) {
        d.bossBar.classList.remove('hidden');
        d.bossBar.classList.toggle('elite', !!lockElite);
        d.bossName.textContent = barTarget.name();
        d.bossFill.style.width = (U.clamp(barTarget.hp / barTarget.maxHp, 0, 1) * 100).toFixed(1) + '%';
        d.bossPhase.textContent = barTarget.isBoss ? (barTarget.phase >= 2 ? '二阶段 · 暴怒' : '一阶段') : '精英';
        d.bossBar.classList.toggle('phase2', barTarget.isBoss && barTarget.phase >= 2);
      } else {
        d.bossBar.classList.add('hidden');
      }

      // 酒葫芦 / 法宝 / 变身独立血条
      d.gourdCount.textContent = p.gourdCharges + '/' + WK.CFG.player.gourd.maxCharges;
      d.gourdChip.classList.toggle('full', p.gourdCharges >= WK.CFG.player.gourd.maxCharges);
      d.treasureName.textContent = WK.CFG.treasures.list[p.treasureIndex].label;
      if (p.transformT > 0) {
        d.transformBar.classList.remove('hidden');
        d.transformFill.style.width = (U.clamp(p.transformHp / p.transformMaxHp, 0, 1) * 100).toFixed(1) + '%';
        d.transformTime.textContent = p.transformT.toFixed(1) + 's';
      } else {
        d.transformBar.classList.add('hidden');
      }

      // 技能冷却环
      const freezePct = this.game.spells.cooldownPct('freeze');
      const clonePct = this.game.spells.cooldownPct('clone');
      const transformPct = U.clamp(p.transformCd / WK.CFG.spells.transform.cd, 0, 1);
      const freezeReady = this.game.spells.ready('freeze');
      const cloneReady = this.game.spells.ready('clone');
      const transformReady = p.transformCd <= 0 || this.game.cheats.isOn('noCooldown');
      const freezeMana = p.mp >= WK.CFG.spells.freeze.mana;
      const cloneMana = p.mp >= WK.CFG.spells.clone.mana;
      const transformMana = p.mp >= WK.CFG.spells.transform.mana;
      this.updateCd(d.cdFreeze, d.spellFreeze, freezePct, freezeReady, freezeMana);
      this.updateCd(d.cdClone, d.spellClone, clonePct, cloneReady, cloneMana);
      this.updateCd(d.cdTransform, d.spellTransform, transformPct, transformReady, transformMana);

      // 触屏模式：技能冷却同步到右上角 定/分 按钮
      if (U.hasDOM() && document.body.classList.contains('touch-mode')) {
        if (!d.tbSpell1) {
          d.tbSpell1 = document.getElementById('tb-spell1');
          d.tbSpell2 = document.getElementById('tb-spell2');
        }
        if (d.tbSpell1) {
          d.tbSpell1.style.opacity = freezeReady ? '1' : '0.35';
          d.tbSpell1.classList.toggle('no-mana', !freezeMana);
          d.tbSpell2.style.opacity = cloneReady ? '1' : '0.35';
          d.tbSpell2.classList.toggle('no-mana', !cloneMana);
        }
      }

      d.killCount.textContent = this.game.combat.kills;
      d.waveCount.textContent = Math.floor(this.game.combat.kills / 6) + 1;

      // 锁定指示
      const lt = this.game.lockTarget;
      if (lt && !lt.dead) {
        d.lockChip.classList.remove('hidden');
        d.lockName.textContent = lt.name();
      } else {
        d.lockChip.classList.add('hidden');
      }

      // 调息回血指示
      d.meditateChip.classList.toggle('hidden', !p.meditating);

      // 蓄力条（仅劈棍）
      if (p.state === 'charge') {
        d.chargeBar.classList.remove('hidden');
        const pct = U.clamp(p.chargeT / WK.CFG.player.stances.smash.maxCharge, 0, 1);
        d.chargeFill.style.width = (pct * 100).toFixed(0) + '%';
        d.chargeBar.classList.toggle('full', pct >= 1);
      } else {
        d.chargeBar.classList.add('hidden');
      }

      // 棍式与棍势
      d.stanceName.textContent = WK.CFG.player.stances[p.stance].label;
      const fullMomentum = p.momentum >= WK.CFG.player.momentum.max;
      for (let i = 0; i < d.pipEls.length; i++) {
        d.pipEls[i].classList.toggle('filled', i < p.momentum);
      }
      d.momentumPips.classList.toggle('full', fullMomentum);

      // 子弹时间蓝色氛围
      d.vignette.classList.toggle('slowmo', this.game.slowT > 0);

      const sm = this.game.cheats.speedMultiplier();
      d.speedChip.classList.toggle('hidden', sm <= 1);
      d.speedVal.textContent = sm;

      this.fpsTimer += dt;
      const showFps = this.game.fpsMeterOn || this.game.bench.enabled;
      d.fpsChip.classList.toggle('hidden', !showFps);
      if (showFps && this.fpsTimer > 0.5) {
        this.fpsTimer = 0;
        const info = this.game.renderer ? this.game.renderer.info.render : { calls: 0, triangles: 0 };
        d.fpsVal.textContent = Math.round(this.game.fps) + ' · ' + info.calls + ' draw';
      }

      // 受击红屏
      d.vignette.style.opacity = (this.game.combat.hitFlash * 0.55 + (hpPct < 0.3 ? 0.25 + Math.sin(this.game.time * 5) * 0.1 : 0)).toFixed(2);
    }

    updateCd(el, box, pct, ready, manaOk) {
      const deg = (pct * 360).toFixed(0);
      el.style.background = pct > 0 ? 'conic-gradient(rgba(0,0,0,0.72) ' + deg + 'deg, rgba(0,0,0,0) ' + deg + 'deg)' : 'none';
      box.classList.toggle('ready', ready && manaOk);
      box.classList.toggle('no-mana', !manaOk);
    }

    /* 棍式切换回调（切换后立即刷新 HUD） */
    onStanceChanged() {
      if (!this.dom) return;
      this.dom.stanceName.textContent = WK.CFG.player.stances[this.game.player.stance].label;
    }

    /* ---------- 提示 ---------- */
    toast(msg) {
      if (!this.dom) return;
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = msg;
      this.dom.toasts.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
    }

    flashText(ch) {
      if (!this.dom) return;
      const el = this.dom.flash;
      el.textContent = ch;
      el.classList.remove('play');
      void el.offsetWidth;
      el.classList.add('play');
    }

    onKill(kills) {
      if (!this.dom) return;
      if (kills % 6 === 0) this.toast('威名远播！妖气又重了一分…（第 ' + (Math.floor(kills / 6) + 1) + ' 波）');
    }

    onCheatChanged() {
      if (!this.dom) return;
      const list = this.game.cheats.activeList();
      const b = this.dom.badges;
      b.innerHTML = '';
      for (const d of list) {
        const chip = document.createElement('span');
        chip.className = 'cheat-chip';
        chip.textContent = d.label;
        b.appendChild(chip);
      }
    }

    setFps(v) { this.game.fps = v; }

    /* ---------- 状态同步 ---------- */
    syncState() {
      if (!this.dom) return;
      const s = this.game.state;
      this.dom.start.classList.toggle('hidden', s !== 'menu');
      this.dom.pause.classList.toggle('hidden', s !== 'paused');
      this.dom.death.classList.toggle('hidden', s !== 'dead');
      if (s === 'menu') this.dom.start.classList.remove('hidden');
    }

    toggleHelp(force) {
      if (!this.dom) return;
      const show = force !== undefined ? force : this.dom.help.classList.contains('hidden');
      this.dom.help.classList.toggle('hidden', !show);
    }
  }

  WK.UI = UI;
})();
