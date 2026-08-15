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

      this.buildLights();
      this.buildTerrain();
      this.buildVegetation();
      this.buildCave();
      this.buildPond();
      this.buildRuins();
      this.buildAtmosphere();

      // 两类粒子系统：尘土（不发光）/ 火花（加色发光）
      this.dust = new WK.ParticleSystem(this.scene, 320, 0.30, new THREE.Color(0.72, 0.62, 0.5));
      this.sparks = new WK.ParticleSystem(this.scene, 320, 0.10, new THREE.Color(1, 0.85, 0.4), { additive: true });
    }

    /* ---------- 光照 ---------- */
    buildLights() {
      const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b5b3e, 0.85);
      this.scene.add(hemi);

      this.sun = new THREE.DirectionalLight(0xfff2d0, 1.25);
      this.sun.position.set(40, 90, 30);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.camera.left = -70;
      this.sun.shadow.camera.right = 70;
      this.sun.shadow.camera.top = 70;
      this.sun.shadow.camera.bottom = -70;
      this.sun.shadow.camera.near = 10;
      this.sun.shadow.camera.far = 300;
      this.sun.shadow.bias = -0.0005;
      this.scene.add(this.sun);
      this.scene.add(this.sun.target);

      const amb = new THREE.AmbientLight(0x304050, 0.35);
      this.scene.add(amb);
    }

    /* ---------- 地形高度（物理与网格共用同一函数）---------- */
    heightAt(x, z) {
      const C = WK.CFG.world;
      let h = U.fbm(x * 0.016, z * 0.016, 4) * 10 - 3.2;
      h += (1 - Math.abs(U.noise(x * 0.008 + 40, z * 0.008 - 20) * 2 - 1)) * 7; // 山脊
      const dc = Math.sqrt(x * x + z * z);
      h += U.smoothstep(60, 92, dc) * 26;                                   // 外围群山
      const da = Math.sqrt(x * x + (z - 4) * (z - 4));
      h = U.lerp(h, 0.5, U.smoothstep(C.arenaR, C.arenaR * 0.55, da));      // 中央演武场
      const cv = C.cavePos;
      const dcv = Math.sqrt((x - cv.x) * (x - cv.x) + (z - cv.z) * (z - cv.z));
      h = U.lerp(h, C.caveFloorH, U.smoothstep(C.caveR + 6, C.caveR * 0.62, dcv)); // 洞府平地
      const pv = C.pondPos;
      const dp = Math.sqrt((x - pv.x) * (x - pv.x) + (z - pv.z) * (z - pv.z));
      h = U.lerp(h, C.waterY - 0.9, U.smoothstep(C.pondR + 3, C.pondR * 0.5, dp)); // 水潭盆地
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
        let c = U.lerp(grass.r, grass2.r, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        let cg = U.lerp(grass.g, grass2.g, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        let cb = U.lerp(grass.b, grass2.b, U.hash(x, z)) + (Math.random() - 0.5) * 0.05;
        // 岩石化（陡坡/高海拔）
        const rockW = U.clamp(U.smoothstep(0.55, 1.0, sl) * 0.85 + U.smoothstep(6.5, 10, h) * 0.7, 0, 1);
        c = U.lerp(c, rock.r, rockW); cg = U.lerp(cg, rock.g, rockW); cb = U.lerp(cb, rock.b, rockW);
        // 水潭沙地
        const dp = Math.sqrt((x - C.pondPos.x) * (x - C.pondPos.x) + (z - C.pondPos.z) * (z - C.pondPos.z));
        const sandW = U.smoothstep(C.pondR + 4.5, C.pondR, dp);
        c = U.lerp(c, sand.r, sandW); cg = U.lerp(cg, sand.g, sandW); cb = U.lerp(cb, sand.b, sandW);
        // 洞府泥土
        const dcv = Math.sqrt((x - C.cavePos.x) * (x - C.cavePos.x) + (z - C.cavePos.z) * (z - C.cavePos.z));
        const dirtW = U.smoothstep(C.caveR + 7, C.caveR + 1, dcv);
        c = U.lerp(c, dirt.r, dirtW); cg = U.lerp(cg, dirt.g, dirtW); cb = U.lerp(cb, dirt.b, dirtW);
        colors[i3] = c; colors[i3 + 1] = cg; colors[i3 + 2] = cb;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0.0 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.terrain = mesh;
    }

    /* ---------- 植被 ---------- */
    buildVegetation() {
      const C = WK.CFG.world;
      const U2 = U;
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
        const x = U2.rand(-C.bounds + 2, C.bounds - 2);
        const z = U2.rand(-C.bounds + 2, C.bounds - 2);
        if (isBlockedSpot(x, z)) continue;
        const sl = Math.abs(this.heightAt(x + 2, z) - this.heightAt(x - 2, z)) / 4;
        if (sl > 0.6) continue;
        treeSpots.push({ x, z });
      }

      for (const s of treeSpots) {
        const y = this.heightAt(s.x, s.z);
        const g = new THREE.Group();
        const sc = U2.rand(0.85, 1.6);
        const h = U2.rand(2.4, 4.2) * sc;
        const trunkM = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.95 });
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * sc, 0.24 * sc, h, 7), trunkM);
        trunk.position.y = h / 2;
        trunk.castShadow = true;
        g.add(trunk);
        const leafM = new THREE.MeshStandardMaterial({ color: U2.pick([0x2f6b35, 0x3f7f3f, 0x356a3a]), roughness: 0.9, flatShading: true });
        const layers = U2.randInt(2, 3);
        for (let i = 0; i < layers; i++) {
          const r = (1.9 - i * 0.45) * sc;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 1.7 * sc, 8), leafM);
          cone.position.y = h + 0.4 + i * 0.95 * sc;
          cone.castShadow = true;
          g.add(cone);
        }
        g.position.set(s.x, y, s.z);
        g.rotation.y = Math.random() * Math.PI * 2;
        this.scene.add(g);
        this.colliders.push({ type: 'circle', x: s.x, z: s.z, r: 0.4, solidPlayer: true, solidEnemy: true, solidRay: true });
      }

      // 竹林（水潭与洞府附近）
      for (let i = 0; i < C.bambooCount; i++) {
        const nearPond = Math.random() < 0.55;
        const cx = nearPond ? C.pondPos.x : C.cavePos.x;
        const cz = nearPond ? C.pondPos.z : C.cavePos.z;
        const a = Math.random() * Math.PI * 2;
        const d = U2.rand(nearPond ? C.pondR + 3 : C.caveR + 5, nearPond ? 16 : 26);
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.abs(x) > C.bounds - 2 || Math.abs(z) > C.bounds - 2) continue;
        const y = this.heightAt(x, z);
        const bh = U2.rand(5, 8.5);
        const bm = new THREE.MeshStandardMaterial({ color: 0x4e8f4a, roughness: 0.7 });
        const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, bh, 6), bm);
        b1.position.y = bh / 2;
        const b2 = b1.clone();
        b2.position.y = bh + 1.1;
        b2.scale.set(0.75, 1.35, 0.75);
        const g = new THREE.Group();
        g.add(b1); g.add(b2);
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 6), bm);
        leaf.position.y = bh + 2.4;
        g.add(leaf);
        g.position.set(x, y, z);
        g.rotation.z = U2.rand(-0.08, 0.08);
        g.rotation.x = U2.rand(-0.08, 0.08);
        this.scene.add(g);
        this.colliders.push({ type: 'circle', x, z, r: 0.22, solidPlayer: true, solidEnemy: true, solidRay: true });
      }

      // 散落岩石
      for (let i = 0; i < C.rockCount; i++) {
        const x = U2.rand(-C.bounds + 2, C.bounds - 2);
        const z = U2.rand(-C.bounds + 2, C.bounds - 2);
        if (Math.sqrt(x * x + (z - 4) * (z - 4)) < C.arenaR * 0.7) continue;
        const y = this.heightAt(x, z);
        const r = U2.rand(0.5, 1.7);
        const rm = new THREE.MeshStandardMaterial({ color: U2.pick([0x7d7d76, 0x8b8b84, 0x6f6f68]), roughness: 0.95, flatShading: true });
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rm);
        rock.scale.set(U2.rand(0.9, 1.3), U2.rand(0.5, 1.0), U2.rand(0.9, 1.3));
        rock.position.set(x, y + 0.05, z);
        rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.scene.add(rock);
        this.colliders.push({ type: 'circle', x, z, r: r * 0.95, solidPlayer: true, solidEnemy: true, solidRay: true });
      }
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
      this.caveLight = new THREE.PointLight(0x88ccff, 1.6, 30, 1.6);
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
        const tex = U.radialTexture(128, 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0)');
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
    }
  }

  WK.World = World;
})();
