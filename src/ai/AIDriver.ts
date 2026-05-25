import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';
import { Track } from '@/scene/Track';
import { Vehicle, VehicleInput } from '@/vehicle/Vehicle';
import { angDelta, clamp, damp } from '@/core/math';

export interface AIProfile {
  /** 0..1 — overall pace */
  skill: number;
  /** Multiplier on max speed for this driver */
  speedFactor: number;
  /** Bias on racing line (-1 inside, +1 outside) */
  lineBias: number;
}

const lookV = new THREE.Vector3();
const headingV = new THREE.Vector3();

/**
 * Simple "look-ahead on racing line" steering.
 *  - Projects vehicle onto track.
 *  - Looks N meters ahead on the centerline (offset by lineBias).
 *  - Steers proportional to angle error.
 *  - Modulates throttle/brake by upcoming curvature.
 *
 * Not Stockfish, but produces a believable opponent at first-slice quality.
 */
export class AIDriver {
  private throttleSmoothed = 0;
  private steerSmoothed = 0;

  constructor(
    public readonly vehicle: Vehicle,
    private track: Track,
    public profile: AIProfile,
  ) {}

  public computeInput(dt: number): VehicleInput {
    const cfg = GAME_CONFIG.ai;
    const proj = this.track.projectPoint(this.vehicle.position);

    // Look-ahead distance grows with speed.
    const speed = this.vehicle.speed;
    const lookDist =
      cfg.lookAhead + (speed / GAME_CONFIG.vehicle.maxSpeed) * (cfg.cornerLookAhead - cfg.lookAhead);

    // Find a forward look point in arc-space.
    const lookU = (proj.u + lookDist / this.track.length) % 1;
    const lookSample = this.track.sampleAt(lookU);

    // Offset target laterally per profile.line bias (so AIs aren't on top of each other).
    const right = lookSample.normal;
    const lineOffset = this.profile.lineBias * (this.track.width * 0.28);
    lookV
      .copy(lookSample.position)
      .addScaledVector(right, lineOffset);

    // Heading error
    const dx = lookV.x - this.vehicle.position.x;
    const dz = lookV.z - this.vehicle.position.z;
    const desiredYaw = Math.atan2(dx, dz);
    const yawErr = angDelta(desiredYaw, this.vehicle.yaw);
    const rawSteer = clamp(yawErr * cfg.steerKp, -1, 1);

    // Sample upcoming curvature: how sharp is the next corner?
    const ahead1 = this.track.sampleAt((proj.u + 18 / this.track.length) % 1);
    const ahead2 = this.track.sampleAt((proj.u + 38 / this.track.length) % 1);
    headingV.copy(ahead2.tangent).sub(ahead1.tangent);
    const curvature = headingV.length(); // 0..2

    // Target speed: slower when curvature is high.
    const minF = cfg.minSpeedFactor;
    const maxF = cfg.maxSpeedFactor * this.profile.speedFactor;
    const targetSpeed = GAME_CONFIG.vehicle.maxSpeed * Math.max(minF, maxF - curvature * 1.2);

    // Off-track penalty: if we drifted far from centerline, slow down and steer back harder.
    const offTrack = Math.max(0, Math.abs(proj.lateral) - this.track.width * 0.45);
    const offPenalty = clamp(offTrack / 4, 0, 1);

    let throttleRaw: number;
    if (this.vehicle.vLong < targetSpeed * 0.95) {
      throttleRaw = 1 - offPenalty * 0.5;
    } else if (this.vehicle.vLong > targetSpeed * 1.1) {
      throttleRaw = -0.6;
    } else {
      throttleRaw = 0.2;
    }

    // Smooth inputs so the AI doesn't jitter.
    this.throttleSmoothed = damp(this.throttleSmoothed, throttleRaw, cfg.throttleSmoothing, dt);
    this.steerSmoothed = damp(this.steerSmoothed, rawSteer, 8.0, dt);

    return {
      throttle: this.throttleSmoothed,
      steer: this.steerSmoothed + offPenalty * Math.sign(-proj.lateral) * 0.3,
      handbrake: 0,
    };
  }
}
