/* =========================================================
 * postfx.js — 自研后处理管线（无外部依赖，Three.js r147 UMD 可用）
 *   · Bloom 泛光：亮部提取 → 1/4 分辨率高斯模糊 → 加色合成
 *   · ACES 色调映射 + sRGB 输出统一在合成阶段完成
 *   · 全部渲染目标可重建（resize/画质切换时 dispose）
 * ========================================================= */
window.WK = window.WK || {};
(function () {
  'use strict';

  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  const BRIGHT_FRAG =
    'uniform sampler2D tInput; uniform float threshold; varying vec2 vUv;' +
    'void main(){ vec3 c = texture2D(tInput, vUv).rgb;' +
    ' float l = max(c.r, max(c.g, c.b));' +
    ' float k = smoothstep(threshold, threshold + 0.6, l);' +
    ' gl_FragColor = vec4(c * k, 1.0); }';

  const BLUR_FRAG =
    'uniform sampler2D tInput; uniform vec2 dir; varying vec2 vUv;' +
    'void main(){' +
    ' vec2 o = vec2(1.0) / vec2(textureSize(tInput, 0));' +
    ' float w[5]; w[0]=0.227; w[1]=0.1946; w[2]=0.1216; w[3]=0.0541; w[4]=0.0162;' +
    ' vec3 c = texture2D(tInput, vUv).rgb * w[0];' +
    ' for (int i = 1; i < 5; i++) {' +
    '   float f = float(i);' +
    '   c += texture2D(tInput, vUv + dir * o * f).rgb * w[i];' +
    '   c += texture2D(tInput, vUv - dir * o * f).rgb * w[i];' +
    ' }' +
    ' gl_FragColor = vec4(c, 1.0); }';

  const FINAL_FRAG =
    'uniform sampler2D tScene; uniform sampler2D tBloom; uniform float exposure; uniform float bloomStrength; varying vec2 vUv;' +
    'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }' +
    'void main(){ vec3 c = texture2D(tScene, vUv).rgb;' +
    ' c += texture2D(tBloom, vUv).rgb * bloomStrength;' +
    ' c = aces(c * exposure);' +
    // 与无泛光路径保持一致：不在此处做 sRGB 伽马（旧画面即 ACES 直出）
    ' gl_FragColor = vec4(c, 1.0); }';

  class Bloom {
    constructor(renderer, opts) {
      opts = opts || {};
      this.renderer = renderer;
      this.strength = opts.strength !== undefined ? opts.strength : 0.4;
      this.threshold = opts.threshold !== undefined ? opts.threshold : 0.85;
      this.exposure = opts.exposure !== undefined ? opts.exposure : 1.12;
      this.enabled = true;
      try {
        this._build(opts);
      } catch (e) {
        this.enabled = false;
        this.rtScene = null;
      }
    }

    _build(opts) {
      const size = this.renderer.getSize(new THREE.Vector2());
      const w = Math.max(2, Math.floor(size.x / 4));
      const h = Math.max(2, Math.floor(size.y / 4));
      const rtBase = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false };
      const halfFloatOK = this.renderer.capabilities && this.renderer.capabilities.isWebGL2;
      const type = halfFloatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;
      this.rtScene = new THREE.WebGLRenderTarget(size.x, size.y, Object.assign({ depthBuffer: true }, rtBase, { type }));
      this.rtBright = new THREE.WebGLRenderTarget(w, h, Object.assign({}, rtBase, { type }));
      this.rtBlurA = new THREE.WebGLRenderTarget(w, h, Object.assign({}, rtBase, { type }));
      this.rtBlurB = new THREE.WebGLRenderTarget(w, h, Object.assign({}, rtBase, { type }));

      this.brightMat = new THREE.ShaderMaterial({
        uniforms: { tInput: { value: null }, threshold: { value: this.threshold } },
        vertexShader: VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false
      });
      this.blurMat = new THREE.ShaderMaterial({
        uniforms: { tInput: { value: null }, dir: { value: new THREE.Vector2(1, 0) } },
        vertexShader: VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false
      });
      this.finalMat = new THREE.ShaderMaterial({
        uniforms: {
          tScene: { value: null }, tBloom: { value: null },
          exposure: { value: this.exposure }, bloomStrength: { value: this.strength }
        },
        vertexShader: VERT, fragmentShader: FINAL_FRAG, depthTest: false, depthWrite: false
      });

      this.quadScene = new THREE.Scene();
      this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat);
      this.quad.frustumCulled = false;
      this.quadScene.add(this.quad);
    }

    _blit(rt, mat) {
      this.quad.material = mat;
      this.renderer.setRenderTarget(rt);
      this.renderer.render(this.quadScene, this.quadCam);
    }

    render(scene, camera) {
      if (!this.enabled || !this.rtScene) { this.renderer.render(scene, camera); return; }
      const r = this.renderer;
      const prevTone = r.toneMapping;
      // 场景渲染为线性 HDR（色调映射后移到合成阶段）
      r.toneMapping = THREE.NoToneMapping;
      r.setRenderTarget(this.rtScene);
      r.render(scene, camera);
      // 亮部提取
      this.brightMat.uniforms.tInput.value = this.rtScene.texture;
      this._blit(this.rtBright, this.brightMat);
      // 高斯模糊（水平/垂直 ×2 轮）
      this.blurMat.uniforms.tInput.value = this.rtBright.texture;
      this.blurMat.uniforms.dir.value.set(1, 0);
      this._blit(this.rtBlurA, this.blurMat);
      this.blurMat.uniforms.tInput.value = this.rtBlurA.texture;
      this.blurMat.uniforms.dir.value.set(0, 1);
      this._blit(this.rtBlurB, this.blurMat);
      this.blurMat.uniforms.tInput.value = this.rtBlurB.texture;
      this.blurMat.uniforms.dir.value.set(1, 0);
      this._blit(this.rtBlurA, this.blurMat);
      this.blurMat.uniforms.tInput.value = this.rtBlurA.texture;
      this.blurMat.uniforms.dir.value.set(0, 1);
      this._blit(this.rtBlurB, this.blurMat);
      // 合成输出
      this.finalMat.uniforms.tScene.value = this.rtScene.texture;
      this.finalMat.uniforms.tBloom.value = this.rtBlurB.texture;
      this.quad.material = this.finalMat;
      r.setRenderTarget(null);
      r.render(this.quadScene, this.quadCam);
      r.toneMapping = prevTone;
    }

    setSize(w, h) {
      if (!this.enabled) return;
      const bw = Math.max(2, Math.floor(w / 4));
      const bh = Math.max(2, Math.floor(h / 4));
      this.rtScene.setSize(w, h);
      this.rtBright.setSize(bw, bh);
      this.rtBlurA.setSize(bw, bh);
      this.rtBlurB.setSize(bw, bh);
    }

    dispose() {
      if (this.rtScene) { this.rtScene.dispose(); this.rtBright.dispose(); this.rtBlurA.dispose(); this.rtBlurB.dispose(); }
      this.brightMat.dispose(); this.blurMat.dispose(); this.finalMat.dispose();
      this.quad.geometry.dispose();
      this.rtScene = null;
      this.enabled = false;
    }
  }

  WK.Bloom = Bloom;
})();
