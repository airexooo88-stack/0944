/**
 * Central tuning + constants for the game.
 * Kept in one place so we can rebalance feel without hunting through modules.
 */
export const GAME_CONFIG = {
  scene: {
    fogColor: 0x0a0d14,
    fogNear: 25,
    fogFar: 260,
    bgColor: 0x07080c,
    skyTop: 0x0c1424,
    skyBottom: 0x1c1410,
    moonlight: {
      color: 0x8aa8d6,
      intensity: 0.55,
      position: [40, 60, 30] as [number, number, number],
    },
    ambient: {
      color: 0x5a6478,
      intensity: 0.28,
    },
  },

  track: {
    width: 12,
    laps: 3,
    segments: 360, // CatmullRom samples
    surfaceColor: 0x14161c,
    shoulderColor: 0x2a2018,
    kerbColors: [0xb43820, 0xeae6df] as const,
  },

  vehicle: {
    // Arcade physics — tuned by feel, not realism.
    acceleration: 28,        // m/s²
    brakeForce: 50,          // m/s² when active brake
    reverseAccel: 14,
    maxSpeed: 52,            // ≈ 187 km/h
    maxReverse: 14,
    drag: 0.42,              // air drag coefficient
    rollingResistance: 1.2,
    lateralFriction: 9.5,    // higher = less drift
    steerMaxAngle: 0.55,     // rad at low speed
    steerMinAngle: 0.22,     // rad at top speed
    steerSpeed: 4.5,         // how fast steering reaches target
    handbrakeLateralMul: 0.22, // multiplier on lateral friction when handbrake held
    handbrakeBrake: 18,
    bodyColor: 0xff5a3c,
    aiBodyColors: [0x2d6cdf, 0x33c08a, 0xd6c84a, 0xb35cd6] as const,
  },

  ai: {
    lookAhead: 8,            // m on racing line
    cornerLookAhead: 18,
    minSpeedFactor: 0.55,    // floor multiplier on max speed
    maxSpeedFactor: 0.92,
    steerKp: 2.6,
    throttleSmoothing: 4.0,
  },

  camera: {
    distance: 7.6,
    height: 3.4,
    lookAheadDistance: 6,
    positionSpring: 8.5,
    lookSpring: 9.0,
    fovBase: 64,
    fovBoost: 10, // extra fov added at top speed
  },

  postfx: {
    grainIntensity: 0.08,
    vignetteIntensity: 1.05,
    chromaticAmount: 0.0015,
  },
} as const;

export type GameConfig = typeof GAME_CONFIG;
