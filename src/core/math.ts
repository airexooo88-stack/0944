/**
 * Minimal scalar utilities. Kept dependency-free to make tuning fast.
 */
export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Frame-rate independent damping. Higher rate = snappier. */
export const damp = (current: number, target: number, rate: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-rate * dt));

export const smoothStep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const wrap01 = (t: number): number => {
  const r = t % 1;
  return r < 0 ? r + 1 : r;
};

/** Signed angular difference in radians, in [-π, π]. */
export const angDelta = (target: number, current: number): number => {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};
