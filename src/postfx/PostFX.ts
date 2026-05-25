import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GAME_CONFIG } from '@/core/config';

const filmGrainVignetteShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: GAME_CONFIG.postfx.grainIntensity },
    uVignette: { value: GAME_CONFIG.postfx.vignetteIntensity },
    uChromatic: { value: GAME_CONFIG.postfx.chromaticAmount },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uChromatic;
    uniform vec2 uResolution;

    float hash21(vec2 p) {
      p = fract(p * vec2(443.8975, 397.2973));
      p += dot(p, p + 19.19);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv - 0.5;

      // Mild barrel-style chromatic aberration toward edges.
      float aberr = uChromatic * length(centered);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + centered * aberr).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - centered * aberr).b;

      // Vignette
      float v = smoothstep(0.85, 0.25, length(centered));
      col *= mix(1.0 - uVignette * 0.55, 1.0, v);

      // Film grain
      float n = hash21(uv * uResolution + uTime * 60.0);
      col += (n - 0.5) * uGrain;

      // slight crushed-blacks lift to evoke night cinematography
      col = col * 0.97 + vec3(0.01, 0.012, 0.018);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  public readonly composer: EffectComposer;
  private grainPass: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.grainPass = new ShaderPass(filmGrainVignetteShader);
    this.composer.addPass(this.grainPass);
  }

  public setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(pixelRatio);
    this.grainPass.uniforms.uResolution.value.set(w * pixelRatio, h * pixelRatio);
  }

  public render(dt: number): void {
    this.grainPass.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }
}
