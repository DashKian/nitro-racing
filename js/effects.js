// Planar reflection on the wet road, bloom, motion blur, ACES output.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const BlurShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 }, center: { value: new THREE.Vector2(0.5, 0.56) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; uniform vec2 center; varying vec2 vUv;
  void main(){
    vec2 d = vUv - center;
    // keep the player's car (lower middle) sharp
    float car = smoothstep(0.7, 1.3, length((vUv - vec2(0.5, 0.31)) / vec2(0.3, 0.14)));
    vec2 step = d * amount * car * smoothstep(0.08, 0.6, length(d)) / 8.0;
    vec4 c = vec4(0.0);
    for (int i = 0; i < 8; i++) c += texture2D(tDiffuse, vUv - step * float(i));
    c /= 8.0;
    vec2 px = fwidth(vUv);
    vec3 soft = 0.25 * (texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb);
    c.rgb += clamp(texture2D(tDiffuse, vUv).rgb - soft, -0.08, 0.08) * 0.6 * (1.0 - min(1.0, amount * 20.0));
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    c.rgb = max(mix(vec3(l), c.rgb, 1.12), 0.0);
    c.rgb = 0.18 * pow(c.rgb / 0.18, vec3(1.08));
    c.rgb *= 1.0 - 0.28 * smoothstep(0.35, 0.85, length(vUv - 0.5));   // vignette
    gl_FragColor = c;
  }`
};

export class Effects {
  constructor(renderer, scene, camera, roadMat) {
    Object.assign(this, { renderer, scene, camera });
    this.uniforms = { tReflect: { value: null }, reflectMatrix: { value: new THREE.Matrix4() }, reflectOn: { value: 1 }, dry: { value: 1 } };
    this.mirror = new THREE.PerspectiveCamera();
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.uniforms.tReflect.value = this.target.texture;
    this.scale = 1;
    this.patch(roadMat);
  }

  patch(mat) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = 'uniform mat4 reflectMatrix; varying vec4 vReflect;\n' + sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n vReflect = reflectMatrix * modelMatrix * vec4(transformed, 1.0);');
      sh.fragmentShader = 'uniform sampler2D tReflect; uniform float reflectOn; uniform float dry; varying vec4 vReflect;\n' +
        sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.86, dry);').replace('#include <opaque_fragment>', `
        float wet = 1.0 - smoothstep(0.1, 0.55, roughnessFactor);
        vec2 ruv = vReflect.xy / vReflect.w + (normal.xy - normalize(vNormal).xy) * 0.025;
        vec3 refl = texture2D(tReflect, ruv).rgb;
        float fres = 0.08 + 0.92 * pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 4.0);
        outgoingLight = mix(outgoingLight, refl, reflectOn * clamp(fres * (0.12 + wet) , 0.0, 0.85) * (1.0 - 0.85 * dry));
        #include <opaque_fragment>`);
    };
  }

  // Heavy post effects switch off as the resolution drops, so weak phones stay smooth.
  applyPasses() {
    if (this.blur) this.blur.enabled = this.scale >= 0.72;
    if (this.bloomPass) this.bloomPass.enabled = this.scale >= 0.56;
  }

  setScale(s, w, h) {
    if (Math.abs(s - this.scale) < 0.001) return;
    this.scale = s;
    this.applyPasses();
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.dpr) * s);
    r.setSize(w, h, false);
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1));
    this.composer.setSize(size.x, size.y);
  }

  setQuality(q, w, h) {
    const r = this.renderer;
    this.q = q;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr) * this.scale);
    r.setSize(w, h, false);
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1));
    this.uniforms.reflectOn.value = q.reflect ? 1 : 0;
    this.composer?.passes.forEach(p => p.dispose?.());
    this.composer?.dispose();
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    const c = this.composer = new EffectComposer(r, rt);
    c.setPixelRatio(1);            // rt is already in device pixels
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = null;
    if (q.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(size.x >> 1, size.y >> 1), 0.55, 0.5, 1.15);
      const hp = bloom.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace('mix( outputColor, texel, alpha )', 'mix( outputColor, min( texel, vec4( 2.2 ) ), alpha )');
      const set = bloom.setSize.bind(bloom);
      bloom.setSize = (x, y) => set(x >> 1, y >> 1);   // half resolution
      c.addPass(bloom);
      this.bloomPass = bloom;
    }
    this.blur = q.blur ? new ShaderPass(BlurShader) : null;
    if (this.blur) c.addPass(this.blur);
    c.addPass(new OutputPass());
    this.applyPasses();
  }

  renderReflection(hide) {
    const cam = this.camera, m = this.mirror;
    cam.updateMatrixWorld();
    const p = cam.position, dir = cam.getWorldDirection(new THREE.Vector3());
    m.position.set(p.x, -p.y, p.z);
    m.up.set(0, 1, 0).applyQuaternion(cam.quaternion); m.up.y *= -1;
    m.lookAt(p.x + dir.x, -(p.y + dir.y), p.z + dir.z);
    m.projectionMatrix.copy(cam.projectionMatrix);
    m.updateMatrixWorld();
    this.uniforms.reflectMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const vis = hide.map(o => o.visible);
    hide.forEach(o => o.visible = false);
    const r = this.renderer, auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.target); r.clear(); r.render(this.scene, m); r.setRenderTarget(null);
    r.shadowMap.autoUpdate = auto;
    hide.forEach((o, i) => o.visible = vis[i]);
  }

  render(hide, speedKmh, nitro, wet = 0) {
    const mirror = this.q.reflect && wet > 0.08;
    this.uniforms.reflectOn.value = mirror ? 1 : 0;
    if (mirror) this.renderReflection(hide);
    if (this.blur) this.blur.uniforms.amount.value =
      THREE.MathUtils.clamp((speedKmh - 55) / 260, 0, 0.75) * 0.11 + (nitro ? 0.035 : 0);
    this.composer.render();
  }
}
