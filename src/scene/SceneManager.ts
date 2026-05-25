import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';
import { createSky } from './Sky';

/**
 * Owns the THREE.Scene + global lighting + sky + fog.
 * Track / environment / vehicles are added externally.
 */
export class SceneManager {
  public readonly scene = new THREE.Scene();
  public readonly moonLight: THREE.DirectionalLight;
  public readonly ambientLight: THREE.AmbientLight;

  constructor() {
    const cfg = GAME_CONFIG.scene;
    this.scene.background = new THREE.Color(cfg.bgColor);
    this.scene.fog = new THREE.Fog(cfg.fogColor, cfg.fogNear, cfg.fogFar);

    this.scene.add(createSky());

    this.ambientLight = new THREE.AmbientLight(cfg.ambient.color, cfg.ambient.intensity);
    this.scene.add(this.ambientLight);

    this.moonLight = new THREE.DirectionalLight(cfg.moonlight.color, cfg.moonlight.intensity);
    this.moonLight.position.set(...cfg.moonlight.position);
    this.moonLight.target.position.set(0, 0, 60);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    const sd = this.moonLight.shadow.camera;
    sd.left = -120;
    sd.right = 120;
    sd.top = 120;
    sd.bottom = -120;
    sd.near = 1;
    sd.far = 220;
    this.moonLight.shadow.bias = -0.0008;
    this.moonLight.shadow.normalBias = 0.04;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // Subtle hemisphere fill — pulls colors out of pure black on un-lit sides.
    const hemi = new THREE.HemisphereLight(0x2a3850, 0x10110d, 0.35);
    this.scene.add(hemi);
  }
}
