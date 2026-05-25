import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';
import { clamp, damp, lerp } from '@/core/math';
import { buildCarMesh, CarMeshHandle } from './CarMesh';

export interface VehicleInput {
  throttle: number;   // -1..1
  steer: number;      // -1..1 (target)
  handbrake: number;  // 0..1
}

const tmpVec = new THREE.Vector3();
const forwardV = new THREE.Vector3();
const rightV = new THREE.Vector3();

/**
 * Arcade vehicle:
 *   - position + heading (yaw) on XZ plane
 *   - velocity decomposed into (longitudinal, lateral) in local frame
 *   - lateral velocity bled off by `lateralFriction`; bleed reduces with handbrake
 *     → drift feel
 *   - speed clamped, drag applied in air-resistance fashion
 *   - steering scales down with speed (high-speed stability)
 *   - mesh: chassis tilts via roll/pitch using lateral g + accel for game-feel
 */
export class Vehicle {
  public readonly object: THREE.Group;
  public readonly mesh: CarMeshHandle;

  /** World-space position of vehicle origin (ground level). */
  public position = new THREE.Vector3();
  /** Heading in world Y rotation (radians). */
  public yaw = 0;

  /** Components in vehicle local frame (m/s). */
  public vLong = 0;
  public vLat = 0;

  /** Smoothed steering angle. */
  private steerAngle = 0;
  private wheelSpin = 0;

  /** Cached body roll / pitch targets for visual feedback. */
  private roll = 0;
  private pitch = 0;

  /** Whether the AI/HUD should treat this as drifting. */
  public drifting = false;

  /** Last-frame accelerations (for camera / fx). */
  public lastForwardAccel = 0;
  public lastLateralAccel = 0;

  constructor(bodyColor: number, withHeadlights: boolean) {
    this.mesh = buildCarMesh(bodyColor, withHeadlights);
    this.object = this.mesh.root;
  }

  public setPose(position: THREE.Vector3, yaw: number): void {
    this.position.copy(position);
    this.yaw = yaw;
    this.vLong = 0;
    this.vLat = 0;
    this.steerAngle = 0;
    this.syncTransform();
  }

  /** Current world-space speed magnitude (m/s). */
  public get speed(): number {
    return Math.hypot(this.vLong, this.vLat);
  }
  public get speedKmh(): number {
    return this.speed * 3.6;
  }

