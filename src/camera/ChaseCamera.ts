import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';
import { damp, lerp } from '@/core/math';
import { Vehicle } from '@/vehicle/Vehicle';

const tmpDesired = new THREE.Vector3();
const tmpLook = new THREE.Vector3();
const tmpForward = new THREE.Vector3();
const tmpVel = new THREE.Vector3();

/**
 * Spring-damped chase camera. Trails behind the car with a slight upward
 * tilt, looks slightly ahead of the car in its velocity direction, and
 * bumps FOV with speed for the "feel of speed" effect.
 */
export class ChaseCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private currentFov: number;

  constructor(aspect: number) {
    const cfg = GAME_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(cfg.fovBase, aspect, 0.2, 1200);
    this.currentFov = cfg.fovBase;
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public snapTo(target: Vehicle): void {
    const cfg = GAME_CONFIG.camera;
    target.getForward(tmpForward);
    const desired = tmpDesired
      .copy(target.position)
      .addScaledVector(tmpForward, -cfg.distance);
    desired.y += cfg.height;
    this.currentPos.copy(desired);
    this.currentLook.copy(target.position).addScaledVector(tmpForward, cfg.lookAheadDistance);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.camera.fov = GAME_CONFIG.camera.fovBase;
    this.camera.updateProjectionMatrix();
  }

  public update(target: Vehicle, dt: number): void {
    const cfg = GAME_CONFIG.camera;
    target.getForward(tmpForward);

    const speed = target.speed;
    const maxSpeed = GAME_CONFIG.vehicle.maxSpeed;
    const sf = Math.min(speed / maxSpeed, 1);

    // Desired position: behind car, lifted up. Slightly lower when at speed
    // for a more aggressive feel.
    const distance = cfg.distance + sf * 1.4;
    const height = cfg.height - sf * 0.4;
    tmpDesired.copy(target.position).addScaledVector(tmpForward, -distance);
    tmpDesired.y += height;

    // Look at: forward of car, biased toward velocity direction.
    target.getWorldVelocity(tmpVel);
    const velLen = tmpVel.length();
    if (velLen > 0.5) tmpVel.divideScalar(velLen);
    else tmpVel.copy(tmpForward);
    tmpLook.copy(target.position).addScaledVector(tmpVel, cfg.lookAheadDistance + sf * 4);
    tmpLook.y += 0.6;

    this.currentPos.x = damp(this.currentPos.x, tmpDesired.x, cfg.positionSpring, dt);
    this.currentPos.y = damp(this.currentPos.y, tmpDesired.y, cfg.positionSpring, dt);
    this.currentPos.z = damp(this.currentPos.z, tmpDesired.z, cfg.positionSpring, dt);

    this.currentLook.x = damp(this.currentLook.x, tmpLook.x, cfg.lookSpring, dt);
    this.currentLook.y = damp(this.currentLook.y, tmpLook.y, cfg.lookSpring, dt);
    this.currentLook.z = damp(this.currentLook.z, tmpLook.z, cfg.lookSpring, dt);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    // FOV pump
    const fovTarget = cfg.fovBase + sf * cfg.fovBoost;
    this.currentFov = lerp(this.currentFov, fovTarget, 1 - Math.exp(-4 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
