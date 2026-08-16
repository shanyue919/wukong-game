/* =========================================================
 * scene.js — 场景模块：程序化地形、植被、洞府、水潭、
 *            光照/大气，以及环境碰撞（地形高度 + 碰撞体）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';
  const U = WK.util;

  class World {
    constructor(game) {
      this.game = game;
      this.scene = game.scene;
      this.colliders = [];      // {type:'circle'|'box', x,z,r | x1,z1,x2,z2, solidPlayer, solidEnemy, solidRay}
      this.clouds = [];
      this.mists = [];
      this.crystals = [];
      this.leafTimer = 0;
      this.moteTimer = 0;
      this.water = null;
      this.brazierFlame = null;
      this.brazierLight = null;
      this.caveLight = null;
      this.portals = [];
      this.shrines = [];
      this.chests = [];
      this.beads = [];
      this.regionProps = {};
      this.activeRegion = null;

      this.buildLights();
      this.buildTerrain();
      this.buildVegetation();
      // 草丛/碎石实例数量按画质分级
      const QT = WK.CFG.quality[this.game.qualityTier] || WK.CFG.quality.medium;
      this.buildGroundDetails(QT.grass, QT.pebbles);
      this.buildCave();
      this.buildPond();
      this.buildRuins();
      this.buildRegionFeatures();
      this.buildAtmosphere();
      this.buildSky();

      // 三类粒子系统：尘土（不发光）/ 火花（加色发光）/ 血渍（受击血迹）
      this.dust = new WK.ParticleSystem(this.scene, 320, 0.30, new THREE.Color(0.72, 0.62, 0.5));
      this.sparks = new WK.ParticleSystem(this.scene, 320, 0.10, new THREE.Color(1, 0.85, 0.4), { additive: true });
      this.gore = new WK.ParticleSystem(this.scene, 160, 0.12, new THREE.Color(0.55, 0.08, 0.06));
      // 粒子倍率按画质分级
      const QT0 = WK.CFG.quality[this.game.qualityTier] || WK.CFG.quality.medium;
      this.dust.scale = this.sparks.scale = this.gore.scale = QT0.particles;
    }

    /* ---------- 光照 ---------- */
    buildLights() {
      const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b5b3e, 0.85);
      this.scene.add(hemi);

      this.sun = new THREE.DirectionalLight(0xfff2d0, 1.25);
      this.sun.position.set(40, 90, 30);
      const QT = WK.CFG.quality[this.game.qualityTier] || WK.CFG.quality.medium;
      this.sun.castShadow = QT.shadow;
      this.sun.shadow.mapSize.set(QT.shadowSize, QT.shadowSize);
      // 阴影范围收窄到玩家周围（远处物体不进阴影贴图，省阴影开销）
      this.sun.shadow.camera.left = -50;
      this.sun.shadow.camera.right = 50;
      this.sun.shadow.camera.top = 50;
      this.sun.shadow.camera.bottom = -50;
      this.sun.shadow.camera.near = 10;
      this.sun.shadow.camera.far = 220;
      this.sun.shadow.bias = -0.0005;
      this.scene.add(this.sun);
      this.scene.add(this.sun.target);

      const amb = new THREE.AmbientLight(0x304050, 0.35);
      this.scene.add(amb);
    }

    /* ---------- 区域判定 ---------- */
    regionAt(x, z) {
      const R = WK.CFG.world.regions;
      if (x < 0 && z < 0) return 'huaguo';
      if (x >= 0 && z < 0) return 'pansidong';
      if (x < 0 && z >= 0) return 'huoyan';
      return 'shuilian';
    }

    /* ---------- 地形高度（物理与网格共用同一函数）---------- */
    heightAt(x, z) {
      const C = WK.CFG.world;
      // 使用连续全局地形，避免区域边界高度跳变（小地图/战斗判定更稳定）
      let h = U.fbm(x * 0.012, z * 0.012, 4) * 12 - 4;
      h += Math.abs(U.noise(x * 0.006 + 10, z * 0.006 + 20)) * 6;
      // 花果山水潭（平滑凹陷）
      const dp = Math.sqrt((x - C.pondPos.x) * (x - C.pondPos.x) + (z - C.pondPos.z) * (z - C.pondPos.z));
      h = U.lerp(h, C.waterY - 0.6, U.smoothstep(C.pondR + 5, C.pondR * 0.7, dp));
      // 地图边缘结界/悬崖
      const lim = C.bounds - 6;
      const over = Math.max(Math.abs(x) - lim, Math.abs(z) - lim, 0);
      h += over * 4;
      return h;
    }

    buildTerrain() {
      const C = WK.CFG.world;
      const geo = new THREE.PlaneGeometry(C.size, C.size, C.seg, C.seg);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const grass = { r: 0.32, g: 0.46, b: 0.24 };
      const grass2 = { r: 0.28, g: 0.4, b: 0.21 };
      const rock = { r: 0.52, g: 0.5, b: 0.47 };
      const dirt = { r: 0.46, g: 0.37, b: 0.27 };
      const sand = { r: 0.62, g: 0.55, b: 0.4 };
      for (let i = 0; i < pos.count; i++) {
        const i3 = i * 3;
        const x = pos.getX(i), z = pos.getZ(i);
        const h = this.heightAt(x, z);
        pos.setY(i, h);
        // 坡度估算
        const sl = Math.max(
          Math.abs(this.heightAt(x + 1.6, z) - this.heightAt(x - 1.6, z)) / 3.2,
          Math.abs(this.heightAt(x, z + 1.6) - this.heightAt(x, z - 1.6)) / 3.2
        );
        const reg = this.regionAt(x, z);
        let base;
        if (reg === 'huaguo') base = { r: 0.30, g: 0.44, b: 0.22 };
        else if (reg === 'pansidong') base = { r: 0.24, g: 0.18, b: 0.28 };
        else if (reg === 'huoyan') base = { r: 0.50, g: 0.22, b: 0.14 };
        else base = { r: 0.26, g: 0.34, b: 0.50 };
        let c = U.lerp(base.r, base.r * 1.1, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        let cg = U.lerp(base.g, base.g * 1.1, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        let cb = U.lerp(base.b, base.b * 1.1, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        // 岩石化（陡坡/高海拔）
        const rockW = U.clamp(U.smoothstep(0.55, 1.0, sl) * 0.85 + U.smoothstep(6.5, 10, h) * 0.7, 0, 1);
        c = U.lerp(c, rock.r, rockW); cg = U.lerp(cg, rock.g, rockW); cb = U.lerp(cb, rock.b, rockW);
        // 花果山水潭沙地
        if (reg === 'huaguo') {
          const dp = Math.sqrt((x - C.pondPos.x) * (x - C.pondPos.x) + (z - C.pondPos.z) * (z - C.pondPos.z));
          const sandW = U.smoothstep(C.pondR + 4.5, C.pondR, dp);
          c = U.lerp(c, sand.r, sandW); cg = U.lerp(cg, sand.g, sandW); cb = U.lerp(cb, sand.b, sandW);
        }
        // 火焰山熔岩纹理
        if (reg === 'huoyan' && h > 14) {
          const lavaW = U.smoothstep(14, 20, h) * 0.5;
          c = U.lerp(c, 0.8, lavaW); cg = U.lerp(cg, 0.25, lavaW); cb = U.lerp(cb, 0.1, lavaW);
        }
        colors[i3] = c; colors[i3 + 1] = cg; colors[i3 + 2] = cb;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0.0 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.terrain = mesh;
    }

    /* ---------- 植被（InstancedMesh 实例化，大幅降低 draw call）---------- */
    buildVegetation() {
      const C = WK.CFG.world;
      const treeSpots = [];
      const minTreeDist = 3.4;

      const isBlockedSpot = (x, z) => {
        if (Math.abs(x) > C.bounds - 3 || Math.abs(z) > C.bounds - 3) return true;
        if (Math.sqrt(x * x + (z - 4) * (z - 4)) < C.arenaR + 2) return true;
        const dcv = Math.sqrt((x - C.cavePos.x) ** 2 + (z - C.cavePos.z) ** 2);
        if (dcv < C.caveR + 6) return true;
        const dp = Math.sqrt((x - C.pondPos.x) ** 2 + (z - C.pondPos.z) ** 2);
        if (dp < C.pondR + 4) return true;
        for (const s of treeSpots) { if ((s.x - x) ** 2 + (s.z - z) ** 2 < minTreeDist * minTreeDist) return true; }
        return false;
      };

      let tries = 0;
      while (treeSpots.length < C.treeCount && tries++ < 4000) {
        const x = U.rand(-C.bounds + 2, C.bounds - 2);
        const z = U.rand(-C.bounds + 2, C.bounds - 2);
        if (isBlockedSpot(x, z)) continue;
        const sl = Math.abs(this.heightAt(x + 2, z) - this.heightAt(x - 2, z)) / 4;
        if (sl > 0.6) continue;
        treeSpots.push({ x, z });
      }

      // 收集每棵树数据（位置/缩放/颜色/层数），碰撞体保持不变
      const treeData = [];
      for (const s of treeSpots) {
        const y = this.heightAt(s.x, s.z);
        const sc = U.rand(0.85, 1.6);
        const h = U.rand(2.4, 4.2) * sc;
        const layers = U.randInt(2, 3);
        treeData.push({ x: s.x, z: s.z, y, sc, h, layers, color: U.pick([0x2f6b35, 0x3f7f3f, 0x356a3a]) });
        this.colliders.push({ type: 'circle', x: s.x, z: s.z, r: 0.4, solidPlayer: true, solidEnemy: true, solidRay: true });
      }

      const dummy = new THREE.Object3D();
      // 树干：全部合并为 1 个 InstancedMesh（颜色用 instanceColor）
      const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
      this.treeTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeData.length);
      // 树冠：每层 1 个 InstancedMesh（最多 3 层）
      this.foliage = [];
      for (let layer = 0; layer < 3; layer++) {
        const count = treeData.filter(t => t.layers > layer).length;
        if (count === 0) { this.foliage.push(null); continue; }
        const folGeo = new THREE.ConeGeometry(1, 1, 8);
        const folMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
        this.foliage.push(new THREE.InstancedMesh(folGeo, folMat, count));
      }
      let ti = 0;
      const layerIdx = [0, 0, 0];
      for (const t of treeData) {
        dummy.position.set(t.x, t.y + t.h / 2, t.z);
        dummy.scale.set(t.sc, t.h, t.sc);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.updateMatrix();
        this.treeTrunks.setMatrixAt(ti, dummy.matrix);
        this.treeTrunks.setColorAt(ti, new THREE.Color(U.pick([0x6e4a2c, 0x7a5230, 0x65401f])));
        for (let i = 0; i < t.layers; i++) {
          const im = this.foliage[i];
          const idx = layerIdx[i]++;
          const r = (1.9 - i * 0.45) * t.sc;
          dummy.position.set(t.x, t.y + t.h + 0.4 + i * 0.95 * t.sc, t.z);
          dummy.scale.set(r, 1.7 * t.sc, r);
          dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
          dummy.updateMatrix();
          im.setMatrixAt(idx, dummy.matrix);
          im.setColorAt(idx, new THREE.Color(t.color));
        }
        ti++;
      }
      this.treeTrunks.castShadow = true;
      this.treeTrunks.receiveShadow = true;
      if (this.treeTrunks.instanceColor) this.treeTrunks.instanceColor.needsUpdate = true;
      this.scene.add(this.treeTrunks);
      for (const f of this.foliage) {
        if (!f) continue;
        f.castShadow = true;
        if (f.instanceColor) f.instanceColor.needsUpdate = true;
        this.scene.add(f);
      }

      // 竹林：3 个 InstancedMesh（主杆/上段/竹叶）
      const bamboo = [];
      for (let i = 0; i < C.bambooCount; i++) {
        const nearPond = Math.random() < 0.55;
        const cx = nearPond ? C.pondPos.x : C.cavePos.x;
        const cz = nearPond ? C.pondPos.z : C.cavePos.z;
        const a = Math.random() * Math.PI * 2;
        const d = U.rand(nearPond ? C.pondR + 3 : C.caveR + 5, nearPond ? 16 : 26);
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.abs(x) > C.bounds - 2 || Math.abs(z) > C.bounds - 2) continue;
        const y = this.heightAt(x, z);
        const bh = U.rand(5, 8.5);
        bamboo.push({ x, z, y, bh, tiltX: U.rand(-0.08, 0.08), tiltZ: U.rand(-0.08, 0.08) });
        this.colliders.push({ type: 'circle', x, z, r: 0.22, solidPlayer: true, solidEnemy: true, solidRay: true });
      }
      const bGeo = new THREE.CylinderGeometry(0.085, 0.11, 1, 6);
      const bMat = new THREE.MeshStandardMaterial({ color: 0x4e8f4a, roughness: 0.7 });
      const bLeafGeo = new THREE.ConeGeometry(0.5, 1.4, 6);
      this.bambooStems = new THREE.InstancedMesh(bGeo, bMat, bamboo.length);
      this.bambooTops = new THREE.InstancedMesh(bGeo, bMat, bamboo.length);
      this.bambooLeaves = new THREE.InstancedMesh(bLeafGeo, bMat, bamboo.length);
      bamboo.forEach((b, i) => {
        dummy.position.set(b.x, b.y + b.bh / 2, b.z);
        dummy.scale.set(1, b.bh, 1);
        dummy.rotation.set(b.tiltX, 0, b.tiltZ);
        dummy.updateMatrix();
        this.bambooStems.setMatrixAt(i, dummy.matrix);
        dummy.position.set(b.x, b.y + b.bh + 1.1, b.z);
        dummy.scale.set(0.75, 1.35, 0.75);
        dummy.updateMatrix();
        this.bambooTops.setMatrixAt(i, dummy.matrix);
        dummy.position.set(b.x, b.y + b.bh + 2.4, b.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.bambooLeaves.setMatrixAt(i, dummy.matrix);
      });
      for (const m of [this.bambooStems, this.bambooTops, this.bambooLeaves]) { m.castShadow = true; this.scene.add(m); }

      // 散落岩石：1 个 InstancedMesh
      const rocks = [];
      for (let i = 0; i < C.rockCount; i++) {
        const x = U.rand(-C.bounds + 2, C.bounds - 2);
        const z = U.rand(-C.bounds + 2, C.bounds - 2);
        if (Math.sqrt(x * x + (z - 4) * (z - 4)) < C.arenaR * 0.7) continue;
        const y = this.heightAt(x, z);
        const r = U.rand(0.5, 1.7);
        rocks.push({ x, z, y: y + 0.05, r, sx: U.rand(0.9, 1.3), sy: U.rand(0.5, 1.0), sz: U.rand(0.9, 1.3), rotY: Math.random() * 3, color: U.pick([0x7d7d76, 0x8b8b84, 0x6f6f68]) });
        this.colliders.push({ type: 'circle', x, z, r: r * 0.95, solidPlayer: true, solidEnemy: true, solidRay: true });
      }
      const rGeo = new THREE.DodecahedronGeometry(1, 0);
      const rMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
      this.rocksInst = new THREE.InstancedMesh(rGeo, rMat, rocks.length);
      rocks.forEach((rk, i) => {
        dummy.position.set(rk.x, rk.y, rk.z);
        dummy.scale.set(rk.r * rk.sx, rk.r * rk.sy, rk.r * rk.sz);
        dummy.rotation.set(Math.random() * 3, rk.rotY, Math.random() * 3);
        dummy.updateMatrix();
        this.rocksInst.setMatrixAt(i, dummy.matrix);
        this.rocksInst.setColorAt(i, new THREE.Color(rk.color));
      });
      this.rocksInst.castShadow = true;
      this.rocksInst.receiveShadow = true;
      if (this.rocksInst.instanceColor) this.rocksInst.instanceColor.needsUpdate = true;
      this.scene.add(this.rocksInst);
    }

    /* ---------- 地面细节：实例化草丛 + 碎石（随画质缩放数量）---------- */
    buildGroundDetails(grassCount, pebbleCount) {
      const C = WK.CFG.world;
      const dummy = new THREE.Object3D();
      // 草丛
      const grass = [];
      let tries = 0;
      while (grass.length < grassCount && tries++ < grassCount * 25) {
        const x = U.rand(-C.bounds + 2, C.bounds - 2);
        const z = U.rand(-C.bounds + 2, C.bounds - 2);
        if (Math.abs(x) > C.bounds - 2 || Math.abs(z) > C.bounds - 2) continue;
        const dcv = Math.sqrt((x - C.cavePos.x) ** 2 + (z - C.cavePos.z) ** 2);
        if (dcv < C.caveR + 3) continue;
        const dp = Math.sqrt((x - C.pondPos.x) ** 2 + (z - C.pondPos.z) ** 2);
        if (dp < C.pondR + 2.5) continue;
        const sl = Math.abs(this.heightAt(x + 1.5, z) - this.heightAt(x - 1.5, z)) / 3;
        if (sl > 0.6) continue;
        grass.push({ x, z, y: this.heightAt(x, z) + 0.02, s: U.rand(0.7, 1.6), color: U.pick([0x3e7a2f, 0x4f8a35, 0x5a9a3a]) });
      }
      const gGeo = new THREE.ConeGeometry(0.16, 0.5, 4);
      const gMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
      this.grass = new THREE.InstancedMesh(gGeo, gMat, grass.length);
      grass.forEach((g, i) => {
        dummy.position.set(g.x, g.y + 0.25 * g.s, g.z);
        dummy.scale.set(g.s, g.s, g.s);
        dummy.rotation.set(0, Math.random() * 3, U.rand(-0.15, 0.15));
        dummy.updateMatrix();
        this.grass.setMatrixAt(i, dummy.matrix);
        this.grass.setColorAt(i, new THREE.Color(g.color));
      });
      this.grass.receiveShadow = true; // 草丛不投影（省阴影开销）
      if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
      this.scene.add(this.grass);
      // 碎石
      const pebbles = [];
      tries = 0;
      while (pebbles.length < pebbleCount && tries++ < pebbleCount * 25) {
        const x = U.rand(-C.bounds + 2, C.bounds - 2);
        const z = U.rand(-C.bounds + 2, C.bounds - 2);
        const dcv = Math.sqrt((x - C.cavePos.x) ** 2 + (z - C.cavePos.z) ** 2);
        if (dcv < C.caveR + 2) continue;
        const dp = Math.sqrt((x - C.pondPos.x) ** 2 + (z - C.pondPos.z) ** 2);
        if (dp < C.pondR + 1.5) continue;
        const s = U.rand(0.07, 0.22);
        pebbles.push({ x, z, y: this.heightAt(x, z) + s * 0.4, s, color: U.pick([0x8a8a84, 0x7c7c76, 0x948f84]) });
      }
      const pGeo = new THREE.DodecahedronGeometry(1, 0);
      const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
      this.pebbles = new THREE.InstancedMesh(pGeo, pMat, pebbles.length);
      pebbles.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(p.s);
        dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        dummy.updateMatrix();
        this.pebbles.setMatrixAt(i, dummy.matrix);
        this.pebbles.setColorAt(i, new THREE.Color(p.color));
      });
      this.pebbles.receiveShadow = true;
      if (this.pebbles.instanceColor) this.pebbles.instanceColor.needsUpdate = true;
      this.scene.add(this.pebbles);
    }

    /* ---------- 天空：渐变穹顶 + 太阳光晕 + 远山轮廓 ---------- */
    buildSky() {
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          topColor: { value: new THREE.Color(0x5d8fd0) },
          horizonColor: { value: new THREE.Color(0xa9c6d8) }
        },
        vertexShader: 'varying vec3 vWorld; void main(){ vWorld=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 topColor; uniform vec3 horizonColor; varying vec3 vWorld;' +
          'vec3 aces2(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }' +
          'void main(){ vec3 d=normalize(vWorld); float h=clamp(d.y,0.0,1.0);' +
          ' vec3 col=mix(horizonColor,topColor,pow(h,0.55));' +
          ' float warm=pow(max(0.0,1.0-abs(d.y-0.1)*7.0),2.0); col+=vec3(0.32,0.16,0.04)*warm;' +
          ' gl_FragColor=vec4(aces2(col*1.12),1.0); }'
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 12), skyMat);
      dome.renderOrder = -10;
      this.scene.add(dome);
      this.sky = dome;
      // 太阳光晕（与主方向光同向；亮度压在泛光阈值以下，避免整片灰色光雾）
      if (U.hasDOM()) {
        const tex = U.radialTexture(128, 'rgba(255,240,200,0.30)', 'rgba(255,220,160,0)');
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
        glow.position.set(320, 260, 240);
        glow.scale.set(90, 90, 1);
        glow.renderOrder = -9;
        this.scene.add(glow);
        this.sunGlow = glow;
      }
      // 远山轮廓（雾外，增加纵深）
      const mGeo = new THREE.ConeGeometry(1, 1, 6);
      const mMat = new THREE.MeshBasicMaterial({ color: 0x9db8c8, fog: false });
      const mCount = 16;
      const dummy = new THREE.Object3D();
      this.mountains = new THREE.InstancedMesh(mGeo, mMat, mCount);
      for (let i = 0; i < mCount; i++) {
        const a = (i / mCount) * Math.PI * 2 + Math.random() * 0.3;
        const r = 165 + Math.random() * 30;
        const s = 55 + Math.random() * 45;
        const h = 25 + Math.random() * 30;
        dummy.position.set(Math.sin(a) * r, h * 0.35, Math.cos(a) * r);
        dummy.scale.set(s, h, s);
        dummy.rotation.y = Math.random() * 3;
        dummy.updateMatrix();
        this.mountains.setMatrixAt(i, dummy.matrix);
      }
      this.scene.add(this.mountains);
    }

    /* ---------- 洞府 ---------- */
    buildCave() {
      const C = WK.CFG.world;
      const cv = C.cavePos;
      const rm = new THREE.MeshStandardMaterial({ color: 0x6d6d74, roughness: 1, flatShading: true });
      const rm2 = new THREE.MeshStandardMaterial({ color: 0x5c5c64, roughness: 1, flatShading: true });
      const rock = (x, z, r, sy, colorM, ry) => {
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), colorM || rm);
        const y = this.heightAt(x, z) + (sy !== undefined ? sy : r * 0.35);
        m.scale.set(1.25, 0.8 + (sy !== undefined ? sy / r : 0.3), 1.15);
        m.position.set(x, y, z);
        m.rotation.set(Math.random() * 2, ry || Math.random() * 3, Math.random() * 2);
        m.castShadow = true;
        m.receiveShadow = true;
        this.scene.add(m);
        this.colliders.push({ type: 'circle', x, z, r: r * 1.05, solidPlayer: true, solidEnemy: true, solidRay: true });
        return m;
      };
      // 洞府入口朝 +x（面向中央演武场）
      rock(cv.x - 5.5, cv.z - 6.5, 5.2, 1.5);      // 左墙
      rock(cv.x - 5.5, cv.z + 5.5, 5.2, 1.5);      // 右墙
      rock(cv.x - 10.5, cv.z, 6.5, 2.2, rm2);      // 后墙
      rock(cv.x + 1.5, cv.z - 9.5, 4.4, 0.6);      // 口外左
      rock(cv.x + 1.5, cv.z + 8.5, 4.4, 0.6);      // 口外右
      rock(cv.x - 6, cv.z, 7.2, 6.8, rm2, 0.4);    // 洞顶巨石（屋顶）
      // 洞口石柱
      const pilM = new THREE.MeshStandardMaterial({ color: 0x7a7a72, roughness: 1, flatShading: true });
      for (const pz of [cv.z - 7.2, cv.z + 7.2]) {
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 4.6, 8), pilM);
        pil.position.set(cv.x + 2.6, this.heightAt(cv.x + 2.6, pz) + 2.3, pz);
        pil.castShadow = true;
        this.scene.add(pil);
        this.colliders.push({ type: 'circle', x: cv.x + 2.6, z: pz, r: 0.75, solidPlayer: true, solidEnemy: true, solidRay: true });
      }
      // 洞内水晶（发光）
      const crystal = (x, z, col, s) => {
        const m = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.35 * s, 0),
          new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.3, flatShading: true })
        );
        m.scale.set(1, U.rand(1.4, 2.2), 1);
        m.position.set(x, this.heightAt(x, z) + 0.7 * s, z);
        m.rotation.y = Math.random() * 3;
        this.scene.add(m);
        this.crystals.push(m);
      };
      crystal(cv.x - 4, cv.z - 3, 0x66ffee, 1.2);
      crystal(cv.x - 2.5, cv.z + 3.5, 0xffcc55, 1.0);
      crystal(cv.x - 8.5, cv.z - 2.5, 0x66ffee, 0.9);
      crystal(cv.x - 7, cv.z + 4, 0x88ddff, 1.4);
      crystal(cv.x + 0.5, cv.z, 0xffcc55, 1.1);
      crystal(cv.x - 4.5, cv.z + 0.5, 0x66ffee, 0.8);
      this.caveLight = new THREE.PointLight(0x88ccff, 2.4, 32, 1.6);
      this.caveLight.position.set(cv.x - 3, this.heightAt(cv.x - 3, cv.z) + 3.2, cv.z);
      this.scene.add(this.caveLight);
    }

    /* ---------- 水潭 ---------- */
    buildPond() {
      const C = WK.CFG.world;
      const pv = C.pondPos;
      this.water = new THREE.Mesh(
        new THREE.CircleGeometry(C.pondR, 40),
        new THREE.MeshStandardMaterial({ color: 0x2a7fa8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.82 })
      );
      this.water.rotation.x = -Math.PI / 2;
      this.water.position.set(pv.x, C.waterY, pv.z);
      this.scene.add(this.water);
      this.waterRim = new THREE.Mesh(
        new THREE.RingGeometry(C.pondR - 0.6, C.pondR, 40),
        new THREE.MeshStandardMaterial({ color: 0x3f8fb0, roughness: 0.3, transparent: true, opacity: 0.5 })
      );
      this.waterRim.rotation.x = -Math.PI / 2;
      this.waterRim.position.set(pv.x, C.waterY + 0.02, pv.z);
      this.scene.add(this.waterRim);
      // 水潭冷色光（区域色调：水畔清冷）
      this.pondLight = new THREE.PointLight(0x88ccff, 0.9, 26, 1.8);
      this.pondLight.position.set(pv.x, C.waterY + 2.5, pv.z);
      this.scene.add(this.pondLight);
      // 芦苇
      const reedM = new THREE.MeshStandardMaterial({ color: 0x5a7d3a, roughness: 0.9 });
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = U.rand(C.pondR + 0.5, C.pondR + 2.5);
        const x = pv.x + Math.cos(a) * d, z = pv.z + Math.sin(a) * d;
        const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, U.rand(0.8, 1.6), 5), reedM);
        reed.position.set(x, this.heightAt(x, z) + 0.5, z);
        reed.rotation.z = U.rand(-0.2, 0.2);
        this.scene.add(reed);
      }
      // 水潭对敌人是障碍（AI 绕行），但玩家可涉水
      this.colliders.push({ type: 'circle', x: pv.x, z: pv.z, r: C.pondR + 0.6, solidPlayer: false, solidEnemy: true, solidRay: false });
    }

    /* ---------- 废墟与祭坛 ---------- */
    buildRuins() {
      const stoneM = new THREE.MeshStandardMaterial({ color: 0x8a8678, roughness: 1, flatShading: true });
      // 断柱
      const pillars = [[-14, 16], [16, -10], [-20, -12], [12, 22], [-8, -22]];
      for (const p of pillars) {
        const h = U.rand(1.6, 3.6);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, h, 9), stoneM);
        col.position.set(p[0], this.heightAt(p[0], p[1]) + h / 2, p[1]);
        col.rotation.z = U.rand(-0.08, 0.08);
        col.rotation.x = U.rand(-0.08, 0.08);
        col.castShadow = true;
        this.scene.add(col);
        this.colliders.push({ type: 'circle', x: p[0], z: p[1], r: 0.7, solidPlayer: true, solidEnemy: true, solidRay: true });
        if (Math.random() < 0.6) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.4, 1.3), stoneM);
          cap.position.set(p[0], this.heightAt(p[0], p[1]) + h + 0.2, p[1]);
          cap.rotation.y = Math.random() * 3;
          cap.castShadow = true;
          this.scene.add(cap);
        }
      }
      // 祭坛（出生点前）
      const ax = 0, az = 4;
      const ay = this.heightAt(ax, az);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 1.8), stoneM);
      base.position.set(ax, ay + 0.25, az);
      base.castShadow = true; base.receiveShadow = true;
      this.scene.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 1.4), new THREE.MeshStandardMaterial({ color: 0x9a9484, roughness: 0.9 }));
      top.position.set(ax, ay + 0.62, az);
      top.castShadow = true;
      this.scene.add(top);
      // 火盆
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.6, metalness: 0.5 }));
      bowl.position.set(ax, ay + 1.0, az);
      this.scene.add(bowl);
      this.brazierFlame = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8c1a, emissiveIntensity: 2.2 })
      );
      this.brazierFlame.position.set(ax, ay + 1.5, az);
      this.scene.add(this.brazierFlame);
      this.brazierLight = new THREE.PointLight(0xff9a3c, 1.3, 16, 1.8);
      this.brazierLight.position.set(ax, ay + 1.7, az);
      this.scene.add(this.brazierLight);
      this.colliders.push({ type: 'circle', x: ax, z: az, r: 1.6, solidPlayer: true, solidEnemy: true, solidRay: true });
    }

      /* ---------- 多区域传送门 / 存档点 / 宝箱 / 佛珠 / 区域装饰 ---------- */
      buildRegionFeatures() {
        const C = WK.CFG.world;
        const R = C.regions;

        // 传送门标记
        for (const pt of C.portals) {
          const g = new THREE.Group();
          const col = R[pt.to] ? R[pt.to].color : 0x88ccff;
          const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.8 });
          const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5, 0.8), mat);
          p1.position.set(pt.x - 1.2, this.heightAt(pt.x, pt.z) + 2.5, pt.z);
          const p2 = p1.clone();
          p2.position.x = pt.x + 1.2;
          g.add(p1, p2);
          const arch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.6, 0.8), mat);
          arch.position.set(pt.x, this.heightAt(pt.x, pt.z) + 5.2, pt.z);
          g.add(arch);
          this.scene.add(g);
          this.portals.push({ from: pt.from, to: pt.to, x: pt.x, z: pt.z, targetX: pt.targetX, targetZ: pt.targetZ, mesh: g });
        }

        // 存档点（土地庙）
        const shrineMat = new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.9 });
        const shrineMat2 = new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.9 });
        const shrinePos = {
          huaguo: [-150, -185], pansidong: [150, -185], huoyan: [-150, 185], shuilian: [150, 185]
        };
        for (const key in shrinePos) {
          const sx = shrinePos[key][0], sz = shrinePos[key][1];
          const sy = this.heightAt(sx, sz);
          const g = new THREE.Group();
          const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 1.8), shrineMat);
          base.position.set(sx, sy + 0.6, sz);
          g.add(base);
          const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.0, 4), shrineMat2);
          roof.position.set(sx, sy + 1.7, sz);
          roof.rotation.y = Math.PI / 4;
          g.add(roof);
          this.scene.add(g);
          this.shrines.push({ region: key, x: sx, y: sy, z: sz, mesh: g });
        }

        // 隐藏宝箱（每区域 3 个）
        const chestMat = new THREE.MeshStandardMaterial({ color: 0xc9a84a, metalness: 0.7, roughness: 0.3 });
        const chestPos = {
          huaguo: [[-220, -90], [-90, -220], [-200, -200]],
          pansidong: [[220, -90], [90, -220], [200, -200]],
          huoyan: [[-220, 90], [-90, 220], [-200, 200]],
          shuilian: [[220, 90], [90, 220], [200, 200]]
        };
        for (const key in chestPos) {
          for (const pos of chestPos[key]) {
            const bx = pos[0], bz = pos[1];
            const by = this.heightAt(bx, bz);
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.0), chestMat);
            mesh.position.set(bx, by + 0.45, bz);
            this.scene.add(mesh);
            this.chests.push({ region: key, x: bx, y: by, z: bz, mesh, opened: false });
          }
        }

        // 佛珠收集物（10 颗）
        const beadMat = new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffaa33, emissiveIntensity: 1.4 });
        for (let i = 0; i < C.beadCount; i++) {
          const regKeys = Object.keys(R);
          const key = regKeys[i % regKeys.length];
          const cx = R[key].cx + U.rand(-120, 120);
          const cz = R[key].cz + U.rand(-120, 120);
          const cy = this.heightAt(cx, cz) + 1.0;
          const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), beadMat);
          mesh.position.set(cx, cy, cz);
          this.scene.add(mesh);
          this.beads.push({ x: cx, y: cy, z: cz, mesh, taken: false });
        }

        // 区域装饰：盘丝洞晶簇、火焰山熔岩光、水帘洞石柱
        const addCrystal = (x, z, color, s) => {
          const m = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.5 * s, 0),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2, roughness: 0.3 })
          );
          m.position.set(x, this.heightAt(x, z) + 0.8 * s, z);
          this.scene.add(m);
          return m;
        };
        for (let i = 0; i < 8; i++) addCrystal(150 + U.rand(-120, 120), -150 + U.rand(-120, 120), 0xaa66ff, U.rand(0.6, 1.4));
        for (let i = 0; i < 8; i++) {
          const x = -150 + U.rand(-120, 120), z = 150 + U.rand(-120, 120);
          const m = new THREE.Mesh(new THREE.SphereGeometry(U.rand(0.6, 1.2), 6, 5), new THREE.MeshBasicMaterial({ color: 0xff5522, transparent: true, opacity: 0.7 }));
          m.position.set(x, this.heightAt(x, z) + 0.4, z);
          this.scene.add(m);
        }
        for (let i = 0; i < 6; i++) {
          const x = 150 + U.rand(-100, 100), z = 150 + U.rand(-100, 100);
          const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, U.rand(8, 14), 8), new THREE.MeshStandardMaterial({ color: 0x9aa8c8, roughness: 0.8 }));
          m.position.set(x, this.heightAt(x, z) + 4, z);
          this.scene.add(m);
        }
      }

      setActiveRegion(region) {
        this.activeRegion = region;
        // 后续可用于按区域隐藏/释放装饰组
      }



    /* ---------- 大气：云、雾霭 ---------- */
    buildAtmosphere() {
      const C = WK.CFG.world;
      const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
      for (let i = 0; i < 6; i++) {
        const cl = new THREE.Mesh(new THREE.SphereGeometry(U.rand(5, 10), 9, 7), cloudM);
        cl.scale.set(1.7, 0.32, 1.0);
        cl.position.set(U.rand(-70, 70), U.rand(52, 78), U.rand(-70, 70));
        this.scene.add(cl);
        this.clouds.push({ mesh: cl, speed: U.rand(0.4, 1.2) });
      }
      if (U.hasDOM()) {
        const tex = U.radialTexture(64, 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0)');
        for (let i = 0; i < 7; i++) {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: U.rand(0.1, 0.2), depthWrite: false }));
          const nearCave = i < 3;
          const cx = nearCave ? C.cavePos.x : U.rand(-60, 60);
          const cz = nearCave ? C.cavePos.z : U.rand(-60, 60);
          sp.position.set(cx + U.rand(-8, 8), U.rand(1.2, 3.5), cz + U.rand(-8, 8));
          sp.scale.set(U.rand(14, 26), U.rand(6, 10), 1);
          this.scene.add(sp);
          this.mists.push({ sprite: sp, base: sp.position.clone(), phase: Math.random() * 6 });
        }
      }
    }

    /* ---------- 碰撞查询 ---------- */
    pointBlocked(x, z, pad) {
      pad = pad || 0.25;
      const C = WK.CFG.world;
      if (Math.abs(x) > C.bounds || Math.abs(z) > C.bounds) return true;
      for (const c of this.colliders) {
        if (!c.solidRay) continue;
        if (c.type === 'circle') {
          const dx = x - c.x, dz = z - c.z;
          if (dx * dx + dz * dz < (c.r + pad) * (c.r + pad)) return true;
        } else {
          if (x > c.x1 - pad && x < c.x2 + pad && z > c.z1 - pad && z < c.z2 + pad) return true;
        }
      }
      return false;
    }

    resolveCircle(px, pz, r) {
      const C = WK.CFG.world;
      let x = U.clamp(px, -C.bounds, C.bounds);
      let z = U.clamp(pz, -C.bounds, C.bounds);
      let hit = false;
      for (let pass = 0; pass < 2; pass++) {
        for (const c of this.colliders) {
          if (!c.solidPlayer) continue;
          if (c.type === 'circle') {
            const dx = x - c.x, dz = z - c.z;
            const d2 = dx * dx + dz * dz;
            const min = r + c.r;
            if (d2 < min * min) {
              hit = true;
              const d = Math.sqrt(d2) || 0.0001;
              if (d < 0.0001) { x = c.x + min; }
              else { x = c.x + dx / d * min; z = c.z + dz / d * min; }
            }
          } else {
            const cx = U.clamp(x, c.x1, c.x2), cz = U.clamp(z, c.z1, c.z2);
            const dx = x - cx, dz = z - cz;
            const d2 = dx * dx + dz * dz;
            if (d2 < r * r) {
              hit = true;
              if (d2 > 0.0001) {
                const d = Math.sqrt(d2);
                x = cx + dx / d * r; z = cz + dz / d * r;
              } else {
                const dl = x - c.x1, dr = c.x2 - x, dt = z - c.z1, db = c.z2 - z;
                const m = Math.min(dl, dr, dt, db);
                if (m === dl) x = c.x1 - r; else if (m === dr) x = c.x2 + r;
                else if (m === dt) z = c.z1 - r; else z = c.z2 + r;
              }
            }
          }
        }
      }
      return { x, z, hit };
    }

    rayBlocked(ax, ay, az, bx, by, bz, pad) {
      pad = pad || 0.35;
      const steps = 10;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = U.lerp(ax, bx, t), y = U.lerp(ay, by, t), z = U.lerp(az, bz, t);
        if (this.pointBlocked(x, z, pad)) return true;
        if (this.heightAt(x, z) > y + 0.3) return true;
      }
      return false;
    }

    spawnFreePoint(minDist, from) {
      const C = WK.CFG.world;
      for (let i = 0; i < 50; i++) {
        const x = U.rand(-C.bounds + 5, C.bounds - 5);
        const z = U.rand(-C.bounds + 5, C.bounds - 5);
        if (this.pointBlocked(x, z, 1.6)) continue;
        if (from) {
          const d2 = (x - from.x) * (x - from.x) + (z - from.z) * (z - from.z);
          if (d2 < minDist * minDist) continue;
        }
        return { x, y: this.heightAt(x, z) + 0.05, z };
      }
      return { x: 0, y: this.heightAt(0, 10) + 0.05, z: 10 };
    }

    /* ---------- 每帧更新 ---------- */
    update(dt) {
      const t = this.game.time;
      if (this.water) {
        this.water.position.y = WK.CFG.world.waterY + Math.sin(t * 1.2) * 0.05;
        this.water.material.opacity = 0.8 + Math.sin(t * 1.7) * 0.04;
      }
      for (const cl of this.clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 90) cl.mesh.position.x = -90;
      }
      for (const m of this.mists) {
        m.sprite.position.x = m.base.x + Math.sin(t * 0.1 + m.phase) * 3;
        m.sprite.position.z = m.base.z + Math.cos(t * 0.12 + m.phase) * 3;
      }
      for (const c of this.crystals) {
        c.rotation.y += dt * 0.5;
        c.material.emissiveIntensity = 1.1 + Math.sin(t * 2 + c.position.x) * 0.45;
      }
      if (this.brazierFlame) {
        const s = 1 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.06;
        this.brazierFlame.scale.set(s, 1 + Math.sin(t * 11) * 0.15, s);
        if (this.brazierLight) this.brazierLight.intensity = 1.15 + Math.sin(t * 13) * 0.25;
      }
      if (this.caveLight) this.caveLight.intensity = 1.5 + Math.sin(t * 2.3) * 0.25;

      // 落叶
      this.leafTimer -= dt;
      if (this.leafTimer <= 0) {
        this.leafTimer = 0.16;
        const x = U.rand(-70, 70), z = U.rand(-70, 70);
        this.dust.spawn(x, U.rand(6, 12), z, U.rand(-0.8, 0.8), U.rand(-1.6, -1.0), U.rand(-0.8, 0.8), U.rand(5, 8),
          new THREE.Color(U.pick([0.9, 0.75, 0.6]), U.pick([0.7, 0.55, 0.4]), U.pick([0.25, 0.2, 0.15])), 0.35, 0.5);
      }
      // 洞口金色光尘
      this.moteTimer -= dt;
      if (this.moteTimer <= 0) {
        this.moteTimer = 0.12;
        const C = WK.CFG.world;
        this.sparks.spawn(
          C.cavePos.x + U.rand(-6, 6), this.heightAt(C.cavePos.x, C.cavePos.z) + U.rand(0.5, 4), C.cavePos.z + U.rand(-6, 6),
          U.rand(-0.2, 0.2), U.rand(0.3, 0.9), U.rand(-0.2, 0.2), U.rand(2, 4),
          new THREE.Color(1, 0.85, 0.5), -0.15, 0.2
        );
      }
      this.dust.update(dt);
      this.sparks.update(dt);
      this.gore.update(dt);
    }
  }

  WK.World = World;
})();
