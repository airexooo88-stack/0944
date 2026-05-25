import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';

/**
 * Simple two-tone gradient sky on a big inverted sphere with custom shader.
 * Cheap, atmospheric, fog-friendly.
 */
export function createSky(): THREE.Mesh {
  const geom = new THREE.SphereGeometry(800, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(GAME_CONFIG.scene.skyTop) },
      uBottom: { value: new THREE.Color(GAME_CONFIG.scene.skyBottom) },
      uHorizon: { value: 0.18 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      uniform vec3 uTop;
      uniform vec3 uBottom;
      uniform float uHorizon;
      void main() {
        float h = normalize(vWorldPos).y;
        float t = smoothstep(-0.05, uHorizon + 0.45, h);
        vec3 col = mix(uBottom, uTop, t);
        // moonlight haze near horizon
        float haze = exp(-pow((h - uHorizon) * 5.0, 2.0)) * 0.12;
        col += vec3(0.32, 0.42, 0.6) * haze;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'sky';
  mesh.renderOrder = -1;
  return mesh;
}