  /** Forward direction (XZ unit vector). */
  public getForward(out: THREE.Vector3 = forwardV): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  public getRight(out: THREE.Vector3 = rightV): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }
  /** Velocity in world space. */
  public getWorldVelocity(out: THREE.Vector3 = tmpVec): THREE.Vector3 {
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    out.set(sy * this.vLong + cy * this.vLat, 0, cy * this.vLong - sy * this.vLat);
    return out;
  }

  /**
   * Fixed-step physics update. dt = config'd step (e.g. 1/120s).
   */
  public step(input: VehicleInput, dt: number): void {
    const cfg = GAME_CONFIG.vehicle;

    // ── Steering ─────────────────────────────────────────────────
    // Steering angle reaches a smaller max at high speed.
    const speed = this.speed;
    const speedFactor = clamp(speed / cfg.maxSpeed, 0, 1);
    const steerMax = lerp(cfg.steerMaxAngle, cfg.steerMinAngle, speedFactor);
    const steerTarget = clamp(input.steer, -1, 1) * steerMax;
    this.steerAngle = damp(this.steerAngle, steerTarget, cfg.steerSpeed, dt);

    // ── Longitudinal forces ──────────────────────────────────────
    let accel = 0;
    const throttle = input.throttle;
    if (throttle > 0) {
      // Throttle that progressively weakens as we approach top speed.
      const headroom = clamp(1 - this.vLong / cfg.maxSpeed, 0, 1);
      accel = cfg.acceleration * throttle * headroom;
    } else if (throttle < 0) {
      if (this.vLong > 0.5) {
        // Hard brake
        accel = cfg.brakeForce * throttle; // negative
      } else {
        // Reverse
        const headroom = clamp(1 + this.vLong / cfg.maxReverse, 0, 1);
        accel = cfg.reverseAccel * throttle * headroom;
      }
    }

    // Handbrake adds extra braking torque longitudinally.
    if (input.handbrake > 0.5) {
      const sign = Math.sign(this.vLong) || 0;
      accel -= sign * cfg.handbrakeBrake * input.handbrake;
    }

    this.vLong += accel * dt;
    // Drag (quadratic-ish) + rolling resistance
    const dragLong = cfg.drag * this.vLong * Math.abs(this.vLong) * 0.5 / cfg.maxSpeed;
    const rolling = cfg.rollingResistance * Math.sign(this.vLong);
    this.vLong -= (dragLong + rolling) * dt;
    this.vLong = clamp(this.vLong, -cfg.maxReverse, cfg.maxSpeed);

    // ── Lateral grip / cornering ─────────────────────────────────
    // Arcade trick: turn the velocity vector toward the heading change,
    // PLUS produce yaw from steering input proportional to forward speed.
    // Lateral velocity is bled toward zero by friction; lower friction when
    // handbrake is held → driftier feel.
    const yawRate = (this.steerAngle * this.vLong) / 3.4; // 3.4 ≈ wheelbase
    this.yaw += yawRate * dt;

    // Bleed lateral velocity.
    const latMul = input.handbrake > 0.5 ? cfg.handbrakeLateralMul : 1;
    const latDecay = Math.exp(-cfg.lateralFriction * latMul * dt);
    const newVLat = this.vLat * latDecay;
    this.lastLateralAccel = (newVLat - this.vLat) / dt;
    this.vLat = newVLat;

    // ── Integration to world position ────────────────────────────
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const worldVx = sy * this.vLong + cy * this.vLat;
    const worldVz = cy * this.vLong - sy * this.vLat;
    this.position.x += worldVx * dt;
    this.position.z += worldVz * dt;

    this.lastForwardAccel = accel;
    this.drifting = Math.abs(this.vLat) > 3.5 || (input.handbrake > 0.5 && Math.abs(this.vLong) > 8);

    this.wheelSpin += this.vLong * dt;

    // ── Visual roll / pitch (arcade flavor) ──────────────────────
    const rollTarget = -clamp(this.steerAngle * (Math.abs(this.vLong) / cfg.maxSpeed) * 1.6, -0.18, 0.18);
    const pitchTarget = clamp(-accel / cfg.acceleration, -0.06, 0.06);
    this.roll = damp(this.roll, rollTarget, 9, dt);
    this.pitch = damp(this.pitch, pitchTarget, 7, dt);
  }

  /** Push physics state into THREE transforms. Call once per render frame. */
  public syncTransform(): void {
    this.object.position.set(this.position.x, this.position.y, this.position.z);
    this.object.rotation.set(this.pitch, this.yaw, this.roll, 'ZYX');

    // Steerable wheels rotate Y by steerAngle, all wheels spin X by wheelSpin
    // — spin lives on a nested child group so it does NOT compose with steer.
    const wheelSpinRad = -this.wheelSpin / 0.42; // r=0.42m
    for (const w of this.mesh.wheels) {
      const isFront = w.userData.isFront === true;
      w.rotation.y = isFront ? this.steerAngle : 0;
      const spin = w.userData.spin as THREE.Object3D | undefined;
      if (spin) spin.rotation.x = wheelSpinRad;
    }

    // Brake-light reactivity: glow brighter when braking or reversing.
    const braking = this.lastForwardAccel < -1 || this.vLong < -0.5;
    const targetEm = braking ? 5.5 : 1.4;
    for (const tl of this.mesh.tailLights) {
      const mat = tl.material as THREE.MeshStandardMaterial;
      // Avoid creating garbage in the hot path — mutate in place.
      const next = mat.emissiveIntensity + (targetEm - mat.emissiveIntensity) * 0.25;
      mat.emissiveIntensity = next;
    }
  }
}
